import type { Express } from "express";
import { getAi } from "../../ai";
import { applyRuntimePromptPatches } from "../../runtimePromptPatches";
import { normalizeScenarioEquipmentSlots, normalizeScenarioItemDefinitions } from "../../../src/lib/gameplayItems";
import { getSelectedScenarioGameplayLoop, normalizeScenarioGameplayLoops } from "../../../src/lib/creativeGameplay";
import { normalizeGameplayRule } from "../../../src/lib/gameplayRules";
import { ensureCharacterLocationAssignments } from "../../../src/lib/presetLocationBlueprint";
import type { ScenarioGameplayLoop } from "../../../src/types/game";
import { getWorldRegionPlan, normalizeCreatorWorldRegionCount, normalizeWorldCharacterCount, recommendWorldCharacterCount } from "../../../src/lib/creativeWorldSize";
import { assembleStagedWorldReport, buildWorldCharacterPrompt, buildWorldFoundationPrompt, buildWorldRegionPrompt, buildWorldScenePrompt, validateWorldCharacterStage, validateWorldFoundation, validateWorldRegionStage, validateWorldSceneStage } from "../../worldReport";
import { formatSharedContextForPrompt } from "../../../src/lib/contextCompaction";
import { requestTextWithWebSearch } from "../../webSearch";
import { creatorResearchAllowsWebSearch, isCreatorResearchRequest, recordCreatorKnowledge } from "../../creatorResearch";
import { extractWorldKnowledge } from "../../creatorKnowledgeExtraction";
import { prepareModelReferenceImage } from "../../modelReferenceImage";
import { cleanText, hasCustomTextModel, hasUsableScenarioTextModel, generateScenarioJsonObject, generateScenarioJsonObjectWithAudit, normalizeMapBlueprintDraft, summarizeExistingLocations, summarizeExistingRegions, summarizeCharacterProfiles, createSafeId, normalizeCreativeNotes, normalizeCreativeCharacterProfiles, normalizeCreatorUploadedImages } from "./scenarioUtils";



export const image2CreativeSceneStyleFallback =
  "画风是现代二维动漫视觉小说背景，手绘质感。近处的东西画得清楚完整，远处概括成大块颜色。";


export const image2CreativeCharacterStyleFallback =
  "现代高质量二维动漫人物立绘，采用清晰细腻的线稿和干净利落的轮廓，人物比例自然、姿态舒展。面部、眼睛、发丝和衣料褶皱清楚可辨，使用柔和赛璐璐上色与少量厚涂过渡表现体积和材质。色彩明快而协调，光影柔和，保留稳定的面部细节、发型轮廓、服装层次和自然接触阴影。";


export function hasAnyStyleTerm(value: string, terms: RegExp[]) {
  return terms.some((term) => term.test(value));
}


export function isUsableImage2CreativeStyle(
  value: string,
  kind: "scene" | "character",
) {
  const text = cleanText(value, kind === "scene" ? 1600 : 3000);
  if (
    !text ||
    text.length < 42 ||
    text.split(/[。！？!?]/).filter(Boolean).length < 2
  ) {
    return false;
  }
  const commonVisualTerms = hasAnyStyleTerm(text, [
    /二维|数字绘画|游戏\s*CG|视觉小说|插画|概念艺术|摄影|写实|半写实|3D|三维|渲染|漫画|动画/,
  ]);
  const lineTerms = hasAnyStyleTerm(text, [/线稿|轮廓|边缘|线条/]);
  const renderingTerms = hasAnyStyleTerm(text, [
    /上色|厚涂|赛璐璐|水彩|油画|绘画纹理|笔触|光泽|渲染/,
  ]);
  const colorLightTerms = hasAnyStyleTerm(text, [
    /色彩|配色|颜色|光影|光线|环境光|阴影|明暗|色温/,
  ]);
  // 场景画风不必罗列线稿、上色和材质，避免把已确认的整体画法换成兜底句。
  if (kind === "scene") return commonVisualTerms && colorLightTerms;
  const characterTerms = hasAnyStyleTerm(text, [
    /面部|眼睛|发丝|头发|衣料|服装|比例|姿态|身形|五官|细节/,
  ]);
  if (!commonVisualTerms || !lineTerms || !renderingTerms || !colorLightTerms) {
    return false;
  }
  return characterTerms;
}


export function normalizeCreativeArtStyle(
  value: unknown,
  kind: "scene" | "character",
) {
  const fallback =
    kind === "scene"
      ? image2CreativeSceneStyleFallback
      : image2CreativeCharacterStyleFallback;
  const text = cleanText(value, kind === "scene" ? 1600 : 3000);
  return isUsableImage2CreativeStyle(text, kind) ? text : fallback;
}


export const statusPanelItemTypes = new Set([
  "number",
  "text",
  "list",
  "tags",
  "toggle",
]);

export const statusPanelItemGroups = new Set([
  "player",
  "character",
  "world",
  "quest",
  "custom",
]);

export const openingFirstMomentTargetTypes = new Set([
  "auto",
  "character",
  "item",
  "mechanism",
  "clue",
  "region",
]);

export const openingFirstMomentPresentations = new Set([
  "dialogue",
  "inspect",
  "event_prompt",
  "camera_only",
]);


export function normalizeCreativePlanResult(
  raw: any,
  fallbackPlan: string,
  fallbackLoops?: unknown,
) {
  const normalizedLoops = normalizeScenarioGameplayLoops(raw?.gameplayLoops);
  const normalizedFallbackLoops = normalizeScenarioGameplayLoops(fallbackLoops);
  const completedLoops: ScenarioGameplayLoop[] = [];
  const seenLoopSignatures = new Set<string>();
  for (const loop of [...normalizedLoops, ...normalizedFallbackLoops]) {
    const signature = `${loop.title}|${loop.coreAction}`.toLowerCase();
    if (seenLoopSignatures.has(signature)) continue;
    seenLoopSignatures.add(signature);
    completedLoops.push(loop);
    if (completedLoops.length >= 3) break;
  }
  return {
    planText: String(raw?.planText || raw?.plan || fallbackPlan || "").trim(),
    worldSourceMode: (["original", "fanwork", "unspecified"].includes(raw?.worldSourceMode)
      ? raw.worldSourceMode : "unspecified") as "original" | "fanwork" | "unspecified",
    worldSourceName: cleanText(raw?.worldSourceName, 160),
    title: cleanText(raw?.title, 120) || undefined,
    description: cleanText(raw?.description, 700) || undefined,
    playerIdentity: cleanText(raw?.playerIdentity, 1200) || undefined,
    startingLocation: cleanText(raw?.startingLocation, 180) || undefined,
    seedLocations: Array.isArray(raw?.seedLocations)
      ? raw.seedLocations
          .map((value: unknown) => cleanText(value, 180))
          .filter(Boolean)
          .slice(0, 8)
      : undefined,
    mainObjective: cleanText(raw?.mainObjective, 1200) || undefined,
    economyGuide: cleanText(raw?.economyGuide, 3000) || undefined,
    systemPrompt: cleanText(raw?.systemPrompt, 6000) || undefined,
    imagePrompt: normalizeCreativeArtStyle(raw?.imagePrompt, "scene"),
    worldTimeOfDay: cleanText(raw?.worldTimeOfDay, 20) || undefined,
    locationDesignGuide:
      cleanText(raw?.locationDesignGuide, 4000) || undefined,
    characterArtGuide: normalizeCreativeArtStyle(
      raw?.characterArtGuide,
      "character",
    ),
    worldSpaceStructure:
      cleanText(raw?.worldSpaceStructure, 3000) || undefined,
    worldCharacterStructure:
      cleanText(raw?.worldCharacterStructure, 3000) || undefined,
    sceneConceptPrompt:
      cleanText(raw?.sceneConceptPrompt, 1600) || undefined,
    characterConceptPrompt:
      cleanText(raw?.characterConceptPrompt, 1600) || undefined,
    characterProfiles: Array.isArray(raw?.characterProfiles)
      ? raw.characterProfiles
      : undefined,
    statusPanel:
      raw?.statusPanel && typeof raw.statusPanel === "object"
        ? raw.statusPanel
        : undefined,
    equipmentSlots: Array.isArray(raw?.equipmentSlots)
      ? raw.equipmentSlots
      : undefined,
    itemDefinitions: Array.isArray(raw?.itemDefinitions)
      ? raw.itemDefinitions
      : undefined,
    initialWorldState:
      raw?.initialWorldState && typeof raw.initialWorldState === "object"
        ? raw.initialWorldState
        : undefined,
    mapRegions: Array.isArray(raw?.mapRegions) ? raw.mapRegions : undefined,
    presetLocations: Array.isArray(raw?.presetLocations)
      ? raw.presetLocations
      : undefined,
    openingFirstMomentEvent:
      raw?.openingFirstMomentEvent &&
      typeof raw.openingFirstMomentEvent === "object"
        ? raw.openingFirstMomentEvent
        : undefined,
    recommendedRegionCount: Number.isFinite(Number(raw?.recommendedRegionCount))
      ? normalizeCreatorWorldRegionCount(raw.recommendedRegionCount)
      : undefined,
    regionCountReason: cleanText(raw?.regionCountReason, 300) || undefined,
    recommendedCharacterCount: Number.isFinite(
      Number(raw?.recommendedCharacterCount),
    )
      ? normalizeWorldCharacterCount(
          raw.recommendedCharacterCount,
          raw?.recommendedRegionCount,
        )
      : undefined,
    characterCountReason:
      cleanText(raw?.characterCountReason, 300) || undefined,
    gameplayLoops: normalizeScenarioGameplayLoops(completedLoops),
    notes: normalizeCreativeNotes(raw?.notes),
  };
}


export type WorldCardSectionEdit = {
  heading: string;
  operation: "replace" | "append";
  content: string;
};


export type WorldCardSection = {
  heading: string;
  markdownHeading: string;
  content: string;
};


export function normalizeWorldCardHeading(value: unknown) {
  return cleanText(value, 100)
    .replace(/^#+\s*/, "")
    .trim();
}


export function splitWorldCardSections(planText: string): WorldCardSection[] {
  const source = String(planText || "").trim();
  const headings = [...source.matchAll(/^(#{1,3})\s+(.+)$/gm)];
  if (headings.length === 0) return [];
  const sectionLevel = Math.min(...headings.map((match) => match[1].length));
  const sectionHeadings = headings.filter(
    (match) => match[1].length === sectionLevel,
  );
  return sectionHeadings.map((match, index) => {
    const start = (match.index || 0) + match[0].length;
    const end =
      index + 1 < sectionHeadings.length
        ? sectionHeadings[index + 1].index || source.length
        : source.length;
    return {
      heading: normalizeWorldCardHeading(match[2]),
      markdownHeading: match[1],
      content: source.slice(start, end).trim(),
    };
  });
}


export function buildWorldCardRevisionTargetPrompt(
  sections: WorldCardSection[],
  revision: unknown,
  creatorSession?: unknown,
) {
  return `
你在协助创作者修改一张世界卡。下面只有现有一级栏目名称和本次修改要求。
请判断真正需要改动哪些栏目，最多选择 4 个。不要因为一个要求提到了整个世界，就把所有栏目都选上。

现有一级栏目：
${sections.map((section) => `- ${section.heading}`).join("\n")}

创作者修改要求：
${cleanText(revision, 1800)}
${formatSharedContextForPrompt(creatorSession)}

只返回 JSON：
{
  "headings": ["完全照抄上面已有的栏目名称"]
}
`;
}


export function buildWorldCardSectionRevisionPrompt(params: {
  heading: string;
  content: string;
  revision: unknown;
  creatorSession?: unknown;
}) {
  return `
你是一名世界卡编辑。创作者只让你修改“${params.heading}”这一栏。

创作者修改要求：
${cleanText(params.revision, 1800)}
${formatSharedContextForPrompt(params.creatorSession)}

当前栏目：
${params.content || "（当前为空）"}

直接、清楚地重写这一栏，像熟悉作品资料的人在整理世界书，不写成产品说明或数据库。
- 只处理这一栏负责的内容，不顺手改玩家身份、视觉风格、其他栏目或未来故事。
- 世界卡只准备已经成立的舞台，不安排任务、调查路线、开场事件、站队和结局。
- 如果创作者要求严格遵守已有作品，只使用官方资料明确出现的名称和事实。知识丰富的人也无法从公开作品资料确认的作者私设，不能包装成原作内容。
- 如果创作者要求丰富人物或地点，就把篇幅用于彼此有区别的原作人物或地点，以及与本栏直接有关的日常事实；不要用空泛概括凑数量。
- 保留当前栏目中没有被修改要求否定的正确资料。

只返回 JSON：
{
  "content": "修改后的完整栏目正文。可以保留二级、三级 Markdown 标题，但不要重复一级栏目标题。",
  "note": "一句简短修改说明"
}
`;
}


export function applyWorldCardSectionEdits(
  planText: string,
  rawEdits: unknown,
) {
  const source = String(planText || "").trim();
  const headingMatches = [...source.matchAll(/^(#{1,3})\s+(.+)$/gm)];
  if (!source || headingMatches.length === 0 || !Array.isArray(rawEdits))
    return source;
  const sectionLevel = Math.min(
    ...headingMatches.map((match) => match[1].length),
  );
  const matches = headingMatches.filter(
    (match) => match[1].length === sectionLevel,
  );

  const sections = matches.map((match, index) => ({
    heading: normalizeWorldCardHeading(match[2]),
    markdownHeading: match[1],
    start: match.index || 0,
    end:
      index + 1 < matches.length
        ? matches[index + 1].index || source.length
        : source.length,
  }));
  const edits = new Map<string, WorldCardSectionEdit>();
  rawEdits.slice(0, 6).forEach((raw: any) => {
    const heading = normalizeWorldCardHeading(raw?.heading);
    const content = String(raw?.content || "").trim();
    if (!heading || !content) return;
    edits.set(heading, {
      heading,
      operation: raw?.operation === "append" ? "append" : "replace",
      content,
    });
  });
  if (edits.size === 0) return source;

  const prefix = source.slice(0, sections[0].start).trim();
  const rendered = sections.map((section) => {
    const original = source.slice(section.start, section.end).trim();
    const edit = edits.get(section.heading);
    if (!edit) return original;
    const repeatedHeading = edit.content.match(/^#{1,3}\s+(.+)(?:\r?\n|$)/);
    const content =
      repeatedHeading &&
      normalizeWorldCardHeading(repeatedHeading[1]) === section.heading
        ? edit.content.slice(repeatedHeading[0].length).trim()
        : edit.content.trim();
    if (edit.operation === "append") return `${original}\n\n${content}`;
    return `${section.markdownHeading} ${section.heading}\n\n${content}`;
  });
  return [prefix, ...rendered].filter(Boolean).join("\n\n").trim();
}


export function normalizeCreativeStatusPanel(raw: any) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const usedIds = new Set<string>();
  const items = Array.isArray(raw.items)
    ? raw.items
        .slice(0, 8)
        .map((item: any, index: number) => {
          const label = cleanText(item?.label || item?.name, 24);
          if (!label) return null;
          const isV2 = raw.version === 2;
          const type = isV2
            ? "number"
            : statusPanelItemTypes.has(cleanText(item?.type, 20))
              ? cleanText(item?.type, 20)
              : "text";
          const rawGroup = cleanText(item?.group, 20);
          const group =
            isV2 && ["player", "character", "world"].includes(rawGroup)
              ? rawGroup
              : statusPanelItemGroups.has(rawGroup)
                ? rawGroup
                : "player";
          let initialValue = item?.initialValue ?? item?.value ?? "";
          if (type === "number")
            initialValue = Number.isFinite(Number(initialValue))
              ? Number(initialValue)
              : 0;
          if (type === "toggle") initialValue = Boolean(initialValue);
          if (
            (type === "list" || type === "tags") &&
            !Array.isArray(initialValue)
          ) {
            initialValue = String(initialValue || "")
              .split(/[、,\n]/)
              .map((part) => part.trim())
              .filter(Boolean)
              .slice(0, 12);
          }
          return {
            id: createSafeId(item?.id || label, "status", index, usedIds),
            label,
            type,
            group,
            initialValue,
            min:
              type === "number" && Number.isFinite(Number(item?.min))
                ? Number(item.min)
                : undefined,
            max:
              type === "number" && Number.isFinite(Number(item?.max))
                ? Number(item.max)
                : undefined,
            step:
              type === "number" && Number.isFinite(Number(item?.step))
                ? Math.max(0.01, Math.abs(Number(item.step)))
                : type === "number"
                  ? 1
                  : undefined,
            bands:
              type === "number" && Array.isArray(item?.bands)
                ? item.bands
                    .map((band: any) => ({
                      min: Number(band?.min),
                      max: Number(band?.max),
                      label: cleanText(band?.label, 24),
                      meaning: cleanText(band?.meaning, 180) || undefined,
                    }))
                    .filter(
                      (band: any) =>
                        Number.isFinite(band.min) &&
                        Number.isFinite(band.max) &&
                        band.label,
                    )
                    .slice(0, 12)
                : undefined,
            visible: item?.visible !== false,
            aiWritable: item?.aiWritable !== false,
            description: cleanText(item?.description, 180),
          };
        })
        .filter(Boolean)
    : [];
  if (items.length === 0) return undefined;
  return {
    version: raw.version === 2 ? 2 : undefined,
    enabled: raw.enabled !== false,
    title: cleanText(raw.title || "状态栏", 18) || "状态栏",
    autoGenerated: raw.autoGenerated === true,
    items,
  };
}


export function normalizeCreativeWorldState(raw: any) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const now = Date.now();
  const rawMoney =
    raw.money && typeof raw.money === "object"
      ? raw.money
      : { amount: raw.money };
  const moneyAmount = Number(
    rawMoney?.amount ?? rawMoney?.quantity ?? rawMoney?.value,
  );
  return {
    money: {
      amount: Number.isFinite(moneyAmount)
        ? Math.max(0, Math.min(999999, Math.floor(moneyAmount)))
        : 20,
      currencyName:
        cleanText(rawMoney?.currencyName || rawMoney?.name || "钱", 30) || "钱",
      updatedAt: Number.isFinite(Number(rawMoney?.updatedAt))
        ? Number(rawMoney.updatedAt)
        : now,
    },
    inventory: Array.isArray(raw.inventory)
      ? raw.inventory
          .slice(0, 12)
          .map((item: any, index: number) => ({
            id: cleanText(item?.id, 80) || `item_${index + 1}`,
            definitionId: cleanText(item?.definitionId, 80) || undefined,
            name: cleanText(item?.name || item?.title, 80),
            type: cleanText(item?.type || item?.itemType, 30) || "common",
            quantity: Number.isFinite(Number(item?.quantity))
              ? Math.max(0, Math.floor(Number(item.quantity)))
              : 1,
            description: cleanText(item?.description, 500),
            source: cleanText(item?.source, 120),
            usable: typeof item?.usable === "boolean" ? item.usable : undefined,
            updatedAt: Number.isFinite(Number(item?.updatedAt))
              ? Number(item.updatedAt)
              : now,
          }))
          .filter((item: any) => item.name)
      : [],
    quests: Array.isArray(raw.quests)
      ? raw.quests
          .slice(0, 12)
          .map((quest: any, index: number) => ({
            id: cleanText(quest?.id, 80) || `quest_${index + 1}`,
            title: cleanText(quest?.title || quest?.name, 100),
            description: cleanText(quest?.description || quest?.content, 700),
            status: cleanText(quest?.status, 30) || "active",
            kind:
              quest?.kind === "main" ||
              quest?.questKind === "main" ||
              ["quest_main", "quest_main_objective"].includes(
                cleanText(quest?.id, 80),
              )
                ? "main"
                : quest?.kind === "side" || quest?.questKind === "side"
                  ? "side"
                  : undefined,
            progress: cleanText(quest?.progress, 500),
            requirements: Array.isArray(quest?.requirements)
              ? quest.requirements
                  .map((item: any) => cleanText(item, 100))
                  .filter(Boolean)
                  .slice(0, 12)
              : [],
            rewards: Array.isArray(quest?.rewards)
              ? quest.rewards
                  .map((item: any) => cleanText(item, 100))
                  .filter(Boolean)
                  .slice(0, 12)
              : [],
            relatedLocationKeys: Array.isArray(quest?.relatedLocationKeys)
              ? quest.relatedLocationKeys
                  .map((item: any) => cleanText(item, 120))
                  .filter(Boolean)
                  .slice(0, 12)
              : [],
            relatedCharacterIds: Array.isArray(quest?.relatedCharacterIds)
              ? quest.relatedCharacterIds
                  .map((item: any) => cleanText(item, 120))
                  .filter(Boolean)
                  .slice(0, 12)
              : [],
            settlementRule:
              normalizeGameplayRule(
                quest?.settlementRule,
                `quest:${cleanText(quest?.id, 80) || `quest_${index + 1}`}`,
              ) || undefined,
            updatedAt: Number.isFinite(Number(quest?.updatedAt))
              ? Number(quest.updatedAt)
              : now,
          }))
          .filter((quest: any) => quest.title)
      : [],
    clues: Array.isArray(raw.clues)
      ? raw.clues
          .slice(0, 16)
          .map((clue: any, index: number) => ({
            id: cleanText(clue?.id, 80) || `clue_${index + 1}`,
            title: cleanText(clue?.title || clue?.name, 100),
            content: cleanText(clue?.content || clue?.description, 900),
            importance: cleanText(clue?.importance, 30) || "normal",
            discoveredAt: Number.isFinite(Number(clue?.discoveredAt))
              ? Number(clue.discoveredAt)
              : now,
            isNew: clue?.isNew === true,
          }))
          .filter((clue: any) => clue.title || clue.content)
      : [],
    equipment:
      raw.equipment &&
      typeof raw.equipment === "object" &&
      !Array.isArray(raw.equipment)
        ? Object.fromEntries(
            Object.entries(raw.equipment)
              .map(([slotId, itemId]) => [
                cleanText(slotId, 80),
                cleanText(itemId, 80),
              ])
              .filter(([slotId, itemId]) => slotId && itemId)
              .slice(0, 12),
          )
        : {},
  };
}


export function normalizeCreativeOpeningFirstMomentEvent(raw: any) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const lines = Array.isArray(raw.lines)
    ? raw.lines
        .map((line: any) => cleanText(line, 180))
        .filter(Boolean)
        .slice(0, 6)
    : cleanText(raw.line, 600)
        .split(/\n+/)
        .map((line) => cleanText(line, 180))
        .filter(Boolean)
        .slice(0, 6);
  const targetType = openingFirstMomentTargetTypes.has(
    cleanText(raw.targetType, 30),
  )
    ? cleanText(raw.targetType, 30)
    : "auto";
  const presentation = openingFirstMomentPresentations.has(
    cleanText(raw.presentation, 30),
  )
    ? cleanText(raw.presentation, 30)
    : targetType === "character"
      ? "dialogue"
      : "event_prompt";
  return {
    enabled: raw.enabled !== false && lines.length > 0,
    targetType,
    targetProfileId: cleanText(raw.targetProfileId, 80) || undefined,
    targetName: cleanText(raw.targetName, 80) || undefined,
    title: cleanText(raw.title, 80) || "开局事件",
    line: lines.join("\n"),
    lines,
    presentation,
    delayMs: Number.isFinite(Number(raw.delayMs))
      ? Math.max(0, Math.min(5000, Number(raw.delayMs)))
      : 800,
    waitForPlayerStart: raw.waitForPlayerStart !== false,
  };
}


export function normalizeCreativeApplyResult(
  raw: any,
  regionCount?: unknown,
  worldSize?: unknown,
) {
  const size = getWorldRegionPlan(regionCount, worldSize);
  const notes = normalizeCreativeNotes(raw?.notes);
  const locationSource = Array.isArray(raw?.presetLocations)
    ? raw.presetLocations
    : Array.isArray(raw?.locations)
      ? raw.locations
      : [];
  const regionSource = Array.isArray(raw?.mapRegions)
    ? raw.mapRegions
    : Array.isArray(raw?.regions)
      ? raw.regions
      : [];
  const keptRegions = regionSource.slice(0, size.regionCount);
  const keptRegionIds = new Set(
    keptRegions.map((region: any) => cleanText(region?.id, 80)).filter(Boolean),
  );
  const keptLocations = locationSource
    .filter((location: any) => {
      if (keptRegionIds.size === 0) return true;
      const regionId = cleanText(location?.regionId, 80);
      return !regionId || keptRegionIds.has(regionId);
    })
    .slice(0, 200);
  const mapResult =
    keptLocations.length > 0 || keptRegions.length > 0
      ? normalizeMapBlueprintDraft({
          regions: keptRegions,
          locations: keptLocations,
          notes,
        })
      : { regions: undefined, locations: undefined };
  const statusPanel = normalizeCreativeStatusPanel(raw?.statusPanel);
  const characterStatusIds = new Set<string>(
    (statusPanel?.items || [])
      .filter(
        (item: any) => item.group === "character" && item.type === "number",
      )
      .map((item: any) => item.id),
  );
  const playerStatusIds = new Set<string>(
    (statusPanel?.items || [])
      .filter((item: any) => item.group === "player" && item.type === "number")
      .map((item: any) => item.id),
  );
  const equipmentSlots = normalizeScenarioEquipmentSlots(raw?.equipmentSlots);
  const itemDefinitions = Array.isArray(raw?.itemDefinitions)
    ? normalizeScenarioItemDefinitions(raw.itemDefinitions, {
        equipmentSlots: equipmentSlots || [],
        playerStatusIds,
      })
    : undefined;
  const characterProfiles = normalizeCreativeCharacterProfiles(
    raw?.characterProfiles,
    characterStatusIds,
  );
  const presetLocations = Array.isArray(mapResult.locations)
    ? ensureCharacterLocationAssignments(mapResult.locations, characterProfiles)
    : mapResult.locations;
  return {
    planText: cleanText(raw?.planText, 16000) || undefined,
    title: cleanText(raw?.title, 80) || undefined,
    description: cleanText(raw?.description, 3000) || undefined,
    playerIdentity: cleanText(raw?.playerIdentity, 700) || undefined,
    startingLocation: cleanText(raw?.startingLocation, 120) || undefined,
    seedLocations: Array.isArray(raw?.seedLocations)
      ? raw.seedLocations
          .map((item: any) => cleanText(item, 120))
          .filter(Boolean)
          .slice(0, 30)
      : undefined,
    mainObjective: cleanText(raw?.mainObjective, 700) || undefined,
    economyGuide: cleanText(raw?.economyGuide, 3000) || undefined,
    systemPrompt: cleanText(raw?.systemPrompt, 8000) || undefined,
    imagePrompt: normalizeCreativeArtStyle(raw?.imagePrompt, "scene"),
    worldTimeOfDay: cleanText(raw?.worldTimeOfDay, 20) || undefined,
    locationDesignGuide: cleanText(raw?.locationDesignGuide, 4000) || undefined,
    characterArtGuide: normalizeCreativeArtStyle(
      raw?.characterArtGuide,
      "character",
    ),
    worldSpaceStructure:
      cleanText(raw?.worldSpaceStructure, 3000) || undefined,
    worldCharacterStructure:
      cleanText(raw?.worldCharacterStructure, 3000) || undefined,
    characterProfiles,
    statusPanel,
    equipmentSlots,
    itemDefinitions,
    initialWorldState: normalizeCreativeWorldState(
      raw?.initialWorldState || raw?.worldState,
    ),
    mapRegions: mapResult.regions,
    presetLocations,
    openingFirstMomentEvent: normalizeCreativeOpeningFirstMomentEvent(
      raw?.openingFirstMomentEvent,
    ),
    notes,
  };
}


export function summarizeCurrentScenarioForCreative(currentScenario: any) {
  const characterSummary = summarizeCharacterProfiles(
    currentScenario?.characterProfiles,
    12,
  );
  const locationSummary = summarizeExistingLocations(
    currentScenario?.presetLocations,
    24,
  );
  const regionSummary = summarizeExistingRegions(
    currentScenario?.mapRegions,
    24,
  );
  return `
玩家身份：${cleanText(currentScenario?.playerIdentity, 700) || "无"}
玩家目标：${cleanText(currentScenario?.mainObjective, 700) || "无"}
世界设定：${cleanText(currentScenario?.systemPrompt, 2200) || "无"}
空间与地图层级概括：${cleanText(currentScenario?.creativeBrief?.worldSpaceStructure, 1800) || "无"}
人物构成概括：${cleanText(currentScenario?.creativeBrief?.worldCharacterStructure, 1800) || "无"}
全卡美术：${cleanText(currentScenario?.imagePrompt, 1200) || "无"}
世界统一时刻：${cleanText(currentScenario?.worldTimeOfDay, 20) || "未定"}
地点设计规范：${cleanText(currentScenario?.locationDesignGuide, 1200) || "无"}
人物美术规则：${cleanText(currentScenario?.characterArtGuide, 1000) || "无"}
已有角色：${characterSummary || "无"}
已有区域：${regionSummary || "无"}
已有地点：${locationSummary || "无"}
`.trim();
}


export function buildFallbackCreativePlan(
  title: any,
  description: any,
  wish: any,
  regionCount?: unknown,
  worldSize?: unknown,
) {
  const cleanTitle = cleanText(title, 80) || "未命名世界";
  const cleanDescription =
    cleanText(description, 500) || "创作者还没有写清楚世界简介。";
  const cleanWish = cleanText(wish, 1200) || cleanDescription;
  const size = getWorldRegionPlan(regionCount, worldSize);
  return [
    `# ${cleanTitle}：世界卡设定草稿`,
    "",
    "## 世界身份与题材",
    cleanWish,
    "",
    "## 世界背景",
    cleanDescription,
    "",
    "## 玩家身份",
    "玩家以这个世界中的一名普通参与者身份生活、探索并与人物来往。",
    "",
    "## 空间结构概览",
    "世界先按地图空间、区域、地点和可进入场景逐层展开。地图空间承载地表、地下、上空或其他彼此有边界的空间层；区域是其中具有独立环境和生活作用的大尺度空间；具体地点和场景留到后续规划。",
    "",
    "## 人物构成概览",
    "人物先按居民、组织成员、特殊存在和流动角色等类型理解，正式人物名单与活动地点由后续步骤继续确定。",
    "",
    "## 世界规模",
    `完整世界暂按 ${size.regionCount} 个区域规划。人物、地点和关系由后续步骤继续补充。`,
  ].join("\n");
}


export function buildFallbackCreativeGameplayLoops(): ScenarioGameplayLoop[] {
  return [
    {
      id: "relationship_response",
      title: "关系与回应",
      coreAction: "点击人物或现场对象并作出回应，观察对方如何改变立场。",
      progress: "少量主角状态、共享关系数值和世界局势按有效互动逐步变化。",
      feedback: "人物态度、可用信息、现场事件和后续可互动对象随数值区间改变。",
      motivation: "为了得到新的回应、关系结果或人物协助，继续寻找下一次互动。",
    },
    {
      id: "risk_and_reward",
      title: "风险与收获",
      coreAction:
        "在场景中选择要接触、使用或避开的对象，并承担这次选择的代价。",
      progress:
        "主角资源与世界风险以小步数增减，物品只作用于已经定义的主角数值。",
      feedback: "环境危险、可获得资源、人物反应和新机会根据当前区间发生变化。",
      motivation: "利用刚获得的资源或安全窗口，尝试更有价值也更危险的互动。",
    },
    {
      id: "discovery_and_unlock",
      title: "发现与解锁",
      coreAction: "调查人物、物品和地点中的线索，再决定下一处值得进入的区域。",
      progress: "调查进展、关键人物关系和世界压力通过有效发现逐步变化。",
      feedback: "新地点、线索解释、人物行动和世界异动根据进展持续显现。",
      motivation: "用新信息打开下一批可互动对象，并验证此前发现是否可靠。",
    },
  ];
}


export const defaultCustomScenarioTexts = {
  description:
    "写下世界设定、玩法核心或参考画风，再补充玩家身份，并用地图蓝图设计开局地点和自带地点。",
  playerIdentity:
    "你是这个世界中的探索者，拥有进入未知区域并记录异常地点的理由。",
  startingLocation: "故事开始的地点",
  mainObjective: "弄清当前地点的结构，找到值得继续深入的方向。",
  systemPrompt: "在这里输入世界观设定、叙事风格、角色关系和探索规则。",
  seedLocations: ["附近通路", "临时安全点", "未知区域"],
};


export function isDefaultCustomText(
  value: any,
  key: keyof typeof defaultCustomScenarioTexts,
) {
  const expected = defaultCustomScenarioTexts[key];
  if (Array.isArray(expected)) {
    const source = Array.isArray(value)
      ? value
      : String(value || "")
          .split(/\r?\n/)
          .map((item) => item.trim())
          .filter(Boolean);
    return (
      source.length === expected.length &&
      source.every((item, index) => item === expected[index])
    );
  }
  return cleanText(value, 1200) === expected;
}


export function keepNonDefaultText(
  value: any,
  key: keyof typeof defaultCustomScenarioTexts,
  maxLength = 1000,
) {
  if (!value || isDefaultCustomText(value, key)) return "";
  return cleanText(value, maxLength);
}


export function hasManualStatusPanel(panel: any) {
  return Boolean(
    panel &&
    typeof panel === "object" &&
    Array.isArray(panel.items) &&
    panel.items.length > 0 &&
    panel.autoGenerated !== true,
  );
}


export function hasManualPresetLocations(locations: any, currentScenario?: any) {
  if (!Array.isArray(locations) || locations.length === 0) return false;
  const expectedAutoNames = new Set([
    "故事开始的地点",
    "附近通路",
    "临时安全点",
    "未知区域",
  ]);
  const startingLocation = cleanText(currentScenario?.startingLocation, 120);
  if (startingLocation) expectedAutoNames.add(startingLocation);
  if (Array.isArray(currentScenario?.seedLocations)) {
    currentScenario.seedLocations.forEach((name: any) => {
      const cleaned = cleanText(name, 120);
      if (cleaned) expectedAutoNames.add(cleaned);
    });
  }
  const expectedAutoCount = Math.max(4, expectedAutoNames.size);
  const looksLikeDefaultAutoLocation = (location: any, index: number) => {
    const id = cleanText(location?.id, 80);
    const name = cleanText(location?.name, 120);
    const isDerivedId =
      id === "auto_start" ||
      id.startsWith("auto_location_") ||
      id === `card_location_${index + 1}` ||
      id === `preset_location_${index + 1}`;
    if (
      isDerivedId &&
      (expectedAutoNames.has(name) || locations.length <= expectedAutoCount)
    ) {
      return true;
    }
    const description = cleanText(location?.description, 240);
    const hint = cleanText(location?.navigationHint, 240);
    return (
      (id.startsWith("card_location_") || id.startsWith("preset_location_")) &&
      (description.includes("世界卡自动派生的开局地点") ||
        description.includes("世界卡自带地点种子") ||
        hint.includes("开局画面应能看出至少一个继续探索的方向") ||
        hint.includes("如果相邻场景通往"))
    );
  };
  const allAutoIdsOrDefaultNames = locations.every((location: any) => {
    return looksLikeDefaultAutoLocation(location, locations.indexOf(location));
  });
  if (allAutoIdsOrDefaultNames) return false;
  return locations.some((location: any, index: number) => {
    const name = cleanText(location?.name, 120);
    if (looksLikeDefaultAutoLocation(location, index)) return false;
    return Boolean(name && cleanText(location?.description, 240));
  });
}


export function hasManualMapRegions(
  regions: any,
  locations: any,
  currentScenario?: any,
) {
  if (!Array.isArray(regions) || regions.length === 0) return false;
  if (!hasManualPresetLocations(locations, currentScenario)) return false;
  return regions.some((region: any) => {
    const id = cleanText(region?.id, 80);
    if (id === "default_region") return false;
    return cleanText(region?.name, 120) && cleanText(region?.description, 240);
  });
}


export function getFallbackCreativeBrief(params: {
  title: any;
  description: any;
  wish: any;
  planText: string;
}) {
  const title = cleanText(params.title, 80) || "未命名世界卡";
  const wish = cleanText(params.wish, 1200);
  const description = cleanText(params.description, 700);
  const planText = String(params.planText || "").trim();
  const source = wish || description || cleanText(planText, 1200) || title;
  const shortSource = cleanText(source, 260);
  return {
    title,
    source,
    shortSource,
    description:
      wish || (description && !isDefaultCustomText(description, "description"))
        ? shortSource
        : "由创作者愿望整理出的第一版可玩世界卡草稿。",
    planText:
      planText ||
      buildFallbackCreativePlan(
        title,
        description,
        wish || "创作者还没有写下明确愿望。",
      ),
  };
}


export function hasManualCharacterProfiles(profiles: any) {
  return Boolean(
    Array.isArray(profiles) &&
    profiles.some(
      (profile: any) =>
        cleanText(profile?.name, 80) &&
        (cleanText(profile?.description || profile?.summary, 200) ||
          cleanText(profile?.role, 120) ||
          (Array.isArray(profile?.referenceImages) &&
            profile.referenceImages.length > 0) ||
          (Array.isArray(profile?.portraitVariants) &&
            profile.portraitVariants.length > 0)),
    ),
  );
}


export function buildFallbackCreativeCharacters(
  brief: ReturnType<typeof getFallbackCreativeBrief>,
) {
  const worldHook = brief.shortSource || brief.title;
  return [
    {
      id: "character_witness",
      name: "见证者",
      aliases: "最先回应玩家的人",
      role: "开局引导者 / 现场知情者",
      description: `这个角色负责把玩家拉进第一场互动：他或她不解释全部背景，只提出一个必须立刻回应的问题，并把玩家引向${worldHook}的第一条线索。`,
      appearance:
        "外观应明显属于这个世界的日常生活系统，身上有使用痕迹、身份工具或临时改造物。",
      personality:
        "谨慎、观察力强，不会一次说完真相，会根据玩家回答决定信任或保留。",
      speakingStyle: "短句、具体、带一点试探；少讲背景，多问玩家此刻要怎么做。",
      presenceRules: "适合出现在开局地点、安全点或第一次关键线索附近。",
      appearanceRules:
        "生成角色设计时保留可识别轮廓、职业工具和生活痕迹，不要做成泛用头像。",
    },
    {
      id: "character_keeper",
      name: "保管人",
      aliases: "资源掌握者",
      role: "资源、通行条件或代价的管理者",
      description:
        "这个角色掌握玩家继续探索所需的一种资源、许可、情报或交换条件；他会让玩家感到世界不是免费开放的。",
      appearance: "衣物或装备上应能看出长期管理、修理、记录或交易的痕迹。",
      personality: "务实、精明，愿意交易，但讨厌空话。",
      speakingStyle: "说话像在清点账目或核对条件，会把选择讲成代价。",
      presenceRules: "适合出现在生活区、服务点、市场、门禁、仓库或交通节点。",
      appearanceRules: "人物设计要有明确职业功能，携带的工具要像真的会被使用。",
    },
    {
      id: "character_rival",
      name: "逆行者",
      aliases: "竞争者 / 阻碍者",
      role: "与玩家目标部分冲突的人",
      description:
        "这个角色不是单纯敌人，而是用另一套逻辑追求同一批线索或资源；他能制造风险，也能在特定回答下变成临时盟友。",
      appearance: "应有快速行动、隐藏携带、临时防护或危险作业的视觉特征。",
      personality: "警觉、直接、带有压迫感；看重行动结果。",
      speakingStyle: "句子短，喜欢反问，会逼玩家表态。",
      presenceRules: "适合出现在风险区、争夺点、临界通路或重要目标附近。",
      appearanceRules: "避免纯反派符号，外观要能解释其行动方式和生存方式。",
    },
    {
      id: "character_archivist",
      name: "记录者",
      aliases: "解释世界规则的人",
      role: "线索整理者 / 世界规则翻译者",
      description:
        "这个角色负责把玩家发现的碎片变成可理解的世界记录，但他自己的记录并不完整，玩家的选择会改变他如何解释局面。",
      appearance:
        "携带记录、标注、观测或保存信息的工具，整体气质应贴合世界的知识系统。",
      personality: "克制、好奇、容易被新证据打动。",
      speakingStyle: "会引用记录编号、旧传闻或观察结论，但会承认不确定。",
      presenceRules:
        "适合出现在档案点、观测点、旧设施、学校、祭祀空间或任何解释世界规则的地点。",
      appearanceRules:
        "设计重点是信息工具和身份痕迹，不要只靠文字标签说明职业。",
    },
    {
      id: "character_local",
      name: "当地居民",
      aliases: "日常生活的参与者",
      role: "把世界过成日常的人",
      description:
        "这个角色不负责解释设定，而是有自己的住处、关系和当天要做的事；玩家通过与其相处看见这个世界平常怎样生活。",
      appearance:
        "衣着、随身物和使用痕迹应来自当前世界的日常生活，不使用通用职业制服。",
      personality: "有自己的偏好和麻烦，不会为了给玩家信息而停下全部生活。",
      speakingStyle: "说话自然，先回应眼前的人和事，不主动背诵世界背景。",
      presenceRules: "适合出现在住处、工作地点或经常来往的公共空间。",
      appearanceRules: "让身份通过真实穿着和生活痕迹成立，不靠标签文字。",
    },
  ];
}


export function buildFallbackCreativeMap(params: {
  brief: ReturnType<typeof getFallbackCreativeBrief>;
  startingLocation: string;
  nearbyLocation: string;
  eventLocation: string;
  goalLocation: string;
}) {
  const {
    brief,
    startingLocation,
    nearbyLocation,
    eventLocation,
    goalLocation,
  } = params;
  const sourceHint = brief.shortSource || brief.title;
  const regions = [
    {
      id: "region_entry",
      name: "开局区域",
      description:
        "玩家第一次醒来、抵达或被卷入事件的地方；负责开局演出、基础观察和第一轮选择。",
      visualGuide: `这一片要让玩家一眼明白自己已经进入“${sourceHint}”的局面：有生活痕迹、方向线索和一个主动引起注意的对象。`,
      type: "start_area",
      plannedLocationCount: 5,
      floorLabel: "起点层",
      order: 0,
      zMin: 0,
      zMax: 0,
    },
    {
      id: "region_life",
      name: "生活与交换区",
      description: "承载普通居民、交易、补给、传闻和第一批可谈判关系的区域。",
      visualGuide:
        "材料和布置要更有人使用过的痕迹；摊位、工作台、临时住处、告示或公共设施可以成为互动焦点。",
      type: "market",
      plannedLocationCount: 5,
      floorLabel: "生活层",
      order: 1,
      zMin: 1,
      zMax: 1,
    },
    {
      id: "region_risk",
      name: "风险边界区",
      description: "玩家开始付出代价、遭遇阻碍、验证规则和获得奖励的区域。",
      visualGuide:
        "这一片要更紧张：损坏、封锁、警戒、异常痕迹或危险环境要能被画面读出来。",
      type: "danger",
      plannedLocationCount: 5,
      floorLabel: "边界层",
      order: 2,
      zMin: 2,
      zMax: 2,
    },
    {
      id: "region_goal",
      name: "深层目标区",
      description: "第一版纵切片的短期目标、重要发现和下一阶段悬念所在。",
      visualGuide:
        "空间应更有仪式感或终点感；让玩家觉得前面等待的生成时间换来了真正的新信息。",
      type: "landmark",
      plannedLocationCount: 5,
      floorLabel: "深层",
      order: 3,
      zMin: 3,
      zMax: 3,
    },
  ];
  const locations = [
    {
      id: "location_start",
      name: startingLocation,
      description:
        "玩家醒来、抵达或恢复行动能力的第一现场；画面中必须有一个能主动引起注意的对象。",
      regionId: "region_entry",
      role: "start",
      x: 0,
      y: 0,
      z: 0,
      floorLabel: "起点层",
      openingMode: "natural_panorama",
      openingPriority: "core",
      interactionFocus: "开局演出对象、第一句询问、玩家当前处境。",
      navigationHint:
        "至少能看见一条通往临近区域的门、路、坡道、通道或明显入口。",
      connections: ["location_threshold", "location_witness"],
    },
    {
      id: "location_threshold",
      name: nearbyLocation,
      description:
        "紧邻开局现场的过渡点；玩家第一次离开起点后，应得到短期反馈或方向选择。",
      regionId: "region_entry",
      role: "transit",
      x: 1.4,
      y: -0.3,
      z: 0,
      floorLabel: "起点层",
      openingMode: "natural_panorama",
      openingPriority: "nearby",
      interactionFocus:
        "让玩家确认自己不是困在单一房间，而是在一个可继续扩展的世界里。",
      navigationHint: "画面要清楚露出返回开局现场和通往生活区的路线。",
      connections: [
        "location_start",
        "location_notice",
        "location_market_gate",
      ],
    },
    {
      id: "location_witness",
      name: "见证者停留处",
      description:
        "第一个核心人物暂时停留的位置；适合出现一段带奖惩判断的短对话。",
      regionId: "region_entry",
      role: "safe",
      x: -1.1,
      y: 0.55,
      z: 0,
      floorLabel: "起点层",
      openingMode: "natural_panorama",
      openingPriority: "nearby",
      interactionFocus: "见证者可以根据玩家回答调整信任，并给出第一条线索。",
      navigationHint:
        "应能回到开局现场，也能看见一个通往记录或线索区域的方向。",
      connections: ["location_start", "location_record_nook"],
    },
    {
      id: "location_notice",
      name: "公共提示点",
      description:
        "环境自己向玩家解释规则的地方；可以是告示、终端、祭具、广播、墙面记录或其他通用信息载体。",
      regionId: "region_entry",
      role: "landmark",
      x: 0.45,
      y: 1.25,
      z: 0,
      floorLabel: "起点层",
      openingMode: "natural_panorama",
      openingPriority: "nearby",
      interactionFocus: "通过可观察物件提示第一条世界规则，而不是旁白解释。",
      navigationHint: "与过渡点、服务前台和记录角相连。",
      connections: [
        "location_threshold",
        "location_service_counter",
        "location_record_nook",
      ],
    },
    {
      id: "location_record_nook",
      name: "临时记录角",
      description:
        "玩家可以把碎片线索整理成世界记录的地方；适合让记录者或资料载体出现。",
      regionId: "region_entry",
      role: "service",
      x: -0.9,
      y: 1.35,
      z: 0,
      floorLabel: "起点层",
      openingMode: "natural_panorama",
      openingPriority: "nearby",
      interactionFocus: "把开局获得的信息转成可追踪任务、线索或状态栏变化。",
      navigationHint: "连接见证者停留处和公共提示点。",
      connections: ["location_witness", "location_notice", "location_archive"],
    },
    {
      id: "location_market_gate",
      name: "交换区入口",
      description:
        "进入生活与交换区的门槛；这里应能看出资源、秩序或许可的存在。",
      regionId: "region_life",
      role: "transit",
      x: 2.55,
      y: -0.3,
      z: 1,
      floorLabel: "生活层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus: "玩家第一次意识到继续探索需要条件、交易或代价。",
      navigationHint: "连接起点过渡点、保管人柜台和人群聚集处。",
      connections: [
        "location_threshold",
        "location_keeper_counter",
        "location_crowd_spot",
      ],
    },
    {
      id: "location_keeper_counter",
      name: "保管人柜台",
      description:
        "资源或通行条件被管理的地点；玩家可以通过回答、交换或承诺获得帮助。",
      regionId: "region_life",
      role: "service",
      x: 3.55,
      y: 0.45,
      z: 1,
      floorLabel: "生活层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "保管人提出条件，玩家回答后可能改变资源、信任或通行状态。",
      navigationHint: "柜台附近要有明显去往交换区入口和工作台的路线。",
      connections: ["location_market_gate", "location_workbench"],
    },
    {
      id: "location_crowd_spot",
      name: "人群聚集处",
      description: "传闻、冲突和误导信息混杂的位置；适合出现轻量观察热点。",
      regionId: "region_life",
      role: "market",
      x: 2.8,
      y: 1.35,
      z: 1,
      floorLabel: "生活层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus: "让玩家感到世界里有其他人在生活，而不是只围着主角转。",
      navigationHint: "连接交换区入口、旧工作台和风险边界。",
      connections: [
        "location_market_gate",
        "location_workbench",
        "location_warning_line",
      ],
    },
    {
      id: "location_workbench",
      name: "旧工作台",
      description:
        "可以发现工具、修理痕迹或可交换物的地点；适合提供小奖励或制作线索。",
      regionId: "region_life",
      role: "service",
      x: 4.0,
      y: 1.35,
      z: 1,
      floorLabel: "生活层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "根据玩家是否细看或是否请求帮助，给出物品、资源或状态变化。",
      navigationHint: "连接保管人柜台、人群聚集处和警戒边界。",
      connections: [
        "location_keeper_counter",
        "location_crowd_spot",
        "location_social_relay",
        "location_warning_line",
      ],
    },
    {
      id: "location_social_relay",
      name: "流言中继处",
      description:
        "生活区里消息被转述、篡改或交换的地点；适合让玩家听到互相矛盾的线索。",
      regionId: "region_life",
      role: "market",
      x: 4.35,
      y: 0.75,
      z: 1,
      floorLabel: "生活层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "玩家可以选择相信、追问或质疑传闻，并影响某个角色的态度或线索可信度。",
      navigationHint: "连接旧工作台、保管人柜台和警戒边界。",
      connections: [
        "location_workbench",
        "location_keeper_counter",
        "location_warning_line",
      ],
    },
    {
      id: "location_warning_line",
      name: eventLocation,
      description:
        "生活区与风险区之间的分界；应有封锁、警告、异常痕迹或明显危险来源。",
      regionId: "region_risk",
      role: "danger",
      x: 2.85,
      y: 2.45,
      z: 2,
      floorLabel: "边界层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "玩家选择谨慎、冒险、询问或绕行时，应影响安全、信任或线索。",
      navigationHint: "连接人群聚集处、旧工作台和风险通道。",
      connections: [
        "location_crowd_spot",
        "location_workbench",
        "location_risk_passage",
      ],
    },
    {
      id: "location_risk_passage",
      name: "风险通道",
      description:
        "真正进入危险的通路；路线、噪声、损坏或异常变化要成为画面重点。",
      regionId: "region_risk",
      role: "transit",
      x: 3.65,
      y: 3.2,
      z: 2,
      floorLabel: "边界层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus: "让玩家判断是否继续深入，或者寻找替代路线。",
      navigationHint:
        "通道要能看出回到警戒边界、进入争夺点和去往观测点的方向。",
      connections: [
        "location_warning_line",
        "location_contested_point",
        "location_detour_lock",
        "location_observation",
      ],
    },
    {
      id: "location_detour_lock",
      name: "绕行锁点",
      description:
        "一处看似可以绕开危险的锁闭节点；玩家需要判断它是捷径、陷阱还是需要条件的门槛。",
      regionId: "region_risk",
      role: "danger",
      x: 3.25,
      y: 4.0,
      z: 2,
      floorLabel: "边界层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "适合触发一次选择：花费资源打开、寻找别人帮忙、放弃绕行或强行通过。",
      navigationHint: "连接风险通道、物资残留点和观测点。",
      connections: [
        "location_risk_passage",
        "location_supply_remain",
        "location_observation",
      ],
    },
    {
      id: "location_contested_point",
      name: "争夺点",
      description:
        "逆行者或竞争势力可能出现的地点；玩家会感到自己的目标并不只属于自己。",
      regionId: "region_risk",
      role: "danger",
      x: 4.45,
      y: 2.65,
      z: 2,
      floorLabel: "边界层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "逆行者可以逼玩家表态；回答可能导致冲突、临时合作或损失。",
      navigationHint: "连接风险通道、物资残留点和深层入口。",
      connections: [
        "location_risk_passage",
        "location_supply_remain",
        "location_deep_gate",
      ],
    },
    {
      id: "location_supply_remain",
      name: "物资残留点",
      description: "危险区里能提供奖励的小地点；奖励应与风险互相绑定。",
      regionId: "region_risk",
      role: "safe",
      x: 4.85,
      y: 3.55,
      z: 2,
      floorLabel: "边界层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "玩家可以得到物品、线索或临时安全，但可能暴露位置或欠下人情。",
      navigationHint: "连接争夺点和观测点。",
      connections: ["location_contested_point", "location_observation"],
    },
    {
      id: "location_observation",
      name: "观测点",
      description:
        "能看到更大世界结构或下一阶段目标的地点；适合给玩家建立期待。",
      regionId: "region_goal",
      role: "landmark",
      x: 3.7,
      y: 4.35,
      z: 3,
      floorLabel: "深层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus: "从这里看到的东西，应让玩家产生继续创造新地点的冲动。",
      navigationHint: "连接风险通道、物资残留点和深层入口。",
      connections: [
        "location_risk_passage",
        "location_supply_remain",
        "location_detour_lock",
        "location_deep_gate",
        "location_consequence_chamber",
      ],
    },
    {
      id: "location_deep_gate",
      name: goalLocation,
      description:
        "第一版纵切片的短期目标门槛；玩家在这里获得关键理解，但也看见更大的未知。",
      regionId: "region_goal",
      role: "goal",
      x: 5.15,
      y: 4.35,
      z: 3,
      floorLabel: "深层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus: "这里应结算前面选择的一个后果，并给出下一阶段悬念。",
      navigationHint: "连接争夺点、观测点和核心线索处。",
      connections: [
        "location_contested_point",
        "location_observation",
        "location_consequence_chamber",
        "location_core_clue",
      ],
    },
    {
      id: "location_consequence_chamber",
      name: "后果回响处",
      description:
        "玩家此前选择在这里留下可见后果；画面应让奖励、损失、信任或警戒状态被环境读出来。",
      regionId: "region_goal",
      role: "landmark",
      x: 5.65,
      y: 4.25,
      z: 3,
      floorLabel: "深层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "把玩家在前面互动中的某个倾向转成清楚反馈：被欢迎、被防备、获得路径或付出代价。",
      navigationHint: "连接观测点、深层目标门槛和下一阶段远景。",
      connections: [
        "location_observation",
        "location_deep_gate",
        "location_future_horizon",
      ],
    },
    {
      id: "location_core_clue",
      name: "核心线索处",
      description:
        "保存第一版最重要线索的位置；不是结局，而是让玩家重新理解开局。",
      regionId: "region_goal",
      role: "goal",
      x: 5.9,
      y: 5.1,
      z: 3,
      floorLabel: "深层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "将玩家的开局回答、信任、安全或线索状态转成一次清楚的反馈。",
      navigationHint: "连接深层目标门槛，并暗示后续可扩展区域。",
      connections: ["location_deep_gate", "location_future_horizon"],
    },
    {
      id: "location_future_horizon",
      name: "下一阶段远景",
      description:
        "第一版可玩内容的开放边缘；玩家在这里看见更大的区域、未解决的人物关系或新的风险方向。",
      regionId: "region_goal",
      role: "landmark",
      x: 6.65,
      y: 4.8,
      z: 3,
      floorLabel: "深层",
      openingMode: "natural_panorama",
      openingPriority: "optional",
      interactionFocus:
        "不结束故事，而是明确告诉玩家：继续探索会出现新的地点、新人物或新代价。",
      navigationHint: "连接后果回响处和核心线索处。",
      connections: ["location_consequence_chamber", "location_core_clue"],
    },
  ];
  return { regions, locations };
}


export function buildFallbackCreativeApplyResult(params: {
  title: any;
  description: any;
  wish: any;
  planText: string;
  currentScenario: any;
  gameplayLoop?: ScenarioGameplayLoop;
  regionCount?: unknown;
  worldSize?: unknown;
  note: string;
}) {
  const brief = getFallbackCreativeBrief(params);
  const keptPlayerIdentity = keepNonDefaultText(
    params.currentScenario?.playerIdentity,
    "playerIdentity",
    700,
  );
  const keptStartingLocation = keepNonDefaultText(
    params.currentScenario?.startingLocation,
    "startingLocation",
    120,
  );
  const keptMainObjective = keepNonDefaultText(
    params.currentScenario?.mainObjective,
    "mainObjective",
    700,
  );
  const keptSystemPrompt = keepNonDefaultText(
    params.currentScenario?.systemPrompt,
    "systemPrompt",
    8000,
  );
  const keptSeedLocations = isDefaultCustomText(
    params.currentScenario?.seedLocations,
    "seedLocations",
  )
    ? []
    : Array.isArray(params.currentScenario?.seedLocations)
      ? params.currentScenario.seedLocations
      : [];
  const startingLocation = keptStartingLocation || undefined;
  const shouldKeepPresetLocations = hasManualPresetLocations(
    params.currentScenario?.presetLocations,
    params.currentScenario,
  );
  const shouldKeepMapRegions = hasManualMapRegions(
    params.currentScenario?.mapRegions,
    params.currentScenario?.presetLocations,
    params.currentScenario,
  );
  const shouldKeepCharacterProfiles = hasManualCharacterProfiles(
    params.currentScenario?.characterProfiles,
  );

  return normalizeCreativeApplyResult(
    {
      title: brief.title,
      description: brief.description,
      playerIdentity:
        keptPlayerIdentity ||
        "玩家是这个世界中的一名普通参与者，可以在其中生活、探索并与人物来往。",
      startingLocation,
      seedLocations: keptSeedLocations.length ? keptSeedLocations : undefined,
      mainObjective: keptMainObjective || "",
      systemPrompt: keptSystemPrompt || brief.planText,
      imagePrompt:
        params.currentScenario?.imagePrompt ||
        "画面清晰干净，光线自然，色彩协调。",
      locationDesignGuide:
        params.currentScenario?.locationDesignGuide ||
        "地点只写可见的空间形态、材料、光线、颜色和物品；相邻地点用自然可见的门、路、桥或楼梯连接。",
      characterArtGuide:
        params.currentScenario?.characterArtGuide ||
        "人物的脸、发型、体型、服装、随身物和画风保持一致。",
      sceneConceptPrompt:
        params.currentScenario?.sceneConceptPrompt || brief.shortSource,
      characterConceptPrompt:
        params.currentScenario?.characterConceptPrompt ||
        `三名生活在${brief.title}中的代表性人物全身设计，人物身份、外形和服装轮廓彼此不同。`,
      characterProfiles: shouldKeepCharacterProfiles
        ? params.currentScenario.characterProfiles
        : undefined,
      mapRegions: shouldKeepMapRegions
        ? params.currentScenario.mapRegions
        : undefined,
      presetLocations: shouldKeepPresetLocations
        ? params.currentScenario.presetLocations
        : undefined,
      openingFirstMomentEvent: params.currentScenario?.openingFirstMomentEvent
        ?.enabled
        ? params.currentScenario.openingFirstMomentEvent
        : undefined,
      notes: [params.note],
    },
    params.regionCount,
    params.worldSize,
  );
}


export function buildCreativePlanPrompt(params: {
  title: any;
  description: any;
  wish: any;
  currentScenario: any;
  planText?: any;
  revision?: any;
  gameplayLoops?: unknown;
  selectedGameplayLoopId?: unknown;
  regionCount?: unknown;
  characterCount?: unknown;
  recommendRegionCount?: boolean;
  worldSize?: unknown;
  creatorSession?: unknown;
  researchSummary?: string;
  mode: "generate" | "revise";
}) {
  const shouldRecommendRegionCount =
    params.mode === "generate" && params.recommendRegionCount === true;
  const size = getWorldRegionPlan(params.regionCount, params.worldSize);
  const characterCount = normalizeWorldCharacterCount(
    params.characterCount,
    size.regionCount,
  );
  const positiveCreatorDirection = String(params.wish || "").replace(
    /(?:不|不要|不能|并非|不是|无需|禁止|避免)[^。；\n]{0,24}原创[^。；\n]*/g,
    "",
  );
  const creatorExplicitlyRequiresOriginal =
    params.currentScenario?.worldSourceMode === "original" ||
    /(?:完全)?原创(?:的[^，。；\n]{0,24})?(?:世界|设定)|自创世界|独立设定/.test(
      positiveCreatorDirection,
    );
  const originalityBoundary = creatorExplicitlyRequiresOriginal
    ? `
原创性是这次整理的硬约束：
- 创作者已经明确要求原创。不得借用、改写或混入任何已有作品的专有人物、地点、组织、种族、制度、道具或固定关系。
- 常见题材词、环境或职业相似，不等于创作者在暗示某部作品。不要根据联想把世界改成某部成熟作品，也不要用相似拼写替换后继续借用。
- 输出前检查所有专有名词。只要某个名称或人物来自已有作品、而不是创作者这次明确提供的原创资料，就删除并重新创作。
- 区域数和人物数只确认完整世界的规模。世界概览仍只概括区域类型和人物类型，不在这里列出完整区域名单或人物名单。
`.trim()
    : "";
  const baseInfo = `
世界卡标题：${cleanText(params.title, 120) || "未命名世界卡"}
短描述：${cleanText(params.description, 700) || "无"}
创作者愿望：${cleanText(params.wish, 1800) || "无"}
用户选择的世界来源：${cleanText(params.currentScenario?.worldSourceMode, 40) || "unspecified"}
用户填写的作品名称：${cleanText(params.currentScenario?.worldSourceName, 160) || "无"}
来源为 unspecified 时，根据本次愿望识别 original、fanwork 或仍不确定的 unspecified，并返回 worldSourceMode 和 worldSourceName；不要根据画风或宽泛题材猜测作品。已有明确选择时保留。这个分类不决定是否允许联网。
${
  shouldRecommendRegionCount
    ? "请先检查创作者原话是否已经明确写出本卡、可玩范围或完整蓝图的区域数和有名字的人物数。写了就把它当作创作者的规模选择，推荐结果沿用相同数字，不要因为作品中的完整世界更大而擅自扩张；只有没有写明的数字才由你估算。"
    : `创作者希望这个世界大约有 ${size.regionCount} 个区域、${characterCount} 位有名字的人物。不要在正文里列出这些区域和人物。`
}
${params.currentScenario?.regionCountTarget != null
  ? `数量控件已明确指定 ${params.currentScenario.regionCountTarget} 个区域，recommendedRegionCount 必须沿用此值，覆盖范围在此规模内取舍。` : ""}
${params.currentScenario?.characterCountManual === true
  ? `数量控件已明确指定 ${params.currentScenario.characterCount} 位人物，recommendedCharacterCount 必须沿用此值，不重新估算。` : ""}
人物数是当前可玩世界的目标规模，不是必须不断扩张的最低数量。未指定人数时，优先保证重要人物与日常关系完整，并为每人至少3个、通常4到6个活动场景留出空间；不要为了罗列作品全部角色而把名单扩展到上限。详细人物仍在原人物阶段分别设计。
当前世界卡已有内容：
${summarizeCurrentScenarioForCreative(params.currentScenario)}
${formatSharedContextForPrompt(params.creatorSession)}
${params.researchSummary ? `
【已完成的联网资料摘要】
下面是上一阶段检索后保存的短摘要，只把它当作事实依据参考。区分资料事实与创作判断；不要把网址、检索过程或“资料摘要”写进世界卡正文，也不要再次联网。
${String(params.researchSummary).slice(0, 10000)}` : ""}
`.trim();
  const worldCardBoundary = `
请把创作者的想法整理成旧版世界企划案中的完整世界概览。这一页要让创作者确认：这是一个什么世界，玩家以什么身份生活在这里，世界有哪些长期规则，以及里面的人物和区域由哪些部分构成。

planText 必须保留下面五个固定一级栏目，栏目名称必须逐字一致，不能合并、删掉或改名：
## 世界身份
## 世界概况
## 玩家身份
## 人物与区域构成
## 创作边界
这是给创作者阅读和修改的完整世界资料，不是短摘要，也不是制作进度报告。先把这五栏写完整，再把其他机器字段作为兼容信息返回。

只写现在已经成立的设定，不替玩家预写故事：
- 可以写世界背景、长期成立的规则、社会常识和玩家身份。
- 玩家部分只写身份，以及这个身份在世界中的位置。不要安排玩家接下来调查什么、相信谁、加入哪一方或怎样解决问题。
- 可以概括人物和区域的整体构成。确实需要证明你理解了某个成熟作品或复杂设定时，可以举少量代表性名称，但整个“人物与区域构成”栏目合计最多 3 个。人物名、组织名和区域名都计算在内，只作例子，不在这里完成名单。
- 后续区域、地点和人物规划都读取这份完整 planText。不要用额外的空间摘要或人物摘要替代其中的世界概况、人物与区域构成。
- 不要逐人写性格、经历、生活方式、说话方式和关系，也不要逐区写完整介绍、具体地点和人物归属。这些属于人物与区域的详细规划。
- 世界背景里可以单独说明一个异常现象或矛盾已经存在，但不要继续写它将怎样升级、由谁揭晓、最后如何收束。
- 不写开场演出、第一幕、任务链、剧情节点、选择后果、玩法闭环或结局。真正发生的故事由玩家进入游戏后的对话和事件调用产生。
- planText 是给创作者看的世界概览，不是制作计划。不要写“第一版建议”“优先体验”“首批开放”“后续章节”或类似内容。
- 区域数、人物数和推荐理由只放在各自 JSON 字段中，不要混进 planText。
- 正文只写世界里的事实，不解释这份卡怎样制作。不要写“当前尚未确定”“后续可以选择”“以后应补充”“本企划暂不指定”或类似的创作过程说明。资料没有依据时，省略该句或缩短栏目。
- 规则只需遵守，不要在正文里解释“故事会在玩家进入后发生”“由后续调用产生”“取决于游戏中的实际行动”或这张卡之后会怎样被系统使用。
- 如果创作者明确使用具有公共共识的已有作品，可以直接用作品名说明世界身份，但这一步仍不展开完整人物和区域名单。
- 如果创作者明确要求严格遵守原作，就把原作边界当作硬约束：只把官方资料明确出现的人物、地点、组织和关系写成世界事实，不要发明一个相似地点后把它包装成原作地点。
- 如果创作者要求严格遵守成熟作品，在概览中明确这条边界；少量名称可以用来说明覆盖范围，完整名单留给详细规划。

正反例只用于说明边界，不要照搬例子里的题材或名词：
- 正例："玩家是一名刚搬到港口城区的修理工，与当地居民没有既定关系。"这句话只确定身份和起点关系。
- 反例："玩家调查失踪货船，在两名证人之间站队，最后决定是否公开真相。"这已经替玩家安排了故事。
- 正例：把"每逢大雾，城里的钟声会比平时多响一次"单独写在世界背景或异常现象中。
- 反例：把这项设定写成"玩家循着钟声找到密室，随后由守钟人揭晓真相"。后半段是尚未发生的剧情。
- 正例："这是一个以群岛贸易为日常基础的幻想世界。玩家是一名刚取得航行资格的本地居民。"这说明了世界和玩家身份。
- 正例：说明世界主要由港口城市、外海聚落和无人岛构成，并举一两个代表性地点。
- 反例：紧接着逐项介绍十座岛屿，再为十二名船员分别写性格和经历。这已经越过概览，进入详细规划。

语言像人整理角色卡和世界书一样直接、清楚。一个栏目只写它负责的内容；需要补充的新设定另起栏目，不要借一个字段顺带写完整故事。不要写程序字段、调用过程、后台规则或图片生成流程。
`.trim();
  const visualStyleContract = `
画风字段是这一步要确认的可继续修改的美术合同，也会直接作为后续 image2.5 请求的共同画风依据。请不要把它写成题材标签、作品介绍或抽象审美口号。
- imagePrompt 只写场景怎样绘制：使用 2-4 句自然中文，说明视觉类型、整体画法和色彩，不写任何光影、光线、时刻或明暗。例如“近处的东西画得清楚完整，远处概括成大块颜色”是在说明整体画法。
- 场景画风不写“细腻”“细节丰富”“绘画纹理”“材质细节清楚”“斑驳”等要求细节的词，也不换成别的细节要求。不要按旧画风扩写线稿、材质或装饰的刻画密度。
- worldTimeOfDay 统一留空字符串 ""，不再为世界填写或锁死单一时刻，也不写进 imagePrompt（游戏内时钟会独立流转，普通场景按自然明朗的白天采光绘制，封闭/特殊空间各自按固定光绘制）。
- characterArtGuide 只写人物怎样绘制：使用 2-4 句自然中文，包含人物轮廓、面部清晰度、眼睛、头发与衣料层次、上色/绘画技法、比例、姿态自然度、色彩和光影细节。
- 两个字段只说明“怎么画”，不要写具体区域、建筑、人物、服装、道具、动作、身份、故事、作品专名或后续制作安排；不要只写“日系二次元”“东方幻想”“厚涂”等无法稳定指导图片模型的标签。
- 优先使用图片模型普遍认识的现有美术术语，例如“二维动漫视觉小说背景”“手绘质感”“赛璐璐上色”。只选符合本世界的画法，不必逐项填满，不要发明项目内部的美术词。
- 场景与人物必须属于同一个视觉体系，但要分别说清背景和人物的可见绘制方式，不能只写“保持一致”。
- locationDesignGuide 另写地点的空间、材料和可见连接原则，不要把它混进两个画风字段，也不在这里另定时间或光影。
`.trim();
  if (params.mode === "revise") {
    return `
创作者已经有一份中文世界卡设定，现在希望用一句话修改它。请理解修改要求，只返回真正需要改动的一级栏目；程序会把这些栏目合并回原稿。
${worldCardBoundary}
${visualStyleContract}
${originalityBoundary}
修改时也要守住静态设定边界：不要续写故事，不要新增开场事件，不要把人物未来的行为写死。
区域总数已经由创作者填写，修改时保持这个规模，不要擅自扩大或缩小。
不要复述没有变化的栏目。增加资料时使用 append，只返回要增加的段落；纠正或重写原栏目时使用 replace，返回该栏目的完整新正文。heading 必须完全照抄当前企划案中的一级标题，不要自创近义标题。
如果创作者要求增加人物或地点，把主要篇幅用在对应栏目；人物关系确实需要同步时再修改人物关系栏目。不要顺手重写视觉、玩家身份或其他无关内容。

${baseInfo}

当前企划案：
${String(params.planText || "").slice(0, 9000)}

创作者修改要求：
${cleanText(params.revision, 1800)}

请只返回合法 JSON，不要 Markdown 包裹，不要额外解释：
{
  "sectionEdits": [
    {
      "heading": "从当前企划案照抄的一级标题",
      "operation": "append 或 replace",
      "content": "只写这个栏目的新增内容或完整替换正文，不要重复一级标题"
    }
  ],
  "notes": ["最多 3 条给创作者看的简短修改说明"]
}
`;
  }
  return `
创作者只给了一段简单想法、题材或已有世界资料。请把它整理成一份创作者能读懂、能继续修改的中文世界卡设定。
${worldCardBoundary}
${visualStyleContract}
${originalityBoundary}

先判断创作者是在做已有作品的同人，还是原创世界。这个判断必须服从创作者原话：
- 如果创作者明确说要做某部已有作品的同人、进入该作品的世界，或者直接使用具有公共共识的作品、地点与人物，就忠实按同人企划。可以使用该作品已有的世界、人物、地点和关系，不要擅自改成“只参考气质、其余全部原创”。
- 如果创作者明确要求原创，或只提到一种宽泛题材和风格而没有要求进入某部作品，才创作新的世界、人物和地点。
- 如果信息不足，不要替创作者宣布“必须原创”或“必须避开原作”；只整理已经说清楚的部分。
- 正例：创作者说“做一张某部作品的同人世界卡”，企划就围绕原作中适合游玩的生活圈、人物关系和地点展开。
- 反例：创作者明确要求同人，却把原作人物和地点全部换成相似但原创的替代品。
- 正例：创作者说“做一个原创海上城市”，世界卡可以建立新的城区、居民和组织。
- 反例：只因为原创世界带有某种常见风格，就擅自塞入某部作品的人物或专有地点。

估算的是完整世界蓝图，不是第一批实际制作量：
- 但如果创作者明确把本卡或本次蓝图限定为一部分可玩区域，规模指这张卡要建立的蓝图，不是原作宇宙中所有存在但本卡不展开的地方。
- 创作者原话已经写明区域数或具名人物数时，直接沿用对应数字；不要把明确选择改成更大的“完整原作规模”。
- 先估计这个世界完整展开后真正有多少个身份明显不同的生活圈、聚居地、势力领地、主要地貌或大型建筑群，再决定推荐数字。
- 制作预算和分批生成不参与这次估算，也不要写进世界卡正文。
- 正例：一个已有大量城市、边境、不同势力领地和特殊空间的成熟幻想世界，根据这些真实差异估算完整区域总数，并把数字单独返回。
- 反例：在世界背景或人物档案中讨论第一版开放范围、制作顺序和后续章节。

企划中的原创专有名词可以保留给创作者理解，但如果将来要交给画师，必须另写普通人能直接想象的可见空间描述，不能假设画师知道作者自创名词。
已有作品中具有稳定公共视觉共识的作品、人物和地点名称可以直接使用；不要把它们误判成作者自创词。

${baseInfo}

只整理下面这些内容：
1. 世界身份：已有作品同人还是原创世界，属于什么题材。
2. 世界概况：人们生活在怎样的环境和社会里，哪些长期规则会影响所有人。
3. 玩家身份：玩家是谁，在这个世界里处于什么位置。
4. 人物与区域构成：概括会有哪些类型的人物和区域；必要时可以举例，但整段合计最多出现 3 个代表性专名。人物名、组织名和区域名都计算在内，不写完整名单和档案。
5. 创作边界：只有创作者明确提出时才写，例如“只使用原作正式出现过的人物和地点”。

要求：
- 世界卡设定是中文正文，写给创作者看，不要像数据库字段或产品说明。
- 具体、清楚，但不要为了显得丰富而一次铺满无依据的细节。planText 控制在 900-1800 个汉字，五个栏目都必须有实质内容。
${
  shouldRecommendRegionCount
    ? "- 世界大小要服从题材本身。完整世界最少推荐 5 个区域；不要因为系统默认值而总是推荐 5 个，也不要为了显得丰富随意推荐几十个。已有作品同人应根据原作中真正需要覆盖的主要生活圈估计，原创世界则根据当前构思需要的空间层次估计。推荐数字和理由只写入对应 JSON 字段。"
    : `- 世界区域总数已经确认为 ${size.regionCount} 个，不要擅自改变；不要把这个数字写进 planText。`
}
- 这一页不讨论固定物功能、休息、存储、装备、物品、经济或资源系统。
- 如果当前世界卡已经有内容，要尽量沿用和整理，而不是粗暴覆盖。

请只返回合法 JSON，不要 Markdown 包裹，不要额外解释：
{
  "planText": "900-1800 个汉字的中文世界概览，必须包含且只使用固定的五个一级栏目：世界身份、世界概况、玩家身份、人物与区域构成、创作边界。可以用 Markdown 标题，但标题必须放在 JSON 字符串里。",
  "worldSourceMode": "original、fanwork 或 unspecified",
  "worldSourceName": "明确属于已有作品时填写作品名，否则为空字符串",
  "title": "根据世界概览起一个简短世界名称；已有明确名称时保留",
  "description": "一句到三句说明这个世界是什么",
  "playerIdentity": "玩家是谁，以及在这个世界中的初始位置",
  "mainObjective": "",
  "systemPrompt": "静态世界设定、人物认知边界和长期成立的规则，不写剧情",
  "imagePrompt": "只写场景怎么画：2-4句适合 image2.5 的自然中文，说明整体画法和色彩，不写光影和时刻，不加细节要求，不写具体场景",
  "worldTimeOfDay": "",
  "locationDesignGuide": "地点在空间、材料和可见连接上的共同设计原则，不写时刻或光影",
  "characterArtGuide": "只写人物怎么画：2-4句适合 image2.5 的自然中文美术描述，包含轮廓、面部清晰度、头发衣料、上色、比例、姿态、色彩与光影，不写具体人物",
  "worldSpaceStructure": "",
  "worldCharacterStructure": "",
  "sceneConceptPrompt": "把创作者愿望和完整世界概览转交给后续场景规划的总要求，不写图片模型提示词。",
  "characterConceptPrompt": "把创作者愿望和完整世界概览转交给后续人物规划的总要求，不写人物名单或图片模型提示词。",
  "openingFirstMomentEvent": {
    "enabled": false,
    "targetType": "auto",
    "title": "",
    "lines": [],
    "presentation": "event_prompt",
    "delayMs": 800,
    "waitForPlayerStart": true
  },
  "recommendedRegionCount": ${shouldRecommendRegionCount ? "根据当前世界判断出的整数" : size.regionCount},
  "regionCountReason": "${shouldRecommendRegionCount ? "一句人话说明为什么这个规模适合当前世界。" : "这个数字已经由创作者确认。"}",
  "recommendedCharacterCount": ${shouldRecommendRegionCount ? "根据区域规模和题材判断出的有名人物总数" : characterCount},
  "characterCountReason": "一句人话说明为什么这个人数适合当前世界；不要套用每区固定几人的公式。",
  "gameplayLoops": [],
  "notes": ["最多 3 条给创作者看的简短说明"]
}
`;
}


export function buildCreativeOverviewRewritePrompt(params: {
  planText: unknown;
  wish: unknown;
  revision?: unknown;
  regionCount: unknown;
  characterCount: unknown;
  creatorSession?: unknown;
}) {
  const regionCount = normalizeCreatorWorldRegionCount(params.regionCount);
  const characterCount = normalizeWorldCharacterCount(
    params.characterCount,
    regionCount,
  );
  const creatorDirection = [params.wish, params.revision]
    .map((value) => cleanText(value, 2000))
    .filter(Boolean)
    .join("\n");
  const positiveCreatorDirection = creatorDirection.replace(
    /(?:不|不要|不能|并非|不是|无需|禁止|避免)[^。；\n]{0,24}原创[^。；\n]*/g,
    "",
  );
  const requiresOriginalWorld =
    /原创世界|原创设定|完全原创|自创世界|独立设定/.test(
      positiveCreatorDirection,
    );
  const originalityBoundary = requiresOriginalWorld
    ? `
这是原创世界。旧稿里可能混有来自已有作品的专名或设定，不能因为它已经写在旧稿里就继续沿用。
- 只保留创作者原话明确确认的专名。旧稿独自出现、创作者没有确认过的人物名、地点名、组织名、制度名和道具名，一律视为不可靠资料并删除。
- 常见题材相似不代表创作者在暗示某部作品。不要借用现成作品，也不要换一个相似拼写后继续借用。
- 这是一页概览，不需要新造正式人物名和区域名。人物只概括类型，区域只概括空间层次；正式名单留到后面的地图和人物设计。

例子只说明判断方法，不要照搬其中题材：
- 合适：创作者只说“原创海岛世界”，旧稿却出现某部作品独有的船名；删掉船名，只保留海岛生活这一题材事实。
- 不合适：把旧稿里的作品专名改一个字，继续当作原创设定使用。
`.trim()
    : "";
  return `
你在帮一位创作者整理世界设定。请把现有内容重写成一份简明、自然、可以直接修改的世界概览。旧稿只用来核对事实，不沿用它原来的篇幅、栏目、段落数量和展开程度，也不要把新内容接在旧稿后面。

创作者最初的想法：
${cleanText(params.wish, 1800) || "没有补充"}

创作者这次的修改要求：
${cleanText(params.revision, 2000) || "把内容收拢成世界概览"}

现有世界设定：
${String(params.planText || "").slice(0, 14000)}

${formatSharedContextForPrompt(params.creatorSession)}

${originalityBoundary}

世界规模已经确定为约 ${regionCount} 个区域、${characterCount} 位有名字的人物。数字不用写进正文。

请保留正确的世界事实，并整理下面这些内容：
- 世界身份：这是已有作品的同人还是原创世界，属于什么题材。
- 世界概况：人们生活在怎样的环境和社会里，哪些长期规则一直成立。
- 玩家身份：玩家是谁，在这个世界里处于什么位置。
- 人物与区域构成：概括会有哪些类型的人物和区域。确实有助于确认理解时，整段合计最多举 3 个代表性专名；人物名、组织名和区域名都计算在内。
- 创作边界：只有创作者明确提出时才保留。

不要逐人写性格、经历、生活方式、说话方式和人物关系。不要逐区写完整介绍、具体地点和人物归属。不要安排任务、调查、开场事件、故事发展和结局。不要解释制作步骤、程序字段或后续怎样使用这份内容。
语言像一个熟悉题材的作者在整理世界资料，直接、清楚，不写成产品说明，也不要写成文艺宣传。正文控制在 700-1600 个汉字。

下面的例子只说明详细程度，不要照搬题材或名词：
- 合适：这个世界主要由港口城市、外海聚落和无人岛构成；常见人物包括船员、商人和岛上居民。
- 不合适：逐项介绍十座岛屿，再为十二名船员分别写完整人物小传。

只返回合法 JSON，不要 Markdown 包裹，不要额外解释：
{
  "planText": "重新整理后的完整世界概览，可以在字符串中使用 Markdown 标题",
  "notes": ["最多 2 条给创作者看的简短说明"]
}
`;
}


export function shouldRewriteCreativeOverview(revision: unknown) {
  const instruction = cleanText(revision, 2000);
  if (!instruction) return true;
  return /整份|全文|全部|完全|整体|从头|重写|重新整理|清除|删除所有|移除所有/.test(
    instruction,
  );
}


export function buildApplyCreativePlanPrompt(params: {
  title: any;
  description: any;
  wish: any;
  planText: any;
  revision?: any;
  creatorSession?: any;
  currentScenario: any;
  gameplayLoop?: ScenarioGameplayLoop;
  regionCount?: unknown;
  worldSize?: unknown;
}) {
  const size = getWorldRegionPlan(params.regionCount, params.worldSize);
  const revision = cleanText(params.revision, 2000);
  return `
创作者已经确认了一份中文世界概览。请把它整理成世界卡的基础资料。
这仍然是在准备舞台，不是开始讲故事。不要因为某个字段为空就增加任务、调查路线、开局冲突或未来事件。设定中的专有名词可以保留在给玩家和程序看的名称字段里；凡是将来会交给画师的描述，都要改写成画师不用阅读作者资料也能直接想象的普通空间和可见内容。

通用判断例子（只解释整理边界）：
- 正例：已确认的世界设定提到一个地点名称，就把名称保留在资料字段；地点的具体空间和画面留给后续地点规划。
- 反例：因为地点有“研究站”这个名字，就自行补出实验资源、装备系统和一套未被确认的数值。
- 正例：图片字段只写地点、材质、光线、人物外观或画风。
- 反例：在图片字段里写“方便后续挂热点”“这里有任务奖励”或地图坐标；这些不是画面内容。

世界卡标题：${cleanText(params.title, 120) || "未命名世界卡"}
短描述：${cleanText(params.description, 700) || "无"}
创作者愿望：${cleanText(params.wish, 1800) || "无"}
完整世界区域总数：${size.regionCount} 个。这里只整理世界的基础资料，不列区域、地点或开局地点。
当前世界卡已有内容：
${summarizeCurrentScenarioForCreative(params.currentScenario)}

创作者确认的世界设定：
${String(params.planText || "").slice(0, 12000)}

${
  revision
    ? `本次定向修改要求：
${revision}

这是对第二步现有成果的定向修改。只改创作者明确点名的内容；没有点名的世界概览、世界名称、玩家身份、长期规则、场景画风和人物画风必须原样返回。planText 只有在创作者明确要求修改世界概览时才能改变。`
    : ""
}

${formatSharedContextForPrompt(params.creatorSession)}

请只整理静态世界资料：
- 如果当前标题是“未命名世界”“未命名世界卡”或“自定义世界卡”这类占位名，根据已经确认的世界概览起一个简短名称；已有正式名称则保留。
- 不要生成具体人物、区域、地点或开局地点。
- 不设计固定物功能、休息、存储、装备、物品、经济、资源、背包或任务系统。
- playerIdentity 只写玩家身份以及这个身份与世界的初始关系，不写具体行动路线。
- mainObjective 留空。玩家将要做什么由进入游戏后的实际互动产生，不从世界卡正文补写。
- openingFirstMomentEvent 一律 disabled；开场演出由后面的独立步骤处理。
- systemPrompt 写静态世界设定、人物认知边界和长期成立的规则，不写剧情大纲。
  - imagePrompt 和 characterArtGuide 只回答“怎么画”，不能出现具体场景、地点、建筑、人物身份、动作或故事内容。具体地点和人物留给后面的地点规划与人物档案。
  - 这两个字段会直接作为后续 image2.5 请求的共同画风合同。不要只返回“日系二次元”“厚涂”这类标签；请各写 2-4 句短而具体的自然中文，分别说明场景和人物的画法。
  - 优先使用图片模型普遍认识的现有美术术语，例如“二维动漫视觉小说背景”“手绘质感”“赛璐璐上色”。只选符合本世界的画法，不必逐项填满。不要发明新词，不写抽象的项目目标或审美理由。
  - 场景 imagePrompt 说明整体画法和色彩，不写任何光影、光线、时刻或明暗，例如“近处的东西画得清楚完整，远处概括成大块颜色”。不写“细腻”“细节丰富”“绘画纹理”“材质细节清楚”“斑驳”等要求细节的词，也不另加其他细节要求，不照着旧工程的长画风模板扩写，不塞入某个地点的建筑或陈设。
  - worldTimeOfDay 统一留空字符串 ""，不再为世界填写或锁死单一时刻，也不写进 imagePrompt（游戏内时钟会独立流转，普通场景按自然明朗的白天采光绘制，封闭/特殊空间各自按固定光绘制）。
  - 人物画风应具体说明人物轮廓、面部清晰度、头发与衣料的层次、上色方式、比例、姿态自然度、光影和细节密度，但不要写某个角色的脸、服装、身份或动作。
  - imagePrompt 和 characterArtGuide 必须属于同一个世界，但分别说清场景和人物怎么画，不能只写“保持一致”。
  - locationDesignGuide 另写地点可见的空间设计，不要把它混入画风字段，也不在这里另定时间或光影。

只返回合法 JSON，不要 Markdown，不要解释：
{
  "planText": "当前完整世界概览；未明确要求修改时原样返回",
  "title": "世界卡名称",
  "description": "一句到三句短简介",
  "playerIdentity": "玩家身份以及这个身份与世界的初始关系",
  "mainObjective": "",
  "systemPrompt": "静态世界设定、人物认知边界和长期成立的规则",
    "imagePrompt": "只写场景怎么画：2-4句适合 image2.5 的自然中文，说明整体画法和色彩，不写光影和时刻，不加细节要求，不写具体场景",
  "worldTimeOfDay": "",
    "locationDesignGuide": "地点可见的空间、材料和连接方式，不写时刻或光影",
    "characterArtGuide": "只写人物怎么画：2-4句适合 image2.5 的自然中文美术描述，包含轮廓、面部清晰度、头发衣料、上色、比例、姿态、色彩与光影，不写具体人物",
  "openingFirstMomentEvent": {
    "enabled": false,
    "targetType": "auto",
    "title": "",
    "lines": [],
    "presentation": "event_prompt",
    "delayMs": 800,
    "waitForPlayerStart": true
  },
  "notes": ["最多 3 条应用说明"]
}
`;
}

export function registerWorldReportRoute(app: Express) {
  app.post("/api/world-report", async (req, res) => {
    try {
      const { wish, revision, current, referenceImage, settings } = req.body || {};
      if (typeof wish !== "string" || wish.length > 12000 || (!wish.trim() && !referenceImage)
        || revision !== undefined && (typeof revision !== "string" || revision.length > 8000)
        || current && JSON.stringify(current).length > 180000) {
        return res.status(400).json({ error: "报告输入为空或过长。" });
      }
      if (!hasUsableScenarioTextModel(settings)) return res.status(400).json({ error: "请先配置可用的文字模型。" });
      const images = referenceImage ? normalizeCreatorUploadedImages([{ image: referenceImage, name: "世界参考图" }]) : [];
      if (referenceImage && !images.length) return res.status(400).json({ error: "参考图格式或大小无效。" });
      for (const image of images) image.url = await prepareModelReferenceImage(image.url, "world report");
      const stageInput = { wish, revision, current, referenceImage: Boolean(referenceImage) };
      const runStage = async <T>(
        label: string,
        prompt: string,
        validate: (value: any) => T,
        maxCompletionTokens: number,
        stageImages: Array<{ label: string; url: string }> = [],
      ) => {
        const options = {
          retries: 1, retryDelayMs: 0, timeoutMs: 180000, maxCompletionTokens,
          reasoningEffort: "medium" as const, streamOutput: true, webSearch: false,
          images: stageImages,
        };
        let raw = await generateScenarioJsonObject(prompt, settings, label, options);
        try {
          return validate(raw);
        } catch (error) {
          const repairPrompt = `${prompt}

上一版阶段结果：
${JSON.stringify(raw)}

结构验收错误：
${(error as Error).message}

只修正本阶段结构错误，保留已经合理的内容，不删除玩家明确要求的内容。只返回本阶段完整JSON。`;
          raw = await generateScenarioJsonObject(repairPrompt, settings, `${label} repair`, {
            ...options, retries: 0, images: [],
          });
          return validate(raw);
        }
      };

      // This is deliberately sequential: each round reads the accepted result
      // of the previous round, matching the old creator's design handoff.
      const foundation = await runStage(
        "world report foundation",
        buildWorldFoundationPrompt(stageInput),
        validateWorldFoundation,
        9000,
        images,
      );
      const regionStage = await runStage(
        "world report regions",
        buildWorldRegionPrompt({ ...stageInput, foundation }),
        raw => validateWorldRegionStage(raw, { ...stageInput, foundation }),
        12000,
      );
      const regionContext = {
        regions: regionStage.regions,
        mapSpaces: regionStage.mapSpaces,
        passages: regionStage.passages,
        startingRegionId: regionStage.startingRegionId,
      };
      const sceneStage = await runStage(
        "world report scenes",
        buildWorldScenePrompt({ ...stageInput, foundation, regions: regionContext }),
        raw => validateWorldSceneStage(raw, regionStage.regions.map(region => region.id)),
        8000,
      );
      const characterStage = await runStage(
        "world report characters",
        buildWorldCharacterPrompt({
          ...stageInput,
          foundation,
          regions: regionContext,
          scenes: sceneStage,
        }),
        raw => validateWorldCharacterStage(raw, regionStage.regions.map(region => region.id)),
        12000,
      );
      const content = assembleStagedWorldReport(foundation, regionStage, sceneStage, characterStage);
      res.json({
        content,
        workflowVersion: "staged-legacy-v1",
        reply: revision ? "已按世界、区域、场景、人物四轮重新整理报告。" : "已完成世界、区域、场景、人物四轮规划，报告可以继续修改或确认。",
      });
    } catch (error) {
      res.status(502).json({ error: `世界报告未完成：${(error as Error).message}` });
    }
  });
}

export function registerGenerateCreativeWorldPlanRoute(app: Express) {

  app.post("/api/generate-creative-world-plan", async (req, res) => {
    const {
      title,
      description,
      wish,
      gameplayLoops,
      selectedGameplayLoopId,
      regionCount,
      characterCount,
      recommendRegionCount,
      worldSize,
      currentScenario,
      creatorSession,
      settings,
      previewOnly,
      worldResearchCheckpoint,
    } = req.body || {};
    const fallbackPlan = buildFallbackCreativePlan(
      title,
      description,
      wish,
      regionCount,
      worldSize,
    );

    let savedWorldResearchCheckpoint: import("../../../shared/creatorRegionResearch").RegionResearchCheckpoint | undefined;
    try {
      if (!hasUsableScenarioTextModel(settings)) {
        return res.status(400).json({
          error:
            "当前没有配置可用的文字模型。请先在设置中检查文字模型的接口地址、API Key 和模型名称。",
        });
      }

      const worldSourceMode = currentScenario?.worldSourceMode || "unspecified";
      const shouldResearchWorld =
        creatorResearchAllowsWebSearch(req.body.allowWebSearch !== false) &&
        hasCustomTextModel(settings) &&
        worldSourceMode !== "original" &&
        Boolean(String(wish || description || title || "").trim());
      let worldResearch: Awaited<ReturnType<typeof requestTextWithWebSearch>> | undefined;
      if (shouldResearchWorld) {
        const researchPrompt = `
你是世界创作的资料核对员。请为后续“世界总策划”核对创作者想做的世界，输出一份短而可复用的中文资料摘要，不要写完整世界蓝图，不要列出所有区域和人物。
创作者愿望：${cleanText(wish, 1800) || "无"}
作品/世界名称：${cleanText(currentScenario?.worldSourceName || title, 160) || "未指定"}
目标规模：约${Number(regionCount) || "若干"}个区域、${Number(characterCount) || "若干"}位有名人物。
请只做一轮有限核对：最多搜索4类事实，每类最多使用1次搜索动作，依次覆盖世界身份与时代/空间范围、主要生活圈或势力类型、代表性人物与地点、容易混淆的原作边界。已有足够来源支持一类事实后立即停止搜索，不要继续寻找“更完整”的资料，也不要逐个搜索人物或地点。然后立刻汇总一份可供总策划使用的短摘要；每条事实尽量说明依据，末尾保留你实际查到的来源线索。控制在900字以内。不要返回JSON，不要编造未核实的原作事实；即使资料不完整，也要在达到上述搜索上限后结束并明确缺口。
`.trim();
        const onResearchEvent = (event: import("../../../shared/creatorRegionResearch").RegionResearchEvent) => {
          if (event.type === "checkpoint") savedWorldResearchCheckpoint = event.checkpoint;
        };
        worldResearch = await requestTextWithWebSearch({
          settings,
          prompt: researchPrompt,
          label: "creative world source research",
          requireSearch: true,
          retries: 0,
          activityTimeoutMs: 300000,
          deadlineAt: Date.now() + 300000,
          maxOutputTokens: 1400,
          reasoningEffort: "low",
          recovery: {
            checkpoint: worldResearchCheckpoint,
            retainOutput: true,
            onEvent: onResearchEvent,
            progressLabel: "世界资料核对",
          },
        });
        if (!worldResearch.usedWebSearch || worldResearch.searchStatus !== "completed") {
          throw new Error("本次已要求联网，但供应商没有返回已完成的搜索记录；世界蓝图尚未生成。");
        }
        if (!worldResearch.sources.length) {
          throw new Error("本次搜索没有返回可核对的来源；世界蓝图尚未生成，未将无依据的资料写入工程。");
        }
      }
      const researchSummary = worldResearch
        ? `来源事实摘要：\n${worldResearch.text.slice(0, 10000)}\n\n来源：\n${worldResearch.sources.slice(0, 12).map(source => `- ${source.title}: ${source.url}`).join("\n")}`
        : "";
      // Sorting the research into knowledge entries only needs the research
      // itself, so it runs while the world plan is being written.
      const worldKnowledge = worldResearch?.searchStatus === "completed" && isCreatorResearchRequest()
        ? extractWorldKnowledge({
            worldSourceName: cleanText(currentScenario?.worldSourceName || title, 160),
            creatorWish: cleanText(wish, 1800),
            researchText: worldResearch.text,
            sources: worldResearch.sources,
            generateJson: (prompt, label) => generateScenarioJsonObject(prompt, settings, label, {
              retries: 0, timeoutMs: 120000, transportAttempts: 2, maxCompletionTokens: 4000,
              reasoningEffort: "low", streamOutput: true, webSearch: false,
            }),
          }).catch(error => {
            console.warn("[creator-knowledge] world extraction failed:", error instanceof Error ? error.message : String(error));
            return [];
          })
        : undefined;
      const buildPrompt = () => buildCreativePlanPrompt({
        title,
        description,
        wish,
        gameplayLoops,
        selectedGameplayLoopId,
        regionCount,
        characterCount,
        recommendRegionCount,
        worldSize,
        currentScenario,
        creatorSession,
        researchSummary,
        mode: "generate",
      });
      const audit =
        previewOnly === true && process.env.NODE_ENV !== "production"
          ? await generateScenarioJsonObjectWithAudit(
              buildPrompt(),
              settings,
              "creative world plan generation",
              {
                retries: 0,
                // A dropped stream ("terminated") is retried once by the shared transport retry.
                transportAttempts: 2,
                timeoutMs: 180000,
                maxCompletionTokens: 8000,
                reasoningEffort: "low",
                promptId: "world-card-creator",
                streamOutput: true,
                webSearch: false,
              },
            )
          : null;
      const parsed =
        audit?.parsed ||
        (await generateScenarioJsonObject(
          buildPrompt(),
          settings,
          "creative world plan generation",
          {
            retries: 0,
            transportAttempts: 2,
            timeoutMs: 180000,
            maxCompletionTokens: 8000,
            reasoningEffort: "low",
            promptId: "world-card-creator",
            streamOutput: true,
            webSearch: false,
          },
        ));
      const generatedPlanText = String(
        parsed?.planText || parsed?.plan || "",
      ).trim();
      if (!generatedPlanText) {
        throw new Error("文字模型没有返回世界设定正文。");
      }
      if (
        recommendRegionCount === true &&
        !Number.isFinite(Number(parsed?.recommendedRegionCount))
      ) {
        throw new Error("文字模型没有返回推荐区域数。");
      }
      if (
        recommendRegionCount === true &&
        !Number.isFinite(Number(parsed?.recommendedCharacterCount))
      ) {
        parsed.recommendedCharacterCount = recommendWorldCharacterCount(
          parsed?.recommendedRegionCount,
        );
        parsed.characterCountReason =
          "根据世界规模给出了一版可修改的有名人物数量。";
      }
      const normalized = normalizeCreativePlanResult(
        parsed,
        fallbackPlan,
        gameplayLoops,
      );
      if (["original", "fanwork"].includes(currentScenario?.worldSourceMode)) {
        normalized.worldSourceMode = currentScenario.worldSourceMode;
      }
      if (currentScenario?.worldSourceName) {
        normalized.worldSourceName = cleanText(currentScenario.worldSourceName, 160);
      }
      if (normalized.worldSourceMode !== "fanwork") normalized.worldSourceName = "";

      if (worldKnowledge) {
        const entries = await worldKnowledge;
        recordCreatorKnowledge(entries);
        console.log(`[creator-knowledge] world entries: ${entries.length}`);
      }

      if (audit) {
        return res.json({
          ...normalized,
          ...(savedWorldResearchCheckpoint ? { worldResearchCheckpoint: savedWorldResearchCheckpoint } : {}),
          audit: {
            prompt: audit.prompt,
            rawText: audit.rawText,
            normalized,
            model: audit.model,
            provider: audit.provider,
            status: "success",
          },
        });
      }
      res.json({
        ...normalized,
        ...(savedWorldResearchCheckpoint ? { worldResearchCheckpoint: savedWorldResearchCheckpoint } : {}),
      });
    } catch (error: any) {
      console.error(
        "Creative world plan generation failed:",
        error?.message || error,
      );
      res.status(502).json({
        error: `世界设定草稿生成失败：${cleanText(error?.message, 600) || "文字模型或供应商没有返回可用结果。"}`,
        ...(typeof savedWorldResearchCheckpoint !== "undefined" ? { worldResearchCheckpoint: savedWorldResearchCheckpoint } : {}),
      });
    }
  });
}

export function registerReviseCreativeWorldPlanRoute(app: Express) {

  app.post("/api/revise-creative-world-plan", async (req, res) => {
    const {
      title,
      description,
      wish,
      planText,
      revision,
      gameplayLoops,
      selectedGameplayLoopId,
      regionCount,
      worldSize,
      currentScenario,
      creatorSession,
      settings,
    } = req.body || {};
    const fallbackPlan =
      String(planText || "").trim() ||
      buildFallbackCreativePlan(
        title,
        description,
        wish,
        regionCount,
        worldSize,
      );

    try {
      if (!hasUsableScenarioTextModel(settings)) {
        return res.status(400).json({
          error:
            "当前没有配置可用的文字模型。请先在设置中检查文字模型的接口地址、API Key 和模型名称。",
        });
      }
      if (
        req.body?.rewriteOverview === true ||
        shouldRewriteCreativeOverview(revision)
      ) {
        const rewritten = await generateScenarioJsonObject(
          buildCreativeOverviewRewritePrompt({
            planText: fallbackPlan,
            wish,
            revision,
            regionCount,
            characterCount: req.body?.characterCount,
            creatorSession,
          }),
          settings,
          "creative world overview rewrite",
          {
            retries: 0,
            timeoutMs: 180000,
            maxCompletionTokens: 4000,
            reasoningEffort: "low",
            promptId: "world-card-creator",
            streamOutput: true,
          },
        );
        const rewrittenPlanText = String(rewritten?.planText || "").trim();
        if (!rewrittenPlanText || rewrittenPlanText === fallbackPlan) {
          throw new Error("文字模型没有返回重新整理后的世界概览。");
        }
        return res.json(
          normalizeCreativePlanResult(
            {
              planText: rewrittenPlanText,
              notes: rewritten?.notes,
            },
            fallbackPlan,
            gameplayLoops,
          ),
        );
      }

      const sections = splitWorldCardSections(fallbackPlan);
      if (sections.length === 0) {
        throw new Error(
          "当前世界设定没有可识别的 Markdown 栏目，请先保留栏目标题再重新整理。",
        );
      }
      const targetResult = await generateScenarioJsonObject(
        buildWorldCardRevisionTargetPrompt(sections, revision, creatorSession),
        settings,
        "creative world plan revision target selection",
        {
          retries: 0,
          timeoutMs: 180000,
          maxCompletionTokens: 800,
          reasoningEffort: "low",
          promptId: "world-card-creator",
        },
      );
      const sectionByHeading = new Map(
        sections.map((section) => [section.heading, section]),
      );
      const targetHeadings = Array.isArray(targetResult?.headings)
        ? targetResult.headings
            .map(normalizeWorldCardHeading)
            .filter((heading: string) => sectionByHeading.has(heading))
            .filter(
              (heading: string, index: number, all: string[]) =>
                all.indexOf(heading) === index,
            )
            .slice(0, 4)
        : [];
      if (targetHeadings.length === 0) {
        throw new Error(
          "文字模型没有判断出需要修改的栏目。请在修改要求中直接写明人物、地点、关系或其他栏目。",
        );
      }

      const revisedSections = await Promise.all(
        targetHeadings.map(async (heading: string) => {
          const section = sectionByHeading.get(heading)!;
          const result = await generateScenarioJsonObject(
            buildWorldCardSectionRevisionPrompt({
              heading,
              content: section.content,
              revision,
              creatorSession,
            }),
            settings,
            `creative world plan section revision: ${heading}`,
            {
              retries: 0,
              timeoutMs: 180000,
              maxCompletionTokens: 5000,
              reasoningEffort: "low",
              promptId: "world-card-creator",
              streamOutput: true,
            },
          );
          const content = String(result?.content || "").trim();
          if (!content)
            throw new Error(`文字模型没有返回“${heading}”的新内容。`);
          return {
            heading,
            operation: "replace" as const,
            content,
            note: cleanText(result?.note, 180),
          };
        }),
      );
      const revisedPlanText = applyWorldCardSectionEdits(
        fallbackPlan,
        revisedSections,
      );
      if (!revisedPlanText) {
        throw new Error("文字模型没有返回修改后的世界设定正文。");
      }
      if (revisedPlanText === fallbackPlan) {
        throw new Error("文字模型返回的正文没有发生变化。");
      }
      res.json(
        normalizeCreativePlanResult(
          {
            planText: revisedPlanText,
            notes: revisedSections
              .map((section) => section.note)
              .filter(Boolean),
          },
          fallbackPlan,
          gameplayLoops,
        ),
      );
    } catch (error: any) {
      console.error(
        "Creative world plan revision failed:",
        error?.message || error,
      );
      res.status(502).json({
        error: `世界设定重新整理失败：${cleanText(error?.message, 600) || "文字模型或供应商没有返回可用结果。"} 当前正文已保留。`,
      });
    }
  });
}

export function registerApplyCreativeWorldPlanRoute(app: Express) {

  app.post("/api/apply-creative-world-plan", async (req, res) => {
    const {
      title,
      description,
      wish,
      planText,
      gameplayLoops,
      selectedGameplayLoopId,
      regionCount,
      worldSize,
      revision,
      currentScenario,
      creatorSession,
      settings,
    } = req.body || {};
    const fallbackPlan =
      String(planText || "").trim() ||
      buildFallbackCreativePlan(
        title,
        description,
        wish,
        regionCount,
        worldSize,
      );
    const gameplayLoop = getSelectedScenarioGameplayLoop({
      gameplayLoops,
      selectedGameplayLoopId,
    });

    try {
      if (!hasUsableScenarioTextModel(settings)) {
        return res.json(
          buildFallbackCreativeApplyResult({
            title,
            description,
            wish,
            planText: fallbackPlan,
            currentScenario,
            gameplayLoop,
            regionCount,
            worldSize,
            note: "当前未配置可用文字模型，已保守应用为可继续编辑的基础字段。",
          }),
        );
      }

      const parsed = await generateScenarioJsonObject(
        buildApplyCreativePlanPrompt({
          title,
          description,
          wish,
          planText: fallbackPlan,
          revision,
          creatorSession,
          currentScenario,
          gameplayLoop,
          regionCount,
          worldSize,
        }),
        settings,
        "creative world plan application",
        {
          retries: 0,
          timeoutMs: 180000,
          maxCompletionTokens: 12000,
          reasoningEffort: "low",
          promptId: "apply-creative-plan",
          streamOutput: true,
        },
      );
      res.json(normalizeCreativeApplyResult(parsed, regionCount, worldSize));
    } catch (error: any) {
      console.error(
        "Creative world plan application failed:",
        error?.message || error,
      );
      res.json(
        buildFallbackCreativeApplyResult({
          title,
          description,
          wish,
          planText: fallbackPlan,
          currentScenario,
          gameplayLoop,
          regionCount,
          worldSize,
          note: "AI 企划案应用失败，已保守应用为可继续编辑的基础字段。",
        }),
      );
    }
  });
}

export function registerAiCompleteScenarioRoute(app: Express) {

  app.post("/api/ai-complete-scenario", async (req, res) => {
    const { title, description, settings } = req.body || {};
    try {
      const prompt = applyRuntimePromptPatches(
        settings,
        `
你正在帮助用户补全一张世界卡。
- 剧本名称：《${title || "未命名剧本"}》
- 用户给出的粗略描述/引言：${description || "让大模型自行发挥"}

请补全世界观和角色背景，并写一两句简短自然的中文图片画风提示词。
同时拆出通用世界卡游戏结构：玩家身份、开局地点、自带地点种子、主目标。它们不是只属于某个剧本类型，而是所有世界卡都可以拥有的基础玩法信息。

【格式要求】：
你必须且只能返回一个合法的 JSON 对象，内容如下，绝不能包含任何 Markdown 包裹符或额外的旁白：
{
  "playerIdentity": "玩家身份，中文，1-3 句。说明玩家是谁、为什么能行动、为什么会探索这个世界。",
  "startingLocation": "开局地点，中文，具体到一个可生成首场景的地点。",
  "seedLocations": ["自带地点种子 1", "自带地点种子 2", "自带地点种子 3", "自带地点种子 4"],
  "mainObjective": "主目标/玩家动力，中文，说明玩家短期要做什么，为什么要继续探索。",
  "systemPrompt": "世界设定与角色背景（控制在 150 - 300 字，精炼、带有悬念和探索趣味）",
  "imagePrompt": "中文，1-2句。只写画风、光线、颜色和材料感，不写故事、用途、功能、数值或后续安排。"
}
`,
        {
          target: "text",
          promptId: "world-card-creator",
          label: "world-card autocomplete scenario",
        },
      );

      let completeString = "";
      if (
        process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== "your_gemini_api_key_here"
      ) {
        const response = await getAi().models.generateContent({
          model: "gemini-3.5-flash",
          contents: [{ text: prompt }],
          config: {
            responseMimeType: "application/json",
          },
        });
        completeString = response.text || "{}";
      } else {
        return res.json({
          playerIdentity: "",
          startingLocation: "",
          seedLocations: [],
          mainObjective: "",
          systemPrompt: `这是一个关于《${title || "未命名剧本"}》的宏大世界。在命运的指引下，你的传奇冒险已经悄然开始。`,
          imagePrompt: "画面清晰干净，光线自然，色彩协调。",
        });
      }

      completeString = completeString
        .replace(/^```[a-z]*\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      let resultObj: any = {};
      try {
        resultObj = JSON.parse(completeString);
      } catch (err) {
        const startIdx = completeString.indexOf("{");
        const endIdx = completeString.lastIndexOf("}");
        if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
          resultObj = JSON.parse(
            completeString.substring(startIdx, endIdx + 1),
          );
        }
      }

      res.json({
        playerIdentity:
          typeof resultObj.playerIdentity === "string"
            ? resultObj.playerIdentity
            : "",
        startingLocation:
          typeof resultObj.startingLocation === "string"
            ? resultObj.startingLocation
            : "",
        seedLocations: Array.isArray(resultObj.seedLocations)
          ? resultObj.seedLocations
              .map((item: any) => String(item || "").trim())
              .filter(Boolean)
              .slice(0, 12)
          : [],
        mainObjective:
          typeof resultObj.mainObjective === "string"
            ? resultObj.mainObjective
            : "",
        systemPrompt:
          resultObj.systemPrompt ||
          `这是一个关于《${title || "未命名剧本"}》的奇妙世界。冒险已经展开。`,
        imagePrompt:
          resultObj.imagePrompt || "画面清晰干净，光线自然，色彩协调。",
      });
    } catch (e: any) {
      console.error("AI scenario autocomplete failed:", e);
      res.json({
        playerIdentity: "",
        startingLocation: "",
        seedLocations: [],
        mainObjective: "",
        systemPrompt: `这是一个关于《${title || "未命名剧本"}》的宏大世界。在命运的指引下，你的传奇冒险已经悄然开始。`,
        imagePrompt: "画面清晰干净，光线自然，色彩协调。",
      });
    }
  });
}

export function registerGenerateLoaderTextsRoute(app: Express) {

  app.post("/api/generate-loader-texts", async (req, res) => {
    const { title, description, systemPrompt, settings } = req.body || {};
    const defaultFallback = {
      title: "正在准备世界...",
      desc: "正在整理场景、角色和可探索内容，请稍候",
    };
    const cleanLoaderText = (
      value: unknown,
      fallback: string,
      maxLength: number,
    ) => {
      const text = String(value || "")
        .replace(/\s+/g, " ")
        .trim();
      if (!text || /神笔|谱写|屏息|绝美|惊艳|心潮澎湃|命运篇章/.test(text)) {
        return fallback;
      }
      return text.slice(0, maxLength);
    };

    try {
      if (
        !process.env.GEMINI_API_KEY ||
        process.env.GEMINI_API_KEY === "your_gemini_api_key_here"
      ) {
        return res.json(defaultFallback);
      }

      const generationPrompt = applyRuntimePromptPatches(
        settings,
        `
你是一个克制、清楚的游戏 UI 文案设计师。
当前玩家要进入一个名叫《${title || "未命名剧本"}》的互动叙事游戏。
该剧本的世界观基调是：
- 描述：${description || "无"}
- 设定：${systemPrompt || "无"}

请你为主等待屏幕设计一组简短、现代、不过度煽情的加载提示语。
要求：
- 可以有一点剧本气质，但不要写成网络小说广告。
- 不要使用“神笔、谱写、屏息、绝美、惊艳、命运篇章、心潮澎湃”等华丽辞藻。
- 标题要像产品状态，不要像夸张宣传语。

【格式要求】：
你必须且只能返回一个合法的 JSON 对象，内容如下，不得携带 Markdown 包裹符或杂音：
{
  "title": "简短状态文案，12 字以内，例如：正在准备场景...",
  "desc": "简短说明，40 字以内，例如：正在整理场景、角色和可探索内容"
}
`,
        {
          target: "text",
          promptId: "loader-text",
          label: "loader text generation",
        },
      );

      const response = await getAi().models.generateContent({
        model: "gemini-3.5-flash",
        contents: [{ text: generationPrompt }],
        config: {
          responseMimeType: "application/json",
        },
      });

      let loaderTextsString = (response.text || "{}")
        .replace(/^```[a-z]*\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      let resultObj: any = {};
      try {
        resultObj = JSON.parse(loaderTextsString);
      } catch (err) {
        const startIdx = loaderTextsString.indexOf("{");
        const endIdx = loaderTextsString.lastIndexOf("}");
        if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
          resultObj = JSON.parse(
            loaderTextsString.substring(startIdx, endIdx + 1),
          );
        }
      }

      res.json({
        title: cleanLoaderText(resultObj.title, defaultFallback.title, 24),
        desc: cleanLoaderText(resultObj.desc, defaultFallback.desc, 60),
      });
    } catch (e: any) {
      if (
        e?.message?.includes("429") ||
        e?.message?.includes("exceeded your current quota") ||
        e?.message?.includes("RESOURCE_EXHAUSTED")
      ) {
        console.warn(
          `[Loader texts fallback triggered]: 429 Rate Limit/Quota limit exceeded for Gemini API.`,
        );
      } else {
        console.error("Loader texts generation failed:", e?.message || e);
      }
      res.json(defaultFallback);
    }
  });
}
