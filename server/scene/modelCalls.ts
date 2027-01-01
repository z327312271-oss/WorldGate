import { chatWithPhotos, geminiChatWithPhotos, type ScenePhotos } from "./dialoguePhotos";
// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import { creatorResearchAllowsWebSearch } from "../creatorResearch";
import { isAssembledCreatorPanoramaPrompt } from "../../shared/creatorPanoramaPrompt";
import { readStreamingChatCompletionText } from "../routes/scenarioRoutes";
import { getAi } from "../ai";
import { authHeaders, appendImage2GlobalQualityPrompt, buildPromptImageRequest, defaultPanoramaImageQuality, resolveImageQuality, extractChatCompletionText, fetchWithRetry, getBase64DataUrl, isImage2Model, jsonHeaders, normalizeTokenStationModelAlias, resolveImageEditsUrl, resolveChatCompletionsUrl, safeFetchJson } from "../providerUtils";
import { applyRuntimePromptPatches } from "../runtimePromptPatches";
import { DEFAULT_IMAGE_MODEL } from "../../src/config/defaultSettings";
import { prepareModelReferenceImage } from "../modelReferenceImage";
import { requestTextWithWebSearch } from "../webSearch";
import { ensureOpaqueJpegDataUrl, flattenToOpaqueJpegDataUrl, perfNowMs, imageMimeToExtension, persistGeneratedImageUrl, prepareModelEvidenceImages, logPerf, parseImageSize, parseNonEmptyModelJson, getCustomJsonTextAttemptLimit, extractImageCandidate, dataUrlToBlob, readDataUrlMeta, readDataUrlImageSize, assertUsablePanoramaImage, recoverReferenceAlignedPanoramaCrop, recoverFullSphere16x9Panorama, normalizePngDataUrlSize, inspectImageAlphaDataUrl, ensurePngDataUrl, candidateToDataUrl } from "./imageUtils";

export function resolveImageEditModelCandidates(
  settings: any,
  size: string,
): { primaryModel: string; fallbackModel: string | null } {
  const explicitEditModel = String(settings?.imageEditModel || "").trim();
  const baseModel =
    normalizeTokenStationModelAlias(
      settings?.imageBaseUrl,
      explicitEditModel || settings?.imageModel,
    ) || DEFAULT_IMAGE_MODEL;
  const parsed = parseImageSize(size);
  const isTwoToOnePanorama = Boolean(
    parsed && parsed.height > 0 && Math.abs(parsed.width / parsed.height - 2) <= 0.15,
  );
  // G32 (2026-12-08): 实证 gpt-image-2.6-* 在部分供应商 /images/edits 忽略 2:1 返回 16:9，
  // 未手动指定 imageEditModel 时，若 2:1 全景编辑触发非全景比例报错，自动回退同名 2.5 模型一次。
  const fallbackModel =
    !explicitEditModel && isTwoToOnePanorama && /gpt-image-2\.6/i.test(baseModel)
      ? baseModel.replace(/2\.6/i, "2.5")
      : null;
  return { primaryModel: baseModel, fallbackModel };
}

export async function generateCharacterPackageEditImage({
  settings,
  referenceImage,
  extraReferenceImages = [],
  prompt,
  size,
  quality,
  prefix,
  label,
  promptId,
  referenceFileName = "reference-scene.png",
  maskImage,
  skipReferenceCompression = false,
  persistResult = true,
  providerRetries = 2,
  retryStartWindowMs,
  timeoutMs = 300000,
  imageFieldName = "image",
  outputFormat,
  moderation,
  normalizeReturnedSize = true,
  rulebookInsertBefore,
  transparentOutput = false,
  opaqueBackground,
  allowFullSphere16x9Recovery = false,
  signal,
}: {
  settings: any;
  referenceImage: string;
  extraReferenceImages?: Array<{
    label: string;
    url: string;
    fileName?: string;
  }>;
  prompt: string;
  size: string;
  quality?: string;
  prefix: string;
  label: string;
  promptId?: string;
  referenceFileName?: string;
  maskImage?: string;
  skipReferenceCompression?: boolean;
  persistResult?: boolean;
  providerRetries?: number;
  retryStartWindowMs?: number;
  timeoutMs?: number;
  imageFieldName?: "image" | "image[]";
  outputFormat?: string;
  moderation?: string;
  normalizeReturnedSize?: boolean;
  rulebookInsertBefore?: string;
  transparentOutput?: boolean;
  /** Requested plain background colour (hex). Asks the provider for an opaque image and lays a
   *  transparent reply over this colour instead of dropping its alpha (RULES P15). */
  opaqueBackground?: string;
  /** RULES G32 (2026-12-09): true ONLY for newly generated connector panoramas, never for in-place base-panorama edits. */
  allowFullSphere16x9Recovery?: boolean;
  signal?: AbortSignal;
}) {
  const [modelReferenceImage, modelExtraReferenceImages] = await Promise.all([
    skipReferenceCompression
      ? Promise.resolve(referenceImage)
      : prepareModelReferenceImage(
          referenceImage,
          `${label} primary reference`,
        ),
    Promise.all(
      extraReferenceImages.map(async (image) => ({
        ...image,
        url: await prepareModelReferenceImage(
          image.url,
          `${label} ${image.label}`,
        ),
      })),
    ),
  ]);
  const referenceFileNameWithMime = referenceFileName.replace(
    /\.[^.]+$/,
    `.${imageMimeToExtension(readDataUrlMeta(modelReferenceImage).mimeType)}`,
  );
  const { primaryModel, fallbackModel } = resolveImageEditModelCandidates(settings, size);
  const candidateModels = fallbackModel ? [primaryModel, fallbackModel] : [primaryModel];
  const skipImage2GlobalQualityPrompt = Boolean(
    settings?.disableImage2GlobalQualityPrompt,
  );
  const patchedPrompt = applyRuntimePromptPatches(settings, prompt, {
    target: "image",
    promptId,
    label,
    rulebookInsertBefore,
    rulebookMode:
      promptId === "character-package-full-state-image" || promptId === "interaction-cg-image" || isAssembledCreatorPanoramaPrompt(prompt) ? "custom-only" : "all",
  });
  const imageStartedAt = perfNowMs();
  const referenceMeta = readDataUrlMeta(modelReferenceImage);

  let imageModel = primaryModel;
  let imagePrompt = patchedPrompt;
  let dataUrl = "";
  let lastEditError: unknown = null;

  for (let modelIdx = 0; modelIdx < candidateModels.length; modelIdx += 1) {
    imageModel = candidateModels[modelIdx];
    // RULES G46 (2026-12-10): default panorama & multi-character edits to quality="max" on velonixo/-max models (cuts bg drift in half & sharpens faces); explicit caller quality or player setting still applies.
    const effectiveQuality = resolveImageQuality(
      settings,
      quality ?? defaultPanoramaImageQuality(imageModel, settings.imageBaseUrl),
    );
    imagePrompt = skipImage2GlobalQualityPrompt
      ? patchedPrompt
      : appendImage2GlobalQualityPrompt(imageModel, patchedPrompt);
    console.log(`[perf:${label}] request started`, {
      model: imageModel,
      size,
      baseUrl: settings.imageBaseUrl,
      referenceImageBytes: referenceMeta.bytes,
      extraReferenceImages: modelExtraReferenceImages.length,
      quality: effectiveQuality || "default",
      transparentOutput,
      promptChars: imagePrompt.length,
    });
    const form = new FormData();
    form.set("model", imageModel);
    form.set("prompt", imagePrompt);
    form.set("size", size);
    if (effectiveQuality) form.set("quality", effectiveQuality);
    if (transparentOutput) {
      form.set("output_format", "png");
      form.set("background", "transparent");
      form.set("response_format", "b64_json");
    } else if (outputFormat) {
      form.set("output_format", outputFormat);
    }
    if (!transparentOutput && opaqueBackground) form.set("background", "opaque");
    if (moderation) form.set("moderation", moderation);
    form.append(
      imageFieldName,
      dataUrlToBlob(modelReferenceImage),
      referenceFileNameWithMime,
    );
    if (maskImage?.startsWith("data:image")) {
      form.append("mask", dataUrlToBlob(maskImage), "mask.png");
    }
    for (const [index, image] of modelExtraReferenceImages.entries()) {
      if (typeof image.url !== "string" || !image.url.startsWith("data:image"))
        continue;
      form.append(
        imageFieldName,
        dataUrlToBlob(image.url),
        image.fileName ||
          `character-reference-${index + 1}.${imageMimeToExtension(readDataUrlMeta(image.url).mimeType)}`,
      );
    }
    try {
      const resp = await fetchWithRetry(
        resolveImageEditsUrl(settings.imageBaseUrl),
        {
          method: "POST",
          headers: authHeaders(settings.imageApiKey),
          body: form,
          signal,
        },
        {
          label,
          retries: providerRetries,
          retryStartWindowMs,
          retryDelayMs: 4000,
          // A 429 here means the edit queue is full; a longer retry lands past the burst.
          rateLimitRetryDelayMs: 25000,
          timeoutMs,
          retryStatuses: [429, 500, 502, 503, 504, 524],
          logAttempts: true,
          disableImage2GlobalQualityPrompt: skipImage2GlobalQualityPrompt,
        },
      );
      const data = await safeFetchJson(resp, `${label} API`, { bodyTimeoutMs: timeoutMs });
      if (!resp.ok) {
        throw new Error(
          `${label} API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
        );
      }
      const candidate = extractImageCandidate(data);
      if (!candidate) {
        throw new Error(
          `${label} API returned invalid format: ${JSON.stringify(data).slice(0, 500)}`,
        );
      }
      dataUrl = await candidateToDataUrl(candidate, settings.imageBaseUrl);
      const alignedRecovery = await recoverReferenceAlignedPanoramaCrop({
        referenceDataUrl: modelReferenceImage,
        returnedDataUrl: dataUrl,
        expectedSize: size,
      });
      if (alignedRecovery) {
        console.warn("[panorama-edit:aligned-crop-recovered]", {
          label,
          model: imageModel,
          expectedSize: size,
          returnedSize: `${alignedRecovery.returnedWidth}x${alignedRecovery.returnedHeight}`,
          cropTop: alignedRecovery.cropTop,
          cropHeight: alignedRecovery.cropHeight,
          trimmedMad: alignedRecovery.trimmedMad,
          fillTrimmedMad: alignedRecovery.fillTrimmedMad,
        });
        dataUrl = alignedRecovery.dataUrl;
      } else if (allowFullSphere16x9Recovery) {
        const sphereRecovery = await recoverFullSphere16x9Panorama({
          dataUrl,
          expectedSize: size,
        });
        if (sphereRecovery) {
          console.warn("[panorama-edit:16x9-sphere-normalized]", {
            label,
            model: imageModel,
            expectedSize: size,
            returnedSize: `${sphereRecovery.returnedWidth}x${sphereRecovery.returnedHeight}`,
            normalizedSize: `${sphereRecovery.targetWidth}x${sphereRecovery.targetHeight}`,
            wrapEdgeMad: sphereRecovery.wrapEdgeMad,
          });
          dataUrl = sphereRecovery.dataUrl;
        }
      }
      await assertUsablePanoramaImage(dataUrl, size, data, label);
      lastEditError = null;
      break;
    } catch (error) {
      lastEditError = error;
      const msg = error instanceof Error ? error.message : String(error);
      if (modelIdx === 0 && candidateModels.length > 1 && /not a panorama/i.test(msg)) {
        console.warn("[panorama-edit:2.6-to-2.5-fallback]", {
          label,
          fromModel: imageModel,
          toModel: candidateModels[1],
          size,
          reason: msg.slice(0, 220),
        });
        continue;
      }
      throw error;
    }
  }
  if (lastEditError) {
    throw lastEditError instanceof Error ? lastEditError : new Error(String(lastEditError));
  }
  let returnedSize = readDataUrlImageSize(dataUrl);
  const sourceSize = returnedSize
    ? `${returnedSize.width}x${returnedSize.height}`
    : undefined;
  if (
    normalizeReturnedSize &&
    (!returnedSize || `${returnedSize.width}x${returnedSize.height}` !== size)
  ) {
    const targetSize = parseImageSize(size);
    const normalizedDataUrl = targetSize
      ? await normalizePngDataUrlSize(dataUrl, targetSize)
      : null;
    if (!normalizedDataUrl || !targetSize) {
      throw new Error(
        `${label} returned wrong size: expected ${size}, got ${
          returnedSize
            ? `${returnedSize.width}x${returnedSize.height}`
            : "unknown"
        }`,
      );
    }
    console.warn("[character-package:image-size-normalized]", {
      label,
      expected: size,
      returned: returnedSize
        ? `${returnedSize.width}x${returnedSize.height}`
        : "unknown",
      normalized: `${targetSize.width}x${targetSize.height}`,
    });
    dataUrl = normalizedDataUrl;
    returnedSize = targetSize;
  }
  const alpha = transparentOutput
    ? await inspectImageAlphaDataUrl(dataUrl)
    : undefined;
  const providerAlphaAccepted = Boolean(alpha?.meaningful);
  if (transparentOutput && !providerAlphaAccepted) {
    console.warn("[character-package:transparent-output-fallback]", {
      label,
      model: imageModel,
      returnedFormat: alpha?.format || "unknown",
      hasAlpha: alpha?.hasAlpha || false,
      transparentPercent: alpha?.transparentPercent || 0,
      opaquePercent: alpha?.opaquePercent || 0,
    });
  }
  if (providerAlphaAccepted) {
    dataUrl = await ensurePngDataUrl(dataUrl);
  } else if (opaqueBackground) {
    const opaque = await flattenToOpaqueJpegDataUrl(dataUrl, opaqueBackground);
    if (opaque.flattened) {
      console.warn("[image:transparent-reply-flattened]", { label, model: imageModel, background: opaqueBackground });
    }
    dataUrl = opaque.dataUrl;
  } else {
    dataUrl = await ensureOpaqueJpegDataUrl(dataUrl);
  }
  const url = persistResult
    ? await persistGeneratedImageUrl(dataUrl, prefix, {
        forceJpeg: !providerAlphaAccepted,
      })
    : "";
  logPerf(label, imageStartedAt, {
    model: imageModel,
    size,
    url,
  });
  return {
    dataUrl,
    url,
    prompt: imagePrompt,
    sourceSize,
    alpha: providerAlphaAccepted
      ? { ...alpha, meaningful: true }
      : alpha
        ? { ...alpha, meaningful: false }
        : undefined,
  };
}

export async function generatePromptOnlyImage({
  settings,
  prompt,
  size,
  quality,
  prefix,
  label,
  promptId,
  opaqueBackground,
  singleRequestTimeoutMs,
}: {
  settings: any;
  prompt: string;
  size: string;
  quality?: string;
  prefix: string;
  label: string;
  promptId?: string;
  /** Same as generateCharacterPackageEditImage's opaqueBackground (RULES P15). */
  opaqueBackground?: string;
  /** Style samples: never automatically repeat a possibly billed request. */
  singleRequestTimeoutMs?: number;
}) {
  const imageModel =
    normalizeTokenStationModelAlias(
      settings.imageBaseUrl,
      settings.imageModel,
    ) || DEFAULT_IMAGE_MODEL;
  const skipImage2GlobalQualityPrompt = Boolean(
    settings?.disableImage2GlobalQualityPrompt,
  );
  const patchedPrompt = applyRuntimePromptPatches(settings, prompt, {
    target: "image",
    promptId,
    label,
  });
  const imagePrompt = skipImage2GlobalQualityPrompt
    ? patchedPrompt
    : appendImage2GlobalQualityPrompt(imageModel, patchedPrompt);
  const imageStartedAt = perfNowMs();
  const imageApiType =
    String(settings?.imageApiType || "custom").trim() || "custom";
  const imageBaseUrl = String(settings?.imageBaseUrl || "").trim();
  const hasImageApiKey = Boolean(String(settings?.imageApiKey || "").trim());
  console.log(`[perf:${label}] request started`, {
    model: imageModel,
    size,
    baseUrl: imageBaseUrl,
    imageApiType,
    hasImageApiKey,
    transport: imageApiType === "custom" ? "openai-compatible" : imageApiType,
    promptChars: imagePrompt.length,
  });

  const deadline = singleRequestTimeoutMs ? AbortSignal.timeout(singleRequestTimeoutMs) : undefined;
  if (imageApiType === "custom" && (!imageBaseUrl || !hasImageApiKey)) {
    const missing = [
      !imageBaseUrl ? "Base URL" : "",
      !hasImageApiKey ? "图片 API Key" : "",
    ]
      .filter(Boolean)
      .join("和");
    throw new Error(
      `图片供应商配置不完整：缺少${missing}。本次没有向图片供应商发送提示词或图片，请先在“引擎与 API 设置”中补齐。`,
    );
  }

  if (imageApiType === "custom") {
    const providerStartedAt = perfNowMs();
    const imageRequest = buildPromptImageRequest(
      imageBaseUrl,
      settings.imageApiKey,
      {
        model: imageModel,
        prompt: imagePrompt,
        n: 1,
        size,
        // RULES G46 (2026-12-10): default panorama/scene generation to quality="max" on velonixo/-max models (explicit caller quality like map "auto" still wins).
        quality: resolveImageQuality(
          settings,
          quality ?? defaultPanoramaImageQuality(imageModel, imageBaseUrl),
        ),
        ...(opaqueBackground ? { background: "opaque" as const } : {}),
      },
    );
    const resp = await fetchWithRetry(imageRequest.url, deadline ? { ...imageRequest.init, signal: deadline } : imageRequest.init, {
      label,
      retries: deadline ? 0 : 1,
      retryDelayMs: 8000,
      timeoutMs: singleRequestTimeoutMs ?? 300000,
      retryStatuses: [429, 500, 502, 503, 504, 524],
      logAttempts: true,
      disableImage2GlobalQualityPrompt: skipImage2GlobalQualityPrompt,
    });
    const providerHeadersAt = perfNowMs();
    const data = await safeFetchJson(resp, `${label} API`, { bodyTimeoutMs: singleRequestTimeoutMs ?? 300000, signal: deadline });
    const providerBodyAt = perfNowMs();
    if (!resp.ok) {
      throw new Error(
        `${label} API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
      );
    }
    const candidate = extractImageCandidate(data);
    if (!candidate) {
      throw new Error(
        `${label} API returned invalid format: ${JSON.stringify(data).slice(0, 500)}`,
      );
    }
    let dataUrl = await candidateToDataUrl(candidate, settings.imageBaseUrl);
    const imageResolvedAt = perfNowMs();
    const rawReturnedSize = readDataUrlImageSize(dataUrl);
    const sphereRecovery = await recoverFullSphere16x9Panorama({
      dataUrl,
      expectedSize: size,
    });
    if (sphereRecovery) {
      console.warn("[prompt-image:16x9-sphere-normalized]", {
        label,
        model: imageModel,
        expectedSize: size,
        returnedSize: `${sphereRecovery.returnedWidth}x${sphereRecovery.returnedHeight}`,
        normalizedSize: `${sphereRecovery.targetWidth}x${sphereRecovery.targetHeight}`,
        wrapEdgeMad: sphereRecovery.wrapEdgeMad,
      });
      dataUrl = sphereRecovery.dataUrl;
    }
    await assertUsablePanoramaImage(dataUrl, size, data, label);
    const returnedSize = rawReturnedSize || readDataUrlImageSize(dataUrl);
    const currentSize = readDataUrlImageSize(dataUrl);
    const sourceSize = returnedSize
      ? `${returnedSize.width}x${returnedSize.height}`
      : undefined;
    if (
      !currentSize ||
      `${currentSize.width}x${currentSize.height}` !== size
    ) {
      const targetSize = parseImageSize(size);
      const normalizedDataUrl = targetSize
        ? await normalizePngDataUrlSize(dataUrl, targetSize)
        : null;
      if (!normalizedDataUrl || !targetSize) {
        throw new Error(
          `${label} returned wrong size: expected ${size}, got ${
            returnedSize
              ? `${returnedSize.width}x${returnedSize.height}`
              : "unknown"
          }`,
        );
      }
      dataUrl = normalizedDataUrl;
    }
    if (opaqueBackground) {
      const opaque = await flattenToOpaqueJpegDataUrl(dataUrl, opaqueBackground);
      if (opaque.flattened) {
        console.warn("[image:transparent-reply-flattened]", { label, model: imageModel, background: opaqueBackground });
      }
      dataUrl = opaque.dataUrl;
    } else {
      dataUrl = await ensureOpaqueJpegDataUrl(dataUrl);
    }
    const url = await persistGeneratedImageUrl(dataUrl, prefix, {
      forceJpeg: true,
    });
    const completedAt = perfNowMs();
    logPerf(label, imageStartedAt, { model: imageModel, size, url });
    return {
      dataUrl,
      url,
      prompt: imagePrompt,
      sourceSize,
      timings: {
        requestPreparationMs: providerStartedAt - imageStartedAt,
        providerRequestMs: providerHeadersAt - providerStartedAt,
        providerBodyMs: providerBodyAt - providerHeadersAt,
        imageResolveMs: imageResolvedAt - providerBodyAt,
        validationAndPersistMs: completedAt - imageResolvedAt,
      },
    };
  }

  const imgResponse = await getAi().models.generateImages({
    model: "imagen-3.0-generate-002",
    prompt: patchedPrompt,
    config: {
      ...(deadline ? { abortSignal: deadline } : {}),
      aspectRatio: "3:4",
      numberOfImages: 1,
      outputMimeType: "image/jpeg",
    },
  });
  const imageBytes = imgResponse.generatedImages?.[0]?.image.imageBytes;
  if (!imageBytes)
    throw new Error(`${label} default image API returned no image.`);
  const dataUrl = getBase64DataUrl(imageBytes);
  const url = await persistGeneratedImageUrl(dataUrl, prefix, {
    forceJpeg: true,
  });
  logPerf(label, imageStartedAt, {
    model: "imagen-3.0-generate-002",
    size,
    url,
  });
  return { dataUrl, url, prompt: patchedPrompt };
}

export async function callCharacterTextJsonWithImages({
  settings,
  systemPrompt,
  prompt,
  images = [],
  label,
  promptId,
  timeoutMs = 180000,
  captureAudit = false,
  rulebookInsertBefore,
  customAttemptLimit,
  attemptLimit,
  providerRetries,
  providerRetryDelayMs,
  signal,
  temperature = 0.45,
  stream = false,
  webSearch = false,
  maxTokens = 4096,
  reasoningEffort,
}: {
  settings: any;
  systemPrompt?: string;
  prompt: string;
  images?: Array<{ label: string; url: string }>;
  label: string;
  promptId?: string;
  timeoutMs?: number;
  captureAudit?: boolean;
  rulebookInsertBefore?: string;
  customAttemptLimit?: number;
  attemptLimit?: number;
  providerRetries?: number;
  providerRetryDelayMs?: number;
  signal?: AbortSignal;
  temperature?: number;
  stream?: boolean;
  webSearch?: boolean;
  maxTokens?: number;
  reasoningEffort?: "minimal" | "low" | "medium" | "high";
}) {
  let rawText = "{}";
  const hasSeparateSystemPrompt = typeof systemPrompt === "string" && systemPrompt.trim().length > 0;
  const patchedSystemPrompt = hasSeparateSystemPrompt
    ? applyRuntimePromptPatches(settings, systemPrompt, {
        target: "text",
        promptId,
        label,
        rulebookInsertBefore,
      })
    : "";
  const patchedPrompt = hasSeparateSystemPrompt
    ? String(prompt || "")
    : applyRuntimePromptPatches(settings, prompt, {
        target: "text",
        promptId,
        label,
        rulebookInsertBefore,
      });
  const combinedAuditPrompt = patchedSystemPrompt
    ? `${patchedSystemPrompt}\n\n${patchedPrompt}`
    : patchedPrompt;
  const usableImages = await prepareModelEvidenceImages(
    images.filter((image) => image.url?.startsWith("data:image")),
  );
  if (creatorResearchAllowsWebSearch(webSearch)) {
    const result = await requestTextWithWebSearch({
      settings, prompt: combinedAuditPrompt, images: usableImages, label, timeoutMs, signal,
      retries: providerRetries ?? 0, maxOutputTokens: maxTokens, singleAttempt: attemptLimit === 1,
    });
    let parsed: any;
    try {
      parsed = parseNonEmptyModelJson(result.text);
    } catch {
      // Formatting repair must not perform a second research pass.
      parsed = await callCharacterTextJsonWithImages({
        settings, label: `${label} JSON repair`, promptId, timeoutMs, signal,
        webSearch: false, providerRetries: 0, customAttemptLimit: 1,
        prompt: `${prompt}\n只整理下面正文为原任务要求的合法JSON，不搜索，不增加事实：\n${result.text.slice(0, 18000)}`,
      });
    }
    return captureAudit
      ? { parsed, audit: { prompt: combinedAuditPrompt, rawText: result.text, inputImages: usableImages.map(({ label }) => ({ label })) } }
      : parsed;
  }
  const maxGeminiAttempts = attemptLimit ?? Math.max(
    2,
    Math.min(4, Math.ceil(timeoutMs / 60000)),
  );

  if (
    settings?.textApiType === "custom" &&
    settings.textBaseUrl &&
    settings.textApiKey
  ) {
    const textModel =
      normalizeTokenStationModelAlias(
        settings.textBaseUrl,
        settings.textModel,
      ) || "gpt-5.6-sol";
    const content: any[] = [{ type: "text", text: patchedPrompt }];
    for (const image of usableImages) {
      content.push({ type: "text", text: `Image evidence: ${image.label}` });
      content.push({ type: "image_url", image_url: { url: image.url } });
    }
    const streamText =
      stream || (process.env.NODE_ENV !== "production" &&
      settings?.__experimentCharacterTextStream === true);
    let lastTextError: unknown = null;
    const maxCustomAttempts =
      attemptLimit ?? customAttemptLimit ?? getCustomJsonTextAttemptLimit(label);
    for (let attempt = 1; attempt <= maxCustomAttempts; attempt += 1) {
      try {
        const resp = await fetchWithRetry(
          resolveChatCompletionsUrl(settings.textBaseUrl),
          {
            method: "POST",
            headers: jsonHeaders(settings.textApiKey),
            body: JSON.stringify({
              model: textModel,
              messages: [
                ...(patchedSystemPrompt
                  ? [{ role: "system", content: patchedSystemPrompt }]
                  : []),
                {
                  role: "user",
                  content: usableImages.length ? content : patchedPrompt,
                },
              ],
              temperature,
              max_tokens: maxTokens,
              ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
              ...(streamText ? { stream: true, response_format: { type: "json_object" } } : {}),
            }),
            signal,
          },
          {
            label,
            // A runtime expansion already has a separate visual->text fallback
            // and validation repair pass. Retrying the same long request here
            // doubles the supplier lock time without improving the player's
            // chance of recovery.
            retries:
              providerRetries ??
              (String(label || "")
                .trim()
                .toLowerCase()
                .startsWith("runtime region form")
                ? 0
                : 5),
            retryDelayMs: providerRetryDelayMs ?? 8000,
            timeoutMs,
            retryStatuses: [429, 500, 502, 503, 504, 524],
            logAttempts: true,
          },
        );
        if (!resp.ok) {
          const data = await safeFetchJson(resp, `${label} API`);
          throw new Error(
            `${label} API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
          );
        }
        rawText = streamText
          ? await readStreamingChatCompletionText(resp, label, timeoutMs, stream ? Date.now() + timeoutMs : undefined, signal)
          : extractChatCompletionText(await safeFetchJson(resp, `${label} API`));
        parseNonEmptyModelJson(rawText);
        lastTextError = null;
        break;
      } catch (error) {
        if (signal?.aborted) throw error;
        lastTextError = error;
        // Streaming failures arrive after HTTP 200, outside fetchWithRetry.
        // The caller owns the whole-request budget; don't repeat client errors.
        if (stream && /API error 4(?!29)\d{2}\b/.test(String(error))) break;
        if (attempt >= maxCustomAttempts) break;
        console.warn("[json-text-call:retry]", {
          label,
          attempt,
          reason:
            error instanceof Error
              ? error.message.slice(0, 220)
              : String(error).slice(0, 220),
        });
        await new Promise((resolve) => setTimeout(resolve, 2500 * attempt));
      }
    }
    if (lastTextError) {
      throw lastTextError;
    }
  } else {
    const parts: any[] = [{ text: patchedPrompt }];
    for (const image of usableImages) {
      parts.push({ text: `Image evidence: ${image.label}` });
      const [meta, base64] = image.url.split(",");
      const mimeType = meta.split(":")[1].split(";")[0];
      parts.push({ inlineData: { data: base64, mimeType } });
    }
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= maxGeminiAttempts; attempt += 1) {
      const attemptStartedAt = Date.now();
      try {
        console.log("[perf:gemini-json:attempt] started", {
          label,
          attempt,
          maxAttempts: maxGeminiAttempts,
          imageCount: usableImages.length,
        });
        const response = await getAi().models.generateContent({
          model: "gemini-3.5-flash",
          contents: parts,
          config: {
            ...(signal ? { abortSignal: signal } : {}),
            responseMimeType: "application/json",
            temperature,
            ...(patchedSystemPrompt ? { systemInstruction: patchedSystemPrompt } : {}),
          },
        });
        console.log("[perf:gemini-json:attempt]", {
          label,
          attempt,
          durationMs: Date.now() - attemptStartedAt,
          ok: true,
        });
        rawText = response.text || "";
        parseNonEmptyModelJson(rawText);
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        const canRetry = attempt < maxGeminiAttempts;
        console.warn("[perf:gemini-json:attempt]", {
          label,
          attempt,
          durationMs: Date.now() - attemptStartedAt,
          ok: false,
          willRetry: canRetry,
          error: error instanceof Error ? error.message : String(error),
        });
        if (!canRetry) break;
        await new Promise((resolve) => setTimeout(resolve, 6000 * attempt));
      }
    }
    if (lastError) {
      throw lastError;
    }
  }

  const parsed = parseNonEmptyModelJson(rawText);
  if (!captureAudit) return parsed;
  return {
    parsed,
    audit: {
      prompt: combinedAuditPrompt,
      rawText,
      inputImages: usableImages.map((image) => ({ label: image.label })),
    },
  };
}

// An HTTP failure is final even when a gateway leaves its error body open.
function checkPlayerTextStatus(response: Response) {
  if (response.ok) return;
  void response.body?.cancel().catch(() => {});
  throw new Error(`文本接口返回错误（${response.status}），请检查设置或重试。`);
}

export async function callCharacterChatText({
  settings,
  systemPrompt,
  messages,
  scenePhotos,
  liveDialogue,
  label,
  promptId,
  rulebookInsertBefore,
  temperature = 0.85,
  maxTokens = 2048,
  reasoningEffort,
  signal = new AbortController().signal,
}: {
  settings: any;
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  scenePhotos?: ScenePhotos;
  liveDialogue?: boolean;
  label: string;
  promptId?: string;
  rulebookInsertBefore?: string;
  temperature?: number;
  maxTokens?: number;
  reasoningEffort?: "minimal" | "low" | "medium" | "high";
  signal?: AbortSignal;
}): Promise<string> {
  const patchedSystemPrompt = systemPrompt.trim()
    ? applyRuntimePromptPatches(settings, systemPrompt, {
        target: "text",
        promptId,
        label,
        rulebookInsertBefore,
        liveDialogue,
      })
    : "";
  const sanitizedMessages = (Array.isArray(messages) ? messages : [])
    .map((item) => ({
      role: item?.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(item?.content || "").trim(),
    }))
    .filter((item) => Boolean(item.content));
  if (!sanitizedMessages.length) {
    sanitizedMessages.push({
      role: "user",
      content: "（你来到对方面前，准备搭话。）",
    });
  }

  if (
    settings?.textApiType === "custom" &&
    settings.textBaseUrl &&
    settings.textApiKey
  ) {
    const textModel =
      normalizeTokenStationModelAlias(
        settings.textBaseUrl,
        settings.textModel,
      ) || "gpt-5.6-sol";
    const payloadMessages = [
      ...(patchedSystemPrompt
        ? [{ role: "system", content: patchedSystemPrompt }]
        : []),
      ...chatWithPhotos(sanitizedMessages, scenePhotos),
    ];
    const resp = await fetchWithRetry(
      resolveChatCompletionsUrl(settings.textBaseUrl),
      {
        method: "POST",
        headers: jsonHeaders(settings.textApiKey),
        body: JSON.stringify({
          model: textModel,
          messages: payloadMessages,
          temperature,
          max_tokens: maxTokens,
          ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
        }),
        signal,
      },
      { label, manualRetry: true, logAttempts: true },
    );
    checkPlayerTextStatus(resp);
    const data = await safeFetchJson(resp, `${label} API`, { signal, bodyTimeoutMs: null });
    const text = extractChatCompletionText(data).trim();
    if (!text) throw new Error("文本接口没有返回内容，请重试。");
    return text;
  }

  // Gemini 默认分支：使用 systemInstruction + 多轮 contents，纯文本返回（不设 responseMimeType JSON）
  const geminiContents = geminiChatWithPhotos(sanitizedMessages, scenePhotos);
  const response = await getAi().models.generateContent({
    model: "gemini-3.5-flash",
    contents: geminiContents,
    config: {
      temperature,
      maxOutputTokens: maxTokens,
      abortSignal: signal,
      httpOptions: { retryOptions: { attempts: 1 } },
      ...(patchedSystemPrompt ? { systemInstruction: patchedSystemPrompt } : {}),
    },
  });
  const text = String(response.text || "").trim();
  if (!text) throw new Error("文本接口没有返回内容，请重试。");
  return text;
}

/**
 * Stateful filter that strips `<think>...</think>` blocks across arbitrary streaming chunks
 * so hidden chain-of-thought never leaks into live dialogue UI.
 */
export function createVisibleStreamFilter() {
  let inThink = false;
  let pending = "";
  const OPEN_TAG = "<think>";
  const CLOSE_TAG = "</think>";

  const push = (chunk: string): string => {
    if (!chunk) return "";
    pending += chunk;
    let out = "";
    while (pending.length > 0) {
      if (inThink) {
        const lower = pending.toLowerCase();
        const closeIdx = lower.indexOf(CLOSE_TAG);
        if (closeIdx >= 0) {
          pending = pending.slice(closeIdx + CLOSE_TAG.length);
          inThink = false;
          continue;
        }
        if (pending.length > CLOSE_TAG.length) {
          pending = pending.slice(pending.length - CLOSE_TAG.length);
        }
        break;
      } else {
        const lower = pending.toLowerCase();
        const openIdx = lower.indexOf(OPEN_TAG);
        if (openIdx >= 0) {
          out += pending.slice(0, openIdx);
          pending = pending.slice(openIdx + OPEN_TAG.length);
          inThink = true;
          continue;
        }
        const lastLt = pending.lastIndexOf("<");
        if (lastLt >= 0 && pending.length - lastLt < OPEN_TAG.length) {
          out += pending.slice(0, lastLt);
          pending = pending.slice(lastLt);
        } else {
          out += pending;
          pending = "";
        }
        break;
      }
    }
    return out;
  };

  const flush = (): string => {
    if (inThink) {
      pending = "";
      return "";
    }
    const rem = pending;
    pending = "";
    return rem;
  };

  return { push, flush };
}

/**
 * Streaming variant of `callCharacterChatText` using OpenAI-compatible SSE (`stream: true`).
 * Falls back transparently to JSON response parsing if upstream ignores `stream: true`.
 */
export async function callCharacterChatTextStream({
  settings,
  systemPrompt,
  messages,
  scenePhotos,
  liveDialogue,
  label,
  promptId,
  rulebookInsertBefore,
  temperature = 0.85,
  maxTokens = 1536,
  reasoningEffort,
  signal = new AbortController().signal,
  onDelta,
}: {
  settings: any;
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  scenePhotos?: ScenePhotos;
  liveDialogue?: boolean;
  label: string;
  promptId?: string;
  rulebookInsertBefore?: string;
  temperature?: number;
  maxTokens?: number;
  reasoningEffort?: "minimal" | "low" | "medium" | "high";
  signal?: AbortSignal;
  onDelta?: (delta: string, accumulatedVisible: string) => void;
}): Promise<string> {
  if (
    !(
      settings?.textApiType === "custom" &&
      settings.textBaseUrl &&
      settings.textApiKey
    )
  ) {
    const full = await callCharacterChatText({
      settings,
      systemPrompt,
      messages,
      scenePhotos,
      liveDialogue,
      label,
      promptId,
      rulebookInsertBefore,
      temperature,
      maxTokens,
      reasoningEffort,
      signal,
    });
    if (full && onDelta) onDelta(full, full);
    return full;
  }

  const patchedSystemPrompt = systemPrompt.trim()
    ? applyRuntimePromptPatches(settings, systemPrompt, {
        target: "text",
        promptId,
        label,
        rulebookInsertBefore,
        liveDialogue,
      })
    : "";
  const sanitizedMessages = (Array.isArray(messages) ? messages : [])
    .map((item) => ({
      role: item?.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(item?.content || "").trim(),
    }))
    .filter((item) => Boolean(item.content));
  if (!sanitizedMessages.length) {
    sanitizedMessages.push({
      role: "user",
      content: "（你来到对方面前，准备搭话。）",
    });
  }

  const textModel =
    normalizeTokenStationModelAlias(
      settings.textBaseUrl,
      settings.textModel,
    ) || "gpt-5.6-sol";
  const payloadMessages = [
    ...(patchedSystemPrompt ? [{ role: "system", content: patchedSystemPrompt }] : []),
    ...chatWithPhotos(sanitizedMessages, scenePhotos),
  ];

  const startedAt = perfNowMs();
  const resp = await fetchWithRetry(
    resolveChatCompletionsUrl(settings.textBaseUrl),
    {
      method: "POST",
      headers: jsonHeaders(settings.textApiKey),
      body: JSON.stringify({
        model: textModel,
        messages: payloadMessages,
        temperature,
        max_tokens: maxTokens,
        ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
        stream: true,
      }),
      signal,
    },
    {
      label: `${label} (stream)`,
      manualRetry: true,
      logAttempts: true,
    },
  );
  checkPlayerTextStatus(resp);

  const contentType = String(resp.headers.get("content-type") || "").toLowerCase();
  if (!resp.body || (contentType.includes("application/json") && !contentType.includes("event-stream"))) {
    const data = await safeFetchJson(resp, `${label} stream fallback JSON`, { signal, bodyTimeoutMs: null });
    const text = extractChatCompletionText(data).trim();
    if (!text) throw new Error(`${label} API returned empty text`);
    if (onDelta) onDelta(text, text);
    return text;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  const filter = createVisibleStreamFilter();
  let sseBuffer = "";
  let rawAccumulated = "";
  let visibleAccumulated = "";
  let firstTokenLogged = false;
  let lastFinishReason = "";

  const processSseLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || !line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (payload === "[DONE]") return true;
    if (!payload) return;
    let parsed;
    try { parsed = JSON.parse(payload); } catch { return; }
    if (parsed?.error || parsed?.type === "error" || parsed?.type === "response.failed") {
      const code = Number(parsed?.error?.code ?? parsed?.status);
      throw new Error(Number.isInteger(code) && code >= 400 && code <= 599
        ? `文本接口返回错误（${code}），请重试。` : "文本接口返回错误，请重试。");
    }
    const choice = parsed?.choices?.[0];
    if (typeof choice?.finish_reason === "string" && choice.finish_reason) {
      lastFinishReason = choice.finish_reason;
    }
    const deltaText =
      typeof choice?.delta?.content === "string"
        ? choice.delta.content
        : typeof choice?.message?.content === "string"
          ? choice.message.content
          : typeof choice?.text === "string"
            ? choice.text
            : "";
    if (!deltaText) return;
    rawAccumulated += deltaText;
    const visible = filter.push(deltaText);
    if (visible) {
      visibleAccumulated += visible;
      if (visibleAccumulated.trim()) {
        if (!firstTokenLogged) {
          firstTokenLogged = true;
          logPerf("chat-stream:first-token", startedAt, { model: textModel, label });
        }
        onDelta?.(visible, visibleAccumulated);
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
      const lines = sseBuffer.split(/\r?\n/);
      sseBuffer = lines.pop() ?? "";
      // [DONE] ends the model response even when a relay keeps HTTP open for heartbeats.
      if (lines.some(processSseLine)) {
        sseBuffer = "";
        void reader.cancel().catch(() => {});
        break;
      }
    }
    if (sseBuffer.trim()) {
      processSseLine(sseBuffer);
    }
    const tail = filter.flush();
    if (tail) {
      visibleAccumulated += tail;
      if (visibleAccumulated.trim()) {
        onDelta?.(tail, visibleAccumulated);
      }
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  const finalText = (visibleAccumulated || rawAccumulated).trim();
  if (finalText) {
    return finalText;
  }

  console.warn("[chat-stream:empty-response]", {
    label,
    model: textModel,
    durationMs: Math.round(perfNowMs() - startedAt),
    rawChars: rawAccumulated.length,
    visibleChars: visibleAccumulated.length,
    finishReason: lastFinishReason || "none",
  });

  signal.throwIfAborted();
  throw new Error("文本接口没有返回内容，请重试。");
}

export function cleanLightSceneText(value: unknown, maxLength = 300) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, maxLength);
}
