// RULES G30 revised 2026-11-13 (owner: "让玩家填几个栏目……最后再加一个自由输入"):
// optional fields for source, art style and world size. Empty means "AI decides";
// nothing here blocks starting. The fields become part of the player's first chat
// message, and later show what the AI settled so the player can change it.
import { MAX_WORLD_REGION_COUNT } from "../src/lib/creativeWorldSize";

export type CreatorSetupFields = {
  source: "" | "original" | "fanwork";
  sourceName: string;
  style: "" | "custom" | (typeof CREATOR_STYLE_PRESETS)[number]["id"];
  styleText: string;
  size: "" | "custom" | (typeof CREATOR_SIZE_PRESETS)[number]["id"];
  sizeCount: string;
};

export const EMPTY_CREATOR_SETUP_FIELDS: CreatorSetupFields = {
  source: "", sourceName: "", style: "", styleText: "", size: "", sizeCount: "",
};

// Style presets describe drawing/rendering feel and optional overall lighting quality
// (e.g. 光影层次分明), without locking the world into a fixed time of day (RULES T19 rev 2026-12-20).
export const CREATOR_STYLE_PRESETS = [
  {
    id: "anime",
    label: "日系动漫",
    text: "日系二维动漫背景画风，线条干净，赛璐璐上色，色彩明快。",
    characterText: "日系二维动漫人物立绘画风，线条干净利落，赛璐璐平涂与清晰明暗二分，色彩明快，五官与服饰结构清晰。",
  },
  {
    id: "anime_cg",
    label: "动画电影CG",
    text: "现代高质量二维动漫背景，采用温暖精致的动画电影CG质感。线条清晰干净，没有细碎颗粒笔触，色彩自然柔和、光影层次分明。",
    characterText: "现代高质量二维动漫电影CG人物立绘画风，线条清晰干净，没有细碎颗粒笔触，色彩自然柔和、光影层次分明，五官与服饰造型精致耐看。",
  },
  {
    id: "watercolor",
    label: "水彩绘本",
    text: "水彩绘本画风，颜色柔和透明，边缘有自然的水彩晕染。",
    characterText: "水彩绘本人物立绘画风，线条轻柔清晰，颜色柔和透明，带有自然的水彩晕染质感。",
  },
  {
    id: "realistic",
    label: "写实",
    text: "写实风格的数字绘画，比例和透视真实，色彩自然。",
    characterText: "写实风格的数字人物立绘绘画，人体比例与五官结构真实自然，色彩与布料质感自然。",
  },
  {
    id: "pixel",
    label: "像素",
    text: "像素画风，像素清晰可见，色块分明，色彩数量有限。",
    characterText: "像素人物立绘画风，像素清晰可见，色块分明，轮廓利落，色彩数量有限。",
  },
] as const;

/**
 * Derive a matching standalone character-portrait style from a scene art guide,
 * stripping background-scenery phrasing ("动漫背景画风", "远处自然概括成大块色彩")
 * so character portraits do not receive conflicting scenery instructions.
 */
export function deriveCharacterArtGuideFromSceneStyle(sceneArtGuide: string): string {
  const trimmed = String(sceneArtGuide || "").trim();
  if (!trimmed) return "";
  const preset = CREATOR_STYLE_PRESETS.find((item) => item.text === trimmed);
  if (preset) return preset.characterText;
  const adapted = trimmed
    .replace(/二维动漫背景画风/g, "二维动漫人物立绘画风")
    .replace(/动漫背景风格/g, "动漫人物立绘风格")
    .replace(/二维动漫背景/g, "二维动漫人物立绘")
    .replace(/背景画风/g, "人物立绘画风")
    .replace(/背景风格/g, "人物立绘风格")
    .replace(/[，,、；;。]?\s*近处大件主体造型讲究有设计感[，,、；;。]?/g, "")
    .replace(/[，,、；;。]?\s*远处自然概括成大块色彩[，,、；;。]?/g, "")
    .replace(/[，,、；;。]?\s*空间透视自然优雅[，,、；;。]?/g, "")
    .replace(/[，,]{2,}/g, "，")
    .replace(/^[，,；;。]+/, "")
    .trim();
  return adapted || trimmed;
}

export const CREATOR_SIZE_PRESETS = [
  { id: "small", label: "小", hint: "约 4 个区域", count: 4 },
  { id: "medium", label: "中", hint: "约 8 个区域", count: 8 },
  { id: "large", label: "大", hint: "20 个区域以上", count: 20 },
] as const;

export function creatorSetupStyleText(fields: CreatorSetupFields): string {
  if (fields.style === "custom") return fields.styleText.trim();
  return CREATOR_STYLE_PRESETS.find(preset => preset.id === fields.style)?.text || "";
}

export function creatorSetupRegionCount(fields: CreatorSetupFields): number | undefined {
  if (fields.size === "custom") {
    const count = Number(fields.sizeCount.trim());
    return Number.isInteger(count) && count >= 1 && count <= MAX_WORLD_REGION_COUNT ? count : undefined;
  }
  return CREATOR_SIZE_PRESETS.find(preset => preset.id === fields.size)?.count;
}

/** One line per filled field, in the words the planner prompt already understands. */
export function creatorSetupFieldLines(fields: CreatorSetupFields): string[] {
  const lines: string[] = [];
  const name = fields.sourceName.trim().replace(/^《|》$/g, "");
  if (fields.source === "original") lines.push("来源：原创世界");
  if (fields.source === "fanwork") lines.push(name ? `来源：同人，参考作品《${name}》` : "来源：同人（作品名见上文）");
  const style = creatorSetupStyleText(fields);
  if (style) lines.push(`画风（原话照用，不要删改）：${style}`);
  const count = creatorSetupRegionCount(fields);
  if (count) {
    const preset = CREATOR_SIZE_PRESETS.find(item => item.id === fields.size);
    lines.push(preset?.id === "large" ? `世界大小：${count} 个区域以上` : preset ? `世界大小：约 ${count} 个区域` : `世界大小：${count} 个区域`);
  }
  return lines;
}

/** First message: free text plus the filled fields. Empty string when nothing was given. */
export function creatorSetupFirstMessage(freeText: string, fields: CreatorSetupFields): string {
  const text = freeText.trim(), lines = creatorSetupFieldLines(fields);
  if (!lines.length) return text;
  return [text || "按下面的设定做一个世界。", "【我在栏目里定好的，请照用】", ...lines].join("\n");
}

/** Fields showing what the AI settled, so the player can see and change it. */
export function creatorSetupFieldsFromSuggestion(setup?: {
  worldSourceMode?: string; worldSourceName?: string; artGuide?: string; regionCount?: number;
}): CreatorSetupFields {
  if (!setup) return EMPTY_CREATOR_SETUP_FIELDS;
  const artGuide = (setup.artGuide || "").trim();
  const preset = CREATOR_STYLE_PRESETS.find(item => item.text === artGuide);
  const regionCount = Number(setup.regionCount || 0);
  const sizePreset = CREATOR_SIZE_PRESETS.find(item => item.count === regionCount);
  return {
    source: setup.worldSourceMode === "original" || setup.worldSourceMode === "fanwork" ? setup.worldSourceMode : "",
    sourceName: setup.worldSourceName || "",
    style: preset ? preset.id : artGuide ? "custom" : "", styleText: preset ? "" : artGuide,
    size: sizePreset ? sizePreset.id : regionCount > 0 ? "custom" : "",
    sizeCount: !sizePreset && regionCount > 0 ? String(regionCount) : "",
  };
}

/** Change request sent to the planner when the player edits fields after the AI filled them. */
export function creatorSetupChangeMessage(before: CreatorSetupFields, after: CreatorSetupFields): string {
  const was = new Set(creatorSetupFieldLines(before));
  const changed = creatorSetupFieldLines(after).filter(line => !was.has(line));
  if (!changed.length) return "";
  return ["请把基本设定改成下面这样，其他内容不变：", ...changed].join("\n");
}
