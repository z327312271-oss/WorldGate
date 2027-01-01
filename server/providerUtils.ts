import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { fetch as undiciFetch, FormData as UndiciFormData, Agent, ProxyAgent } from "undici";
import { IMAGE_PROMPT_QUALITY_RULE, placeImagePromptQualityAfterStyle } from "../src/lib/imagePromptRules";
import { DEFAULT_IMAGE_BASE_URL as FRONTEND_DEFAULT_IMAGE_BASE_URL, DEFAULT_IMAGE_MODEL } from "../src/config/defaultSettings";
import { isAssembledCreatorPanoramaPrompt } from "../shared/creatorPanoramaPrompt";

const DEFAULT_UPSTREAM_BODY_TIMEOUT_MS = 120_000;
const IMAGE_PROXY_CONNECT_TIMEOUT_MS = 60_000;
const SYSTEM_PROXY_CONNECT_TIMEOUT_MS = 20_000;
const DEFAULT_DIRECT_CONNECT_TIMEOUT_MS = 10_000;
const WINDOWS_PROXY_CACHE_TTL_MS = 15_000;
const EMPTY_PROMPT_EDIT_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAgCAYAAACinX6EAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAaElEQVR4nOXOIQEAAAwEoetf+hcDMYGnbX2WDmjpgJYOaOmAlg5o6YCWDmjpgJYOaOmAlg5o6YCWDmjpgJYOaOmAlg5o6YCWDmjpgJYOaOmAlg5o6YCWDmgHFg/pWtmbifoAAAAASUVORK5CYII=";

export type ProviderRequestTrace = {
  id: string;
  label: string;
  provider: string;
  keySlot: string;
  keyFingerprint?: string;
  model: string;
  attempt: number;
  maxAttempts: number;
  uploadBytes: number;
  queueStartedAt: number;
  sentAt?: number;
  firstResponseAt?: number;
  completedAt?: number;
  status: "queued" | "sent" | "success" | "retry" | "failed";
  httpStatus?: number;
  error?: string;
  bodyBytesReceived?: number;
  bodyChunksReceived?: number;
  firstBodyByteAt?: number;
  lastBodyByteAt?: number;
  lastSseEventType?: string;
  lastSseEventAt?: number;
  sseEventCounts?: Record<string, number>;
  outputTextChars?: number;
};

export function getSuspiciousPanoramaResponseReasons(params: {
  expectedSize?: { width: number; height: number } | null;
  returnedSize?: { width: number; height: number } | null;
  outputTokens?: number | null;
}) {
  const { expectedSize, returnedSize } = params;
  if (
    !expectedSize ||
    !returnedSize ||
    expectedSize.width / Math.max(1, expectedSize.height) < 1.6
  ) return [];

  const reasons: string[] = [];
  const expectedRatio = expectedSize.width / expectedSize.height;
  const returnedRatio = returnedSize.width / Math.max(1, returnedSize.height);
  if (Math.abs(returnedRatio - expectedRatio) > 0.2) {
    reasons.push(
      "returned aspect " + returnedSize.width + "x" + returnedSize.height + " is not a panorama",
    );
  }
  const outputTokens = Number(params.outputTokens);
  if (Number.isFinite(outputTokens) && outputTokens > 0 && outputTokens < 300) {
    reasons.push("provider output_tokens=" + outputTokens + " is below the panorama safety floor");
  }
  return reasons;
}

// The image is already generated once a candidate URL exists. A download that
// stops receiving data is re-fetched from the same URL instead of discarding the
// paid image and generating it again (2026-11-07: 19 of 43 4K downloads stalled
// until the old 120 s cap, then the whole panorama was redrawn at 2048).
const DOWNLOAD_STALL_MS = 30_000;
const DOWNLOAD_EXTRA_ATTEMPTS = 2;

class DownloadHttpError extends Error {}

async function readBodyWithStallGuard(response: Response, controller: AbortController, kick: () => void) {
  if (!response.body) return Buffer.from(await response.arrayBuffer());
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value?.length) { chunks.push(value); kick(); }
    if (controller.signal.aborted) throw new Error("download stalled");
  }
  return Buffer.concat(chunks);
}

// 2026-11-12 (RULES G45): image downloads go through IMAGE_HTTPS_PROXY when it is set.
// 2026-12-24: when IMAGE_HTTPS_PROXY is unset, fall back to general env/Windows system proxy.
function imageDownloadProxyUrl(
  url?: string,
  environment: NodeJS.ProcessEnv = process.env,
) {
  const explicit = String(environment.IMAGE_HTTPS_PROXY || "").trim();
  if (explicit) return explicit;
  return url ? resolveSystemProxyUrl(url, environment) : "";
}

function proxiedDownloadFetch(proxyUrl: string): typeof fetch {
  return ((input: any, init?: RequestInit) => {
    let dispatcher = imageProxyDispatchers.get(proxyUrl);
    if (!dispatcher) {
      dispatcher = new ProxyAgent({
        uri: proxyUrl,
        connectTimeout: IMAGE_PROXY_CONNECT_TIMEOUT_MS,
        headersTimeout: 0,
        bodyTimeout: 0,
      });
      imageProxyDispatchers.set(proxyUrl, dispatcher);
    }
    return undiciFetch(input, { ...(init as any), dispatcher }) as unknown as Promise<Response>;
  }) as typeof fetch;
}

// The local proxy itself is unreachable (not running): retry without it.
function isProxyUnreachable(error: unknown) {
  const code = getTransportErrorCode(error);
  return (
    code === "ECONNREFUSED" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    code === "ETIMEDOUT" ||
    code === "ECONNRESET" ||
    code === "ENOTFOUND"
  );
}

/** Share the configured image connection, not the paid-image retry policy.
 * The reference reader validates each public URL and handles redirects and byte limits itself. */
export async function fetchReferenceResource(url: URL, options: RequestInit): Promise<Response> {
  const proxy = imageDownloadProxyUrl(url.toString());
  const request = { ...options, redirect: "manual" as const };
  if (proxy) {
    try { return await proxiedDownloadFetch(proxy)(url, request); }
    catch (error) {
      if (options.signal?.aborted || !isProxyUnreachable(error)) throw error;
    }
  }
  return fetch(url, request);
}

export async function downloadImageCandidate(
  url: string,
  options: {
    referer?: string;
    timeoutMs?: number;
    stallMs?: number;
    extraAttempts?: number;
    /** Total time allowed per attempt; the last entry repeats. */
    attemptTimeoutsMs?: number[];
    fetchImpl?: typeof fetch;
  } = {},
) {
  const proxyUrl = options.fetchImpl ? "" : imageDownloadProxyUrl(url);
  let fetchImpl = options.fetchImpl || (proxyUrl ? proxiedDownloadFetch(proxyUrl) : fetch);
  let viaProxy = Boolean(proxyUrl);
  const timeoutMs = options.timeoutMs || 120_000;
  const stallMs = options.stallMs || DOWNLOAD_STALL_MS;
  const extraAttempts = options.extraAttempts ?? DOWNLOAD_EXTRA_ATTEMPTS;
  // 2026-11-08: the provider returns ~11 MB PNG files (it ignores output_format=jpeg).
  // A fresh connection fetches one in 10-20 s; a slow one trickles past 120 s. Cut the
  // first tries early and keep the full allowance for the last try.
  const attemptTimeouts = options.attemptTimeoutsMs
    || [Math.min(timeoutMs, 60_000), Math.min(timeoutMs, 90_000), timeoutMs];
  const timeoutFor = (attempt: number) => attemptTimeouts[Math.min(attempt, attemptTimeouts.length - 1)];
  let referer = String(options.referer || "").trim();
  if (!referer) {
    try {
      referer = `${new URL(url).origin}/`;
    } catch {
      referer = "";
    }
  }
  const variants: RequestInit[] = [
    {},
    {
      headers: {
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36",
        ...(referer ? { Referer: referer } : {}),
      },
    },
  ];

  // One pass: plain request, then browser-like headers only after a 403.
  const downloadOnce = async (variantStart: number, attemptTimeoutMs: number) => {
    for (let index = variantStart; index < variants.length; index += 1) {
      const controller = new AbortController();
      const totalTimer = setTimeout(() => controller.abort(), attemptTimeoutMs);
      let stallTimer = setTimeout(() => controller.abort(), stallMs);
      const kick = () => { clearTimeout(stallTimer); stallTimer = setTimeout(() => controller.abort(), stallMs); };
      try {
        const response = await fetchImpl(url, { ...variants[index], signal: controller.signal });
        kick();
        if (response.ok) {
          const buffer = await readBodyWithStallGuard(response, controller, kick);
          if (!buffer.length) throw new Error("download returned an empty body");
          return { buffer, variant: index };
        }
        if (response.status !== 403 || index === variants.length - 1) {
          throw new DownloadHttpError(`download returned HTTP ${response.status}`);
        }
        await response.body?.cancel();
      } finally {
        clearTimeout(totalTimer);
        clearTimeout(stallTimer);
      }
    }
    throw new DownloadHttpError("image candidate download failed");
  };

  let variantStart = 0;
  for (let attempt = 0; ; attempt += 1) {
    const startedAt = Date.now();
    try {
      const { buffer } = await downloadOnce(variantStart, timeoutFor(attempt));
      if (attempt > 0) console.log("[image-candidate-download:recovered]", { attempt: attempt + 1, bytes: buffer.length, durationMs: Date.now() - startedAt });
      // What the provider actually returned (we ask for JPEG; a PNG here is ~3x the bytes).
      const head = buffer.subarray(0, 4).toString("hex");
      console.log("[image-candidate-download:done]", { format: head.startsWith("89504e47") ? "png" : head.startsWith("ffd8") ? "jpeg" : head.startsWith("52494646") ? "webp" : head,
        bytes: buffer.length, durationMs: Date.now() - startedAt, viaProxy, host: (() => { try { return new URL(url).hostname; } catch { return ""; } })() });
      return buffer;
    } catch (error) {
      if (viaProxy && isProxyUnreachable(error)) {
        console.warn("[image-candidate-download:proxy-unreachable]", { error: getTransportErrorCode(error), durationMs: Date.now() - startedAt });
        fetchImpl = fetch;
        viaProxy = false;
        attempt -= 1;
        continue;
      }
      const message = error instanceof Error ? error.message : String(error);
      // Signed URLs that answer 4xx will not start working on a second try.
      const retryable = !(error instanceof DownloadHttpError) || /HTTP 5\d\d/.test(message);
      if (!retryable || attempt >= extraAttempts) throw error;
      console.warn("[image-candidate-download:retry]", { attempt: attempt + 1, error: message, durationMs: Date.now() - startedAt });
      // If the plain request was refused before, go straight to browser headers.
      if (/HTTP 403/.test(message)) variantStart = 1;
    }
  }
}

type ProviderTraceContext = { enabled: boolean; traces: ProviderRequestTrace[] };
const providerTraceStorage = new AsyncLocalStorage<ProviderTraceContext>();
const providerTraceByResponse = new WeakMap<object, ProviderRequestTrace>();
const providerSecretsByResponse = new WeakMap<object, string[]>();
const imageProxyDispatchers = new Map<string, ProxyAgent>();

type ProviderTransportError = Error & {
  providerStage?: "connect" | "request";
  providerProxyEnabled?: boolean;
  providerConnectTimeoutMs?: number;
  providerRequestBodyBytes?: number;
};

function estimateRequestBodyBytes(body: RequestInit["body"]): number | undefined {
  if (body == null) return 0;
  if (typeof body === "string") return Buffer.byteLength(body, "utf8");
  if (body instanceof URLSearchParams) return Buffer.byteLength(body.toString(), "utf8");
  if (body instanceof ArrayBuffer) return body.byteLength;
  if (ArrayBuffer.isView(body)) return body.byteLength;
  if (typeof Blob !== "undefined" && body instanceof Blob) return body.size;
  return undefined;
}

function getTransportErrorCode(error: any) {
  const cause = error?.cause || error;
  const leaf = Array.isArray(cause?.errors) && cause.errors[0] ? cause.errors[0] : cause;
  return String(cause?.code || leaf?.code || error?.code || "").trim();
}

export type WindowsProxySettings = {
  enabled: boolean;
  proxyServer: string;
  proxyOverride: string;
};

let cachedWindowsProxy: { expiresAt: number; value: WindowsProxySettings } | null = null;

export function parseWindowsProxyRegistryOutput(stdout: string): WindowsProxySettings {
  const enabledMatch = stdout.match(/^\s*ProxyEnable\s+REG_DWORD\s+(0x[0-9a-f]+|\d+)/im);
  const serverMatch = stdout.match(/^\s*ProxyServer\s+REG_(?:SZ|EXPAND_SZ)\s+([^\r\n]+)/im);
  const overrideMatch = stdout.match(/^\s*ProxyOverride\s+REG_(?:SZ|EXPAND_SZ)\s+([^\r\n]+)/im);
  const enabledRaw = enabledMatch?.[1]?.trim() || "0";
  const enabledNum = enabledRaw.toLowerCase().startsWith("0x")
    ? parseInt(enabledRaw, 16)
    : Number(enabledRaw);
  return {
    enabled: Boolean(Number.isFinite(enabledNum) && enabledNum !== 0),
    proxyServer: (serverMatch?.[1] || "").trim(),
    proxyOverride: (overrideMatch?.[1] || "").trim(),
  };
}

function readWindowsSystemProxy(): WindowsProxySettings {
  if (process.platform !== "win32") {
    return { enabled: false, proxyServer: "", proxyOverride: "" };
  }
  const now = Date.now();
  if (cachedWindowsProxy && cachedWindowsProxy.expiresAt > now) {
    return cachedWindowsProxy.value;
  }
  let value: WindowsProxySettings = { enabled: false, proxyServer: "", proxyOverride: "" };
  try {
    const regExe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe");
    const stdout = execFileSync(
      regExe,
      ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings"],
      { encoding: "utf8", timeout: 1500, windowsHide: true },
    );
    value = parseWindowsProxyRegistryOutput(stdout);
  } catch {
    // Registry unavailable or restricted: fall back cleanly to direct connection.
  }
  cachedWindowsProxy = { expiresAt: now + WINDOWS_PROXY_CACHE_TTL_MS, value };
  return value;
}

function isLoopbackOrPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".invalid") ||
    host.endsWith(".test") ||
    host.endsWith(".example") ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.")
  ) {
    return true;
  }
  const m172 = host.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function shouldBypassProxy(
  hostname: string,
  port: string,
  bypassSpec: string,
): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isLoopbackOrPrivateHost(host)) return true;
  const spec = String(bypassSpec || "").trim();
  if (!spec) return false;
  const hostWithPort = port ? `${host}:${port}` : host;
  const entries = spec
    .split(/[;,\s]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  for (const entry of entries) {
    if (entry === "*") return true;
    if (entry === "<local>") {
      if (!host.includes(".")) return true;
      continue;
    }
    if (entry.includes("*")) {
      const escaped = entry.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      const re = new RegExp(`^${escaped}$`, "i");
      if (re.test(host) || re.test(hostWithPort)) return true;
      continue;
    }
    const clean = entry.startsWith(".") ? entry.slice(1) : entry;
    if (!clean) continue;
    if (clean.includes(":")) {
      if (hostWithPort === clean) return true;
      continue;
    }
    if (host === clean || host.endsWith(`.${clean}`)) return true;
  }
  return false;
}

export function normalizeHttpProxyUri(
  rawProxy: string,
  targetProtocol: "http:" | "https:",
): string {
  const raw = String(rawProxy || "").trim();
  if (!raw) return "";
  let selected = raw;
  // Windows ProxyServer can be "http=127.0.0.1:7897;https=127.0.0.1:7897;socks=127.0.0.1:7898"
  if (raw.includes("=")) {
    const map = new Map<string, string>();
    for (const part of raw.split(";")) {
      const eq = part.indexOf("=");
      if (eq <= 0) continue;
      const key = part.slice(0, eq).trim().toLowerCase();
      const val = part.slice(eq + 1).trim();
      if (key && val) map.set(key, val);
    }
    selected =
      (targetProtocol === "https:" ? map.get("https") : map.get("http")) ||
      map.get("http") ||
      map.get("https") ||
      "";
  }
  selected = selected.trim();
  if (!selected) return "";
  if (/^socks/i.test(selected)) return "";
  if (!/^https?:\/\//i.test(selected)) {
    if (selected.includes("://")) return "";
    selected = `http://${selected}`;
  }
  try {
    const parsed = new URL(selected);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    if (!parsed.hostname) return "";
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

export function resolveSystemProxyUrl(
  url: string,
  environment: NodeJS.ProcessEnv = process.env,
  windowsProxyOverride?: WindowsProxySettings | null,
): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
  const noProxy = String(environment.NO_PROXY || environment.no_proxy || "").trim();
  if (shouldBypassProxy(parsed.hostname, parsed.port, noProxy)) return "";

  const envCandidates =
    parsed.protocol === "https:"
      ? [
          environment.HTTPS_PROXY,
          environment.https_proxy,
          environment.ALL_PROXY,
          environment.all_proxy,
          environment.HTTP_PROXY,
          environment.http_proxy,
        ]
      : [
          environment.HTTP_PROXY,
          environment.http_proxy,
          environment.ALL_PROXY,
          environment.all_proxy,
        ];
  for (const candidate of envCandidates) {
    const normalized = normalizeHttpProxyUri(String(candidate || ""), parsed.protocol);
    if (normalized) return normalized;
  }

  const winProxy =
    windowsProxyOverride !== undefined ? windowsProxyOverride : readWindowsSystemProxy();
  if (!winProxy || !winProxy.enabled || !winProxy.proxyServer) return "";
  if (shouldBypassProxy(parsed.hostname, parsed.port, winProxy.proxyOverride)) return "";
  return normalizeHttpProxyUri(winProxy.proxyServer, parsed.protocol);
}

export function resolveProviderProxyUrl(
  url: string,
  environment: NodeJS.ProcessEnv = process.env,
  windowsProxyOverride?: WindowsProxySettings | null,
): string {
  return (
    resolveImageProviderProxyUrl(url, environment) ||
    resolveSystemProxyUrl(url, environment, windowsProxyOverride)
  );
}

export function convertFormDataForUndiciProxy(body: RequestInit["body"]) {
  if (typeof FormData === "undefined" || !(body instanceof FormData)) return body;

  const form = new UndiciFormData();
  for (const [name, value] of body.entries()) {
    if (typeof value === "string") {
      form.append(name, value);
      continue;
    }
    form.append(name, value as any, value.name || "blob");
  }
  return form;
}

export function resolveImageProviderProxyUrl(
  url: string,
  environment: NodeJS.ProcessEnv = process.env,
) {
  let hostname = "";
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
  if (hostname !== "api.vectorengine.ai") return "";
  return String(
    environment.IMAGE_HTTPS_PROXY ||
      environment.HTTPS_PROXY ||
      environment.HTTP_PROXY ||
      "",
  ).trim();
}

function normalizeProviderBaseUrl(value: unknown) {
  try {
    const url = new URL(String(value || ""));
    return url.host.toLowerCase();
  } catch {
    return "";
  }
}

export function applyServerProviderDefaults(
  body: unknown,
  environment: NodeJS.ProcessEnv = process.env,
) {
  if (!body || typeof body !== "object") return body;

  const defaultTextBaseUrl = String(environment.DEFAULT_TEXT_BASE_URL || "").trim();
  const defaultTextKey = String(environment.DEFAULT_TEXT_API_KEY || "").trim();
  const normalizedDefaultTextBaseUrl = normalizeProviderBaseUrl(defaultTextBaseUrl);
  const legacyTextBaseUrl = normalizeProviderBaseUrl("https://tokenstation.top");
  const legacyKey = String(environment.VECTORENGINE_IMAGE_API_KEY || "").trim();
  const defaultBaseUrl = String(
    environment.DEFAULT_IMAGE_BASE_URL || (legacyKey ? "https://api.vectorengine.ai" : ""),
  ).trim();
  const defaultKey = String(environment.DEFAULT_IMAGE_API_KEY || legacyKey).trim();
  const normalizedDefaultBaseUrl = normalizeProviderBaseUrl(defaultBaseUrl);
  const legacyDefaultBaseUrl = normalizeProviderBaseUrl("https://api.vectorengine.ai");

  const applyToSettings = (settings: unknown) => {
    if (!settings || typeof settings !== "object") return;
    const target = settings as Record<string, unknown>;
    const textApiType = String(target.textApiType || "custom").trim();
    const imageApiType = String(target.imageApiType || "custom").trim();
    const configVersion = Number(target.configVersion || 0);
    if (
      defaultTextBaseUrl &&
      defaultTextKey &&
      textApiType === "custom" &&
      configVersion > 0 &&
      configVersion < 47 &&
      normalizeProviderBaseUrl(target.textBaseUrl) === legacyTextBaseUrl &&
      normalizedDefaultTextBaseUrl !== legacyTextBaseUrl
    ) {
      target.textBaseUrl = defaultTextBaseUrl;
      target.textApiKey = defaultTextKey;
      target.textModel = String(target.textModel || "").trim() || "gpt-5.6-sol";
    } else if (
      defaultTextKey &&
      textApiType === "custom" &&
      configVersion > 0 && configVersion < 49 &&
      !String(target.textApiKey || "").trim() &&
      /^https:\/\/ahriapi\.com(?:\/v1)?\/?$/i.test(String(target.textBaseUrl || "")) &&
      /^https:\/\/cn\.ahriapi\.com(?:\/v1)?\/?$/i.test(defaultTextBaseUrl)
    ) {
      target.textBaseUrl = defaultTextBaseUrl;
      target.textApiKey = defaultTextKey;
    } else if (
      defaultTextBaseUrl &&
      defaultTextKey &&
      textApiType === "custom" &&
      !String(target.textApiKey || "").trim() &&
      normalizeProviderBaseUrl(target.textBaseUrl) === normalizedDefaultTextBaseUrl
    ) {
      target.textApiKey = defaultTextKey;
    }
    if (
      defaultBaseUrl &&
      defaultKey &&
      imageApiType === "custom" &&
      configVersion > 0 &&
      configVersion < 46 &&
      normalizeProviderBaseUrl(target.imageBaseUrl) === legacyDefaultBaseUrl &&
      normalizedDefaultBaseUrl !== legacyDefaultBaseUrl
    ) {
      target.imageBaseUrl = defaultBaseUrl;
      target.imageApiKey = defaultKey;
      target.imageModel = String(target.imageModel || "").trim() || DEFAULT_IMAGE_MODEL;
      return;
    }
    if (
      defaultBaseUrl &&
      defaultKey &&
      imageApiType === "custom" &&
      !String(target.imageApiKey || "").trim() &&
      normalizeProviderBaseUrl(target.imageBaseUrl) === normalizedDefaultBaseUrl
    ) {
      target.imageApiKey = defaultKey;
    }
    // Owner 2026-11-15 ("图片用 velonixo"): a browser still on the untouched front-end
    // image default (or no address) with no image key can never draw. Use the server's
    // configured image provider instead of failing with "missing image key".
    const imageBase = normalizeProviderBaseUrl(target.imageBaseUrl);
    if (
      defaultBaseUrl &&
      defaultKey &&
      imageApiType === "custom" &&
      !String(target.imageApiKey || "").trim() &&
      (!imageBase || imageBase === normalizeProviderBaseUrl(FRONTEND_DEFAULT_IMAGE_BASE_URL))
    ) {
      target.imageBaseUrl = defaultBaseUrl;
      target.imageApiKey = defaultKey;
    }
    if (
      configVersion > 0 &&
      configVersion < 48 &&
      imageApiType === "custom" &&
      normalizeProviderBaseUrl(target.imageBaseUrl) === normalizedDefaultBaseUrl &&
      String(target.imageModel || "").trim() === "gpt-image-2"
    ) {
      target.imageModel = DEFAULT_IMAGE_MODEL;
    }
  };

  const requestBody = body as Record<string, unknown>;
  applyToSettings(requestBody);
  applyToSettings(requestBody.settings);
  if (requestBody.sharedBody && typeof requestBody.sharedBody === "object") {
    applyToSettings((requestBody.sharedBody as Record<string, unknown>).settings);
  }
  return body;
}

export const applyServerImageProviderDefaults = applyServerProviderDefaults;

const playerTextAgent = new Agent({ headersTimeout: 0, bodyTimeout: 0 });

export async function fetchProviderRequest(url: string, init: RequestInit = {}, manualRetry = false): Promise<Response> {
  // Disable the direct transport's default header/body deadlines only for player-driven text.
  const directInit = manualRetry ? { ...init, dispatcher: playerTextAgent } : init;
  const parsed = new URL(url);
  const explicitImageProxy = resolveImageProviderProxyUrl(url);
  const proxyUrl = explicitImageProxy || resolveSystemProxyUrl(url);
  const proxyEnabled = Boolean(proxyUrl);
  const connectTimeoutMs = proxyEnabled
    ? (explicitImageProxy ? IMAGE_PROXY_CONNECT_TIMEOUT_MS : SYSTEM_PROXY_CONNECT_TIMEOUT_MS)
    : DEFAULT_DIRECT_CONNECT_TIMEOUT_MS;
  const requestBodyBytes = estimateRequestBodyBytes(init.body);
  const transport = proxyEnabled ? "undici-proxy" : "node-fetch";
  const startedAt = Date.now();
  const proxyHost = proxyUrl ? (() => { try { return new URL(proxyUrl).host; } catch { return ""; } })() : "";
  console.log("[provider:transport:start]", {
    hostname: parsed.hostname,
    path: parsed.pathname,
    method: String(init.method || "GET").toUpperCase(),
    transport,
    proxyEnabled,
    proxyHost,
    connectTimeoutMs,
    requestBodyBytes: requestBodyBytes ?? "unknown",
  });

  const annotateError = (error: any, usedProxy: boolean, timeoutUsed: number) => {
    const code = getTransportErrorCode(error);
    const stage = code === "UND_ERR_CONNECT_TIMEOUT" || code === "ETIMEDOUT"
      ? "connect"
      : "request";
    const annotated = error as ProviderTransportError;
    annotated.providerStage = stage;
    annotated.providerProxyEnabled = usedProxy;
    annotated.providerConnectTimeoutMs = timeoutUsed;
    annotated.providerRequestBodyBytes = requestBodyBytes;
    return { annotated, code, stage };
  };

  try {
    let response: Response;
    let finalTransport = transport;
    let finalProxyEnabled = proxyEnabled;
    if (!proxyUrl) {
      response = await fetch(url, directInit);
    } else {
      const dispatcherKey = `${proxyUrl}#${connectTimeoutMs}`;
      let dispatcher = imageProxyDispatchers.get(dispatcherKey);
      if (!dispatcher) {
        dispatcher = new ProxyAgent({
          uri: proxyUrl,
          connectTimeout: connectTimeoutMs,
          headersTimeout: 0,
          bodyTimeout: 0,
        });
        imageProxyDispatchers.set(dispatcherKey, dispatcher);
      }
      try {
        // Node's built-in fetch and the installed undici package use different
        // dispatcher interfaces. Keep the proxy agent and fetch implementation from
        // the same undici package so proxied requests remain compatible.
        response = await undiciFetch(
          url,
          { ...init, body: convertFormDataForUndiciProxy(init.body), dispatcher } as any,
        ) as unknown as Response;
      } catch (proxyError: any) {
        if (!init.signal?.aborted && isProxyUnreachable(proxyError)) {
          const proxyCode = getTransportErrorCode(proxyError) || "proxy_unreachable";
          console.warn("[provider:transport:proxy-fallback]", {
            hostname: parsed.hostname,
            path: parsed.pathname,
            proxyHost,
            proxyCode,
            durationMs: Date.now() - startedAt,
          });
          try {
            response = await fetch(url, directInit);
            finalTransport = "node-fetch-fallback";
            finalProxyEnabled = false;
          } catch (directError: any) {
            const { annotated, code, stage } = annotateError(
              directError,
              false,
              DEFAULT_DIRECT_CONNECT_TIMEOUT_MS,
            );
            (annotated as any).providerProxyFallbackFailed = `${proxyHost} (${proxyCode})`;
            console.error("[provider:transport:error]", {
              hostname: parsed.hostname,
              path: parsed.pathname,
              transport: "node-fetch-fallback",
              proxyEnabled: false,
              proxyFallbackFrom: proxyHost,
              connectTimeoutMs: DEFAULT_DIRECT_CONNECT_TIMEOUT_MS,
              requestBodyBytes: requestBodyBytes ?? "unknown",
              durationMs: Date.now() - startedAt,
              stage,
              code: code || "fetch_failed",
              message: String(directError?.message || code || "fetch failed").slice(0, 240),
            });
            throw annotated;
          }
        } else {
          throw proxyError;
        }
      }
    }

    console.log("[provider:transport:headers]", {
      hostname: parsed.hostname,
      path: parsed.pathname,
      transport: finalTransport,
      proxyEnabled: finalProxyEnabled,
      durationMs: Date.now() - startedAt,
      status: response.status,
    });
    return response;
  } catch (error: any) {
    if ((error as any)?.providerProxyFallbackFailed) throw error;
    const { annotated, code, stage } = annotateError(error, proxyEnabled, connectTimeoutMs);
    console.error("[provider:transport:error]", {
      hostname: parsed.hostname,
      path: parsed.pathname,
      transport,
      proxyEnabled,
      connectTimeoutMs,
      requestBodyBytes: requestBodyBytes ?? "unknown",
      durationMs: Date.now() - startedAt,
      stage,
      code: code || "fetch_failed",
      message: String(error?.message || code || "fetch failed").slice(0, 240),
    });
    throw annotated;
  }
}

export function runWithProviderTrace<T>(enabled: boolean, task: () => T): T {
  return providerTraceStorage.run({ enabled, traces: [] }, task);
}

export function attachProviderTrace<T>(payload: T): T & { providerTrace?: ProviderRequestTrace[] } {
  const context = providerTraceStorage.getStore();
  if (!context?.enabled || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    return payload as T & { providerTrace?: ProviderRequestTrace[] };
  }
  return { ...payload, providerTrace: context.traces.map((trace) => ({ ...trace })) };
}

function requestBodySize(body: BodyInit | null | undefined) {
  if (!body) return 0;
  if (typeof body === "string") return Buffer.byteLength(body);
  if (Buffer.isBuffer(body)) return body.byteLength;
  if (body instanceof URLSearchParams) return Buffer.byteLength(body.toString());
  if (body instanceof Blob) return body.size;
  if (body instanceof FormData) {
    let bytes = 0;
    for (const [, value] of body.entries()) {
      bytes += typeof value === "string" ? Buffer.byteLength(value) : value.size;
    }
    return bytes;
  }
  if (ArrayBuffer.isView(body)) return body.byteLength;
  if (body instanceof ArrayBuffer) return body.byteLength;
  return 0;
}

function requestModel(body: BodyInit | null | undefined) {
  try {
    if (typeof body === "string") return String(JSON.parse(body)?.model || "");
    if (body instanceof FormData) return String(body.get("model") || "");
  } catch {
    // Diagnostics must never change the provider request.
  }
  return "";
}

function providerName(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return String(url || "unknown-provider").slice(0, 120);
  }
}

function startProviderTrace(params: {
  url: string;
  init: RequestInit;
  label: string;
  selectedIndex: number;
  candidateCount: number;
  attempt: number;
  maxAttempts: number;
  queueStartedAt: number;
}) {
  const context = providerTraceStorage.getStore();
  if (!context?.enabled) return null;
  const slot = params.selectedIndex >= 0 ? params.selectedIndex + 1 : 0;
  const trace: ProviderRequestTrace = {
    id: `provider_${params.queueStartedAt}_${context.traces.length + 1}`,
    label: params.label,
    provider: providerName(params.url),
    keySlot: slot ? `槽位 ${slot}/${Math.max(slot, params.candidateCount)}` : "未配置",
    ...(slot ? {
      keyFingerprint: createHash("sha256")
        .update(new Headers(params.init.headers).get("authorization")?.replace(/^Bearer\s+/i, "") || "")
        .digest("hex").slice(0, 12),
    } : {}),
    model: requestModel(params.init.body),
    attempt: params.attempt,
    maxAttempts: params.maxAttempts,
    uploadBytes: requestBodySize(params.init.body),
    queueStartedAt: params.queueStartedAt,
    status: "queued",
  };
  context.traces.push(trace);
  return trace;
}

function finishProviderTrace(resp: object, error?: unknown) {
  const trace = providerTraceByResponse.get(resp);
  const secrets = providerSecretsByResponse.get(resp) || [];
  providerSecretsByResponse.delete(resp);
  if (!trace) return;
  trace.completedAt = Date.now();
  if (error) {
    trace.status = "failed";
    trace.error = sanitizeProviderDiagnostic(error instanceof Error ? error.message : String(error), secrets, 500);
  }
  providerTraceByResponse.delete(resp);
}

function sanitizeProviderDiagnostic(value: unknown, secrets: string[], limit: number) {
  let text = typeof value === "string" ? value : "";
  for (const secret of [...secrets].filter(Boolean).sort((a, b) => b.length - a.length)) {
    text = text.replaceAll(secret, "[redacted]");
  }
  return text
    .replace(/sk-[a-zA-Z0-9_-]+/g, "[redacted]")
    .replace(/Bearer\s+[^\s"',;]+/gi, "Bearer [redacted]")
    .replace(/((?:api[_-]?key|access[_-]?token)\s*["']?\s*[:=]\s*["']?)[^\s"',;]+/gi, "$1[redacted]")
    .replace(/\s+/g, " ").trim().slice(0, limit);
}

function providerResponseFailureStatus(payload: any): "failed" | "incomplete" | "error" | null {
  const data = payload?.response || payload;
  if (payload?.type === "response.failed" || data?.status === "failed") return "failed";
  if (payload?.type === "response.incomplete" || data?.status === "incomplete") return "incomplete";
  if (payload?.type === "error" || payload?.error || data?.error) return "error";
  return null;
}

export class ProviderResponseError extends Error {
  constructor(
    readonly responseStatus: "failed" | "incomplete" | "error",
    readonly detail: { code?: string; reason?: string; message?: string },
  ) {
    super("供应商模型响应失败或未完成：" + JSON.stringify({ status: responseStatus, ...detail }));
    this.name = "ProviderResponseError";
  }
}

function createResponsesSseReader(onEvent: (event: any) => void) {
  let line = "", eventName = "", skipLf = false;
  let data: string[] = [];
  const invalid = () => new Error("Responses SSE 缺少完整有效终态，未接受部分正文。");
  const consumeLine = () => {
    if (line) {
      const colon = line.indexOf(":");
      const field = colon < 0 ? line : line.slice(0, colon);
      const value = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
      if (field === "event") eventName = value;
      if (field === "data") data.push(value);
      return undefined;
    }
    const name = eventName, text = data.join("\n");
    eventName = "";
    data = [];
    if (!text || text.trim() === "[DONE]") return undefined;
    let payload: any;
    try { payload = JSON.parse(text); } catch { throw invalid(); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw invalid();
    if (name && payload.type && name !== payload.type) throw invalid();
    const event = name ? { ...payload, type: name } : payload;
    onEvent(event);
    if (providerResponseFailureStatus(event)) return event;
    const response = event.type === "response.completed" ? event.response
      : event.type == null && event.status === "completed" ? event : undefined;
    if (!response && event.type !== "response.completed") return undefined;
    if (!response || response.status !== "completed" ||
        (!Array.isArray(response.output) && typeof response.output_text !== "string")) throw invalid();
    return event;
  };
  return {
    push(text: string): any | undefined {
      let start = 0;
      for (let index = 0; index < text.length; index++) {
        if (skipLf) {
          skipLf = false;
          if (text[index] === "\n") { start = index + 1; continue; }
        }
        if (text[index] !== "\r" && text[index] !== "\n") continue;
        line += text.slice(start, index);
        const event = consumeLine();
        line = "";
        skipLf = text[index] === "\r";
        start = index + 1;
        // The first complete terminal wins, independent of transport chunk boundaries.
        if (event) return event;
      }
      line += text.slice(start);
      return undefined;
    },
    finish(text: string) {
      // Preserve gateways that label an ordinary JSON body as text/event-stream.
      try { JSON.parse(text); } catch { throw invalid(); }
      return text;
    },
  };
}

async function readUpstreamResponseText(
  resp: any,
  serviceName: string,
  timeoutMs: number | null,
  signal?: AbortSignal,
  responsesSse = false,
  onResponsesEvent?: (event: any) => void,
): Promise<string> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const startedAt = Date.now();
  const reader = resp.body?.getReader?.();
  const trace = providerTraceByResponse.get(resp);
  const isSse = resp.headers.get("content-type")?.includes("text/event-stream");
  let eventBuffer = "";
  let eventName = "";
  let lastLogAt = startedAt;
  let aborted = false;
  let abort: (() => void) | undefined;
  const cancel = () => {
    if (aborted) return;
    aborted = true;
    try {
      void Promise.resolve(reader ? reader.cancel() : resp.body?.cancel?.()).catch(() => undefined);
    } catch {
      // Cleanup must not swallow a timeout or cancellation.
    }
  };
  const trackEvent = (event: any, type = event?.type) => {
    onResponsesEvent?.(event);
    if (!trace || !/^(?:response\.[a-z_.]{1,80}|error)$/.test(type)) return;
    trace.lastSseEventType = type;
    trace.lastSseEventAt = Date.now();
    const counts = trace.sseEventCounts ??= {};
    if (Object.keys(counts).length < 80 || type in counts) {
      counts[type] = (counts[type] || 0) + 1;
    }
    if (type === "response.output_text.delta" && typeof event.delta === "string") {
      trace.outputTextChars = (trace.outputTextChars || 0) + event.delta.length;
    }
  };
  const terminalReader = responsesSse && isSse && resp.ok ? createResponsesSseReader(trackEvent) : undefined;
  const trackChunk = (value: Uint8Array, decoded: string) => {
    if (!trace) return terminalReader?.push(decoded);
    trace.bodyBytesReceived = (trace.bodyBytesReceived || 0) + value.byteLength;
    trace.bodyChunksReceived = (trace.bodyChunksReceived || 0) + 1;
    trace.firstBodyByteAt ??= Date.now();
    trace.lastBodyByteAt = Date.now();
    const terminal = terminalReader?.push(decoded);
    if (isSse && !terminalReader) {
      const lines = (eventBuffer + decoded).split("\n");
      eventBuffer = lines.pop() || "";
      // Diagnostics must not retain arbitrarily large non-SSE lines.
      if (eventBuffer.length > 1_000_000) eventBuffer = "";
      for (const line of lines) {
        if (!line.trim()) eventName = "";
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        if (!line.startsWith("data:")) continue;
        try {
          const event = JSON.parse(line.slice(5).trim());
          const type = eventName || event.type;
          trackEvent(event, type);
        } catch {
          // Heartbeats and [DONE] are not JSON events.
        }
      }
    }
    if (Date.now() - lastLogAt >= 30000) {
      lastLogAt = Date.now();
      console.log("[perf:upstream-body] progress", {
        serviceName, durationMs: lastLogAt - startedAt,
        bytesReceived: trace.bodyBytesReceived, outputTextChars: trace.outputTextChars || 0,
        lastEventType: trace.lastSseEventType, eventCounts: trace.sseEventCounts,
      });
    }
    return terminal;
  };
  try {
    const interruption = new Promise<string>((_, reject) => {
      abort = () => {
        reject(signal?.reason instanceof Error ? signal.reason : new Error(`${serviceName} cancelled`));
        cancel();
      };
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
      if (timeoutMs !== null) timeoutId = setTimeout(() => {
        console.warn("[perf:upstream-body] timeout", {
          serviceName,
          timeoutMs,
          durationMs: Date.now() - startedAt,
          bytesReceived: trace?.bodyBytesReceived || 0,
          lastBodyByteAt: trace?.lastBodyByteAt,
          outputTextChars: trace?.outputTextChars || 0,
          lastEventType: trace?.lastSseEventType,
        });
        reject(new Error(`${serviceName} response body timed out after ${timeoutMs}ms`));
        cancel();
      }, timeoutMs);
      });
    const read = async () => {
      if (!reader) {
        const text = await resp.text();
        const terminal = terminalReader?.push(text);
        if (terminal) { cancel(); return JSON.stringify(terminal); }
        return terminalReader ? terminalReader.finish(text) : text;
      }
      const decoder = new TextDecoder();
      const parts: string[] = [];
      while (!aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        const decoded = decoder.decode(value, { stream: true });
        parts.push(decoded);
        const terminal = trackChunk(value, decoded);
        if (terminal) { cancel(); return JSON.stringify(terminal); }
      }
      const text = parts.join("") + decoder.decode();
      return terminalReader && !aborted ? terminalReader.finish(text) : text;
    };
    return await Promise.race([interruption, read()]);
  } catch (error) {
    if (terminalReader) cancel();
    throw error;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (abort) signal?.removeEventListener("abort", abort);
    if (terminalReader) {
      try { reader?.releaseLock(); } catch { /* Preserve the terminal result or original interruption. */ }
    } else reader?.releaseLock();
  }
}

export async function safeFetchJson(
  resp: any,
  serviceName: string,
  options: { bodyTimeoutMs?: number | null; signal?: AbortSignal; responsesSse?: boolean; onResponsesEvent?: (event: any) => void } = {},
): Promise<any> {
  const contentType = resp.headers.get("content-type") || "";
  if (options.bodyTimeoutMs === null && !options.signal) throw new Error("Activity-controlled response reading requires a cancellation signal.");
  const bodyTimeoutMs = options.bodyTimeoutMs === null ? null : Math.max(
    1,
    Math.floor(Number(options.bodyTimeoutMs) || DEFAULT_UPSTREAM_BODY_TIMEOUT_MS),
  );
  let text = "";
  const secrets = providerSecretsByResponse.get(resp) || [];
  try {
    text = await readUpstreamResponseText(resp, serviceName, bodyTimeoutMs, options.signal, options.responsesSse, options.onResponsesEvent);

    if (!resp.ok) {
      let detail = "";
      try {
        const data = JSON.parse(text);
        detail = sanitizeProviderDiagnostic(data?.error?.message || data?.message || data?.error, secrets, 400);
      } catch {
        // An HTTP error body is not diagnostic output.
      }
      throw new Error(`${serviceName} error ${resp.status}: ${detail || sanitizeProviderDiagnostic(resp.statusText, secrets, 120) || "Request failed"}`);
    }

    let data: any;
    if (!contentType.includes("application/json")) {
      if (text.includes("<!doctype html>") || text.includes("<!DOCTYPE html>")) {
        throw new Error(`您填写的自定义大模型接口 (${serviceName}) 返回了 HTML 页面而非 JSON，这通常是因为当前提供的 Base URL（例如忘记带 /v1 或者多了额外的子路径）或 API Key 不正确，或者请求被防火墙拦截，请检查并修正设置。`);
      }
      data = parseJsonFromNonJsonText(text);
      if (!data) throw new Error(`${serviceName} 预期返回 JSON 格式，但实际上返回了非 JSON 格式内容。`);
    } else {
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`解析 ${serviceName} 接口返回的 JSON 失败。`);
      }
    }
    if (!contentType.includes("text/event-stream")) options.onResponsesEvent?.(data);
    const failureStatus = providerResponseFailureStatus(data);
    if (failureStatus) {
      const response = data?.response || data;
      const failure = response?.error || data?.error || data;
      throw new ProviderResponseError(failureStatus, {
        code: sanitizeProviderDiagnostic(failure?.code, secrets, 80) || undefined,
        reason: sanitizeProviderDiagnostic(response?.incomplete_details?.reason || data?.incomplete_details?.reason, secrets, 120) || undefined,
        message: sanitizeProviderDiagnostic(typeof failure === "string" ? failure : failure?.message, secrets, 240) || undefined,
      });
    }
    finishProviderTrace(resp);
    return data;
  } catch (error) {
    finishProviderTrace(resp, error);
    throw error;
  }
}

const apiKeyPools = new WeakMap<object, string[]>();
type ProviderHeaders = Record<string, string>;

function splitApiKeyCandidates(value: unknown): string[] {
  return String(value || "")
    .split(/[\s,;|]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function attachApiKeyPool(headers: ProviderHeaders, apiKey?: string) {
  const candidates = splitApiKeyCandidates(apiKey);
  if (candidates.length > 1) {
    apiKeyPools.set(headers, candidates.slice(1));
  }
  return headers;
}

export function authHeaders(apiKey?: string): ProviderHeaders {
  const [primary] = splitApiKeyCandidates(apiKey);
  return attachApiKeyPool(
    primary ? { Authorization: `Bearer ${primary}` } : {},
    apiKey,
  );
}

export function jsonHeaders(apiKey?: string): ProviderHeaders {
  return attachApiKeyPool(
    {
      "Content-Type": "application/json",
      ...authHeaders(apiKey),
    },
    apiKey,
  );
}

// Player image-quality setting (settings.imageQuality, Settings > 图像 API).
// "" keeps each task's program default; "none" never sends the parameter;
// any other value replaces the default on every image request.
export function resolveImageQuality(settings: any, programDefault?: string): string | undefined {
  const chosen = String(settings?.imageQuality || "").trim().slice(0, 40);
  if (!chosen) return programDefault;
  return chosen === "none" ? undefined : chosen;
}

// RULES G46 (2026-12-10): velonixo / -max models (e.g. gpt-image-2.6-sunburst-max)
// run a dramatically sharper, lower-drift 95s tier only when quality="max" is explicitly sent;
// other providers fall back to "high".
export function defaultPanoramaImageQuality(model?: string, baseUrl?: string): string {
  const normalizedModel = String(model || "").trim().toLowerCase();
  const hostname = (() => {
    try {
      return new URL(String(baseUrl || "")).hostname.toLowerCase();
    } catch {
      return "";
    }
  })();
  if (normalizedModel.endsWith("-max") || hostname.includes("velonixo")) {
    return "max";
  }
  return "high";
}

export const IMAGE_GLOBAL_VISIBLE_CONTENT_PROMPT =
  "只画当前提示中明确要求的可见内容。";
export const IMAGE2_GLOBAL_QUALITY_PROMPT = IMAGE_PROMPT_QUALITY_RULE;
export const OPAQUE_IMAGE_OUTPUT_FORMAT = "jpeg" as const;
export const OPAQUE_IMAGE_OUTPUT_COMPRESSION = 95;

export function isImage2Model(model: string | undefined): boolean {
  const normalized = String(model || "").trim().toLowerCase();
  return (
    normalized === "image2" ||
    normalized === "gpt-image-2" ||
    normalized.startsWith("gpt-image-2.5-")
  );
}

export function appendImage2GlobalQualityPrompt(
  _model: string | undefined,
  prompt: string,
): string {
  return appendGlobalImagePromptRules(prompt, true);
}

export function appendGlobalImagePromptRules(prompt: string, includeQualityRule: boolean): string {
  const cleanPrompt = String(prompt || "").trim();
  const promptWithQuality = includeQualityRule
    ? placeImagePromptQualityAfterStyle(cleanPrompt)
    : cleanPrompt;
  const missingRules = [
    // 2026-10-23: the author removed this stock sentence from base panoramas.
    // Character, map and other image requests retain their existing boundary.
    ...(!isAssembledCreatorPanoramaPrompt(cleanPrompt) ? [IMAGE_GLOBAL_VISIBLE_CONTENT_PROMPT] : []),
    ...(includeQualityRule ? [IMAGE2_GLOBAL_QUALITY_PROMPT] : []),
  ].filter((rule) => !promptWithQuality.includes(rule));
  return [promptWithQuality, ...missingRules].filter(Boolean).join("\n\n");
}

function requestUrlLooksLikeImageEndpoint(url: string): boolean {
  const normalized = String(url || "").toLowerCase();
  return (
    normalized.includes("/images/generations") ||
    normalized.includes("/images/edits") ||
    normalized.includes("/generate")
  );
}

function payloadHasImageGenerationTool(payload: any): boolean {
  return Array.isArray(payload?.tools) &&
    payload.tools.some((tool: any) => tool?.type === "image_generation");
}

function appendFirstImagePromptText(
  value: any,
  includeQualityRule: boolean,
): 0 | 1 | 2 {
  if (!value || typeof value === "string") return 0;

  if (Array.isArray(value)) {
    for (const item of value) {
      const result = appendFirstImagePromptText(item, includeQualityRule);
      if (result) return result;
    }
    return 0;
  }

  if (typeof value !== "object") return 0;

  if (
    (value.type === "input_text" || value.type === "text") &&
    typeof value.text === "string"
  ) {
    const next = appendGlobalImagePromptRules(value.text, includeQualityRule);
    if (next !== value.text) {
      value.text = next;
      return 2;
    }
    return 1;
  }

  if (typeof value.input === "string") {
    const next = appendGlobalImagePromptRules(value.input, includeQualityRule);
    if (next !== value.input) {
      value.input = next;
      return 2;
    }
    return 1;
  }

  return appendFirstImagePromptText(value.input, includeQualityRule) ||
    appendFirstImagePromptText(value.messages, includeQualityRule) ||
    appendFirstImagePromptText(value.content, includeQualityRule);
}

export function applyImage2GlobalQualityPromptToRequest(
  url: string,
  init: RequestInit,
  options: { disableImage2GlobalQualityPrompt?: boolean } = {},
): RequestInit {
  const includeQualityRule = !options.disableImage2GlobalQualityPrompt;

  const body: any = init.body;

  if (typeof body === "string") {
    let payload: any;
    try {
      payload = JSON.parse(body);
    } catch {
      return init;
    }

    const isImageRequest =
      requestUrlLooksLikeImageEndpoint(url) || payloadHasImageGenerationTool(payload);
    if (!isImageRequest) return init;

    let changed = false;
    if (typeof payload.prompt === "string") {
      const next = appendGlobalImagePromptRules(payload.prompt, includeQualityRule);
      if (next !== payload.prompt) {
        payload.prompt = next;
        changed = true;
      }
    }
    if (payloadHasImageGenerationTool(payload)) {
      changed = appendFirstImagePromptText(payload, includeQualityRule) === 2 || changed;
    }

    return changed ? { ...init, body: JSON.stringify(payload) } : init;
  }

  if (
    body &&
    requestUrlLooksLikeImageEndpoint(url) &&
    typeof body.get === "function" &&
    typeof body.set === "function"
  ) {
    const promptValue = body.get("prompt");
    if (typeof promptValue === "string") {
      const next = appendGlobalImagePromptRules(promptValue, includeQualityRule);
      if (next !== promptValue) body.set("prompt", next);
    }
  }

  return init;
}

/**
 * Ask compatible image providers to encode opaque generated images before they
 * cross the network. Transparent masks/cutouts are produced locally and do
 * not pass through this request helper.
 */
function providerPrefersInlineImageResponse(url: string) {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return hostname === "ahriapi.com" || hostname.endsWith(".ahriapi.com");
  } catch {
    return false;
  }
}

export function applyOpaqueImageOutputFormatToRequest(
  url: string,
  init: RequestInit,
): RequestInit {
  const body: any = init.body;
  const preferInlineResponse = providerPrefersInlineImageResponse(url);

  if (typeof body === "string") {
    let payload: any;
    try {
      payload = JSON.parse(body);
    } catch {
      return init;
    }

    const imageTool = Array.isArray(payload?.tools)
      ? payload.tools.find((tool: any) => tool?.type === "image_generation")
      : null;
    const isImageRequest = requestUrlLooksLikeImageEndpoint(url) || Boolean(imageTool);
    if (!isImageRequest) return init;

    const transparentOutput =
      imageTool
        ? imageTool.output_format === "png" && imageTool.background === "transparent"
        : payload.output_format === "png" && payload.background === "transparent";
    if (transparentOutput) {
      if (preferInlineResponse && payload.response_format !== "b64_json") {
        payload.response_format = "b64_json";
        return { ...init, body: JSON.stringify(payload) };
      }
      return init;
    }

    let changed = false;
    if (imageTool) {
      if (imageTool.output_format !== OPAQUE_IMAGE_OUTPUT_FORMAT) {
        imageTool.output_format = OPAQUE_IMAGE_OUTPUT_FORMAT;
        changed = true;
      }
      if (imageTool.output_compression !== OPAQUE_IMAGE_OUTPUT_COMPRESSION) {
        imageTool.output_compression = OPAQUE_IMAGE_OUTPUT_COMPRESSION;
        changed = true;
      }
    }
    // /responses keeps image settings on the image_generation tool. The
    // /images/* endpoints read the same fields at the request level.
    if (!imageTool && !String(url).toLowerCase().includes("/responses")) {
      if (payload.output_format !== OPAQUE_IMAGE_OUTPUT_FORMAT) {
        payload.output_format = OPAQUE_IMAGE_OUTPUT_FORMAT;
        changed = true;
      }
      if (payload.output_compression !== OPAQUE_IMAGE_OUTPUT_COMPRESSION) {
        payload.output_compression = OPAQUE_IMAGE_OUTPUT_COMPRESSION;
        changed = true;
      }
      if (preferInlineResponse && payload.response_format !== "b64_json") {
        payload.response_format = "b64_json";
        changed = true;
      }
    }
    return changed ? { ...init, body: JSON.stringify(payload) } : init;
  }

  if (
    body &&
    requestUrlLooksLikeImageEndpoint(url) &&
    typeof body.get === "function" &&
    typeof body.set === "function"
  ) {
    if (
      body.get("output_format") === "png" &&
      body.get("background") === "transparent"
    ) {
      if (preferInlineResponse) body.set("response_format", "b64_json");
      return init;
    }
    body.set("output_format", OPAQUE_IMAGE_OUTPUT_FORMAT);
    body.set("output_compression", String(OPAQUE_IMAGE_OUTPUT_COMPRESSION));
    if (preferInlineResponse) body.set("response_format", "b64_json");
  }

  return init;
}

export function summarizeUpstreamError(data: any): string {
  const detail =
    data?.error?.message ||
    data?.message ||
    (typeof data?.error === "string" ? data.error : "");

  const text = detail || JSON.stringify(data);
  return text.length > 500 ? `${text.slice(0, 500)}...` : text;
}

export function describeNetworkError(url: string, error: any): string {
  const parsed = new URL(url);
  const cause = error?.cause || error;
  const leafCause = Array.isArray(cause?.errors) && cause.errors[0] ? cause.errors[0] : cause;
  const code = cause?.code || leafCause?.code || error?.code || "fetch_failed";
  const address = cause?.address || leafCause?.address;
  const port = cause?.port || leafCause?.port;
  const target = `${parsed.hostname}${parsed.pathname}`;
  const addressText = address ? ` (${address}${port ? `:${port}` : ""})` : "";
  const stage = String(error?.providerStage || "");
  const connectTimeoutMs = Number(error?.providerConnectTimeoutMs);
  const requestBodyBytes = Number(error?.providerRequestBodyBytes);
  const proxyFallbackFailed = String(error?.providerProxyFallbackFailed || "");
  const timeoutText = Number.isFinite(connectTimeoutMs) && connectTimeoutMs > 0
    ? `${Math.round(connectTimeoutMs / 1000)} 秒`
    : "连接等待";
  const bodyText = Number.isFinite(requestBodyBytes) && requestBodyBytes >= 0
    ? `本次请求正文约 ${(requestBodyBytes / 1024).toFixed(1)} KB。`
    : "";
  const proxyText = proxyFallbackFailed
    ? `系统代理 ${proxyFallbackFailed} 未响应，已尝试直连仍失败；请检查代理软件是否运行。`
    : error?.providerProxyEnabled === true
      ? "请求已通过代理转发。"
      : error?.providerProxyEnabled === false
        ? "请求当前为直连。"
        : "";

  if (
    code === "EACCES" &&
    typeof address === "string" &&
    address.startsWith("198.18.")
  ) {
    return `无法连接 ${target}${addressText}: 系统网络层拒绝连接。这个域名当前被解析到 198.18.x.x，通常是 Clash/VPN/TUN/fake-ip 代理地址；请检查代理、TUN、防火墙或 Node 是否被允许联网。`;
  }

  if (code === "EACCES") {
    return `无法连接 ${target}${addressText}: 系统网络层拒绝连接，请检查代理、防火墙或 Node 联网权限。`;
  }

  if (code === "ENOTFOUND") {
    return `无法解析 ${parsed.hostname}: DNS 查询失败，请检查 Base URL 或网络/DNS 设置。${proxyText}`;
  }

  if (
    code === "ECONNREFUSED" &&
    !isLoopbackOrPrivateHost(parsed.hostname) &&
    (address === "127.0.1.1" || address === "127.0.0.1" || address === "::" || address === "::1")
  ) {
    return `无法连接 ${target}${addressText}: 该域名直连被解析到本地地址，通常需要开启系统代理或 VPN 后重试。${proxyText}`;
  }

  if (code === "ETIMEDOUT" || code === "UND_ERR_CONNECT_TIMEOUT") {
    if (stage === "connect") {
      return `连接 ${target}${addressText} 超时（连接阶段，${timeoutText}）。连接尚未建立，请求正文还没有开始上传；${bodyText}${proxyText}`;
    }
    return `连接 ${target}${addressText} 超时，请检查代理、网络或服务商状态。${bodyText}${proxyText}`;
  }

  return `无法连接 ${target}${addressText}: ${error?.message || code}${proxyText ? `（${proxyText}）` : ""}`;
}

export function buildPromptImageRequest(
  baseUrl: string,
  apiKey: string,
  payload: {
    model: string;
    prompt: string;
    size?: string;
    n?: number;
    quality?: string;
    seed?: number;
    /** "opaque" stops the model from choosing a transparent reply on its own (RULES P15). */
    background?: "opaque";
  },
): { url: string; init: RequestInit; bridgedToEdit: boolean } {
  const hostname = (() => {
    try {
      return new URL(baseUrl).hostname.toLowerCase();
    } catch {
      return "";
    }
  })();
  const bridgeToEdit =
    payload.model.trim().toLowerCase() === "gpt-image-2" &&
    hostname === "api.vectorengine.cn";

  if (!bridgeToEdit) {
    const requestPayload =
      hostname === "tokenstation.top" && payload.model.trim().toLowerCase() === "gpt-image-2"
        ? {
            model: payload.model,
            prompt: payload.prompt,
            ...(payload.size ? { size: payload.size } : {}),
            output_format: OPAQUE_IMAGE_OUTPUT_FORMAT,
            output_compression: OPAQUE_IMAGE_OUTPUT_COMPRESSION,
            moderation: "auto",
            quality: payload.quality || "auto",
            response_format: "b64_json",
            ...(payload.n && payload.n > 1 ? { n: payload.n } : {}),
            ...(payload.background ? { background: payload.background } : {}),
          }
        : payload;
    return {
      url: resolveImageGenerationsUrl(baseUrl),
      init: {
        method: "POST",
        headers: jsonHeaders(apiKey),
        body: JSON.stringify(requestPayload),
      },
      bridgedToEdit: false,
    };
  }

  const blank = new Blob([Buffer.from(EMPTY_PROMPT_EDIT_PNG_BASE64, "base64")], {
    type: "image/png",
  });
  const form = new FormData();
  form.set("model", payload.model);
  form.set("prompt", payload.prompt);
  form.set("output_format", OPAQUE_IMAGE_OUTPUT_FORMAT);
  form.set("output_compression", String(OPAQUE_IMAGE_OUTPUT_COMPRESSION));
  if (payload.size) form.set("size", payload.size);
  if (payload.n) form.set("n", String(payload.n));
  if (payload.quality) form.set("quality", payload.quality);
  form.append("image", blank, "empty-canvas.png");
  form.append("mask", blank, "empty-mask.png");
  return {
    url: resolveImageEditsUrl(baseUrl),
    init: { method: "POST", headers: authHeaders(apiKey), body: form },
    bridgedToEdit: true,
  };
}

function extractTextFromParts(parts: any[]): string {
  return parts
    .map((part) => {
      if (typeof part === "string") return part;
      if (typeof part?.text === "string") return part.text;
      if (typeof part?.content === "string") return part.content;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

export function extractChatCompletionText(data: any): string {
  const choice = data?.choices?.[0];
  const message = choice?.message;
  const content = message?.content ?? choice?.text;

  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const text = extractTextFromParts(content);
    if (text) return text;
  }

  if (typeof data?.output_text === "string") return data.output_text;
  if (Array.isArray(data?.output)) {
    const text = data.output
      .map((item: any) => {
        if (typeof item?.content === "string") return item.content;
        if (Array.isArray(item?.content)) return extractTextFromParts(item.content);
        if (typeof item?.text === "string") return item.text;
        return "";
      })
      .filter(Boolean)
      .join("\n");
    if (text) return text;
  }

  const geminiPartText = data?.candidates?.[0]?.content?.parts;
  if (Array.isArray(geminiPartText)) {
    const text = extractTextFromParts(geminiPartText);
    if (text) return text;
  }

  throw new Error(
    `Text API returned an unsupported response format: ${JSON.stringify(data).slice(0, 500)}`,
  );
}

type FetchWithRetryOptions = {
  /** Player-controlled text: no timer, status replay, or silent parameter resubmission. */
  manualRetry?: boolean;
  retries?: number;
  retryDelayMs?: number;
  /** Wait before retrying a 429 (rate limit). Defaults to retryDelayMs. */
  rateLimitRetryDelayMs?: number;
  /** Optional window from the first attempt for scheduling retries, including backoff. */
  retryStartWindowMs?: number;
  timeoutMs?: number;
  label?: string;
  retryStatuses?: number[];
  logAttempts?: boolean;
  disableImage2GlobalQualityPrompt?: boolean;
  /** Optional same-provider keys. They are kept in memory and rotated per attempt. */
  fallbackApiKeys?: string[];
};

const RETRYABLE_STATUS_MIN = 500;
const RETRYABLE_STATUS_MAX = 504;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function combineAbortSignals(signals: Array<AbortSignal | null | undefined>) {
  const active = signals.filter((signal): signal is AbortSignal => Boolean(signal));
  if (active.length <= 1) return { signal: active[0], cleanup: () => undefined };
  const controller = new AbortController();
  const abort = () => controller.abort();
  active.forEach((signal) => signal.addEventListener("abort", abort, { once: true }));
  if (active.some((signal) => signal.aborted)) abort();
  return {
    signal: controller.signal,
    cleanup: () => active.forEach((signal) => signal.removeEventListener("abort", abort)),
  };
}

function providerQueueKey(url: string) {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return String(url || "unknown-provider");
  }
}

const providerKeyCursors = new Map<string, number>();
// A bad/expired key should not keep stealing a turn from a healthy key. The
// quarantine is deliberately short-lived so a temporary gateway rejection can
// recover without requiring the player to edit settings again.
const providerKeyQuarantine = new Map<string, number>();
const INVALID_KEY_QUARANTINE_MS = 10 * 60 * 1000;
const NETWORK_KEY_COOLDOWN_MS = 15 * 1000;

function providerKeyHealthId(url: string, apiKey: string) {
  return `${providerQueueKey(url)}\n${apiKey || "anonymous"}`;
}

function isProviderKeyQuarantined(url: string, apiKey: string) {
  const id = providerKeyHealthId(url, apiKey);
  const until = providerKeyQuarantine.get(id) || 0;
  if (!until) return false;
  if (until <= Date.now()) {
    providerKeyQuarantine.delete(id);
    return false;
  }
  return true;
}

function quarantineProviderKey(url: string, apiKey: string, durationMs: number) {
  if (!apiKey) return;
  providerKeyQuarantine.set(providerKeyHealthId(url, apiKey), Date.now() + durationMs);
}

function getBearerToken(init: RequestInit): string {
  const value = new Headers(init.headers).get("authorization") || "";
  return value.replace(/^Bearer\s+/i, "").trim();
}

function selectApiKey(url: string, init: RequestInit, fallbackApiKeys: string[] = []) {
  const primary = splitApiKeyCandidates(getBearerToken(init));
  const candidates = Array.from(
    new Set([...primary, ...fallbackApiKeys.flatMap(splitApiKeyCandidates)].filter(Boolean)),
  );
  const healthyCandidates = candidates.filter((candidate) => !isProviderKeyQuarantined(url, candidate));
  const selectableCandidates = healthyCandidates.length ? healthyCandidates : candidates;
  if (selectableCandidates.length <= 1) {
    const selected = selectableCandidates[0] || "";
    const headers = new Headers(init.headers);
    if (selected) headers.set("Authorization", `Bearer ${selected}`);
    return {
      init: { ...init, headers },
      selectedKey: selected,
      selectedIndex: candidates.indexOf(selected),
      candidateCount: candidates.length,
    };
  }

  const key = providerQueueKey(url);
  const selectedIndex = (providerKeyCursors.get(key) || 0) % selectableCandidates.length;
  providerKeyCursors.set(key, (selectedIndex + 1) % selectableCandidates.length);
  const selected = selectableCandidates[selectedIndex];
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${selected}`);
  return {
    init: { ...init, headers },
    selectedKey: selected,
    selectedIndex: candidates.indexOf(selected),
    candidateCount: candidates.length,
  };
}

function adaptChatCompletionsCompatPayload(
  url: string,
  body: RequestInit["body"],
  errorText: string,
): string | null {
  if (!url.toLowerCase().includes("/chat/completions") || typeof body !== "string") {
    return null;
  }
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(body);
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  let changed = false;
  if (
    "max_tokens" in payload &&
    !/max_completion_tokens/i.test(body) &&
    /max_completion_tokens|unsupported.{0,30}max_tokens/i.test(errorText)
  ) {
    payload.max_completion_tokens = payload.max_tokens;
    delete payload.max_tokens;
    changed = true;
  }
  if (
    "temperature" in payload &&
    /temperature.{0,60}(?:unsupported|not supported|only the default|does not support)|unsupported.{0,40}temperature/i.test(
      errorText,
    )
  ) {
    delete payload.temperature;
    changed = true;
  }
  if ("reasoning_effort" in payload) {
    const mentionsMinimalOnly =
      payload.reasoning_effort === "minimal" &&
      /\bminimal\b/i.test(errorText) &&
      !/unknown.{0,30}(?:field|param|arg|property)|unrecognized.{0,30}(?:field|param|arg|property)|extra_forbidden|unexpected keyword/i.test(
        errorText,
      );
    if (mentionsMinimalOnly) {
      payload.reasoning_effort = "low";
      changed = true;
    } else if (
      /reasoning[_-]?effort|reasoning|effort|unknown.{0,30}(?:field|param|arg|property)|unrecognized.{0,30}(?:field|param|arg|property)|extra_forbidden|unexpected keyword|not.{0,20}supported/i.test(
        errorText,
      )
    ) {
      delete payload.reasoning_effort;
      changed = true;
    }
  }
  return changed ? JSON.stringify(payload) : null;
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  {
    manualRetry = false,
    retries = 2,
    retryDelayMs = 1000,
    rateLimitRetryDelayMs,
    retryStartWindowMs,
    timeoutMs,
    label = "upstream request",
    retryStatuses = [],
    logAttempts = false,
    disableImage2GlobalQualityPrompt = false,
    fallbackApiKeys = [],
  }: FetchWithRetryOptions = {},
): Promise<Response> {
  if (manualRetry) {
    retries = 0;
    timeoutMs = undefined;
  }
  const promptedInit = applyImage2GlobalQualityPromptToRequest(url, init, {
    disableImage2GlobalQualityPrompt,
  });
  let upstreamInit = applyOpaqueImageOutputFormatToRequest(url, promptedInit);
  let compatAdjustments = 0;
  const delayFor = (status: number) => status === 429 ? rateLimitRetryDelayMs ?? retryDelayMs : retryDelayMs;
  const retryDeadline = retryStartWindowMs === undefined ? undefined : Date.now() + retryStartWindowMs;
  let remainingRetries = retries;
  const canRetry = (delayMs: number) => remainingRetries > 0 &&
    (retryDeadline === undefined || Date.now() + delayMs <= retryDeadline);
  let attempt = 0;
  let selectedKeyForAttempt = "";
  let selectedCandidateCount = 0;

  while (true) {
    if (upstreamInit.signal?.aborted) {
      throw new Error(`${label} cancelled`);
    }
    attempt += 1;
    const attemptStartedAt = Date.now();

    if (logAttempts) {
      console.log("[perf:upstream-fetch:attempt] started", {
        label,
        attempt,
        maxAttempts: retries + 1,
        timeoutMs,
      });
    }

    let response: Response;
    let trace: ProviderRequestTrace | null = null;
    let requestTimedOut = false;
    try {
      const attachedKeyPool =
        (upstreamInit.headers && typeof upstreamInit.headers === "object"
          ? apiKeyPools.get(upstreamInit.headers as object)
          : undefined) || [];
      const selected = selectApiKey(url, upstreamInit, [
        ...attachedKeyPool,
        ...fallbackApiKeys,
      ]);
      selectedKeyForAttempt = selected.selectedKey;
      selectedCandidateCount = Number((selected as { candidateCount?: number }).candidateCount || 0);
      trace = startProviderTrace({
        url,
        init: selected.init,
        label,
        selectedIndex: Number(selected.selectedIndex),
        candidateCount: selectedCandidateCount,
        attempt,
        maxAttempts: retries + 1,
        queueStartedAt: attemptStartedAt,
      });
      if (trace) {
        trace.sentAt = Date.now();
        trace.status = "sent";
      }
      const timeoutController = timeoutMs ? new AbortController() : null;
      const timeoutId = timeoutController
        ? setTimeout(() => { requestTimedOut = true; timeoutController.abort(); }, timeoutMs)
        : null;
      const combinedSignal = combineAbortSignals([
        selected.init.signal,
        timeoutController?.signal,
      ]);
      try {
        response = await fetchProviderRequest(url, {
          ...selected.init,
          signal: combinedSignal.signal,
        }, manualRetry);
        providerSecretsByResponse.set(response, [
          ...splitApiKeyCandidates(new Headers(upstreamInit.headers).get("authorization")?.replace(/^Bearer\s+/i, "")),
          ...attachedKeyPool, ...fallbackApiKeys, selectedKeyForAttempt,
        ]);
        if (trace) {
          trace.firstResponseAt = Date.now();
          trace.httpStatus = response.status;
          trace.status = response.ok ? "success" : "failed";
          providerTraceByResponse.set(response, trace);
        }
        if (logAttempts) {
          console.log("[perf:upstream-fetch:headers]", {
            label,
            attempt,
            durationMs: Date.now() - attemptStartedAt,
            status: response.status,
            contentType: response.headers.get("content-type") || "",
          });
        }
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        combinedSignal.cleanup();
      }
    } catch (error) {
      if (upstreamInit.signal?.aborted) {
        throw new Error(`${label} cancelled`);
      }
      const message = requestTimedOut
        ? `${label} response headers timed out after ${timeoutMs}ms`
        : describeNetworkError(url, error);
      if (trace) {
        trace.completedAt = Date.now();
        trace.status = "failed";
        trace.error = message.slice(0, 500);
      }
      quarantineProviderKey(url, selectedKeyForAttempt, NETWORK_KEY_COOLDOWN_MS);
      const durationMs = Date.now() - attemptStartedAt;
      const shouldRetry = canRetry(retryDelayMs);
      if (logAttempts) {
        console.warn("[perf:upstream-fetch:attempt]", {
          label,
          attempt,
          maxAttempts: retries + 1,
          durationMs,
          ok: false,
          errorType: "network",
          willRetry: shouldRetry,
          retryDelayMs: shouldRetry ? retryDelayMs : 0,
          error: message.slice(0, 240),
        });
      }
      if (!shouldRetry) {
        throw new Error(`${label} network error after ${attempt} attempt(s): ${message}`);
      }
      console.warn(
        `Network error during ${label}: ${message}. Retrying in ${retryDelayMs}ms...`,
      );
      await sleep(retryDelayMs);
      remainingRetries--;
      continue;
    }

    if (
      (response.status === 400 || response.status === 422) &&
      !manualRetry && compatAdjustments < 2 &&
      url.toLowerCase().includes("/chat/completions")
    ) {
      try {
        const errPreview = await response.clone().text();
        const adaptedBody = adaptChatCompletionsCompatPayload(url, upstreamInit.body, errPreview);
        if (adaptedBody) {
          compatAdjustments += 1;
          upstreamInit = { ...upstreamInit, body: adaptedBody };
          console.info("[provider:compat:retry]", {
            label,
            status: response.status,
            compatAdjustments,
            reason: `adapted chat/completions parameters after HTTP ${response.status}`,
          });
          continue;
        }
      } catch {
        // Leave original 400/422 response intact if inspection fails.
      }
    }

    if (response.status === 401 || response.status === 403) {
      quarantineProviderKey(url, selectedKeyForAttempt, INVALID_KEY_QUARANTINE_MS);
    }
    const statusIsRetryable =
      (response.status >= RETRYABLE_STATUS_MIN &&
        response.status <= RETRYABLE_STATUS_MAX) ||
      retryStatuses.includes(response.status);
    const shouldRetry =
      !response.ok &&
      (statusIsRetryable ||
        ((response.status === 401 || response.status === 403) && selectedCandidateCount > 1)) &&
      canRetry(delayFor(response.status));

    if (logAttempts) {
      console.log("[perf:upstream-fetch:attempt]", {
        label,
        attempt,
        maxAttempts: retries + 1,
        durationMs: Date.now() - attemptStartedAt,
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        willRetry: shouldRetry,
        retryDelayMs: shouldRetry ? delayFor(response.status) : 0,
      });
    }

    if (trace && shouldRetry) {
      trace.completedAt = trace.firstResponseAt || Date.now();
      trace.status = "retry";
      trace.error = `HTTP ${response.status} ${response.statusText || ""}`.trim();
      providerTraceByResponse.delete(response);
      providerSecretsByResponse.delete(response);
    }

    if (!shouldRetry) return response;

    console.warn(
      `Upstream error ${response.status} during ${label}, retrying in ${delayFor(response.status)}ms...`,
    );
    await sleep(delayFor(response.status));
    remainingRetries--;
  }
}

function parseJsonFromNonJsonText(text: string): any | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed);
  } catch {
    // Some OpenAI-compatible gateways send JSON bodies with a text/event-stream
    // content type. Fall through and try common SSE framing as well.
  }

  let lastEvent: any = null;
  let eventName = "";
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) eventName = "";
    if (line.startsWith("event:")) eventName = line.slice(6).trim();
    if (!line.startsWith("data:")) continue;
    try {
      const parsed = JSON.parse(line.slice(5).trim());
      const event = eventName && parsed && typeof parsed === "object"
        ? { ...parsed, type: eventName } : parsed;
      // A later progress event must not hide an explicit terminal failure.
      if (providerResponseFailureStatus(event)) return event;
      lastEvent = event;
    } catch {
      // Heartbeats, malformed fragments and [DONE] are not JSON events.
    }
  }
  return lastEvent;
}

export function normalizeEndpoint(baseUrl = ""): string {
  let clean = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!clean) return "";
  if (
    !/^https?:\/\//i.test(clean) &&
    !clean.includes("://") &&
    /^(?:localhost|\[::1\]|\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?(?:\/.*)?$/i.test(clean)
  ) {
    const hostPart = clean.split("/")[0].replace(/:\d+$/, "");
    clean = `${isLoopbackOrPrivateHost(hostPart) ? "http" : "https"}://${clean}`;
  }
  return clean;
}

/**
 * True when an OpenAI-compatible Base URL already carries its API version or
 * OpenAI-compat root (e.g. `/v1`, `/v2`, `/api/v3`, `/api/paas/v4`, `/v1beta/openai`),
 * so endpoint paths should append directly without inserting an extra `/v1`.
 */
function hasVersionedApiPath(endpoint: string): boolean {
  let pathname = endpoint;
  try {
    pathname = new URL(endpoint).pathname.replace(/\/+$/, "");
  } catch {
    pathname = endpoint.replace(/\/+$/, "");
  }
  return /\/(?:v\d+(?:alpha|beta)?(?:\.\d+)?(?:\/openai)?|openai\/v\d+(?:alpha|beta)?(?:\.\d+)?)$/i.test(pathname);
}

function stripKnownApiLeaf(endpoint: string): string {
  return endpoint
    .replace(/\/(?:chat\/completions|responses|images\/generations|images\/edits|models|generate)$/i, "")
    .replace(/\/+$/, "");
}

function joinOpenAiEndpoint(baseUrl: string, leafPath: string): string {
  const base = stripKnownApiLeaf(normalizeEndpoint(baseUrl));
  if (!base) return leafPath;
  return hasVersionedApiPath(base) ? `${base}${leafPath}` : `${base}/v1${leafPath}`;
}

export function resolveChatCompletionsUrl(baseUrl: string): string {
  const endpoint = normalizeEndpoint(baseUrl);
  if (endpoint.includes("/chat/completions")) return endpoint;
  return joinOpenAiEndpoint(endpoint, "/chat/completions");
}

export function resolveResponsesUrl(baseUrl: string): string {
  const endpoint = normalizeEndpoint(baseUrl);
  if (endpoint.endsWith("/responses")) return endpoint;
  if (endpoint.includes("/v1/")) {
    return `${endpoint.split("/v1/")[0]}/v1/responses`;
  }
  return joinOpenAiEndpoint(endpoint, "/responses");
}

export function resolveImageGenerationsUrl(baseUrl: string): string {
  const endpoint = normalizeEndpoint(baseUrl);
  if (
    endpoint.includes("/images/generations") ||
    endpoint.includes("/generate")
  ) {
    return endpoint;
  }
  return joinOpenAiEndpoint(endpoint, "/images/generations");
}

export function resolveImageEditsUrl(baseUrl: string): string {
  const endpoint = normalizeEndpoint(baseUrl);
  if (endpoint.includes("/images/edits")) return endpoint;
  return joinOpenAiEndpoint(endpoint, "/images/edits");
}

export function resolveModelsUrl(baseUrl: string): string {
  const endpoint = normalizeEndpoint(baseUrl);
  if (endpoint.endsWith("/models")) return endpoint;
  const stripped = stripKnownApiLeaf(endpoint);
  if (stripped.includes("/v1/")) {
    return `${stripped.split("/v1/")[0]}/v1/models`;
  }
  return joinOpenAiEndpoint(stripped, "/models");
}

export function resolveModelsFallbackUrl(modelsUrl: string, baseUrl: string): string {
  const endpoint = stripKnownApiLeaf(normalizeEndpoint(baseUrl));
  if (modelsUrl.includes("/v1/models")) {
    return modelsUrl.replace("/v1/models", "/models");
  }
  if (modelsUrl.endsWith("/models")) {
    const withoutModels = modelsUrl.slice(0, -"/models".length);
    return `${withoutModels}/v1/models`;
  }
  return `${endpoint}/models`;
}

export function resolvePingModelsUrl(baseUrl: string): string {
  return resolveModelsUrl(baseUrl);
}

export function isTokenStationEndpoint(baseUrl = ""): boolean {
  return normalizeEndpoint(baseUrl).toLowerCase().includes("tokenstation.top");
}

export function normalizeTokenStationModelAlias(
  baseUrl: string,
  model: string | undefined,
): string | undefined {
  if (!model) return model;
  if (!isTokenStationEndpoint(baseUrl)) return model;

  if (model === "gpt5.5") return "gpt-5.5";
  return model;
}

export function getBase64DataUrl(base64: string): string {
  if (!base64) return "";
  const clean = base64.trim();
  let mimeType = "image/jpeg"; // fallback default
  if (clean.startsWith("iVBORw0KGgo")) {
    mimeType = "image/png";
  } else if (clean.startsWith("/9j/")) {
    mimeType = "image/jpeg";
  } else if (clean.startsWith("R0lGOD")) {
    mimeType = "image/gif";
  } else if (clean.startsWith("UklGR")) {
    mimeType = "image/webp";
  }
  return `data:${mimeType};base64,${clean}`;
}

export function getBufferDataUrl(buffer: Buffer): string {
  let mimeType = "image/jpeg";
  if (buffer.length >= 4) {
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      mimeType = "image/png";
    } else if (buffer[0] === 0xff && buffer[1] === 0xd8) {
      mimeType = "image/jpeg";
    } else if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
      mimeType = "image/gif";
    } else if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46) {
      mimeType = "image/webp";
    }
  }
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}
