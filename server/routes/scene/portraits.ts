import { isAiGeneratedCharacterDesignReference } from "../../../shared/characterDesignReferences";
export { isAiGeneratedCharacterDesignReference } from "../../../shared/characterDesignReferences";
import {
  CHARACTER_PORTRAIT_LANDSCAPE_SHEET_SIZE, portraitStateFallbackOrder, buildPortraitStatePlanPrompt,
  normalizePortraitStatePlan, buildPortraitVariantPlanPrompt, normalizePortraitVariantPlan, resolvePortraitStageSheet,
  normalizePortraitLibraryAction, createPortraitLibraryFallbackAction, buildPortraitVariantPrompt,
} from "../../scene/portraitPlanning";
export * from "../../scene/portraitPlanning";
import { cutCharacterImage, resolveCharacterPortraitCutout } from "../../scene/characterCutout";
export { resolveCharacterPortraitCutout } from "../../scene/characterCutout";
import type { Express } from "express";
import type { CharacterPortraitStatePlan, ScenarioCharacterPortraitVariant } from "../../../src/types/game";
import { normalizeTokenStationModelAlias } from "../../providerUtils";
import { DEFAULT_IMAGE_MODEL } from "../../../src/config/defaultSettings";
import { CREATOR_STYLE_PRESETS, deriveCharacterArtGuideFromSceneStyle } from "../../../shared/creatorSetupFields";
import { IMAGE_STYLE_REFERENCE_INPUTS_ENABLED, placeImagePromptQualityAfterStyle } from "../../../src/lib/imagePromptRules";
import { researchCharacterReferences, normalizeCharacterDesignResearchMode } from "../../scene/characterReferenceResearch";
export { buildCharacterDesignResearchPrompt, normalizeCharacterDesignResearchMode, extractCharacterDesignResearchNotes,
  type CharacterDesignResearchMode } from "../../scene/characterReferenceResearch";
import { normalizeCharacterPortraitMood, normalizeCharacterPortraitLibraryTarget } from "../../../shared/characterPortraitLibrary";
import { resolvePortraitBackgroundColorHex } from "../../../shared/portraitBackgroundColor";
import { BreachKeyColor, breachDefaultKeyColor, selectBreachKeyColor, getBreachKeyColorByHex, selectBreachKeyColorForPortraitSource, selectCharacterDesignResearchKeyColor, measureBreachForegroundKeyCollision, BreachVisualCutoutOptions, remattePortraitSourceToKeyColor, persistPngBuffer } from "../../scene/breachCutout";
import { makeId, persistGeneratedImageUrl, resolveImageInputToDataUrl, compactImagePromptText } from "../../scene/imageUtils";
import { generateCharacterPackageEditImage, generatePromptOnlyImage, callCharacterTextJsonWithImages } from "../../scene/modelCalls";
import { clampNumber } from "../../scene/worldState";
import { NormalizedCharacterProfile, normalizeCharacterProfileId, normalizeScenarioCharacterProfiles } from "../../scene/characterProfiles";
import { CHARACTER_PORTRAIT_IMAGE_SIZE, splitPortraitExpressionSheet, createPortraitExpressionSourceSheet, splitPortraitActionPairSheet, streamConcurrentBatch } from "./sceneUtils";



export const CHARACTER_PORTRAIT_ACTION_PAIR_SHEET_SIZE = "1536x1024";

export const CHARACTER_PORTRAIT_EXPRESSION_SHEET_SIZE = "1536x2048";


export function supportsTransparentCharacterOutput(settings: any, model: string) {
  let hostname = "";
  try {
    hostname = new URL(String(settings?.imageBaseUrl || "")).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    (hostname === "ahriapi.com" || hostname.endsWith(".ahriapi.com")) &&
    /^gpt-image-2\.5-/i.test(String(model || "").trim())
  );
}


export function normalizeStageHeightCm(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 170;
  return Math.round(clampNumber(number, 120, 220));
}


export function normalizeVisualCharacterProfile(raw: any): NormalizedCharacterProfile {
  return (
    normalizeScenarioCharacterProfiles({
      scenarioCharacterProfiles: [raw],
    })[0] || {
      id: normalizeCharacterProfileId(raw?.id, "character"),
      name:
        String(raw?.name || "未命名角色")
          .trim()
          .slice(0, 40) || "未命名角色",
      aliases: "",
      heightCm: 170,
      role: "",
      description: "",
      appearWhen: "",
      avoidWhen: "",
      hardRules: "",
      softRules: "",
      requiredStateTags: "",
      blockedStateTags: "",
      appearance: "",
      visualPrompt: "",
      personality: "",
      speakingStyle: "",
      speechExamples: [],
      dossierNotes: "",
      presenceRules: "",
      activityLocations: [],
      appearanceRules: "",
      selectedReferenceId: "",
      referenceImages: [],
    }
  );
}


export const SCENE_STATE_MATERIAL_ENTITY_RULES = [
  "互动对象自然地处在场景中，不要排成合影、网格或素材表。",
  "人物的脸、动作和衣服，以及物品、机关或线索的外形要完整清楚。",
  "各个互动对象彼此分开，四周留出稳定可见的场景。",
];


export function buildCharacterVisualPrompt(
  reqBody: any,
  profile: NormalizedCharacterProfile,
  noCanonicalMatch = false,
) {
  const scenarioImagePrompt = compactImagePromptText(
    reqBody?.scenarioImagePrompt,
    360,
  );
  const rawCharacterArtGuide = compactImagePromptText(
    reqBody?.scenarioCharacterArtGuide,
    800,
  );
  // If characterArtGuide was verbatim-copied from a scenery background preset, adapt it for standalone portraits.
  const characterArtGuide =
    rawCharacterArtGuide && CREATOR_STYLE_PRESETS.some((preset) => preset.text === rawCharacterArtGuide)
      ? deriveCharacterArtGuideFromSceneStyle(rawCharacterArtGuide)
      : rawCharacterArtGuide;
  const fallbackPortraitStyle =
    !characterArtGuide && scenarioImagePrompt
      ? deriveCharacterArtGuideFromSceneStyle(scenarioImagePrompt)
      : "";
  const worldSourceName = compactImagePromptText(reqBody?.worldSourceName, 120);
  const characterIdentity =
    !noCanonicalMatch && reqBody?.worldSourceMode === "fanwork" && worldSourceName
      ? `角色是《${worldSourceName}》中的${profile.name}。`
      : `角色是${profile.name}。`;
  const appearance = compactImagePromptText(
    [...new Set([profile.appearance, profile.visualPrompt, profile.appearanceRules]
      .map(text => text?.trim().replace(/。+$/, "")).filter(Boolean))].join("。"),
    900,
  );
  return placeImagePromptQualityAfterStyle(
    [
      "生成单个的完整人物立绘图。参考 AVG 视觉小说游戏的立绘表现形式。",
      characterIdentity,
      appearance ? `${appearance}。` : "",
      characterArtGuide
        ? `人物统一画风：${characterArtGuide}`
        : fallbackPortraitStyle
          ? `人物统一画风：${fallbackPortraitStyle}`
          : "",
      "请结合角色自身气质，自主设计自然灵动、符合 AVG 游戏表现形式的完整站姿、手势与神态；身形比例修长自然，从头到脚完整，四周留白，不画场景或其他人物。",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}


export function parsePortraitVariantRequest(raw: unknown, count: number) {
  const lines = String(raw || "")
    .split(/\r?\n/)
    .flatMap((line) =>
      /[：:]/.test(line)
        ? line.split(/[；;，,](?=\s*[^；;，,：:]{1,24}[：:])/)
        : line.split(/[；;，,、]/),
    )
    .map((line) => line.trim())
    .filter(Boolean);
  const fallback = [
    { label: "平静", mood: "calm", note: "平静" },
    { label: "受伤", mood: "injured", note: "受伤" },
    { label: "生气", mood: "angry", note: "生气" },
    { label: "大笑", mood: "laughing", note: "大笑" },
    { label: "无奈", mood: "resigned", note: "无奈" },
    { label: "防御", mood: "defensive", note: "防御" },
    { label: "攻击", mood: "attacking", note: "攻击" },
  ];
  const parsed = lines.map((line, index) => {
    const [labelPart, notePart = ""] = line
      .split(/[：:｜|]/)
      .map((part) => part.trim());
    const label = (labelPart || fallback[index % fallback.length].label).slice(
      0,
      24,
    );
    return {
      label,
      mood:
        label
          .toLowerCase()
          .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 32) || fallback[index % fallback.length].mood,
      note: (notePart || line || fallback[index % fallback.length].note).slice(
        0,
        220,
      ),
    };
  });
  const base = parsed.length ? parsed : fallback;
  const safeCount = Math.max(1, Math.floor(count || fallback.length));
  return Array.from({ length: safeCount }, (_, index) => {
    const item = base[index] || fallback[index % fallback.length];
    if (base[index]) return item;
    return {
      ...item,
      label: index < fallback.length ? item.label : `差分 ${index + 1}`,
      mood: index < fallback.length ? item.mood : `variant_${index + 1}`,
      note: index < fallback.length ? item.note : "自然表情或动作差分",
    };
  });
}


export async function collectProfileReferenceImagesForVisuals(
  rawProfile: any,
  options: { includeAiGeneratedDesignReferences?: boolean } = {},
) {
  const refs = Array.isArray(rawProfile?.referenceImages)
    ? rawProfile.referenceImages
    : [];
  const resolved: Array<{
    id: string;
    image: string;
    usage: string;
    note: string;
  }> = [];
  for (const [index, ref] of refs.entries()) {
    if (
      !IMAGE_STYLE_REFERENCE_INPUTS_ENABLED &&
      String(ref?.usage || "")
        .trim()
        .toLowerCase() === "style"
    ) {
      continue;
    }
    if (
      !options.includeAiGeneratedDesignReferences &&
      isAiGeneratedCharacterDesignReference(ref)
    ) {
      continue;
    }
    const dataUrl = await resolveImageInputToDataUrl(ref?.image);
    if (!dataUrl.startsWith("data:image/")) continue;
    resolved.push({
      id: normalizeCharacterProfileId(ref?.id, `ref_${index + 1}`),
      image: dataUrl,
      usage:
        String(ref?.usage || "identity")
          .trim()
          .slice(0, 24) || "identity",
      note: String(ref?.note || "")
        .trim()
        .slice(0, 180),
    });
    if (resolved.length >= 4) break;
  }
  return resolved;
}


export async function collectCharacterDesignSourceReferenceImages(rawProfile: any) {
  const refs = Array.isArray(rawProfile?.designReferenceImages)
    ? rawProfile.designReferenceImages
    : [];
  const resolved: Array<{
    id: string;
    image: string;
    usage: string;
    note: string;
  }> = [];
  for (const [index, ref] of refs.slice(0, 3).entries()) {
    const dataUrl = await resolveImageInputToDataUrl(ref?.image);
    if (!dataUrl.startsWith("data:image/")) continue;
    resolved.push({
      id: normalizeCharacterProfileId(ref?.id, `design_source_${index + 1}`),
      image: dataUrl,
      usage: "identity",
      note: String(ref?.note || "")
        .trim()
        .slice(0, 180),
    });
  }
  return resolved;
}


export async function collectCharacterArtStyleReferenceImages(reqBody: any) {
  const refs = Array.isArray(
    reqBody?.scenarioCharacterArtStyle?.referenceImages,
  )
    ? reqBody.scenarioCharacterArtStyle.referenceImages.slice(0, 1)
    : [];
  const resolved: Array<{ id: string; image: string; note: string }> = [];
  for (const [index, ref] of refs.entries()) {
    const dataUrl = await resolveImageInputToDataUrl(
      ref?.image || ref?.cutoutImage,
    );
    if (!dataUrl.startsWith("data:image/")) continue;
    resolved.push({
      id: normalizeCharacterProfileId(ref?.id, `world_style_${index + 1}`),
      image: dataUrl,
      note: String(ref?.note || "")
        .trim()
        .slice(0, 180),
    });
    if (resolved.length >= 1) break;
  }
  return resolved;
}


export function selectPortraitReferenceImage(rawProfile: any, requestedId?: string) {
  const refs = Array.isArray(rawProfile?.referenceImages)
    ? rawProfile.referenceImages
    : [];
  const id = String(requestedId || "").trim();
  if (id) {
    const foundRef = refs.find(
      (ref: any) =>
        String(ref?.id || "") === id &&
        (IMAGE_STYLE_REFERENCE_INPUTS_ENABLED ||
          String(ref?.usage || "")
            .trim()
            .toLowerCase() !== "style"),
    );
    if (foundRef?.image) {
      return {
        id: String(foundRef.id),
        image: foundRef.image,
        cutoutImage: foundRef.cutoutImage,
        kind: "reference",
        sourceBackgroundColor: resolvePortraitBackgroundColorHex(
          foundRef?.cutoutMeta,
        ),
      };
    }
  }
  const identity =
    refs.find(
      (ref: any) => String(ref?.usage || "") === "identity" && ref?.image,
    ) ||
    refs.find(
      (ref: any) =>
        ref?.image &&
        (IMAGE_STYLE_REFERENCE_INPUTS_ENABLED ||
          String(ref?.usage || "")
            .trim()
            .toLowerCase() !== "style"),
    );
  if (identity) {
    return {
      id: String(identity.id || "identity"),
      image: identity.image,
      cutoutImage: identity.cutoutImage,
      kind: "reference",
      sourceBackgroundColor: resolvePortraitBackgroundColorHex(
        identity?.cutoutMeta,
      ),
    };
  }
  return null;
}


/** Lowest believable figure share of a portrait cutout canvas (RULES P15). */
export const CHARACTER_PORTRAIT_MIN_COVERAGE = 0.12;


export function buildCharacterDesignReferenceInstruction(
  identityReferenceCount: number,
  styleReferenceCount: number,
) {
  const identityCount = Math.max(0, Math.floor(identityReferenceCount));
  const styleCount = Math.max(0, Math.floor(styleReferenceCount));
  return [
    styleCount
      ? `前 ${styleCount} 张输入图是人物画风参考图，只用于统一画风，不能参考其中的人物设计、动作或构图。`
      : "",
    identityCount
      ? `${styleCount ? `后 ${identityCount}` : `${identityCount}`} 张输入图是当前人物的人物设计参考图，只用于确认人物的脸部特征、发型发色、瞳色、服装款式、配色和随身装备；请不要沿用这些参考图的画风、旧线条、旧作头身比、笨重鞋袜比例、动作、姿势、表情、镜头构图、半身截断范围或背景，完全按照上面指定的人物统一画风，自主设计并绘制完整的 AVG 游戏全身立绘。`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}


export async function generateCharacterDesignImage(reqBody: any) {
  const pipelineStartedAt = Date.now();
  if (reqBody?.researchOnly === true && process.env.NODE_ENV === "production") {
    throw new Error("人物参考图联网预览只在本地开发环境开放。");
  }
  const settings = reqBody?.settings || {};
  const rawProfile = reqBody?.characterProfile || {};
  const profile = normalizeVisualCharacterProfile(rawProfile);
  if (!profile.name) throw new Error("角色档案缺少角色名。");
  const researchMode = normalizeCharacterDesignResearchMode(
    reqBody?.characterDesignResearchMode,
  );
  const previewOnly = reqBody.researchOnly === true;
  const [uploadedDesignReferences, playerIdentityReferences, styleReferences] = previewOnly ? [[], [], []] :
    await Promise.all([
      collectCharacterDesignSourceReferenceImages(rawProfile),
      collectProfileReferenceImagesForVisuals(rawProfile),
      collectCharacterArtStyleReferenceImages(reqBody),
    ]);
  const slots = Math.max(0, 4 - Math.min(1, styleReferences.length) - uploadedDesignReferences.length - playerIdentityReferences.length);
  const webResearch = reqBody.webResearch === true && rawProfile.characterDesignWebResearch !== false && reqBody.allowWebSearch !== false
    && reqBody.creatorResearch?.allowWebSearch !== false && slots > 0;
  const { noCanonicalMatch, researchReused, researchText, researchSources, researchReferenceUrls, researchReferenceDiagnostics,
    researchKeyColorLabel, researchIdentityReferences } = await researchCharacterReferences(reqBody, profile, researchMode, webResearch ? slots : 0);
  if (reqBody?.researchOnly === true) {
    if (!webResearch) throw new Error("请先打开本世界的联网查资料选项。");
    const referenceImages = await Promise.all(
      researchIdentityReferences.map(async (reference, index) => ({
        image: await persistGeneratedImageUrl(
          reference.image,
          "character_research_reference",
        ),
        sourceUrl: researchReferenceUrls[index] || "",
      })),
    );
    console.log("[character-design:research-preview-complete]", {
      character: profile.name,
      elapsedMs: Date.now() - pipelineStartedAt,
      referenceImages: referenceImages.length,
    });
    return {
      researchOnly: true,
      character: profile.name,
      researchMode,
      referenceImages,
      researchSources,
      researchReferenceUrls,
      researchReferenceDiagnostics,
      elapsedMs: Date.now() - pipelineStartedAt,
    };
  }
  const keyColorContext = [
    reqBody?.scenarioTitle,
    reqBody?.scenarioDescription,
    reqBody?.scenarioPrompt,
    reqBody?.scenarioImagePrompt,
    reqBody?.scenarioCharacterArtGuide,
    profile.name,
    profile.appearance,
    profile.appearanceRules,
    rawProfile?.visualPrompt,
  ];
  const keyColor =
    (webResearch
      ? selectCharacterDesignResearchKeyColor(
          researchKeyColorLabel,
          keyColorContext,
        )
      : null) || selectBreachKeyColor(keyColorContext);
  const researchFallbackToTextOnly = Boolean(
    webResearch &&
    !researchIdentityReferences.length &&
    !uploadedDesignReferences.length &&
    !playerIdentityReferences.length,
  );
  const identityReferences = [
    ...uploadedDesignReferences,
    ...playerIdentityReferences,
    ...researchIdentityReferences,
  ];
  const keptStyleReferences = styleReferences.slice(0, 1);
  const keptIdentityReferences = identityReferences.slice(
    0,
    4 - keptStyleReferences.length,
  );
  const visualProfile = keptIdentityReferences.length
    ? { ...profile, appearance: "", visualPrompt: "", appearanceRules: "" }
    : profile;
  const prompt = [
    buildCharacterVisualPrompt(reqBody, visualProfile, noCanonicalMatch),
    researchText ? `联网查到的人物设计重点：${researchText}` : "",
    `背景只用纯色 ${keyColor.hex}。`,
    "背景从四边直接接到人物轮廓，所有背景像素保持同一种纯色；人物周围不要描边、光晕、色带或第二层背景色，也不要渐变、阴影、纹理、图案或地面。",
    "主体完整留边。",
  ]
    .filter(Boolean)
    .join("\n");
  const references = [
    ...keptStyleReferences.map((reference) => ({
      ...reference,
      kind: "style" as const,
    })),
    ...keptIdentityReferences.map((reference) => ({
      ...reference,
      kind: "identity" as const,
    })),
  ];
  const referenceInstruction = buildCharacterDesignReferenceInstruction(
    keptIdentityReferences.length,
    keptStyleReferences.length,
  );
  const size = CHARACTER_PORTRAIT_IMAGE_SIZE;
  const drawPortrait = () =>
    references.length > 0
      ? generateCharacterPackageEditImage({
          settings,
          referenceImage: references[0].image,
          extraReferenceImages: references.slice(1).map((ref, index) => ({
            label: `${ref.kind} reference ${index + 2}`,
            url: ref.image,
            fileName:
              ref.kind === "style"
                ? `world-character-style-${index + 2}.png`
                : `character-identity-${index + 2}.png`,
          })),
          prompt: [prompt, referenceInstruction].join("\n"),
          size,
          prefix: "character_design",
          promptId: "generate-character-design-image",
          label: "character-design-image-edit",
          referenceFileName:
            references[0].kind === "style"
              ? "world-character-style-1.png"
              : "character-identity-1.png",
          opaqueBackground: keyColor.hex,
        })
      : generatePromptOnlyImage({
          settings,
          prompt,
          size,
          prefix: "character_design",
          promptId: "generate-character-design-image",
          label: "character-design-image",
          opaqueBackground: keyColor.hex,
        });
  const cutPortrait = (image: string) => cutCharacterImage(image, keyColor.hex, profile.name);
  // RULES P15: a full-body portrait covers about 0.19–0.52 of its cutout canvas (229 saved
  // portraits, 2026-11-27). Far below that, the cutout kept only fragments: the background was not
  // the key colour, or the cutout ate the figure. The cutout score alone still says "pass" then.
  let generated = await drawPortrait();
  let cutoutResult = await cutPortrait(generated.dataUrl);
  for (let attempt = 1; ; attempt += 1) {
    const coverage = Number(cutoutResult.cutoutMeta?.subjectCoverage);
    if (!cutoutResult.cutoutImage || !Number.isFinite(coverage) || coverage >= CHARACTER_PORTRAIT_MIN_COVERAGE) break;
    console.warn("[character-design:cutout-fragments]", {
      character: profile.name,
      attempt,
      subjectCoverage: coverage,
      image: generated.url,
    });
    if (attempt >= 2) {
      throw new Error(
        `${profile.name}的立绘画了 2 次，抠图后都只剩零碎几块（人物只占画面 ${Math.round(coverage * 100)}%），没有存进人物档案。请重试这个人物。`,
      );
    }
    generated = await drawPortrait();
    cutoutResult = await cutPortrait(generated.dataUrl);
  }
  console.log("[character-design:pipeline-complete]", {
    character: profile.name,
    elapsedMs: Date.now() - pipelineStartedAt,
    webResearch,
    uploadedDesignReferences: uploadedDesignReferences.length,
    referenceImages: researchIdentityReferences.length,
    cutoutCreated: Boolean(cutoutResult.cutoutImage),
  });
  const createdAt = Date.now();
  return {
    referenceImage: {
      id: makeId("character_design_ref"),
      image: generated.url,
      cutoutImage: cutoutResult.cutoutImage || undefined,
      cutoutMeta: {
        ...cutoutResult.cutoutMeta,
        fixedBackgroundColor: keyColor.hex,
        keyColorSelection: keyColor.selection,
      },
      usage: "identity",
      note: `AI 生成角色设计：${profile.name}`,
      prompt: generated.prompt,
      researchSources:
        webResearch ? researchSources : undefined,
      researchReused: researchReused || undefined,
      researchImageCount:
        webResearch
          ? researchIdentityReferences.length
          : undefined,
      researchDesignNotes:
        webResearch ? researchText || undefined : undefined,
      researchReferenceUrls:
        webResearch ? researchReferenceUrls : undefined,
      researchReferenceDiagnostics:
        webResearch
          ? researchReferenceDiagnostics
          : undefined,
      researchFallbackToTextOnly: researchFallbackToTextOnly || undefined,
      researchMode: webResearch ? researchMode : undefined,
      createdAt,
    },
    prompt: generated.prompt,
    createdAt,
  };
}


export async function planCharacterPortraitLibrary(reqBody: any) {
  const settings = reqBody?.settings || {};
  const rawProfile = reqBody?.characterProfile || {};
  const profile = normalizeVisualCharacterProfile(rawProfile);
  const selected = selectPortraitReferenceImage(
    rawProfile,
    reqBody?.referenceImageId,
  );
  if (!selected?.image) {
    throw new Error("规划人物差分库前，需要先上传或生成一张角色设计图。");
  }
  const targetCount = normalizeCharacterPortraitLibraryTarget(
    reqBody?.targetCount,
  );
  const existingMoodValues = (
    Array.isArray(reqBody?.existingStates) ? reqBody.existingStates : []
  )
    .flatMap((state: any) => [state?.mood, state?.label])
    .filter(Boolean);
  const existingMoods: string[] = Array.from(
    new Set<string>(
      existingMoodValues
        .map((value: unknown) => normalizeCharacterPortraitMood(value))
        .filter(Boolean) as string[],
    ),
  );
  const missingCount = Math.max(
    0,
    targetCount - existingMoods.filter((mood) => mood !== "平静").length,
  );
  if (!missingCount) return { states: [], fallback: false };
  const requestedCount = Math.min(
    portraitStateFallbackOrder.filter((mood) => !existingMoods.includes(mood))
      .length,
    missingCount,
  );
  const prompt = buildPortraitStatePlanPrompt({
    profile,
    instruction: String(reqBody?.instruction || "")
      .trim()
      .slice(0, 500),
    requestedCount,
    existingMoods,
    worldContext: reqBody?.worldContext || {},
  });
  const rawPlan = await callCharacterTextJsonWithImages({
    settings,
    prompt,
    promptId: "plan-character-portrait-library",
    label: "character portrait library planning",
    timeoutMs: 180000,
    customAttemptLimit: 2,
    providerRetries: 0,
    signal: reqBody?.__requestSignal,
  });
  return {
    states: normalizePortraitStatePlan(
      rawPlan,
      requestedCount,
      existingMoodValues,
    ),
    fallback: false,
  };
}


export async function planCharacterPortraitVariants(reqBody: any) {
  const settings = reqBody?.settings || {};
  const rawProfile = reqBody?.characterProfile || {};
  const profile = normalizeVisualCharacterProfile(rawProfile);
  const selected = selectPortraitReferenceImage(
    rawProfile,
    reqBody?.referenceImageId,
  );
  if (!selected?.image) {
    throw new Error(
      "规划立绘差分前，需要先上传或生成一张角色设计/身份参考图。",
    );
  }
  const referenceImage = await resolveImageInputToDataUrl(selected.image);
  if (!referenceImage.startsWith("data:image/")) {
    throw new Error("无法读取角色参考图，请重新上传或重新生成角色设计。");
  }
  const count = Number.isFinite(Number(reqBody?.variantCount))
    ? Number(reqBody.variantCount)
    : 7;
  const variants = parsePortraitVariantRequest(reqBody?.variantRequest, count);
  const stageHeightCm = normalizeStageHeightCm(reqBody?.stageHeightCm);
  const prompt = buildPortraitVariantPlanPrompt({
    profile,
    variants,
    stageHeightCm,
  });
  const rawPlan = await callCharacterTextJsonWithImages({
    settings,
    prompt,
    images: [{ label: "角色人设参考图", url: referenceImage }],
    promptId: "plan-character-portrait-variants",
    label: "character portrait variant planning",
    timeoutMs: 120000,
  });
  return {
    variants: normalizePortraitVariantPlan(rawPlan, variants),
    fallback: false,
  };
}


export async function generateCharacterPortraitVariants(reqBody: any) {
  const settings = reqBody?.settings || {};
  const rawProfile = reqBody?.characterProfile || {};
  const profile = normalizeVisualCharacterProfile(rawProfile);
  const selected = selectPortraitReferenceImage(
    rawProfile,
    reqBody?.referenceImageId,
  );
  if (!selected?.image) {
    throw new Error(
      "生成立绘差分前，需要先上传或生成一张角色设计/身份参考图。",
    );
  }
  const referenceImage = await resolveImageInputToDataUrl(selected.image);
  if (!referenceImage.startsWith("data:image/")) {
    throw new Error("无法读取角色参考图，请重新上传或重新生成角色设计。");
  }
  const count = Number.isFinite(Number(reqBody?.variantCount))
    ? Number(reqBody.variantCount)
    : 7;
  const variants = parsePortraitVariantRequest(reqBody?.variantRequest, count);
  const stageHeightCm = normalizeStageHeightCm(reqBody?.stageHeightCm);
  const variantMode =
    reqBody?.variantMode === "expression_sheet"
      ? "expression_sheet"
      : reqBody?.variantMode === "stage_sheet"
        ? "stage_sheet"
        : reqBody?.variantMode === "library_action"
          ? "library_action"
          : reqBody?.variantMode === "library_action_pair_sheet"
            ? "library_action_pair_sheet"
            : reqBody?.variantMode === "library_state"
              ? "library_state"
              : reqBody?.variantMode === "library_state_pair_sheet"
              ? "library_state_pair_sheet"
              : reqBody?.variantMode === "library_expression_sheet"
                ? "library_expression_sheet"
                : reqBody?.variantMode === "expression"
                  ? "expression"
                  : "stage";
  const portraitImageModel =
    normalizeTokenStationModelAlias(
      settings.imageBaseUrl,
      settings.imageModel,
    ) || DEFAULT_IMAGE_MODEL;
  const portraitTransparentOutput =
    supportsTransparentCharacterOutput(settings, portraitImageModel) &&
    ![
      "stage_sheet",
      "library_action_pair_sheet",
      "library_expression_sheet",
      "expression_sheet",
    ].includes(variantMode);
  const stageSheet = resolvePortraitStageSheet(reqBody?.stageSheetCount);
  const size =
    variantMode === "stage_sheet"
      ? stageSheet.size
      : variantMode === "library_action_pair_sheet"
        ? CHARACTER_PORTRAIT_ACTION_PAIR_SHEET_SIZE
        : variantMode === "library_expression_sheet"
          ? CHARACTER_PORTRAIT_EXPRESSION_SHEET_SIZE
          : variantMode === "expression_sheet"
            ? CHARACTER_PORTRAIT_LANDSCAPE_SHEET_SIZE
            : CHARACTER_PORTRAIT_IMAGE_SIZE;
  const requestedLibraryRole =
    String(reqBody?.libraryAction?.role || "active").trim() || "active";
  const requestedActionIndex =
    requestedLibraryRole === "default"
      ? 0
      : requestedLibraryRole === "active"
        ? 1
        : requestedLibraryRole === "reactive"
          ? 2
          : /^action-(\d+)$/.test(requestedLibraryRole)
            ? Number(requestedLibraryRole.replace("action-", ""))
            : 1;
  const libraryAction = reqBody?.libraryAction
    ? normalizePortraitLibraryAction(
        reqBody.libraryAction,
        createPortraitLibraryFallbackAction(requestedActionIndex),
      )
    : undefined;
  const libraryActions = Array.isArray(reqBody?.libraryActions)
    ? reqBody.libraryActions
        .slice(0, 2)
        .map((action: any, index: number) =>
          normalizePortraitLibraryAction(
            action,
            createPortraitLibraryFallbackAction(index + 1),
          ),
        )
    : [];
  const libraryStates: CharacterPortraitStatePlan[] = Array.isArray(
    reqBody?.libraryStates,
  )
    ? reqBody.libraryStates.slice(0, 2).map((state: any, index: number) => {
        const mood =
          normalizeCharacterPortraitMood(state?.mood || state?.label) || "平静";
        return {
          id:
            String(state?.id || `state-${index + 1}`)
              .trim()
              .slice(0, 80) || `state-${index + 1}`,
          label: mood,
          mood,
        };
      })
    : [];
  const keyColorParts = [
    profile.name,
    profile.appearance,
    profile.appearanceRules,
  ];
  const keyColor = await selectBreachKeyColorForPortraitSource(
    keyColorParts,
    referenceImage,
    selected.sourceBackgroundColor,
    {
      requestedHex: String(reqBody?.keyColorHex || ""),
      fallbackHex: breachDefaultKeyColor,
      excludeHex: String(reqBody?.excludeKeyColorHex || ""),
    },
  );
  let foregroundKeyCollision = {
    ratio: 1,
    sampledForegroundPixels: 0,
    collisionPixels: 0,
  };
  if ((selected as any).cutoutImage) {
    try {
      const selectedCutoutImage = await resolveImageInputToDataUrl(
        (selected as any).cutoutImage,
      );
      if (selectedCutoutImage.startsWith("data:image/")) {
        foregroundKeyCollision = await measureBreachForegroundKeyCollision(
          selectedCutoutImage,
          keyColor,
        );
      }
    } catch (error) {
      console.warn("[character-portrait:key-collision-reference]", {
        message: error instanceof Error ? error.message : String(error),
        referenceImageId: selected.id,
      });
    }
  }
  const portraitCutoutOptions: BreachVisualCutoutOptions = {
    allowEnclosedSmallKeyBlendCleanup:
      foregroundKeyCollision.sampledForegroundPixels > 0 &&
      foregroundKeyCollision.ratio < 0.01,
    foregroundKeyCollisionRatio: foregroundKeyCollision.ratio,
  };
  const portraitProviderRetries =
    reqBody?.__portraitBatchAttempt === true ? 0 : 1;
  const requestSignal = reqBody?.__requestSignal as AbortSignal | undefined;

  if (variantMode === "library_state" || variantMode === "library_state_pair_sheet") {
    const expectedCount = variantMode === "library_state" ? 1 : 2;
    if (libraryStates.length !== expectedCount || reqBody.libraryStates.length !== expectedCount)
      throw new Error(`人物立绘需要 ${expectedCount} 个状态规划。`);
    if (new Set(libraryStates.map(state => state.mood)).size !== libraryStates.length) {
      throw new Error("人物立绘不能生成两个相同状态。");
    }
    const stateReferenceImage = await remattePortraitSourceToKeyColor(
      referenceImage,
      keyColor,
      selected.sourceBackgroundColor,
    );
    // Legacy pair requests remain readable, but each state gets its own full-size image.
    const stateVariants = await Promise.all(
      libraryStates.map(async (state) => {
        const prompt = buildPortraitVariantPrompt({
          variant: { label: state.label, mood: state.mood, note: "" },
          keyColor,
          stageHeightCm,
          variantMode: "library_state",
          profile,
          libraryStates: [state],
          transparentOutput: portraitTransparentOutput,
        });
        const stateReferenceInput = portraitTransparentOutput
          ? referenceImage
          : stateReferenceImage;
        const generated = await generateCharacterPackageEditImage({
          settings,
          referenceImage: stateReferenceInput,
          prompt,
          size: CHARACTER_PORTRAIT_IMAGE_SIZE,
          prefix: "character_portrait_state",
          promptId: "generate-character-portrait-state",
          label: `character-portrait-state-${state.mood}`,
          referenceFileName: "character-reference.png",
          skipReferenceCompression: true,
          providerRetries: portraitProviderRetries,
          transparentOutput: portraitTransparentOutput,
          signal: requestSignal,
        });
        const cutoutResult = await resolveCharacterPortraitCutout({
          generated,
          keyColor,
          options: portraitCutoutOptions,
          label: `state-${state.mood}`,
          transparentOutput: portraitTransparentOutput,
        });
        return {
          id: makeId("portrait_state"),
          label: state.label,
          mood: state.mood,
          image: generated.url,
          cutoutImage: cutoutResult.cutoutImage || undefined,
          cutoutMeta: {
            ...cutoutResult.cutoutMeta,
            fixedBackgroundColor: keyColor.hex,
            keyColorSelection: keyColor.selection,
            sourceLayout: "single_full_body",
            requestedSize: CHARACTER_PORTRAIT_IMAGE_SIZE,
          },
          prompt: generated.prompt,
          sourceReferenceImageId: selected.id,
          stateKey: state.mood,
          variantRole: "state",
          note: state.mood,
          createdAt: Date.now(),
        } satisfies ScenarioCharacterPortraitVariant;
      }),
    );
    return { variants: stateVariants };
  }

  if (variantMode === "library_action_pair_sheet") {
    if (libraryActions.length !== 2)
      throw new Error("双动作表缺少两个动作规划。");
    const actionReferenceImage = await remattePortraitSourceToKeyColor(
      referenceImage,
      keyColor,
      selected.sourceBackgroundColor,
    );
    const prompt = buildPortraitVariantPrompt({
      variant: {
        label: libraryActions.map((action) => action.label).join(" / "),
        mood: libraryActions.map((action) => action.baseMood).join(" / "),
        note: libraryActions.map((action) => action.actionNote).join("；"),
      },
      keyColor,
      stageHeightCm,
      variantMode,
      libraryActions,
    });
    const generated = await generateCharacterPackageEditImage({
      settings,
      referenceImage: actionReferenceImage,
      prompt,
      size,
      prefix: "character_portrait_action_pair_sheet",
      promptId: "generate-character-portrait-action",
      label: "character-portrait-action-pair-sheet",
      referenceFileName: "character-identity-reference.png",
      providerRetries: portraitProviderRetries,
      signal: requestSignal,
    });
    const cells = await splitPortraitActionPairSheet(
      generated.dataUrl,
      keyColor,
    );
    const actionVariants = await Promise.all(
      cells.map(async (cell, index) => {
        const action = libraryActions[index];
        const image = await persistPngBuffer(
          cell.png,
          "character_portrait_action",
        );
        const cutoutResult = await cutCharacterImage(cell.dataUrl, keyColor.hex, action.label, portraitCutoutOptions);
        return {
          id: makeId("portrait_action"),
          label: action.label,
          mood: action.baseMood,
          image,
          cutoutImage: cutoutResult.cutoutImage || undefined,
          cutoutMeta: {
            ...cutoutResult.cutoutMeta,
            fixedBackgroundColor: keyColor.hex,
            keyColorSelection: keyColor.selection,
            sourceSheetImage: generated.url,
            sheetCellIndex: index,
            sheetCellSize: `${cell.width}x${cell.height}`,
          },
          prompt: generated.prompt,
          sourceReferenceImageId: selected.id,
          actionRole: action.role,
          actionLabel: action.label,
          variantRole: "base",
          note: action.actionNote,
          createdAt: Date.now(),
        } satisfies ScenarioCharacterPortraitVariant;
      }),
    );
    return { variants: actionVariants };
  }

  if (variantMode === "library_expression_sheet") {
    if (!libraryAction) throw new Error("表情差分缺少动作规划。");
    const sourceImage = reqBody?.sourceImageUrl
      ? await resolveImageInputToDataUrl(reqBody.sourceImageUrl)
      : referenceImage;
    if (!sourceImage.startsWith("data:image/")) {
      throw new Error("无法读取动作母图，不能生成表情差分。");
    }
    const sourceSheet = await createPortraitExpressionSourceSheet(
      sourceImage,
      keyColor,
      String(reqBody?.sourceBackgroundColorHex || ""),
    );
    const identityReferenceImage = reqBody?.identityReferenceImageUrl
      ? await resolveImageInputToDataUrl(reqBody.identityReferenceImageUrl)
      : referenceImage;
    const identityReferenceInput = await remattePortraitSourceToKeyColor(
      identityReferenceImage,
      keyColor,
      String(
        reqBody?.identityReferenceBackgroundColorHex ||
          selected.sourceBackgroundColor ||
          "",
      ),
    );
    const prompt = buildPortraitVariantPrompt({
      variant: {
        label: libraryAction.label,
        mood: libraryAction.baseMood,
        note: libraryAction.actionNote,
      },
      keyColor,
      stageHeightCm,
      variantMode,
      stageSheetCount: 4,
      libraryAction,
    });
    const generated = await generateCharacterPackageEditImage({
      settings,
      referenceImage: sourceSheet,
      extraReferenceImages:
        identityReferenceImage === sourceImage
          ? []
          : [
              {
                label: "角色身份参考图",
                url: identityReferenceInput,
                fileName: "character-identity-reference.png",
              },
            ],
      prompt,
      size,
      prefix: "character_portrait_expression_sheet",
      promptId: "generate-character-portrait-expression-sheet",
      label: `character-portrait-expression-sheet-${libraryAction.role}`,
      referenceFileName: "character-expression-source-sheet.png",
      skipReferenceCompression: true,
      providerRetries: portraitProviderRetries,
      signal: requestSignal,
    });
    const cells = await splitPortraitExpressionSheet(
      generated.dataUrl,
      keyColor,
    );
    const expressionVariants = await Promise.all(
      cells.map(async (cell, index) => {
        const expression = libraryAction.expressions[index];
        const image = await persistPngBuffer(
          cell.png,
          "character_portrait_expression",
        );
        const cutoutResult = await cutCharacterImage(cell.dataUrl, keyColor.hex, expression.label, portraitCutoutOptions);
        return {
          id: makeId("portrait_expression"),
          label: expression.label,
          mood: expression.mood,
          image,
          cutoutImage: cutoutResult.cutoutImage || undefined,
          cutoutMeta: {
            ...cutoutResult.cutoutMeta,
            fixedBackgroundColor: keyColor.hex,
            keyColorSelection: keyColor.selection,
            sourceSheetImage: generated.url,
            sheetCellIndex: index,
            sheetCellSize: `${cell.width}x${cell.height}`,
          },
          prompt: generated.prompt,
          sourceReferenceImageId: selected.id,
          actionRole: libraryAction.role,
          actionLabel: libraryAction.label,
          variantRole: "expression",
          note: expression.note,
          createdAt: Date.now(),
        };
      }),
    );
    return { variants: expressionVariants };
  }
  const results = [];
  const concurrency = Math.max(1, variants.length);
  for (let index = 0; index < variants.length; index += concurrency) {
    const batch = variants.slice(index, index + concurrency);
    const batchResults = await Promise.all(
      batch.map(async (variant) => {
        const keyColor =
          variantMode === "library_action"
            ? getBreachKeyColorByHex(reqBody?.keyColorHex, keyColorParts)
            : selectBreachKeyColor([
                profile.name,
                profile.appearance,
                profile.appearanceRules,
                variant.label,
                variant.mood,
                variant.note,
              ]);
        const prompt = buildPortraitVariantPrompt({
          variant,
          keyColor,
          stageHeightCm,
          variantMode,
          stageSheetCount: stageSheet.count,
          libraryAction,
          transparentOutput: portraitTransparentOutput,
        });
        const portraitReferenceImage =
          variantMode === "library_action" && !portraitTransparentOutput
            ? await remattePortraitSourceToKeyColor(
                referenceImage,
                keyColor,
                selected.sourceBackgroundColor,
              )
            : referenceImage;
        const generated = await generateCharacterPackageEditImage({
          settings,
          referenceImage: portraitReferenceImage,
          prompt,
          size,
          prefix: "character_portrait",
          promptId:
            variantMode === "library_action"
              ? "generate-character-portrait-action"
              : "generate-character-portrait-variants",
          label: `character-portrait-${variant.mood || variant.label}`,
          referenceFileName: "character-reference.png",
          providerRetries: portraitProviderRetries,
          transparentOutput: portraitTransparentOutput,
          signal: requestSignal,
        });
        const cutoutResult = await resolveCharacterPortraitCutout({
          generated,
          keyColor,
          options: portraitCutoutOptions,
          label: `variant-${variant.mood || variant.label}`,
          transparentOutput: portraitTransparentOutput,
        });
        return {
          id: makeId("portrait"),
          label: variant.label,
          mood: variant.mood,
          image: generated.url,
          cutoutImage: cutoutResult.cutoutImage || undefined,
          cutoutMeta: {
            ...cutoutResult.cutoutMeta,
            fixedBackgroundColor: keyColor.hex,
            keyColorSelection: keyColor.selection,
          },
          prompt: generated.prompt,
          sourceReferenceImageId: selected.id,
          actionRole:
            variantMode === "library_action" ? libraryAction?.role : undefined,
          actionLabel:
            variantMode === "library_action" ? libraryAction?.label : undefined,
          variantRole: variantMode === "library_action" ? "base" : undefined,
          note: variant.note,
          createdAt: Date.now(),
        };
      }),
    );
    results.push(...batchResults);
  }
  return { variants: results };
}


export function createRequestAbortScope(req: any, res: any) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const abortIfIncomplete = () => {
    if (!res.writableEnded) abort();
  };
  req.once("aborted", abort);
  res.once("close", abortIfIncomplete);
  return {
    signal: controller.signal,
    cleanup: () => {
      req.off("aborted", abort);
      res.off("close", abortIfIncomplete);
    },
  };
}


export const portraitVariantTaskCache = new Map<
  string,
  {
    promise: Promise<any>;
    expiresAt: number;
  }
>();

export const PORTRAIT_VARIANT_TASK_CACHE_TTL_MS = 10 * 60 * 1000;


export function runCachedPortraitVariantTask(key: string, run: () => Promise<any>) {
  const now = Date.now();
  const cached = portraitVariantTaskCache.get(key);
  if (cached && cached.expiresAt > now) return cached.promise;
  if (cached) portraitVariantTaskCache.delete(key);

  let entry: { promise: Promise<any>; expiresAt: number };
  const promise = run().catch((error) => {
    if (portraitVariantTaskCache.get(key) === entry)
      portraitVariantTaskCache.delete(key);
    throw error;
  });
  entry = { promise, expiresAt: now + PORTRAIT_VARIANT_TASK_CACHE_TTL_MS };
  portraitVariantTaskCache.set(key, entry);
  const cleanupTimer = setTimeout(() => {
    if (portraitVariantTaskCache.get(key) === entry)
      portraitVariantTaskCache.delete(key);
  }, PORTRAIT_VARIANT_TASK_CACHE_TTL_MS);
  cleanupTimer.unref?.();
  return promise;
}

export function registerGenerateCharacterDesignImageRoute(app: Express) {

  app.post("/api/generate-character-design-image", async (req, res) => {
    try {
      const result = await generateCharacterDesignImage(req.body);
      res.json(result);
    } catch (error: any) {
      console.error("Character design image API Error:", error);
      res.status(500).json({
        error: error?.message || "Character design image generation failed",
      });
    }
  });
}

export function registerGenerateCharacterDesignImagesRoute(app: Express) {

  app.post("/api/generate-character-design-images", async (req, res) => {
    const requests = Array.isArray(req.body?.requests) ? req.body.requests : [];
    if (!requests.length) {
      res.status(400).json({ error: "没有可生成的人物。" });
      return;
    }
    const sharedBody = { ...req.body };
    delete sharedBody.requests;
    res.status(200);
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.flushHeaders();
    await Promise.all(
      requests.map(async (request: any, index: number) => {
        const startedAt = Date.now();
        const profileId = String(
          request?.profileId ||
            request?.characterProfile?.id ||
            `character_${index + 1}`,
        );
        const name = String(request?.characterProfile?.name || "未命名角色");
        try {
          const result = await generateCharacterDesignImage({
            ...sharedBody,
            characterProfile: request?.characterProfile,
            webResearch: request?.webResearch === true,
            characterDesignResearchMode:
              request?.webResearch === true ? request?.researchMode : undefined,
            researchOnly: request?.researchOnly === true,
          });
          res.write(
            `${JSON.stringify({
              profileId,
              name,
              ok: true,
              result,
              elapsedMs: Date.now() - startedAt,
            })}\n`,
          );
        } catch (error) {
          res.write(
            `${JSON.stringify({
              profileId,
              name,
              ok: false,
              error: error instanceof Error ? error.message : String(error),
              elapsedMs: Date.now() - startedAt,
            })}\n`,
          );
        }
      }),
    );
    res.end();
  });
}

export function registerGenerateCharacterPortraitVariantsRoute(app: Express) {

  app.post("/api/generate-character-portrait-variants", async (req, res) => {
    const requestScope = createRequestAbortScope(req, res);
    try {
      const result = await generateCharacterPortraitVariants({
        ...req.body,
        __requestSignal: requestScope.signal,
      });
      if (!res.destroyed) res.json(result);
    } catch (error: any) {
      console.error("Character portrait variants API Error:", error);
      if (!res.destroyed)
        res.status(500).json({
          error:
            error?.message || "Character portrait variants generation failed",
        });
    } finally {
      requestScope.cleanup();
    }
  });
}

export function registerPlanCharacterPortraitVariantsRoute(app: Express) {

  app.post("/api/plan-character-portrait-variants", async (req, res) => {
    try {
      const result = await planCharacterPortraitVariants(req.body);
      res.json(result);
    } catch (error: any) {
      console.error("Character portrait variant planning API Error:", error);
      res.status(500).json({
        error: error?.message || "Character portrait variant planning failed",
      });
    }
  });
}

export function registerGenerateCharacterPortraitVariantBatchesRoute(app: Express) {

  app.post(
    "/api/generate-character-portrait-variant-batches",
    async (req, res) => {
      const requests = Array.isArray(req.body?.requests)
        ? req.body.requests
        : [];
      if (!requests.length) {
        res.status(400).json({ error: "没有可生成互动立绘的人物。" });
        return;
      }
      const requestScope = createRequestAbortScope(req, res);
      try {
        await streamConcurrentBatch(res, requests, async (request) => {
          const profileId = String(
            request?.profileId || request?.characterProfile?.id || "",
          );
          const generate = () =>
            generateCharacterPortraitVariants({
              settings: req.body?.settings || {},
              ...request,
              __portraitBatchAttempt: true,
              __requestSignal: requestScope.signal,
            });
          return {
            profileId,
            name: String(request?.characterProfile?.name || "未命名角色"),
            result: profileId
              ? await runCachedPortraitVariantTask(profileId, generate)
              : await generate(),
          };
        });
      } finally {
        requestScope.cleanup();
      }
    },
  );
}

export function registerPlanCharacterPortraitLibraryRoute(app: Express) {

  app.post("/api/plan-character-portrait-library", async (req, res) => {
    const requestScope = createRequestAbortScope(req, res);
    try {
      const result = await planCharacterPortraitLibrary({
        ...req.body,
        __requestSignal: requestScope.signal,
      });
      if (!res.destroyed) res.json(result);
    } catch (error: any) {
      console.error("Character portrait library planning API Error:", error);
      if (!res.destroyed)
        res.status(500).json({
          error: error?.message || "Character portrait library planning failed",
        });
    } finally {
      requestScope.cleanup();
    }
  });
}
