/**
 * 独立封装能力模块：360° 全景人物入景与景内动作（RULES P5 / P7 / 路线图 4.4，2026-12-15 实测定型）
 *
 * 单一真理源，供全项目所有需要「把角色自然画进 360° 全景空景」的流程统一调用：
 * 1. 创作台按区域批量策划与入景（server/creatorRegionCharacterActions.ts + /api/generate-character-state-packages）
 * 2. 游玩中「+ 捏人放入当前场景」与「重做当前场景人物分层」（/api/generate-character-state-package）
 * 3. 未来任意玩法模块直接调用高层入口 stageCharactersIntoPanorama(...)
 */
import sharp from "sharp";
import { dataUrlToBuffer } from "./breachCutout";
import { persistJpegBuffer } from "./imageUtils";
import { generateCharacterPackageEditImage } from "./modelCalls";

export type PanoramaFootAnchorPoint = [number, number];

export type PanoramaStagingCharacterInput = {
  id?: string;
  characterId?: string;
  name?: string;
  characterName?: string;
  entityName?: string;
  action?: string;
  stateLabel?: string;
  visualDescription?: string;
  placementPoint2d?: PanoramaFootAnchorPoint | { x: number; y: number } | null;
};

export type PanoramaStagingReferenceInput = {
  characterName?: string;
  name?: string;
};

export type PanoramaCharacterRoutineHintInput = {
  profile?: {
    id?: string;
    name?: string;
    characterSetting?: string;
    primaryLocationId?: string;
    coreSchedule?: Array<{
      id?: string;
      startMinute?: number;
      endMinute?: number;
      locationId?: string;
      activity?: string;
    }>;
    routineProfile?: {
      rules?: Array<{
        id?: string;
        startMinute?: number;
        endMinute?: number;
        sceneId?: string;
        locationId?: string;
        locationName?: string;
        activity?: string;
        kind?: "job" | "gravity" | string;
      }>;
      preferredSceneIds?: string[];
    };
    activityLocations?: Array<{
      sceneId?: string | null;
      locationKey?: string | null;
      title?: string;
      source?: string;
      weight?: number;
    }>;
  } | null;
  rosterEntry?: {
    id?: string;
    name?: string;
    primaryLocationId?: string;
    coreSchedule?: Array<{
      id?: string;
      startMinute?: number;
      endMinute?: number;
      locationId?: string;
      activity?: string;
    }>;
  } | null;
  worldCharacter?: {
    id?: string;
    profileId?: string | null;
    name?: string;
    characterSetting?: string;
    homeSceneId?: string | null;
    homeLocationKey?: string | null;
    routineProfile?: {
      rules?: Array<{
        id?: string;
        startMinute?: number;
        endMinute?: number;
        sceneId?: string;
        locationId?: string;
        locationName?: string;
        activity?: string;
        kind?: "job" | "gravity" | string;
      }>;
      preferredSceneIds?: string[];
    };
    schedule?: {
      actions?: Array<{
        id?: string;
        sceneId?: string;
        locationKey?: string;
        stateId?: string;
        stateLabel?: string;
      }>;
      blocks?: Array<{
        startMinute?: number;
        endMinute?: number;
        candidates?: Array<{ actionId?: string; weight?: number }>;
      }>;
    };
    activityLocations?: Array<{
      sceneId?: string | null;
      locationKey?: string | null;
      title?: string;
      source?: string;
      weight?: number;
    }>;
  } | null;
  locationId?: string | null;
  sceneId?: string | null;
  locationKey?: string | null;
  sceneName?: string | null;
  maxItems?: number;
};

function normalizeSceneMatchId(value: unknown): string {
  return String(value || "").trim().toLowerCase();
}

function normalizeSceneMatchName(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

function normalizeRoutineActivityDedupeKey(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s，,。！？!?:：；;、\-–—]/g, "");
}

function formatRoutineMinute(value: unknown, allowEndOfDay = false): string | null {
  if (value === undefined || value === null || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (allowEndOfDay && rounded === 1440) return "24:00";
  const wrapped = ((rounded % 1440) + 1440) % 1440;
  const hours = Math.floor(wrapped / 60);
  const minutes = wrapped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatRoutineTimeRange(
  startMinute: unknown,
  endMinute: unknown,
): string {
  const start = formatRoutineMinute(startMinute, false);
  const end = formatRoutineMinute(endMinute, true);
  if (start && end) return `${start}–${end}`;
  return start || "";
}

/**
 * 提取某个人物「在当前这一个场景里」的作息/事务提示（严格隔离，绝不混入其他场景的日程）。
 * 统一汇聚 routineProfile.rules、coreSchedule 与住处/常去据点，
 * 让画图前的动作策划能直接看到「XX 来这个场景通常会做什么」。
 */
export function extractCharacterRoutineHintsForScene(
  input: PanoramaCharacterRoutineHintInput,
): string[] {
  const maxItems = Math.max(1, Math.min(8, Number(input.maxItems) || 4));
  const targetIds = new Set<string>();
  for (const rawId of [input.locationId, input.sceneId, input.locationKey]) {
    const normalized = normalizeSceneMatchId(rawId);
    if (normalized) targetIds.add(normalized);
  }
  const targetName = normalizeSceneMatchName(input.sceneName);
  if (targetIds.size === 0 && !targetName) return [];

  const matchesTarget = (ref: {
    locationId?: unknown;
    sceneId?: unknown;
    locationKey?: unknown;
    locationName?: unknown;
    title?: unknown;
  }) => {
    if (ref.locationId && input.locationId) {
      return normalizeSceneMatchId(ref.locationId) === normalizeSceneMatchId(input.locationId);
    }
    for (const rawId of [ref.locationId, ref.sceneId, ref.locationKey]) {
      const normalized = normalizeSceneMatchId(rawId);
      if (normalized && targetIds.has(normalized)) return true;
    }
    if (targetName) {
      for (const rawName of [ref.locationName, ref.title]) {
        const normalized = normalizeSceneMatchName(rawName);
        if (normalized && normalized === targetName) return true;
      }
    }
    return false;
  };

  const hints: string[] = [];
  const seenKeys = new Set<string>();
  const pushHint = (activityCore: string, formatted: string) => {
    if (hints.length >= maxItems) return;
    const key = normalizeRoutineActivityDedupeKey(activityCore);
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);
    hints.push(formatted);
  };

  const cleanActivity = (value: unknown) =>
    String(value || "")
      .replace(/\s+/g, " ")
      .replace(/[。！？!?]+$/g, "")
      .trim()
      .slice(0, 72);

  // 1. routineProfile.rules（固定日常事务 job 优先于引力去处 gravity）
  const rawRules = [
    ...(Array.isArray(input.worldCharacter?.routineProfile?.rules)
      ? input.worldCharacter.routineProfile.rules
      : []),
    ...(Array.isArray(input.profile?.routineProfile?.rules)
      ? input.profile.routineProfile.rules
      : []),
  ];
  const matchedRules = rawRules
    .filter((rule) =>
      rule &&
      matchesTarget({
        locationId: rule.locationId,
        sceneId: rule.sceneId,
        locationName: rule.locationName,
      }),
    )
    .sort((a, b) => {
      const rank = (kind?: string) => (kind === "job" ? 0 : 1);
      return rank(a?.kind) - rank(b?.kind);
    });
  for (const rule of matchedRules) {
    const activity = cleanActivity(rule?.activity);
    if (!activity) continue;
    const timeRange = formatRoutineTimeRange(rule?.startMinute, rule?.endMinute);
    const kindLabel = rule?.kind === "job" ? "日常事务" : "常去活动";
    pushHint(
      activity,
      `${timeRange ? `${timeRange} ` : ""}${kindLabel}：${activity}`,
    );
  }

  // 2. 创作者第 4 步核心作息 coreSchedule（档案或名册）
  const rawCoreSchedule = [
    ...(Array.isArray(input.profile?.coreSchedule)
      ? input.profile.coreSchedule
      : []),
    ...(Array.isArray(input.rosterEntry?.coreSchedule)
      ? input.rosterEntry.coreSchedule
      : []),
  ];
  for (const entry of rawCoreSchedule) {
    if (!entry || !matchesTarget({ locationId: entry.locationId })) continue;
    const activity = cleanActivity(entry.activity);
    if (!activity) continue;
    const timeRange = formatRoutineTimeRange(entry.startMinute, entry.endMinute);
    pushHint(
      activity,
      `${timeRange ? `${timeRange} ` : ""}固定日程：${activity}`,
    );
  }

  // schedule.actions 的标签可能来自旧贴片，不用它反推新的作息。
  // 3. 住处 / 主要常驻据点（轻量补充背景，避免挤占具体事务名额）
  const isHome =
    matchesTarget({
      sceneId: input.worldCharacter?.homeSceneId,
      locationKey: input.worldCharacter?.homeLocationKey,
    }) ||
    [
      ...(Array.isArray(input.worldCharacter?.activityLocations)
        ? input.worldCharacter.activityLocations
        : []),
      ...(Array.isArray(input.profile?.activityLocations)
        ? input.profile.activityLocations
        : []),
    ].some(
      (loc) =>
        loc?.source === "home" &&
        matchesTarget({
          sceneId: loc.sceneId,
          locationKey: loc.locationKey,
          title: loc.title,
        }),
    );

  if (isHome) {
    pushHint("主要住处据点", "这里是该人物的主要住处/常驻据点");
  } else if (
    matchesTarget({ locationId: input.profile?.primaryLocationId }) ||
    matchesTarget({ locationId: input.rosterEntry?.primaryLocationId })
  ) {
    pushHint("主要活动去处", "这里是该人物最常活动的主要去处");
  }

  return hints;
}

/**
 * 2:1 等距柱状 360° 全景的安全落位边界（0-1000 归一化坐标）：
 * - 左右接缝（x < 90 或 x > 910）容易把人物劈成两半；
 * - 水平地平线固定在 y = 500，普通人站立眼高约 1.6m：
 *   脚底落在 y ≈ 610-760 时头顶自然贴近地平线（2.5m-5m 中近景真实身高比例）；
 *   脚底超过 y = 820 时离镜头过近（<1m），会变成贴脸畸变巨人。
 */
export const PANORAMA_STAGING_SAFE_BOUNDS = {
  minX: 90,
  maxX: 910,
  preferredFootYMin: 610,
  preferredFootYMax: 760,
  minFootY: 460,
  maxSafeFootY: 820,
} as const;

export const CHARACTER_STATE_BACKGROUND_EDIT_TASK_PROMPT =
  "以图1为唯一画布，只在图1中添加人物。";

export const CHARACTER_STATE_BACKGROUND_LOCK_PROMPT =
  "保持图1的完整尺寸、镜头、视角、构图、空间关系、原有建筑与陈设、光影方向、整体色调及全部原有内容不变；禁止缩放、裁切、移动镜头或重画背景。";

export const CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT =
  "最终画面必须保持图1的完整尺寸、镜头和全部原有背景不变。";

export const CHARACTER_STATE_SCALE_AND_PERSPECTIVE_PROMPT =
  "请严格参照图1里已有的门框、屋檐、台阶、栏杆、桌椅或摊位来决定人物的真实身高和透视比例：站立人物的头顶应自然落在地平线（画面垂直中线）附近，脚底稳稳踩在中近景地面上，严禁画成贴近镜头底边的巨大人物，也不要画成正对镜头摆拍的平面立绘或立牌。";

export const CHARACTER_STATE_NO_NEW_SCENE_OBJECTS_PROMPT =
  "除人物及其随身携带的物品外，不增加、移除或改变原图中的任何物体。如果现有环境不适合指定的姿势，请调整人物姿势，保持原有环境不变。";

export const CHARACTER_STATE_NATURAL_STAGING_PROMPT =
  "人物动作和神态要松弛自然、像在日常过日子，身体朝向随正在做的事情自然偏转；人物外观与服装纹样严格按参考图，不额外添加文字；" +
  CHARACTER_STATE_NO_NEW_SCENE_OBJECTS_PROMPT +
  "人物受光方向、明暗色温与脚底地面接触阴影必须与图1环境光影自然融合。";

export const CHARACTER_STATE_LAYERED_DISTRIBUTION_PROMPT =
  "每个人物只出现一次，彼此拉开距离、姿态错落、互不遮挡，且都避开画面最左和最右接缝边缘。";

// Backward-compatible aliases kept for external modules / smoke checks importing legacy names.
export const CHARACTER_STATE_APPROPRIATE_DISTANCE_PROMPT =
  CHARACTER_STATE_SCALE_AND_PERSPECTIVE_PROMPT;
export const CHARACTER_STATE_PANORAMA_PERSPECTIVE_PROMPT =
  CHARACTER_STATE_SCALE_AND_PERSPECTIVE_PROMPT;

const SEQUENTIAL_ACTION_CONNECTOR_PATTERN =
  /(?:听见动静后|听到动静后|听到声音后|抬头看见来客后|注意到有人后|随后|接着|紧接着|然后|之后再|再转身)/g;

const NON_VISUAL_META_CLAUSE_PATTERN =
  /[，,](?:保持完整可见|注意阴影|注意光影|不要遮挡|便于裁切|坐标|遮罩|贴片).*/;

export function normalizePanoramaFootPoint(
  value: unknown,
): PanoramaFootAnchorPoint | null {
  const source = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? [(value as { x?: unknown }).x, (value as { y?: unknown }).y]
      : [];
  if (source.length < 2) return null;
  const x = Number(source[0]);
  const y = Number(source[1]);
  if (
    ![x, y].every(
      (coordinate) =>
        Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 1000,
    )
  ) {
    return null;
  }
  return [Math.round(x), Math.round(y)];
}

/**
 * 在真正画进引导图前，防止极端贴底（y > 820 贴脸巨人）或贴近左右 360° 接缝（x < 90 / x > 910）的落点。
 * 正常中近景坐标保持原样不变。
 */
export function clampPanoramaFootAnchorForGuide(
  point: PanoramaFootAnchorPoint,
): PanoramaFootAnchorPoint {
  const x = Math.min(
    PANORAMA_STAGING_SAFE_BOUNDS.maxX,
    Math.max(PANORAMA_STAGING_SAFE_BOUNDS.minX, Math.round(point[0])),
  );
  const y = Math.min(
    PANORAMA_STAGING_SAFE_BOUNDS.maxSafeFootY,
    Math.max(PANORAMA_STAGING_SAFE_BOUNDS.minFootY, Math.round(point[1])),
  );
  return [x, y];
}

/**
 * 清洗单条动作句送入图片模型：
 * - 保留简短自然的可见环境依托（如“在右侧书架前侧身挑书”、“跪坐在矮木桌蓝坐垫上抄录”）；
 * - 去除连续分镜词（“听见动静后”、“随后”）、程序内部词和多余标点。
 */
export function formatCharacterActionForPanoramaPrompt(
  candidate: PanoramaStagingCharacterInput,
  _index = 0,
): string {
  const genericLabels = new Set([
    "短暂停留",
    "处理日常",
    "查看环境",
    "观察环境",
    "自然站立",
    "站立",
    "摆姿势",
  ]);
  const name = String(
    candidate?.name || candidate?.entityName || candidate?.characterName || "",
  ).trim();

  const cleanActionText = (raw: string) =>
    String(raw || "")
      .replace(/\s+/g, " ")
      .replace(SEQUENTIAL_ACTION_CONNECTOR_PATTERN, "")
      .replace(NON_VISUAL_META_CLAUSE_PATTERN, "")
      .replace(/^[，,、\s]+|[，,、\s]+$/g, "")
      .replace(/，{2,}/g, "，")
      .trim();

  const rawLabel = cleanActionText(String(candidate?.stateLabel || ""))
    .replace(/^[^：:]{1,40}[：:]/, "")
    .replace(/[。！？!?]+$/g, "")
    .trim();
  const rawAction = cleanActionText(
    String(candidate?.action || candidate?.visualDescription || ""),
  )
    .replace(/^[^：:]{1,40}[：:]/, "")
    .replace(/[。！？!?]+$/g, "")
    .trim();

  // Explicit actions take priority over a potentially stale display label.
  let chosen =
    rawAction && !genericLabels.has(rawAction)
      ? rawAction
      : rawLabel && !genericLabels.has(rawLabel)
        ? rawLabel
        : rawAction || rawLabel;

  if (name && chosen.startsWith(name)) {
    chosen = chosen
      .slice(name.length)
      .replace(/^[：:\s-]+/, "")
      .trim();
  }
  chosen = chosen
    .replace(/^(?:她|他|其|人物)\s*/, "")
    .replace(/^[，,、\s]+|[。！？!?]+$/g, "")
    .trim()
    .slice(0, 110);

  if (!chosen) chosen = "自然停留";
  return `${chosen}。`;
}

/**
 * 统一的上游视觉动作与落位策划准则（全题材通用，供区域批量策划与单场即时策划共用）。
 */
export function buildPanoramaCharacterActionGuidelines(options: {
  mode: "region_batch" | "single_scene";
}): string {
  const isRegionBatch = options.mode === "region_batch";
  const lines = [
    "这些输入图是普通人站立眼睛高度拍摄的 2:1 横向 360 度全景图（水平地平线在画面垂直中线 y=500 附近），不是普通平面图。",
    `落点与真实比例原则：请优先选择画面中近景地面（脚底 y 通常在 ${PANORAMA_STAGING_SAFE_BOUNDS.preferredFootYMin}–${PANORAMA_STAGING_SAFE_BOUNDS.preferredFootYMax} 之间，水平 x 避开 <${PANORAMA_STAGING_SAFE_BOUNDS.minX} 和 >${PANORAMA_STAGING_SAFE_BOUNDS.maxX} 的左右接缝边缘）。严禁为了追求显眼把脚底标到画面最底边（y>820 会紧贴镜头变成畸变巨人），也不要把人物丢到几乎看不清五官的极远景。`,
    "环境依托原则：先看清当前真实空景中近处有哪些伸手够得到、高度匹配的自然停靠点（如桌椅、坐垫、书架、柜台、台阶、廊檐、告示牌、摊位、树荫或路边），把人物安排在这些真实停靠点附近，使行为自然长在环境里。不要强行让人物伸手去扶或倚靠马路对面/远处够不着或高度不符的栏杆与建筑。",
    "日常松弛原则：动作要体现人物的身份、职业、性格与日常习惯，像被人无意撞见在过日子——允许手持合理的小件随身日常物（如书册、扫帚、布袋、记事本、工具、茶具等）；不要在平日常态场景里凭空放发光特效、法阵或战斗起手式，也不要对着镜头站桩摆立绘。",
    "作息优先原则：有本场具体作息（routineActivities）就画其中一件事，没有才按人物习惯和实景选事。定格在事情做到一半的瞬间，写清手上、视线或重心的变化，让人看出在忙什么。空旷处可以借地形或随身物表现动作，不必人人触碰东西。",
    "多人错落原则：同场景多人时主动拉开水平间距、前后景深与姿态差异（例如有人坐着或俯身做事、有人侧身翻看或取物、有人自然走过或停步张望），彼此绝不遮挡，也不要全员排成一排站着做同一种动作。",
  ];
  if (isRegionBatch) {
    lines.push(
      "action 写法：用一句简短自然的中文写清「在当前图里哪个可见依托处 + 正在做什么定格身体动作」（例如靠书架翻找、在桌垫抄录、在告示牌旁抬头查看、沿路边缓步走过），长度控制在 12–65 字以内；不要写人物外貌衣着，不要写台词、原因、先后分镜（随后/然后）或无法画出的意图与流程（宣布、决定、安排、计划、管理、接待流程）。",
    );
  }
  return lines.join("\n");
}

/**
 * 轻量化中近景脚点引导图生成器（T2 实测验证：背景未变率 79.2%，零标记残留）。
 * 使用半透明细圈小脚点取代旧版巨型实心红球，并自动钳制危险贴底与接缝坐标。
 */
export async function createSubtlePanoramaFootGuideImage(
  baseImageDataUrl: string,
  candidates: PanoramaStagingCharacterInput[],
  options: { persist?: boolean } = {},
): Promise<{
  dataUrl: string;
  url: string;
  clampedPoints: PanoramaFootAnchorPoint[];
} | null> {
  const parsed = dataUrlToBuffer(baseImageDataUrl);
  if (!parsed) return null;
  const rawPoints = candidates.map((candidate) =>
    normalizePanoramaFootPoint(candidate?.placementPoint2d),
  );
  if (rawPoints.length === 0 || rawPoints.some((point) => !point)) return null;

  const clampedPoints = rawPoints.map((point) =>
    clampPanoramaFootAnchorForGuide(point!),
  );
  const metadata = await sharp(parsed.buffer).metadata();
  const width = metadata.width || 0;
  const height = metadata.height || 0;
  if (!width || !height) return null;

  const radius = Math.max(
    14,
    Math.min(36, Math.round(Math.min(width, height) * 0.018)),
  );
  const dotRadius = Math.max(5, Math.round(radius * 0.35));
  const strokeWidth = Math.max(3, Math.round(radius * 0.14));
  const fontSize = Math.max(18, Math.round(radius * 1.1));
  const colors = [
    "#e53935",
    "#1e88e5",
    "#43a047",
    "#f9a825",
    "#8e24aa",
    "#00acc1",
    "#fb8c00",
    "#7cb342",
  ];

  const markers = clampedPoints
    .map((point, index) => {
      const [normalizedX, normalizedY] = point;
      const x = Math.round((normalizedX / 1000) * width);
      const y = Math.round((normalizedY / 1000) * height);
      const color = colors[index % colors.length];
      const labelY = Math.max(fontSize + 4, y - radius - 8);
      return `<g><circle cx="${x}" cy="${y}" r="${radius}" fill="${color}" fill-opacity="0.32" stroke="#ffffff" stroke-width="${strokeWidth}"/><circle cx="${x}" cy="${y}" r="${dotRadius}" fill="${color}" fill-opacity="0.95"/><text x="${x}" y="${labelY}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff" stroke="#111111" stroke-width="${Math.max(2, Math.round(radius * 0.1))}" paint-order="stroke">${index + 1}</text></g>`;
    })
    .join("");

  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${markers}</svg>`,
  );
  const jpeg = await sharp(parsed.buffer)
    .composite([{ input: svg }])
    .removeAlpha()
    .jpeg({ quality: 88, chromaSubsampling: "4:4:4" })
    .toBuffer();

  const shouldPersist = options.persist !== false;
  return {
    dataUrl: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
    url: shouldPersist
      ? await persistJpegBuffer(jpeg, "character_state_position_guide")
      : "",
    clampedPoints,
  };
}

/**
 * 统一的全景人物合成提示词组装器（T1–T5 实测验证公式）。
 */
export function buildPanoramaCharacterSynthesisPrompt(options: {
  sceneTitle: string;
  candidates: PanoramaStagingCharacterInput[];
  references?: PanoramaStagingReferenceInput[];
  placementGuide?: boolean;
  contextualSceneBehaviorOnly?: boolean;
}): string {
  const title = String(options.sceneTitle || "当前场景").trim() || "当前场景";
  const plannedCandidates = (
    Array.isArray(options.candidates) ? options.candidates : []
  ).slice(0, 8);
  const referenceNames = (
    Array.isArray(options.references) ? options.references : []
  ).map(
    (reference) =>
      String(reference?.characterName || reference?.name || "人物").trim() ||
      "人物",
  );
  const rosterNames = plannedCandidates.map(candidate =>
    String(candidate?.name || candidate?.characterName || candidate?.entityName || "人物").trim() || "人物",
  );
  const names = referenceNames.length ? referenceNames : rosterNames;
  const hasGuide = Boolean(options.placementGuide);
  // Only merge figure numbers into actions if the references match in order.
  // Otherwise keep the actual reference order separate from the action roster.
  const inlineReferences = !hasGuide && !options.contextualSceneBehaviorOnly
    && names.length === rosterNames.length && names.every((name, i) => name === rosterNames[i]);
  const referenceLines = inlineReferences ? [] : names.map(
    (name, index) => `图${index + (hasGuide ? 3 : 2)}是${name}的人物参考图。`,
  );
  const actionLines = options.contextualSceneBehaviorOnly ? [] : plannedCandidates.map((candidate, index) => {
    const name = rosterNames[index];
    const action = formatCharacterActionForPanoramaPrompt(candidate, index);
    if (hasGuide && normalizePanoramaFootPoint(candidate?.placementPoint2d)) {
      return `${name}（脚底大致落在图2标记${index + 1}处）：${action}`;
    }
    return `${inlineReferences ? `图${index + 2}的` : ""}${name}：${action}`;
  });
  const roster = inlineReferences ? `以上${rosterNames.length}人` : rosterNames.join("、");
  return [
    `在图1的${title}360度全景中加入以下人物。`,
    hasGuide ? "图2仅标出各人物脚底在地面上的大致落点，不要把圆圈、编号、圆点或任何标记画进最终图。" : "",
    referenceLines.join(""),
    ...actionLines,
    rosterNames.length
      ? `只画${roster}，每人一次，彼此不遮挡，避开左右接缝。若活动描述中提到名单之外的他人，不要画出那些人，只画在场人物独自能做出的可见神态与动作。`
      : "",
    "人物的外貌、发型和服装纹样严格按参考图，不额外添加文字。画风、笔触、透视和光影以图1为准。",
    options.contextualSceneBehaviorOnly
      ? "根据当前场景中的已有环境自然安排人物的活动。"
      : "根据人物正在做的事情，自然安排位置、姿态和朝向。",
    "像是无意间看到事情做到一半，视线和重心随动作变化。接触图1中已有的东西时，按它的原位和高度画准接触点，不挪动它。",
    hasGuide ? "" : "优先选能看清动作的中景，场地开阔时也可利用边缘的地形或随身物。",
    rosterNames.length > 1 ? "人物之间留出空隙，姿态自然错开。" : "",
    "人物与周围建筑、陈设的大小比例真实自然，避免过于贴近镜头。",
    "根据每个人所处位置的实际光照，重新绘制人物的受光和背光。场景中的光影与明暗变化自然延续到人物的头发、皮肤和衣服上，暗面带有周围景物的环境反光。人物与接触物之间有自然的接触阴影，投影的方向、颜色和软硬程度与附近景物一致。",
    CHARACTER_STATE_NO_NEW_SCENE_OBJECTS_PROMPT,
    CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * 一站式高层封装：随时将 1–3 名角色按自然比例与日常动作画进 360° 全景空景。
 * 可被任何业务路由、任务脚本或新玩法直接调用，无需关心引导图细节和提示词拼接。
 */
export async function stageCharactersIntoPanorama(params: {
  settings: any;
  sceneName: string;
  baseImageDataUrl: string;
  characters: Array<{
    id?: string;
    characterId?: string;
    name: string;
    referenceImageDataUrl: string;
    action: string;
    placementPoint2d?: PanoramaFootAnchorPoint | null;
  }>;
  useFootGuide?: boolean;
  size?: string;
  quality?: string;
  prefix?: string;
  label?: string;
  persistResult?: boolean;
  providerRetries?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}) {
  const size = params.size || "3840x1920";
  const wantsGuide =
    params.useFootGuide !== false &&
    params.characters.length > 0 &&
    params.characters.every((item) =>
      Boolean(normalizePanoramaFootPoint(item.placementPoint2d)),
    );

  const guideImage = wantsGuide
    ? await createSubtlePanoramaFootGuideImage(
        params.baseImageDataUrl,
        params.characters,
        { persist: params.persistResult !== false },
      )
    : null;

  const prompt = buildPanoramaCharacterSynthesisPrompt({
    sceneTitle: params.sceneName,
    candidates: params.characters,
    references: params.characters.map((item) => ({ characterName: item.name })),
    placementGuide: Boolean(guideImage),
  });

  const extraReferenceImages = [
    ...(guideImage
      ? [
          {
            label: "人物脚底落点引导图",
            url: guideImage.dataUrl,
            fileName: "character-placement-guide.jpg",
          },
        ]
      : []),
    ...params.characters.map((character, index) => ({
      label: `${character.name}人物参考图`,
      url: character.referenceImageDataUrl,
      fileName: `character-ref-${index + 1}.jpg`,
    })),
  ];

  const image = await generateCharacterPackageEditImage({
    settings: params.settings,
    referenceImage: params.baseImageDataUrl,
    extraReferenceImages,
    prompt,
    size,
    // Let the edit helper resolve the default against the actual edit model.
    quality: params.quality,
    prefix: params.prefix || "character_state_full",
    label: params.label || "panorama-character-staging",
    promptId: "character-package-full-state-image",
    persistResult: params.persistResult !== false,
    providerRetries: params.providerRetries ?? 2,
    timeoutMs: params.timeoutMs ?? 210_000,
    rulebookInsertBefore: CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT,
    signal: params.signal,
  });

  return {
    ...image,
    guideImage,
  };
}
