import { IMAGE_PROMPT_QUALITY_RULE } from "../src/lib/imagePromptRules";
import { normalizeLocationImagePrompt } from "./locationImagePrompt";

export const CREATOR_PANORAMA_PROMPT_VERSION = "content-lighting-t27-20261225";
export const CREATOR_PANORAMA_PREFIX =
  "生成一张360度球形全景图，采用2:1的等距柱状展开（equirectangular panorama）";
export const CREATOR_PANORAMA_ENDING = "注意是360全景图，需要让图片左右两边接上。";
export const CREATOR_PANORAMA_EYE_LEVEL = "视角是普通人站立的眼睛高度。";
// RULES T20/T23 (2026-12-20 reconfirmed by owner): the empty scene is stated once here, not argued for in the brief.
export const CREATOR_PANORAMA_EMPTY_SCENE = "画面里没有人。";
export const CREATOR_PANORAMA_SIGNAGE = "除明确指定的标识外，不要添加带字的条幅、挂轴、对联或装饰性题字。";

export type ConnectorSceneReference = { sceneId: string; description: string };

export function connectorReferenceIntroduction(descriptions: readonly string[]) {
  if (![1, 2].includes(descriptions.length) || descriptions.some(value => !value.trim())) {
    throw new Error("连接图必须提供两端的普通地点说明。");
  }
  // RULES G38: a room at the end of a path is drawn from its one neighbour.
  // 2026-11-24 (RULES G53): the passage is its own place; the references only fix what its exits look out on.
  const own = "这里是另一处地方，参考图只用来让出口外看到的那一角和它接上。";
  if (descriptions.length === 1) return `参考图是${descriptions[0].trim().replace(/[。！!？?]+$/u, "")}。${own}`;
  return `第一张参考图是${descriptions[0].trim().replace(/[。！!？?]+$/u, "")}，第二张参考图是${descriptions[1].trim().replace(/[。！!？?]+$/u, "")}。${own}`;
}

export function composeCreatorVisualBrief(content: string, lighting = "") {
  const body = normalizeLocationImagePrompt(content).replaceAll(CREATOR_PANORAMA_EYE_LEVEL, "").trim();
  const light = normalizeLocationImagePrompt(lighting).replaceAll(CREATOR_PANORAMA_EYE_LEVEL, "").trim();
  if (!body) throw new Error("场景说明缺少画面内容。");
  return normalizeLocationImagePrompt([body, CREATOR_PANORAMA_EYE_LEVEL, light].filter(Boolean).join("\n\n"));
}

const timeGroups = [
  ["清晨", "早晨", "早上"], ["上午"], ["正午", "中午"],
  ["午后", "下午"], ["黄昏", "傍晚"], ["夜晚", "夜间", "夜里", "晚上"],
  ["深夜"], ["凌晨"],
];
const DAYTIME_UMBRELLA_TERMS = ["白天", "日间", "白昼"];
const DAYTIME_COMPATIBLE_GROUPS = [1, 2, 3]; // 上午 / 正午 / 午后

export function conflictsWithWorldTimeOfDay(lighting: string, worldTimeOfDay: unknown) {
  const time = String(worldTimeOfDay || "").trim();
  if (!time) return false;
  const matched = timeGroups.filter(group => group.some(term => time.includes(term)));
  const isDaytimeUmbrella =
    matched.length === 0 && DAYTIME_UMBRELLA_TERMS.some(term => time.includes(term));
  const allowed = isDaytimeUmbrella
    ? DAYTIME_COMPATIBLE_GROUPS.map(index => timeGroups[index])
    : matched;
  return timeGroups.some(group => !allowed.includes(group) &&
    group.some(term => lighting.includes(term)));
}

// RULES T16/T18: the painter places exits itself, and a closed scene is told by
// what is there, not by what is missing. Content only — lighting may name the
// side the light comes from. "一头……另一头……" stays allowed.
// A direction is not by itself a camera instruction. Check each occurrence in
// its own clause: “吧台后方” can coexist with a later, unanchored “后方”.
const sceneDirectionPattern = /前方|后方|背后|身后|左侧|右侧|正面|左边|右边|一侧/gu;
const viewerOrUnanchored = /(?:^|[，。！？；：、,.!?;:\n“「（(]|镜头|相机|摄像机|视点|视角|画面|视野|观察者|观看者|观者|玩家|你|我们|我|另|通入|通往|位于|在|是|从|往|向|和|与)的?[正斜侧]?$/u;
// T16 also leaves the placement of explicit exits to the painter, even when
// the sentence names a landmark (“广场左侧有一道长廊入口”).
const positionedExit = /^的?(?:敞开着?|开着|留着|设有|有|是|开了|一[扇道处])[^，。！？；：、,.!?;:\n]{0,8}(?:入口|出口|门洞|门口|门(?!帘|牌|神|环|锁)|路口|通道)/u;

function misplacedDirections(text: string) {
  const found = new Set<string>();
  for (const match of text.matchAll(sceneDirectionPattern)) {
    const before = text.slice(0, match.index).trimEnd();
    const after = text.slice(match.index + match[0].length).trimStart();
    if (viewerOrUnanchored.test(before) || positionedExit.test(after)) found.add(match[0]);
  }
  return [...found];
}

const sceneNegationTerms = ["没有通向", "没有别的", "没有其他", "没有另外"];
// "没有居住起居的陈设" is the same closed-scene sentence with a noun instead of
// 门/路. Only a short, comma-free gap is matched, so ordinary prose that happens
// to use 没有 elsewhere is left alone.
const sceneNegationPattern = /没有[^，。；]{0,12}?(陈设|家具|物件|装饰|摆设|门窗|开口|出口|通道)/u;

export function sceneProseViolation(content: unknown) {
  const text = String(content || "");
  const direction = misplacedDirections(text);
  if (direction.length) {
    return `为画师安排了方位（${direction.join("、")}），改写成立足物件本身的关系`;
  }
  const negation = sceneNegationTerms.filter(term => text.includes(term));
  const pattern = text.match(sceneNegationPattern);
  if (negation.length || pattern) {
    return `用了否定式封闭句（${pattern?.[0] || negation.join("、")}），只写其余地方有什么`;
  }
  return "";
}

// Identify this shared envelope at the public image exit, including author additions.
export function isAssembledCreatorPanoramaPrompt(prompt: string) {
  return prompt.trimStart().startsWith(CREATOR_PANORAMA_PREFIX) &&
    prompt.includes(`\n\n${CREATOR_PANORAMA_ENDING}`);
}

// Only the stock sentences explicitly removed by the author; retain scene facts.
export function prepareCreatorPanoramaContent(text: string) {
  return [
    "画面无人，没有文字、界面或边框。",
    "只画当前提示中明确要求的可见内容。",
    "场景围绕同一个视点展开，画面呈现完整的一圈环境，包括视点身后的景物。",
  ].reduce((result, sentence) => result.replaceAll(sentence, ""), text)
    .replaceAll("视点位于", "画面内容是")
    .trim();
}

export function isCreatorSceneImage(scene: any) {
  const flags = scene?.state?.flags;
  return flags?.openingWorldPackage === true ||
    flags?.autoOpeningScene === true ||
    Boolean(String(flags?.presetLocationId || "").trim());
}

export function usesCreatorPanoramaPrompt(
  scene: any,
  settings: any,
  creatorImageMode?: "panorama",
) {
  return creatorImageMode === "panorama" || settings?.enablePanorama !== false;
}

// Only move an exact style suffix. Never summarize or rewrite the LLM's scene.
export function splitCreatorVisualBrief(brief: unknown, worldStyle: unknown) {
  const raw = normalizeLocationImagePrompt(brief);
  const style = normalizeLocationImagePrompt(worldStyle, "共同画风");
  let content = raw;
  while (style && content.endsWith(style)) content = content.slice(0, -style.length).trimEnd();
  return { content, style };
}

export function assembleCreatorPanoramaPrompt(params: {
  brief: unknown;
  worldStyle?: unknown;
  upper?: string;
  surfaces?: string;
  referenceDescriptions?: readonly string[];
}) {
  const original = splitCreatorVisualBrief(params.brief, params.worldStyle);
  let content = prepareCreatorPanoramaContent(original.content);
  if (params.referenceDescriptions) {
    // The upload-bound metadata is authoritative, including for older preview prose.
    content = content.replace(/^第一张参考图是[^\n]+。\s*/u, "");
  }
  let hasEyeLevel = false;
  content = content.replaceAll(CREATOR_PANORAMA_EYE_LEVEL, () => {
    if (hasEyeLevel) return "";
    hasEyeLevel = true;
    return CREATOR_PANORAMA_EYE_LEVEL;
  });
  const style = prepareCreatorPanoramaContent(original.style);
  if (!content) throw new Error("缺少完整场景说明，请先生成场景文字。");
  const quality = !content.includes(IMAGE_PROMPT_QUALITY_RULE) && !style.includes(IMAGE_PROMPT_QUALITY_RULE)
    ? IMAGE_PROMPT_QUALITY_RULE : "";
  return normalizeLocationImagePrompt([
    CREATOR_PANORAMA_PREFIX,
    params.referenceDescriptions ? connectorReferenceIntroduction(params.referenceDescriptions) : "",
    content,
    content.includes(CREATOR_PANORAMA_EMPTY_SCENE) ? "" : CREATOR_PANORAMA_EMPTY_SCENE,
    content.includes(CREATOR_PANORAMA_SIGNAGE) || style.includes(CREATOR_PANORAMA_SIGNAGE) ? "" : CREATOR_PANORAMA_SIGNAGE,
    style,
    quality,
    CREATOR_PANORAMA_ENDING,
  ].filter(Boolean).join("\n\n"));
}
