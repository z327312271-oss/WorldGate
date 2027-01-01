import { createHash } from "crypto";
import { lookup } from "dns/promises";
import fs from "fs/promises";
import { isIP } from "net";
import path from "path";
import sharp from "sharp";
import { fetchReferenceResource } from "./providerUtils";
import { safeResearchUrl } from "../src/lib/creatorResearch";
import type { WebSearchTextResult } from "./webSearch";

export function cleanReferenceUrl(value: unknown) {
  return String(value || "")
    .trim()
    .replace(/[.,;!?，。；！？]+$/g, "");
}

function isPublicIp(address: string) {
  const normalized = address.toLowerCase().replace(/^::ffff:/, "");
  if (normalized.includes(":")) {
    return normalized !== "::1" && normalized !== "::" && !normalized.startsWith("fc") &&
      !normalized.startsWith("fd") && !normalized.startsWith("fe8") &&
      !normalized.startsWith("fe9") && !normalized.startsWith("fea") &&
      !normalized.startsWith("feb");
  }
  const octets = normalized.split(".").map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b] = octets;
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

async function assertPublicHttpUrl(value: string) {
  const url = new URL(value);
  if (!(["http:", "https:"] as string[]).includes(url.protocol) || url.username || url.password) {
    throw new Error("unsupported reference URL");
  }
  const addresses = isIP(url.hostname)
    ? [{ address: url.hostname }]
    : await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => !isPublicIp(entry.address))) {
    throw new Error("private reference URL");
  }
  return url;
}

const WEB_REFERENCE_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const RETRYABLE_REFERENCE_STATUSES = new Set([
  408, 425, 429,
  500, 502, 503, 504,
  520, 521, 522, 524,
]);
const WEB_REFERENCE_CACHE_DIR = path.join(
  process.cwd(),
  "output",
  "generated-images",
  "web-reference-cache",
);

function webReferenceCachePath(value: string) {
  const hash = createHash("sha256").update(value).digest("hex").slice(0, 32);
  return path.join(WEB_REFERENCE_CACHE_DIR, `${hash}.img`);
}

function imageMimeFromSharpFormat(format: string | undefined) {
  switch (String(format || "").toLowerCase()) {
    case "png": return "image/png";
    case "jpeg": return "image/jpeg";
    case "webp": return "image/webp";
    case "avif": return "image/avif";
    case "gif": return "image/gif";
    case "tiff": return "image/tiff";
    default: return "";
  }
}

function referenceRequestHeaders(kind: "image" | "page", referer?: string) {
  return {
    Accept: kind === "image"
      ? "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8"
      : "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7",
    "Cache-Control": "no-cache",
    Pragma: "no-cache",
    "User-Agent": WEB_REFERENCE_USER_AGENT,
    ...(referer ? { Referer: referer } : {}),
  };
}

async function fetchReferenceResponse(
  current: URL,
  kind: "image" | "page",
  referer?: string,
  signal?: AbortSignal,
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      signal?.throwIfAborted();
      const response = await fetchReferenceResource(current, {
        headers: referenceRequestHeaders(kind, referer),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(20000),
      });
      if (signal || !RETRYABLE_REFERENCE_STATUSES.has(response.status) || attempt === 1) {
        return response;
      }
      await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    } catch (error) {
      lastError = error;
      if (signal || attempt === 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("reference request failed");
}

async function readReferenceBytes(response: Response, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  if (!response.body) throw new Error("empty reference");
  const reader = response.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("reference too large");
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, size);
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

class ReferencePage extends Error {
  constructor(readonly pageUrl: string, readonly response: Response) {
    super("reference is a page");
  }
}

async function downloadPublicImage(
  value: string,
  maxBytes = 6 * 1024 * 1024,
  referer?: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const cachePath = webReferenceCachePath(value);
  try {
    const buffer = await fs.readFile(cachePath);
    const metadata = await sharp(buffer).metadata();
    const contentType = imageMimeFromSharpFormat(metadata.format);
    if (contentType && metadata.width && metadata.height) {
      return {
        url: value,
        dataUrl: `data:${contentType};base64,${buffer.toString("base64")}`,
      };
    }
  } catch {
    // Cache misses and stale entries continue through the normal download path.
  }

  let current = await assertPublicHttpUrl(value);
  for (let redirect = 0; redirect <= 3; redirect += 1) {
    const response = await fetchReferenceResponse(current, referer || /\.(?:png|jpe?g|gif|webp|avif)$/i.test(current.pathname) ? "image" : "page", referer, signal);
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location) throw new Error("reference redirect missing location");
      current = await assertPublicHttpUrl(new URL(location, current).toString());
      continue;
    }
    if (!response.ok) { await response.body?.cancel(); throw new Error(`reference returned ${response.status}`); }
    const declaredContentType = String(response.headers.get("content-type") || "")
      .split(";")[0]
      .toLowerCase();
    if (declaredContentType.includes("html")) {
      if (!referer) throw new ReferencePage(current.toString(), response);
      await response.body?.cancel();
      throw new Error("reference is a page");
    }
    const declaredSize = Number(response.headers.get("content-length") || 0);
    if (declaredSize > maxBytes) { await response.body?.cancel(); throw new Error("reference image is too large"); }
    const buffer = await readReferenceBytes(response, maxBytes);
    if (!buffer.length || buffer.length > maxBytes) throw new Error("reference image is too large");
    const metadata = await sharp(buffer).metadata();
    if (!metadata.width || !metadata.height) throw new Error("reference image is invalid");
    const detectedContentType = imageMimeFromSharpFormat(metadata.format);
    const contentType = detectedContentType || declaredContentType;
    if (!contentType.startsWith("image/")) throw new Error("reference is not a supported image");
    await fs.mkdir(WEB_REFERENCE_CACHE_DIR, { recursive: true })
      .then(() => fs.writeFile(cachePath, buffer))
      .catch(() => undefined);
    return {
      url: current.toString(),
      dataUrl: `data:${contentType};base64,${buffer.toString("base64")}`,
    };
  }
  throw new Error("too many reference redirects");
}

function extractUrls(text: string) {
  return Array.from(text.matchAll(/https?:\/\/[^\s<>"')\]}]+/g), (match) => cleanReferenceUrl(match[0]));
}

function readHtmlAttribute(tag: string, name: string) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return String(match?.[1] || match?.[2] || match?.[3] || "")
    .replace(/&amp;/gi, "&")
    .trim();
}

export function extractHtmlPreviewImageUrls(html: string, pageUrl: string) {
  const urls: string[] = [];
  const add = (value: string) => {
    if (!value) return;
    try {
      const resolved = new URL(value, pageUrl);
      if (!["http:", "https:"].includes(resolved.protocol)) return;
      const normalized = resolved.toString();
      if (!urls.includes(normalized)) urls.push(normalized);
    } catch {
      // Ignore malformed preview URLs.
    }
  };
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = (readHtmlAttribute(tag, "property") || readHtmlAttribute(tag, "name")).toLowerCase();
    if (!["og:image", "og:image:url", "twitter:image", "twitter:image:src"].includes(key)) continue;
    add(readHtmlAttribute(tag, "content"));
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    if (readHtmlAttribute(tag, "rel").toLowerCase() !== "image_src") continue;
    add(readHtmlAttribute(tag, "href"));
  }
  for (const tag of html.match(/<(?:img|source)\b[^>]*>/gi) || []) {
    for (const name of ["src", "data-src", "data-original", "data-lazy-src", "data-image"]) {
      add(readHtmlAttribute(tag, name));
    }
    const srcset = readHtmlAttribute(tag, "srcset");
    for (const candidate of srcset.split(",")) {
      add(candidate.trim().split(/\s+/)[0] || "");
    }
  }
  for (const script of html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || []) {
    const body = script.replace(/^.*?>/s, "").replace(/<\/script>\s*$/i, "");
    try {
      const value = JSON.parse(body);
      const stack = Array.isArray(value) ? [...value] : [value];
      while (stack.length) {
        const item = stack.pop();
        if (!item || typeof item !== "object") continue;
        if (typeof item.image === "string") add(item.image);
        else if (Array.isArray(item.image)) item.image.forEach((image) => typeof image === "string" && add(image));
        Object.values(item).forEach((child) => {
          if (child && typeof child === "object") stack.push(child);
        });
      }
    } catch {
      // Ignore malformed JSON-LD; regular HTML candidates remain usable.
    }
  }
  return urls.slice(0, 16);
}

async function downloadPublicPagePreviewImages(page: ReferencePage, limit: number, excluded: ReadonlySet<string>, signal?: AbortSignal) {
  const maxBytes = 2 * 1024 * 1024;
  if (Number(page.response.headers.get("content-length")) > maxBytes) {
    await page.response.body?.cancel();
    return [];
  }
  const buffer = await readReferenceBytes(page.response, maxBytes);
  const previewUrls = extractHtmlPreviewImageUrls(buffer.toString("utf8"), page.pageUrl).filter(url => !excluded.has(url));
  const images: WebReferenceImageCollection["images"] = [];
  for (let offset = 0; offset < previewUrls.length && images.length < limit; offset += 3) {
    if (signal?.aborted) break;
    const downloads = await Promise.allSettled(
      previewUrls.slice(offset, offset + 3).map(url => downloadPublicImage(url, undefined, page.pageUrl, signal)),
    );
    for (const item of downloads) {
      if (item.status === "fulfilled") images.push(item.value);
      if (images.length >= limit) break;
    }
  }
  return images;
}

/** Only the reviewer needs a small copy. Keep the original, including alpha,
 * for the selected design image. Decode here so a broken file cannot spoil a batch. */
export async function identityReviewPreviewWithMeta(dataUrl: string) {
  const source = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  const image = sharp(source, { limitInputPixels: 48_000_000 }).rotate();
  const metadata = await image.metadata();
  const preview = await image
    .resize(960, 960, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#eeeeee" }).jpeg({ quality: 88 }).toBuffer();
  return {
    preview: `data:image/jpeg;base64,${preview.toString("base64")}`,
    width: metadata.width || 0,
    height: metadata.height || 0,
  };
}

export async function identityReviewPreview(dataUrl: string) {
  return (await identityReviewPreviewWithMeta(dataUrl)).preview;
}

export interface WebReferenceImageCollection {
  images: Array<{ url: string; dataUrl: string }>;
  rejected: Array<{ url: string; reason: string }>;
}

export async function collectWebReferenceImagesWithDiagnostics(
  result: WebSearchTextResult,
  limit = 2,
  signal?: AbortSignal,
  excluded: ReadonlySet<string> = new Set(),
): Promise<WebReferenceImageCollection> {
  const candidates = Array.from(new Set([
    ...extractUrls(result.text), ...result.sources.map((source) => source.url),
  ].map(safeResearchUrl).filter(url => url && !excluded.has(url)))).slice(0, 20);
  type Image = WebReferenceImageCollection["images"][number];
  const ranked = new Map<string, { rank: number; image: Image }>();
  const rejected: WebReferenceImageCollection["rejected"] = [];
  const add = (image: Image, rank: number) => {
    if (excluded.has(image.url)) return;
    const hash = createHash("sha256").update(image.dataUrl).digest("hex");
    const previous = ranked.get(hash);
    if (!previous || rank < previous.rank) ranked.set(hash, { rank, image });
  };
  // A slow site must not hold up the other lanes. HTML is read from the
  // original response, never re-requested after a 403 or a broken image.
  let next = 0;
  const worker = async () => {
    while (next < candidates.length && ranked.size < limit && !signal?.aborted) {
      // Rank by the model's recommendation order, never by which site responds first.
      const rank = next++;
      const candidate = candidates[rank];
      const lane = signal && AbortSignal.any([signal, AbortSignal.timeout(6500)]);
      try {
        try {
          add(await downloadPublicImage(candidate, undefined, undefined, lane), rank);
        } catch (error) {
          if (!(error instanceof ReferencePage)) throw error;
          const previews = await downloadPublicPagePreviewImages(error, Math.min(4, limit), excluded, lane);
          if (!previews.length) throw new Error("page has no usable images");
          previews.forEach(image => add(image, rank));
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        rejected.push({ url: candidate, reason: reason.slice(0, 240) });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, worker));
  return {
    images: [...ranked.values()].sort((a, b) => a.rank - b.rank).slice(0, limit).map(entry => entry.image),
    rejected: rejected.slice(0, 12),
  };
}

export async function collectWebReferenceImages(result: WebSearchTextResult, limit = 2) {
  return (await collectWebReferenceImagesWithDiagnostics(result, limit)).images;
}
