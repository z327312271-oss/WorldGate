import type {
  WorldQuest,
  WorldRestAnchor,
  WorldRestReason,
  WorldRuntimeState,
  WorldState,
} from "../types/game";

export const WORLD_START_MINUTES = 8 * 60;

// The world's one time of day (worldTimeOfDay, e.g. “傍晚”) is what every panorama is painted in, so a
// new game's clock starts there instead of at 08:00 (RULES T25). Order matters: 深夜 before 夜, 午后 before 午.
const TIME_OF_DAY_START_MINUTES: Array<[RegExp, number]> = [
  [/深夜|午夜|半夜|子夜/, 23 * 60 + 30],
  [/黎明|拂晓|破晓|日出/, 5 * 60 + 30],
  [/清晨|早晨|早上|晨/, 6 * 60 + 30],
  [/上午/, 9 * 60 + 30],
  [/白天|日间|白昼/, 10 * 60],
  [/午后|下午/, 14 * 60 + 30],
  [/正午|中午|晌午/, 12 * 60],
  [/傍晚|黄昏|日落|夕阳|薄暮|暮/, 17 * 60 + 30],
  [/入夜|晚上|夜晚|夜/, 20 * 60],
];

export function worldStartMinutesForTimeOfDay(timeOfDay: unknown) {
  const text = String(timeOfDay || "").trim();
  if (!text) return WORLD_START_MINUTES;
  const clock = text.match(/(\d{1,2})\s*[:：点时]\s*(\d{1,2})?/);
  if (clock) {
    const hour = Number(clock[1]);
    const minute = Number(clock[2] || 0);
    if (hour <= 23 && minute <= 59) return hour * 60 + minute;
  }
  return TIME_OF_DAY_START_MINUTES.find(([pattern]) => pattern.test(text))?.[1] ?? WORLD_START_MINUTES;
}
export const DEFAULT_MAX_ENERGY = 100;
export const DEFAULT_MOVE_MINUTES = 10;
export const DEFAULT_MOVE_ENERGY = 2;
export const DEFAULT_INTERACTION_MINUTES = 10;
export const DEFAULT_INTERACTION_ENERGY = 10;
export const DEFAULT_REST_MINUTES = 6 * 60;
export const WORLD_ENERGY_ENABLED: boolean = false;

export type WorldRuntimeActionKind = "move" | "interaction";

export interface WorldRuntimeAction {
  kind: WorldRuntimeActionKind;
  minutes?: number;
  energyCost?: number;
  preferredRegionId?: string | null;
}

export interface WorldRuntimeSettlement {
  worldState: WorldState;
  expiredQuestIds: string[];
  forcedRestAnchor: WorldRestAnchor | null;
}

function finiteInteger(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

function cleanText(value: unknown, fallback = "") {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, 160) || fallback;
}

function normalizeRestAnchor(value: unknown, fallbackRegionId: string): WorldRestAnchor | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<WorldRestAnchor>;
  const regionId = cleanText(record.regionId, fallbackRegionId);
  const sceneId = cleanText(record.sceneId);
  if (!regionId || !sceneId) return null;
  return {
    id: cleanText(record.id, `rest_${regionId}`),
    regionId,
    sceneId,
    locationKey: cleanText(record.locationKey),
    title: cleanText(record.title, "休息点"),
    activatedAtMinutes: finiteInteger(
      record.activatedAtMinutes,
      WORLD_START_MINUTES,
      0,
      100_000_000,
    ),
  };
}

export function normalizeWorldRuntime(value: unknown): WorldRuntimeState {
  const record = value && typeof value === "object"
    ? value as Partial<WorldRuntimeState>
    : {};
  const maxEnergy = finiteInteger(record.maxEnergy, DEFAULT_MAX_ENERGY, 1, 10_000);
  const totalMinutes = finiteInteger(
    record.totalMinutes,
    WORLD_START_MINUTES,
    0,
    100_000_000,
  );
  const restAnchors = Object.fromEntries(
    Object.entries(record.restAnchors || {})
      .map(([regionId, anchor]) => {
        const normalized = normalizeRestAnchor(anchor, regionId);
        return normalized ? [normalized.regionId, normalized] : null;
      })
      .filter(Boolean)
      .slice(0, 120) as Array<[string, WorldRestAnchor]>,
  );
  const lastRestSource = record.lastRest;
  const lastRest = lastRestSource && typeof lastRestSource === "object"
    ? {
        sequence: finiteInteger(lastRestSource.sequence, 0, 0, 100_000_000),
        reason: lastRestSource.reason === "exhausted" ? "exhausted" as const : "manual" as const,
        startedAtMinutes: finiteInteger(lastRestSource.startedAtMinutes, totalMinutes, 0, 100_000_000),
        endedAtMinutes: finiteInteger(lastRestSource.endedAtMinutes, totalMinutes, 0, 100_000_000),
        sceneId: cleanText(lastRestSource.sceneId),
        locationKey: cleanText(lastRestSource.locationKey),
        title: cleanText(lastRestSource.title, "休息点"),
      }
    : undefined;
  return {
    totalMinutes,
    energy: finiteInteger(record.energy, maxEnergy, 0, maxEnergy),
    maxEnergy,
    restAnchors,
    lastRest,
  };
}

export function formatWorldClock(totalMinutes: number) {
  const safeMinutes = finiteInteger(totalMinutes, WORLD_START_MINUTES, 0, 100_000_000);
  const day = Math.floor(safeMinutes / 1440) + 1;
  const minuteOfDay = safeMinutes % 1440;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  return {
    day,
    hour,
    minute,
    label: `第 ${day} 天 ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

export const ERA_DAY_PHASES: ReadonlyArray<{ label: string; minuteOfDay: number }> = [
  { label: "清晨", minuteOfDay: 7 * 60 },
  { label: "上午", minuteOfDay: 9 * 60 },
  { label: "正午", minuteOfDay: 12 * 60 },
  { label: "午后", minuteOfDay: 14 * 60 + 30 },
  { label: "黄昏", minuteOfDay: 17 * 60 + 15 },
  { label: "夜晚", minuteOfDay: 20 * 60 },
  { label: "深夜", minuteOfDay: 23 * 60 },
];

export interface WorldTimePhaseInfo {
  day: number;
  hour: number;
  minute: number;
  minuteOfDay: number;
  timeText: string;
  phaseLabel: string;
  isNight: boolean;
  dotColor: string;
  shortLabel: string;
}

export function describeWorldTimePhase(totalMinutes: number): WorldTimePhaseInfo {
  const clock = formatWorldClock(totalMinutes);
  const minuteOfDay = clock.hour * 60 + clock.minute;
  const timeText = `${String(clock.hour).padStart(2, "0")}:${String(clock.minute).padStart(2, "0")}`;
  let phaseLabel = "深夜";
  let dotColor = "#8ab4ff";
  let isNight = true;
  if (minuteOfDay >= 5 * 60 + 15 && minuteOfDay < 7 * 60) {
    phaseLabel = "黎明";
    dotColor = "#ff9d57";
    isNight = false;
  } else if (minuteOfDay >= 7 * 60 && minuteOfDay < 9 * 60) {
    phaseLabel = "清晨";
    dotColor = "#ffd57a";
    isNight = false;
  } else if (minuteOfDay >= 9 * 60 && minuteOfDay < 11 * 60 + 30) {
    phaseLabel = "上午";
    dotColor = "#ffe28a";
    isNight = false;
  } else if (minuteOfDay >= 11 * 60 + 30 && minuteOfDay < 14 * 60) {
    phaseLabel = "正午";
    dotColor = "#fff1b8";
    isNight = false;
  } else if (minuteOfDay >= 14 * 60 && minuteOfDay < 16 * 60 + 45) {
    phaseLabel = "午后";
    dotColor = "#ffcf72";
    isNight = false;
  } else if (minuteOfDay >= 16 * 60 + 45 && minuteOfDay < 19 * 60) {
    phaseLabel = "黄昏";
    dotColor = "#ff8547";
    isNight = false;
  } else if (minuteOfDay >= 19 * 60 && minuteOfDay < 22 * 60 + 30) {
    phaseLabel = "夜晚";
    dotColor = "#8ab4ff";
    isNight = true;
  }
  return {
    day: clock.day,
    hour: clock.hour,
    minute: clock.minute,
    minuteOfDay,
    timeText,
    phaseLabel,
    isNight,
    dotColor,
    shortLabel: `第 ${clock.day} 天 · ${timeText} ${phaseLabel}`,
  };
}

export function computeNextEraPhaseAdvance(totalMinutes: number, minStepMinutes = 25) {
  const safe = finiteInteger(totalMinutes, WORLD_START_MINUTES, 0, 100_000_000);
  const dayStart = Math.floor(safe / 1440) * 1440;
  const minuteOfDay = safe % 1440;
  const minStep = Math.max(1, Math.round(minStepMinutes));
  const nextToday = ERA_DAY_PHASES.find((phase) => phase.minuteOfDay - minuteOfDay >= minStep);
  if (nextToday) {
    const targetTotalMinutes = dayStart + nextToday.minuteOfDay;
    const h = Math.floor(nextToday.minuteOfDay / 60);
    const m = nextToday.minuteOfDay % 60;
    return {
      deltaMinutes: targetTotalMinutes - safe,
      targetTotalMinutes,
      targetDay: Math.floor(targetTotalMinutes / 1440) + 1,
      targetPhaseLabel: nextToday.label,
      targetTimeText: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
      crossesDay: false,
    };
  }
  const morning = ERA_DAY_PHASES[0];
  const targetTotalMinutes = dayStart + 1440 + morning.minuteOfDay;
  const h = Math.floor(morning.minuteOfDay / 60);
  const m = morning.minuteOfDay % 60;
  return {
    deltaMinutes: targetTotalMinutes - safe,
    targetTotalMinutes,
    targetDay: Math.floor(targetTotalMinutes / 1440) + 1,
    targetPhaseLabel: morning.label,
    targetTimeText: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
    crossesDay: true,
  };
}

export function computeSleepUntilMorningAdvance(totalMinutes: number, wakeMinuteOfDay = 7 * 60 + 30) {
  const safe = finiteInteger(totalMinutes, WORLD_START_MINUTES, 0, 100_000_000);
  const dayStart = Math.floor(safe / 1440) * 1440;
  const minuteOfDay = safe % 1440;
  const crossesDay = minuteOfDay >= 6 * 60;
  const targetTotalMinutes = dayStart + (crossesDay ? 1440 : 0) + wakeMinuteOfDay;
  const h = Math.floor(wakeMinuteOfDay / 60);
  const m = wakeMinuteOfDay % 60;
  return {
    deltaMinutes: Math.max(1, targetTotalMinutes - safe),
    targetTotalMinutes,
    targetDay: Math.floor(targetTotalMinutes / 1440) + 1,
    targetPhaseLabel: "清晨",
    targetTimeText: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
    crossesDay,
  };
}

export function formatWorldDuration(minutes: number) {
  const safeMinutes = Math.max(0, Math.round(Number(minutes) || 0));
  const days = Math.floor(safeMinutes / 1440);
  const hours = Math.floor((safeMinutes % 1440) / 60);
  const remainder = safeMinutes % 60;
  if (days > 0) return hours ? `${days} 天 ${hours} 小时` : `${days} 天`;
  if (hours > 0) return remainder ? `${hours} 小时 ${remainder} 分` : `${hours} 小时`;
  return `${remainder} 分钟`;
}

export function registerWorldRestAnchor(
  state: WorldState,
  input: Omit<WorldRestAnchor, "id" | "activatedAtMinutes"> & {
    id?: string;
    activatedAtMinutes?: number;
  },
) {
  const runtime = normalizeWorldRuntime(state.runtime);
  const regionId = cleanText(input.regionId, "region_start");
  const existing = runtime.restAnchors[regionId];
  if (existing) return { ...state, runtime };
  const anchor: WorldRestAnchor = {
    id: cleanText(input.id, `rest_${regionId}`),
    regionId,
    sceneId: cleanText(input.sceneId),
    locationKey: cleanText(input.locationKey),
    title: cleanText(input.title, "休息点"),
    activatedAtMinutes: finiteInteger(
      input.activatedAtMinutes,
      runtime.totalMinutes,
      0,
      100_000_000,
    ),
  };
  if (!anchor.sceneId) return { ...state, runtime };
  return {
    ...state,
    runtime: {
      ...runtime,
      restAnchors: { ...runtime.restAnchors, [regionId]: anchor },
    },
  };
}

function findRestAnchor(runtime: WorldRuntimeState, preferredRegionId?: string | null) {
  if (preferredRegionId && runtime.restAnchors[preferredRegionId]) {
    return runtime.restAnchors[preferredRegionId];
  }
  return Object.values(runtime.restAnchors)
    .sort((a, b) => b.activatedAtMinutes - a.activatedAtMinutes)[0] || null;
}

function expireTimedQuests(quests: WorldQuest[], totalMinutes: number) {
  const expiredQuestIds: string[] = [];
  const nextQuests = quests.map((quest) => {
    if (
      quest.status !== "active" ||
      quest.kind === "main" ||
      !Number.isFinite(Number(quest.deadlineMinutes)) ||
      Number(quest.deadlineMinutes) > totalMinutes
    ) {
      return quest;
    }
    expiredQuestIds.push(quest.id);
    return {
      ...quest,
      status: "failed" as const,
      progress: quest.failureReason || "超过了任务期限",
      updatedAt: Date.now(),
    };
  });
  return { quests: nextQuests, expiredQuestIds };
}

function restWorldState(
  state: WorldState,
  anchor: WorldRestAnchor,
  reason: WorldRestReason,
  durationMinutes = DEFAULT_REST_MINUTES,
) {
  const runtime = normalizeWorldRuntime(state.runtime);
  const startedAtMinutes = runtime.totalMinutes;
  const endedAtMinutes = startedAtMinutes + finiteInteger(durationMinutes, DEFAULT_REST_MINUTES, 1, 1440);
  const rested: WorldState = {
    ...state,
    runtime: {
      ...runtime,
      totalMinutes: endedAtMinutes,
      energy: WORLD_ENERGY_ENABLED ? runtime.maxEnergy : runtime.energy,
      lastRest: {
        sequence: (runtime.lastRest?.sequence || 0) + 1,
        reason,
        startedAtMinutes,
        endedAtMinutes,
        sceneId: anchor.sceneId,
        locationKey: anchor.locationKey,
        title: anchor.title,
      },
    },
  };
  const expired = expireTimedQuests(rested.quests, endedAtMinutes);
  return {
    worldState: { ...rested, quests: expired.quests },
    expiredQuestIds: expired.expiredQuestIds,
  };
}

export function restAtWorldAnchor(
  state: WorldState,
  anchor: WorldRestAnchor,
  reason: WorldRestReason = "manual",
): WorldRuntimeSettlement {
  const result = restWorldState(state, anchor, reason);
  return {
    ...result,
    forcedRestAnchor: reason === "exhausted" ? anchor : null,
  };
}

export function settleWorldRuntimeAction(
  state: WorldState,
  action: WorldRuntimeAction,
): WorldRuntimeSettlement {
  const runtime = normalizeWorldRuntime(state.runtime);
  const defaultMinutes = action.kind === "move" ? DEFAULT_MOVE_MINUTES : DEFAULT_INTERACTION_MINUTES;
  const defaultEnergy = action.kind === "move" ? DEFAULT_MOVE_ENERGY : DEFAULT_INTERACTION_ENERGY;
  const totalMinutes = runtime.totalMinutes + finiteInteger(action.minutes, defaultMinutes, 0, 2880);
  const energy = WORLD_ENERGY_ENABLED
    ? Math.max(
        0,
        runtime.energy - finiteInteger(action.energyCost, defaultEnergy, 0, runtime.maxEnergy),
      )
    : runtime.energy;
  const advanced: WorldState = {
    ...state,
    runtime: { ...runtime, totalMinutes, energy },
  };
  const expired = expireTimedQuests(advanced.quests, totalMinutes);
  const advancedWithExpired = { ...advanced, quests: expired.quests };
  if (!WORLD_ENERGY_ENABLED || energy > 0) {
    return {
      worldState: advancedWithExpired,
      expiredQuestIds: expired.expiredQuestIds,
      forcedRestAnchor: null,
    };
  }
  const anchor = findRestAnchor(runtime, action.preferredRegionId);
  if (!anchor) {
    return {
      worldState: advancedWithExpired,
      expiredQuestIds: expired.expiredQuestIds,
      forcedRestAnchor: null,
    };
  }
  const rested = restWorldState(advancedWithExpired, anchor, "exhausted");
  return {
    worldState: rested.worldState,
    expiredQuestIds: [...new Set([...expired.expiredQuestIds, ...rested.expiredQuestIds])],
    forcedRestAnchor: anchor,
  };
}
