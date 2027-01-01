import { normalizeAutoOptions } from "./autoOptions";
import { normalizeNightlyInteraction, type NightlyInteraction } from "./nightlyInteraction";
/**
 * World-agnostic Daily Chronicle & Living World Loop core (RULES G71).
 *
 * Unifies:
 * 1. Player's fixed 8-hour sleep schedule (16h awake day cycle, auto-sleep on arrival at bedtime,
 *    wake in place, adjustable each night to access daytime or nocturnal characters).
 * 2. Character routine × player awake-window intersection (respects wrap-around nocturnal routines
 *    and sunlight/night-only constraints so e.g. sunlight-averse characters never chase in noon sun).
 * 3. Unified Daily Events with two contact modes:
 *    - "doorstep": character actively walks across real map edges toward the player with a half-day
 *      guaranteed catch-up window.
 *    - "map": independent location event on the 3D/illustrated map that persists if the player leaves
 *      mid-scene (e.g. to recruit another character) and settles independently if skipped.
 * 4. Nightly World Storybook + Living Character Settings (short-term `livingCondition` + durable
 *    `livingHistory` written back onto character dossiers, replacing cold numeric affection bars).
 * 5. Player next-day character focus (bias, never plot dictation) + natural-language Narrator note.
 */

import { validHabit, type HabitChange } from "./routineHabits";
import { GROUP_ADDRESSEE_ID } from "./dialogueLength";

export const SLEEP_DURATION_HOURS = 8;
export const SLEEP_DURATION_MINUTES = SLEEP_DURATION_HOURS * 60;
export const AWAKE_DURATION_MINUTES = (24 - SLEEP_DURATION_HOURS) * 60; // 16h = 960m
export const DEFAULT_SLEEP_START_HOUR = 23; // 23:00 - 07:00
export const DOORSTEP_GUARANTEE_MAX_MINUTES = 6 * 60; // 半天内必追上
export const DEFAULT_DAILY_MAP_EVENT_COUNT = 3;
export const MIN_DAILY_MAP_EVENT_COUNT = 0;
export const MAX_DAILY_MAP_EVENT_COUNT = 5;

export const DAILY_MAP_EVENT_COUNT_OPTIONS: ReadonlyArray<{
  count: number;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { count: 0, label: "关闭", shortLabel: "关闭", description: "不自动排每日大地图事件" },
  { count: 1, label: "1 个", shortLabel: "1 个", description: "每天 1 处大地图事件" },
  { count: 2, label: "2 个", shortLabel: "2 个", description: "每天 2 处大地图事件" },
  { count: 3, label: "3 个（默认）", shortLabel: "3 个", description: "每天 3 处不同地点事件" },
  { count: 4, label: "4 个", shortLabel: "4 个", description: "每天 4 处大地图事件" },
  { count: 5, label: "5 个", shortLabel: "5 个", description: "每天 5 处大地图事件" },
];

export function normalizeDailyMapEventCount(value: unknown): number {
  if (value === undefined || value === null || value === "") {
    return DEFAULT_DAILY_MAP_EVENT_COUNT;
  }
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_DAILY_MAP_EVENT_COUNT;
  return Math.max(MIN_DAILY_MAP_EVENT_COUNT, Math.min(MAX_DAILY_MAP_EVENT_COUNT, n));
}

export interface PlayerSleepSchedule {
  /** Hour of day (0..23) when the player goes to sleep for 8 consecutive hours. */
  sleepStartHour: number;
  /** True once the player explicitly confirmed/adjusted their sleep schedule. */
  configured: boolean;
}

export type DailyEventDelivery = "doorstep" | "map";

export type DailyEventStatus =
  | "scheduled"
  | "chasing"
  | "active"
  | "engaged"
  | "resolved"
  | "missed";

export interface DailyEventTranscriptTurn {
  atMinutes: number;
  sceneId: string;
  sceneTitle: string;
  speakerNames: string[];
  playerText: string;
  aiText: string;
}

export interface DailyWorldEvent {
  id: string;
  dayNumber: number;
  delivery: DailyEventDelivery;
  title: string;
  /** Real scene ID (for "map" events, or the catch-up scene for "doorstep" events). */
  sceneId: string;
  locationName: string;
  /** Strict real character IDs & names from worldCharacters. */
  actorIds: string[];
  actorNames: string[];
  /** Non-spoiling short teaser displayed on the map or subtle notice. */
  teaser: string;
  /** What the involved characters are trying to do on their own if the player never intervenes. */
  premise: string;
  /** Vivid SillyTavern/era-style opening prose shown when entering the scene or caught by the chaser. */
  openingProse: string;
  quickChoices?: string[];
  status: DailyEventStatus;
  /** Doorstep-only fields: real map-chase pacing & half-day catch-up guarantee. */
  chaserCharacterId?: string;
  chaserCharacterName?: string;
  chaseStartedAtMinutes?: number;
  guaranteeCatchupAtMinutes?: number;
  overlapEndAtMinutes?: number;
  chaseHopsTaken?: number;
  caughtAtMinutes?: number;
  caughtSceneId?: string;
  /** Player interaction ledger (persists even if player leaves the scene to fetch help!). */
  engagedAtMinutes?: number;
  transcript: DailyEventTranscriptTurn[];
  /** Private direction for this occurrence, never an in-world fact. */
  storyPreference?: string;
}

export interface DailyCasualTalkTurn {
  atMinutes: number;
  sceneTitle: string;
  playerText: string;
  /** Legacy save key. New sessions store the entire visible reply, not an excerpt. */
  aiExcerpt: string;
}

export interface DailyCasualTalkRecord {
  id: string;
  characterIds: string[];
  characterNames: string[];
  sceneTitle: string;
  turns: DailyCasualTalkTurn[];
}

export type DailyStorybookEntryKind =
  | "engaged_event"
  | "unattended_event"
  | "casual_talk"
  | "offscreen_night";

export interface DailyStorybookEntry {
  id: string;
  /** Optional legacy title; era/light-novel camera-cut records leave this empty and lead with locationName + actorNames. */
  title: string;
  locationName?: string;
  actorIds: string[];
  actorNames: string[];
  kind: DailyStorybookEntryKind;
  participationLabel: "你参与了" | "你未参与" | "今日闲聊" | "睡梦中发生";
  story: string;
  /** Short memorable takeaways/consequences highlighted beneath the story. */
  highlights: string[];
}

export interface DailyCharacterEvolution {
  characterId: string;
  characterName: string;
  /** Short-term live status (e.g. "手腕翻书擦伤缠着纱布"), empty string clears prior condition. */
  currentCondition?: string;
  /** Durable impression/experience appended to livingHistory and read by future dialogue/director. */
  livingImpression?: string;
  interaction?: NightlyInteraction;
  habit?: HabitChange;
}

export interface DailyChronicleChapter {
  dayNumber: number;
  cycleLabel: string;
  entries: DailyStorybookEntry[];
  evolutions: DailyCharacterEvolution[];
  focusNextDayIds: string[];
  focusNextDayNames: string[];
  narratorPreferenceUsed: string;
  settledAtMinutes: number;
}

export interface DailyChronicleState {
  dayNumber: number;
  sleepSchedule: PlayerSleepSchedule;
  /** Absolute totalMinutes when the current awake day started. */
  dayStartedAtMinutes: number;
  /** Absolute totalMinutes when auto-sleep triggers for the current day. */
  nextAutoSleepAtMinutes: number;
  /** Whether today's events have been planned by the Daily Director (or fallback). */
  plannedForDayNumber: number;
  /** Today's unified doorstep + map events. */
  todayEvents: DailyWorldEvent[];
  /** Free-form chats held today outside structured events, so nightly settlement remembers them. */
  todayCasualTalks: DailyCasualTalkRecord[];
  /** Explicitly recorded only for successful player exchanges, never inferred from old transcripts. */
  todaySpeakerIds?: string[];
  /** Player's chosen characters to feature more tomorrow (bias only, never plot dictation). */
  focusCharacterIds: string[];
  /** Player's editable natural-language Narrator preference. */
  narratorPreference: string;
  /** Past daily storybook chapters (newest at the end). */
  chapters: DailyChronicleChapter[];
  /** Set true once totalMinutes reaches nextAutoSleepAtMinutes until the player completes settlement. */
  pendingAutoSleep?: boolean;
}

export interface CharacterAwakeOverlap {
  characterId: string;
  characterName: string;
  activeStartMinute: number;
  activeEndMinute: number;
  sunlightRestricted: boolean;
  overlapMinutes: number;
  overlapRangesText: string;
  earliestOverlapAtMinutes: number | null;
  latestOverlapAtMinutes: number | null;
  canDoorstepVisit: boolean;
  canAppearInMapEvent: boolean;
  activeDuringPlayerSleep: boolean;
  summaryLine: string;
}

export const NARRATOR_PRESETS: ReadonlyArray<{ id: string; label: string; text: string }> = [
  {
    id: "adventure",
    label: "探索冒险",
    text: "多给我探索陌生地点、追查线索和与人同行的机会。危险和收获取决于实际行动。",
  },
  {
    id: "everyday_alive",
    label: "轻松日常",
    text: "偏向轻松日常，留意熟人间的默契、打趣和小意外。让有趣的地方从人物自己的选择里生出来。",
  },
  {
    id: "incident_brewing",
    label: "异变暗涌",
    text: "平静日常底下偶尔冒出古怪苗头，小事会在两三天里彼此牵连升级成需要奔走应对的风波，即使玩家没插手也会留出明显后果。",
  },
  {
    id: "romance_tension",
    label: "心动拉扯",
    text: "多留意人物之间与对你的好奇、别扭、试探、默契和独处瞬间，感情随共同经历一点点发酵，不突然倒贴，也不冷冰冰走过场。",
  },
  {
    id: "long_arc",
    label: "长篇伏笔",
    text: "前后几天的故事彼此呼应，看似不起眼的闲聊或未参与的小事会在隔天冒出意料之外的回响，有起承转合，大事之后也留出喘口气的日常。",
  },
];

const OLD_AUTOMATIC_PREFERENCE = "人物全凭当下的脾气、兴致、好奇心与小算盘过日子：有人一时兴起惹出荒唐笑话，有人嘴硬心软藏不住糗事，熟人之间互相拆台、打赌或拉人下水，生活热热闹闹、有来有往，每天都冒出让人忍不住想凑近看戏或插一脚的新鲜动静。";

// Empty is meaningful: use this world's and these people's own motives.
export const DEFAULT_NARRATOR_PREFERENCE = "";
export const STORY_PREFERENCE_LIMIT = 500;
export function storyPreference(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, STORY_PREFERENCE_LIMIT) : "";
}

export function applyStoryPreferences(day: DailyChronicleState, patch: {
  narratorPreference?: string;
  eventPreference?: { id: string; text: string };
}) {
  const local = patch.eventPreference;
  return {
    narratorPreference: patch.narratorPreference === undefined ? day.narratorPreference : storyPreference(patch.narratorPreference),
    todayEvents: !local ? day.todayEvents : day.todayEvents.map(event =>
      event.id === local.id && (event.status === "active" || event.status === "engaged")
        ? { ...event, storyPreference: storyPreference(local.text) || undefined } : event),
  };
}

/** A bystander must not turn a private exchange into an event. Group replies include the stage cast. */
export function eventForSpeakers(
  event: DailyWorldEvent | null | undefined,
  people: readonly {id: string; characterId?: string | null; name?: string}[] | undefined,
  selectedId?: string | null,
) {
  if (!event || !people) return undefined;
  return people.some(p => {
    if (selectedId && selectedId !== GROUP_ADDRESSEE_ID && selectedId !== p.id) return false;
    if (event.actorIds.length && p.characterId) return event.actorIds.includes(p.characterId);
    return event.actorIds.includes(p.id) || (!!p.name && event.actorNames.includes(p.name));
  }) ? event : undefined;
}

export const SLEEP_SCHEDULE_PRESETS: ReadonlyArray<{
  label: string;
  sleepStartHour: number;
  desc: string;
}> = [
  { label: "白昼作息", sleepStartHour: 23, desc: "23:00–07:00 睡" },
  { label: "熬夜作息", sleepStartHour: 3, desc: "03:00–11:00 睡" },
  { label: "夜行作息", sleepStartHour: 8, desc: "08:00–16:00 睡" },
];

const SUNLIGHT_RESTRICTED_PATTERN =
  /吸血鬼|怕阳光|畏光|见不得太阳|避开阳光|不能晒太阳|阳光会灼伤|只在夜里出门|只在夜间外出|昼伏夜出|夜行性|日落后才出门/;

const NOCTURNAL_HINT_PATTERN =
  /夜行|深夜活动|夜猫子|昼伏夜出|通宵|守夜|只在晚上|半夜出没|夜班/;

function clampHour(value: unknown, fallback = DEFAULT_SLEEP_START_HOUR): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return ((n % 24) + 24) % 24;
}

export function formatHourClock(hour: number): string {
  const safe = clampHour(hour, 0);
  return `${String(safe).padStart(2, "0")}:00`;
}

export function formatMinuteClock(minuteOfDay: number): string {
  const safe = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function getWakeHourForSleepStart(sleepStartHour: number): number {
  return (clampHour(sleepStartHour) + SLEEP_DURATION_HOURS) % 24;
}

export function formatSleepWindowLabel(sleepStartHour: number): string {
  const start = clampHour(sleepStartHour);
  const wake = getWakeHourForSleepStart(start);
  return `${formatHourClock(start)}–${formatHourClock(wake)}`;
}

export function formatAwakeWindowLabel(sleepStartHour: number): string {
  const start = clampHour(sleepStartHour);
  const wake = getWakeHourForSleepStart(start);
  const wraps = start < wake;
  return `${formatHourClock(wake)}–${wraps ? "次日 " : ""}${formatHourClock(start)}`;
}

/**
 * Given current absolute totalMinutes and a chosen sleepStartHour,
 * computes the absolute minute timestamp of the upcoming auto-sleep point.
 */
export function computeNextAutoSleepMinutes(
  currentTotalMinutes: number,
  sleepStartHour: number,
  minRemainingMinutes = 30,
): number {
  const safeNow = Math.max(0, Math.floor(Number(currentTotalMinutes) || 0));
  const sleepMod = clampHour(sleepStartHour) * 60;
  const curMod = safeNow % 1440;
  let delta = (sleepMod - curMod + 1440) % 1440;
  if (delta < minRemainingMinutes) {
    delta += 1440;
  }
  return safeNow + delta;
}

/**
 * Computes the absolute wake-up minute timestamp after completing an 8-hour sleep
 * (used both on auto-sleep at bedtime and on early manual sleep).
 * Always lands exactly at `wakeHour:00` of the chosen schedule, guaranteeing >= 60m passage,
 * and returns the next day's exact 16-hour `nextAutoSleepAtMinutes`.
 */
export function computeSleepSettlementAdvance(
  currentTotalMinutes: number,
  nextSleepStartHour: number,
): {
  deltaMinutes: number;
  wakeTotalMinutes: number;
  nextAutoSleepAtMinutes: number;
  wakeHour: number;
} {
  const safeNow = Math.max(0, Math.floor(Number(currentTotalMinutes) || 0));
  const safeSleepStart = clampHour(nextSleepStartHour);
  const wakeHour = getWakeHourForSleepStart(safeSleepStart);
  const wakeMod = wakeHour * 60;
  const curMod = safeNow % 1440;
  let delta = (wakeMod - curMod + 1440) % 1440;
  // Ensure sleeping genuinely advances through the rest window (at least 4h when shifting schedules,
  // or exact 8h when triggered right at bedtime).
  if (delta < 240) {
    delta += 1440;
  }
  const wakeTotalMinutes = safeNow + delta;
  const nextAutoSleepAtMinutes = wakeTotalMinutes + AWAKE_DURATION_MINUTES;
  return {
    deltaMinutes: delta,
    wakeTotalMinutes,
    nextAutoSleepAtMinutes,
    wakeHour,
  };
}

export function isMinuteInsideCircularRange(
  minuteOfDay: number,
  startMinute: number,
  endMinute: number,
): boolean {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  const s = ((startMinute % 1440) + 1440) % 1440;
  const e = ((endMinute % 1440) + 1440) % 1440;
  if (s === e) return true;
  if (s < e) return m >= s && m < e;
  return m >= s || m < e;
}

export function isDaylightMinute(minuteOfDay: number): boolean {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  return m >= 6 * 60 && m < 18 * 60 + 30;
}

export interface CharacterOverlapInput {
  id: string;
  name: string;
  activeStartMinute?: number | null;
  activeEndMinute?: number | null;
  settingText?: string;
}

/**
 * Intersects a character's active routine (including wrap-around nocturnal schedules
 * and sunlight-avoidance traits) with the player's current awake cycle [dayStart, sleepAt].
 */
export function computeCharacterAwakeOverlap(
  character: CharacterOverlapInput,
  dayStartMinutes: number,
  nextSleepAtMinutes: number,
): CharacterAwakeOverlap {
  const text = String(character.settingText || "");
  const sunlightRestricted = SUNLIGHT_RESTRICTED_PATTERN.test(text);
  const nocturnalHint = sunlightRestricted || NOCTURNAL_HINT_PATTERN.test(text);

  let activeStartMinute =
    typeof character.activeStartMinute === "number" && Number.isFinite(character.activeStartMinute)
      ? ((Math.floor(character.activeStartMinute) % 1440) + 1440) % 1440
      : nocturnalHint
        ? 19 * 60
        : 6 * 60;
  let activeEndMinute =
    typeof character.activeEndMinute === "number" && Number.isFinite(character.activeEndMinute)
      ? ((Math.floor(character.activeEndMinute) % 1440) + 1440) % 1440
      : nocturnalHint
        ? 5 * 60
        : 23 * 60;

  // If sunlight-restricted character had legacy default daytime hours (06:00-23:00),
  // automatically shift their outdoor active schedule to night hours (19:00-05:00).
  if (sunlightRestricted && activeStartMinute === 6 * 60 && activeEndMinute === 23 * 60) {
    activeStartMinute = 19 * 60;
    activeEndMinute = 5 * 60;
  }

  const safeStart = Math.max(0, Math.floor(dayStartMinutes));
  const safeEnd = Math.max(safeStart + 60, Math.floor(nextSleepAtMinutes));
  const step = 15;

  let overlapMinutes = 0;
  let outdoorSafeOverlapMinutes = 0;
  let earliestOverlapAtMinutes: number | null = null;
  let latestOverlapAtMinutes: number | null = null;
  let earliestOutdoorAtMinutes: number | null = null;
  let latestOutdoorAtMinutes: number | null = null;
  const ranges: Array<{ start: number; end: number }> = [];

  for (let t = safeStart; t < safeEnd; t += step) {
    const mod = t % 1440;
    const isAwake = isMinuteInsideCircularRange(mod, activeStartMinute, activeEndMinute);
    if (!isAwake) continue;
    const outdoorOk = !sunlightRestricted || !isDaylightMinute(mod);
    overlapMinutes += step;
    if (earliestOverlapAtMinutes === null) earliestOverlapAtMinutes = t;
    latestOverlapAtMinutes = t + step;
    if (outdoorOk) {
      outdoorSafeOverlapMinutes += step;
      if (earliestOutdoorAtMinutes === null) earliestOutdoorAtMinutes = t;
      latestOutdoorAtMinutes = t + step;
    }
    const prev = ranges[ranges.length - 1];
    if (prev && prev.end === t) {
      prev.end = t + step;
    } else {
      ranges.push({ start: t, end: t + step });
    }
  }

  // Check if the character is active during the player's 8-hour sleep window after nextSleepAtMinutes
  let sleepWindowActiveMinutes = 0;
  for (let t = safeEnd; t < safeEnd + SLEEP_DURATION_MINUTES; t += step) {
    const mod = t % 1440;
    if (isMinuteInsideCircularRange(mod, activeStartMinute, activeEndMinute)) {
      sleepWindowActiveMinutes += step;
    }
  }

  const overlapRangesText =
    ranges.length > 0
      ? ranges
          .map((r) => `${formatMinuteClock(r.start)}–${formatMinuteClock(r.end)}`)
          .join(" / ")
      : "无重叠";

  const canDoorstepVisit = sunlightRestricted
    ? outdoorSafeOverlapMinutes >= 120
    : overlapMinutes >= 120;
  const canAppearInMapEvent = overlapMinutes >= 60;
  const activeDuringPlayerSleep = sleepWindowActiveMinutes >= 120;

  const routineLabel = `${formatMinuteClock(activeStartMinute)}–${formatMinuteClock(activeEndMinute)}`;
  const constraintTag = sunlightRestricted ? "（畏光/夜间外出）" : "";
  const availabilityLabel = canDoorstepVisit
    ? "可主动上门 / 可参与地图事件"
    : canAppearInMapEvent
      ? sunlightRestricted
        ? "白天畏光不出室外上门，仅可在室内或暗时地图事件出场"
        : "重叠偏短，仅适合地图事件"
      : "与玩家今日清醒时段错开（今日不上门，仅可能在玩家睡梦中发生动静写入故事书）";

  return {
    characterId: character.id,
    characterName: character.name,
    activeStartMinute,
    activeEndMinute,
    sunlightRestricted,
    overlapMinutes,
    overlapRangesText,
    earliestOverlapAtMinutes: sunlightRestricted
      ? earliestOutdoorAtMinutes ?? earliestOverlapAtMinutes
      : earliestOverlapAtMinutes,
    latestOverlapAtMinutes: sunlightRestricted
      ? latestOutdoorAtMinutes ?? latestOverlapAtMinutes
      : latestOverlapAtMinutes,
    canDoorstepVisit,
    canAppearInMapEvent,
    activeDuringPlayerSleep,
    summaryLine: `${character.name}${constraintTag}：作息 ${routineLabel}，与玩家今日重叠 ${overlapRangesText} → ${availabilityLabel}`,
  };
}

export function createInitialDailyChronicleState(
  currentTotalMinutes: number,
  sleepStartHour = DEFAULT_SLEEP_START_HOUR,
): DailyChronicleState {
  const safeNow = Math.max(0, Math.floor(Number(currentTotalMinutes) || 0));
  const safeSleep = clampHour(sleepStartHour);
  const nextSleep = computeNextAutoSleepMinutes(safeNow, safeSleep, 60);
  return {
    dayNumber: 1,
    sleepSchedule: {
      sleepStartHour: safeSleep,
      configured: false,
    },
    dayStartedAtMinutes: safeNow,
    nextAutoSleepAtMinutes: nextSleep,
    plannedForDayNumber: 0,
    todayEvents: [],
    todayCasualTalks: [],
    focusCharacterIds: [],
    narratorPreference: DEFAULT_NARRATOR_PREFERENCE,
    chapters: [],
    pendingAutoSleep: false,
  };
}

function cleanStr(value: unknown, maxLen = 400): string {
  return String(value || "").trim().slice(0, maxLen);
}

function normalizeEvent(raw: unknown, fallbackDay: number): DailyWorldEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<DailyWorldEvent>;
  const id = cleanStr(r.id, 80);
  const title = cleanStr(r.title, 80);
  if (!id || !title) return null;
  const delivery: DailyEventDelivery = r.delivery === "doorstep" ? "doorstep" : "map";
  const validStatuses = new Set<DailyEventStatus>([
    "scheduled",
    "chasing",
    "active",
    "engaged",
    "resolved",
    "missed",
  ]);
  const status: DailyEventStatus = validStatuses.has(r.status as DailyEventStatus)
    ? (r.status as DailyEventStatus)
    : delivery === "doorstep"
      ? "scheduled"
      : "active";
  const actorIds = Array.isArray(r.actorIds)
    ? r.actorIds.map((x) => cleanStr(x, 80)).filter(Boolean).slice(0, 6)
    : [];
  const actorNames = Array.isArray(r.actorNames)
    ? r.actorNames.map((x) => cleanStr(x, 60)).filter(Boolean).slice(0, 6)
    : [];
  const transcript: DailyEventTranscriptTurn[] = Array.isArray(r.transcript)
    ? r.transcript
        .map((t) => {
          if (!t || typeof t !== "object") return null;
          const tr = t as Partial<DailyEventTranscriptTurn>;
          const playerText = String(tr.playerText || "").trim();
          const aiText = String(tr.aiText || "").trim();
          if (!playerText && !aiText) return null;
          return {
            atMinutes: Number.isFinite(Number(tr.atMinutes)) ? Number(tr.atMinutes) : 0,
            sceneId: cleanStr(tr.sceneId, 80),
            sceneTitle: cleanStr(tr.sceneTitle, 80),
            speakerNames: Array.isArray(tr.speakerNames)
              ? tr.speakerNames.map((n) => cleanStr(n, 40)).filter(Boolean).slice(0, 4)
              : [],
            playerText,
            aiText,
          };
        })
        .filter((x): x is DailyEventTranscriptTurn => Boolean(x))
    : [];

  return {
    id,
    dayNumber: Number.isFinite(Number(r.dayNumber)) ? Math.max(1, Math.floor(Number(r.dayNumber))) : fallbackDay,
    delivery,
    title,
    sceneId: cleanStr(r.sceneId, 120),
    locationName: cleanStr(r.locationName, 80),
    actorIds,
    actorNames,
    teaser: cleanStr(r.teaser, 140),
    storyPreference: storyPreference(r.storyPreference) || undefined,
    premise: String(r.premise || "").trim(),
    openingProse: String(r.openingProse || "").trim(),
    ...(Array.isArray(r.quickChoices) ? { quickChoices: normalizeAutoOptions(r.quickChoices) } : {}),
    status,
    chaserCharacterId: cleanStr(r.chaserCharacterId, 80) || undefined,
    chaserCharacterName: cleanStr(r.chaserCharacterName, 60) || undefined,
    chaseStartedAtMinutes: Number.isFinite(Number(r.chaseStartedAtMinutes))
      ? Number(r.chaseStartedAtMinutes)
      : undefined,
    guaranteeCatchupAtMinutes: Number.isFinite(Number(r.guaranteeCatchupAtMinutes))
      ? Number(r.guaranteeCatchupAtMinutes)
      : undefined,
    overlapEndAtMinutes: Number.isFinite(Number(r.overlapEndAtMinutes))
      ? Number(r.overlapEndAtMinutes)
      : undefined,
    chaseHopsTaken: Number.isFinite(Number(r.chaseHopsTaken))
      ? Math.max(0, Math.floor(Number(r.chaseHopsTaken)))
      : 0,
    caughtAtMinutes: Number.isFinite(Number(r.caughtAtMinutes))
      ? Number(r.caughtAtMinutes)
      : undefined,
    caughtSceneId: cleanStr(r.caughtSceneId, 120) || undefined,
    engagedAtMinutes: Number.isFinite(Number(r.engagedAtMinutes))
      ? Number(r.engagedAtMinutes)
      : undefined,
    transcript,
  };
}

export function normalizeDailyChronicleState(
  raw: unknown,
  currentTotalMinutes: number,
): DailyChronicleState {
  if (!raw || typeof raw !== "object") {
    return createInitialDailyChronicleState(currentTotalMinutes);
  }
  const src = raw as Partial<DailyChronicleState>;
  const sleepStartHour = clampHour(src.sleepSchedule?.sleepStartHour, DEFAULT_SLEEP_START_HOUR);
  const configured = src.sleepSchedule?.configured === true;
  const dayNumber = Number.isFinite(Number(src.dayNumber))
    ? Math.max(1, Math.floor(Number(src.dayNumber)))
    : 1;
  const safeNow = Math.max(0, Math.floor(Number(currentTotalMinutes) || 0));
  const dayStartedAtMinutes = Number.isFinite(Number(src.dayStartedAtMinutes))
    ? Math.max(0, Math.floor(Number(src.dayStartedAtMinutes)))
    : safeNow;
  const nextAutoSleepAtMinutes = Number.isFinite(Number(src.nextAutoSleepAtMinutes))
    ? Math.max(dayStartedAtMinutes + 60, Math.floor(Number(src.nextAutoSleepAtMinutes)))
    : computeNextAutoSleepMinutes(safeNow, sleepStartHour, 60);
  const plannedForDayNumber = Number.isFinite(Number(src.plannedForDayNumber))
    ? Math.max(0, Math.floor(Number(src.plannedForDayNumber)))
    : 0;
  const todayEvents = Array.isArray(src.todayEvents)
    ? src.todayEvents
        .map((e) => normalizeEvent(e, dayNumber))
        .filter((x): x is DailyWorldEvent => Boolean(x))
        .slice(0, 8)
    : [];
  const todayCasualTalks: DailyCasualTalkRecord[] = Array.isArray(src.todayCasualTalks)
    ? src.todayCasualTalks
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const rec = item as Partial<DailyCasualTalkRecord>;
          const id = cleanStr(rec.id, 80);
          const turns = Array.isArray(rec.turns)
            ? rec.turns
                .map((t) => {
                  if (!t || typeof t !== "object") return null;
                  const tr = t as Partial<DailyCasualTalkTurn>;
                  const playerText = String(tr.playerText || "").trim();
                  const aiExcerpt = String(tr.aiExcerpt || "").trim();
                  if (!playerText && !aiExcerpt) return null;
                  return {
                    atMinutes: Number.isFinite(Number(tr.atMinutes)) ? Number(tr.atMinutes) : 0,
                    sceneTitle: cleanStr(tr.sceneTitle, 80),
                    playerText,
                    aiExcerpt,
                  };
                })
                .filter((x): x is DailyCasualTalkTurn => Boolean(x))
            : [];
          if (!id || !turns.length) return null;
          return {
            id,
            characterIds: Array.isArray(rec.characterIds)
              ? rec.characterIds.map((x) => cleanStr(x, 80)).filter(Boolean).slice(0, 6)
              : [],
            characterNames: Array.isArray(rec.characterNames)
              ? rec.characterNames.map((x) => cleanStr(x, 60)).filter(Boolean).slice(0, 6)
              : [],
            sceneTitle: cleanStr(rec.sceneTitle, 80),
            turns,
          };
        })
        .filter((x): x is DailyCasualTalkRecord => Boolean(x))
    : [];
  const chapters: DailyChronicleChapter[] = Array.isArray(src.chapters)
    ? src.chapters
        .map((ch) => {
          if (!ch || typeof ch !== "object") return null;
          const c = ch as Partial<DailyChronicleChapter>;
          const entries: DailyStorybookEntry[] = Array.isArray(c.entries)
            ? c.entries
                .map((en): DailyStorybookEntry | null => {
                  if (!en || typeof en !== "object") return null;
                  const e = en as Partial<DailyStorybookEntry>;
                  const title = cleanStr(e.title, 90);
                  const story = cleanStr(e.story, 3600);
                  if (!story) return null;
                  const kind: DailyStorybookEntryKind =
                    e.kind === "engaged_event" ||
                    e.kind === "unattended_event" ||
                    e.kind === "casual_talk" ||
                    e.kind === "offscreen_night"
                      ? e.kind
                      : "unattended_event";
                  const participationLabel: DailyStorybookEntry["participationLabel"] =
                    kind === "engaged_event"
                      ? "你参与了"
                      : kind === "casual_talk"
                        ? "今日闲聊"
                        : kind === "offscreen_night"
                          ? "睡梦中发生"
                          : "你未参与";
                  return {
                    id: cleanStr(e.id, 80) || `entry_${Math.random().toString(36).slice(2, 7)}`,
                    title,
                    locationName: cleanStr(e.locationName, 80) || undefined,
                    actorIds: Array.isArray(e.actorIds)
                      ? e.actorIds.map((x) => cleanStr(x, 80)).filter(Boolean).slice(0, 6)
                      : [],
                    actorNames: Array.isArray(e.actorNames)
                      ? e.actorNames.map((x) => cleanStr(x, 60)).filter(Boolean).slice(0, 6)
                      : [],
                    kind,
                    participationLabel,
                    story,
                    highlights: Array.isArray(e.highlights)
                      ? e.highlights.map((h) => cleanStr(h, 140)).filter(Boolean).slice(0, 4)
                      : [],
                  };
                })
                .filter((x): x is DailyStorybookEntry => Boolean(x))
                .slice(0, 12)
            : [];
          if (!entries.length) return null;
          const evolutions: DailyCharacterEvolution[] = Array.isArray(c.evolutions)
            ? c.evolutions
                .map((ev) => {
                  if (!ev || typeof ev !== "object") return null;
                  const v = ev as Partial<DailyCharacterEvolution>;
                  const characterId = cleanStr(v.characterId, 80);
                  const characterName = cleanStr(v.characterName, 60);
                  if (!characterName) return null;
                  const currentCondition =
                    typeof v.currentCondition === "string" ? cleanStr(v.currentCondition, 140) : undefined;
                  const livingImpression = cleanStr(v.livingImpression, 200) || undefined;
                  const habit = validHabit(v.habit) ? v.habit : undefined;
                  const interaction = normalizeNightlyInteraction(v.interaction);
                  if (currentCondition === undefined && !livingImpression && !habit && !interaction) return null;
                  return {
                    characterId,
                    characterName,
                    ...(currentCondition !== undefined ? { currentCondition } : {}),
                    ...(interaction ? { interaction } : {}),
                    ...(livingImpression ? { livingImpression } : {}),
                    ...(habit ? { habit } : {}),
                  };
                })
                .filter((x): x is DailyCharacterEvolution => Boolean(x))
            : [];
          return {
            dayNumber: Number.isFinite(Number(c.dayNumber)) ? Math.max(1, Math.floor(Number(c.dayNumber))) : 1,
            cycleLabel: cleanStr(c.cycleLabel, 80) || `第 ${Math.max(1, Math.floor(Number(c.dayNumber) || 1))} 天`,
            entries,
            evolutions,
            focusNextDayIds: Array.isArray(c.focusNextDayIds)
              ? c.focusNextDayIds.map((x) => cleanStr(x, 80)).filter(Boolean).slice(0, 6)
              : [],
            focusNextDayNames: Array.isArray(c.focusNextDayNames)
              ? c.focusNextDayNames.map((x) => cleanStr(x, 60)).filter(Boolean).slice(0, 6)
              : [],
            narratorPreferenceUsed: storyPreference(c.narratorPreferenceUsed),
            settledAtMinutes: Number.isFinite(Number(c.settledAtMinutes)) ? Number(c.settledAtMinutes) : 0,
          };
        })
        .filter((x): x is DailyChronicleChapter => Boolean(x))
        .slice(-30)
    : [];

  return {
    dayNumber,
    sleepSchedule: {
      sleepStartHour,
      configured,
    },
    dayStartedAtMinutes,
    nextAutoSleepAtMinutes,
    plannedForDayNumber,
    todayEvents,
    todayCasualTalks,
    ...(Array.isArray(src.todaySpeakerIds) ? {
      todaySpeakerIds: [...new Set(src.todaySpeakerIds.filter(id => typeof id === "string" && id))],
    } : {}),
    focusCharacterIds: Array.isArray(src.focusCharacterIds)
      ? src.focusCharacterIds.map((x) => cleanStr(x, 80)).filter(Boolean).slice(0, 6)
      : [],
    // Old worlds silently seeded the comic preset before any choice was made.
    narratorPreference: !configured && src.narratorPreference === OLD_AUTOMATIC_PREFERENCE
      ? DEFAULT_NARRATOR_PREFERENCE : storyPreference(src.narratorPreference),
    chapters,
    pendingAutoSleep: src.pendingAutoSleep === true || safeNow >= nextAutoSleepAtMinutes,
  };
}

/**
 * Formats a character's living condition & living history for injection into `<character>`
 * during daytime dialogue so settled changes genuinely shape how characters speak and act.
 */
export function buildLivingSettingPromptLines(character: {
  livingCondition?: string | null;
  livingHistory?: string[] | null;
}): string[] {
  const lines: string[] = [];
  const cond = String(character.livingCondition || "").trim();
  if (cond) {
    lines.push(`近期状态与处境：${cond}`);
  }
  const hist = Array.isArray(character.livingHistory)
    ? character.livingHistory.map((s) => String(s || "").trim()).filter(Boolean).slice(-6)
    : [];
  if (hist.length > 0) {
    lines.push(`在这个世界里沉淀下来的经历与对你的真实印象：\n${hist.map((h) => `- ${h}`).join("\n")}`);
  }
  return lines;
}

/**
 * Formats an active Daily World Event (including any earlier transcript before the player
 * stepped away to recruit help!) for injection into `<stage>`.
 */
export function buildActiveDailyEventStageBlock(
  event: DailyWorldEvent,
  currentSceneTitle: string,
  presentNames: string[],
): string {
  const lines: string[] = [
    `【今日正在发生的事件 · ${event.delivery === "doorstep" ? "主动找上门" : "现场动静"}】`,
    `事件标题：${event.title}（${event.locationName || currentSceneTitle}）`,
    `原本涉事人物：${event.actorNames.join("、") || "现场人物"}`,
    `此刻真在场的人：${presentNames.join("、") || "现场人物"}`,
  ];
  if (event.premise) {
    lines.push(`幕后真实起因与盘算（仅当事知情角色心里清楚，不要生硬背诵）：${event.premise}`);
  }
  if (event.openingProse && event.transcript.length === 0) {
    lines.push(`刚刚演出的现场开场：\n${event.openingProse.slice(0, 600)}`);
  }
  if (event.transcript.length > 0) {
    const recent = event.transcript.slice(-5);
    const recLines = recent.map(
      (t) =>
        `  · 在「${t.sceneTitle}」你说：「${t.playerText.slice(0, 120)}」→ 现场回应：${t.aiText
          .replace(/\s+/g, " ")
          .slice(0, 180)}`,
    );
    lines.push(
      `此前已经在这件事里发生过的真实进展（即使你刚才中途离开去叫人或办事，这件事并未重置，请紧接着往下演）：\n${recLines.join("\n")}`,
    );
  }
  const outsiders = presentNames.filter((n) => !event.actorNames.includes(n));
  if (outsiders.length > 0) {
    lines.push(
      `特别现场变化：你把「${outsiders.join("、")}」带到了这个正在进行的现场！请让原本涉事的角色立刻对「${outsiders.join("、")}」的到来做出鲜活反应，也让「${outsiders.join("、")}」自然介入眼前局势。`,
    );
  }
  return lines.join("\n");
}
