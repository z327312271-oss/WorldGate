import { buildScopedKnowledgePrompt, knowledgeEntriesOf, knowledgePromptSection } from "../../../shared/creatorKnowledge";
import { setTimeout as waitForCreatorRetry } from "node:timers/promises";
import { getAi } from "../../ai";
import { extractChatCompletionText, fetchWithRetry, jsonHeaders, normalizeTokenStationModelAlias, resolveChatCompletionsUrl, safeFetchJson } from "../../providerUtils";
import { applyRuntimePromptPatches } from "../../runtimePromptPatches";
import { COORDINATED_CHARACTER_PLANNING, PERSON_ROSTER_CHARACTER_PLANNING, isProfileFirstPlanning, isCoordinatedCharacterPlanning, creatorRosterBudget } from "../../../shared/creatorCharacterPlanning";
import { normalizeLocationImagePrompt, previousLocationImagePrompt } from "../../../shared/locationImagePrompt";
import { MAX_WORLD_CHARACTER_COUNT, normalizeWorldCharacterCount } from "../../../src/lib/creativeWorldSize";
import { requestTextWithWebSearch } from "../../webSearch";
import { currentCreatorKnowledge, creatorResearchAllowsWebSearch, recordCreatorResearch } from "../../creatorResearch";
import { imageDataUrlBytes } from "../../modelReferenceImage";
import { isTransientCreatorConnectionError } from "../../creatorConnectionExecution";
import { normalizeScenarioLocationVisualFacts } from "../../../shared/locationVisualFacts";
import { regionParentIds } from "../../../shared/regionEntrances";



export const mapLocationRoles = new Set([
  "start",
  "home",
  "market",
  "transit",
  "safe",
  "danger",
  "goal",
  "service",
  "landmark",
  "other",
]);


export const mapOpeningModes = new Set([
  "auto",
  "natural_panorama",
  "state_package",
  "seed_only",
]);


export const mapOpeningPriorities = new Set(["core", "nearby", "optional"]);

export const mapConnectionRoles = new Set(["leaf", "ordinary", "hub"]);


export const mapRegionTypes = new Set([
  "start_area",
  "residential",
  "transit",
  "market",
  "industrial",
  "danger",
  "landmark",
  "underground",
  "upper",
  "exterior",
  "unknown",
  "other",
]);


export function cleanText(value: unknown, maxLength = 1000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}


export function ensureCreatorPanoramaProjection(value: unknown) {
  let prompt = normalizeLocationImagePrompt(value);
  if (!prompt || !/360\s*度/.test(prompt)) return prompt;
  if (!/第一人称/.test(prompt))
    prompt = prompt.replace(/360\s*度/, "第一人称360度");
  if (!/等距柱状/.test(prompt))
    prompt = prompt.replace(/360\s*度/, "360度等距柱状");
  return normalizeLocationImagePrompt(prompt);
}


export function extractCompleteJsonValues(text: string): any[] {
  const values: any[] = [];
  let start = -1;
  let inString = false;
  let escaped = false;
  const closingStack: string[] = [];

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (start < 0) {
      if (character === "{" || character === "[") {
        start = index;
        closingStack.push(character === "{" ? "}" : "]");
      }
      continue;
    }

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === "{" || character === "[") {
      closingStack.push(character === "{" ? "}" : "]");
      continue;
    }
    if (character !== "}" && character !== "]") continue;

    if (closingStack.at(-1) !== character) {
      start = -1;
      closingStack.length = 0;
      continue;
    }
    closingStack.pop();
    if (closingStack.length > 0) continue;

    try {
      values.push(JSON.parse(text.slice(start, index + 1)));
    } catch {
      // Keep scanning in case a later complete value is valid.
    }
    start = -1;
  }

  return values;
}


export function parseJsonObject(rawText: string): any {
  const clean = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(clean);
  } catch {
    const values = extractCompleteJsonValues(clean);
    if (values.length) {
      if (
        values.every(
          (value) =>
            value && typeof value === "object" && !Array.isArray(value),
        )
      ) {
        return Object.assign({}, ...values);
      }
      return values.at(-1);
    }
    throw new Error("Model did not return valid JSON.");
  }
}


export function hasGeminiApiKey() {
  return Boolean(
    process.env.GEMINI_API_KEY &&
    process.env.GEMINI_API_KEY !== "your_gemini_api_key_here",
  );
}


export function hasCustomTextModel(settings: any) {
  return Boolean(
    settings?.textApiType === "custom" &&
    settings.textBaseUrl &&
    settings.textApiKey,
  );
}


export function hasUsableScenarioTextModel(settings: any) {
  return hasCustomTextModel(settings) || hasGeminiApiKey();
}


export async function generateScenarioJsonObject(
  prompt: string,
  settings: any,
  label: string,
  options: {
    retries?: number;
    retryDelayMs?: number;
    timeoutMs?: number;
    activityTimeoutMs?: number;
    transportAttempts?: number;
    signal?: AbortSignal;
    promptId?: string;
    maxCompletionTokens?: number;
    reasoningEffort?: "low" | "medium" | "high";
    rulebookInsertBefore?: string;
    rulebookMode?: "all" | "custom-only";
    streamOutput?: boolean;
    webSearch?: boolean;
    requireSearch?: boolean;
    images?: Array<{ label: string; url: string }>;
  } = {},
) {
  const audit = await generateScenarioJsonObjectWithAudit(
    prompt,
    settings,
    label,
    options,
  );
  return audit.parsed;
}


export function buildWebSearchJsonRepairPrompt(
  prompt: string,
  rawText: string,
) {
  return [
    prompt,
    "联网阶段已经完成，下面是它返回的正文。正文内容可以保留，但格式没有满足上面的 JSON 契约。",
    "不要重新搜索、不要增加人物或事实；只把现有正文整理成上面要求的一个合法 JSON 对象。第一字符必须是 {，最后字符必须是 }，不要 Markdown、解释、代码围栏或前后缀文字。",
    `联网阶段正文：${String(rawText || "").slice(0, 18000)}`,
  ].join("\n\n");
}


export async function generateScenarioJsonObjectWithAudit(
  prompt: string,
  settings: any,
  label: string,
  options: {
    retries?: number;
    retryDelayMs?: number;
    timeoutMs?: number;
    activityTimeoutMs?: number;
    deadlineAt?: number;
    signal?: AbortSignal;
    transportAttempts?: number;
    onTransportRetry?: (attempt: number) => void;
    promptId?: string;
    maxCompletionTokens?: number;
    reasoningEffort?: "low" | "medium" | "high";
    rulebookInsertBefore?: string;
    rulebookMode?: "all" | "custom-only";
    streamOutput?: boolean;
    jsonSchema?: Record<string, unknown>;
    webSearch?: boolean;
    requireSearch?: boolean;
    images?: Array<{ label: string; url: string }>;
  } = {},
) {
  options.signal?.throwIfAborted();
  if ((options.transportAttempts || 1) > 1) {
    const attempts = Math.min(3, options.transportAttempts!);
    for (let attempt = 1; ; attempt++) {
      options.signal?.throwIfAborted();
      const remainingMs = options.deadlineAt === undefined
        ? options.timeoutMs ?? 120000
        : Math.min(options.timeoutMs ?? 120000, options.deadlineAt - Date.now());
      if (remainingMs <= 0) throw new Error(`${label} task deadline exceeded`);
      try {
        // One owner retries the whole response, including HTTP-200 stream errors.
        return await generateScenarioJsonObjectWithAudit(prompt, settings, label, {
          ...options, retries: 0, transportAttempts: 1, timeoutMs: remainingMs,
        });
      } catch (error) {
        if (options.signal?.aborted || !isTransientCreatorConnectionError(error)) throw error;
        if (attempt >= attempts) {
          throw new Error(`${label} 连续${attempts}次临时连接失败：${error instanceof Error ? error.message : String(error)}`, { cause: error });
        }
        options.onTransportRetry?.(attempt + 1);
        const waitMs = options.retryDelayMs ?? attempt * 1000;
        if (options.deadlineAt !== undefined && Date.now() + waitMs >= options.deadlineAt) throw error;
        await waitForCreatorRetry(waitMs, undefined, { signal: options.signal });
      }
    }
  }
  const patchedPrompt = applyRuntimePromptPatches(settings, prompt, {
    target: "text",
    promptId:
      options.promptId ||
      (label.includes("map") ? "map-creator" : "world-card-creator"),
    label,
    rulebookInsertBefore: options.rulebookInsertBefore,
    rulebookMode: options.rulebookMode,
  });
  if (hasCustomTextModel(settings)) {
    const textModel =
      normalizeTokenStationModelAlias(
        settings.textBaseUrl,
        settings.textModel,
      ) || "gpt-5.6-sol";
    if (creatorResearchAllowsWebSearch(options.webSearch)) {
      const result = await requestTextWithWebSearch({
        settings,
        prompt: patchedPrompt,
        label,
        maxOutputTokens: options.maxCompletionTokens,
        timeoutMs: options.timeoutMs,
        deadlineAt: options.deadlineAt,
        activityTimeoutMs: options.activityTimeoutMs,
        retries: options.retries,
        retryDelayMs: options.retryDelayMs,
        reasoningEffort: options.reasoningEffort,
        images: options.images,
        requireSearch: options.requireSearch,
        signal: options.signal,
      }).catch(error => {
        // Only a rejected optional tool can fall back. Never repeat slow/ambiguous requests.
        if (options.requireSearch || !/不支持 web_search/.test(String(error))
            || options.promptId === "creator-assistant-chat" || options.promptId === "creator-interview") throw error;
        return null;
      });
      if (!result) return generateScenarioJsonObjectWithAudit(
        `${prompt}\n本轮没有外部查证。只用现有资料，缺少依据的细节保留未知。`, settings, label,
        { ...options, webSearch: false, transportAttempts: 1 });
      let parsed: any;
      try {
        parsed = parseJsonObject(result.text || "{}");
      } catch (error) {
        console.warn("[web-search-json-repair]", {
          label,
          rawChars: String(result.text || "").length,
          reason: error instanceof Error ? error.message : String(error),
        });
        const repair = await generateScenarioJsonObjectWithAudit(
          buildWebSearchJsonRepairPrompt(prompt, result.text),
          settings,
          `${label} web-search json repair`,
          {
            ...options,
            retries: 0,
            webSearch: false,
            requireSearch: false,
            streamOutput: true,
          },
        );
        return {
          ...repair,
          rawText: `${result.text || ""}\n\n--- JSON REPAIR ---\n${repair.rawText}`,
          prompt: patchedPrompt,
          sources: result.sources,
          usedWebSearch: result.usedWebSearch,
          searchCalls: result.searchCalls,
          searchStatus: result.searchStatus,
          requestPrompt: result.requestPrompt,
        };
      }
      return {
        parsed,
        rawText: result.text || "{}",
        prompt: patchedPrompt,
        model: textModel,
        provider: "custom",
        sources: result.sources,
        usedWebSearch: result.usedWebSearch,
        searchCalls: result.searchCalls,
        searchStatus: result.searchStatus,
        requestPrompt: result.requestPrompt,
      };
    }
    const requestImages = (Array.isArray(options.images) ? options.images : [])
      .filter((image) => image?.url)
      .slice(0, 4);
    const requestBody: Record<string, unknown> = {
      model: textModel,
      messages: [
        {
          role: "user",
          content: requestImages.length
            ? [
                { type: "text", text: patchedPrompt },
                ...requestImages.map((image) => ({
                  type: "image_url",
                  image_url: { url: image.url },
                })),
              ]
            : patchedPrompt,
        },
      ],
    };
    const supportsReasoningOptions = /^gpt-[56](?:\.|-|$)/i.test(textModel);
    if (supportsReasoningOptions && Number.isFinite(options.maxCompletionTokens)) {
      requestBody.max_completion_tokens = Math.max(
        1,
        Math.round(Number(options.maxCompletionTokens)),
      );
    }
    if (supportsReasoningOptions && options.reasoningEffort) {
      requestBody.reasoning_effort = options.reasoningEffort;
    }
    if (options.streamOutput) {
      requestBody.stream = true;
    }
    if (options.jsonSchema) requestBody.response_format = {
      type: "json_schema",
      json_schema: { name: "person_roster", strict: true, schema: options.jsonSchema },
    };
    const serializedRequestBody = JSON.stringify(requestBody);
    console.log("[diagnostic:text-request]", {
      label,
      promptChars: prompt.length,
      patchedPromptChars: patchedPrompt.length,
      addedPromptChars: patchedPrompt.length - prompt.length,
      requestBytes: Buffer.byteLength(serializedRequestBody),
      model: textModel,
      stream: options.streamOutput === true,
      responseFormat: options.jsonSchema ? "json_schema" : null,
      maxCompletionTokens: requestBody.max_completion_tokens ?? null,
      reasoningEffort: requestBody.reasoning_effort ?? null,
      runtimePatchCount: Array.isArray(settings?.runtimePromptPatches)
        ? settings.runtimePromptPatches.filter(
            (patch: any) => patch?.enabled !== false,
          ).length
        : 0,
    });
    const resp = await fetchWithRetry(
      resolveChatCompletionsUrl(settings.textBaseUrl),
      {
        method: "POST",
        headers: jsonHeaders(settings.textApiKey),
        body: serializedRequestBody,
        signal: options.signal,
      },
      {
        label,
        retries: options.retries ?? 3,
        retryDelayMs: options.retryDelayMs ?? 3000,
        timeoutMs: options.timeoutMs ?? 120000,
        retryStatuses: [429, 503],
        logAttempts: true,
      },
    );
    let rawText = "";
    if (options.streamOutput) {
      rawText = await readStreamingChatCompletionText(
          resp,
          label,
          options.timeoutMs ?? 120000,
          options.deadlineAt,
          options.signal,
        );
    } else {
      const data = await safeFetchJson(resp, label, { signal: options.signal });
      const finishReason = data?.choices?.[0]?.finish_reason;
      let extractionError: unknown;
      try {
        rawText = extractChatCompletionText(data);
      } catch (error) {
        extractionError = error;
      }
      const diagnostic: Record<string, string | number | null> = {
        finishReason: ["stop", "length", "content_filter", "tool_calls", "function_call"].includes(finishReason)
          ? finishReason : null,
        outputChars: rawText.length,
      };
      const completionTokens = data?.usage?.completion_tokens;
      const reasoningTokens = data?.usage?.completion_tokens_details?.reasoning_tokens;
      if (Number.isSafeInteger(completionTokens) && completionTokens >= 0) diagnostic.completionTokens = completionTokens;
      if (Number.isSafeInteger(reasoningTokens) && reasoningTokens >= 0) diagnostic.reasoningTokens = reasoningTokens;
      console.log("[diagnostic:text-response]", diagnostic);
      // Length is authoritative even with a parseable prefix or no visible text.
      if (finishReason === "length") {
        throw Object.assign(new Error("文字模型输出达到长度上限，响应被截断（finish_reason=length），未采用不完整结果。"), {
          finishReason,
        });
      }
      if (extractionError !== undefined) throw extractionError;
    }
    let parsed: any;
    try {
      parsed = parseJsonObject(rawText || "{}");
    } catch (error) {
      // Preserve malformed output for local route diagnostics, never the request settings.
      throw Object.assign(error as Error, { rawText });
    }
    return {
      parsed,
      rawText: rawText || "{}",
      prompt: patchedPrompt,
      model: textModel,
      provider: "custom",
      sources: [],
      usedWebSearch: false,
    };
  }

  const geminiImages = (Array.isArray(options.images) ? options.images : [])
    .map((image) => {
      const match = image.url.match(
        /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/,
      );
      return match
        ? { inlineData: { mimeType: match[1], data: match[2] } }
        : null;
    })
    .filter(Boolean);
  if (creatorResearchAllowsWebSearch(options.webSearch) && options.requireSearch) {
    recordCreatorResearch({ status: "unavailable", sources: [] });
    throw new Error("当前创作者自动查资料需要支持 Responses web_search 的文字供应商；未切换模型或静默跳过核实。");
  }
  const response = await getAi().models.generateContent({
    model: "gemini-3.5-flash",
    contents: [{ text: patchedPrompt }, ...geminiImages] as any,
    config: { responseMimeType: "application/json" },
  });

  const rawText = response.text || "{}";
  options.signal?.throwIfAborted();
  return {
    parsed: parseJsonObject(rawText),
    rawText,
    prompt: patchedPrompt,
    model: "gemini-3.5-flash",
    provider: "gemini",
    sources: [],
    usedWebSearch: false,
  };
}


export function extractStreamingChatCompletionText(data: any) {
  const choice = data?.choices?.[0];
  const content =
    choice?.delta?.content ?? choice?.message?.content ?? choice?.text;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part: any) =>
      typeof part === "string" ? part : part?.text || part?.content || "",
    )
    .join("");
}


export async function readStreamingChatCompletionText(
  response: Response,
  label: string,
  idleTimeoutMs: number,
  deadlineAt?: number,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (!response.ok || !response.body) {
    return extractChatCompletionText(await safeFetchJson(response, label, { signal }));
  }

  const decoder = new TextDecoder();
  const bodyStartedAt = Date.now();
  let lastProgressAt = bodyStartedAt;
  let firstChunkAt = 0;
  let buffer = "";
  let wireText = "";
  let outputText = "";
  let sawDataEvent = false;
  let terminal = false;
  let finishReason = "";
  const consumeLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload) return;
    sawDataEvent = true;
    if (payload === "[DONE]") { terminal = true; return; }
    let data: any;
    try {
      data = JSON.parse(payload);
    } catch {
      throw new Error(`${label}: invalid stream event JSON`);
    }
    if (data.error) throw new Error(`${label}: ${data.error.message || "upstream stream error"}`);
    const text = extractStreamingChatCompletionText(data);
    outputText += text;
    const reasoning = data.choices?.[0]?.delta?.reasoning_content;
    if (text || typeof reasoning === "string" && reasoning.length) lastProgressAt = Date.now();
    const reason = data.choices?.[0]?.finish_reason;
    if (reason) { finishReason = String(reason); terminal = true; }
    if (reason === "length" || reason === "content_filter") {
      throw Object.assign(new Error(`${label}: response incomplete (${reason})`), { rawText: outputText, finishReason: reason });
    }
  };

  const reader = response.body.getReader();
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal?.reason || new Error("文字生成已取消。"));
    signal?.addEventListener("abort", onAbort, { once: true });
  });
  try {
    while (true) {
      if (deadlineAt !== undefined && Date.now() >= deadlineAt) throw new Error(`${label} task deadline exceeded`);
      const idleRemainingMs = idleTimeoutMs - (Date.now() - lastProgressAt);
      if (idleRemainingMs <= 0) throw new Error(`${label} response stream timed out after ${idleTimeoutMs}ms without progress`);
      const remainingMs = deadlineAt === undefined ? idleRemainingMs : Math.min(idleRemainingMs, deadlineAt - Date.now());
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      const result = await Promise.race([
        reader.read(),
        aborted,
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(
            () =>
              reject(
                new Error(
                  label +
                    " response stream timed out after " +
                    idleTimeoutMs +
                    "ms without progress",
                ),
              ),
            remainingMs,
          );
        }),
      ]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
      });
      if (result.done) break;
      const chunk = result.value;
      if (!firstChunkAt) {
        firstChunkAt = Date.now();
        console.log("[perf:upstream-stream:first-chunk]", {
          label,
          waitMs: firstChunkAt - bodyStartedAt,
        });
      }
      const decoded = decoder.decode(chunk, { stream: true });
      wireText += decoded;
      buffer += decoded;
      // Non-stream JSON gateways still make progress while their body arrives.
      if (!sawDataEvent && /^\s*[\[{]/.test(wireText) && decoded.length) lastProgressAt = Date.now();
      while (!terminal && buffer.includes("\n")) {
        const lineBreak = buffer.indexOf("\n");
        consumeLine(buffer.slice(0, lineBreak));
        buffer = buffer.slice(lineBreak + 1);
      }
      if (terminal) {
        void reader.cancel().catch(() => {});
        break;
      }
    }
  } catch (error) {
    console.warn("[perf:upstream-stream:failed]", {
      label,
      durationMs: Date.now() - bodyStartedAt,
      error: error instanceof Error ? error.message : String(error),
    });
    // A provider that never finishes closing must not hold the failure open.
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    if (onAbort) signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
  const tail = decoder.decode();
  wireText += tail;
  buffer += tail;
  if (!terminal) consumeLine(buffer);

  console.log("[perf:upstream-stream:complete]", {
    label,
    durationMs: Date.now() - bodyStartedAt,
    firstChunkMs: firstChunkAt ? firstChunkAt - bodyStartedAt : null,
    wireChars: wireText.length,
    outputChars: outputText.length,
    finishReason: finishReason || null,
    terminal,
  });

  if (sawDataEvent) {
    if (!terminal) throw Object.assign(new Error(`${label}: response stream terminated without completion`), { rawText: outputText });
    if (!outputText.trim()) throw new Error(`${label}: completed stream contained no assistant text`);
    return outputText;
  }
  let data: any;
  try {
    data = JSON.parse(wireText);
  } catch {
    throw new Error(`${label}: response was neither a completed stream nor valid response JSON`);
  }
  if (data.error) throw new Error(`${label}: ${data.error.message || "upstream response error"}`);
  const reason = data.choices?.[0]?.finish_reason;
  if (reason === "length" || reason === "content_filter") throw new Error(`${label}: response incomplete (${reason})`);
  const text = extractChatCompletionText(data);
  if (!text?.trim()) throw new Error(`${label}: response contained no assistant text`);
  return text;
}


export function normalizeMapBlueprintDraft(raw: any) {
  const source = Array.isArray(raw?.locations) ? raw.locations : [];
  const regionSource = Array.isArray(raw?.regions) ? raw.regions : [];
  const usedIds = new Set<string>();
  const usedRegionIds = new Set<string>();
  const rawIdToId = new Map<string, string>();
  const rawRegionIdToId = new Map<string, string>();
  const rawRegionConnections = new Map<string, string[]>();
  const rawConnections = new Map<string, string[]>();
  const locationCount = Math.min(Math.max(source.length, 0), 600);
  const fallbackRegionColumns = Math.max(
    1,
    Math.ceil(Math.sqrt(regionSource.length || 1)),
  );

  const makeId = (
    value: unknown,
    index: number,
    usedSet = usedIds,
    fallbackPrefix = "card_location",
  ) => {
    const base =
      cleanText(value, 80)
        .toLowerCase()
        .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 56) || `${fallbackPrefix}_${index + 1}`;
    let id = base;
    let suffix = 2;
    while (usedSet.has(id.toLowerCase())) {
      id = `${base}_${suffix}`;
      suffix += 1;
    }
    usedSet.add(id.toLowerCase());
    return id;
  };

  const regions = regionSource
    .slice(0, 99)
    .map((item: any, index: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const name = cleanText(item.name, 80);
      if (!name) return null;
      const rawId = cleanText(item.id || name, 80);
      const id = makeId(rawId || name, index, usedRegionIds, "region");
      const type = cleanText(item.type, 30);
      const zMin = Number(item.zMin);
      const zMax = Number(item.zMax);
      const order = Number(item.order);
      const plannedLocationCount = Number(item.plannedLocationCount);
      const gridX = Number(item.gridX);
      const gridY = Number(item.gridY);
      rawRegionIdToId.set(rawId, id);
      rawRegionIdToId.set(id, id);
      rawRegionIdToId.set(name, id);
      const hasExplicitRegionConnections =
        Array.isArray(item.connectedRegionIds) ||
        Array.isArray(item.regionConnections);
      if (hasExplicitRegionConnections) {
        rawRegionConnections.set(
          id,
          (Array.isArray(item.connectedRegionIds)
            ? item.connectedRegionIds
            : item.regionConnections
          )
            .map((value: unknown) => cleanText(value, 80))
            .filter(Boolean),
        );
      }
      return {
        id,
        name,
        description: cleanText(item.description, 700),
        visualGuide: cleanText(item.visualGuide, 1200),
        conceptImages: Array.isArray(item.conceptImages)
          ? item.conceptImages
              .map((concept: any, conceptIndex: number) => ({
                id:
                  cleanText(concept?.id, 80) ||
                  `region_concept_${conceptIndex + 1}`,
                image: cleanText(concept?.image, 12000),
                note: cleanText(concept?.note, 300),
                prompt: cleanText(concept?.prompt, 5000),
                createdAt: Number.isFinite(Number(concept?.createdAt))
                  ? Number(concept.createdAt)
                  : undefined,
              }))
              .filter((concept: any) => concept.image)
              .slice(0, 8)
          : [],
        type: mapRegionTypes.has(type) ? type : "other",
        parentRegionId: cleanText(regionParentIds(item)[0], 80) || undefined,
        parentRegionIds: Array.isArray(item.parentRegionIds) ? regionParentIds(item).map(id => cleanText(id, 80)) : undefined,
        floorLabel: cleanText(item.floorLabel, 80),
        plannedLocationCount:
          Number.isFinite(plannedLocationCount) && plannedLocationCount > 0
            ? Math.min(120, Math.max(1, Math.round(plannedLocationCount)))
            : undefined,
        zMin: Number.isFinite(zMin) ? Number(zMin.toFixed(2)) : undefined,
        zMax: Number.isFinite(zMax) ? Number(zMax.toFixed(2)) : undefined,
        order: Number.isFinite(order) ? Number(order) : index,
        mapSpaceId: cleanText(item.mapSpaceId, 80) || "map_space_surface",
        gridX: Number.isFinite(gridX)
          ? Math.round(gridX)
          : index % fallbackRegionColumns,
        gridY: Number.isFinite(gridY)
          ? Math.round(gridY)
          : Math.floor(index / fallbackRegionColumns),
        connectedRegionIds: hasExplicitRegionConnections ? [] : undefined,
        sceneFunctions: Array.isArray(item.sceneFunctions)
          ? item.sceneFunctions
              .map((value: unknown) => cleanText(value, 120))
              .filter(Boolean)
              .slice(0, 12)
          : [],
        plannedSceneNames: Array.isArray(item.plannedSceneNames)
          ? [...new Set(item.plannedSceneNames.map((value: unknown) => cleanText(value, 80)).filter(Boolean))].slice(0, 120)
          : undefined,
      };
    })
    .filter(Boolean) as any[];

  const fallbackRegion = regions[0] || {
    id: "default_region",
    name: "默认区域",
    description: "",
    type: "other",
    floorLabel: "",
    order: 0,
  };
  if (regions.length === 0) regions.push(fallbackRegion);
  const regionIds = new Set(regions.map((region) => region.id));
  const explicitRegionConnections = new Map<string, Set<string>>(
    regions.map((region) => [region.id, new Set<string>()]),
  );
  rawRegionConnections.forEach((rawTargets, sourceId) => {
    const source = explicitRegionConnections.get(sourceId);
    if (!source) return;
    rawTargets.forEach((rawTarget) => {
      const targetId =
        rawRegionIdToId.get(rawTarget) ||
        (regionIds.has(rawTarget) ? rawTarget : "");
      if (!targetId || targetId === sourceId || !regionIds.has(targetId))
        return;
      source.add(targetId);
      explicitRegionConnections.get(targetId)?.add(sourceId);
    });
  });
  regions.forEach((region) => {
    if (rawRegionConnections.has(region.id)) {
      region.connectedRegionIds = [
        ...(explicitRegionConnections.get(region.id) || []),
      ];
    }
  });

  const locations = source
    .slice(0, locationCount)
    .map((item: any, index: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const name = cleanText(item.name, 80);
      if (!name) return null;
      const id = makeId(item.id || name, index);
      const angle =
        (index / Math.max(1, locationCount)) * Math.PI * 2 - Math.PI / 2;
      const radius = index === 0 ? 0 : 1.7 + Math.floor(index / 8) * 0.72;
      const x = Number(item.x);
      const y = Number(item.y);
      const z = Number(item.z);
      const markerX = Number(item.markerX);
      const markerY = Number(item.markerY);
      const role = cleanText(item.role, 30);
      const openingMode = cleanText(item.openingMode, 30);
      const openingPriority = cleanText(item.openingPriority, 30);
      const rawRegion = cleanText(
        item.regionId || item.region || item.regionName,
        80,
      );
      const regionId =
        rawRegionIdToId.get(rawRegion) ||
        (regionIds.has(rawRegion) ? rawRegion : fallbackRegion.id);
      const rawId = cleanText(item.id, 80);
      if (rawId) rawIdToId.set(rawId, id);
      rawIdToId.set(id, id);
      rawIdToId.set(name, id);
      rawConnections.set(
        id,
        Array.isArray(item.connections)
          ? item.connections
              .map((connection: unknown) => cleanText(connection, 120))
              .filter(Boolean)
          : [],
      );
      return {
        id,
        name,
        description: cleanText(item.description, 500),
        role: mapLocationRoles.has(role)
          ? role
          : index === 0
            ? "start"
            : "other",
        connectionRole: mapConnectionRoles.has(
          cleanText(item.connectionRole, 30),
        )
          ? cleanText(item.connectionRole, 30)
          : undefined,
        regionId,
        x: Number.isFinite(x)
          ? Number(x.toFixed(2))
          : Number((Math.cos(angle) * radius).toFixed(2)),
        y: Number.isFinite(y)
          ? Number(y.toFixed(2))
          : Number((Math.sin(angle) * radius).toFixed(2)),
        z: Number.isFinite(z) ? Number(z.toFixed(2)) : 0,
        floorLabel: cleanText(item.floorLabel, 80),
        connections: [],
        openingMode:
          openingMode === "state_package"
            ? "natural_panorama"
            : mapOpeningModes.has(openingMode)
              ? openingMode
              : "auto",
        openingPriority: mapOpeningPriorities.has(openingPriority)
          ? openingPriority
          : index === 0
            ? "core"
            : index <= 5
              ? "nearby"
              : "optional",
        imagePromptHint: normalizeLocationImagePrompt(item.imagePromptHint),
        previousImagePromptHint: previousLocationImagePrompt(item),
        visualFacts: normalizeScenarioLocationVisualFacts(item.visualFacts),
        interactionFocus: cleanText(item.interactionFocus, 500),
        navigationHint: cleanText(item.navigationHint, 500),
        characterProfileId:
          cleanText(item.characterProfileId, 120) || undefined,
        markerX: Number.isFinite(markerX)
          ? Math.max(0.08, Math.min(0.92, markerX))
          : 0.2 + (index % 3) * 0.3,
        markerY: Number.isFinite(markerY)
          ? Math.max(0.12, Math.min(0.88, markerY))
          : 0.25 + (Math.floor(index / 3) % 3) * 0.28,
        generationMode:
          cleanText(item.generationMode, 30) === "connector"
            ? "connector"
            : "text",
        connectionCandidateRegionIds: Array.isArray(
          item.connectionCandidateRegionIds,
        )
          ? item.connectionCandidateRegionIds
              .map((value: unknown) => cleanText(value, 80))
              .filter(Boolean)
              .slice(0, 4)
          : undefined,
      };
    })
    .filter(Boolean) as any[];

  const ids = new Set(locations.map((location) => location.id));
  const connectionSets = new Map<string, Set<string>>(
    locations.map((location) => [location.id, new Set<string>()]),
  );
  rawConnections.forEach((connections, fromId) => {
    connections.forEach((connection) => {
      const toId = rawIdToId.get(connection);
      if (!toId || toId === fromId || !ids.has(toId)) return;
      connectionSets.get(fromId)?.add(toId);
      connectionSets.get(toId)?.add(fromId);
    });
  });

  const firstStartIndex = locations.findIndex(
    (location) => location.role === "start",
  );
  const rawSpaceIdToId = new Map<string, string>();
  const usedSpaceIds = new Set<string>();
  const normalizeSpaceId = (value: unknown, kind?: unknown, name?: unknown) => {
    const id = cleanText(value, 80);
    const normalizedKind = cleanText(kind, 30);
    const normalizedName = cleanText(name, 80);
    if (
      !id ||
      ["surface", "root", "map_surface", "map_space_surface"].includes(
        id.toLowerCase(),
      ) ||
      normalizedKind === "surface" ||
      normalizedName === "地表"
    ) {
      return "map_space_surface";
    }
    return id;
  };
  const mapSpaces = (Array.isArray(raw?.mapSpaces) ? raw.mapSpaces : [])
    .map((item: any, index: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const rawId =
        cleanText(item.id, 80) ||
        (index === 0 ? "map_space_surface" : `map_space_${index + 1}`);
      const kind = cleanText(item.kind, 30);
      const name =
        cleanText(item.name, 80) ||
        (index === 0 ? "地表" : `地图空间 ${index + 1}`);
      const id = normalizeSpaceId(rawId, kind, name);
      rawSpaceIdToId.set(rawId, id);
      rawSpaceIdToId.set(id, id);
      if (usedSpaceIds.has(id)) return null;
      usedSpaceIds.add(id);
      return {
        id,
        name,
        kind:
          id === "map_space_surface"
            ? "surface"
            : [
                  "surface",
                  "underground",
                  "upper",
                  "interior",
                  "special",
                ].includes(kind)
              ? kind
              : "special",
        parentSpaceId: cleanText(item.parentSpaceId, 80)
          ? normalizeSpaceId(item.parentSpaceId)
          : undefined,
        parentLocationId: cleanText(item.parentLocationId, 80) || undefined,
        parentRelation: [
          "above",
          "below",
          "inside",
          "outside",
          "special",
        ].includes(cleanText(item.parentRelation, 30))
          ? cleanText(item.parentRelation, 30)
          : undefined,
      };
    })
    .filter(Boolean) as any[];
  if (!mapSpaces.some((space) => space.id === "map_space_surface")) {
    mapSpaces.unshift({
      id: "map_space_surface",
      name: "地表",
      kind: "surface",
    });
  }
  const spaceIds = new Set(mapSpaces.map((space) => space.id));
  regions.forEach((region) => {
    const normalizedId =
      rawSpaceIdToId.get(region.mapSpaceId) ||
      normalizeSpaceId(region.mapSpaceId);
    region.mapSpaceId = spaceIds.has(normalizedId)
      ? normalizedId
      : "map_space_surface";
  });
  const mapPortals = (Array.isArray(raw?.mapPortals) ? raw.mapPortals : [])
    .map((item: any, index: number) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const rawParentSpaceId = cleanText(item.parentSpaceId, 80);
      const rawChildSpaceId = cleanText(item.childSpaceId, 80);
      const parentSpaceId =
        rawSpaceIdToId.get(rawParentSpaceId) ||
        normalizeSpaceId(rawParentSpaceId);
      const childSpaceId =
        rawSpaceIdToId.get(rawChildSpaceId) ||
        normalizeSpaceId(rawChildSpaceId);
      const sourceLocationId =
        rawIdToId.get(cleanText(item.sourceLocationId, 120)) ||
        cleanText(item.sourceLocationId, 120);
      const targetLocationId =
        rawIdToId.get(cleanText(item.targetLocationId, 120)) ||
        cleanText(item.targetLocationId, 120);
      const direction = cleanText(item.direction, 30);
      if (
        !spaceIds.has(parentSpaceId) ||
        !spaceIds.has(childSpaceId) ||
        !ids.has(sourceLocationId) ||
        !ids.has(targetLocationId)
      )
        return null;
      return {
        id: cleanText(item.id, 80) || `map_portal_${index + 1}`,
        parentSpaceId,
        childSpaceId,
        sourceLocationId,
        targetLocationId,
        direction: ["up", "down", "inward", "special"].includes(direction)
          ? direction
          : "inward",
        label: cleanText(item.label, 80) || "入口",
        visibleFeature: cleanText(item.visibleFeature, 180) || "可见入口",
      };
    })
    .filter(Boolean) as any[];

  return {
    regions,
    locations: locations.map((location, index) => ({
      ...location,
      role:
        index === (firstStartIndex >= 0 ? firstStartIndex : 0)
          ? "start"
          : location.role === "start"
            ? "other"
            : location.role,
      connections: Array.from(connectionSets.get(location.id) || []),
    })),
    mapSpaces,
    mapPortals,
    notes: Array.isArray(raw?.notes)
      ? raw.notes
          .map((note: unknown) => cleanText(note, 160))
          .filter(Boolean)
          .slice(0, 5)
      : [],
  };
}


export function summarizeExistingLocations(currentLocations: any, limit = 24) {
  return Array.isArray(currentLocations)
    ? currentLocations
        .slice(0, limit)
        .map((location: any) => {
          const name = cleanText(location?.name, 80);
          if (!name) return "";
          const id = cleanText(location?.id, 80);
          const descriptionText = cleanText(location?.description, 120);
          const regionText = cleanText(location?.regionId, 80);
          return `- ${id || name} / ${name}${regionText ? `（区域：${regionText}）` : ""}${descriptionText ? `：${descriptionText}` : ""}`;
        })
        .filter(Boolean)
        .join("\n")
    : "";
}


export function summarizeExistingRegions(currentRegions: any, limit = 40) {
  return Array.isArray(currentRegions)
    ? currentRegions
        .slice(0, limit)
        .map((region: any) => {
          const name = cleanText(region?.name, 80);
          if (!name) return "";
          const id = cleanText(region?.id, 80);
          const type = cleanText(region?.type, 40);
          const count = Number(region?.plannedLocationCount);
          const countText =
            Number.isFinite(count) && count > 0
              ? ` / 计划${Math.round(count)}地点`
              : "";
          const descriptionText = cleanText(region?.description, 160);
          return `- ${id || name} / ${name}${type ? ` / ${type}` : ""}${countText}${descriptionText ? `：${descriptionText}` : ""}`;
        })
        .filter(Boolean)
        .join("\n")
    : "";
}


export function summarizeCharacterProfiles(
  scenarioCharacterProfiles: any,
  limit = 10,
) {
  return Array.isArray(scenarioCharacterProfiles)
    ? scenarioCharacterProfiles
        .slice(0, limit)
        .map((profile: any) => {
          const name = cleanText(profile?.name, 40);
          const role = cleanText(profile?.role, 80);
          const summary = cleanText(
            profile?.summary || profile?.description,
            120,
          );
          return name
            ? `${name}${role ? `（${role}）` : ""}${summary ? `：${summary}` : ""}`
            : "";
        })
        .filter(Boolean)
        .join("、")
    : "";
}


export function createSafeId(
  value: unknown,
  prefix: string,
  index: number,
  usedIds: Set<string>,
) {
  const base =
    cleanText(value, 80)
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 42) || `${prefix}_${index + 1}`;
  let id = base.startsWith(`${prefix}_`) ? base : `${prefix}_${base}`;
  let suffix = 2;
  while (usedIds.has(id)) {
    id = `${base}_${suffix}`;
    suffix += 1;
  }
  usedIds.add(id);
  return id;
}


export function normalizeCreativeNotes(raw: any) {
  return Array.isArray(raw)
    ? raw
        .map((note: unknown) => cleanText(note, 180))
        .filter(Boolean)
        .slice(0, 6)
    : [];
}


export function normalizeCharacterRosterNotes(
  raw: any,
  actualRosterCount: number,
) {
  const count = Math.max(0, Math.round(Number(actualRosterCount) || 0));
  return normalizeCreativeNotes(raw).map((note) =>
    note.replace(
      /最终\s*(?:roster|人物名单|名单)\s*(?:共|有|为)?\s*\d+\s*(?:位|名)?\s*人/gi,
      `最终名单以程序去重后的 ${count} 人为准`,
    ),
  );
}


export function normalizeCreativeCharacterProfiles(
  raw: any,
  characterStatusIds = new Set<string>(),
) {
  const usedIds = new Set<string>();
  return Array.isArray(raw)
    ? raw
        .slice(0, 300)
        .map((profile: any, index: number) => {
          const name = cleanText(profile?.name, 40);
          if (!name) return null;
          const statusValues = Object.fromEntries(
            Object.entries(profile?.statusValues || {})
              .filter(
                ([id, value]) =>
                  characterStatusIds.has(id) && Number.isFinite(Number(value)),
              )
              .map(([id, value]) => [id, Number(value)]),
          );
          return {
            id: createSafeId(profile?.id || name, "character", index, usedIds),
            name,
            aliases: cleanText(profile?.aliases, 120),
            role: cleanText(profile?.role, 120),
            description: cleanText(
              profile?.description || profile?.summary,
              900,
            ),
            appearance: cleanText(profile?.appearance, 900),
            personality: cleanText(profile?.personality, 700),
            speakingStyle: cleanText(profile?.speakingStyle, 500),
            presenceRules: cleanText(profile?.presenceRules, 600),
            appearanceRules: cleanText(profile?.appearanceRules, 600),
            statusValues,
            referenceImages: [],
            portraitVariants: [],
          };
        })
        .filter(Boolean)
    : undefined;
}


export function buildCharacterDossierPrompt({
  request,
  revision,
  currentProfile,
  scenario,
}: {
  request: unknown;
  revision: unknown;
  currentProfile: any;
  scenario: any;
}) {
  const creatorWish = String(scenario?.creativeBrief?.wish || "").trim();
  const worldSections = Array.from(
    String(scenario?.systemPrompt || "").matchAll(
      /【([^】]+)】([\s\S]*?)(?=【[^】]+】|$)/g,
    ),
  )
    .filter((match) => /世界观|时代|社会|文化|生活常识|公共常识/.test(match[1]))
    .filter(
      (match) =>
        !/生成|图片|视觉|地点|地图|玩法|任务|事件|写作|文字/.test(match[1]),
    )
    .map((match) => {
      const publicBackground = match[2]
        .trim()
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .filter(
          (paragraph) =>
            !/这张卡|本卡|玩家|玩法|生成|图片|写作|创作|设计重点|世界的反差来自/.test(
              paragraph,
            ),
        )
        .join("\n\n");
      return publicBackground ? "【" + match[1] + "】" + publicBackground : "";
    })
    .filter(Boolean)
    .join("\n")
    .slice(0, 2400);
  const worldBackground =
    worldSections || cleanText(scenario?.description, 1200);
  const rosterEntry = (
    Array.isArray(scenario?.creativeBrief?.characterRoster)
      ? scenario.creativeBrief.characterRoster
      : []
  ).find(
    (entry: any) =>
      cleanText(entry?.id, 120) === cleanText(currentProfile?.id, 120) ||
      cleanText(entry?.name, 80).toLocaleLowerCase() ===
        cleanText(currentProfile?.name, 80).toLocaleLowerCase(),
  );
  const assignedLocationIds = new Set(
    [
      rosterEntry?.primaryLocationId,
      ...(Array.isArray(rosterEntry?.frequentLocationIds)
        ? rosterEntry.frequentLocationIds
        : []),
    ]
      .map((value) => cleanText(value, 120))
      .filter(Boolean),
  );
  const assignedLocations = (
    Array.isArray(scenario?.presetLocations) ? scenario.presetLocations : []
  )
    .filter((location: any) =>
      assignedLocationIds.has(cleanText(location?.id, 120)),
    )
    .map((location: any) => ({
      id: cleanText(location?.id, 120),
      name: cleanText(location?.name, 120),
      description: cleanText(location?.description, 240),
    }));
  // This person's own entries, the world entries, and the regions where they
  // live or work; never the other characters' research.
  const characterId = cleanText(currentProfile?.id, 120) || cleanText(rosterEntry?.id, 120);
  const knowledgeSource = knowledgeEntriesOf(scenario?.creativeBrief?.creatorKnowledge).length
    ? scenario.creativeBrief.creatorKnowledge
    : currentCreatorKnowledge();
  const characterKnowledgeText = buildScopedKnowledgePrompt(knowledgeSource, {
    characterIds: characterId ? [characterId] : [],
    regionIds: [...new Set([
      ...(Array.isArray(rosterEntry?.frequentRegionIds) ? rosterEntry.frequentRegionIds : []),
      ...(Array.isArray(scenario?.presetLocations) ? scenario.presetLocations : [])
        .filter((location: any) => assignedLocationIds.has(cleanText(location?.id, 120)))
        .map((location: any) => location?.regionId),
    ].map((id: unknown) => cleanText(id, 80)).filter(Boolean))],
  }, 4000);
  const characterStatusDefinitions = Array.isArray(scenario?.statusPanel?.items)
    ? scenario.statusPanel.items
        .filter(
          (item: any) => item?.group === "character" && item?.type === "number",
        )
        .map((item: any) => ({
          id: cleanText(item.id, 80),
          label: cleanText(item.label, 40),
          min: Number(item.min),
          max: Number(item.max),
          default: Number(item.initialValue),
          bands: item.bands,
          description: cleanText(item.description, 180),
        }))
    : [];
  return [
    scenario?.creativeBrief?.worldSourceMode === "fanwork" && scenario?.creativeBrief?.worldSourceName
      ? `原作：《${cleanText(scenario.creativeBrief.worldSourceName, 160)}》。按作品和身份区分同名者，作者明确改动的设定优先。` : "",
    "你是一名人物设定师。创作者给了你一个人物想法和这个人物生活的世界，请把这个人真正想明白，再整理成一份以后可以反复使用的人物档案。",
    "写得像你在向另一位编剧或演员介绍一个具体的人。使用自然、直接、没有歧义的话，不写空泛的人设宣传，也不写只有系统开发者才懂的说明。",
    "先想想这个人独处时在忙什么、和谁相处会换一种口气。用具体举动、句长、停顿或措辞让人遮住姓名也能听出是谁。不要给所有人套相同的心理评估、轮流盘问或固定口癖。保留有依据的熟人关系，别预设玩家与他的关系。",
    "不要只告诉人‘他很温柔、神秘、傲娇或复杂’。要继续说清楚：什么事情会让他出现这种反应，他当时会先做什么、怎样说、对谁会不同，以及他通常会把什么藏起来。",
    "一个人可以有互相矛盾的侧面，但每一面都要有出现的条件。不要让某个显眼特征占满他的每一句话，也不要把一次临时情绪写成永远不变的性格。",
    "写清他的认知边界。他只知道亲历、亲眼看见、被人告知或属于公共常识的事情；作者知道的秘密，不等于人物也知道。",
    "现有档案不为空时，只修改创作者明确要求修改的部分，其余身份、关系和核心性格保持一致。不要安排未来剧情结果、地图位置或图片链接。",
    "下面的例子只解释写法，不能照搬其中的人物和情节。",
    "正例：‘她平时说话很快；需要承认自己没听懂时，她会先把手里的笔放下，再把对方最后一句复述一遍确认。’这里同时写出了触发条件、动作和她应对难堪的方式。",
    "反例：‘她外冷内热，内心柔软，拥有复杂而神秘的过去。’这句话没有告诉演员她会怎样行动。",
    "正例：‘面对陌生人时他说话客气而简短；和一起工作多年的同伴争执时，他会直接指出问题，但不会拿对方的旧失误攻击人。’这里写出了关系不同带来的表现差异。",
    "反例：无论面对谁、无论发生什么，都让角色重复同一句口癖，或者一被追问就说出全部秘密。",
    "speechExamples 要写成简短的情境示范，不是孤立金句。每条用自然的一两句话交代发生了什么、人物做了什么或说了什么，让人看得出这个人的反应方式。",
    "dossierNotes 用来写认知边界和最容易被演错的地方，例如‘不要把谨慎演成胆小’。presenceRules 只写他通常会去什么地方、因为什么会在那里出现。",
    "appearance 是稳定外观，appearanceRules 是其中必须保持的可见特征，两者描述同一个人。修正外观时同步校正这两处，不能正文已经变了而规则仍锁定旧发色或旧衣装；只保留与新外观相容的原有约束。speakingStyle 要说明他怎样组织语言、在不同关系或压力下有什么变化，不要只放情绪标签。",
    isProfileFirstPlanning(scenario?.creativeBrief?.characterPlanningVersion) && !assignedLocations.length
      ? "当前先完成人物自身设定，具体活动地点和作息尚未安排。presenceRules只写有依据的居所、职责、偏好或不适合出现的情境，不锁定具体场景编号，不为了名额杜撰关系；coreSchedule返回空数组。其余完整档案字段照常生成。"
      : "核心作息已经由人物活动安排阶段决定。这里不要新增、删除或改写作息；coreSchedule 原样返回当前人物档案中的值，没有时返回空数组。",
    "创作者补充中，如果只是要求某些人物进入名单、某个区域需要人物或某些地点应出现对应人物，这属于名单与安排偏好：不要把其中列举的其他人物名或地点机械抄进当前人物档案，也不要据此虚构当前人物认识他们。只有明确针对当前人物，或明确适用于所有人物的性格、外观、表达、认知与关系要求，才应用到本档案。",
    creatorWish
      ? `创作者原始世界愿望（只应用与当前人物有关的设定，不把作者要求当成人物知识，也不重排名单、地点或作息）：\n${creatorWish}`
      : "",
    "角色数值只能填写下方共享定义中已有的 id。它们是这个人物第一次登记时的初值,不要创造新数值。",
    `共享角色数值：${JSON.stringify(characterStatusDefinitions)}`,
    `这个人物生活的世界：${JSON.stringify({
      title: cleanText(scenario?.title, 120),
      background: worldBackground,
      characterAppearanceStyle: cleanText(
        scenario?.characterArtGuide || scenario?.characterArtStyle?.prompt,
        500,
      ),
      assignedActivityLocations: assignedLocations,
    })}`,
    knowledgePromptSection(characterKnowledgeText),
    `玩家的人物想法：${cleanText(request, 2000)}`,
    currentProfile && Object.keys(currentProfile).length
      ? `当前人物档案：${JSON.stringify(currentProfile)}`
      : "",
    cleanText(revision, 1600)
      ? `本次修改要求：${cleanText(revision, 1600)}`
      : "",
    "只返回 JSON：",
    JSON.stringify({
      name: "人物名",
      aliases: "别名或识别词",
      age: "年龄或年龄感",
      gender: "性别或称谓",
      heightCm: 170,
      identity: "身份与职业",
      role: "在世界中的作用",
      description: "经历、目标、关系和可持续发展的矛盾",
      appearance: "稳定外貌、服装和随身特征",
      personality:
        "能看见的偏好、小动作、面对具体的人或事会有的反差",
      speakingStyle:
        "用简短自然的话点出这个人独有的语感和一处关系反差，最有辨识度的放在开头",
      speechExamples: [
        "情境：有人当面夸奖他。表现：他先把功劳推给同伴，整理了一下桌上的东西，才低声补一句谢谢。",
        "情境：玩家追问他不愿谈的旧事。表现：他停下手里的动作，反问玩家为什么突然关心这个，只透露一件可以确认的事实。",
      ],
      dossierNotes:
        "人物知道什么、不知道什么；最容易被模型演错的地方；需要长期保持的关系边界",
      presenceRules: "适合出现的地点或情境",
      coreSchedule: [
        {
          id: "night_rest",
          startMinute: 1380,
          endMinute: 360,
          locationId: assignedLocations[0]?.id || "已登记场景 id",
          activity: "回到住处休息",
        },
      ],
      appearanceRules: "生成同一角色图片时不能改变的视觉特征",
      statusValues: Object.fromEntries(
        characterStatusDefinitions.map((item: any) => [item.id, item.default]),
      ),
    }),
  ]
    .filter(Boolean)
    .join("\n\n");
}


export function buildCompactCharacterRosterEvidence(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  regions: any[];
  locations?: any[];
  characterCount: unknown;
  currentRoster: any[];
  currentProfiles: any[];
  revisionInstruction?: unknown;
}) {
  const locationRecordsByRegionId = new Map<string, any[]>();
  (Array.isArray(params.locations) ? params.locations : []).forEach(
    (location) => {
      const regionId = cleanText(location?.regionId, 80);
      const name = cleanText(location?.name, 100);
      if (!regionId || !name) return;
      const visualFacts =
        location?.visualFacts && typeof location.visualFacts === "object"
          ? location.visualFacts
          : {};
      const signals = [
        cleanText(location?.description, 110),
        cleanText(visualFacts?.spaceType, 80),
        cleanText(location?.interactionFocus, 80),
      ]
        .filter(Boolean)
        .slice(0, 3);
      locationRecordsByRegionId.set(regionId, [
        ...(locationRecordsByRegionId.get(regionId) || []),
        {
          id: cleanText(location?.id, 80),
          name,
          role: cleanText(location?.role, 40) || undefined,
          signals,
        },
      ]);
    },
  );
  const regions = (Array.isArray(params.regions) ? params.regions : []).map(
    (region) => {
      const id = cleanText(region?.id, 80);
      return {
        id,
        name: cleanText(region?.name, 100),
        description: cleanText(region?.description, 240),
        sceneFunctions: Array.isArray(region?.sceneFunctions)
          ? region.sceneFunctions
              .map((value: unknown) => cleanText(value, 120))
              .filter(Boolean)
              .slice(0, 8)
          : [],
        locations: locationRecordsByRegionId.get(id) || [],
      };
    },
  );
  return {
    title: cleanText(params.title, 120) || "未命名世界",
    description: cleanText(params.description, 800),
    creatorWish: String(params.creatorWish || "").trim(),
    worldSetting: cleanText(params.worldSetting, 3200),
    planText: String(params.planText || params.worldSetting || "").slice(
      0,
      3200,
    ),
    worldSourceMode: cleanText(params.worldSourceMode, 40) || "unspecified",
    worldSourceName: cleanText(params.worldSourceName, 160) || "无",
    minimum: normalizeWorldCharacterCount(
      params.characterCount,
      regions.length,
    ),
    regions,
    revisionInstruction: cleanText(params.revisionInstruction, 2000),
    isRosterRevision:
      cleanText(params.revisionInstruction, 2000).length > 0 &&
      params.currentRoster.length > 0,
    currentRoster: (params.currentRoster || []).map((entry: any) => ({
      id: cleanText(entry?.id, 80),
      name: cleanText(entry?.name, 80),
      role: cleanText(entry?.role, 160),
      homeRegionId: cleanText(entry?.homeRegionId, 80) || undefined,
      rosterScope: cleanText(entry?.rosterScope, 40) || undefined,
      mobilityClass: cleanText(entry?.mobilityClass, 40) || undefined,
    })),
    currentProfiles: (params.currentProfiles || []).map((profile: any) => ({
      id: cleanText(profile?.id, 80),
      name: cleanText(profile?.name, 80),
      role: cleanText(profile?.role || profile?.identity, 160),
    })),
    worldSpaceStructure: cleanText(params.worldSpaceStructure, 3000),
    worldCharacterStructure: cleanText(params.worldCharacterStructure, 3000),
  };
}


export function buildCharacterRosterRegionalBatchPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  regions: any[];
  locations?: any[];
  characterCount: unknown;
  currentRoster: any[];
  currentProfiles: any[];
  revisionInstruction?: unknown;
  batchRegions: any[];
  batchIndex: number;
  batchCount: number;
}) {
  const context = buildCompactCharacterRosterEvidence(params);
  const batchRegionIds = new Set(
    (params.batchRegions || [])
      .map((region) => cleanText(region?.id, 80))
      .filter(Boolean),
  );
  const batchRegions = context.regions.filter((region) =>
    batchRegionIds.has(region.id),
  );
  return [
    "你正在执行人物名单设计的第一阶段：逐区域查漏。",
    `这是第 ${params.batchIndex + 1}/${params.batchCount} 批，本次一起审查指定的 ${params.batchRegions.length} 个区域，共用一次世界资料；每个区域分别返回查漏结果，不输出最终人物名单。`,
    "请检查当前区域、具体场景和世界事实是否明显支持某些人物进入最终世界名单。这里只是在为最终统一名单提供证据，不给人物绑定所属区域，也不判断他以后能否跨区。",
    "名单是玩家可以遇见并互动的独立人物，不把玩家本人再复制成一个NPC。原作主角若不是本卡玩家扮演的身份，仍可作为独立人物入选。",
    "区域可以提出多名人物，也可以在确实没有任何人物被这里直接支持时返回空数组。荒野、云海、危险通道或纯过渡区域不必为了覆盖率强行安排代表人物。",
    "只根据当前世界概览、区域说明、已确认地点证据和可核验的世界事实判断。不要为了凑数量创造没有依据的新人物，也不要因为人物会去别处活动就在这里重复创造第二份。",
    "如果世界来源属于已有作品，遵守该作品的正式人物范围；如果是不绑定作品的原创世界，只使用当前世界资料中有依据的人物身份。",
    "这一阶段只返回区域查漏结果，不输出人物分类，不安排活动地点、权重、作息、任务、出场顺序或完整人物档案。后续全局阶段会统一去重并决定最终名单。",
    context.creatorWish
      ? `创作者原始世界愿望（其中与人物有关的要求同样适用，仅落实本阶段职责）：\n${context.creatorWish}`
      : "",
    context.revisionInstruction
      ? `创作者本次人物设计要求：${context.revisionInstruction}`
      : "",
    `世界名称：${context.title}`,
    `作品来源类型：${context.worldSourceMode}`,
    `所属作品或世界名称：${context.worldSourceName}`,
    `世界概览：${context.planText || context.description || "无"}`,
    `空间与地图层级概括：${context.worldSpaceStructure || "无"}`,
    `人物构成概括：${context.worldCharacterStructure || "无"}`,
    `全区域索引（只用于知道当前世界的范围，不要替本批之外的区域输出审查）：${JSON.stringify(context.regions.map(({ id, name }) => ({ id, name })))}`,
    `当前区域证据：${JSON.stringify(batchRegions)}`,
    `现有人物名单：${JSON.stringify(context.currentRoster)}`,
    `已有完整人物档案摘要：${JSON.stringify(context.currentProfiles)}`,
    "只返回合法 JSON，不要加 Markdown 或解释：",
    JSON.stringify({
      regionalCharacterPlans: [
        {
          regionId: "已经存在的区域 id",
          characters: [
            {
              name: "人物姓名",
              role: "身份或职业",
              reason: "当前区域或地点为什么支持把这个人物纳入世界名单",
              supportingLocationIds: ["已经存在的地点 id"],
            },
          ],
          uncoveredNeeds: ["这个区域仍可能缺少的角色类型或设定核查项"],
        },
      ],
    }),
  ]
    .filter(Boolean)
    .join("\n\n");
}


export function buildCharacterRosterGlobalSynthesisPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  regions: any[];
  locations?: any[];
  characterCount: unknown;
  currentRoster: any[];
  currentProfiles: any[];
  revisionInstruction?: unknown;
  regionalCharacterPlans: any[];
  characterPlanningVersion?: unknown;
  characterCountManual?: boolean;
}) {
  const context = buildCompactCharacterRosterEvidence(params);
  const budget = isCoordinatedCharacterPlanning(params.characterPlanningVersion)
    ? creatorRosterBudget(context.minimum, new Set((params.locations || []).map(location => location.id)).size, params.characterCountManual, params.characterPlanningVersion === PERSON_ROSTER_CHARACTER_PLANNING)
    : undefined;
  const globalRegionIndex = context.regions.map((region) => ({
    id: region.id,
    name: region.name,
    description: cleanText(region.description, 120),
    locations: (region.locations || []).map((location: any) => ({
      id: cleanText(location?.id, 80),
      name: cleanText(location?.name, 100),
    })),
  }));
  const regionalCandidateIndex = (params.regionalCharacterPlans || []).map(
    (plan: any) => ({
      regionId: cleanText(plan?.regionId, 80),
      characters: (Array.isArray(plan?.characters) ? plan.characters : []).map(
        (entry: any) => ({
          name: cleanText(entry?.name, 80),
          role: cleanText(entry?.role, 100),
          reason: cleanText(entry?.reason || entry?.selectionReason, 100),
          supportingLocationIds: (Array.isArray(entry?.supportingLocationIds)
            ? entry.supportingLocationIds
            : []
          )
            .map((value: unknown) => cleanText(value, 80))
            .filter(Boolean)
            .slice(0, 4),
        }),
      ),
    }),
  );
  return [
    "你正在执行人物名单设计的第二阶段：统一人物名单汇总。",
    "请基于当前世界的全部已确认事实进行判断，不把任何其他世界的固定人物或地点当成默认答案。",
    "区域批次只提供了逐区域查漏证据。现在从全世界统一决定最终需要哪些人物，并检查是否还缺少不依赖某个固定区域、但对世界观、组织、规则、关系或玩家偏好很重要的人物。",
    "最终只有一张普通人物名单，不输出区域人物、世界人物、固定人物或流动人物分类，也不绑定 homeRegionId。人物以后会在下一阶段分别从自己的视角查看完整地图并决定活动地点。",
    "名单是玩家可以遇见并互动的独立人物，不把玩家本人再复制成一个NPC。原作主角若不是本卡玩家扮演的身份，仍可作为独立人物入选。",
    "允许某些区域没有任何专属人物；也允许同一个人物以后出现在多个区域。不要为了让每个区域都有代表而增加人物，也不要因为人物有固定居所就预先限制他只能待在那里。",
    "使用当前作品或世界中正式存在、可唯一识别的称呼。正式存在但没有个人姓名的角色，也可以使用作品中稳定、唯一的官方称呼。不要把同一人物的简称、称号和全名同时作为两个人返回；若现有资料出现多种叫法，只保留最能唯一识别的一种。",
    "如果世界来源属于已有作品，遵守该作品的正式人物范围；如果是不绑定作品的原创世界，只使用当前世界资料中有依据的人物身份。联网工具始终可用，只在事实不确定或需要核对人物归属时使用。",
    "属于同一作品并不等于适合当前地图的普通运行。若人物的正常生活位于另一个时代、世界层或当前地图外，只能借助梦境、回忆、一次性事故、特殊仪式或极少发生的越界事件进入，就不要放进普通最终名单；只有当前世界资料明确提供稳定、可重复的日常通路或活动依据时才可以纳入。",
    params.characterCountManual && budget ? `玩家手填 ${budget.target} 人，最终名单必须恰好 ${budget.target} 人；不把手填值改为自动推荐或浮动区间。` : "",
    budget && params.characterPlanningVersion === PERSON_ROSTER_CHARACTER_PLANNING
      ? `本轮目标约 ${budget.target} 人，允许 ${budget.min}–${budget.max} 人。根据玩家愿望、世界设定和现有地点决定有意义的人物名单；场景没有人物名额上限，不因共享居所或职责排除必要人物。后续每人安排3至12个不同地点。`
      : budget
      ? `本轮目标约 ${budget.target} 人，允许 ${budget.min}–${budget.max} 人；这是可玩名单，不是作品人物百科，不把目标当作不断扩张的最低人数。${budget.sceneCount} 个真实场景，每场最多3位候选，每人至少3个、通常4–6个有不同活动意义的地点，需要给热门地区和跨区访问留下容量。区域提名不必全部入选，优先玩家明确要求与当前世界不可或缺的人物。不能为了填人数塞入同一据点的大量次要角色，也不能用无人区容量冒充热门据点的可用空间。现有人物名单只用于了解上一版和复用稳定id；仅本次明确生成新名单，不改已保存名单。若玩家明确的人数或必备人物与本轮容量冲突，请在n说明，不能静默漏掉点名人物。`
      : `最终人数不少于 ${context.minimum} 人；这是最低人数，不是精确人数。可以根据世界规模和人物必要性合理超过，但不要无意义堆满名单。现有人物名单只用于了解上一版和复用稳定 id，不是必须保留的锁定结果；本次必须重新设计完整 fresh 名单。`,
    "这一阶段只决定人物名单和选择依据，不安排活动地点、权重、作息、任务、出场顺序或完整人物档案。创作者本次人物要求属于本次运行的个人偏好，必须认真吸收，但不能写死成其他世界也会使用的通用规则。",
    "输出前必须逐字回看创作者本次人物设计要求。创作者明确点名并希望出现的人物，只要属于当前世界且不与已确认事实冲突，就必须逐一进入最终 r；不要把‘比如’或列举写法误判成可以随意忽略的参考例子。若确实无法纳入，只能在 n 中逐项说明事实冲突。",
    context.creatorWish
      ? `创作者原始世界愿望（其中与人物有关的要求同样适用，仅落实本阶段职责）：\n${context.creatorWish}`
      : "",
    context.revisionInstruction
      ? `创作者本次人物设计要求：${context.revisionInstruction}`
      : "",
    `世界名称：${context.title}`,
    `作品来源类型：${context.worldSourceMode}`,
    `所属作品或世界名称：${context.worldSourceName}`,
    `世界概览：${context.planText || context.description || "无"}`,
    `空间与地图层级概括：${context.worldSpaceStructure || "无"}`,
    `人物构成概括：${context.worldCharacterStructure || "无"}`,
    `全部区域与地点索引：${JSON.stringify(globalRegionIndex)}`,
    `区域候选索引：${JSON.stringify(regionalCandidateIndex)}`,
    `现有人物名单：${JSON.stringify(context.currentRoster)}`,
    `已有完整人物档案摘要：${JSON.stringify(context.currentProfiles)}`,
    "只返回合法 JSON，不要加 Markdown 或解释。不要返回 regionalCharacterPlans、worldCharacterPlans 或人物分类字段；程序会保留区域查漏证据，并把紧凑表还原成正式 roster。返回：",
    JSON.stringify({
      r: [["人物姓名", "身份或职业", "不超过 30 字的入选依据"]],
      n: ["最多 3 条需要创作者知道的说明"],
    }),
    `输出限制：r 中每人必须恰好 3 项，最终${budget ? ` ${budget.min}–${budget.max} 人` : `不少于 ${context.minimum} 人且不超过 ${MAX_WORLD_CHARACTER_COUNT} 人`}。同一姓名只能出现一次。不要复述人物设定、地点说明，也不要输出 homeRegionId、rosterScope、mobilityClass、sourceRegionIds 或 supportingLocationIds。`,
  ]
    .filter(Boolean)
    .join("\n\n");
}


export type CharacterWorldLocationPlan = {
  characterId: string;
  assignments: Array<{
    locationId: string;
    weight: number;
    anchor: boolean;
    reason?: string;
  }>;
  coreSchedule: any[];
  notes: string[];
};


export function buildCharacterWorldLocationPlanPrompt(params: {
  title: unknown;
  description: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  worldSpaceStructure?: unknown;
  worldCharacterStructure?: unknown;
  regions: any[];
  locations: any[];
  character: any;
  revisionInstruction?: unknown;
  characterPlanningVersion?: unknown;
}) {
  const coordinated = params.characterPlanningVersion === COORDINATED_CHARACTER_PLANNING;
  const creatorWish = String(params.creatorWish || "").trim();
  const regionNameById = new Map(
    params.regions.map((region) => [
      cleanText(region?.id, 80),
      cleanText(region?.name, 100),
    ]),
  );
  const sceneIndexById = new Map(
    params.locations.map((location, index) => [cleanText(location?.id, 80), index + 1]),
  );
  const locations = params.locations.map((location, index) => [
    index + 1,
    cleanText(location?.name, 100),
    regionNameById.get(cleanText(location?.regionId, 80)) || "",
    cleanText(location?.description, 180),
  ]);
  const character = {
    id: cleanText(params.character?.id, 80),
    name: cleanText(params.character?.name, 80),
    role: cleanText(params.character?.role, 180),
    selectionReason: cleanText(params.character?.selectionReason, 240),
    sourceRegionIds: Array.isArray(params.character?.sourceRegionIds)
      ? params.character.sourceRegionIds
          .map((value: unknown) => cleanText(value, 80))
          .filter(Boolean)
      : [],
    supportingSceneIndexes: Array.isArray(
      params.character?.supportingLocationIds,
    )
      ? params.character.supportingLocationIds
          .map((value: unknown) => sceneIndexById.get(cleanText(value, 80)))
          .filter((value: unknown) => value !== undefined)
      : [],
  };
  return [
    coordinated
      ? "你正在独立思考这个人物日常可能去的场景，输出供全局首次安排选择的候选偏好，不是在锁定最终活动地点。"
      : "你正在从一个人物自己的视角，为他选择在整个世界正常运行时可能出现的活动场景。",
    "不要先把人物归类为区域人物、世界人物、固定人物或流动人物。直接根据这个人的身份、性格、职责、关系、能力和正常生活方式查看完整地图；跨区域活动如果符合人物本身就可以选择。",
    coordinated
      ? "每人提供3–12个有实际依据的不同候选场景。有自然替代时尽量给6–10个，供后续在每场最多3人的前提下挑选至少3个；不为凑候选虚构关系，固定职责者可以较少。包含不同活动与合理跨区往来，不要把全部人都默认指向同一个著名前庭。"
      : "为当前人物选择至少 3 个、最多 12 个不同场景。数量不是越多越好：不爱出门、职责固定或身体受限的人可以只有 3 到 5 个；经常旅行、巡查、采访、经商、处理事务或自由行动的人可以更多。",
    "只登记玩家在普通游戏运行中确实有合理机会遇到此人的地方。仅在极端剧情、偶然事故或理论上勉强可能到达的地点不要登记。",
    "场景引用只使用下表从 1 开始的整数 sceneIndex，p 的第一项与 s 的第四项都填该序号；supportingSceneIndexes 也是同一张表的序号。不要编写或拼接地点 ID，不用区域编号代替场景序号。",
    coordinated
      ? "先筛选最多12处，再输出候选；不要逐一列遍全图。p每项严格为[原表场景序号,权重,a或f,活动依据,原表场景名称]。序号是下方完整场景表里的固定编号，不是你新列出的候选排序；第五格逐字抄原表该序号的场景名称，再核对活动依据确实适用于这个名称和简介。不要将拜访、起居、工作等不同用途混淆。"
      : "",
    coordinated
      ? "a只表示有明确事实证明必须保留的具体居所或不可替代的固定工作/值守场景。认识主人、属于同一组织、经常做客、强设定关联、喜欢这里，都不能单独成为a；寺院同伴并不等于人人必须锁定本堂与起居间。f是日常、社交、采买、游历等可选访问，允许全局舍弃，未选中的候选不算最终分配。不能隐瞒真正必需的居所来迁就人数。每项第四格用不超过40字写实际活动依据，a尤其要说明为何具体到这一景且不可替代。"
      : "地点关系分为两种：a 表示不可在后续区域整理中替换的核心地点，例如居所、工作场所、经营地点、固定职责或强设定关系；f 表示同一区域内可以换到另一个同样合理场景的普通活动地点。",
    coordinated
      ? "事实的精度必须匹配：已知住在某区域、建筑群或组织据点，不等于已知住在其中某个房间。场景简介的共用休息、集体修行、接待等用途，只证明可以在此活动，不证明此人必须在这一景活动。没有明确到此人和具体场景的专属居住或不可替代职责依据时，使用f并按重要性提高权重；不能把公共起居室推定为全体成员的个人卧室，或把场所用途推定为每人的固定职责。真实明确的共同居所仍须如实标a，不能为了容量改称f。"
      : "",
    "权重 1 到 100。核心地点通常最高；正常往来使用中等权重；偶尔但合理的访问使用较低权重。不要为了覆盖地图而虚构关系。",
    "可以主动使用联网核验，但只在人物设定、地点关系或作品事实不确定时搜索。创作者本次人物要求是本次运行的个人偏好，不是其他世界也必须遵守的通用规则。",
    "作息最多3段，只引用标记为 a 的核心地点。第六格 job 表示必须守时的职责，gravity 表示有时会去、可以放弃的习惯。保留通勤及真正空闲的时间，不把日常消遣写成工作。没有依据时返回空数组。",
    coordinated
      ? "不要为了填写作息而反推一个a地点，也不要把自行拟定的每日休息、例行修行或巡视时间当成不可替代关系的证据。a可以为空；人物仍可在f候选中拥有清楚的日常生活。先完成p，再列出p里标a的序号：s每项的第四格只能从这份a序号中取，绝不能引用f。没有明确的作息或时段偏好就返回s:[]，不需要用满3段；通常的参拜、接待、休息或修行不是必须填写的班表。"
      : "",
    coordinated
      ? '如确有核心作息，s中每一项严格为["唯一作息id",开始分钟,结束分钟,场景序号,"活动","job或gravity"]，共6格；时间为0–1439的整数、起止不同，可跨午夜。场景序号是整数，必须在p中标为a。不要把地点、权重或活动依据放进时间字段；例如某人的明确固定职责在p中第18号a场景，每日8点至10点，则该段为["duty",480,600,18,"履行固定职责","job"]。这只是格式示例，没有明确安排时仍用空数组。'
      : "",
    "只返回合法 JSON，不要 Markdown、完整人物档案、剧情或解释。",
    creatorWish
      ? `创作者原始世界愿望（其中与人物有关的要求同样适用，仅落实本阶段职责）：\n${creatorWish}`
      : "",
    "世界名称：" + (cleanText(params.title, 120) || "未命名世界"),
    "作品来源类型：" + (cleanText(params.worldSourceMode, 40) || "unspecified"),
    "所属作品或世界名称：" + (cleanText(params.worldSourceName, 160) || "无"),
    "世界概览：" +
      String(
        params.planText || params.worldSetting || params.description || "无",
      ).slice(0, 3600),
    "空间与地图层级概括：" +
      (cleanText(params.worldSpaceStructure, 3000) || "无"),
    "人物构成概括：" +
      (cleanText(params.worldCharacterStructure, 3000) || "无"),
    cleanText(params.revisionInstruction, 2000)
      ? "创作者本次人物设计要求：" + cleanText(params.revisionInstruction, 2000)
      : "",
    "当前人物：" + JSON.stringify(character),
    "完整场景 [sceneIndex（从1开始）, 名称, 区域名, 简介]：" + JSON.stringify(locations),
    "输出结构：" +
      JSON.stringify({
        p: coordinated
          ? [[1, 90, "a", "具体居所或不可替代职责依据", "原表第1景的名称"], [2, 60, "f", "日常活动依据", "原表第2景的名称"], [3, 30, "f", "日常访问依据", "原表第3景的名称"]]
          : [[1, 90, "a"], [2, 60, "f"], [3, 30, "f"]],
        s: coordinated ? [] : [["schedule_id", 480, 600, 1, "固定职责"]],
        n: ["最多两条必要说明"],
      }),
  ]
    .filter(Boolean)
    .join("\n\n");
}


export function getCharacterWorldLocationCapacitySnapshot(
  characterPlans: CharacterWorldLocationPlan[],
  regions: any[],
  locations: any[],
) {
  const regionById = new Map(
    regions.map((region) => [cleanText(region?.id, 80), region]),
  );
  const locationById = new Map(
    locations.map((location) => [cleanText(location?.id, 80), location]),
  );
  const regionStats = new Map<
    string,
    { regionId: string; name: string; capacity: number; count: number }
  >();
  regions.forEach((region) => {
    const regionId = cleanText(region?.id, 80);
    const locationCount = locations.filter(
      (location) => cleanText(location?.regionId, 80) === regionId,
    ).length;
    regionStats.set(regionId, {
      regionId,
      name: cleanText(region?.name, 100),
      capacity: locationCount * 4,
      count: 0,
    });
  });
  characterPlans.forEach((plan) =>
    plan.assignments.forEach((assignment) => {
      const regionId = cleanText(
        locationById.get(assignment.locationId)?.regionId,
        80,
      );
      const stat = regionStats.get(regionId);
      if (stat) stat.count += 1;
    }),
  );
  return {
    regionById,
    locationById,
    stats: Array.from(regionStats.values()).map((stat) => ({
      ...stat,
      remaining: stat.capacity - stat.count,
    })),
  };
}


export function buildCharacterCapacityRelocationPrompt(params: {
  title: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  regions: any[];
  locations: any[];
  roster: any[];
  characterPlans: CharacterWorldLocationPlan[];
}) {
  const creatorWish = String(params.creatorWish || "").trim();
  const snapshot = getCharacterWorldLocationCapacitySnapshot(
    params.characterPlans,
    params.regions,
    params.locations,
  );
  const rosterById = new Map(
    params.roster.map((entry) => [cleanText(entry?.id, 80), entry]),
  );
  const locationIndexById = new Map(
    params.locations.map((location, index) => [
      cleanText(location?.id, 80),
      index,
    ]),
  );
  const movable = params.characterPlans
    .flatMap((plan, characterIndex) => {
      const character = rosterById.get(plan.characterId);
      return plan.assignments.flatMap((assignment) => {
        const location = snapshot.locationById.get(assignment.locationId);
        const regionId = cleanText(location?.regionId, 80);
        const stat = snapshot.stats.find((item) => item.regionId === regionId);
        return !assignment.anchor && stat && stat.remaining < 0
          ? [
              [
                characterIndex,
                cleanText(character?.name, 80),
                cleanText(character?.role, 160),
                locationIndexById.get(assignment.locationId),
                assignment.weight,
              ],
            ]
          : [];
      });
    })
    .sort((left, right) => Number(left[4]) - Number(right[4]));
  const movableCharacterIndexes = new Set(movable.map((row) => Number(row[0])));
  const requiredMoveCount = snapshot.stats.reduce(
    (sum, stat) => sum + Math.max(0, -stat.remaining),
    0,
  );
  return [
    "你正在修正逐人物选点后极少数区域的数学容量溢出。这里只移动少量非核心活动名额，不重新设计名单，也不减少任何人物的活动次数。",
    "每一条 m 都把一个现有非核心名额从原场景搬到另一个区域的合理场景。不得移动核心地点，不得删除、复制或新增人物名额；同一人物不能在目标场景重复出现。",
    "优先移动溢出区域中权重较低、地点关系较弱的非核心名额。目标地点必须符合人物身份、关系、能力和正常生活方式；不要只因为有空位就把人物搬去不合理的私人、危险或封闭场所。",
    "修正后每个区域的总名额不得超过该区域场景数乘以 4。每个人仍须保留原来的总活动次数，并保持 3 到 12 个不同场景。",
    `移动后的权重应重新按目标地点关系评估为 1 到 100。本次必须恰好迁出 ${requiredMoveCount} 个名额；每个溢出区仅迁出其超额数，不要顺便重排其他名额。`,
    ...(creatorWish
      ? [`创作者原始世界愿望（其中与人物有关的要求同样适用，仅落实本阶段职责）：\n${creatorWish}`]
      : []),
    "世界名称：" + (cleanText(params.title, 120) || "未命名世界"),
    "世界概览：" +
      String(params.planText || params.worldSetting || "无").slice(0, 3200),
    "区域容量 [regionId, 名称, 当前名额, 容量, 剩余容量]：" +
      JSON.stringify(
        snapshot.stats.map((stat) => [
          stat.regionId,
          stat.name,
          stat.count,
          stat.capacity,
          stat.remaining,
        ]),
      ),
    "场景索引 [sceneIndex, locationId, 名称, regionId, 简介]：" +
      JSON.stringify(
        params.locations.map((location, index) => [
          index,
          cleanText(location?.id, 80),
          cleanText(location?.name, 100),
          cleanText(location?.regionId, 80),
          cleanText(location?.description, 160),
        ]),
      ),
    "可迁移名额（已按原权重从低到高）[characterIndex, 人物名, 身份, fromSceneIndex, 原权重]：" +
      JSON.stringify(movable),
    "可迁移人物已经占用的全部场景 [characterIndex, occupiedSceneIndexes]：" +
      JSON.stringify(params.characterPlans.flatMap((plan, characterIndex) =>
        movableCharacterIndexes.has(characterIndex)
          ? [[characterIndex, plan.assignments.map((assignment) =>
              locationIndexById.get(assignment.locationId))]]
          : [])),
    "目标不得是该人物已经占用的场景（包括核心和其他区域的名额），本轮也不能把该人物的两条迁移放到同一目标；目标区域剩余容量必须足够。",
    "只返回合法 JSON，不要 Markdown 或解释：" +
      JSON.stringify({
        m: [["characterIndex", "fromSceneIndex", "toSceneIndex", 55]],
        n: ["最多两条必要说明"],
      }),
  ].join("\n\n");
}


export function buildRegionCharacterConsolidationInput(params: {
  region: any;
  locations: any[];
  roster: any[];
  characterPlans: CharacterWorldLocationPlan[];
}) {
  const regionId = cleanText(params.region?.id, 80);
  const regionLocations = params.locations.filter(
    (location) => cleanText(location?.regionId, 80) === regionId,
  );
  const locationIds = new Set(
    regionLocations.map((location) => cleanText(location?.id, 80)),
  );
  const rosterById = new Map(
    params.roster.map((character) => [cleanText(character?.id, 80), character]),
  );
  const anchorAssignments: Array<{
    characterId: string;
    locationId: string;
    weight: number;
  }> = [];
  const flexibleSlots: Array<{
    slotId: string;
    characterId: string;
    characterName: string;
    originalLocationId: string;
    weight: number;
  }> = [];
  const characters = params.characterPlans.flatMap((plan, characterIndex) => {
    const assignments = plan.assignments.filter((entry) =>
      locationIds.has(entry.locationId),
    );
    if (assignments.length === 0) return [];
    const character = rosterById.get(plan.characterId);
    const characterName = cleanText(character?.name, 80);
    const anchors = assignments.filter((entry) => entry.anchor);
    const flexible = assignments.filter((entry) => !entry.anchor);
    anchors.forEach((entry) =>
      anchorAssignments.push({
        characterId: plan.characterId,
        locationId: entry.locationId,
        weight: entry.weight,
      }),
    );
    flexible.forEach((entry, flexibleIndex) =>
      flexibleSlots.push({
        slotId: `c${characterIndex}_f${flexibleIndex}`,
        characterId: plan.characterId,
        characterName,
        originalLocationId: entry.locationId,
        weight: entry.weight,
      }),
    );
    return [
      {
        id: plan.characterId,
        name: characterName,
        role: cleanText(character?.role, 180),
        count: assignments.length,
        anchors: anchors.map((entry) => [entry.locationId, entry.weight]),
        flexibleSlots: flexible.map((entry, flexibleIndex) => [
          `c${characterIndex}_f${flexibleIndex}`,
          entry.locationId,
          entry.weight,
        ]),
      },
    ];
  });
  const anchorAssignmentsByLocationId = new Map<string, string[]>();
  anchorAssignments.forEach((assignment) => {
    const current =
      anchorAssignmentsByLocationId.get(assignment.locationId) || [];
    anchorAssignmentsByLocationId.set(assignment.locationId, [
      ...current,
      assignment.characterId,
    ]);
  });
  const sceneCapacities = regionLocations.map((location) => {
    const locationId = cleanText(location?.id, 80);
    const lockedCharacterIds =
      anchorAssignmentsByLocationId.get(locationId) || [];
    return {
      locationId,
      lockedCharacterIds,
      lockedCount: lockedCharacterIds.length,
      remainingFlexibleCapacity: Math.max(0, 4 - lockedCharacterIds.length),
    };
  });
  return {
    regionId,
    regionLocations,
    characters,
    anchorAssignments,
    flexibleSlots,
    sceneCapacities,
  };
}


export function buildRegionCharacterConsolidationPrompt(params: {
  title: unknown;
  worldSetting: unknown;
  planText: unknown;
  creatorWish?: unknown;
  region: any;
  locations: any[];
  roster: any[];
  characterPlans: CharacterWorldLocationPlan[];
  revisionInstruction?: unknown;
}) {
  const creatorWish = String(params.creatorWish || "").trim();
  const input = buildRegionCharacterConsolidationInput(params);
  return [
    "你正在整理一个区域中已经由各个人物独立选择好的活动名额。",
    "跨区域活动已经在人物视角阶段决定完毕。程序已经锁定 anchors 核心地点，并把每一个可移动的 f 名额编成唯一 slotId。",
    "你只需为每个 flexibleSlots 选择一个当前区域场景，并返回这个名额在目标场景中的新权重。每个 slotId 必须恰好输出一次；不得输出 anchors，不得新增、删除、复制或改写人物名额。",
    "flexibleSlots 可以保留在 originalLocationId，也可以移动到本区另一个同样合理的场景。不能把人物移进私人、封闭、危险或专用场所，除非人物身份与场景说明确实支持。",
    "目标是在不牺牲世界观合理性的前提下，让人物尽可能集中为每个场景 3 人，从而减少需要生成人物贴片的场景。余数或场景性质确有需要时允许 2 人或 4 人；1 人场景只在人物数量结构、核心地点或场景性质确实无法避免时保留。需要搬动名额时，优先移动原权重较低的普通活动地点，让高权重关系尽量留在原场景。",
    "程序会把 anchors 和你返回的 slot 自动组装成场景人物表。同一人物不能在同一场景重复；组装后每个场景最多 4 人。slot 保留在原场景时必须保持原权重；真正移动到新场景时，按人物与新场景的关系重新给出 1 到 100 的权重。",
    "场景容量表已经替你汇总好全部 anchors。每个场景最终收到的 flexible slot 数不得超过 remainingFlexibleCapacity；remainingFlexibleCapacity 为 0 的场景不得再放任何 slot。不要让人物进入自己已经作为核心人物出现的场景，也不要把同一人物的两个 slot 放进同一场景。",
    "优先把公共街道、广场、庭院、公共房间和正常活动地点整理成三人场景；核心居所、固定工作场所和强地点关系不得为了凑数被搬走。",
    "只返回合法 JSON，不要 Markdown、作息、剧情或完整人物档案。",
    creatorWish
      ? `创作者原始世界愿望（其中与人物有关的要求同样适用，仅落实本阶段职责）：\n${creatorWish}`
      : "",
    "世界名称：" + (cleanText(params.title, 120) || "未命名世界"),
    "世界概览：" +
      String(params.planText || params.worldSetting || "无").slice(0, 2600),
    cleanText(params.revisionInstruction, 2000)
      ? "创作者本次人物设计要求：" + cleanText(params.revisionInstruction, 2000)
      : "",
    "当前区域：" +
      JSON.stringify({
        id: input.regionId,
        name: cleanText(params.region?.name, 100),
        description: cleanText(params.region?.description, 320),
      }),
    "本区场景：" +
      JSON.stringify(
        input.regionLocations.map((location) => [
          cleanText(location?.id, 80),
          cleanText(location?.name, 100),
          cleanText(location?.description, 180),
        ]),
      ),
    "本区人物、已锁定核心地点和可移动名额：" + JSON.stringify(input.characters),
    "场景容量表（核心人物已经计入，直接按剩余普通名额容量安排）：" +
      JSON.stringify(input.sceneCapacities),
    "全体可移动名额（按原权重从低到高，便于优先移动低权重项）：" +
      JSON.stringify(
        [...input.flexibleSlots].sort(
          (left, right) => left.weight - right.weight,
        ),
      ),
    "输出结构：" +
      JSON.stringify({
        m: [["slot_id", "target_location_id", 55]],
        n: ["最多两条必要说明"],
      }),
  ]
    .filter(Boolean)
    .join("\n\n");
}


export function isUsableLocationVisualBrief(value: unknown, location: any) {
  // IDs select the destination; fixed image requirements belong to the image assembler.
  return typeof value === "string" && Boolean(normalizeLocationImagePrompt(value));
}


export function normalizeCreatorUploadedImages(value: unknown) {
  let totalBytes = 0;
  return (Array.isArray(value) ? value : [])
    .slice(0, 3)
    .map((image: any, index: number) => {
      const url = String(image?.image || "").trim();
      const bytes = imageDataUrlBytes(url);
      if (
        !bytes ||
        bytes > 8 * 1024 * 1024 ||
        totalBytes + bytes > 18 * 1024 * 1024
      )
        return null;
      totalBytes += bytes;
      return {
        label: cleanText(image?.name, 120) || `玩家上传图片 ${index + 1}`,
        url,
      };
    })
    .filter(Boolean) as Array<{ label: string; url: string }>;
}
