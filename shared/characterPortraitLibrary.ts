export const CHARACTER_PORTRAIT_LIBRARY_PAIR_SIZE = 2;
export const CHARACTER_PORTRAIT_LIBRARY_ACTION_PAIR_SIZE = CHARACTER_PORTRAIT_LIBRARY_PAIR_SIZE;
export const CHARACTER_PORTRAIT_LIBRARY_EXPRESSIONS_PER_ACTION = 4;
export const CHARACTER_PORTRAIT_LIBRARY_INITIAL_TARGET = 1;
export const CHARACTER_PORTRAIT_LIBRARY_DEFAULT_TARGET = 1;
// A selectable pose, not an emotion to plan or an instruction to the image model.
export const PERSONALITY_PORTRAIT_LABEL = "性格差分";
export const CHARACTER_PORTRAIT_LIBRARY_TARGET_STEP = 2;
export const CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET = 16;

const legacyPortraitTargetByEquivalentImageCalls = new Map<number, number>([
  [14, 8],
  [24, 14],
  [34, 16],
  [44, 16],
  [54, 16],
  [64, 16],
]);

export const CHARACTER_PORTRAIT_CORE_MOODS = [
  "平静",
  "开心",
  "生气",
  "悲伤",
  "惊讶",
  "害羞",
  "害怕",
  "坚定",
] as const;

export const CHARACTER_PORTRAIT_COMMON_MOODS = [
  "疑惑",
  "不满",
  "期待",
  "得意",
  "无奈",
  "厌恶",
  "温柔",
  "警惕",
  "紧张",
  "释然",
] as const;

export const CHARACTER_PORTRAIT_CANONICAL_MOODS = [
  ...CHARACTER_PORTRAIT_CORE_MOODS,
  ...CHARACTER_PORTRAIT_COMMON_MOODS,
] as const;

export const CHARACTER_PORTRAIT_REQUIRED_MOODS = [
  "开心",
  "生气",
  "悲伤",
  "惊讶",
  "害羞",
] as const;

const characterPortraitMoodAliases: Record<string, string[]> = {
  平静: ["平静", "自然", "中性", "普通", "淡然", "从容", "放松"],
  开心: ["开心", "高兴", "喜悦", "兴奋", "快乐", "微笑", "窃笑", "欢喜"],
  生气: ["生气", "愤怒", "恼怒", "气愤", "发怒", "恼火"],
  悲伤: ["悲伤", "哀伤", "难过", "忧伤", "忧郁", "委屈", "痛苦"],
  惊讶: ["惊讶", "震惊", "诧异", "吃惊", "意外"],
  害羞: ["害羞", "羞涩", "羞怯", "脸红", "尴尬", "不自在"],
  害怕: ["害怕", "恐惧", "惊恐", "慌张", "慌乱"],
  坚定: ["坚定", "坚毅", "认真", "专注", "自信", "决心"],
  疑惑: ["疑惑", "困惑", "怀疑", "不解", "迷茫"],
  不满: ["不满", "嫌弃", "鄙夷", "抱怨", "挑衅"],
  期待: ["期待", "好奇", "向往", "盼望"],
  得意: ["得意", "自豪", "玩味", "讥讽"],
  无奈: ["无奈", "无语", "疲惫", "困倦"],
  厌恶: ["厌恶", "反感", "排斥"],
  温柔: ["温柔", "亲切", "关心", "柔和"],
  警惕: ["警惕", "戒备", "防备"],
  紧张: ["紧张", "担心", "焦虑", "不安"],
  释然: ["释然", "安心", "宽慰"],
};

export type CharacterPortraitWorldContext = {
  title?: string;
  description?: string;
  sourceName?: string;
  creativeWish?: string;
  creativePlan?: string;
  gameplayLoop?: string;
};

function compactPortraitContextText(value: unknown, limit: number) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
}

export function buildCharacterPortraitWorldContext(scenario: any): CharacterPortraitWorldContext {
  const brief = scenario?.creativeBrief || {};
  const selectedLoop = Array.isArray(brief.gameplayLoops)
    ? brief.gameplayLoops.find((loop: any) => loop?.id === brief.selectedGameplayLoopId)
    : null;
  return {
    title: compactPortraitContextText(scenario?.title, 120),
    description: compactPortraitContextText(scenario?.description, 800),
    sourceName: compactPortraitContextText(brief.worldSourceName, 160),
    creativeWish: compactPortraitContextText(brief.wish, 1000),
    creativePlan: compactPortraitContextText(brief.planText, 3200),
    gameplayLoop: compactPortraitContextText(
      [selectedLoop?.name || selectedLoop?.title, selectedLoop?.description].filter(Boolean).join("："),
      800,
    ),
  };
}

export function normalizeCharacterPortraitMood(value: unknown) {
  const normalized = String(value || "").replace(/\s+/g, "").trim();
  if (!normalized) return "";
  if (normalized === PERSONALITY_PORTRAIT_LABEL) return PERSONALITY_PORTRAIT_LABEL;
  const exact = CHARACTER_PORTRAIT_CANONICAL_MOODS.find((mood) => mood === normalized);
  if (exact) return exact;
  for (const mood of CHARACTER_PORTRAIT_CANONICAL_MOODS) {
    if (characterPortraitMoodAliases[mood].some((alias) => normalized.includes(alias))) return mood;
  }
  return "";
}

export const CHARACTER_PORTRAIT_LIBRARY_TARGET_OPTIONS = [
  1,
  ...Array.from(
    {
      length: Math.floor((CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET - 2) / CHARACTER_PORTRAIT_LIBRARY_TARGET_STEP) + 1,
    },
    (_, index) => 2 + index * CHARACTER_PORTRAIT_LIBRARY_TARGET_STEP,
  ),
];

export function normalizeCharacterPortraitLibraryTarget(
  value: unknown,
  fallback = CHARACTER_PORTRAIT_LIBRARY_DEFAULT_TARGET,
) {
  const normalizeOne = (raw: unknown, defaultValue: number) => {
    const numeric = Number(raw);
    if (!Number.isFinite(numeric)) return defaultValue;
    const legacyTarget = legacyPortraitTargetByEquivalentImageCalls.get(numeric);
    if (legacyTarget) return legacyTarget;
    if (numeric <= 1) return 1;
    const stepIndex = Math.round((numeric - 2) / CHARACTER_PORTRAIT_LIBRARY_TARGET_STEP);
    return Math.max(
      2,
      Math.min(
        CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET,
        2 + Math.max(0, stepIndex) * CHARACTER_PORTRAIT_LIBRARY_TARGET_STEP,
      ),
    );
  };
  const fallbackTarget = normalizeOne(fallback, CHARACTER_PORTRAIT_LIBRARY_DEFAULT_TARGET);
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallbackTarget;
  return normalizeOne(numeric, fallbackTarget);
}

export function getCharacterPortraitLibraryActionPairCount(targetCount: unknown) {
  return normalizeCharacterPortraitLibraryTarget(targetCount) / CHARACTER_PORTRAIT_LIBRARY_PAIR_SIZE;
}

export function getCharacterPortraitLibraryGeneratedActionCount(targetCount: unknown) {
  return normalizeCharacterPortraitLibraryTarget(targetCount);
}

export function getCharacterPortraitLibraryImageCallCount(targetCount: unknown) {
  const count = Number(targetCount);
  return Number.isFinite(count)
    ? Math.max(0, Math.min(CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET, Math.ceil(count)))
    : CHARACTER_PORTRAIT_LIBRARY_DEFAULT_TARGET;
}
