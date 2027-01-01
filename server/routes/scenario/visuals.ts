import type { Express } from "express";
import { randomUUID } from "node:crypto";
import fs from "fs/promises";
import path from "path";
import { buildScopedKnowledgePrompt, knowledgeEntriesOf } from "../../../shared/creatorKnowledge";
import { applyRuntimePromptPatches } from "../../runtimePromptPatches";
import { assertCreatorRegionRequest } from "../../../shared/creatorRegionRequests";
import { buildLocationVisualBriefPrompt } from "../../locationVisualBriefPrompt";
import { CREATOR_PANORAMA_EYE_LEVEL, composeCreatorVisualBrief, conflictsWithWorldTimeOfDay, sceneProseViolation } from "../../../shared/creatorPanoramaPrompt";
import { MAX_PRESET_LOCATIONS } from "../../../src/lib/presetLocationBlueprint";
import { LOCATION_VISUAL_BRIEF_BATCH_SIZE, LocationImagePromptBudgetError, normalizeLocationImagePrompt, previousLocationImagePrompt } from "../../../shared/locationImagePrompt";
import { currentCreatorKnowledge } from "../../creatorResearch";
import { buildCreatorPromptPreview } from "../../creatorPromptPreview";
import { normalizeScenarioLocationVisualFacts } from "../../../shared/locationVisualFacts";
import { cleanText, ensureCreatorPanoramaProjection, hasUsableScenarioTextModel, generateScenarioJsonObject, buildCharacterDossierPrompt, buildCharacterRosterRegionalBatchPrompt, buildCharacterRosterGlobalSynthesisPrompt, buildCharacterWorldLocationPlanPrompt, buildCharacterCapacityRelocationPrompt, buildRegionCharacterConsolidationPrompt, isUsableLocationVisualBrief } from "./scenarioUtils";



export const ILLUSTRATED_MAP_NON_VISUAL_TEXT_PATTERN =
  /(?:玩家可以|热点坐标|后续生成|未来流程|项目用途|系统处理|提示词|图片模型|图块拼接)/u;


export function unwrapIllustratedMapVisualBriefs(parsed: any) {
  return Array.isArray(parsed?.briefs)
    ? parsed.briefs
    : Array.isArray(parsed?.regions)
      ? parsed.regions
      : Array.isArray(parsed?.items)
        ? parsed.items
        : [];
}


export function getIllustratedMapRegionLabel(value: unknown) {
  const name = cleanText(value, 80);
  if (!name) return "当前区域";
  return name.endsWith("区域") ? name : `${name}区域`;
}


export function getIllustratedMapLocationTypeHint(value: unknown) {
  const name = cleanText(value, 80);
  const rules: Array<[RegExp, string]> = [
    [/(?:商店|店铺|店|铺)$/u, "店铺"],
    [/(?:神社|寺院|寺|教堂|庙)(?:境内|内庭|前庭)?$/u, "宗教建筑"],
    [/(?:宅邸|居所|住宅|家|邸)$/u, "宅邸"],
    [/(?:村落|聚落|聚居地|之里|街区)$/u, "聚落"],
    [/瀑布$/u, "瀑布"],
    [/(?:湖泊|湖|泽)$/u, "湖泊"],
    [/(?:河流|河|川)$/u, "河流"],
    [/(?:森林|竹林|林地|树林|林道|小道|道路|山路)$/u, "树林和道路"],
    [/(?:花田|花地|花坡)$/u, "花地"],
    [/(?:墓地|墓园|塚)$/u, "墓地"],
    [/(?:洞窟|洞穴|岩窟)$/u, "洞窟"],
  ];
  return rules.find(([pattern]) => pattern.test(name))?.[1] || "";
}


export const ILLUSTRATED_MAP_INDEPENDENT_LANDMARK_TYPES = new Set([
  "店铺",
  "宅邸",
  "宗教建筑",
  "聚落",
]);


export function getIllustratedMapRequiredLandmarkTypes(locations: any[]) {
  return [
    ...new Set(
      (Array.isArray(locations) ? locations : [])
        .map(
          (location) =>
            cleanText(location?.mapTypeHint, 40) ||
            getIllustratedMapLocationTypeHint(location?.name),
        )
        .filter(
          (type) =>
            Boolean(type) && type !== "树林和道路" && type !== "花地",
        ),
    ),
  ];
}


export function getIllustratedMapIndependentLandmarkTypes(locations: any[]) {
  return getIllustratedMapRequiredLandmarkTypes(locations).filter((type) =>
    ILLUSTRATED_MAP_INDEPENDENT_LANDMARK_TYPES.has(type),
  );
}


export function buildIllustratedMapLandmarkFallbackSentence(type: string) {
  if (type === "店铺") return "有一座店铺建筑。";
  if (type === "宅邸") return "有一座宅邸。";
  if (type === "宗教建筑") return "有一座宗教建筑。";
  if (type === "聚落") return "有一处聚落。";
  return "";
}


export function joinIllustratedMapVisualFragments(values: string[]) {
  if (values.length <= 1) return values[0] || "";
  return `${values.slice(0, -1).join("、")}和${values.at(-1)}`;
}


export function cleanIllustratedMapVisualFragment(value: unknown, maxLength = 120) {
  const fragment = cleanText(value, maxLength)
    .replace(/\s+/gu, " ")
    .replace(/^[，,:：。；;\s]+|[，,:：。；;\s]+$/gu, "")
    .split(/[。！？!?]/u)[0]
    .trim();
  if (!fragment || ILLUSTRATED_MAP_NON_VISUAL_TEXT_PATTERN.test(fragment))
    return "";
  return fragment;
}


export function buildIllustratedMapLocationFallback(location: any) {
  const visualFacts = normalizeScenarioLocationVisualFacts(
    location?.visualFacts,
  );
  const explicitVisuals = [
    location?.mapLandmark,
    ...(visualFacts?.visibleStructure || []),
    ...(visualFacts?.visibleObjects || []),
    visualFacts?.spaceType,
  ]
    .map((value) => cleanIllustratedMapVisualFragment(value, 100))
    .filter(Boolean);
  if (explicitVisuals.length) {
    return joinIllustratedMapVisualFragments(
      [...new Set(explicitVisuals)].slice(0, 4),
    );
  }
  return (
    cleanIllustratedMapVisualFragment(location?.description, 120) ||
    "有与该场景资料一致的地貌、建筑和道路"
  );
}


export function cleanIllustratedMapDescription(value: unknown, maxLength = 260) {
  const description = cleanText(value, maxLength)
    .replace(/\s+/gu, " ")
    .replace(/[；;]+/gu, "。")
    .replace(/。{2,}/gu, "。")
    .replace(/^[，,:：。\s]+|[，,:：\s]+$/gu, "")
    .trim();
  if (!description || ILLUSTRATED_MAP_NON_VISUAL_TEXT_PATTERN.test(description))
    return "";
  return /[。！？!?]$/u.test(description) ? description : `${description}。`;
}


export function buildStructuredIllustratedMapDescription(
  rawBrief: any,
  locations: any[],
) {
  const rawLandmarks = Array.isArray(rawBrief?.landmarkSentences)
    ? rawBrief.landmarkSentences
    : [];
  const rawBackground =
    rawBrief?.backgroundSentence || rawBrief?.backgroundDescription;
  if (!rawLandmarks.length && !cleanText(rawBackground, 160)) return "";

  const requiredTypes = getIllustratedMapRequiredLandmarkTypes(locations);
  const coveredTypes = new Set<string>();
  const landmarkSentences = rawLandmarks
    .map((entry: any) => {
      const rawType = cleanText(entry?.type || entry?.landmarkType, 60);
      const matchedType =
        requiredTypes.find(
          (type) => rawType === type || rawType.includes(type),
        ) || rawType;
      const sentence = cleanIllustratedMapDescription(
        entry?.sentence || entry?.text || entry?.description,
        90,
      );
      if (matchedType && sentence) coveredTypes.add(matchedType);
      return sentence;
    })
    .filter(Boolean)
    .filter((sentence, index, values) => values.indexOf(sentence) === index)
    .slice(0, 5);

  requiredTypes
    .filter((type) => ILLUSTRATED_MAP_INDEPENDENT_LANDMARK_TYPES.has(type))
    .filter((type) => !coveredTypes.has(type))
    .forEach((type) => {
      const fallback = buildIllustratedMapLandmarkFallbackSentence(type);
      if (fallback) landmarkSentences.push(fallback);
    });

  const backgroundSentence = cleanIllustratedMapDescription(
    rawBackground,
    110,
  );
  return cleanIllustratedMapDescription(
    [...landmarkSentences, backgroundSentence].filter(Boolean).join(""),
    240,
  );
}


export function stripIllustratedMapDescriptionPrefix(value: string, region: any) {
  const regionLabel = getIllustratedMapRegionLabel(region?.name);
  let description = value.trim();
  [
    `名称是：${regionLabel}。`,
    `名称是:${regionLabel}。`,
    "需要补全的画面是：",
    "需要补全的画面是:",
    `${regionLabel}的地图，`,
    `${regionLabel}的地图,`,
    `${regionLabel}地图，`,
    `${regionLabel}地图,`,
  ].forEach((prefix) => {
    if (description.startsWith(prefix))
      description = description.slice(prefix.length).trim();
  });
  return description;
}


export function buildIllustratedMapRegionFallback(region: any, locations: any[]) {
  const regionVisual = cleanIllustratedMapDescription(
    region?.visualGuide || region?.description,
    220,
  );
  if (regionVisual) return regionVisual;
  const visibleFragments = [
    ...new Set(
      (Array.isArray(locations) ? locations : [])
        .map((location) => buildIllustratedMapLocationFallback(location))
        .map((value) => cleanIllustratedMapVisualFragment(value, 100))
        .filter(Boolean),
    ),
  ].slice(0, 3);
  if (!visibleFragments.length) {
    return "由主要地貌、道路、植被和少量建筑组成。";
  }
  return `${visibleFragments.join("。")}。`;
}


export function normalizeIllustratedMapVisualBrief(
  rawBrief: any,
  region: any,
  locations: any[],
) {
  const structuredDescription = buildStructuredIllustratedMapDescription(
    rawBrief,
    locations,
  );
  const rawDescription = cleanIllustratedMapDescription(
    structuredDescription ||
      rawBrief?.mapDescription ||
      rawBrief?.visibleDescription ||
      rawBrief?.description ||
      rawBrief?.mapPrompt,
    260,
  );
  const modelDescription = cleanIllustratedMapDescription(
    stripIllustratedMapDescriptionPrefix(rawDescription, region),
    240,
  );
  const usedFallback = !modelDescription;
  const mapDescription =
    modelDescription || buildIllustratedMapRegionFallback(region, locations);
  return {
    mapPrompt: mapDescription,
    mapDescription,
    usedFallback,
    sourceLocationCount: Array.isArray(locations) ? locations.length : 0,
  };
}


export function buildIllustratedMapFallbackPrompt(
  region: any,
  locations: any[],
) {
  return normalizeIllustratedMapVisualBrief({}, region, locations).mapPrompt;
}


export function buildIllustratedMapVisualBriefPrompt(params: {
  title?: unknown;
  description?: unknown;
  worldSetting?: unknown;
  locationDesignGuide?: unknown;
  mapArtGuide?: unknown;
  mapSpaceName?: unknown;
  regions?: any[];
  locations?: any[];
}) {
  const baseRegions = (Array.isArray(params.regions) ? params.regions : []).map(
    (region) => ({
      id: cleanText(region?.id, 80),
      name: cleanText(region?.name, 80),
      description: cleanText(region?.description, 700),
      visualGuide: cleanText(region?.visualGuide, 900),
    }),
  );
  const regionIds = new Set(baseRegions.map((region) => region.id));
  const locations = (Array.isArray(params.locations) ? params.locations : [])
    .filter((location) => regionIds.has(cleanText(location?.regionId, 80)))
    .map((location) => {
      const visualFacts = normalizeScenarioLocationVisualFacts(
        location?.visualFacts,
      );
      return {
        id: cleanText(location?.id, 80),
        regionId: cleanText(location?.regionId, 80),
        name: cleanText(location?.name, 80),
        mapTypeHint: getIllustratedMapLocationTypeHint(location?.name),
        description: cleanText(location?.description, 260),
        mapLandmark: cleanText(location?.mapLandmark, 180),
        painterPlaceDescription: cleanText(
          location?.painterPlaceDescription,
          220,
        ),
        sceneVisualPrompt: cleanText(location?.imagePromptHint, 220),
        visibleStructure: (visualFacts?.visibleStructure || []).slice(0, 4),
        visibleObjects: (visualFacts?.visibleObjects || []).slice(0, 3),
        spaceType: cleanText(visualFacts?.spaceType, 160),
        x: Number.isFinite(Number(location?.x))
          ? Number(location.x)
          : undefined,
        y: Number.isFinite(Number(location?.y))
          ? Number(location.y)
          : undefined,
        z: Number.isFinite(Number(location?.z))
          ? Number(location.z)
          : undefined,
        floorLabel: cleanText(location?.floorLabel, 80),
        connections: (Array.isArray(location?.connections)
          ? location.connections
          : []
        )
          .map((id: unknown) => cleanText(id, 80))
          .filter(Boolean),
      };
    });
  const regions = baseRegions.map((region) => ({
    ...region,
    requiredLandmarkTypes: getIllustratedMapRequiredLandmarkTypes(
      locations.filter((location) => location.regionId === region.id),
    ),
    independentLandmarkTypes: getIllustratedMapIndependentLandmarkTypes(
      locations.filter((location) => location.regionId === region.id),
    ),
  }));

  return `
你是区域俯视地图的视觉转述者。请一次理解全部世界、区域和地点资料，为每个区域写一段图片模型可以直接画出的地图尺度描述。

一次返回全部区域的 briefs。每个区域先返回 landmarkSentences 和 backgroundSentence，程序会机械拼成唯一的 mapDescription；全部地点资料是帮助你理解区域的素材，不是要求逐地点列出的清单。

mapDescription 规则：
- 写成一到五句自然短句，总长度不超过 110 个中文字符。直接说画面里有什么，不要写成字段、标签、地点名列表、地理报告或数据汇报。
- 只保留俯视区域地图上真正看得见的主要地貌、关键建筑和大致位置关系。山顶、半山腰、区域中央、边缘、道路尽头等位置，只有资料能够支持时才写。
- 多个森林、道路、巷道、空地或同类场景要合并概括，例如“其余由森林和道路组成”，不要把每一段路、每一处林地逐个念出来。
- 不同类型的关键建筑或大型地标不能互相合并。每一种性质不同的关键地标单独用一句短话说明；一座店铺和一座宅邸必须分别说清楚，不能写成“两座宅邸、店铺建筑”或“几座建筑”，也不要继续列出它们内部的小场景。
- 写答案前，先在内部把地点分成“重复地貌与道路”和“不可合并的关键地标”两类。前者合并，后者每一种至少在 mapDescription 中出现一次，但不要返回这个分类过程。
- mapTypeHint 是程序从地点名中机械提取的普通地图类别，不包含专名。不同的关键 mapTypeHint 必须分别保留；“树林和道路”等重复环境类别可以合并概括。
- requiredLandmarkTypes 是程序为每个区域汇总出的必保留普通地标类型。列表中的每一种都必须在 mapDescription 中明确出现，但不能把这个列表原样抄成标签。一个同时写成“宅邸兼店铺”的建筑不能同时满足“宅邸”和“店铺”两个必需类型；资料中两者来自不同地点时，必须明确画成两座不同建筑。
- independentLandmarkTypes 是必须各自独立成句的建筑或聚落类型。landmarkSentences 中，每一项只描述其中一种；type 必须使用 independentLandmarkTypes 中对应的普通类型，同一项不能同时写宅邸和店铺。requiredLandmarkTypes 里的瀑布、湖泊、河流、洞窟、墓地等自然地标与普通森林、道路、地形统一写进 backgroundSentence，不要拆成逐项短句，也不要重复关键建筑。
- 地点内部的柜子、桌子、材料、商品、房间和其他小陈设，在区域俯视地图上看不见，全部省略。
- 地点 name 只帮助你理解资料。mapDescription 不得复制专有地点名称；必须结合世界资料、场景资料，以及确实存在的公共视觉共识，翻译成普通人能画出的外观。例如资料或公共视觉共识能够支持时，“某人的家”写成“西式宅邸”，“某某之里”写成“山腰村落”或普通聚落。没有依据时使用保守的普通类型，不要猜测具体建筑风格。瀑布、湖泊、森林、道路等本身就是普通可见类型时可以直接写。
- 地点名称已经明确写出“店”“神社”“村落”“宅邸”“瀑布”或“湖泊”等地图地标类型时，要保留这个普通类型。例如同时存在一处魔法店和一处私人住宅时，应写成“一座像魔法商品店铺的建筑”和“一座宅邸”，不能把两者都写成宅邸。
- 人物、种族、组织和作品专名不能出现在 mapDescription。比如带专名的聚居地只写成“河谷聚落”或“半山腰村落”，带专名的神社只写成“山顶神社”。
- connections 只帮助理解区域内部的大致空间关系。不要写道路通向哪个相邻区域，也不要把湖岸、山地、城镇等画面外目的地带进当前区域。
- 区域名称由程序另行拼装，mapDescription 不重复区域名称，也不要写“区域的地图”“名称是”或“需要补全的画面是”。
- sceneVisualPrompt 只作为现有场景画面的补充资料。提取其中已经确定的地图尺度内容，忽略镜头、画风、人物、文字、入口限制和生成方法。
- 严格依据世界与场景资料描述实际外观；只有确实存在公共视觉共识时，才可以用它把专名翻译成普通可见外观。不要只按名称字面联想，不要添加资料或公共视觉共识没有支持的发光、奇观、魔法、科技、灾难或其他效果。
- 不写人物、故事、职责、用途、天气、季节、历史、画风、负面限制或生成流程。不要把瘴气、幽暗、神秘、危险等气氛或评价当作地图主体。
- 不要用“广大……由……组成”“沿途分布”“有限的道路”等报告式概括开头。优先按“有一块……”“有一座……”“边缘还有……”“山顶有……”“半山腰有……”这样的自然短句组织，最后再用一句话合并普通背景。

结构示例只用于理解取舍，不能把示例题材套到其他区域：
- 森林区域可以写：“有一块蘑菇地。有一座西式建筑，像是一个卖魔法商品的店铺。边缘则还有一座西式建筑，像是一个西洋的宅邸。其余都是由森林、道路组成。”
- 山地区域可以写：“山顶有神社，半山腰有一个村落，山里有瀑布、湖泊和上山的道路。”

世界名称：${cleanText(params.title, 120) || "未命名世界"}
世界简介：${cleanText(params.description, 700) || "无"}
世界设定：${cleanText(params.worldSetting, 1600) || "无"}
地点设计要求：${cleanText(params.locationDesignGuide, 900) || "无"}
当前地图层：${cleanText(params.mapSpaceName, 120) || "未命名地图层"}

区域资料：
${JSON.stringify(regions)}

地点资料：
${JSON.stringify(locations)}

必须保留每个区域 id。只返回合法 JSON，不要 Markdown，不要解释：
{
  "briefs": [
    {
      "id": "原区域 id",
      "landmarkSentences": [
        {
          "type": "independentLandmarkTypes 中的一个普通类型",
          "sentence": "只描述这一种关键地标的自然短句"
        }
      ],
      "backgroundSentence": "合并普通地貌、植被、道路和自然地标的自然短句"
    }
  ],
  "notes": []
}
`;
}

export function ensureChineseSentence(value: unknown) {
  const text = normalizeLocationImagePrompt(value).replace(/[。；，、]+$/g, "");
  return text ? `${text}。` : "";
}


export function appendFixedLocationImageStyle(
  prompt: unknown,
  worldImageStyle: unknown,
) {
  const base = ensureCreatorPanoramaProjection(prompt);
  const style = normalizeLocationImagePrompt(worldImageStyle, "共同画风");
  if (!base || !style || base.includes(style)) return base;
  const styleSentence = /^(使用|采用|画面|整体|画风)/.test(style)
    ? ensureChineseSentence(style)
    : `使用${style.replace(/[。；]+$/g, "")}。`;
  return normalizeLocationImagePrompt(`${base}\n\n${styleSentence}`);
}




export function inferLocationPanoramaKind(location: any): "室内" | "室外" {
  const existingPrompt = normalizeLocationImagePrompt(location?.imagePromptHint);
  if (/室内全景图/.test(existingPrompt)) return "室内";
  if (/室外全景图/.test(existingPrompt)) return "室外";

  const visualFacts = normalizeScenarioLocationVisualFacts(
    location?.visualFacts,
  );
  const text = [visualFacts?.spaceType, location?.description, location?.name]
    .map((value) => cleanText(value, 500))
    .filter(Boolean)
    .join(" ");
  if (
    /(室内|内部|屋内|房间|客房|卧室|起居室|教室|办公室|藏书室|大厅|会客厅|书店|商店|酒馆|旅馆|仓库|工坊|厨房|餐厅|殿内|馆内|店内)/.test(
      text,
    )
  ) {
    return "室内";
  }
  if (
    /(室外|户外|外部|门前|庭院|前庭|后院|广场|街道|小路|道路|参道|山道|桥|河岸|湖畔|树林|森林|山谷|原野|田地|码头|屋顶|露台)/.test(
      text,
    )
  ) {
    return "室外";
  }
  return "室外";
}


export function buildDeterministicLocationVisualBrief(params: {
  location: any;
  worldImageStyle?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
}) {
  if (previousLocationImagePrompt(params.location || {})) {
    throw new Error("旧图片句尚待按当前场景与连接重新整理，需要文字模型完成；旧稿已保留，未用机械兜底替换。");
  }
  const location = params.location || {};
  const name = cleanText(location.name, 80) || "当前地点";
  const visualFacts = normalizeScenarioLocationVisualFacts(
    location.visualFacts,
  );
  const panoramaKind = inferLocationPanoramaKind(location);
  const spaceType =
    cleanText(visualFacts?.spaceType, 160) ||
    (panoramaKind === "室内" ? "普通可进入的室内空间" : "普通可进入的室外空间");
  const sourceMode = cleanText(params.worldSourceMode, 40);
  const sourceName = cleanText(params.worldSourceName, 160);
  const sourcePrefix =
    sourceMode === "fanwork" && sourceName ? `《${sourceName}》中` : "";
  const sentences = [
    `画一张${sourcePrefix}“${name}”这处${spaceType}的第一人称360度等距柱状${panoramaKind}全景图。`,
    ensureChineseSentence(visualFacts?.viewpoint),
    ensureChineseSentence(visualFacts?.viewFocus),
  ];
  if (visualFacts?.visibleStructure?.length) {
    sentences.push(
      `主要可见结构包括${visualFacts.visibleStructure.join("、")}。`,
    );
  }
  if (visualFacts?.visibleObjects?.length) {
    sentences.push(`画面中可见${visualFacts.visibleObjects.join("、")}。`);
  }
  if (visualFacts?.visibleContinuation) {
    sentences.push(ensureChineseSentence(visualFacts.visibleContinuation));
  }
  (Array.isArray(location.directConnections) ? location.directConnections : [])
    .filter((connection: any) => connection && typeof connection === "object")
    .forEach((connection: any, index: number) => {
      const visibleFeature = cleanText(connection.visibleFeature, 180);
      const targetSpaceType =
        cleanText(connection.spaceType, 140) || "相邻空间";
      const entranceShape =
        visibleFeature || `与${targetSpaceType}相接的入口结构`;
      sentences.push(
        `${index === 0 ? "当前空间边缘" : "另一侧"}清晰可见一处${entranceShape}，入口另一侧只露出${targetSpaceType}紧邻边界的一小段空间，不展示更远地点。`,
      );
    });
  sentences.push("画面中没有人物，也不出现观看者身体。");
  return appendFixedLocationImageStyle(
    sentences.filter(Boolean).join(""),
    params.worldImageStyle,
  );
}


export function unwrapLocationVisualBriefs(parsed: any) {
  return Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.briefs)
      ? parsed.briefs
      : Array.isArray(parsed?.locations)
        ? parsed.locations
        : Array.isArray(parsed?.items)
          ? parsed.items
          : [];
}


export function matchLocationVisualBrief(rawBrief: any, targetLocations: any[]) {
  const rawId = cleanText(rawBrief?.id || rawBrief?.locationId, 80);
  if (rawId) {
    return targetLocations.find(
      (location) => cleanText(location?.id, 80) === rawId,
    );
  }
  const rawName = cleanText(rawBrief?.name || rawBrief?.locationName, 80);
  if (rawName) {
    const nameMatches = targetLocations.filter(
      (location) => cleanText(location?.name, 80) === rawName,
    );
    if (nameMatches.length === 1) return nameMatches[0];
  }
  const prompt = normalizeLocationImagePrompt(
    rawBrief?.scenePrompt ||
      rawBrief?.baseScenePrompt ||
      rawBrief?.imagePromptHint ||
      rawBrief?.prompt,
  );
  if (!prompt) return undefined;
  const promptMatches = targetLocations.filter((location) => {
    const id = cleanText(location?.id, 80);
    const name = cleanText(location?.name, 80);
    return Boolean(
      (id && prompt.includes(id)) || (name && prompt.includes(name)),
    );
  });
  return promptMatches.length === 1 ? promptMatches[0] : undefined;
}

export function registerCreatorPromptPreviewRoute(app: Express) {
  app.post("/api/creator-prompt-preview", async (req, res) => {
    if (process.env.NODE_ENV === "production") {
      res.status(404).json({ error: "创作者提示词预览仅在开发环境提供。" });
      return;
    }
    try {
      const body = req.body || {};
      const preview = buildCreatorPromptPreview(body);
      if (preview.step === 4) {
        const scenario = body.scenario || {};
        const settings = body.settings || {};
        const regions = Array.isArray(scenario.mapRegions)
          ? scenario.mapRegions
          : [];
        const locations = Array.isArray(scenario.presetLocations)
          ? scenario.presetLocations
          : [];
        const profiles = Array.isArray(scenario.characterProfiles)
          ? scenario.characterProfiles
          : [];
        const roster = Array.isArray(scenario.creativeBrief?.characterRoster)
          ? scenario.creativeBrief.characterRoster
          : [];
        const authorInstruction = Array.from(
          new Set(
            [
              cleanText(
                scenario.creativeBrief?.characterDesignInstruction,
                2000,
              ),
              cleanText(body.instruction, 2000),
            ].filter(Boolean),
          ),
        ).join("\n");
        const rosterPromptParams = {
          title: scenario.title,
          description: scenario.description,
          worldSetting: scenario.systemPrompt,
          planText: scenario.creativeBrief?.planText,
          creatorWish: scenario.creativeBrief?.wish,
          worldSourceMode: scenario.creativeBrief?.worldSourceMode,
          worldSourceName: scenario.creativeBrief?.worldSourceName,
          worldSpaceStructure: scenario.creativeBrief?.worldSpaceStructure,
          worldCharacterStructure: scenario.creativeBrief?.worldCharacterStructure,
          regions,
          locations,
          characterCount: scenario.creativeBrief?.characterCount,
          currentRoster: roster,
          currentProfiles: profiles,
          revisionInstruction: authorInstruction,
        };
        const rosterRegionalCall = preview.calls.find(
          (call) => call.id === "step4-roster-regional",
        );
        if (rosterRegionalCall && regions[0]) {
          rosterRegionalCall.prompt = applyRuntimePromptPatches(
            settings,
            buildCharacterRosterRegionalBatchPrompt({
              ...rosterPromptParams,
              batchRegions: [regions[0]],
              batchIndex: 0,
              batchCount: regions.length,
            }),
            {
              target: "text",
              promptId: "character-roster-regional-batch",
              label: "逐区查漏人物证据",
            },
          );
          rosterRegionalCall.repeat = `每个区域调用一次；同一阶段 ${regions.length} 个独立区域会一次全部启动。这里展示第 1/${regions.length} 个区域。`;
        }
        const rosterGlobalCall = preview.calls.find(
          (call) => call.id === "step4-roster-global",
        );
        if (rosterGlobalCall) {
          rosterGlobalCall.prompt = applyRuntimePromptPatches(
            settings,
            buildCharacterRosterGlobalSynthesisPrompt({
              ...rosterPromptParams,
              regionalCharacterPlans: regions.map((region: any) => ({
                regionId: cleanText(region?.id, 80),
                characters: roster
                  .filter(
                    (entry: any) =>
                      Array.isArray(entry?.sourceRegionIds) &&
                      entry.sourceRegionIds.includes(region?.id),
                  )
                  .map((entry: any) => ({
                    name: entry.name,
                    role: entry.role,
                    reason: entry.selectionReason,
                    supportingLocationIds: entry.supportingLocationIds,
                  })),
                uncoveredNeeds: [],
              })),
            }),
            {
              target: "text",
              promptId: "character-roster-global-synthesis",
              label: "统一确定人物名单",
            },
          );
          rosterGlobalCall.prompt +=
            "\n\n【实际执行时注入】前一批逐区查漏得到的完整人物证据。";
        }
        const profile = profiles[0] ||
          roster[0] || { id: "current_character", name: "当前人物" };
        const locationPromptParams = {
          title: scenario.title,
          description: scenario.description,
          worldSetting: scenario.systemPrompt,
          planText: scenario.creativeBrief?.planText,
          creatorWish: scenario.creativeBrief?.wish,
          worldSourceMode: scenario.creativeBrief?.worldSourceMode,
          worldSourceName: scenario.creativeBrief?.worldSourceName,
          regions,
          locations,
          roster,
          revisionInstruction: authorInstruction,
        };
        const locationCharacterCall = preview.calls.find(
          (call) => call.id === "step4-locations-character",
        );
        if (locationCharacterCall) {
          locationCharacterCall.prompt = applyRuntimePromptPatches(
            settings,
            buildCharacterWorldLocationPlanPrompt({
              ...locationPromptParams,
              character: profile,
            }),
            {
              target: "text",
              promptId: "character-world-location-plan",
              label: "逐人物查看全图选点",
            },
          );
          locationCharacterCall.repeat = `每位人物调用一次；同一阶段 ${Math.max(1, roster.length)} 位人物会一次全部启动。这里展示${cleanText(profile?.name, 80) || "当前人物"}。`;
        }
        const locationRegionCall = preview.calls.find(
          (call) => call.id === "step4-locations-region",
        );
        if (locationRegionCall && regions[0]) {
          const previewRoster = roster.length ? roster : [profile];
          const previewCharacterPlans = previewRoster.map((entry: any) => {
            const ids = Array.from(
              new Set(
                [
                  cleanText(entry?.primaryLocationId, 80),
                  ...(Array.isArray(entry?.frequentLocationIds)
                    ? entry.frequentLocationIds
                    : []),
                ]
                  .map((value) => cleanText(value, 80))
                  .filter((value) =>
                    locations.some(
                      (location: any) => cleanText(location?.id, 80) === value,
                    ),
                  ),
              ),
            );
            const fallbackIds = ids.length
              ? ids
              : locations
                  .slice(0, 3)
                  .map((location: any) => cleanText(location?.id, 80));
            return {
              characterId: cleanText(entry?.id, 80),
              assignments: fallbackIds.map((locationId, index) => ({
                locationId,
                weight: Math.max(30, 90 - index * 15),
                anchor: index === 0,
              })),
              coreSchedule: [],
              notes: [],
            };
          });
          const previewRegion =
            regions.find((region: any) =>
              previewCharacterPlans.some((plan) =>
                plan.assignments.some((assignment) =>
                  locations.some(
                    (location: any) =>
                      cleanText(location?.id, 80) === assignment.locationId &&
                      cleanText(location?.regionId, 80) ===
                        cleanText(region?.id, 80),
                  ),
                ),
              ),
            ) || regions[0];
          locationRegionCall.prompt = applyRuntimePromptPatches(
            settings,
            buildRegionCharacterConsolidationPrompt({
              ...locationPromptParams,
              region: previewRegion,
              characterPlans: previewCharacterPlans,
            }),
            {
              target: "text",
              promptId: "region-character-consolidation",
              label: "按区域整理人物名额",
            },
          );
          locationRegionCall.prompt +=
            "\n\n【实际执行时注入】全部人物在本区域真实选择的名额、权重和 a/f 标记。";
          locationRegionCall.repeat = `每个有名额的区域调用一次；同一阶段所有独立区域会一次全部启动。这里展示${cleanText(previewRegion?.name, 80) || "当前区域"}。`;
          const locationCapacityCall = preview.calls.find(
            (call) => call.id === "step4-locations-capacity",
          );
          if (locationCapacityCall) {
            locationCapacityCall.prompt = applyRuntimePromptPatches(
              settings,
              buildCharacterCapacityRelocationPrompt({
                ...locationPromptParams,
                characterPlans: previewCharacterPlans,
              }),
              {
                target: "text",
                promptId: "character-location-capacity-relocation",
                label: "人物地点容量搬迁",
              },
            );
            locationCapacityCall.prompt +=
              "\n\n【实际执行时注入】只有真实人物选点造成区域容量溢出时才会发送；无溢出则跳过。";
          }
        }
        const dossierCall = preview.calls.find(
          (call) => call.id === "step4-dossiers",
        );
        if (dossierCall) {
          const dossierScenario = {
            ...scenario,
            creativeBrief: scenario.creativeBrief
              ? { ...scenario.creativeBrief, characterRoster: roster }
              : scenario.creativeBrief,
          };
          dossierCall.prompt = applyRuntimePromptPatches(
            settings,
            buildCharacterDossierPrompt({
              request: [
                `请为${profile.name || "当前人物"}整理完整人物档案。`,
                profile.role || profile.identity
                  ? `这个人的身份是${profile.role || profile.identity}。`
                  : "",
                "活动地点和核心作息已经作为当前人物的结构化资料附在世界中，请据此整理 presenceRules，但不要把地点清单机械抄进性格、经历或关系。",
                "人物要符合已经确认的世界设定，不要安排未来故事。",
              ]
                .filter(Boolean)
                .join(""),
              revision: authorInstruction,
              currentProfile: profile,
              scenario: dossierScenario,
            }),
            {
              target: "text",
              promptId: "character-dossier",
              label: "character dossier generation",
              rulebookInsertBefore: "只返回 JSON：",
            },
          );
        }
      }
      res.json(preview);
    } catch (error: any) {
      console.error("Creator prompt preview failed:", error);
      res
        .status(400)
        .json({ error: error?.message || "创作者提示词预览失败。" });
    }
  });
}

export function registerGenerateIllustratedMapVisualBriefsRoute(app: Express) {

  app.post("/api/generate-illustrated-map-visual-briefs", async (req, res) => {
    const {
      title,
      description,
      worldSetting,
      locationDesignGuide,
      scenarioImagePrompt,
      illustratedMapArtGuide,
      mapSpaceName,
      regions,
      locations,
      settings,
    } = req.body || {};
    const targetRegions = Array.isArray(regions)
      ? regions
          .filter((region: any) => region && typeof region === "object")
          .slice(0, 40)
      : [];
    if (!targetRegions.length) {
      return res
        .status(400)
        .json({ error: "这个地图层还没有可以整理的区域。" });
    }
    if (!hasUsableScenarioTextModel(settings)) {
      return res
        .status(400)
        .json({ error: "绘卷地图画面说明需要可用的文字模型。" });
    }

    const expectedIds = targetRegions
      .map((region: any) => cleanText(region?.id, 80))
      .filter(Boolean)
      .sort();
    let lastReason = "文字模型没有返回完整的区域图片句。";
    const retainedBriefById = new Map<
      string,
      ReturnType<typeof normalizeIllustratedMapVisualBrief>
    >();
    let retainedNotes: string[] = [];
    const playerMapStyle =
      cleanText(illustratedMapArtGuide, 1200) ||
      cleanText(scenarioImagePrompt, 1200);

    const sendCompletedBriefs = () =>
      res.json({
        sharedMapStyle: playerMapStyle,
        briefs: targetRegions.map((region: any) => ({
          id: cleanText(region?.id, 80),
          ...retainedBriefById.get(cleanText(region?.id, 80)),
        })),
        notes: retainedNotes,
      });

    const acceptBriefs = (parsed: any) => {
      if (Array.isArray(parsed?.notes)) {
        retainedNotes = parsed.notes
          .map((note: unknown) => cleanText(note, 180))
          .filter(Boolean)
          .slice(0, 2);
      }
      unwrapIllustratedMapVisualBriefs(parsed).forEach((rawBrief: any) => {
        const id = cleanText(rawBrief?.id || rawBrief?.regionId, 80);
        if (!expectedIds.includes(id) || retainedBriefById.has(id)) return;
        const region = targetRegions.find(
          (candidate: any) => cleanText(candidate?.id, 80) === id,
        );
        const regionLocations = (
          Array.isArray(locations) ? locations : []
        ).filter((location: any) => cleanText(location?.regionId, 80) === id);
        const normalized = normalizeIllustratedMapVisualBrief(
          rawBrief,
          region,
          regionLocations,
        );
        if (normalized.mapPrompt) retainedBriefById.set(id, normalized);
      });
    };

    try {
      acceptBriefs(
        await generateScenarioJsonObject(
          buildIllustratedMapVisualBriefPrompt({
            title,
            description,
            worldSetting,
            locationDesignGuide,
            mapArtGuide: playerMapStyle,
            mapSpaceName,
            regions: targetRegions,
            locations: Array.isArray(locations) ? locations : [],
          }),
          settings,
          "illustrated map visual brief generation",
          {
            retries: 0,
            timeoutMs: 180000,
            maxCompletionTokens: Math.min(
              5000,
              Math.max(1600, targetRegions.length * 260),
            ),
            reasoningEffort: "low",
            promptId: "illustrated-map-visual-briefs",
            streamOutput: true,
          },
        ),
      );
      if (expectedIds.every((id) => retainedBriefById.has(id))) {
        return sendCompletedBriefs();
      }
      lastReason = `文字模型返回的绘卷说明不完整：区域 ${retainedBriefById.size}/${expectedIds.length}。`;
    } catch (error) {
      lastReason =
        cleanText(
          error instanceof Error ? error.message : String(error),
          400,
        ) || lastReason;
    }

    const missingRegionIds = expectedIds.filter(
      (id) => !retainedBriefById.has(id),
    );
    missingRegionIds.forEach((regionId) => {
      const region = targetRegions.find(
        (candidate: any) => cleanText(candidate?.id, 80) === regionId,
      );
      const regionLocations = (
        Array.isArray(locations) ? locations : []
      ).filter(
        (location: any) => cleanText(location?.regionId, 80) === regionId,
      );
      const fallback = normalizeIllustratedMapVisualBrief(
        {},
        region,
        regionLocations,
      );
      if (fallback.mapPrompt) retainedBriefById.set(regionId, fallback);
    });
    if (expectedIds.every((id) => retainedBriefById.has(id))) {
      if (missingRegionIds.length) {
        retainedNotes = [
          ...retainedNotes,
          `${missingRegionIds.length} 个漏项使用已有可见资料机械补齐。`,
        ].slice(0, 2);
      }
      return sendCompletedBriefs();
    }
    lastReason = `一次文字调用和机械补齐后仍不完整：区域 ${retainedBriefById.size}/${expectedIds.length}。`;

    return res.status(502).json({
      error: `绘卷地图画面说明生成失败：${lastReason}`,
    });
  });
}

export function registerGenerateLocationVisualBriefsRoute(app: Express) {

  app.post("/api/generate-location-visual-briefs", async (req, res) => {
    const {
      title,
      description,
      worldSetting,
      worldImageStyle,
      worldTimeOfDay,
      worldSourceMode,
      worldSourceName,
      locationDesignGuide,
      targetRegion,
      targetRegions,
      locations,
      generationInstruction,
      creatorSession,
      creatorKnowledge,
      settings,
    } = req.body || {};
    const targetLocations = Array.isArray(locations) ? locations : [];
    if (targetRegions !== undefined) {
      try {
        assertCreatorRegionRequest(targetRegions);
        if (targetLocations.some((location: any) => !targetRegions.some((region: any) => region.id === location?.regionId))) {
          throw new Error("作画说明包含本批区域之外的地点。");
        }
      } catch (error) {
        return res.status(400).json({ error: (error as Error).message });
      }
    }
    if (!targetLocations.length) {
      return res
        .status(400)
        .json({ error: "这个区域还没有可以整理画面的地点。" });
    }
    if (targetLocations.length > MAX_PRESET_LOCATIONS) {
      return res.status(400).json({
        error: `单次最多整理 ${MAX_PRESET_LOCATIONS} 个地点，本次未生成任何图片句。`,
      });
    }
    const locationIds = targetLocations.map((location: any) => cleanText(location?.id, 80));
    if (
      targetLocations.some((location: any) => !location || typeof location !== "object" || Array.isArray(location)) ||
      locationIds.some((id: string) => !id) ||
      new Set(locationIds).size !== locationIds.length
    ) {
      return res.status(400).json({ error: "每个地点必须提供唯一且非空的 id，本次未生成任何图片句。" });
    }
    try {
      normalizeLocationImagePrompt(worldImageStyle, "共同画风");
      targetLocations.forEach((location: any) => {
        normalizeLocationImagePrompt(location.imagePromptHint, `地点“${cleanText(location.name, 80) || location.id}”的图片句`);
        previousLocationImagePrompt(location);
      });
    } catch (error: any) {
      return res.status(400).json({ error: error.message });
    }

    try {
      const hasTextModel = hasUsableScenarioTextModel(settings);
      const acceptedById = new Map<string, string>();
      const failedById = new Map<string, string>();
      const modelNotes: string[] = [];
      const modelErrors: string[] = [];
      const diagnosticAttempts: unknown[] = [];
      // Keep the original single-region behavior, but never let a multi-region
      // topology batch turn into one 20+ location request that hits the
      // provider activity deadline. The prompt and output contract stay the
      // same; only the transport batch is bounded.
      const batchSize = targetRegions
        ? Math.min(8, LOCATION_VISUAL_BRIEF_BATCH_SIZE)
        : LOCATION_VISUAL_BRIEF_BATCH_SIZE;
      const batches = [];
      for (let offset = 0; offset < targetLocations.length; offset += batchSize) {
        batches.push(targetLocations.slice(offset, offset + batchSize));
      }
      await Promise.all(batches.map(async batchLocations => {
        const rejectedById = new Map<string, string>();
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const pendingLocations = batchLocations.filter(
            (location: any) => !acceptedById.has(cleanText(location.id, 80))
              && !failedById.has(cleanText(location.id, 80)),
          );
          if (!pendingLocations.length) break;
          try {
            // Only the regions of this batch, and no world-level or unconfirmed
            // entries: image sentences take visible, settled facts only.
            const batchRegionIds = [...new Set(pendingLocations
              .map((location: any) => cleanText(location?.regionId, 80) || cleanText(targetRegion?.id, 80))
              .filter(Boolean))] as string[];
            const regionKnowledge = buildScopedKnowledgePrompt(
              knowledgeEntriesOf(creatorKnowledge).length ? creatorKnowledge : currentCreatorKnowledge(),
              { regionIds: batchRegionIds, includeWorld: false, types: ["fact", "author_design"] },
              2400,
            );
            const prompt = buildLocationVisualBriefPrompt({
              title,
              description,
              worldSetting,
              worldImageStyle,
              worldTimeOfDay,
              worldSourceMode,
              worldSourceName,
              locationDesignGuide,
              targetRegion,
              targetRegions,
              locations: pendingLocations,
              generationInstruction,
              creatorSession,
              regionKnowledge,
            });
            const retryReasons = pendingLocations
              .map(location => cleanText(location.id, 80))
              .filter(id => rejectedById.has(id))
              .slice(0, 6)
              .map(id => `${id}：${rejectedById.get(id)}`);
            const attemptPrompt =
              attempt === 0
                ? prompt
                : `${prompt}

[同次点击内补齐]
上一次返回后仍有地点没有合格图片句。本次输入只包含尚未完成的地点，请逐一核对 id，每个地点返回非空的 content，以及按需填写的 lighting（固定光源或连接空间须填写，普通自然采光地点可留空 ""）${cleanText(worldTimeOfDay, 20) ? `；若填写 lighting，时刻必须是“${cleanText(worldTimeOfDay, 20)}”` : ""}。${retryReasons.length ? `\n上一稿被打回的原因：${retryReasons.join("；")}。` : ""}`;
            const parsed = await generateScenarioJsonObject(
              attemptPrompt,
              settings,
              "location visual brief generation",
              {
                retries: 0,
                timeoutMs: 300000,
                ...(targetRegions ? { activityTimeoutMs: 300000 } : {}),
                maxCompletionTokens: Math.min(
                  32000,
                  Math.max(2200, pendingLocations.length * 1800),
                ),
                reasoningEffort: "low",
                promptId: "location-visual-briefs",
                rulebookMode: "custom-only",
                webSearch: false,
                streamOutput: true,
              },
            );
            if (process.env.NODE_ENV === "development") {
              diagnosticAttempts.push({ attempt, locations: pendingLocations.map((location: any) =>
                ({ id: location.id, name: location.name })), prompt: attemptPrompt, parsed });
            }
            unwrapLocationVisualBriefs(parsed).forEach((rawBrief: any) => {
              const location = matchLocationVisualBrief(
                rawBrief,
                pendingLocations,
              );
              if (!location) return;
              const id = cleanText(location.id, 80);
              if (acceptedById.has(id) || failedById.has(id)) return;
              try {
                // RULES T15/T17 (rev 2026-12-20): content is required; lighting is optional
                // for ordinary natural-light scenes and required for fixed-light or connector scenes.
                if (
                  typeof rawBrief?.content !== "string" ||
                  (rawBrief?.lighting !== undefined &&
                    rawBrief?.lighting !== null &&
                    typeof rawBrief?.lighting !== "string")
                ) return;
                const style = normalizeLocationImagePrompt(worldImageStyle, "共同画风");
                const stripStyle = (value: string) => {
                  let text = normalizeLocationImagePrompt(value).replaceAll(CREATOR_PANORAMA_EYE_LEVEL, "").trim();
                  // Compatibility for old exact suffixes; never fuzzy-rewrite scene prose.
                  while (style && text.endsWith(style)) text = text.slice(0, -style.length).trimEnd();
                  return text;
                };
                const content = stripStyle(rawBrief.content);
                const lighting = typeof rawBrief.lighting === "string" ? stripStyle(rawBrief.lighting) : "";
                if (!content) return;
                // One cheap retry when the lighting names a time other than the world's.
                const regionId = cleanText(location?.regionId, 80) || cleanText(targetRegion?.id, 80);
                const sceneFixedLight =
                  location?.lightMode === "fixed" || Boolean(cleanText(location?.fixedLight, 300));
                const regionFixedLight = [targetRegion, ...(Array.isArray(targetRegions) ? targetRegions : [])]
                  .some((region: any) => cleanText(region?.id, 80) === regionId && cleanText(region?.fixedLight, 300));
                const fixedLight = sceneFixedLight || (location?.lightMode !== "world" && regionFixedLight);
                const isConnector = location?.generationMode === "connector";
                if (!lighting && (fixedLight || isConnector)) {
                  rejectedById.set(
                    id,
                    isConnector
                      ? "连接空间需要以“和参考图是同一时刻。”写明光影"
                      : "固定光源地点需要写明本地光源",
                  );
                  return;
                }
                if (lighting && !fixedLight && conflictsWithWorldTimeOfDay(lighting, worldTimeOfDay)) return;
                // RULES T16/T18: same retry for direction words and negative
                // closing sentences in content. Only the first attempt is
                // filtered, so a good scene is never lost to a stray term.
                if (attempt === 0) {
                  const violation = sceneProseViolation(content);
                  if (violation) {
                    rejectedById.set(id, violation);
                    return;
                  }
                }
                // Only connector scenes are drawn from reference images; a text scene that
                // talks about one would describe a picture the image model never gets.
                if (location?.generationMode !== "connector" && /参考图/.test(`${content}${lighting}`)) {
                  rejectedById.set(id, "这个地点按文字画，没有参考图，直接写看得见的样子");
                  return;
                }
                const promptValue = composeCreatorVisualBrief(content, lighting);
                if (isUsableLocationVisualBrief(promptValue, location)) {
                  acceptedById.set(id, promptValue);
                }
              } catch (error) {
                if (!(error instanceof LocationImagePromptBudgetError)) throw error;
                failedById.set(id, error.message);
              }
            });
            if (Array.isArray(parsed?.notes)) {
              modelNotes.push(
                ...parsed.notes
                  .map((note: unknown) => cleanText(note, 160))
                  .filter(Boolean),
              );
            }
          } catch (error) {
            if (error instanceof LocationImagePromptBudgetError) throw error;
            modelErrors.push(
              cleanText(
                error instanceof Error ? error.message : String(error),
                300,
              ),
            );
          }
        }
      }));
      targetLocations.forEach((location: any) => {
        const id = cleanText(location.id, 80);
        if (acceptedById.has(id) || failedById.has(id)) return;
        failedById.set(id, !hasTextModel
          ? "没有可用文字模型，未生成或替换场景说明。"
          : modelErrors.at(-1) || "文字模型未返回对应地点的非空作画正文，原稿未被机械短句替换。");
      });
      if (process.env.NODE_ENV === "development") {
        try {
          const directory = path.join(process.cwd(), "output", "diagnostics");
          await fs.mkdir(directory, { recursive: true });
          await fs.writeFile(path.join(directory, `creator-visual-brief-${Date.now()}-${randomUUID()}.json`),
            JSON.stringify({ region: targetRegion?.name, worldImageStyle, attempts: diagnosticAttempts,
              acceptedIds: [...acceptedById.keys()], failures: Object.fromEntries(failedById), modelErrors }, null, 2));
        } catch (error) {
          console.warn("[creator-visual-brief] Diagnostic write failed; generation result retained.", String(error));
        }
      }
      const failures = targetLocations.flatMap((location: any) => {
        const id = cleanText(location.id, 80);
        const error = failedById.get(id);
        return error ? [{ id, name: cleanText(location.name, 80) || id, error }] : [];
      });
      if (!acceptedById.size) {
        return res.status(502).json({
          error: `地点图片句生成失败：${failures.slice(0, 3).map((failure: any) => `${failure.name}：${failure.error}`).join("；")}`,
          failures,
        });
      }
      const notes = [...new Set(modelNotes)].slice(0, 2);
      if (modelErrors.length && !failures.length) {
        notes.push(
          "文字模型首次请求出现临时错误，系统已在同次点击内完成补齐。",
        );
      }
      return res.json({
        briefs: targetLocations.flatMap((location: any) => {
          const id = cleanText(location.id, 80);
          const imagePromptHint = acceptedById.get(id);
          return imagePromptHint ? [{ id, imagePromptHint }] : [];
        }),
        ...(failures.length ? { failures } : {}),
        notes: notes.slice(0, 3),
      });
    } catch (error: any) {
      console.error(
        "Location visual brief generation failed:",
        error?.message || error,
      );
      res.status(502).json({
        error: `地点图片句生成失败：${cleanText(error?.message, 500) || "文字模型没有返回可用结果。"}`,
      });
    }
  });
}
