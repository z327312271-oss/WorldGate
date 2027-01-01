import type { CharacterPortraitStatePlan } from "../../src/types/game";
import { PERSONALITY_PORTRAIT_LABEL, CHARACTER_PORTRAIT_CANONICAL_MOODS, CHARACTER_PORTRAIT_CORE_MOODS,
  CHARACTER_PORTRAIT_LIBRARY_EXPRESSIONS_PER_ACTION, CHARACTER_PORTRAIT_REQUIRED_MOODS,
  normalizeCharacterPortraitMood } from "../../shared/characterPortraitLibrary";
import type { BreachKeyColor } from "./breachCutout";
import type { NormalizedCharacterProfile } from "./characterProfiles";
import { CHARACTER_PORTRAIT_IMAGE_SIZE } from "../routes/scene/sceneUtils";

export const CHARACTER_PORTRAIT_LANDSCAPE_SHEET_SIZE = "3072x2048";

export function resolvePortraitStageSheet(rawCount: unknown) {
  const numericCount = Number(rawCount);
  const count: 2 | 3 | 4 = numericCount === 3 ? 3 : numericCount === 4 ? 4 : 2;
  return {
    count,
    size:
      count >= 3
        ? CHARACTER_PORTRAIT_IMAGE_SIZE
        : CHARACTER_PORTRAIT_LANDSCAPE_SHEET_SIZE,
    layout:
      count === 2
        ? "横向 2 列 × 1 行"
        : count === 3
          ? "竖向 2 列 × 2 行，角色只放在左上、右上、左下，右下留空"
          : "竖向 2 列 × 2 行",
  } as const;
}


export function resolvePortraitStageSheetVariation(variantText: string) {
  if (
    /(?:只|仅).{0,12}(?:改变|修改).{0,8}(?:表情|眉毛|眼睛|嘴巴)|身体.{0,20}完全一致/.test(
      variantText,
    )
  ) {
    return "expression" as const;
  }
  if (
    /(?:情绪|神态).{0,12}(?:差分|变化)|小幅.{0,8}(?:动作|姿态|变化)/.test(
      variantText,
    )
  ) {
    return "mood" as const;
  }
  return "action" as const;
}


export function buildPortraitVariantPrompt({
  variant,
  keyColor,
  stageHeightCm,
  variantMode = "stage",
  stageSheetCount,
  libraryAction,
  libraryActions,
  libraryStates,
  profile,
  transparentOutput = false,
}: {
  variant: { label: string; mood: string; note: string };
  keyColor: BreachKeyColor;
  stageHeightCm: number;
  variantMode?:
    | "stage"
    | "expression"
    | "expression_sheet"
    | "stage_sheet"
    | "library_action"
    | "library_action_pair_sheet"
    | "library_expression_sheet"
    | "library_state_pair_sheet"
    | "library_state";
  stageSheetCount?: 2 | 3 | 4;
  libraryAction?: PortraitLibraryActionPlan;
  libraryActions?: PortraitLibraryActionPlan[];
  libraryStates?: CharacterPortraitStatePlan[];
  profile?: Partial<NormalizedCharacterProfile>;
  transparentOutput?: boolean;
}) {
  const variantText = (
    variant.note ||
    variant.label ||
    "自然表情或动作差分"
  ).trim();
  const backgroundInstruction = transparentOutput
    ? "背景保持真正透明，不保留参考图背景；人物边缘干净，不要描边、光晕、色带或第二层背景色。"
    : `背景只使用纯色 ${keyColor.hex}，背景直接接到人物轮廓，人物周围不要描边或光晕。`;
  if (
    variantMode === "library_state" &&
    libraryStates?.length === 1
  ) {
    if (libraryStates[0].mood === PERSONALITY_PORTRAIT_LABEL) {
      const setting = profile?.characterSetting?.trim() ||
        [profile?.role, profile?.description, profile?.personality, profile?.speakingStyle]
          .filter(Boolean).join("\n");
      return [
        setting && `人物设定：${setting}`,
        "图中是这个人物的立绘，请生成这个人物的立绘差分",
        backgroundInstruction,
      ].filter(Boolean).join("\n");
    }
    return [
      "按照参考图画一张单人全身立绘。",
      `用自然的表情和小动作表现“${libraryStates[0].mood || libraryStates[0].label}”，像在日常交谈中一样。`,
      "人物设计只以参考图为准，不要增加、删除或改造参考图中的人物内容。",
      backgroundInstruction,
      `人物身高感保持为 ${stageHeightCm}cm。只画一个从头到脚完整的人物，四周留白。`,
      "不要画场景、文字、标题、编号、边框、分格或其他人物。",
    ].join("\n");
  }
  if (variantMode === "library_action" && libraryAction) {
    return [
      "按参考图画同一个角色的全身立绘。",
      `动作是“${libraryAction.label}”：${libraryAction.actionNote}。基础情绪是${libraryAction.baseMood}。`,
      "这是日常对话中的小到中等幅度动作。不要跳跃、抬腿、大步迈开、扑冲、指向镜头或挥舞武器和道具。",
      "姿态自然、稍微不对称，保留参考图中可见的随身物。",
      "脸、发型、体型、服装、装备、主配色和画风保持一致。",
      `人物身高感保持为 ${stageHeightCm}cm，从头到脚完整，四周留白。`,
      transparentOutput
        ? backgroundInstruction
        : `参考图背景不保留，背景只用纯色 ${keyColor.hex}，并直接接到人物轮廓；人物周围不要描边、光晕、色带或第二层背景色。`,
    ].join("\n");
  }
  if (
    variantMode === "library_action_pair_sheet" &&
    libraryActions?.length === 2
  ) {
    return [
      "在一张横向 2 列 × 1 行的图里画同一个角色的两张完整全身动作立绘。",
      `左侧动作是“${libraryActions[0].label}”：${libraryActions[0].actionNote}。基础情绪是${libraryActions[0].baseMood}。`,
      `右侧动作是“${libraryActions[1].label}”：${libraryActions[1].actionNote}。基础情绪是${libraryActions[1].baseMood}。`,
      "两种都是日常对话中的小到中等幅度动作。不要跳跃、抬腿、大步迈开、扑冲、指向镜头或挥舞武器和道具。",
      "两格各只有一个从头到脚完整的人物，人物彼此不重叠；两套动作的身体轮廓要明显不同，不能只是稍微移动一只手。",
      "保留参考图中可见的随身物，并按两条动作说明保持各自的拿法。",
      "两格的脸、发型、体型、服装、装备、主配色和画风保持同一人物身份，只改变动作和对应表情。",
      `人物身高感保持为 ${stageHeightCm}cm，${backgroundInstruction}四周留白。`,
      "不要画场景、文字、标题、编号、边框、分隔线或其他人物。",
    ].join("\n");
  }
  if (variantMode === "library_expression_sheet" && libraryAction) {
    const expressions = libraryAction.expressions.slice(
      0,
      CHARACTER_PORTRAIT_LIBRARY_EXPRESSIONS_PER_ACTION,
    );
    return [
      "输入图的四格是同一张动作母图。保持四格的身体动作与构图完全一致，只修改面部表情。",
      `左上、右上、左下、右下依次是：${expressions.map((item) => `${item.label}，${item.note}`).join("；")}。`,
      "每格只允许眉毛、眼睛、嘴巴等面部表情发生变化。",
      "四格的面部表情必须在全身立绘缩略图中也能一眼区分；眉毛方向与高度、眼睛睁闭程度、嘴巴开合与弧度要形成清楚对比。不要只做轻微眼神、浅笑或细小嘴角变化。",
      "四格中任意两格至少在眉形、眼睛开合、嘴型三项里有两项明显不同；不能出现两张近似表情。",
      "四格的身体姿势、身体朝向、头部位置与角度、肩膀、躯干、重心、双手、手指、道具、头发轮廓、服装、人物大小和脚底位置必须完全一致。",
      "人物只能等比缩放，不要压扁、拉宽或拉长。",
      "人物、头发、衣服、手脚和随身物都不能跨过中线，四周留白。",
      `人物身高感保持为 ${stageHeightCm}cm。${backgroundInstruction}`,
      "不画边框、分隔线、场景或其他人物。",
    ].join("\n");
  }
  if (variantMode === "stage_sheet") {
    const sheet = resolvePortraitStageSheet(stageSheetCount);
    const sheetVariation = resolvePortraitStageSheetVariation(variantText);
    return [
      sheetVariation === "expression"
        ? `把参考图中的完整全身角色在一张图中重复绘制 ${sheet.count} 次，只制作表情差分。`
        : sheetVariation === "mood"
          ? `根据参考图中的同一个角色，在一张图中生成 ${sheet.count} 个不同情绪与轻微姿态的完整全身立绘差分。`
          : `根据参考图中的同一个角色，在一张图中生成 ${sheet.count} 个不同动作的完整全身立绘差分。`,
      `排版固定为 ${sheet.layout}，每格大小相等，每格只出现一个角色。`,
      "每格人物从头到脚完整、四周留白、彼此不重叠。",
      "所有人物的体型、头身比例和脚底基准一致，只能等比缩放，不要压扁、拉宽或拉长。",
      sheetVariation === "expression"
        ? "所有格子的身体姿势、身体朝向、头部角度、双手、手指、道具、发型轮廓、服装、人物大小和脚底位置必须完全一致，只允许眉毛、眼睛和嘴巴变化。"
        : sheetVariation === "mood"
          ? "所有格子保持同一张脸、发型、核心服装、主配色、体型、头身比例、道具和画风；头部角度、肩膀、重心、手臂、手势和道具姿态可以随情绪自然小幅变化，但不得变成战斗、奔跑、跳跃或其他大动作。"
          : "所有格子保持同一张脸、发型、核心服装、主配色、道具和画风，只改变动作与对应表情。",
      `${variantText}。`,
      `人物身高感保持为 ${stageHeightCm}cm。${backgroundInstruction}`,
      "不要标题、编号、边框、分隔线或其他人物。",
    ].join("\n");
  }
  if (variantMode === "expression_sheet") {
    return [
      "按参考图画一张横向 3×2 的同角色脸部表情表。",
      "固定顺序：第一行从左到右为平静、开心、生气；第二行从左到右为悲伤、惊讶、害羞。",
      "六格大小相等，每格只有头部和少量颈肩，角度、位置、大小、脸型、发型、光线和画风一致。",
      "每格只允许眉毛、眼睛和嘴巴变化，不要改变身份、头发、服装领口或镜头。",
      transparentOutput
        ? backgroundInstruction
        : `六格背景统一只使用纯色 ${keyColor.hex}。`,
      "不要标签、边框、分隔线、手、道具、完整身体或其他内容。",
      `${variantText}。`,
    ].join("\n");
  }
  if (variantMode === "expression") {
    return [
      "看参考图，编辑同一个角色的全身立绘。",
      `只修改面部表情：${variantText}。`,
      "参考图是唯一底图。身体姿势、头部角度与位置、双手、手指、道具、头发轮廓、服装、脚底位置、人物大小和画布构图必须逐像素般保持不变。",
      "只允许改变眉毛、眼睛和嘴巴；不要改变脸型、鼻子、耳朵、肤色、发型、身体动作、服装或任何配件。",
      backgroundInstruction,
      `保持同一舞台身高 ${stageHeightCm}cm。`,
      "输出从头到脚的单人全身立绘，不要增加任何新内容。",
    ].join("\n");
  }
  return [
    `把参考图中人物的动作和表情，变成“${variant.label || variantText}”的立绘。`,
    variant.note && variant.note !== variant.label
      ? `额外要求：${variant.note}。`
      : "",
    transparentOutput
      ? "输出单人完整全身立绘，背景保持真正透明，便于直接作为透明人物资源使用。"
      : "输出单人完整全身立绘，背景只使用指定的纯色，便于后续抠图。",
    "不画场景、其他人物、文字、边框或分隔线。",
  ]
    .filter(Boolean)
    .join("\n");
}


export function buildPortraitVariantPlanPrompt({
  profile: _profile,
  variants,
  stageHeightCm,
}: {
  profile: NormalizedCharacterProfile;
  variants: Array<{ label: string; mood: string; note: string }>;
  stageHeightCm: number;
}) {
  return [
    "你是一名立绘动作记录员。请把每个已经确定的差分，改写成画师能直接执行的一句简短中文画面描述。",
    "只写人物当时的表情、动作和姿势，不要写性格、故事、地点、用途或生成原因。",
    "通用判断例子：正例写‘听到意外消息后身体后缩，抬手示意先停一下’；反例只写‘神秘、很有故事、充满情绪’。例子只解释怎样把感觉落到动作上，不规定所有人物都要后缩或抬手。",
    "动作要明显又自然，不要每张都只是改眉眼和嘴。",
    `人物保持同一套身高感和比例，约 ${stageHeightCm}cm；动作较宽时让人物等比缩小并完整留在画面里。`,
    "每条最多 60 字。只返回 JSON。",
    "需要整理的差分：",
    JSON.stringify(
      variants.map((variant) => ({
        label: variant.label,
        note: variant.note,
      })),
    ),
    "Return JSON shape:",
    `{
  "variants": [
    { "label": "保持原 label", "note": "短中文差分任务" }
  ]
}`,
  ].join("\n");
}


export function normalizePortraitVariantPlan(
  raw: any,
  fallbackVariants: Array<{ label: string; mood: string; note: string }>,
) {
  const rawVariants = Array.isArray(raw?.variants) ? raw.variants : [];
  return fallbackVariants.map((fallback, index) => {
    const planned = rawVariants[index] || {};
    const rawNote = String(
      planned?.note ||
        planned?.prompt ||
        planned?.description ||
        fallback.note ||
        fallback.label,
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    return {
      label: fallback.label || `差分 ${index + 1}`,
      mood: fallback.mood,
      note: rawNote || fallback.note || fallback.label,
    };
  });
}


export type PortraitLibraryRole = string;


export const portraitStateFallbackOrder = [
  ...CHARACTER_PORTRAIT_REQUIRED_MOODS,
  "害怕",
  "坚定",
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


export function buildPortraitStatePlanPrompt({
  profile,
  instruction,
  requestedCount,
  existingMoods,
  worldContext,
}: {
  profile: NormalizedCharacterProfile;
  instruction: string;
  requestedCount: number;
  existingMoods: string[];
  worldContext: any;
}) {
  const availableMoods = portraitStateFallbackOrder.filter(
    (mood) => !existingMoods.includes(mood),
  );
  return [
    `你是一名视觉小说人物状态规划师。请为同一个人物选择 ${requestedCount} 个尚未生成的通用状态。`,
    "根据人物性格选择适合日常对话的简短状态词，不设计具体姿势。",
    "不要描述或推断人物的衣服、颜色、饰品、道具、武器、翅膀、身体部件或任何外观细节。人物外观完全由玩家选定的人设参考图决定。",
    `已经存在、禁止重复的状态：${existingMoods.length ? existingMoods.join("、") : "无"}。`,
    `只从这些尚未使用的通用状态中选择：${availableMoods.join("、")}。`,
    "结合人物性格、说话方式和世界基调，选择最适合该人物且彼此不同的状态；不要为覆盖通用高频情绪而固定选择相同组合。",
    instruction ? `创作者特别提醒：${instruction}` : "创作者没有额外提醒。",
    "只返回 JSON，不要解释，不要输出动作描述。",
    "Character context:",
    JSON.stringify({
      name: profile.name,
      role: profile.role,
      description: profile.description,
      personality: profile.personality,
      speakingStyle: profile.speakingStyle,
      dossierNotes: profile.dossierNotes,
    }),
    "World tone:",
    JSON.stringify({
      title: String(worldContext?.title || "").slice(0, 120),
      description: String(worldContext?.description || "").slice(0, 800),
      creativeWish: String(worldContext?.creativeWish || "").slice(0, 1000),
      gameplayLoop: String(worldContext?.gameplayLoop || "").slice(0, 800),
    }),
    `返回格式：{ "states": [{ "mood": "开心" }] }`,
  ].join("\n");
}


export function normalizePortraitStatePlan(
  raw: any,
  requestedCount: number,
  existingMoodValues: unknown[],
): CharacterPortraitStatePlan[] {
  const used = new Set<string>(
    existingMoodValues
      .map((value) => normalizeCharacterPortraitMood(value))
      .filter(Boolean) as string[],
  );
  used.add("平静");
  const selected: string[] = [];
  const addMood = (value: unknown) => {
    const mood = normalizeCharacterPortraitMood(value);
    if (!mood || used.has(mood) || selected.includes(mood)) return;
    selected.push(mood);
  };

  const rawStates = Array.isArray(raw?.states) ? raw.states : [];
  rawStates.forEach((state: any) => addMood(state?.mood || state?.label));
  portraitStateFallbackOrder.forEach(addMood);

  return selected.slice(0, requestedCount).map((mood, index) => ({
    id: `state-${index + 1}`,
    label: mood,
    mood,
  }));
}


export type PortraitLibraryActionPlan = {
  id: string;
  role: PortraitLibraryRole;
  label: string;
  actionNote: string;
  baseMood: string;
  expressions: Array<{ label: string; mood: string; note: string }>;
};


export const portraitLibraryFallbackActions: PortraitLibraryActionPlan[] = [
  {
    id: "default",
    role: "default",
    label: "自然站立",
    actionNote: "保持参考图原有站姿，让身体、双手和神情呈现自然放松的平静状态",
    baseMood: "平静",
    expressions: [
      {
        label: "平静",
        mood: "平静",
        note: "眉毛自然舒展，双眼正常睁开，嘴巴自然闭合",
      },
      {
        label: "开心",
        mood: "开心",
        note: "眉毛舒展，双眼弯起，嘴巴明显张开笑",
      },
      {
        label: "生气",
        mood: "生气",
        note: "眉头明显压低收紧，双眼怒视，嘴巴紧抿下弯",
      },
      {
        label: "悲伤",
        mood: "悲伤",
        note: "眉毛内侧明显抬起，眼睛半垂，嘴巴明显下弯",
      },
    ],
  },
  {
    id: "active",
    role: "active",
    label: "期待地抬手示意",
    actionNote:
      "保持完整站立，身体稍微转向一侧，一只手抬到胸口附近自然示意，另一只手放松，整体动作轻快而克制",
    baseMood: "期待",
    expressions: [
      {
        label: "惊讶",
        mood: "惊讶",
        note: "眉毛高高抬起，双眼明显睁大，嘴巴张开",
      },
      {
        label: "害羞",
        mood: "害羞",
        note: "眉毛内收，双眼半闭躲闪，嘴巴紧张地抿起",
      },
      {
        label: "期待",
        mood: "期待",
        note: "眉毛高抬，双眼明显睁亮，嘴巴张开笑",
      },
      {
        label: "得意",
        mood: "得意",
        note: "一侧眉毛明显抬起，双眼直视，嘴巴扬起笃定笑容",
      },
    ],
  },
  {
    id: "reactive",
    role: "reactive",
    label: "警惕地收住双手",
    actionNote:
      "保持完整站立，身体稍微转向另一侧，双手靠近身前，肩膀略微收紧，整体动作稳定而克制",
    baseMood: "警惕",
    expressions: [
      {
        label: "害怕",
        mood: "害怕",
        note: "眉毛高抬并内收，双眼明显睁大，嘴巴紧张地张开",
      },
      {
        label: "坚定",
        mood: "坚定",
        note: "眉毛明显压低，双眼直视，嘴巴紧紧抿住",
      },
      {
        label: "疑惑",
        mood: "疑惑",
        note: "两侧眉毛高低明显不同，双眼半眯，嘴巴张开成疑问神情",
      },
      {
        label: "不满",
        mood: "不满",
        note: "眉头明显皱紧，双眼半眯，嘴巴向一侧下压",
      },
    ],
  },
];


export const portraitLibraryMoodNotes: Record<string, string> = {
  ...Object.fromEntries(
    portraitLibraryFallbackActions.flatMap((action) =>
      action.expressions.map((expression) => [
        expression.mood,
        expression.note,
      ]),
    ),
  ),
  无奈: "眉毛内侧抬起，双眼半垂，嘴巴向一侧抿成无奈的弧线",
  厌恶: "眉头明显压低，双眼半眯，嘴巴紧抿并向下撇",
  温柔: "眉毛柔和舒展，双眼弯起，嘴巴闭合成温暖的微笑",
  警惕: "眉毛压低收紧，双眼睁开直视，嘴巴紧闭成克制直线",
  紧张: "眉毛抬起并内收，双眼睁大，嘴巴紧张地微张",
  释然: "眉毛完全舒展，双眼放松半闭，嘴角明显向上弯起",
};


export function createPortraitLibraryFallbackAction(
  index: number,
): PortraitLibraryActionPlan {
  const known = portraitLibraryFallbackActions[index];
  if (known) return known;
  const actionSeeds = [
    {
      label: "期待地抬手示意",
      mood: "期待",
      note: "保持完整站立，一只手抬到胸口附近自然示意，另一只手放松，动作轻快而克制",
    },
    {
      label: "平静地整理衣袖",
      mood: "平静",
      note: "保持完整站立，双手在身前自然整理衣袖，肩膀和重心放松",
    },
    {
      label: "坚定地握住随身物",
      mood: "坚定",
      note: "保持完整站立，双手稳稳握住参考图中的随身物，身体略微转向一侧",
    },
    {
      label: "温柔地摊开手掌",
      mood: "温柔",
      note: "保持完整站立，一只手在身侧自然摊开，另一只手放松靠近身体",
    },
    {
      label: "疑惑地托住下巴",
      mood: "疑惑",
      note: "保持完整站立，一只手抬到下巴附近，另一只手自然垂下，身体轻微侧转",
    },
    {
      label: "不满地抱起双臂",
      mood: "不满",
      note: "保持完整站立，双臂自然抱在身前，身体稍微转向一侧，动作幅度克制",
    },
  ];
  const actionSeed = actionSeeds[(index - 3) % actionSeeds.length] || {
    label: "平静",
    mood: "平静",
    note: "保持完整站立，双手自然放在身侧，肩膀和重心放松",
  };
  const expressionSeed =
    portraitLibraryFallbackActions[
      (index - 1) % portraitLibraryFallbackActions.length
    ];
  return {
    id: `action-${index}`,
    role: `action-${index}`,
    label: actionSeed.label,
    actionNote: actionSeed.note,
    baseMood: actionSeed.mood,
    expressions: expressionSeed.expressions.map((expression) => ({
      ...expression,
    })),
  };
}


export function buildPortraitLibraryPlanPrompt({
  profile,
  stageHeightCm,
  instruction,
  actionCount,
  worldContext,
}: {
  profile: NormalizedCharacterProfile;
  stageHeightCm: number;
  instruction: string;
  actionCount: number;
  worldContext: any;
}) {
  const canonicalMoodText = CHARACTER_PORTRAIT_CANONICAL_MOODS.join("、");
  const coreMoodText = CHARACTER_PORTRAIT_CORE_MOODS.join("、");
  return [
    `你是一名人物立绘动作与表情规划师。请根据角色档案、人设参考图和简短世界基调，为同一个角色规划一套长期可复用的 ${actionCount} 组立绘库。你要为每个新增动作组设计一个符合人物的具体全身动作，再为同一动作规划四种更具体的面部表情。`,
    "这套立绘有两层语义：动作母图用一个通用情绪决定整张立绘的宽泛身体情绪；同组四张表情差分继承这个动作，再补充更具体的面部情绪。动作母图和四张表情差分都是会被游戏直接调用的成品立绘。",
    "新增动作必须写成图片模型能直接执行的具体可见姿势，包括身体朝向、双手位置以及随身物的拿法；动作要符合这个人物，而不是所有人套同一组姿势。不要写触发原因、剧情或用途。",
    "动作幅度保持小到中等，适合视觉小说的日常对话。不要跳跃、抬腿、大步迈开、扑冲、指向镜头或挥舞武器和道具，也不要让身体严重扭转或遮住脸。",
    `固定规划 ${actionCount} 个动作角色。第一个角色必须是 default（参考图本身）；其余角色都要规划具体动作。不要少于或多于 ${actionCount} 个。`,
    "default 只用于从原始人设图生成表情，不重新生成动作母图；其余每个动作都要先规划一张动作母图，再为该动作规划四种情绪表演。",
    "第一个新增动作和第二个新增动作必须是两套轮廓明显不同、但幅度克制的日常对话动作，不能只是稍微移动一只手。",
    `每个新增动作的 baseMood 从通用词表选择一个宽泛情绪：${canonicalMoodText}。label 写简短动作名，actionNote 写一条具体可见的完整身体动作，baseMood 只写通用情绪词。`,
    "active 和 reactive 只是两个动作组的稳定角色标识，不表示你要规划主动动作或回应动作。",
    `每个动作再规划恰好四个更具体的情绪表演。mood 必须从这份通用词表选择：${canonicalMoodText}。不要创造窃笑、凝视、玩味之类无法稳定调用的新 mood；这些人物化表现只能写进 note。`,
    `前三个动作组组成首轮基础库，共十二张表情。default 的四个 mood 固定为平静、开心、生气、悲伤；第一个新增动作的前两个 mood 固定为惊讶、害羞；第二个新增动作的前两个 mood 固定为害怕、坚定。剩余四个 mood 根据世界基调和人物性格从非基础通用词中选择，四个不能重复。这样首轮必须覆盖全部八个基础 mood：${coreMoodText}。前三组的 label 直接写与 mood 相同的通用词。`,
    "设计两个新增动作时要先看各自承载的四种表情：动作本身可以有宽泛情绪，但不能把身体表演锁死成只适合其中一张脸。第一个动作要能自然容纳惊讶和害羞；第二个动作要能自然容纳害怕和坚定。",
    "第四个及之后的动作组属于扩展库：优先补充世界题材常用情绪，再补充人物特色；label 可以更有角色味，但 mood 仍必须使用通用词表。",
    "同组四张表情差分必须完整继承动作母图。身体姿势、身体朝向、头部位置与角度、肩膀、躯干、重心、双手、手指、道具、头发轮廓、服装、人物大小和脚底位置都保持一致。",
    "每条表演 note 只描述眉毛、眼睛、嘴巴等面部表情变化，不写身体姿态、手势、道具变化，也不写‘遇到、听到、看到、被要求、被打断、得知’等触发原因。",
    "四个表情必须在全身立绘缩略图中也能明显区分。让眉毛方向与高度、眼睛睁开或闭合程度、嘴巴开合与弧度形成清楚对比；避免只写‘微、轻、浅、略、稍显’，也不要只改变视线或脸红。",
    "四张差分只改变面部表情，不重新设计完整身体动作。",
    "不同动作允许少量情绪重复，但首轮基础库不能用多个相近笑容或冷门表情占掉基础 mood。",
    "动作组的 label 和 actionNote 描述同一套具体动作，baseMood 只保存宽泛情绪；表情名使用简短自然的中文，表情 note 写成图片模型能直接执行的一句话。",
    `同系列舞台身高为 ${stageHeightCm}cm，保持人物身份、脸、发型、体型、服装、装备、主配色和画风稳定。`,
    instruction
      ? `创作者特别提醒：${instruction}`
      : "创作者没有额外指定动作或表情，由你按人物设定安排。",
    "只返回 JSON，不要解释。",
    "Character dossier:",
    JSON.stringify({
      name: profile.name,
      aliases: profile.aliases,
      role: profile.role,
      description: profile.description,
      personality: profile.personality,
      speakingStyle: profile.speakingStyle,
      dossierNotes: profile.dossierNotes,
      appearance: profile.appearance,
      appearanceRules: profile.appearanceRules,
    }),
    "World tone:",
    JSON.stringify({
      title: String(worldContext?.title || "").slice(0, 120),
      description: String(worldContext?.description || "").slice(0, 800),
      sourceName: String(worldContext?.sourceName || "").slice(0, 160),
      creativeWish: String(worldContext?.creativeWish || "").slice(0, 1000),
      creativePlan: String(worldContext?.creativePlan || "").slice(0, 3200),
      gameplayLoop: String(worldContext?.gameplayLoop || "").slice(0, 800),
    }),
    "返回格式：",
    `{
  "actions": [
    {
       "role": "default | active | reactive | action-N",
      "label": "动作名",
      "actionNote": "动作任务",
      "baseMood": "基础情绪",
      "expressions": [
        { "label": "表情名", "mood": "情绪词", "note": "表情任务" }
      ]
    }
  ]
}`,
  ].join("\n");
}


export function normalizePortraitLibraryAction(
  raw: any,
  fallback: PortraitLibraryActionPlan,
) {
  const planned = raw || {};
  const rawExpressions = Array.isArray(planned?.expressions)
    ? planned.expressions
    : [];
  const baseMood =
    normalizeCharacterPortraitMood(
      planned?.baseMood || planned?.mood || fallback.baseMood,
    ) ||
    normalizeCharacterPortraitMood(fallback.baseMood) ||
    "平静";
  return {
    id: fallback.id,
    role:
      String(planned?.role || fallback.role)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 40) || fallback.role,
    label:
      String(planned?.label || fallback.label)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 24) || fallback.label,
    actionNote:
      String(planned?.actionNote || planned?.note || fallback.actionNote)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 160) || fallback.actionNote,
    baseMood,
    expressions: fallback.expressions.map(
      (fallbackExpression, expressionIndex) => {
        const expression = rawExpressions[expressionIndex] || {};
        const label =
          String(
            expression?.label || expression?.mood || fallbackExpression.label,
          )
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 24) || fallbackExpression.label;
        const mood =
          normalizeCharacterPortraitMood(expression?.mood || label) ||
          normalizeCharacterPortraitMood(fallbackExpression.mood) ||
          "平静";
        return {
          label,
          mood,
          note:
            String(
              expression?.note ||
                expression?.description ||
                fallbackExpression.note,
            )
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 100) || fallbackExpression.note,
        };
      },
    ),
  } satisfies PortraitLibraryActionPlan;
}


export function enforcePortraitLibraryCoreMoodCoverage(
  actions: PortraitLibraryActionPlan[],
) {
  const normalized = actions.map((action, actionIndex) => ({
    ...action,
    expressions: action.expressions.map((expression) => ({
      ...expression,
      mood:
        normalizeCharacterPortraitMood(expression.mood || expression.label) ||
        "平静",
      label:
        actionIndex < 3
          ? normalizeCharacterPortraitMood(
              expression.mood || expression.label,
            ) || "平静"
          : expression.label,
    })),
  }));
  const slots = normalized.slice(0, 3).flatMap((action) => action.expressions);
  const counts = new Map<string, number>();
  for (const expression of slots)
    counts.set(expression.mood, (counts.get(expression.mood) || 0) + 1);

  const replaceExpressionMood = (
    expression: PortraitLibraryActionPlan["expressions"][number],
    mood: string,
  ) => {
    counts.set(
      expression.mood,
      Math.max(0, (counts.get(expression.mood) || 0) - 1),
    );
    expression.mood = mood;
    expression.label = mood;
    expression.note =
      portraitLibraryMoodNotes[mood] || `眉毛、眼睛和嘴巴清楚表现${mood}`;
    counts.set(mood, (counts.get(mood) || 0) + 1);
  };

  const requiredByAction = [
    ["平静", "开心", "生气", "悲伤"],
    ["惊讶", "害羞"],
    ["害怕", "坚定"],
  ];
  normalized.slice(0, 3).forEach((action, actionIndex) => {
    for (const [expressionIndex, mood] of requiredByAction[
      actionIndex
    ].entries()) {
      const expression = action.expressions[expressionIndex];
      if (expression && expression.mood !== mood)
        replaceExpressionMood(expression, mood);
    }
  });

  const commonMoods = CHARACTER_PORTRAIT_CANONICAL_MOODS.filter(
    (mood) => !CHARACTER_PORTRAIT_CORE_MOODS.includes(mood as any),
  );
  const commonSlots = [
    ...normalized[1].expressions.slice(2, 4),
    ...normalized[2].expressions.slice(2, 4),
  ];
  const usedCommonMoods = new Set<string>();
  for (const expression of commonSlots) {
    const mood =
      commonMoods.includes(expression.mood as any) &&
      !usedCommonMoods.has(expression.mood)
        ? expression.mood
        : commonMoods.find((candidate) => !usedCommonMoods.has(candidate)) ||
          "疑惑";
    if (expression.mood !== mood) replaceExpressionMood(expression, mood);
    usedCommonMoods.add(mood);
  }
  return normalized;
}


export function normalizePortraitLibraryPlan(raw: any, actionCount = 3) {
  const rawActions = Array.isArray(raw?.actions) ? raw.actions : [];
  const actions = Array.from(
    { length: Math.max(3, actionCount) },
    (_, index) => {
      const fallback = createPortraitLibraryFallbackAction(index);
      const planned =
        rawActions.find((item: any) => item?.role === fallback.role) ||
        rawActions[index] ||
        {};
      return normalizePortraitLibraryAction(planned, fallback);
    },
  );
  const normalized = enforcePortraitLibraryCoreMoodCoverage(actions);
  if (normalized[1]?.baseMood === normalized[2]?.baseMood) {
    const replacementMood =
      normalizeCharacterPortraitMood(
        createPortraitLibraryFallbackAction(2).baseMood,
      ) || "警惕";
    normalized[2] = {
      ...normalized[2],
      baseMood: replacementMood,
    };
  }
  return normalized;
}
