import { generateCreatorStyleSample } from "../../scene/creatorStyleSamples";
export { generateCreatorStyleSample, buildCreatorStyleSamplePrompt } from "../../scene/creatorStyleSamples";
import type { Express } from "express";
import { createHash } from "crypto";
import fs from "fs/promises";
import JSZip from "jszip";
import path from "path";
import sharp from "sharp";
import { getAi } from "../../ai";
import { applyServerProviderDefaults, authHeaders, appendImage2GlobalQualityPrompt, buildPromptImageRequest, defaultPanoramaImageQuality, resolveImageQuality, describeNetworkError, extractChatCompletionText, fetchWithRetry, getBase64DataUrl, isImage2Model, jsonHeaders, normalizeTokenStationModelAlias, resolveImageGenerationsUrl, resolveImageEditsUrl, resolveChatCompletionsUrl, safeFetchJson } from "../../providerUtils";
import { applyRuntimePromptPatches, compileGlobalPresets } from "../../runtimePromptPatches";
import { DEFAULT_IMAGE_MODEL } from "../../../src/config/defaultSettings";
import { AI_PROMPT_IDS } from "../../../shared/aiPromptCatalog";
import { normalizeLocationImagePrompt } from "../../../shared/locationImagePrompt";
import { assembleCreatorPanoramaPrompt, usesCreatorPanoramaPrompt } from "../../../shared/creatorPanoramaPrompt";
import { IMAGE_STYLE_REFERENCE_INPUTS_ENABLED, placeImagePromptQualityAfterStyle } from "../../../src/lib/imagePromptRules";
import { prepareModelReferenceImage } from "../../modelReferenceImage";
import { precomputePanoramaLightingMapsInBackground } from "../../panoramaLighting";
import { GENERATED_IMAGE_ROUTE, GENERATED_IMAGE_DIR, dataUrlToBuffer, BreachKeyColor, breachCutoutMethod, breachDefaultKeyColor, selectBreachKeyColor, createBreachVisualCutout } from "../../scene/breachCutout";
import { makeId, encodeOpaqueJpegDataUrl, ensureOpaqueJpegDataUrl, perfNowMs, persistGeneratedImageUrl, localImageUrlToDataUrl, resolveImageInputToDataUrl, logPerf, parseImageSize, isImageCredentialFailure, createImageCredentialError, parseModelJson, compactImagePromptText, extractImageCandidate, dataUrlToBlob, readDataUrlMeta, readDataUrlImageSize, assertUsablePanoramaImage, recoverReferenceAlignedPanoramaCrop, recoverFullSphere16x9Panorama, normalizePngDataUrlSize, persistJpegBuffer, candidateToDataUrl } from "../../scene/imageUtils";
import { generateCharacterPackageEditImage, generatePromptOnlyImage, callCharacterTextJsonWithImages, resolveImageEditModelCandidates } from "../../scene/modelCalls";
import { reconcileRuntimeRegionMapImages, generateRuntimeRegionMapImage } from "../../scene/runtimeMap";
import { cleanWorldText, cleanWorldLongText } from "../../scene/worldState";
import { getTransitionReferenceImage, buildLocationDesignBriefPrompt } from "../../scene/lightScene";
import { CHARACTER_PORTRAIT_IMAGE_SIZE, isPanoramaImageSize, resolveSceneImageSize, getOpeningAnchorParts, collectScenarioReferenceImages, normalizeCharacterStatePlan, planCharacterStateSceneComposition, streamConcurrentBatch } from "./sceneUtils";


export const CREATOR_CONCEPT_IMAGE_SIZE = "3072x2048";

export const OBJECT_FOCUS_IMAGE_SIZE = "2048x2048";

export const PANORAMA_IMAGE_SIZE_FALLBACKS = [
  "2048x1024",
  "1920x960",
  "1536x768",
  "2560x1280",
];

export const IMAGE_SIZE_FAILURE_COOLDOWN_MS = 30 * 60 * 1000;

export const sceneImageSizeFailures = new Map<string, number>();


export function resolveSceneImageSizeAttempts(settings: any) {
  const primary = resolveSceneImageSize(settings);
  if (settings?.enablePanorama === false) return [primary];

  return [primary, ...PANORAMA_IMAGE_SIZE_FALLBACKS].filter(
    (size, index, all) =>
      isPanoramaImageSize(size) && all.indexOf(size) === index,
  );
}


export function getImageSizeFailureKey(settings: any, model: string, size: string) {
  const rawKey =
    settings?.imageApiType === "novelai"
      ? settings?.naiApiKey || settings?.imageApiKey
      : settings?.imageApiKey || settings?.naiApiKey;
  const keyScope = String(rawKey || "").trim()
    ? createHash("sha256").update(String(rawKey)).digest("hex").slice(0, 12)
    : "no-key";
  return [
    String(settings?.imageBaseUrl || settings?.naiBaseUrl || "default"),
    String(model || settings?.imageModel || "default"),
    keyScope,
    size,
  ].join("|");
}


export function isImageSizeCoolingDown(settings: any, model: string, size: string) {
  const key = getImageSizeFailureKey(settings, model, size);
  const failedAt = sceneImageSizeFailures.get(key);
  if (!failedAt) return false;
  if (Date.now() - failedAt > IMAGE_SIZE_FAILURE_COOLDOWN_MS) {
    sceneImageSizeFailures.delete(key);
    return false;
  }
  return true;
}


export function rememberImageSizeFailure(settings: any, model: string, size: string) {
  sceneImageSizeFailures.set(
    getImageSizeFailureKey(settings, model, size),
    Date.now(),
  );
}


export function rememberImageSizeSuccess(settings: any, model: string, size: string) {
  sceneImageSizeFailures.delete(getImageSizeFailureKey(settings, model, size));
}


export function shouldRememberImageSizeFailure(message: string) {
  const normalized = message.toLowerCase();
  if (/\b40[0-3]\b/.test(normalized)) return false;
  // A slow provider body is not evidence that this size is unsupported.
  // Cooling every size down after one slow image skips all later scenes.
  if (normalized.includes("response body timed out")) return false;
  return ![
    "insufficient credits",
    "never purchased credits",
    "api key not valid",
    "invalid api key",
    "unauthorized",
    "forbidden",
  ].some((part) => normalized.includes(part));
}


export function buildInitialOpeningImageAnchorPrompt(reqBody: any) {
  const { name, details } = getOpeningAnchorParts(reqBody);
  if (!name && !details) return "";
  return [
    name
      ? `必须画“${name}”这个开局地点本身。`
      : "必须画世界卡指定的开局地点本身。",
    details ? details.replace(/\s+/g, " ").slice(0, 240) : "",
    "不要画随机名胜、通用神社、通用白色房间、纯门空间或外部作品城市，除非卡片明确要求。",
  ]
    .filter(Boolean)
    .join(" ");
}


export function buildCreatorConceptImagePrompt(reqBody: any) {
  const requestedKind = String(reqBody?.kind || "overall").trim();
  const kind = [
    "region",
    "character-style",
    "scene-style-reference",
    "character-style-reference",
  ].includes(requestedKind)
    ? requestedKind
    : "overall";
  const isCharacterImage =
    kind === "character-style" || kind === "character-style-reference";
  const isStyleReference =
    kind === "scene-style-reference" || kind === "character-style-reference";
  const scenarioImagePrompt = compactImagePromptText(
    reqBody?.scenarioImagePrompt,
    180,
  );
  const locationDesignGuide = compactImagePromptText(
    reqBody?.scenarioLocationDesignGuide,
    180,
  );
  const characterArtGuide = compactImagePromptText(
    reqBody?.scenarioCharacterArtGuide,
    360,
  );
  const sceneConceptPrompt = compactImagePromptText(
    reqBody?.sceneConceptPrompt || reqBody?.scenarioDescription,
    360,
  );
  const characterConceptPrompt = compactImagePromptText(
    reqBody?.characterConceptPrompt,
    360,
  );
  const globalImagePrompt = compactImagePromptText(
    compileGlobalPresets(reqBody?.settings, "image"),
    80,
  );
  const region =
    reqBody?.region && typeof reqBody.region === "object"
      ? reqBody.region
      : null;
  const regionBrief = region
    ? [
        cleanWorldText(region.name, 120),
        cleanWorldLongText(region.visualGuide, 160),
      ]
        .filter(Boolean)
        .join("。")
    : "";

  const sentence = (value: string) =>
    value ? `${value.replace(/[。！？.!?]+$/u, "")}。` : "";
  const styleSentence = (value: string) => {
    if (!value) return "";
    return sentence(
      /^(?:风格|画风|使用|采用|以)/u.test(value) ? value : `风格是${value}`,
    );
  };
  const subjectSentence = (value: string) => {
    if (!value) return "";
    return sentence(
      /^(?:画面|描绘|表现|展示|画出|绘制)/u.test(value)
        ? value
        : `画面是${value}`,
    );
  };

  return placeImagePromptQualityAfterStyle(
    [
      kind === "character-style-reference"
        ? ""
        : kind === "scene-style-reference"
          ? "生成一张高质量场景画风参考图。"
          : kind === "character-style"
            ? "生成一张高质量人物概念图。"
            : kind === "region"
              ? "生成一张高质量区域概念图。"
              : "生成一张高质量场景概念图。",
      kind === "region" && regionBrief ? sentence(regionBrief) : "",
      kind === "region" ? sentence(locationDesignGuide) : "",
      styleSentence(isCharacterImage ? characterArtGuide : scenarioImagePrompt),
      kind === "character-style-reference"
        ? "生成单个的完整人物立绘图。"
        : kind === "scene-style-reference"
          ? "画面中同时呈现一处自然环境和一处建筑环境，远景、中景和近景完整，不出现人物、文字或标注。"
          : kind === "character-style"
            ? subjectSentence(
                characterConceptPrompt ||
                  "三名生活在这个世界中的代表性原创人物全身设计，人物身份、外形和服装轮廓彼此不同",
              )
            : kind === "overall"
              ? subjectSentence(
                  sceneConceptPrompt || "这个世界最有代表性的环境",
                )
              : "",
      !isStyleReference && globalImagePrompt ? sentence(globalImagePrompt) : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}


export function collectCreatorConceptReferenceCandidates(reqBody: any) {
  if (!IMAGE_STYLE_REFERENCE_INPUTS_ENABLED) return [];
  const source = Array.isArray(reqBody?.creatorConceptReferenceImages)
    ? reqBody.creatorConceptReferenceImages
    : [];
  const used = new Set<string>();
  return source
    .map((image, index) => ({
      id: `creator_concept_reference_${index + 1}`,
      image: String(image || "").trim(),
      note: "创作者明确选择的画风参考",
    }))
    .filter((reference) => Boolean(reference.image))
    .filter((reference) => {
      const key = reference.image.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, 4);
}


export async function generateCreatorConceptImage(reqBody: any) {
  if (["panorama-style-sample", "map-style-sample"].includes(String(reqBody?.kind || ""))) {
    return generateCreatorStyleSample(reqBody);
  }
  const startedAt = perfNowMs();
  const settings = reqBody?.settings || {};
  const requestedKind = String(reqBody?.kind || "overall").trim();
  const kind = [
    "region",
    "character-style",
    "scene-style-reference",
    "character-style-reference",
  ].includes(requestedKind)
    ? requestedKind
    : "overall";
  const prompt = buildCreatorConceptImagePrompt(reqBody);
  const outputSize =
    kind === "character-style" || kind === "character-style-reference"
      ? CHARACTER_PORTRAIT_IMAGE_SIZE
      : CREATOR_CONCEPT_IMAGE_SIZE;
  const rawReferences = collectCreatorConceptReferenceCandidates(reqBody);
  const references = (
    await Promise.all(
      rawReferences.map(async (reference) => {
        try {
          const image = await resolveImageInputToDataUrl(reference.image);
          return image.startsWith("data:image/")
            ? { ...reference, image }
            : null;
        } catch {
          return null;
        }
      }),
    )
  ).filter(Boolean) as Array<{ id: string; image: string; note: string }>;
  const referencesPreparedAt = perfNowMs();
  const prefix =
    kind === "region"
      ? "region_concept"
      : kind === "scene-style-reference"
        ? "scene_style_reference"
        : kind === "character-style-reference"
          ? "character_style_reference"
          : kind === "character-style"
            ? "character_style_concept"
            : "world_concept";
  const label =
    kind === "region"
      ? "creator-region-concept-image"
      : kind === "scene-style-reference"
        ? "creator-scene-style-reference-image"
        : kind === "character-style-reference"
          ? "creator-character-style-reference-image"
          : kind === "character-style"
            ? "creator-character-style-concept-image"
            : "creator-world-concept-image";
  const generated =
    references.length > 0
      ? await generateCharacterPackageEditImage({
          settings,
          referenceImage: references[0].image,
          extraReferenceImages: references.slice(1).map((reference, index) => ({
            label: `style reference ${index + 2}`,
            url: reference.image,
            fileName: `style-reference-${index + 2}.png`,
          })),
          prompt: [
            prompt,
            kind === "character-style" || kind === "character-style-reference"
              ? "参考图用于人物画风参考，但不能参考其中的人物设计。"
              : "参考图只用于绘制方式、颜色和质感，不复制其中的具体地点、建筑或物件。",
          ].join("\n"),
          size: outputSize,
          prefix,
          promptId: "generate-creator-concept-image",
          label: `${label}-edit`,
          referenceFileName: "style-reference-1.png",
        })
      : await generatePromptOnlyImage({
          settings,
          prompt,
          size: outputSize,
          prefix,
          label,
          promptId: "generate-creator-concept-image",
        });
  return {
    image: generated.url,
    prompt: generated.prompt,
    createdAt: Date.now(),
    timings: {
      totalMs: perfNowMs() - startedAt,
      referencePreparationMs: referencesPreparedAt - startedAt,
      ...("timings" in generated ? generated.timings || {} : {}),
    },
  };
}

export const breachVisualPromptVersion =
  "breach_visual_override_v19_complete_subject_assets";


export function shouldRetryBreachCutout(
  cutoutResult: Awaited<ReturnType<typeof createBreachVisualCutout>>,
) {
  const meta = cutoutResult.cutoutMeta || {};
  if (!cutoutResult.cutoutImage) return true;
  const qualityStatus = String(meta.qualityStatus || "");
  const qualityScore = Number(meta.qualityScore);
  const warnings = Array.isArray(meta.qualityWarnings)
    ? meta.qualityWarnings.map(String)
    : [];
  return (
    qualityStatus === "fail" ||
    (Number.isFinite(qualityScore) && qualityScore < 50) ||
    warnings.includes("subject_touches_source_edge")
  );
}


export function buildRegionPatchPrompt(reqBody: any) {
  const actionText =
    String(reqBody.regionAction?.actionText || "").trim() ||
    "modify the selected region";
  const patchPrompt = String(reqBody.resolution?.patchPrompt || "").trim();
  const scenarioImagePrompt = String(reqBody.scenarioImagePrompt || "").trim();
  const globalImagePrompt = compileGlobalPresets(reqBody.settings, "image");

  return [
    "只修改黄色框里的区域，去掉黄色框，输出完整原图。",
    `把框内改成：${patchPrompt || actionText}。`,
    "框外画面保持不变。框内没有被要求改变的内容也保持原样。",
    "保持原来的视角、构图、光线和画风，不要放大或裁切。",
    scenarioImagePrompt,
    globalImagePrompt,
  ]
    .filter(Boolean)
    .join("\n");
}


export async function persistClientImage(reqBody: any): Promise<{ url: string }> {
  const imageUrl = String(reqBody?.imageUrl || "");
  if (imageUrl.startsWith(`${GENERATED_IMAGE_ROUTE}/`)) {
    return { url: imageUrl };
  }
  if (!imageUrl.startsWith("data:image/")) {
    throw new Error("只能保存浏览器生成的 data:image 图片。");
  }
  const prefix = String(reqBody?.prefix || "client_image");
  const url = await persistGeneratedImageUrl(imageUrl, prefix);
  if (
    reqBody?.meta?.kind === "region_patch_crop" ||
    reqBody?.meta?.kind === "character_state_patch_crop"
  ) {
    console.log(
      reqBody.meta.kind === "character_state_patch_crop"
        ? "[character-package:crop]"
        : "[region-patch:crop]",
      {
        ...reqBody.meta,
        savedUrl: url,
      },
    );
  }
  return { url };
}


export async function compositeRuntimeRegionFixedObjects(reqBody: any) {
  const baseDataUrl = await resolveImageInputToDataUrl(reqBody?.baseImageUrl);
  const parsedBase = dataUrlToBuffer(baseDataUrl);
  if (!parsedBase) throw new Error("无法读取固定物合成所需的场景全景图。");

  const base = sharp(parsedBase.buffer).ensureAlpha();
  const metadata = await base.metadata();
  const width = Number(metadata.width) || 0;
  const height = Number(metadata.height) || 0;
  if (width < 2 || height < 2) throw new Error("场景全景图尺寸无效。");

  const objects = Array.isArray(reqBody?.objects)
    ? reqBody.objects.slice(0, 8)
    : [];
  if (!objects.length) throw new Error("没有可合成的固定物。");
  const overlays = await Promise.all(
    objects.map(async (object: any) => {
      const imageDataUrl = await resolveImageInputToDataUrl(object?.imageUrl);
      const parsed = dataUrlToBuffer(imageDataUrl);
      if (!parsed)
        throw new Error(
          `无法读取固定物“${String(object?.name || object?.id || "未命名")}”的透明图。`,
        );

      const boxWidth = Math.max(
        24,
        Math.min(width, Math.round(Number(object?.width) * width)),
      );
      const boxHeight = Math.max(
        24,
        Math.min(height, Math.round(Number(object?.height) * height)),
      );
      const left = Math.max(
        0,
        Math.min(
          width - boxWidth,
          Math.round(Number(object?.x) * width - boxWidth / 2),
        ),
      );
      const top = Math.max(
        0,
        Math.min(
          height - boxHeight,
          Math.round(Number(object?.y) * height - boxHeight / 2),
        ),
      );
      return {
        input: await sharp(parsed.buffer)
          .ensureAlpha()
          .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 } })
          .resize(boxWidth, boxHeight, {
            fit: "contain",
            background: { r: 0, g: 0, b: 0, alpha: 0 },
          })
          .png({ compressionLevel: 3, adaptiveFiltering: false })
          .toBuffer(),
        left,
        top,
      };
    }),
  );

  const output = await base
    .composite(overlays)
    .removeAlpha()
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .toBuffer();
  const url = await persistJpegBuffer(output, "runtime_region_fixed_objects");
  return { url, width, height };
}


export async function deleteGeneratedImage(
  reqBody: any,
): Promise<{ deleted: boolean; url: string }> {
  const url = String(reqBody?.url || "");
  if (!url.startsWith(`${GENERATED_IMAGE_ROUTE}/`)) {
    throw new Error("只能删除本地生成图片。");
  }

  const rawFilename = url
    .slice(GENERATED_IMAGE_ROUTE.length + 1)
    .split("?")[0]
    .split("#")[0];
  if (!rawFilename || rawFilename.includes("/") || rawFilename.includes("\\")) {
    throw new Error("图片路径不合法。");
  }

  const filename = path.basename(rawFilename);
  if (filename !== rawFilename) {
    throw new Error("图片路径不合法。");
  }

  const outputDir = path.resolve(GENERATED_IMAGE_DIR);
  const fullPath = path.resolve(outputDir, filename);
  if (!fullPath.startsWith(`${outputDir}${path.sep}`)) {
    throw new Error("图片路径越界。");
  }

  try {
    await fs.unlink(fullPath);
    console.log("[generated-image:delete]", { url, deleted: true });
    return { deleted: true, url };
  } catch (error: any) {
    if (error?.code === "ENOENT") {
      console.log("[generated-image:delete]", {
        url,
        deleted: false,
        reason: "missing",
      });
      return { deleted: false, url };
    }
    throw error;
  }
}


export async function generateRegionPatchImage(
  reqBody: any,
): Promise<{ url: string; size: string; prompt: string }> {
  const startedAt = perfNowMs();
  const { settings, regionAction = {}, baseImageUrl } = reqBody;
  if (!(
    settings?.imageApiType === "custom" &&
    settings.imageBaseUrl &&
    settings.imageApiKey
  )) {
    throw new Error(
      "当前图片模型配置不支持局部改图。请使用支持 /images/edits 的 OpenAI-compatible 图片模型。",
    );
  }
  if (!regionAction.regionImage?.startsWith("data:image")) {
    throw new Error("缺少可用于局部改图的框选截图，请重新框选。");
  }
  const fullImageCandidate =
    typeof baseImageUrl === "string" && baseImageUrl.startsWith("data:image")
      ? baseImageUrl
      : typeof baseImageUrl === "string" &&
          baseImageUrl.startsWith(`${GENERATED_IMAGE_ROUTE}/`)
        ? await localImageUrlToDataUrl(baseImageUrl)
        : typeof regionAction.activeImageUrl === "string" &&
            regionAction.activeImageUrl.startsWith("data:image")
          ? regionAction.activeImageUrl
          : typeof regionAction.activeImageUrl === "string" &&
              regionAction.activeImageUrl.startsWith(
                `${GENERATED_IMAGE_ROUTE}/`,
              )
            ? await localImageUrlToDataUrl(regionAction.activeImageUrl)
            : typeof regionAction.fullImage === "string" &&
                regionAction.fullImage.startsWith("data:image")
              ? regionAction.fullImage
              : "";
  const fullImage = fullImageCandidate.startsWith("data:image")
    ? fullImageCandidate
    : "";
  if (!fullImage) {
    throw new Error(
      "当前完整场景图不是可编辑的 data URL，无法生成局部改图。请先刷新生成一张本地图。",
    );
  }
  const baseSize = readDataUrlImageSize(fullImage);
  if (!baseSize) {
    throw new Error("无法读取当前场景图尺寸，已取消局部改图以避免贴片错位。");
  }
  const markedImage =
    typeof regionAction.markedImage === "string" &&
    regionAction.markedImage.startsWith("data:image")
      ? regionAction.markedImage
      : "";
  if (!markedImage) {
    throw new Error("缺少带框的全景图，无法安全生成局部改图。请重新框选。");
  }
  const markedSize = readDataUrlImageSize(markedImage);
  if (
    !markedSize ||
    markedSize.width !== baseSize.width ||
    markedSize.height !== baseSize.height
  ) {
    throw new Error(
      "带框全景图尺寸与当前场景图不一致，已取消局部改图以避免贴片错位。",
    );
  }

  const size = `${baseSize.width}x${baseSize.height}`;
  const { primaryModel, fallbackModel } = resolveImageEditModelCandidates(settings, size);
  const candidateModels = fallbackModel ? [primaryModel, fallbackModel] : [primaryModel];
  const prompt = applyRuntimePromptPatches(
    settings,
    buildRegionPatchPrompt(reqBody),
    {
      target: "image",
      promptId: "generate-region-patch-image",
      label: "region patch image edits",
    },
  );
  const modelMarkedImage = await prepareModelReferenceImage(
    markedImage,
    "region patch marked panorama",
  );
  const markedMeta = readDataUrlMeta(modelMarkedImage);
  const baseAspect = baseSize.width / Math.max(1, baseSize.height);

  let imageModel = primaryModel;
  let imagePrompt = prompt;
  let url = "";
  let returnedSize: { width: number; height: number } | null = null;
  let lastPatchError: unknown = null;

  for (let modelIdx = 0; modelIdx < candidateModels.length; modelIdx += 1) {
    imageModel = candidateModels[modelIdx];
    imagePrompt = appendImage2GlobalQualityPrompt(imageModel, prompt);
    console.log("[perf:region-patch-api] request started", {
      model: imageModel,
      size,
      baseSize: size,
      baseUrl: settings.imageBaseUrl,
      markedImageMime: markedMeta.mimeType,
      markedImageBytes: markedMeta.bytes,
    });
    const form = new FormData();
    form.set("model", imageModel);
    form.set("prompt", imagePrompt);
    form.set("size", size);
    const quality = resolveImageQuality(settings, defaultPanoramaImageQuality(imageModel, settings.imageBaseUrl));
    if (quality) form.set("quality", quality);
    form.append("image", dataUrlToBlob(modelMarkedImage), "marked-panorama.jpg");

    try {
      const resp = await fetchWithRetry(
        resolveImageEditsUrl(settings.imageBaseUrl),
        {
          method: "POST",
          headers: authHeaders(settings.imageApiKey),
          body: form,
        },
        {
          label: "region patch image edits",
          retries: 2,
          retryDelayMs: 8000,
          timeoutMs: 300000,
          retryStatuses: [429, 503],
        },
      );
      const data = await safeFetchJson(resp, "region patch image edits API", { bodyTimeoutMs: 300000 });
      const candidate = extractImageCandidate(data);
      if (!candidate) {
        throw new Error(
          `Region patch API returned invalid format: ${JSON.stringify(data).slice(0, 500)}`,
        );
      }
      url = await candidateToDataUrl(candidate, settings.imageBaseUrl);
      const alignedPatch = await recoverReferenceAlignedPanoramaCrop({
        referenceDataUrl: modelMarkedImage,
        returnedDataUrl: url,
        expectedSize: size,
      });
      if (alignedPatch) {
        console.warn("[region-patch:aligned-crop-recovered]", {
          model: imageModel,
          expectedSize: size,
          returnedSize: `${alignedPatch.returnedWidth}x${alignedPatch.returnedHeight}`,
          cropTop: alignedPatch.cropTop,
          cropHeight: alignedPatch.cropHeight,
          trimmedMad: alignedPatch.trimmedMad,
        });
        url = alignedPatch.dataUrl;
      }
      returnedSize = readDataUrlImageSize(url);
      if (!returnedSize) {
        throw new Error("局部改图模型返回尺寸未知，已取消贴片合成以避免画面错位。");
      }
      const returnedAspect = returnedSize.width / Math.max(1, returnedSize.height);
      const aspectDelta = Math.abs(baseAspect - returnedAspect);
      if (aspectDelta > 0.08) {
        throw new Error(
          `局部改图模型返回比例与当前场景图差异过大（当前 ${baseSize.width}x${baseSize.height}，实际 ${returnedSize.width}x${returnedSize.height}），已取消贴片合成以避免画面错位。`,
        );
      }
      lastPatchError = null;
      break;
    } catch (error) {
      lastPatchError = error;
      const msg = error instanceof Error ? error.message : String(error);
      if (
        modelIdx === 0 &&
        candidateModels.length > 1 &&
        /返回比例与当前场景图差异过大|not a panorama/i.test(msg)
      ) {
        console.warn("[region-patch:2.6-to-2.5-fallback]", {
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
  if (lastPatchError || !returnedSize) {
    throw lastPatchError instanceof Error
      ? lastPatchError
      : new Error("局部改图失败。");
  }
  if (
    returnedSize.width !== baseSize.width ||
    returnedSize.height !== baseSize.height
  ) {
    console.warn(
      "[region-patch-api] returned size differs from requested size; client crop will rescale",
      {
        requestedSize: size,
        returnedSize: `${returnedSize.width}x${returnedSize.height}`,
      },
    );
  }
  logPerf("region-patch-api", startedAt, {
    model: imageModel,
    size,
    returnedSize: `${returnedSize.width}x${returnedSize.height}`,
  });
  return {
    url: await persistGeneratedImageUrl(url, "region_patch", {
      forceJpeg: true,
    }),
    size: `${returnedSize.width}x${returnedSize.height}`,
    prompt: imagePrompt,
  };
}


export function isolateBreachObjectSubjectName(name: string) {
  const cleaned = name
    .replace(/^(互动|对话|查看|观察|操作|使用|应对)\s*/, "")
    .trim();
  const supportPatterns = [
    /.+?[上里内中旁边前后角处附近周围]的(.+)/,
    /.+?(?:上|里|内|中|旁边|旁|边|前|后|角落|附近|周围)(.+)/,
  ];
  for (const pattern of supportPatterns) {
    const match = cleaned.match(pattern);
    const subject = match?.[1]?.trim();
    if (subject && subject.length >= 2) return subject.slice(0, 80);
  }
  return cleaned.slice(0, 80);
}


export function normalizeFocusVisualDesignCard(
  raw: any,
  fallback: {
    targetKind: "character" | "object";
    targetName: string;
    isolatedTargetName: string;
    sceneTitle: string;
  },
) {
  const clean = (value: unknown, max = 260) =>
    String(value || "")
      .trim()
      .slice(0, max);
  const cleanList = (value: unknown, maxItems = 5, max = 120) =>
    (Array.isArray(value) ? value : [])
      .map((item) => clean(item, max))
      .filter(Boolean)
      .slice(0, maxItems);
  const subjectOnlyBrief =
    clean(
      raw?.subjectOnlyBrief ||
        raw?.designBrief ||
        raw?.brief ||
        raw?.description,
      420,
    ) || `完整独立的${fallback.isolatedTargetName || fallback.targetName}`;
  const subjectDetails = cleanList(
    raw?.visualDetails ||
      raw?.subjectDetails ||
      raw?.worldAdaptedSubjectDetails ||
      raw?.details,
    6,
    120,
  );
  return {
    subjectName:
      clean(raw?.subjectName || raw?.name, 80) ||
      fallback.isolatedTargetName ||
      fallback.targetName,
    assetType: clean(raw?.assetType, 60) || fallback.targetKind,
    subjectOnlyBrief,
    designBrief: subjectOnlyBrief,
    worldAdaptation: "",
    subjectContextCues: [],
    characterTie: "",
    worldAdaptedSubjectDetails: subjectDetails,
    visualDetails: subjectDetails,
    inscriptions: cleanList(
      raw?.inscriptions || raw?.attachedTextOrMarks || raw?.labels,
      3,
      80,
    ),
    avoidSubjectMistakes: cleanList(
      raw?.avoidSubjectMistakes || raw?.avoid || raw?.negative,
      6,
      90,
    ),
    backgroundPolicy:
      "Every non-subject pixel must be the selected flat key color.",
    imageTask:
      clean(raw?.imageTask || raw?.finalImageTask, 260) ||
      (fallback.targetKind === "character"
        ? `生成完整全身、头到脚都在画布内的${fallback.isolatedTargetName || fallback.targetName}`
        : `生成完整独立、不裁切不贴边的${fallback.isolatedTargetName || fallback.targetName}`),
    displayIntent: "",
  };
}


export function buildFocusVisualDesignPrompt(
  reqBody: any,
  params: {
    targetKind: "character" | "object";
    targetName: string;
    isolatedTargetName: string;
    isSupportPhraseObject: boolean;
  },
) {
  const scenario = reqBody?.activeScenario || {};
  const scene = reqBody?.currentScene || {};
  return [
    "请把下面的信息整理成一个独立人物或物品的简短画面描述。",
    "只写主体长什么样、现在是什么动作或状态，以及主体上明确可见的字样。",
    "不要写性格、故事、用途、能力、数值、所属关系、生成原因或展示方式。",
    params.targetKind === "character"
      ? "人物要从头到脚完整。"
      : "物品要完整；名称里带有位置时，只画真正的物品。",
    "只返回 JSON。",
    JSON.stringify({
      targetKind: params.targetKind,
      targetName: params.isolatedTargetName || params.targetName,
      visibleRequest: reqBody?.request,
      visibleDescription: reqBody?.hotspot?.content,
      sceneVisuals: scene.imagePrompt,
      worldStyle: scenario.imagePrompt,
      characterStyle:
        params.targetKind === "character"
          ? scenario.characterArtGuide
          : undefined,
    }),
    `JSON schema:
{
  "subjectName": "主体名",
  "assetType": "character 或 object",
  "subjectOnlyBrief": "一两句可见外观和当前状态",
  "visualDetails": ["最多六个可见细节"],
  "inscriptions": ["主体上确实需要出现的短字样"],
  "avoidSubjectMistakes": ["直接影响成图的错误"],
  "imageTask": "一句简短的当前画面任务"
}`.trim(),
  ]
    .filter(Boolean)
    .join("\n\n");
}


export async function designFocusVisualCard(
  reqBody: any,
  params: {
    targetKind: "character" | "object";
    targetName: string;
    isolatedTargetName: string;
    isSupportPhraseObject: boolean;
  },
) {
  const startedAt = Date.now();
  const settings = reqBody?.settings || {};
  const scene = reqBody?.currentScene || {};
  const fallbackBase = {
    targetKind: params.targetKind,
    targetName: params.targetName,
    isolatedTargetName: params.isolatedTargetName,
    sceneTitle: String(scene.title || ""),
  };
  const prompt = applyRuntimePromptPatches(
    settings,
    buildFocusVisualDesignPrompt(reqBody, params),
    {
      target: "text",
      promptId: "design-focus-visual-card",
      label: "focus visual design card",
    },
  );
  let rawText = "";
  try {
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
      const resp = await fetchWithRetry(
        resolveChatCompletionsUrl(settings.textBaseUrl),
        {
          method: "POST",
          headers: jsonHeaders(settings.textApiKey),
          body: JSON.stringify({
            model: textModel,
            messages: [{ role: "user", content: prompt }],
            temperature: 0.35,
          }),
        },
        {
          label: "focus visual design card",
          retries: 1,
          retryDelayMs: 2500,
          timeoutMs: 90000,
          retryStatuses: [429, 500, 502, 503, 504, 524],
          logAttempts: true,
        },
      );
      const data = await safeFetchJson(resp, "focus visual design card API");
      if (!resp.ok) {
        throw new Error(
          `Focus visual design card API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
        );
      }
      rawText = extractChatCompletionText(data);
    } else {
      const response = await getAi().models.generateContent({
        model: "gemini-3.5-flash",
        contents: [{ text: prompt }],
        config: { responseMimeType: "application/json" },
      });
      rawText = response.text || "{}";
    }
    return {
      card: normalizeFocusVisualDesignCard(
        parseModelJson(rawText),
        fallbackBase,
      ),
      prompt,
      rawText,
      fallback: false,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    console.warn("[focus-visual-design-card:fallback]", {
      message: error instanceof Error ? error.message : String(error),
      targetName: params.targetName,
    });
    return {
      card: normalizeFocusVisualDesignCard(
        {
          subjectName: params.isolatedTargetName || params.targetName,
          subjectOnlyBrief: `完整独立的${params.isolatedTargetName || params.targetName}`,
          imageTask:
            params.targetKind === "character"
              ? `生成完整全身、头到脚都在画布内的${params.isolatedTargetName || params.targetName}`
              : `生成完整独立、不裁切不贴边的${params.isolatedTargetName || params.targetName}`,
          avoidSubjectMistakes: params.isSupportPhraseObject
            ? ["不要画主体之外的承载关系或外部环境"]
            : [],
        },
        fallbackBase,
      ),
      prompt,
      rawText: "",
      fallback: true,
      error: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - startedAt,
    };
  }
}


export function buildBreachVisualOverridePrompt(
  reqBody: any,
  hasReference: boolean,
  visualDesign: ReturnType<typeof normalizeFocusVisualDesignCard>,
  keyColor: BreachKeyColor & { selection?: unknown },
  options: { skippedReferenceForObjectIsolation?: boolean } = {},
) {
  const scenario = reqBody?.activeScenario || {};
  const scene = reqBody?.currentScene || {};
  const targetKind =
    String(reqBody?.targetKind || "object") === "character"
      ? "character"
      : "object";
  const targetName = String(reqBody?.targetName || "互动对象")
    .trim()
    .slice(0, 120);
  const isolatedTargetName =
    targetKind === "object"
      ? isolateBreachObjectSubjectName(targetName)
      : targetName;
  const rawGlobalImagePrompt = compileGlobalPresets(reqBody?.settings, "image");
  const globalImagePrompt =
    targetKind === "character" ? "" : rawGlobalImagePrompt;
  const isSupportPhraseObject =
    targetKind === "object" &&
    Boolean(isolatedTargetName) &&
    isolatedTargetName !== targetName;
  const promptDebug = {
    promptVersion: breachVisualPromptVersion,
    fixedBackgroundColor: keyColor.hex,
    keyColorLabel: keyColor.label,
    keyColorSelection: keyColor.selection,
    scenarioId: String(scenario.id || "").slice(0, 120),
    scenarioTitle: String(scenario.title || "").slice(0, 160),
    sceneId: String(scene.id || "").slice(0, 120),
    sceneTitle: String(scene.title || "").slice(0, 160),
    sceneLocationKey: String(scene.locationKey || "").slice(0, 160),
    targetKind,
    targetName,
    isolatedTargetName,
    hasReference,
    extraReferenceCount: Array.isArray(reqBody?.extraReferenceImageUrls)
      ? reqBody.extraReferenceImageUrls.length
      : 0,
    includedSceneImagePrompt: false,
    includedGlobalImagePreset: Boolean(globalImagePrompt),
    omittedGlobalImagePresetForCharacter:
      targetKind === "character" && Boolean(rawGlobalImagePrompt),
    supportPhraseObject: isSupportPhraseObject,
    skippedReferenceForObjectIsolation: Boolean(
      options.skippedReferenceForObjectIsolation,
    ),
    visualDesign,
  };
  const subjectDesign = compactImagePromptText(
    [
      visualDesign.subjectOnlyBrief,
      visualDesign.visualDetails,
      visualDesign.inscriptions,
      visualDesign.imageTask,
    ]
      .filter(Boolean)
      .join("。"),
    300,
  );
  const worldFeeling = compactImagePromptText(
    [
      scenario.imagePrompt,
      targetKind === "character" ? scenario.characterArtGuide : "",
      globalImagePrompt,
    ]
      .filter(Boolean)
      .join("。"),
    180,
  );
  const prompt = [
    targetKind === "character"
      ? "画这个角色本身，不画场景。"
      : "画这个物品本身，不画场景。",
    hasReference ? "按参考图保留主体的外形和材质。" : "",
    `${visualDesign.subjectName || isolatedTargetName || targetName}。`,
    subjectDesign,
    worldFeeling,
    targetKind === "character"
      ? "从头到脚完整，脸、衣服和随身物清楚。"
      : "物品完整，不要裁掉边缘、把手、标签、线缆、页面或屏幕。",
    `背景只用纯色 ${keyColor.hex}，四周留白。`,
    "不画场景说明或其他主体。",
  ]
    .filter(Boolean)
    .join("\n");
  return { prompt, promptDebug };
}


export async function generateBreachVisualOverride(reqBody: any) {
  const startedAt = Date.now();
  const settings = reqBody?.settings || {};
  const targetKind =
    String(reqBody?.targetKind || "object") === "character"
      ? "character"
      : "object";
  const targetName = String(reqBody?.targetName || "互动对象")
    .trim()
    .slice(0, 120);
  const isolatedTargetName =
    targetKind === "object"
      ? isolateBreachObjectSubjectName(targetName)
      : targetName;
  const isSupportPhraseObject =
    targetKind === "object" &&
    Boolean(isolatedTargetName) &&
    isolatedTargetName !== targetName;
  const skippedReferenceForObjectIsolation =
    isSupportPhraseObject && !reqBody?.regionAction;
  const referenceImage = skippedReferenceForObjectIsolation
    ? ""
    : await resolveImageInputToDataUrl(reqBody?.referenceImageUrl);
  const extraReferenceImages = skippedReferenceForObjectIsolation
    ? []
    : (
        await Promise.all(
          (Array.isArray(reqBody?.extraReferenceImageUrls)
            ? reqBody.extraReferenceImageUrls
            : []
          )
            .slice(0, 2)
            .map(async (url: unknown, index: number) => {
              const dataUrl = await resolveImageInputToDataUrl(url);
              return dataUrl.startsWith("data:image/")
                ? {
                    label:
                      index === 0 ? "selected region context" : "scene context",
                    url: dataUrl,
                    fileName:
                      index === 0
                        ? "focus-selected-region.png"
                        : "focus-scene-context.png",
                  }
                : null;
            }),
        )
      ).filter(
        (item): item is { label: string; url: string; fileName: string } =>
          Boolean(item),
      );
  const visualDesign = await designFocusVisualCard(reqBody, {
    targetKind,
    targetName,
    isolatedTargetName,
    isSupportPhraseObject,
  });
  const keyColorContext = [
    targetKind,
    targetName,
    isolatedTargetName,
    reqBody?.request,
    reqBody?.activeScenario,
    reqBody?.currentScene,
    visualDesign.card,
  ];
  const keyColor = selectBreachKeyColor(keyColorContext);
  const size =
    targetKind === "character"
      ? CHARACTER_PORTRAIT_IMAGE_SIZE
      : OBJECT_FOCUS_IMAGE_SIZE;
  const runVisualAttempt = async (
    attemptKeyColor: typeof keyColor,
    attemptLabel: "initial" | "retry_dynamic_key",
  ) => {
    const { prompt, promptDebug } = buildBreachVisualOverridePrompt(
      reqBody,
      referenceImage.startsWith("data:image/"),
      visualDesign.card,
      attemptKeyColor,
      { skippedReferenceForObjectIsolation },
    );
    const imageGenerationStartedAt = Date.now();
    const generated = referenceImage.startsWith("data:image/")
      ? await generateCharacterPackageEditImage({
          settings,
          referenceImage,
          extraReferenceImages,
          prompt,
          size,
          prefix:
            targetKind === "character" ? "breach_portrait" : "breach_object",
          promptId: "generate-breach-visual-override",
          label:
            targetKind === "character"
              ? "breach-portrait-override"
              : "breach-object-override",
          referenceFileName: "breach-reference.png",
        })
      : await generatePromptOnlyImage({
          settings,
          prompt,
          size,
          prefix:
            targetKind === "character" ? "breach_portrait" : "breach_object",
          promptId: "generate-breach-visual-override",
          label:
            targetKind === "character"
              ? "breach-portrait-override"
              : "breach-object-override",
        });
    const imageGenerationMs = Date.now() - imageGenerationStartedAt;

    let cutoutResult: Awaited<ReturnType<typeof createBreachVisualCutout>> = {
      cutoutImage: "",
      cutoutMeta: {
        method: breachCutoutMethod,
        skipped: true,
        reason: "not_started",
        fixedBackgroundColor: attemptKeyColor.hex,
      },
    };
    const cutoutStartedAt = Date.now();
    try {
      cutoutResult = await createBreachVisualCutout(
        generated.dataUrl,
        targetKind,
        attemptKeyColor.hex,
      );
    } catch (error) {
      console.warn("[breach-visual-cutout]", {
        message: error instanceof Error ? error.message : String(error),
        targetKind,
        keyColor: attemptKeyColor.hex,
      });
      cutoutResult = {
        cutoutImage: "",
        cutoutMeta: {
          method: breachCutoutMethod,
          skipped: true,
          reason: error instanceof Error ? error.message : String(error),
          fixedBackgroundColor: attemptKeyColor.hex,
        },
      };
    }
    const cutoutMs = Date.now() - cutoutStartedAt;
    return {
      attemptLabel,
      keyColor: attemptKeyColor,
      prompt,
      promptDebug,
      generated,
      cutoutResult,
      imageGenerationMs,
      cutoutMs,
    };
  };

  const attempts = [];
  let selectedAttempt = await runVisualAttempt(keyColor, "initial");
  attempts.push(selectedAttempt);
  const retryWithDifferentKeyColor = false;
  if (
    retryWithDifferentKeyColor &&
    shouldRetryBreachCutout(selectedAttempt.cutoutResult)
  ) {
    const retryKeyColor = selectBreachKeyColor(
      [...keyColorContext, selectedAttempt.cutoutResult.cutoutMeta],
      keyColor.hex === breachDefaultKeyColor
        ? "#FF2BD6"
        : breachDefaultKeyColor,
      keyColor.hex,
    );
    const retryAttempt = await runVisualAttempt(
      retryKeyColor,
      "retry_dynamic_key",
    );
    attempts.push(retryAttempt);
    const scoreAttempt = (attempt: typeof selectedAttempt) => {
      if (!attempt.cutoutResult.cutoutImage) return -1;
      const score = Number(attempt.cutoutResult.cutoutMeta?.qualityScore);
      return Number.isFinite(score) ? score : 52;
    };
    if (scoreAttempt(retryAttempt) >= scoreAttempt(selectedAttempt)) {
      selectedAttempt = retryAttempt;
    }
  }
  const imageGenerationMs = attempts.reduce(
    (sum, attempt) => sum + attempt.imageGenerationMs,
    0,
  );
  const cutoutMs = attempts.reduce((sum, attempt) => sum + attempt.cutoutMs, 0);
  const timings = {
    designMs: visualDesign.durationMs,
    imageGenerationMs,
    cutoutMs,
    totalMs: Date.now() - startedAt,
  };

  return {
    image: selectedAttempt.generated.url,
    cutoutImage: selectedAttempt.cutoutResult.cutoutImage || undefined,
    cutoutMeta: {
      ...selectedAttempt.cutoutResult.cutoutMeta,
      fixedBackgroundColor: selectedAttempt.keyColor.hex,
      keyColorSelection: selectedAttempt.keyColor.selection,
      selectedAttempt: selectedAttempt.attemptLabel,
      attempts: attempts.map((attempt) => ({
        attemptLabel: attempt.attemptLabel,
        fixedBackgroundColor: attempt.keyColor.hex,
        qualityScore: attempt.cutoutResult.cutoutMeta?.qualityScore,
        qualityStatus: attempt.cutoutResult.cutoutMeta?.qualityStatus,
        qualityWarnings: attempt.cutoutResult.cutoutMeta?.qualityWarnings,
        cutoutCreated: Boolean(attempt.cutoutResult.cutoutImage),
        imageGenerationMs: attempt.imageGenerationMs,
        cutoutMs: attempt.cutoutMs,
      })),
      focusVisualDesign: visualDesign.card,
      focusVisualDesignFallback: visualDesign.fallback,
      focusVisualDesignError: visualDesign.fallback
        ? visualDesign.error
        : undefined,
      timings,
    },
    prompt: selectedAttempt.generated.prompt,
    promptDebug: {
      ...selectedAttempt.promptDebug,
      selectedAttempt: selectedAttempt.attemptLabel,
      attempts: attempts.map((attempt) => ({
        attemptLabel: attempt.attemptLabel,
        fixedBackgroundColor: attempt.keyColor.hex,
        qualityScore: attempt.cutoutResult.cutoutMeta?.qualityScore,
        qualityStatus: attempt.cutoutResult.cutoutMeta?.qualityStatus,
        qualityWarnings: attempt.cutoutResult.cutoutMeta?.qualityWarnings,
      })),
      focusVisualDesignFallback: visualDesign.fallback,
      focusVisualDesignError: visualDesign.fallback
        ? visualDesign.error
        : undefined,
    },
    timings,
    createdAt: Date.now(),
  };
}


export function buildSceneTransitionEditPrompt(
  reqBody: any,
  basePrompt: string,
  size: string,
) {
  const reference = getTransitionReferenceImage(reqBody);
  const isRefresh = reference?.purpose === "refresh";
  return [
    isRefresh
      ? "按下面的描述重画同一个地点，保留主要空间结构。"
      : "从参考图框选的入口画出这个新地点，保留可辨认的来路，去掉框线。",
    basePrompt,
  ]
    .filter(Boolean)
    .join("\n");
}


export async function buildPanoramaTextResetBrief(
  reqBody: any,
  reference: ReturnType<typeof getTransitionReferenceImage>,
) {
  if (!reference?.dataUrl) return "";
  const isRefresh = reference.purpose === "refresh";
  const prompt = `
You are converting one panorama image into a concise visual continuity brief for a clean text-only panorama generation.

${
  isRefresh
    ? "Image 1 is the current scene panorama. Describe the stable identity of this place without copying image noise or tiny incidental clutter."
    : reference.kind === "marked_panorama"
      ? "Image 1 is the previous panorama with a selected transition area marked. Use only the marked entrance as continuity evidence."
      : "Image 1 is the previous panorama. Use the described transition target as local continuity evidence."
}

Return valid JSON only:
{
  "placeIdentity": "stable architecture and spatial identity to preserve",
  "entranceReverseSide": "recognizable reverse-side geometry or continuation needed for the visible way back",
  "materialsAndLight": "materials, local lighting, time and weather",
  "newDestination": "what the fresh destination should contain according to the requested scene prompt",
  "avoidCopying": "blur, dirt, compression, accidental text, image defects and unrelated clutter that must not be inherited"
}

Context:
- Purpose: ${isRefresh ? "refresh the same place" : "enter a new connected place"}
- Player action: ${reference.actionText || "unknown"}
- Selected target: ${reference.recognizedTarget || "unknown"}
- Source scene: ${reference.sourceSceneTitle || "unknown"}
`.trim();
  const raw = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt,
    images: [
      { label: "panorama lineage reset source", url: reference.dataUrl },
    ],
    label: "panorama lineage reset brief",
    timeoutMs: 120000,
  });
  const fields = [
    raw?.placeIdentity,
    raw?.entranceReverseSide,
    raw?.materialsAndLight,
    raw?.newDestination,
    raw?.avoidCopying,
  ]
    .map((value) =>
      String(value || "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
  if (!fields.length) {
    throw new Error("全景血缘重置未能生成可用的视觉摘要。");
  }
  return [
    "Panorama lineage reset: generate from text only and do not copy pixels from the source panorama.",
    isRefresh
      ? "Preserve the same place identity while re-rendering it cleanly."
      : "Preserve only the described entrance continuity and show its recognizable reverse side as the way back.",
    ...fields,
  ].join("\n");
}


export function collectImageReferences(sceneHistory: any[]) {
  const refs: Array<{ url: string; summary: string }> = [];
  if (!Array.isArray(sceneHistory)) return refs;

  for (
    let index = sceneHistory.length - 1;
    index >= 0 && refs.length < 3;
    index--
  ) {
    const scene = sceneHistory[index];
    const active =
      scene?.imageVariants?.find(
        (image: any) => image.id === scene.activeImageId,
      ) || scene?.imageVariants?.[scene.imageVariants.length - 1];
    if (active?.url) {
      refs.push({
        url: active.url,
        summary: `${scene.title || "Previous scene"}: ${(scene.narrativeText || "").slice(0, 300)}`,
      });
    }
  }
  return refs.reverse();
}


export function readCreatorSceneRedraw(reqBody: any) {
  if (reqBody.creatorRedraw === undefined) return null;
  const { references, instruction } = reqBody.creatorRedraw || {};
  if (reqBody.creatorImageMode !== "panorama" || reqBody.settings?.imageApiType !== "custom"
    || reqBody.transitionReferenceImage || reqBody.sceneHistory?.length) {
    throw new Error("场景重画需要支持参考图编辑的图片供应商，不能混用其他生成模式。");
  }
  if (!Array.isArray(references) || references.length < 1 || references.length > 5
    || references.some(ref => !ref || [ref.locationId, ref.imageId, ref.url, ref.name]
      .some(value => typeof value !== "string" || !value.trim()))
    || new Set(references.map(ref => ref.locationId)).size !== references.length
    || typeof instruction !== "string" || instruction.length > 1200) {
    throw new Error("场景重画的参考图片或修改要求不完整，未调用图片模型。");
  }
  const locationId = reqBody.scene?.state?.flags?.presetLocationId;
  const image = reqBody.scene?.imageVariants?.find((item: any) => item.id === reqBody.scene.activeImageId);
  if (references[0].locationId !== locationId || references[0].imageId !== image?.id || references[0].url !== image?.url) {
    throw new Error("第一张参考图必须是当前场景正在使用的图片。");
  }
  const locations = reqBody.scenarioPresetLocations;
  const location = Array.isArray(locations) && locations.find((item: any) => item.id === locationId);
  if (!location || !Array.isArray(reqBody.scenarioMapPortals)) throw new Error("缺少地点连接资料，未调用图片模型。");
  const neighbors = new Set([
    ...(location.connections || []),
    ...locations.filter((item: any) => item.connections?.includes(locationId)).map((item: any) => item.id),
    ...reqBody.scenarioMapPortals.flatMap((portal: any) => portal.sourceLocationId === locationId
      ? [portal.targetLocationId] : portal.targetLocationId === locationId ? [portal.sourceLocationId] : []),
  ]);
  neighbors.delete(locationId);
  if (neighbors.size !== references.length - 1 || references.slice(1).some(ref => !neighbors.has(ref.locationId))) {
    throw new Error("参考图片没有完整覆盖当前地点的直接邻居，未调用图片模型。");
  }
  return {
    references: references.map(({ locationId, imageId, url, name }) => ({ locationId, imageId, url, name })) as
      Array<{ locationId: string; imageId: string; url: string; name: string }>,
    instruction: instruction.trim(),
  };
}


export function collectSceneStyleReferencesForGeneration(
  reqBody: any,
  realSceneReferences: Array<{ url: string }> = [],
) {
  if (!IMAGE_STYLE_REFERENCE_INPUTS_ENABLED) return [];
  if (getTransitionReferenceImage(reqBody) || realSceneReferences.length > 0)
    return [];
  return collectScenarioReferenceImages(reqBody, false).slice(0, 2);
}


export function deriveSceneImageSeed(reqBody: any) {
  const rawBaseSeed = Number(reqBody?.gameSeed);
  const baseSeed =
    Number.isFinite(rawBaseSeed) && rawBaseSeed > 0
      ? Math.floor(rawBaseSeed)
      : Math.floor(Math.random() * 2000000000) + 1;
  const scene = reqBody?.scene || reqBody?.currentScene || {};
  const imageIndex = Math.max(0, Number(reqBody?.imageIndex) || 0);
  const seedSource = [
    baseSeed,
    scene?.id || "",
    scene?.locationKey || "",
    scene?.title || "",
    imageIndex,
    reqBody?.reason || "",
    scene?.createdByAction || "",
  ].join("|");
  const digest = createHash("sha256").update(seedSource).digest("hex");
  return {
    baseSeed,
    seed: (parseInt(digest.slice(0, 8), 16) % 1999999999) + 1,
    variationKey: digest.slice(0, 12),
  };
}


export function removeDuplicatePromptLines(primary: string, duplicateSource: string) {
  const blocked = new Set(
    String(duplicateSource || "")
      .split(/\r?\n+/)
      .map((line) => line.replace(/\s+/g, " ").trim().toLowerCase())
      .filter((line) => line.length >= 18),
  );
  if (blocked.size === 0) return primary;
  return String(primary || "")
    .split(/\r?\n+/)
    .filter((line) => {
      const key = line.replace(/\s+/g, " ").trim().toLowerCase();
      return !key || !blocked.has(key);
    })
    .join("\n");
}


export function compactSceneImagePrompt(parts: {
  settings: any;
  scenarioImagePrompt?: string;
  scenarioCharacterArtGuide?: string;
  scene: any;
  imagePrompt?: string;
  imageIndex?: number;
  openingImageAnchor?: string;
  creatorImageMode?: "panorama";
  connectorReferences?: Array<{ sceneId: string; description: string }>;
}) {
  const {
    settings,
    scene,
    imagePrompt,
    scenarioImagePrompt,
    creatorImageMode,
  } = parts;
  const rawScenePrompt = normalizeLocationImagePrompt(imagePrompt || scene?.imagePrompt);
  if (usesCreatorPanoramaPrompt(scene, settings, creatorImageMode)) {
    const assembled = assembleCreatorPanoramaPrompt({
      brief: rawScenePrompt,
      worldStyle: scenarioImagePrompt,
      referenceDescriptions: parts.connectorReferences?.map(reference => reference.description),
    });
    return assembled;
  }
  const designBrief = compactImagePromptText(
    buildLocationDesignBriefPrompt(scene),
    120,
  );
  const scenePrompt = removeDuplicatePromptLines(
    rawScenePrompt,
    designBrief,
  ).replace(/\s+/g, " ");
  const sharedStyle = normalizeLocationImagePrompt(scenarioImagePrompt, "共同画风").replace(/\s+/g, " ");
  if (Number(scene?.state?.flags?.runtimeRegionContractVersion) === 6) {
    return normalizeLocationImagePrompt([
      scenePrompt || designBrief,
      sharedStyle,
      "画面中不要出现人物。",
    ]
      .filter(Boolean)
      .join("\n"));
  }
  return normalizeLocationImagePrompt([
    scenePrompt || designBrief,
    sharedStyle && !scenePrompt.includes(sharedStyle)
      ? sharedStyle
      : "",
    settings?.enablePanorama !== false ? "画成无人360度全景。" : "",
  ]
    .filter(Boolean)
    .join("\n"));
}


export async function generateImage(
  reqBody: any,
): Promise<{ url: string; size: string; sourceSize?: string; prompt: string;
  creatorRedrawReferences?: NonNullable<ReturnType<typeof readCreatorSceneRedraw>>["references"] }> {
  applyServerProviderDefaults(reqBody);
  const imageFlowStartedAt = perfNowMs();
  const {
    scene,
    settings,
    scenarioImagePrompt,
    scenarioCharacterArtGuide,
    sceneHistory = [],
    scenarioCharRefImage,
  } = reqBody;
  const redraw = readCreatorSceneRedraw(reqBody);
  if (settings?.imageApiType === "custom" &&
      (!String(settings.imageBaseUrl || "").trim() || !String(settings.imageApiKey || "").trim())) {
    throw new Error("图片供应商配置不完整：请检查图片 Base URL 和 API Key。本次没有调用图片模型，也不会切换到其他图片服务。");
  }
  const activeScenarioCharRefImage = IMAGE_STYLE_REFERENCE_INPUTS_ENABLED
    ? scenarioCharRefImage
    : "";
  const imagePrompts =
    Array.isArray(scene?.imagePrompts) && scene.imagePrompts.length > 0
      ? scene.imagePrompts
      : [scene?.imagePrompt || ""];
  const selectedImageIndex = Math.min(
    Math.max(0, Number(reqBody.imageIndex) || 0),
    Math.max(0, imagePrompts.length - 1),
  );
  const transitionReference = getTransitionReferenceImage(reqBody);
  const sceneHistoryReferences = collectImageReferences(sceneHistory);
  const connectorReferences = reqBody.connectorReferences;
  const isConnector = connectorReferences !== undefined ||
    (!redraw && scene?.state?.flags?.runtimeRegionRole === "bridge");
  if (isConnector && (
    settings?.imageApiType !== "custom" || settings?.imageGenerationMode !== "contextual" ||
    transitionReference || redraw || !Array.isArray(connectorReferences) ||
    // RULES G38: one reference (a one-exit room) or two (a passage between two places).
    ![1, 2].includes(connectorReferences.length) || sceneHistory.length !== connectorReferences.length ||
    sceneHistoryReferences.length !== connectorReferences.length ||
    connectorReferences.some((ref: any, index: number) =>
      typeof ref?.description !== "string" || !ref.description.trim() ||
      typeof ref?.sceneId !== "string" || !ref.sceneId ||
      ref.sceneId !== sceneHistory[index]?.id) ||
    (connectorReferences.length === 2 && (connectorReferences[0]?.sceneId === connectorReferences[1]?.sceneId ||
      sceneHistoryReferences[0]?.url === sceneHistoryReferences[1]?.url))
  )) {
    throw new Error("连接图必须按顺序提供一个相邻地点或两个不同端点的真实全景与普通地点说明，未调用图片模型。");
  }
  const sceneStyleReferences = collectSceneStyleReferencesForGeneration(
    reqBody,
    sceneHistoryReferences,
  );
  const panoramaReferenceMode =
    reqBody?.panoramaReferenceMode === "text"
      ? "text"
      : reqBody?.panoramaReferenceMode === "text_reset" ||
          transitionReference?.referenceMode === "text_reset"
        ? "text_reset"
        : transitionReference
          ? "image"
          : "text";
  const panoramaResetBrief =
    panoramaReferenceMode === "text_reset" && transitionReference
      ? await buildPanoramaTextResetBrief(reqBody, transitionReference)
      : "";
  const runtimeRegionV6 =
    Number(reqBody?.scene?.state?.flags?.runtimeRegionContractVersion) === 6;
  const sceneCompositionBrief =
    transitionReference && panoramaReferenceMode === "image" && !runtimeRegionV6
      ? await planCharacterStateSceneComposition(
          reqBody,
          { candidates: [] } as ReturnType<typeof normalizeCharacterStatePlan>,
          transitionReference.dataUrl,
        )
      : "";

  const rawBasePrompt = [
    sceneCompositionBrief,
    compactSceneImagePrompt({
      settings,
      scenarioImagePrompt,
      scenarioCharacterArtGuide,
      scene,
      imagePrompt: redraw ? [
        imagePrompts[selectedImageIndex],
        redraw.references.length > 1
          ? "第一张参考图是要重画的当前地点。其余参考图是与它直接相邻的地方；让当前画面的建筑样式、地形和色彩与相邻图自然衔接，不把相邻图拼贴进这张全景。"
          : "参考图是要重画的当前地点。",
        redraw.instruction,
      ].filter(Boolean).join("\n\n") : imagePrompts[selectedImageIndex],
      imageIndex: selectedImageIndex,
      openingImageAnchor:
        reqBody?.reason === "initial" &&
        reqBody?.scene?.state?.flags?.openingWorldPackage !== true
          ? buildInitialOpeningImageAnchorPrompt(reqBody)
          : "",
      creatorImageMode: reqBody?.creatorImageMode,
      connectorReferences,
    }),
    panoramaResetBrief,
  ]
    .filter(Boolean)
    .join(", ");
  const basePrompt = applyRuntimePromptPatches(settings, rawBasePrompt, {
    target: "image",
    promptId: runtimeRegionV6
      ? AI_PROMPT_IDS.runtimeRegionSceneImage
      : AI_PROMPT_IDS.sceneImage,
    label: "scene image",
    rulebookMode: usesCreatorPanoramaPrompt(
      scene,
      settings,
      reqBody?.creatorImageMode,
    ) ? "custom-only" : "all",
  });

  const seedInfo = deriveSceneImageSeed(reqBody);
  const seed = seedInfo.seed;
  const imageSize = resolveSceneImageSize(settings);

  if (redraw) {
    // Fail closed: never drop a reference or fall through to text-only generation.
    const refs = await Promise.all(redraw.references.map(async (reference, index) => {
      const url = await resolveImageInputToDataUrl(reference.url);
      if (!url.startsWith("data:image/")) throw new Error(`第${index + 1}张参考图无法读取，未调用图片模型。`);
      return { label: reference.name, url, fileName: `scene-redraw-${index + 1}.png` };
    }));
    const edited = await generateCharacterPackageEditImage({
      settings, referenceImage: refs[0].url, extraReferenceImages: refs.slice(1),
      prompt: rawBasePrompt, size: imageSize,
      prefix: "creator_scene_redraw", label: "creator-scene-redraw",
      referenceFileName: refs[0].fileName,
    });
    return { url: edited.url, sourceSize: edited.sourceSize, size: imageSize,
      prompt: edited.prompt, creatorRedrawReferences: redraw.references };
  }

  if (
    settings?.imageApiType === "novelai" &&
    (settings.naiBaseUrl || settings.imageBaseUrl)
  ) {
    const refImages: string[] = [];
    const refInfo: number[] = [];
    const refStrength: number[] = [];
    for (const [ref, strength] of [
      ...sceneStyleReferences.map((ref) => [ref, 0.6] as const),
      [activeScenarioCharRefImage, 0.85] as const,
    ]) {
      if (typeof ref === "string" && ref.startsWith("data:image")) {
        const modelReference = await prepareModelReferenceImage(
          ref,
          "NovelAI scene reference",
        );
        refImages.push(modelReference.split(",")[1]);
        refInfo.push(1.0);
        refStrength.push(strength);
      }
    }

    const payload: any = {
      input: appendImage2GlobalQualityPrompt(settings.naiModel, basePrompt),
      model: settings.naiModel || "nai-diffusion-4-5-full",
      action: "generate",
      parameters: {
        width: Number(settings.imageWidth) || 1216,
        height: Number(settings.imageHeight) || 640,
        scale: Number(settings.imageCfg) || 10,
        sampler: settings.imageSampler || "k_euler",
        steps: Number(settings.imageSteps) || 28,
        n_samples: 1,
        negative_prompt: settings.imageNegativePrompt || "",
        seed,
      },
    };

    if (refImages.length > 0) {
      payload.parameters.reference_image_multiple = refImages;
      payload.parameters.reference_information_extracted_multiple = refInfo;
      payload.parameters.reference_strength_multiple = refStrength;
    }

    const resp = await fetch(settings.naiBaseUrl || settings.imageBaseUrl, {
      method: "POST",
      headers: jsonHeaders(settings.naiApiKey || settings.imageApiKey),
      body: JSON.stringify(payload),
    });
    if (!resp.ok)
      throw new Error(`NAI image error ${resp.status}: ${await resp.text()}`);

    const buffer = Buffer.from(await resp.arrayBuffer());
    if (buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
      const zip = await JSZip.loadAsync(buffer);
      const firstImage = Object.keys(zip.files).find((file) =>
        file.endsWith(".png"),
      );
      if (!firstImage) throw new Error("No png found in NAI ZIP");
      const url = await encodeOpaqueJpegDataUrl(
        Buffer.from(await zip.file(firstImage)!.async("base64"), "base64"),
      );
      return {
        url: await persistGeneratedImageUrl(url, "nai_scene", {
          forceJpeg: true,
        }),
        size: `${payload.parameters.width}x${payload.parameters.height}`,
        prompt: basePrompt,
      };
    }
    const url = await encodeOpaqueJpegDataUrl(buffer);
    return {
      url: await persistGeneratedImageUrl(url, "nai_scene", {
        forceJpeg: true,
      }),
      size: `${payload.parameters.width}x${payload.parameters.height}`,
      prompt: basePrompt,
    };
  }

  if (
    settings?.imageApiType === "custom" &&
    settings.imageBaseUrl &&
    settings.imageApiKey
  ) {
    const imageModel =
      normalizeTokenStationModelAlias(
        settings.imageBaseUrl,
        settings.imageModel,
      ) || DEFAULT_IMAGE_MODEL;
    const imagePrompt = appendImage2GlobalQualityPrompt(imageModel, basePrompt);
    if (transitionReference && panoramaReferenceMode === "image") {
      try {
        console.log("[scene-transition-image-edit] using reference image", {
          kind: transitionReference.kind,
          sourceSceneId: transitionReference.sourceSceneId || undefined,
          recognizedTarget: transitionReference.recognizedTarget || undefined,
          size: imageSize,
          variationKey: seedInfo.variationKey,
        });
        const edited = await generateCharacterPackageEditImage({
          settings,
          referenceImage: transitionReference.dataUrl,
          prompt: buildSceneTransitionEditPrompt(
            reqBody,
            basePrompt,
            imageSize,
          ),
          size: imageSize,
          prefix: "scene_transition",
          label: "scene-transition-image-edit",
          allowFullSphere16x9Recovery: true,
        });
        return {
          url: edited.url,
          size: imageSize,
          sourceSize: edited.sourceSize,
          prompt: basePrompt,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (isImageCredentialFailure(message))
          throw createImageCredentialError();
        if (reqBody?.panoramaReferenceMode === "image") throw error;
        console.warn("[scene-transition-image-edit:fallback]", {
          message,
        });
      }
    }
    if (settings.imageGenerationMode === "contextual") {
      const refs = transitionReference ? [] : sceneHistoryReferences;
      const resolvedRefs = (
        await Promise.all(
          refs.map(async (ref, index) => {
            try {
              const url = await resolveImageInputToDataUrl(ref.url);
              return url.startsWith("data:image/")
                ? {
                    label: ref.summary,
                    url,
                    fileName: `scene-context-${index + 1}.png`,
                  }
                : null;
            } catch (error) {
              if (isConnector) throw new Error(`连接图第${index + 1}张参考图读取失败：${error instanceof Error ? error.message : String(error)}`);
              console.warn("[scene-contextual-image:resolve-reference]", {
                index,
                reason:
                  error instanceof Error
                    ? error.message.slice(0, 220)
                    : String(error).slice(0, 220),
              });
              return null;
            }
          }),
        )
      ).filter((ref): ref is { label: string; url: string; fileName: string } =>
        Boolean(ref),
      );
      if (isConnector && resolvedRefs.length !== connectorReferences.length) {
        throw new Error("连接图参考图未完整读取，未调用图片模型。");
      }

      if (resolvedRefs.length > 0) {
        const editSizes =
          isConnector && imageSize !== "2048x1024"
            ? [imageSize, "2048x1024"]
            : [imageSize];
        let lastEditError: unknown = null;
        for (const editSize of editSizes) {
          try {
            const edited = await generateCharacterPackageEditImage({
              settings,
              referenceImage: resolvedRefs[0].url,
              extraReferenceImages: resolvedRefs.slice(1),
              // The edit helper applies the image rulebook once; avoid feeding it an already patched prompt.
              prompt: rawBasePrompt,
              size: editSize,
              prefix: "context_scene",
              label: "scene-contextual-image-edit",
              referenceFileName: resolvedRefs[0].fileName,
              allowFullSphere16x9Recovery: true,
            });
            return {
              url: edited.url,
              size: editSize,
              sourceSize: edited.sourceSize,
              prompt: basePrompt,
            };
          } catch (error) {
            lastEditError = error;
            const message =
              error instanceof Error ? error.message : String(error);
            if (isImageCredentialFailure(message))
              throw createImageCredentialError();
            if (isConnector && editSize !== "2048x1024" && /not a panorama/i.test(message)) {
              console.warn(
                `[scene-contextual-image-edit] ${editSize} returned non-2:1 aspect, retrying connector edit at 2048x1024:`,
                message,
              );
              continue;
            }
            break;
          }
        }
        const message =
          lastEditError instanceof Error ? lastEditError.message : String(lastEditError);
        if (isConnector) throw new Error(`连接图参考生成失败，未改用纯文字生成：${message}`);
        console.warn(
          "Contextual scene image edit failed, falling back:",
          lastEditError,
        );
      }
    }

    if (sceneStyleReferences.length > 0) {
      const resolvedStyleReferences = (
        await Promise.all(
          sceneStyleReferences.map(async (reference, index) => {
            try {
              const url = await resolveImageInputToDataUrl(reference);
              return url.startsWith("data:image/")
                ? {
                    label: `scene style reference ${index + 1}`,
                    url,
                    fileName: `scene-style-reference-${index + 1}.png`,
                  }
                : null;
            } catch (error) {
              console.warn("[scene-style-reference:resolve]", {
                index,
                reason:
                  error instanceof Error
                    ? error.message.slice(0, 220)
                    : String(error).slice(0, 220),
              });
              return null;
            }
          }),
        )
      ).filter(
        (
          reference,
        ): reference is { label: string; url: string; fileName: string } =>
          Boolean(reference),
      );

      if (resolvedStyleReferences.length === 0) {
        throw new Error(
          "已选择场景画风参考图，但图片模型无法读取。请重新选择参考图后再生成场景。",
        );
      }

      try {
        const edited = await generateCharacterPackageEditImage({
          settings,
          referenceImage: resolvedStyleReferences[0].url,
          extraReferenceImages: resolvedStyleReferences.slice(1),
          prompt: [
            rawBasePrompt,
            "请沿用参考图的绘制方式、色彩和质感，不要照搬参考图里的地点、建筑、人物、物件或构图。",
          ]
            .filter(Boolean)
            .join("\n"),
          size: imageSize,
          prefix: "scene_style_reference",
          label: "scene-style-reference-image-edit",
          promptId: runtimeRegionV6
            ? AI_PROMPT_IDS.runtimeRegionSceneImage
            : AI_PROMPT_IDS.sceneImage,
          referenceFileName: resolvedStyleReferences[0].fileName,
        });
        return {
          url: edited.url,
          size: imageSize,
          sourceSize: edited.sourceSize,
          prompt: basePrompt,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (isImageCredentialFailure(message))
          throw createImageCredentialError();
        throw new Error(`场景画风参考图生成失败：${message}`);
      }
    }

    const sizeAttempts = resolveSceneImageSizeAttempts(settings);
    // RULES T12: panoramas are 3840x1920. One failed full-size request used to put that size on a
    // 30-minute cooldown, so the rest of a region was drawn at 2048 without anyone noticing
    // (2026-11-25, 博丽神社 three of five). Then trying 3840 twice and stepping down still gave
    // 1920x960 pictures (人类村落 seven of eight) on a flaky day. A panorama now stays at 3840:
    // two tries, then it fails visibly and the creator redraws it later with 「画出来」.
    const primarySize = sizeAttempts[0];
    const attemptQueue = settings?.enablePanorama === false ? sizeAttempts : [primarySize, primarySize];
    const coolingDownBySize = new Map(
      sizeAttempts.map((attemptedSize) => [
        attemptedSize,
        attemptedSize !== primarySize && isImageSizeCoolingDown(settings, imageModel, attemptedSize),
      ]),
    );
    const lastResortCooldownSize = sizeAttempts.every((attemptedSize) =>
      coolingDownBySize.get(attemptedSize),
    )
      ? sizeAttempts[0]
      : "";
    const failures: string[] = [];
    let activePromptModel = imageModel;
    for (let attemptIndex = 0; attemptIndex < attemptQueue.length; attemptIndex += 1) {
      const attemptedSize = attemptQueue[attemptIndex];
      const attemptSeed =
        attemptIndex === 0 ? seed : ((seed + attemptIndex * 1009) % 2147483647) || 1;
      const isCoolingDown = coolingDownBySize.get(attemptedSize);
      if (isCoolingDown && attemptedSize !== lastResortCooldownSize) {
        const message = `${attemptedSize}: skipped because this model/provider recently timed out or failed at this size`;
        console.warn(`[scene-image-api] ${message}`);
        failures.push(message);
        continue;
      }
      if (isCoolingDown) {
        console.warn(
          `[scene-image-api] ${attemptedSize}: retrying despite recent failure because every panorama size is cooling down`,
        );
      }
      const attemptStartedAt = perfNowMs();
      console.log("[perf:scene-image-api] attempt started", {
        model: activePromptModel,
        attemptedSize,
        requestedSize: imageSize,
        baseUrl: settings.imageBaseUrl,
        baseSeed: seedInfo.baseSeed,
        seed: attemptSeed,
        attemptIndex,
        variationKey: seedInfo.variationKey,
      });
      try {
        const imageRequest = buildPromptImageRequest(
          settings.imageBaseUrl,
          settings.imageApiKey,
          {
            model: activePromptModel,
            prompt: imagePrompt,
            n: 1,
            seed: attemptSeed,
            size: attemptedSize,
            // RULES G46 (2026-12-10): default scene panoramas to quality="max" on velonixo/-max models; player setting still overrides.
            quality: resolveImageQuality(
              settings,
              defaultPanoramaImageQuality(activePromptModel, settings.imageBaseUrl),
            ),
          },
        );
        const resp = await fetchWithRetry(imageRequest.url, imageRequest.init, {
          label: `scene prompt image ${attemptedSize}`,
          // Outer attemptQueue already retries primarySize once with a fresh seed; keep 1 upstream attempt per outer try (2 x 210s < 480s client timeout).
          retries: 0,
          retryDelayMs: 3000,
          timeoutMs: 300000,
          retryStatuses: [429, 502, 503, 504, 524],
          logAttempts: true,
        });
        const data = await safeFetchJson(resp, "scene prompt image API", { bodyTimeoutMs: 300000 });
        if (!resp.ok) {
          throw new Error(
            `Image API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
          );
        }
        const candidate = extractImageCandidate(data);
        if (!candidate) {
          throw new Error(
            `Image API returned invalid format: ${JSON.stringify(data).slice(0, 500)}`,
          );
        }
        logPerf("scene-image-api:attempt", attemptStartedAt, {
          model: activePromptModel,
          attemptedSize,
          ok: true,
        });
        rememberImageSizeSuccess(settings, activePromptModel, attemptedSize);
        if (attemptedSize !== imageSize) {
          console.warn(
            `Scene image succeeded after falling back from ${imageSize} to ${attemptedSize}.`,
          );
        }
        let sceneDataUrl = await candidateToDataUrl(
          candidate,
          settings.imageBaseUrl,
        );
        const rawReturnedSize = readDataUrlImageSize(sceneDataUrl);
        const sphere16x9Recovery = await recoverFullSphere16x9Panorama({
          dataUrl: sceneDataUrl,
          expectedSize: attemptedSize,
        });
        if (sphere16x9Recovery) {
          console.warn("[scene-image:16x9-sphere-normalized]", {
            model: activePromptModel,
            expectedSize: attemptedSize,
            returnedSize: `${sphere16x9Recovery.returnedWidth}x${sphere16x9Recovery.returnedHeight}`,
            normalizedSize: `${sphere16x9Recovery.targetWidth}x${sphere16x9Recovery.targetHeight}`,
            wrapEdgeMad: sphere16x9Recovery.wrapEdgeMad,
          });
          sceneDataUrl = sphere16x9Recovery.dataUrl;
        }
        await assertUsablePanoramaImage(
          sceneDataUrl,
          attemptedSize,
          data,
          `scene prompt image ${attemptedSize}`,
        );
        const returnedSize = rawReturnedSize || readDataUrlImageSize(sceneDataUrl);
        const currentSize = readDataUrlImageSize(sceneDataUrl);
        const targetSize = parseImageSize(attemptedSize);
        if (
          !currentSize ||
          `${currentSize.width}x${currentSize.height}` !== attemptedSize
        ) {
          const normalizedDataUrl = targetSize
            ? await normalizePngDataUrlSize(sceneDataUrl, targetSize)
            : null;
          if (!normalizedDataUrl || !targetSize) {
            throw new Error(
              `Scene image returned wrong size: expected ${attemptedSize}, got ${
                returnedSize
                  ? `${returnedSize.width}x${returnedSize.height}`
                  : "unknown"
              }`,
            );
          }
          console.warn("[scene-image:size-normalized]", {
            expected: attemptedSize,
            returned: returnedSize
              ? `${returnedSize.width}x${returnedSize.height}`
              : "unknown",
            normalized: `${targetSize.width}x${targetSize.height}`,
          });
          sceneDataUrl = normalizedDataUrl;
        }
        sceneDataUrl = await ensureOpaqueJpegDataUrl(sceneDataUrl);
        const url = await persistGeneratedImageUrl(sceneDataUrl, "scene", {
          forceJpeg: true,
        });
        logPerf("scene-image-api:total", imageFlowStartedAt, {
          model: activePromptModel,
          size: attemptedSize,
        });
        return {
          url,
          size: attemptedSize,
          sourceSize: returnedSize
            ? `${returnedSize.width}x${returnedSize.height}`
            : undefined,
          prompt: basePrompt,
        };
      } catch (error: any) {
        const message = error?.message || String(error);
        logPerf("scene-image-api:attempt", attemptStartedAt, {
          model: activePromptModel,
          attemptedSize,
          ok: false,
          error: message.slice(0, 240),
        });
        if (isImageCredentialFailure(message)) {
          throw createImageCredentialError();
        }
        if (
          /not a panorama/i.test(message) &&
          /gpt-image-2\.6/i.test(activePromptModel) &&
          attemptIndex + 1 < attemptQueue.length
        ) {
          const fallbackPromptModel = activePromptModel.replace(/2\.6/i, "2.5");
          console.warn("[scene-image-api:2.6-to-2.5-fallback]", {
            fromModel: activePromptModel,
            toModel: fallbackPromptModel,
            attemptedSize,
            reason: message.slice(0, 220),
          });
          activePromptModel = fallbackPromptModel;
        }
        if (shouldRememberImageSizeFailure(message)) {
          rememberImageSizeFailure(settings, activePromptModel, attemptedSize);
        }
        failures.push(`${attemptedSize}: ${message}`);
        if (settings.imageBaseUrl.includes("tokenstation.top")) {
          console.warn(
            `TokenStation scene image failed at ${attemptedSize}:`,
            error,
          );
        }
      }
    }

    throw new Error(`All scene image sizes failed. ${failures.join(" | ")}`);
  }

  const imgResponse = await getAi().models.generateImages({
    model: "imagen-3.0-generate-002",
    prompt: appendImage2GlobalQualityPrompt(
      undefined,
      basePrompt || "画面清晰干净。",
    ),
    config: {
      aspectRatio: "16:9",
      numberOfImages: 1,
      outputMimeType: "image/jpeg",
    },
  });

  const imageBytes = imgResponse.generatedImages?.[0]?.image.imageBytes;
  if (!imageBytes) throw new Error("Default image API returned no image.");
  const url = getBase64DataUrl(imageBytes);
  return {
    url: await persistGeneratedImageUrl(url, "default_scene", {
      forceJpeg: true,
    }),
    size: imageSize,
    prompt: basePrompt,
  };
}


export async function probeImageResolution(reqBody: any) {
  const settings = reqBody?.settings || {};
  const requestedSize = String(reqBody?.size || "").trim();
  const parsedSize = parseImageSize(requestedSize);
  if (
    !parsedSize ||
    parsedSize.width > 8192 ||
    parsedSize.height > 8192 ||
    parsedSize.width % 16 !== 0 ||
    parsedSize.height % 16 !== 0
  ) {
    throw new Error(
      "Resolution probe requires a valid size up to 8192px with both edges divisible by 16.",
    );
  }
  if (
    settings?.imageApiType !== "custom" ||
    !settings.imageBaseUrl ||
    !settings.imageApiKey
  ) {
    throw new Error(
      "Resolution probe currently requires the saved custom image API configuration.",
    );
  }

  const imageModel =
    normalizeTokenStationModelAlias(
      settings.imageBaseUrl,
      settings.imageModel,
    ) || DEFAULT_IMAGE_MODEL;
  const prompt = appendImage2GlobalQualityPrompt(
    imageModel,
    [
      "Generate one clean first-person 360-degree equirectangular panorama for a resolution capability test.",
      "A quiet shrine interior with pale wooden floorboards, white plaster walls, red beams, a low table and soft daylight.",
      "No people, no text, no labels, no UI. Keep broad forms crisp and surfaces clean.",
      `Output exactly ${requestedSize} pixels at a 2:1 aspect ratio.`,
    ].join(" "),
  );
  const startedAt = perfNowMs();
  const imageRequest = buildPromptImageRequest(
    settings.imageBaseUrl,
    settings.imageApiKey,
    {
      model: imageModel,
      prompt,
      n: 1,
      seed: 20260725,
      size: requestedSize,
    },
  );
  const resp = await fetchWithRetry(imageRequest.url, imageRequest.init, {
    label: `image resolution probe ${requestedSize}`,
    retries: 0,
    timeoutMs: 360000,
    retryStatuses: [429],
    logAttempts: true,
  });
  const data = await safeFetchJson(resp, "image resolution probe API");
  if (!resp.ok) {
    throw new Error(
      `Image API error ${resp.status}: ${JSON.stringify(data).slice(0, 500)}`,
    );
  }
  const candidate = extractImageCandidate(data);
  if (!candidate) {
    throw new Error(
      `Image API returned invalid format: ${JSON.stringify(data).slice(0, 500)}`,
    );
  }
  const rawDataUrl = await candidateToDataUrl(candidate, settings.imageBaseUrl);
  const rawReturned = readDataUrlImageSize(rawDataUrl);
  const rawReturnedSize = rawReturned
    ? `${rawReturned.width}x${rawReturned.height}`
    : "unknown";
  const providerReportedSize = [data?.size, data?.data?.[0]?.size]
    .map((value) => String(value || "").trim())
    .find((value) => Boolean(parseImageSize(value)));
  const imageUrl = await persistGeneratedImageUrl(
    rawDataUrl,
    "resolution_probe_raw",
    { forceJpeg: true },
  );

  const result = {
    requestedSize,
    providerReportedSize,
    rawReturnedSize,
    exactMatch: rawReturnedSize === requestedSize,
    normalized: false,
    imageUrl,
    model: imageModel,
    durationMs: perfNowMs() - startedAt,
  };
  console.log("[image-resolution-probe]", {
    requestedSize: result.requestedSize,
    providerReportedSize: result.providerReportedSize,
    rawReturnedSize: result.rawReturnedSize,
    exactMatch: result.exactMatch,
    durationMs: result.durationMs,
    imageUrl: result.imageUrl,
  });
  return result;
}


export async function generateSceneImagePayload(reqBody: any) {
  const result = await generateImage(reqBody);
  if (
    result.url &&
    isPanoramaImageSize(result.size || "") &&
    reqBody?.settings?.enablePanoramaDayNightLighting === true
  ) {
    precomputePanoramaLightingMapsInBackground(result.url);
  }
  return {
    id: makeId("image"),
    url: result.url,
    prompt: result.prompt,
    createdAt: Date.now(),
    imageIndex: Number(reqBody.imageIndex) || 0,
    size: result.size,
    sourceSize: result.sourceSize,
    ...(result.creatorRedrawReferences ? { creatorRedrawReferences: result.creatorRedrawReferences } : {}),
    panoramaReferenceMode:
      reqBody.panoramaReferenceMode === "text_reset"
        ? "text_reset"
        : reqBody.panoramaReferenceMode === "image"
          ? "image"
          : "text",
    panoramaReferenceDepth: Math.max(
      0,
      Math.floor(Number(reqBody.panoramaReferenceDepth) || 0),
    ),
    panoramaParentImageId:
      typeof reqBody.panoramaParentImageId === "string"
        ? reqBody.panoramaParentImageId
        : undefined,
  };
}

export function registerGenerateCreatorConceptImageRoute(app: Express) {

  app.post("/api/generate-creator-concept-image", async (req, res) => {
    try {
      const result = await generateCreatorConceptImage(req.body);
      res.json(result);
    } catch (error: any) {
      console.error("Creator concept image API Error:", error);
      const baseUrl = String(req.body?.settings?.imageBaseUrl || "").trim();
      const message = String(error?.message || "");
      const readableError =
        baseUrl && message === "fetch failed"
          ? describeNetworkError(resolveImageGenerationsUrl(baseUrl), error)
          : message;
      res.status(500).json({
        error: readableError || "Creator concept image generation failed",
      });
    }
  });
}

export function registerGenerateDirectImageTestRoute(app: Express) {

  app.post("/api/generate-direct-image-test", async (req, res) => {
    try {
      const prompt = String(req.body?.prompt || "")
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((line) => compactImagePromptText(line, 1200))
        .filter(Boolean)
        .join("\n")
        .slice(0, 1200);
      if (!prompt) {
        res.status(400).json({ error: "请先填写测试提示词。" });
        return;
      }
      const size = String(req.body?.size || CREATOR_CONCEPT_IMAGE_SIZE).trim();
      const result = await generatePromptOnlyImage({
        settings: req.body?.settings || {},
        prompt,
        size,
        prefix: "direct_image_test",
        label: "direct-image-test",
        promptId: "direct-image-test",
      });
      res.json({
        image: result.url,
        prompt: result.prompt,
        createdAt: Date.now(),
        size,
        sourceSize: result.sourceSize,
      });
    } catch (error: any) {
      console.error("Direct image test API Error:", error);
      res.status(500).json({
        error: error?.message || "Direct image test failed",
      });
    }
  });
}

export function registerGenerateDirectImageEditTestRoute(app: Express) {

  app.post("/api/generate-direct-image-edit-test", async (req, res) => {
    try {
      const prompt = String(req.body?.prompt || "")
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((line) => compactImagePromptText(line, 1600))
        .filter(Boolean)
        .join("\n")
        .slice(0, 6000);
      if (!prompt) {
        res.status(400).json({ error: "请先填写测试提示词。" });
        return;
      }
      const referenceImage = await resolveImageInputToDataUrl(
        req.body?.referenceImage,
      );
      if (!referenceImage) {
        res.status(400).json({ error: "请提供可读取的参考图。" });
        return;
      }
      const requestedMaskImage = String(req.body?.maskImage || "").trim();
      const maskImage = requestedMaskImage
        ? await resolveImageInputToDataUrl(requestedMaskImage)
        : "";
      if (requestedMaskImage && !maskImage) {
        res.status(400).json({ error: "无法读取参考图遮罩。" });
        return;
      }
      const size = String(req.body?.size || "1024x1376").trim();
      const requestedQuality = String(req.body?.quality || "medium").trim();
      const quality = ["low", "medium", "high", "auto"].includes(
        requestedQuality,
      )
        ? requestedQuality
        : "medium";
      const result = await generateCharacterPackageEditImage({
        settings: req.body?.settings || {},
        referenceImage,
        prompt,
        size,
        quality,
        prefix: "direct_image_edit_test",
        label: "direct-image-edit-test",
        promptId: "direct-image-edit-test",
        referenceFileName: "direct-image-edit-reference.png",
        maskImage: maskImage || undefined,
        skipReferenceCompression: true,
      });
      res.json({
        image: result.url,
        prompt: result.prompt,
        createdAt: Date.now(),
        size,
        sourceSize: result.sourceSize,
      });
    } catch (error: any) {
      console.error("Direct image edit test API Error:", error);
      res.status(500).json({
        error: error?.message || "Direct image edit test failed",
      });
    }
  });
}

export function registerGenerateBreachVisualOverrideRoute(app: Express) {

  app.post("/api/generate-breach-visual-override", async (req, res) => {
    try {
      const result = await generateBreachVisualOverride(req.body);
      res.json(result);
    } catch (error: any) {
      console.error("Breach visual override API Error:", error);
      res.status(500).json({
        error: error?.message || "Breach visual override generation failed",
      });
    }
  });
}

export function registerGenerateRuntimeRegionMapImageRoute(app: Express) {

  app.post("/api/generate-runtime-region-map-image", async (req, res) => {
    try {
      const result = await generateRuntimeRegionMapImage(req.body);
      res.json(result);
    } catch (error: any) {
      console.error("Runtime region map image error:", error);
      res
        .status(502)
        .json({ error: error?.message || "Runtime region map image failed" });
    }
  });
}

export function registerGenerateRuntimeRegionMapImagesRoute(app: Express) {

  app.post("/api/generate-runtime-region-map-images", async (req, res) => {
    const requests = Array.isArray(req.body?.requests) ? req.body.requests : [];
    if (!requests.length) {
      res.status(400).json({ error: "没有可生成的绘卷地图。" });
      return;
    }
    const sharedBody = req.body?.sharedBody || {};
    await streamConcurrentBatch(res, requests, async (request) => ({
      requestId: String(request?.requestId || request?.plan?.id || ""),
      result: await generateRuntimeRegionMapImage({
        ...sharedBody,
        ...request,
      }, "batch"),
    }));
  });
}

export function registerReconcileRuntimeRegionMapImagesRoute(app: Express) {

  app.post("/api/reconcile-runtime-region-map-images", async (req, res) => {
    try {
      const result = await reconcileRuntimeRegionMapImages(req.body);
      res.json(result);
    } catch (error: any) {
      console.error("Runtime region map seam reconciliation error:", error);
      res
        .status(500)
        .json({
          error:
            error?.message || "Runtime region map seam reconciliation failed",
        });
    }
  });
}

export function registerGenerateRegionPatchRoute(app: Express) {

  app.post("/api/generate-region-patch", async (req, res) => {
    try {
      if (req.body?.resolution?.interactionType !== "visual_patch") {
        return res
          .status(400)
          .json({ error: "当前区域判定结果不是局部改图。" });
      }
      const generated = await generateRegionPatchImage(req.body);
      res.json({
        image: {
          id: makeId("region_patch"),
          url: generated.url,
          prompt: generated.prompt,
          createdAt: Date.now(),
          imageIndex: 0,
          size: generated.size,
          sourceImageId: req.body?.regionAction?.activeImageId,
        },
      });
    } catch (error: any) {
      console.error("Region patch API Error:", error);
      res.status(500).json({
        error: error?.message || "Region patch generation failed",
      });
    }
  });
}

export function registerPersistClientImageRoute(app: Express) {

  app.post("/api/persist-client-image", async (req, res) => {
    try {
      const saved = await persistClientImage(req.body);
      res.json(saved);
    } catch (error: any) {
      console.error("Persist client image Error:", error);
      res.status(400).json({
        error: error?.message || "Persist client image failed",
      });
    }
  });
}

export function registerCompositeRuntimeRegionFixedObjectsRoute(app: Express) {

  app.post("/api/composite-runtime-region-fixed-objects", async (req, res) => {
    try {
      res.json(await compositeRuntimeRegionFixedObjects(req.body));
    } catch (error: any) {
      console.error("Runtime region fixed object composite error:", error);
      res.status(400).json({ error: error?.message || "固定物本地合成失败" });
    }
  });
}

export function registerGeneratedImageRoute(app: Express) {

  app.delete("/api/generated-image", async (req, res) => {
    try {
      const result = await deleteGeneratedImage(req.body);
      res.json(result);
    } catch (error: any) {
      console.error("Delete generated image Error:", error);
      res.status(400).json({
        error: error?.message || "Delete generated image failed",
      });
    }
  });
}

export function registerGenerateSceneImageGetRoute(app: Express) {

  app.get("/api/generate-scene-image", (_req, res) => {
    res.json({ creatorRedrawVersion: 1, maxReferences: 5 });
  });
}

export function registerGenerateSceneImageRoute(app: Express) {

  app.post("/api/generate-scene-image", async (req, res) => {
    try {
      const image = await generateSceneImagePayload(req.body);
      res.json({ image });
    } catch (error: any) {
      console.error("Scene image API Error:", error);
      const message = error?.message || "Scene image generation failed";
      res.status(502).json({ error: message });
    }
  });
}

export function registerTestImageResolutionRoute(app: Express) {

  app.post("/api/test-image-resolution", async (req, res) => {
    try {
      const result = await probeImageResolution(req.body);
      res.json(result);
    } catch (error: any) {
      console.error("Image resolution probe API Error:", error);
      res.status(502).json({
        error: error?.message || "Image resolution probe failed",
      });
    }
  });
}

export function registerGenerateSceneImagesRoute(app: Express) {

  app.post("/api/generate-scene-images", async (req, res) => {
    const requests = Array.isArray(req.body?.requests) ? req.body.requests : [];
    if (!requests.length) {
      res.status(400).json({ error: "没有可生成的场景图。" });
      return;
    }
    const sharedBody = req.body?.sharedBody || {};
    await streamConcurrentBatch(res, requests, async (request) => ({
      requestId: String(request?.requestId || request?.scene?.id || ""),
      image: await generateSceneImagePayload({ ...sharedBody, ...request }),
    }));
  });
}
