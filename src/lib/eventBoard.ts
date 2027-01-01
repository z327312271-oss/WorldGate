import type {
  ActiveDirectedEvent,
  DirectorCard,
  DirectorCardKind,
  DirectorCardStatus,
  DirectorCardTargetKind,
  DirectorDeckRefreshState,
  DirectorEventBoard,
  DirectorLongTermSummary,
  DirectorLongTermSummaryScope,
  DirectorRecentEvent,
  DirectedEventOutcome,
  EventMineAnchorType,
  EventMineStatus,
  EventMineTrigger,
  RuntimeEventMine,
  SceneHotspot,
  StatusPanelLogEntry,
  WorldClueImportance,
  WorldStateUpdate,
} from "../types/game";
import {
  deriveTextContextBudget,
  estimateTextTokens,
  type TextContextBudgetSettings,
} from "./contextBudget";

export const EVENT_BOARD_VERSION = 3;

const MAX_SUMMARY_LENGTH = 2400;
const MAX_SUMMARY_LONG_TERM_SUMMARIES = 4;
const MAX_SUMMARY_RECENT_EVENTS = 5;
const MAX_SUMMARY_EVENT_MINES = 3;
const MAX_SUMMARY_CARDS_PER_DECK = 3;
const AUTO_DIRECTOR_SUMMARY_PREFIX = "导演层摘要（本地自动整理，不是角色记忆）：";
const MAX_RECENT_EVENTS = 12;
const RECENT_EVENTS_KEEP_AFTER_COMPACT = 8;
const MAX_LONG_TERM_SUMMARIES = 12;
const MAX_LONG_TERM_SUMMARY_TEXT = 720;
const MAX_EVENT_MINES = 40;
const MAX_EVENT_MINE_LINES = 28;
const MAX_DIRECTOR_CARDS_PER_DECK = 16;
export const DISCOVERY_DECK_TARGET_SIZE = 4;
export const DISCOVERY_DECK_LOW_WATERMARK = 2;
export const REVISIT_DECK_TARGET_SIZE = 3;
export const REVISIT_DECK_LOW_WATERMARK = 1;
const SCENES_PER_ARMED_EVENT_MINE = 8;
const MAX_ARMED_EVENT_MINES = 5;
const MAX_NEW_EVENT_MINES_PER_RUN = 1;

const EVENT_MINE_STATUSES: EventMineStatus[] = [
  "armed",
  "triggered",
  "resolved",
  "expired",
  "rerouted",
];

const EVENT_MINE_TRIGGERS: EventMineTrigger[] = [
  "on_enter_scene",
  "on_leave_scene",
  "on_hotspot_interact",
  "director_lure",
];

const EVENT_MINE_ANCHOR_TYPES: EventMineAnchorType[] = [
  "scene",
  "hotspot",
  "character",
  "item",
  "mechanism",
  "location",
];

const DIRECTOR_CARD_KINDS: DirectorCardKind[] = ["discovery", "revisit"];
const DIRECTOR_CARD_STATUSES: DirectorCardStatus[] = [
  "ready",
  "reserved",
  "used",
  "expired",
];
const DIRECTOR_CARD_TARGET_KINDS: DirectorCardTargetKind[] = [
  "auto",
  "character",
  "item",
  "mechanism",
  "clue",
  "threat",
  "location",
  "region",
];
const DIRECTED_EVENT_OUTCOMES: DirectedEventOutcome[] = [
  "continue",
  "reward",
  "penalty",
  "settle",
];
const DECK_REFRESH_STATUSES: DirectorDeckRefreshState["status"][] = [
  "idle",
  "planning",
];

const IMPORTANCE_VALUES: WorldClueImportance[] = ["minor", "normal", "major"];
const IMPORTANCE_RANK: Record<WorldClueImportance, number> = {
  minor: 1,
  normal: 2,
  major: 3,
};
const LONG_TERM_SUMMARY_SCOPES: DirectorLongTermSummaryScope[] = [
  "timeline",
  "location",
  "character",
  "quest",
  "mixed",
];

const IMPORTANT_STATUS_PATTERN =
  /任务|目标|线索|危险|警戒|追踪|信任|好感|污染|风险|安全|倒计时|通缉|关系|敌意|恐慌|重伤|死亡|诅咒|权限|封锁|威胁|quest|goal|clue|danger|alarm|risk|safe|trust|relation|threat/i;

export type EventBoardUpdateSource =
  | "action"
  | "dialogue"
  | "region"
  | "system";

export interface EventBoardUpdateContext {
  sceneId?: string | null;
  locationKey?: string | null;
  source?: EventBoardUpdateSource;
  sourceLabel?: string;
}

export interface SceneEnterEventMineContext {
  sceneId?: string | null;
  locationKey?: string | null;
  now?: number;
}

export interface SceneEnterEventMineResult {
  board: DirectorEventBoard;
  triggeredMine: RuntimeEventMine | null;
  logText: string;
}

function canHotspotShowRuntimeEventMarker(hotspot: SceneHotspot) {
  if (!hotspot.id || hotspot.visible === false || hotspot.generationStatus === "failed") return false;
  if (hotspot.type === "entrance" || hotspot.type === "return") return false;
  return Boolean(
    hotspot.type === "dialogue" ||
      hotspot.type === "note" ||
      hotspot.type === "visual_patch" ||
      hotspot.entityKind ||
      hotspot.characterName ||
      hotspot.characterId,
  );
}

export function selectRuntimeEventMineForVisibleHotspots(params: {
  eventBoard?: DirectorEventBoard | null;
  sceneId?: string | null;
  locationKey?: string | null;
  hotspots?: SceneHotspot[] | null;
}): RuntimeEventMine | null {
  const visibleHotspotIds = new Set(
    (params.hotspots || [])
      .filter(canHotspotShowRuntimeEventMarker)
      .map((hotspot) => hotspot.id),
  );
  if (!visibleHotspotIds.size) return null;
  return (
    (params.eventBoard?.eventMines || [])
      .filter((mine) => {
        if (mine.status !== "armed" || !mine.hotspotId) return false;
        if (!visibleHotspotIds.has(mine.hotspotId)) return false;
        if (mine.sceneId && params.sceneId && mine.sceneId !== params.sceneId) return false;
        if (
          !mine.sceneId &&
          mine.locationKey &&
          params.locationKey &&
          mine.locationKey !== params.locationKey
        ) {
          return false;
        }
        return true;
      })
      .sort((left, right) => {
        const priorityDelta = (right.priority || 0) - (left.priority || 0);
        if (priorityDelta) return priorityDelta;
        return (left.createdAt || 0) - (right.createdAt || 0);
      })[0] || null
  );
}

export interface EventMineBudgetScene {
  sceneId?: string | null;
  locationKey?: string | null;
  isAvailable?: boolean;
}

export interface EventMineBudgetContext {
  availableSceneCount?: number;
  availableScenes?: EventMineBudgetScene[];
  scenesPerMine?: number;
  maxArmedMines?: number;
  maxNewMinesPerRun?: number;
}

export interface EventMineBudget {
  availableSceneCount: number;
  scenesPerMine: number;
  targetArmedMines: number;
  armedMineCount: number;
  totalMineCount: number;
  maxNewMines: number;
  status: "too_few" | "balanced" | "too_many";
  occupiedSceneIds: string[];
  occupiedLocationKeys: string[];
}

export interface EventBoardContextBudgetOptions {
  settings?: TextContextBudgetSettings | null;
  extraTokenEstimate?: number;
  now?: number;
}

export interface DirectorEventMineDraft {
  id?: string;
  trigger?: EventMineTrigger | null;
  sceneId?: string | null;
  locationKey?: string | null;
  hotspotId?: string | null;
  anchorType?: EventMineAnchorType;
  anchorName?: string | null;
  title?: string | null;
  openingLine?: string | null;
  lines?: string[] | null;
  summary?: string | null;
  priority?: number | null;
  delayMs?: number | null;
}

export interface AddRuntimeEventMinesOptions {
  now?: number;
  maxNewMines?: number;
}

export interface DirectorCardDraft {
  id?: string;
  title?: string | null;
  summary?: string | null;
  visualIntent?: string | null;
  targetKind?: DirectorCardTargetKind | null;
  targetName?: string | null;
  openingLine?: string | null;
  playerPrompt?: string | null;
  rewardHint?: string | null;
  penaltyHint?: string | null;
  minTurns?: number | null;
  maxTurns?: number | null;
  priority?: number | null;
}

export interface MergeDirectorCardsOptions {
  kind: DirectorCardKind;
  now?: number;
  maxCards?: number;
}

export interface DirectorDeckDrawContext {
  kind?: DirectorCardKind;
  sceneId?: string | null;
  locationKey?: string | null;
  now?: number;
}

export interface DirectorDeckDrawResult {
  board: DirectorEventBoard;
  card: DirectorCard | null;
}

export interface DirectorDeckRefreshNeed {
  kind: DirectorCardKind;
  shouldRefresh: boolean;
  readyCount: number;
  targetCount: number;
  lowWatermark: number;
  inFlight: boolean;
  dirty: boolean;
  requestId?: string;
}

export interface BeginDirectorDeckRefreshResult {
  board: DirectorEventBoard;
  requestId: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function cleanString(value: unknown, maxLength: number) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function cleanOptionalString(value: unknown, maxLength: number) {
  const text = cleanString(value, maxLength);
  return text || undefined;
}

function cleanNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function cleanTimestamp(value: unknown, fallback: number) {
  const number = cleanNumber(value);
  return number && number > 0 ? number : fallback;
}

function cleanEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback?: T,
) {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function createFallbackId(prefix: string, index: number, now: number) {
  return `${prefix}_${now}_${index}`;
}

function createRecentEventId(index: number, now: number) {
  return `recent_${now}_${index}_${Math.random().toString(36).slice(2, 8)}`;
}

function createLongTermSummaryId(index: number, now: number) {
  return `long_term_${now}_${index}_${Math.random().toString(36).slice(2, 8)}`;
}

function createDirectorCardId(kind: DirectorCardKind, index: number, now: number) {
  return `${kind}_card_${now}_${index}_${Math.random().toString(36).slice(2, 8)}`;
}

function createDirectedEventId(cardId: string, now: number) {
  return `directed_event_${cardId}_${now}_${Math.random().toString(36).slice(2, 8)}`;
}

function cleanIntegerInRange(value: unknown, fallback: number, min: number, max: number) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

function createEmptyDeckRefreshState(dirty = true): DirectorDeckRefreshState {
  return {
    status: "idle",
    dirty,
  };
}

export function createEmptyEventBoard(now = Date.now()): DirectorEventBoard {
  return {
    version: EVENT_BOARD_VERSION,
    summary: "",
    recentEvents: [],
    longTermSummaries: [],
    eventMines: [],
    discoveryDeck: [],
    revisitDeck: [],
    discoveryDeckRefresh: createEmptyDeckRefreshState(true),
    revisitDeckRefresh: createEmptyDeckRefreshState(true),
    activeDirectedEvent: null,
    updatedAt: now,
  };
}

function normalizeRecentEvent(
  value: unknown,
  index: number,
  now: number,
): DirectorRecentEvent | null {
  if (!isRecord(value)) return null;
  const text = cleanString(value.text, 360);
  if (!text) return null;
  return {
    id: cleanOptionalString(value.id, 80) || createFallbackId("recent", index, now),
    text,
    sceneId: cleanOptionalString(value.sceneId, 120),
    locationKey: cleanOptionalString(value.locationKey, 120),
    importance: cleanEnum(value.importance, IMPORTANCE_VALUES, "normal"),
    createdAt: cleanTimestamp(value.createdAt, now),
  };
}

function normalizeLongTermSummary(
  value: unknown,
  index: number,
  now: number,
): DirectorLongTermSummary | null {
  if (!isRecord(value)) return null;
  const text = cleanString(value.text, MAX_LONG_TERM_SUMMARY_TEXT);
  if (!text) return null;
  const title = cleanString(value.title, 120);
  const startAt = cleanTimestamp(value.startAt, now);
  const endAt = cleanTimestamp(value.endAt, startAt);
  return {
    id:
      cleanOptionalString(value.id, 100) ||
      createLongTermSummaryId(index, now),
    scope:
      cleanEnum(value.scope, LONG_TERM_SUMMARY_SCOPES, "mixed") || "mixed",
    title: title || "长期纪要",
    text,
    sceneId: cleanOptionalString(value.sceneId, 120),
    locationKey: cleanOptionalString(value.locationKey, 120),
    importance: cleanEnum(value.importance, IMPORTANCE_VALUES, "normal"),
    eventCount: cleanIntegerInRange(value.eventCount, 1, 1, 999),
    startAt: Math.min(startAt, endAt),
    endAt: Math.max(startAt, endAt),
    updatedAt: cleanTimestamp(value.updatedAt, now),
  };
}

function normalizeEventMine(
  value: unknown,
  index: number,
  now: number,
): RuntimeEventMine | null {
  if (!isRecord(value)) return null;
  const title = cleanString(value.title, 120);
  const openingLine = cleanOptionalString(value.openingLine, 220);
  const lines = Array.isArray(value.lines)
    ? value.lines
        .map((line) => cleanString(line, 420))
        .filter(Boolean)
        .slice(0, MAX_EVENT_MINE_LINES)
    : [];
  const summary = cleanOptionalString(value.summary, 480);
  if (!title && !openingLine && !summary && !lines.length) return null;
  return {
    id: cleanOptionalString(value.id, 80) || createFallbackId("mine", index, now),
    status: cleanEnum(value.status, EVENT_MINE_STATUSES, "armed") || "armed",
    trigger: cleanEnum(value.trigger, EVENT_MINE_TRIGGERS, "on_enter_scene") || "on_enter_scene",
    sceneId: cleanOptionalString(value.sceneId, 120),
    locationKey: cleanOptionalString(value.locationKey, 120),
    hotspotId: cleanOptionalString(value.hotspotId, 120),
    anchorType: cleanEnum(value.anchorType, EVENT_MINE_ANCHOR_TYPES),
    anchorName: cleanOptionalString(value.anchorName, 80),
    title: title || openingLine || lines[0] || summary || "未命名事件",
    openingLine,
    lines,
    summary,
    priority: cleanNumber(value.priority),
    delayMs: cleanNumber(value.delayMs),
    createdAt: cleanTimestamp(value.createdAt, now),
    updatedAt: cleanNumber(value.updatedAt),
    triggeredAt: cleanNumber(value.triggeredAt),
    resolvedAt: cleanNumber(value.resolvedAt),
    staleVisits: cleanNumber(value.staleVisits),
  };
}

function normalizeDirectorCard(
  value: unknown,
  index: number,
  now: number,
  kindFallback: DirectorCardKind,
): DirectorCard | null {
  if (!isRecord(value)) return null;
  const title = cleanString(value.title, 120);
  const summary = cleanOptionalString(value.summary, 520);
  const visualIntent = cleanOptionalString(value.visualIntent, 420);
  const openingLine = cleanOptionalString(value.openingLine, 260);
  if (!title && !summary && !visualIntent && !openingLine) return null;
  const minTurns = cleanIntegerInRange(value.minTurns, 2, 1, 8);
  const maxTurns = Math.max(
    minTurns,
    cleanIntegerInRange(value.maxTurns, 8, minTurns, 8),
  );
  const kind =
    cleanEnum(value.kind, DIRECTOR_CARD_KINDS, kindFallback) || kindFallback;
  return {
    id:
      cleanOptionalString(value.id, 100) ||
      createDirectorCardId(kind, index, now),
    kind,
    status: cleanEnum(value.status, DIRECTOR_CARD_STATUSES, "ready") || "ready",
    title: title || openingLine || summary || "Director card",
    summary,
    visualIntent,
    targetKind: cleanEnum(value.targetKind, DIRECTOR_CARD_TARGET_KINDS, "auto") || "auto",
    targetName: cleanOptionalString(value.targetName, 120),
    openingLine,
    playerPrompt: cleanOptionalString(value.playerPrompt, 220),
    rewardHint: cleanOptionalString(value.rewardHint, 240),
    penaltyHint: cleanOptionalString(value.penaltyHint, 240),
    minTurns,
    maxTurns,
    priority: cleanNumber(value.priority),
    createdAt: cleanTimestamp(value.createdAt, now),
    updatedAt: cleanNumber(value.updatedAt),
    reservedAt: cleanNumber(value.reservedAt),
    reservedForSceneId: cleanOptionalString(value.reservedForSceneId, 120),
    reservedForLocationKey: cleanOptionalString(value.reservedForLocationKey, 120),
    usedAt: cleanNumber(value.usedAt),
    expiredAt: cleanNumber(value.expiredAt),
  };
}

function normalizeDirectorDeck(
  value: unknown,
  now: number,
  kind: DirectorCardKind,
) {
  return Array.isArray(value)
    ? value
        .map((item, index) => normalizeDirectorCard(item, index, now, kind))
        .filter((item): item is DirectorCard => Boolean(item))
        .filter((card) => card.kind === kind)
        .slice(-MAX_DIRECTOR_CARDS_PER_DECK)
    : [];
}

function normalizeDeckRefreshState(
  value: unknown,
  fallbackDirty: boolean,
): DirectorDeckRefreshState {
  if (!isRecord(value)) return createEmptyDeckRefreshState(fallbackDirty);
  return {
    status: cleanEnum(value.status, DECK_REFRESH_STATUSES, "idle") || "idle",
    requestId: cleanOptionalString(value.requestId, 120),
    startedAt: cleanNumber(value.startedAt),
    lastFinishedAt: cleanNumber(value.lastFinishedAt),
    dirty: value.dirty === undefined ? fallbackDirty : Boolean(value.dirty),
    error: cleanOptionalString(value.error, 240),
  };
}

function normalizeActiveDirectedEvent(
  value: unknown,
  now: number,
): ActiveDirectedEvent | null {
  if (!isRecord(value)) return null;
  const id = cleanOptionalString(value.id, 120);
  const cardId = cleanOptionalString(value.cardId, 120);
  const sceneId = cleanOptionalString(value.sceneId, 120);
  const hotspotId = cleanOptionalString(value.hotspotId, 120);
  if (!id || !cardId || !sceneId || !hotspotId) return null;
  const minTurns = cleanIntegerInRange(value.minTurns, 2, 1, 8);
  const maxTurns = Math.max(
    minTurns,
    cleanIntegerInRange(value.maxTurns, 8, minTurns, 8),
  );
  return {
    id,
    cardId,
    sceneId,
    locationKey: cleanOptionalString(value.locationKey, 120),
    hotspotId,
    status:
      value.status === "settled" || value.status === "abandoned"
        ? value.status
        : "active",
    title: cleanString(value.title, 120) || "Director event",
    openingLine: cleanOptionalString(value.openingLine, 260),
    playerPrompt: cleanOptionalString(value.playerPrompt, 220),
    rewardHint: cleanOptionalString(value.rewardHint, 240),
    penaltyHint: cleanOptionalString(value.penaltyHint, 240),
    minTurns,
    maxTurns,
    turnCount: cleanIntegerInRange(value.turnCount, 0, 0, maxTurns),
    outcome: cleanEnum(value.outcome, DIRECTED_EVENT_OUTCOMES),
    createdAt: cleanTimestamp(value.createdAt, now),
    updatedAt: cleanNumber(value.updatedAt),
    settledAt: cleanNumber(value.settledAt),
  };
}

export function normalizeEventBoard(value: unknown): DirectorEventBoard {
  const now = Date.now();
  if (!isRecord(value)) return createEmptyEventBoard(now);

  const recentEvents = Array.isArray(value.recentEvents)
    ? value.recentEvents
        .map((item, index) => normalizeRecentEvent(item, index, now))
        .filter((item): item is DirectorRecentEvent => Boolean(item))
        .slice(-MAX_RECENT_EVENTS)
    : [];

  const longTermSummaries = Array.isArray(value.longTermSummaries)
    ? value.longTermSummaries
        .map((item, index) => normalizeLongTermSummary(item, index, now))
        .filter((item): item is DirectorLongTermSummary => Boolean(item))
        .slice(-MAX_LONG_TERM_SUMMARIES)
    : [];

  const eventMines = Array.isArray(value.eventMines)
    ? value.eventMines
        .map((item, index) => normalizeEventMine(item, index, now))
        .filter((item): item is RuntimeEventMine => Boolean(item))
        .slice(-MAX_EVENT_MINES)
    : [];
  const discoveryDeck = normalizeDirectorDeck(value.discoveryDeck, now, "discovery");
  const revisitDeck = normalizeDirectorDeck(value.revisitDeck, now, "revisit");

  return {
    version: EVENT_BOARD_VERSION,
    summary: cleanString(value.summary, MAX_SUMMARY_LENGTH),
    recentEvents,
    longTermSummaries,
    eventMines,
    discoveryDeck,
    revisitDeck,
    discoveryDeckRefresh: normalizeDeckRefreshState(
      value.discoveryDeckRefresh,
      discoveryDeck.filter((card) => card.status === "ready").length < DISCOVERY_DECK_LOW_WATERMARK,
    ),
    revisitDeckRefresh: normalizeDeckRefreshState(
      value.revisitDeckRefresh,
      revisitDeck.filter((card) => card.status === "ready").length < REVISIT_DECK_LOW_WATERMARK,
    ),
    activeDirectedEvent: normalizeActiveDirectedEvent(value.activeDirectedEvent, now),
    updatedAt: cleanTimestamp(value.updatedAt, now),
    lastCompactedAt: cleanNumber(value.lastCompactedAt),
    lastLongTermCompactedAt: cleanNumber(value.lastLongTermCompactedAt),
  };
}

function getUpdateName(update: WorldStateUpdate) {
  return cleanString(
    update.currencyName ||
      update.characterName ||
      update.name ||
      update.title ||
      update.id ||
      update.characterId,
    80,
  );
}

function getUpdateDetail(update: WorldStateUpdate, maxLength = 160) {
  return cleanString(
    update.progress ||
      update.relationship ||
      update.memory ||
      update.content ||
      update.description ||
      update.reason,
    maxLength,
  );
}

function getSourcePrefix(context?: EventBoardUpdateContext) {
  if (context?.sourceLabel) return cleanString(context.sourceLabel, 30);
  if (context?.source === "dialogue") return "对话";
  if (context?.source === "region") return "场景互动";
  if (context?.source === "action") return "行动";
  return "";
}

function withSourcePrefix(text: string, context?: EventBoardUpdateContext) {
  const prefix = getSourcePrefix(context);
  return prefix ? `${prefix}：${text}` : text;
}

function chooseImportance(
  current: WorldClueImportance,
  next: WorldClueImportance | undefined,
) {
  if (!next) return current;
  return IMPORTANCE_RANK[next] > IMPORTANCE_RANK[current] ? next : current;
}

function normalizeUpdateImportance(value: unknown): WorldClueImportance | undefined {
  return cleanEnum(value, IMPORTANCE_VALUES);
}

function buildRecentEventFromWorldUpdate(
  update: WorldStateUpdate,
  index: number,
  now: number,
  context?: EventBoardUpdateContext,
): DirectorRecentEvent | null {
  const name = getUpdateName(update);
  const detail = getUpdateDetail(update);
  let text = "";
  let importance: WorldClueImportance = "normal";

  if (update.kind === "money") {
    const amount = cleanNumber(update.amount ?? update.quantity);
    const currencyName = name || "钱";
    if (update.operation === "remove") {
      text = `花费金钱：${amount || 0} ${currencyName}`;
      importance = "minor";
    } else if (update.operation === "add") {
      text = `获得金钱：${amount || 0} ${currencyName}`;
      importance = "minor";
    } else {
      text = `金钱变化：${currencyName}`;
      importance = "minor";
    }
  } else if (update.kind === "inventory") {
    if (!name) return null;
    const quantity = cleanNumber(update.quantity);
    const amount = quantity && quantity > 1 ? ` x${quantity}` : "";
    if (update.operation === "remove") {
      text = `失去或消耗物品：${name}${amount}`;
      importance = "minor";
    } else if (update.operation === "add") {
      text = `获得物品：${name}${amount}`;
    } else {
      text = `物品更新：${name}${amount}`;
    }
    if (update.itemType === "key" || update.type === "key") importance = "major";
    if (update.itemType === "quest" || update.type === "quest") importance = "major";
    if (update.itemType === "clue" || update.type === "clue") importance = "normal";
  } else if (update.kind === "quest") {
    if (!name) return null;
    importance = "major";
    if (update.operation === "complete") {
      text = `任务完成：${name}`;
    } else if (update.operation === "fail") {
      text = `任务失败：${name}`;
    } else if (update.operation === "remove") {
      text = `任务移除：${name}`;
      importance = "normal";
    } else {
      text = `任务更新：${name}`;
    }
  } else if (update.kind === "clue") {
    if (!name && !detail) return null;
    const title = name || detail.slice(0, 24);
    text = `获得线索：${title}`;
    importance = normalizeUpdateImportance(update.importance) || "normal";
  } else if (update.kind === "character") {
    if (!name) return null;
    if (update.operation === "relationship") {
      text = `人物关系变化：${name}`;
      importance = "major";
    } else if (update.operation === "memory") {
      text = `人物记住了新事实：${name}`;
      importance = "major";
    } else if (update.operation === "move") {
      text = `人物位置变化：${name}`;
      importance = "normal";
    } else if (update.operation === "remove") {
      text = `人物状态移除：${name}`;
      importance = "normal";
    } else {
      text = `人物状态更新：${name}`;
      importance = "normal";
    }
  }

  if (!text) return null;
  const normalizedImportance = normalizeUpdateImportance(update.importance);
  importance = chooseImportance(importance, normalizedImportance);
  const fullText = detail ? `${text}。${detail}` : text;
  return {
    id: createRecentEventId(index, now),
    text: withSourcePrefix(cleanString(fullText, 360), context),
    sceneId: cleanOptionalString(context?.sceneId, 120),
    locationKey: cleanOptionalString(context?.locationKey, 120),
    importance,
    createdAt: now,
  };
}

function formatStatusLogValue(value: StatusPanelLogEntry["nextValue"]) {
  if (Array.isArray(value)) return value.map(String).join("、").trim().slice(0, 80) || "无";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (value === undefined || value === null) return "空";
  return String(value).trim().replace(/\s+/g, " ").slice(0, 80) || "空";
}

function getStatusLogNumberDelta(log: StatusPanelLogEntry) {
  const previous = Number(log.previousValue);
  const next = Number(log.nextValue);
  if (!Number.isFinite(previous) || !Number.isFinite(next)) return undefined;
  return next - previous;
}

function isStatusLogChanged(log: StatusPanelLogEntry) {
  return formatStatusLogValue(log.previousValue) !== formatStatusLogValue(log.nextValue);
}

function isStatusLogMeaningful(log: StatusPanelLogEntry) {
  if (!isStatusLogChanged(log)) return false;
  const label = cleanString(log.label || log.itemId, 80);
  const reason = cleanString(log.reason, 120);
  const searchableText = `${label} ${reason}`;
  const matchesImportantLabel = IMPORTANT_STATUS_PATTERN.test(searchableText);
  if (matchesImportantLabel) return true;
  if (log.group === "quest" || log.group === "character") return true;
  if (log.group === "world") return true;
  if (typeof log.previousValue === "boolean" || typeof log.nextValue === "boolean") return true;
  const numberDelta = getStatusLogNumberDelta(log);
  if (numberDelta !== undefined && Math.abs(numberDelta) >= 10) return true;
  if (
    (Array.isArray(log.previousValue) || Array.isArray(log.nextValue)) &&
    (log.group === "custom" || log.group === "player")
  ) {
    return matchesImportantLabel;
  }
  return false;
}

function getStatusLogImportance(log: StatusPanelLogEntry): WorldClueImportance {
  const label = cleanString(log.label || log.itemId, 80);
  const reason = cleanString(log.reason, 120);
  const searchableText = `${label} ${reason}`;
  if (log.group === "quest" || log.group === "character") return "major";
  if (IMPORTANT_STATUS_PATTERN.test(searchableText)) return "major";
  const numberDelta = getStatusLogNumberDelta(log);
  if (numberDelta !== undefined && Math.abs(numberDelta) >= 25) return "major";
  return "normal";
}

function buildRecentEventFromStatusLog(
  log: StatusPanelLogEntry,
  index: number,
  now: number,
  context?: EventBoardUpdateContext,
): DirectorRecentEvent | null {
  if (!isStatusLogMeaningful(log)) return null;
  const label = cleanString(log.label || log.itemId, 80);
  if (!label) return null;
  const previous = formatStatusLogValue(log.previousValue);
  const next = formatStatusLogValue(log.nextValue);
  const reason = cleanString(log.reason, 120);
  const body =
    previous === "空"
      ? `状态变化：${label} -> ${next}`
      : `状态变化：${label}：${previous} -> ${next}`;
  const fullText = reason ? `${body}。${reason}` : body;
  return {
    id: createRecentEventId(index, now),
    text: withSourcePrefix(cleanString(fullText, 360), context),
    sceneId: cleanOptionalString(context?.sceneId, 120),
    locationKey: cleanOptionalString(context?.locationKey, 120),
    importance: getStatusLogImportance(log),
    createdAt: now,
  };
}

function getRecentEventKey(event: DirectorRecentEvent) {
  return [
    event.text.toLowerCase(),
    event.sceneId || "",
    event.locationKey || "",
  ].join("|");
}

function getLongTermSummaryKey(summary: DirectorLongTermSummary) {
  return [
    summary.scope,
    summary.title.toLowerCase(),
    summary.locationKey || "",
    summary.sceneId || "",
    summary.text.toLowerCase(),
  ].join("|");
}

function getImportanceRank(value?: WorldClueImportance) {
  return value ? IMPORTANCE_RANK[value] || 0 : 0;
}

function chooseHighestImportance(events: DirectorRecentEvent[]) {
  return events.reduce<WorldClueImportance | undefined>(
    (current, event) => chooseImportance(current || "minor", event.importance),
    undefined,
  );
}

function getBoardLocationLabel(value: {
  sceneId?: string | null;
  locationKey?: string | null;
}) {
  const locationKey = cleanOptionalString(value.locationKey, 80);
  if (locationKey) return locationKey;
  const sceneId = cleanOptionalString(value.sceneId, 80);
  return sceneId ? `scene:${sceneId}` : "";
}

function getRecentEventCompactionGroup(event: DirectorRecentEvent) {
  const location = getBoardLocationLabel(event);
  if (location) {
    return {
      key: `location:${location}`,
      scope: "location" as const,
      title: `地点纪要：${location}`,
      sceneId: event.sceneId,
      locationKey: event.locationKey,
    };
  }
  if (/任务|目标|主线|线索|quest|goal|clue/i.test(event.text)) {
    return {
      key: "quest",
      scope: "quest" as const,
      title: "主线/线索纪要",
    };
  }
  if (/人物|角色|关系|记住|位置|信任|好感|character|relation|memory|trust/i.test(event.text)) {
    return {
      key: "character",
      scope: "character" as const,
      title: "角色纪要",
    };
  }
  return {
    key: "timeline",
    scope: "timeline" as const,
    title: "时间线纪要",
  };
}

function formatSummaryList(items: string[], emptyText = "") {
  const lines = items.map((item) => cleanString(item, 260)).filter(Boolean);
  return lines.length ? lines.join("；") : emptyText;
}

function describeEventForLongTermSummary(event: DirectorRecentEvent) {
  const text = cleanString(event.text, 160);
  const location = getBoardLocationLabel(event);
  const prefix = event.importance === "major" ? "重要" : "";
  return formatSummaryList([
    prefix,
    location ? `@${location}` : "",
    text,
  ], "");
}

function describeRecentEventForSummary(event: DirectorRecentEvent) {
  const text = cleanString(event.text, 220);
  if (!text) return "";
  const location = getBoardLocationLabel(event);
  const prefix = event.importance === "major" ? "重要" : "事实";
  return location ? `${prefix}@${location}: ${text}` : `${prefix}: ${text}`;
}

function describeLongTermSummaryForSummary(summary: DirectorLongTermSummary) {
  const title = cleanString(summary.title, 90);
  const text = cleanString(summary.text, 180);
  const count = summary.eventCount > 1 ? `${summary.eventCount} 条旧事件` : "";
  return formatSummaryList([title, count, text]);
}

function buildLongTermSummariesFromEvents(
  events: DirectorRecentEvent[],
  now: number,
) {
  const sortedEvents = [...events].sort((left, right) => left.createdAt - right.createdAt);
  const groups = new Map<
    string,
    {
      scope: DirectorLongTermSummaryScope;
      title: string;
      sceneId?: string;
      locationKey?: string;
      events: DirectorRecentEvent[];
    }
  >();

  for (const event of sortedEvents) {
    const group = getRecentEventCompactionGroup(event);
    const existing = groups.get(group.key);
    if (existing) {
      existing.events.push(event);
    } else {
      groups.set(group.key, {
        scope: group.scope,
        title: group.title,
        sceneId: group.sceneId,
        locationKey: group.locationKey,
        events: [event],
      });
    }
  }

  return [...groups.values()]
    .map((group, index): DirectorLongTermSummary | null => {
      const compactedText = group.events
        .map(describeEventForLongTermSummary)
        .filter(Boolean)
        .join("；");
      if (!compactedText) return null;
      const startAt = group.events[0]?.createdAt || now;
      const endAt = group.events.at(-1)?.createdAt || startAt;
      return {
        id: createLongTermSummaryId(index, now),
        scope: group.scope,
        title: group.title,
        text: cleanString(compactedText, MAX_LONG_TERM_SUMMARY_TEXT),
        sceneId: cleanOptionalString(group.sceneId, 120),
        locationKey: cleanOptionalString(group.locationKey, 120),
        importance: chooseHighestImportance(group.events),
        eventCount: group.events.length,
        startAt,
        endAt,
        updatedAt: now,
      };
    })
    .filter((summary): summary is DirectorLongTermSummary => Boolean(summary));
}

function mergeLongTermSummaries(
  current: DirectorLongTermSummary[],
  additions: DirectorLongTermSummary[],
) {
  if (!additions.length) return current.slice(-MAX_LONG_TERM_SUMMARIES);
  const seen = new Set(current.map(getLongTermSummaryKey));
  const merged = [...current];
  for (const summary of additions) {
    const key = getLongTermSummaryKey(summary);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(summary);
  }
  return merged
    .sort((left, right) => {
      const importanceDelta =
        getImportanceRank(left.importance) - getImportanceRank(right.importance);
      if (importanceDelta) return importanceDelta;
      return left.updatedAt - right.updatedAt;
    })
    .slice(-MAX_LONG_TERM_SUMMARIES)
    .sort((left, right) => left.updatedAt - right.updatedAt);
}

function compactRecentEventsIfNeeded(
  board: DirectorEventBoard,
  now: number,
): DirectorEventBoard {
  if (board.recentEvents.length <= MAX_RECENT_EVENTS) {
    return {
      ...board,
      recentEvents: board.recentEvents.slice(-MAX_RECENT_EVENTS),
    };
  }

  const sortedEvents = [...board.recentEvents].sort(
    (left, right) => left.createdAt - right.createdAt,
  );
  const eventsToKeep = sortedEvents.slice(-RECENT_EVENTS_KEEP_AFTER_COMPACT);
  const eventsToCompact = sortedEvents.slice(0, -RECENT_EVENTS_KEEP_AFTER_COMPACT);
  const nextLongTermSummaries = mergeLongTermSummaries(
    board.longTermSummaries,
    buildLongTermSummariesFromEvents(eventsToCompact, now),
  );

  return {
    ...board,
    recentEvents: eventsToKeep,
    longTermSummaries: nextLongTermSummaries,
    lastLongTermCompactedAt: now,
  };
}

function mergeRecentEventsAndCompact(
  current: DirectorEventBoard,
  nextEvents: DirectorRecentEvent[],
  now: number,
) {
  const seen = new Set(current.recentEvents.map(getRecentEventKey));
  const merged = [...current.recentEvents];
  for (const event of nextEvents) {
    const key = getRecentEventKey(event);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(event);
  }

  return compactRecentEventsIfNeeded({
    ...current,
    recentEvents: merged,
    updatedAt: now,
  }, now);
}

function estimateEventBoardMemoryTokens(board: DirectorEventBoard) {
  return estimateTextTokens({
    summary: board.summary,
    recentEvents: board.recentEvents.map((event) => ({
      text: event.text,
      sceneId: event.sceneId,
      locationKey: event.locationKey,
      importance: event.importance,
    })),
    longTermSummaries: board.longTermSummaries.map((summary) => ({
      scope: summary.scope,
      title: summary.title,
      text: summary.text,
      importance: summary.importance,
      eventCount: summary.eventCount,
    })),
  });
}

function trimLongTermSummariesForBudget(
  summaries: DirectorLongTermSummary[],
  tokenBudget: number,
) {
  const sorted = [...summaries].sort((left, right) => {
    const importanceDelta =
      getImportanceRank(right.importance) - getImportanceRank(left.importance);
    if (importanceDelta) return importanceDelta;
    return right.updatedAt - left.updatedAt;
  });
  const kept: DirectorLongTermSummary[] = [];
  let usedTokens = 0;
  for (const summary of sorted) {
    const summaryTokens = estimateTextTokens(summary);
    if (kept.length > 0 && usedTokens + summaryTokens > tokenBudget) continue;
    kept.push(summary);
    usedTokens += summaryTokens;
  }
  return kept.sort((left, right) => left.updatedAt - right.updatedAt);
}

export function compactEventBoardForContextBudget(
  board: unknown,
  options: EventBoardContextBudgetOptions = {},
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  const budget = deriveTextContextBudget(options.settings);
  const now = options.now || Date.now();
  const extraTokenEstimate = Math.max(0, Math.floor(options.extraTokenEstimate || 0));
  const targetBudget = Math.max(
    1200,
    Math.min(budget.eventBoardTokenBudget, budget.summaryTriggerTokens - extraTokenEstimate),
  );

  if (estimateEventBoardMemoryTokens(current) <= targetBudget) return current;

  let next = current;
  if (next.recentEvents.length > 4) {
    const keepCount = Math.max(4, Math.min(RECENT_EVENTS_KEEP_AFTER_COMPACT, Math.floor(next.recentEvents.length / 2)));
    const sortedEvents = [...next.recentEvents].sort(
      (left, right) => left.createdAt - right.createdAt,
    );
    const eventsToKeep = sortedEvents.slice(-keepCount);
    const eventsToCompact = sortedEvents.slice(0, -keepCount);
    next = {
      ...next,
      recentEvents: eventsToKeep,
      longTermSummaries: mergeLongTermSummaries(
        next.longTermSummaries,
        buildLongTermSummariesFromEvents(eventsToCompact, now),
      ),
      lastLongTermCompactedAt: now,
      updatedAt: now,
    };
  }

  if (estimateEventBoardMemoryTokens(next) > targetBudget) {
    next = {
      ...next,
      longTermSummaries: trimLongTermSummariesForBudget(
        next.longTermSummaries,
        Math.max(800, targetBudget - estimateTextTokens(next.recentEvents)),
      ),
      updatedAt: now,
    };
  }

  return refreshDirectorSummary(next, { now });
}

function describeActiveDirectedEventForSummary(event: ActiveDirectedEvent) {
  const title = cleanString(event.title, 120);
  const location = getBoardLocationLabel(event);
  const turnText =
    event.status === "active"
      ? `第 ${event.turnCount}/${event.maxTurns} 回合`
      : event.outcome
        ? `${event.status}/${event.outcome}`
        : event.status;
  const target = cleanOptionalString(event.hotspotId, 80);
  return formatSummaryList([
    title || "未命名强事件",
    turnText,
    location ? `位置 ${location}` : "",
    target ? `目标 ${target}` : "",
  ]);
}

function describeMineForSummary(mine: RuntimeEventMine) {
  const title = cleanString(mine.title, 100);
  const location = getBoardLocationLabel(mine);
  const anchor = cleanOptionalString(mine.anchorName, 70);
  const summary = cleanOptionalString(mine.summary || mine.openingLine, 120);
  return formatSummaryList([
    title || "未命名事件雷",
    location ? `位置 ${location}` : "",
    anchor ? `锚点 ${anchor}` : "",
    summary || "",
  ]);
}

function describeCardForSummary(card: DirectorCard) {
  const title = cleanString(card.title, 100);
  const target = cleanOptionalString(card.targetName, 70);
  const intent = cleanOptionalString(card.visualIntent || card.summary, 130);
  const status = card.status === "reserved" ? "reserved" : "";
  return formatSummaryList([
    title || "未命名导演牌",
    target ? `目标 ${target}` : "",
    intent || "",
    status,
  ]);
}

function buildDirectorSummary(board: DirectorEventBoard) {
  const sections: string[] = [];
  const longTermSummaries = [...board.longTermSummaries]
    .sort((left, right) => {
      const importanceDelta =
        getImportanceRank(right.importance) - getImportanceRank(left.importance);
      if (importanceDelta) return importanceDelta;
      return right.updatedAt - left.updatedAt;
    })
    .slice(0, MAX_SUMMARY_LONG_TERM_SUMMARIES)
    .map(describeLongTermSummaryForSummary)
    .filter(Boolean);
  if (longTermSummaries.length) {
    sections.push(`长期纪要：${formatSummaryList(longTermSummaries)}`);
  }

  const recentEvents = [...board.recentEvents]
    .sort((left, right) => left.createdAt - right.createdAt)
    .slice(-MAX_SUMMARY_RECENT_EVENTS)
    .map(describeRecentEventForSummary)
    .filter(Boolean);

  if (recentEvents.length) {
    sections.push(`近期事实：${formatSummaryList(recentEvents)}`);
  }

  if (board.activeDirectedEvent) {
    sections.push(
      `当前强事件：${describeActiveDirectedEventForSummary(board.activeDirectedEvent)}`,
    );
  }

  const armedMines = board.eventMines
    .filter((mine) => mine.status === "armed")
    .sort((left, right) => {
      const priorityDelta = getMinePriority(right) - getMinePriority(left);
      if (priorityDelta) return priorityDelta;
      return left.createdAt - right.createdAt;
    })
    .slice(0, MAX_SUMMARY_EVENT_MINES)
    .map(describeMineForSummary)
    .filter(Boolean);
  if (armedMines.length) {
    sections.push(`待触发事件雷：${formatSummaryList(armedMines)}`);
  }

  const discoveryCards = board.discoveryDeck
    .filter((card) => card.status === "ready" || card.status === "reserved")
    .slice(0, MAX_SUMMARY_CARDS_PER_DECK)
    .map(describeCardForSummary)
    .filter(Boolean);
  if (discoveryCards.length) {
    sections.push(`发现牌方向：${formatSummaryList(discoveryCards)}`);
  }

  const revisitCards = board.revisitDeck
    .filter((card) => card.status === "ready" || card.status === "reserved")
    .slice(0, MAX_SUMMARY_CARDS_PER_DECK)
    .map(describeCardForSummary)
    .filter(Boolean);
  if (revisitCards.length) {
    sections.push(`回访牌方向：${formatSummaryList(revisitCards)}`);
  }

  if (!sections.length) return "";
  return cleanString(
    [
      AUTO_DIRECTOR_SUMMARY_PREFIX,
      ...sections,
      "层级提醒：未触发导演安排不能当作已发生事实；NPC 只能知道其视角内的信息。",
    ].join(" "),
    MAX_SUMMARY_LENGTH,
  );
}

export function refreshDirectorSummary(
  board: unknown,
  options: { now?: number } = {},
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  const summary = buildDirectorSummary(current);
  if (summary === current.summary) return current;
  if (!summary && !current.summary) return current;
  if (!summary && !current.summary.startsWith(AUTO_DIRECTOR_SUMMARY_PREFIX)) return current;
  const now = options.now || Date.now();
  return normalizeEventBoard({
    ...current,
    summary,
    updatedAt: now,
  });
}

function cleanNonNegativeInteger(value: unknown) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function getAvailableSceneCount(context: EventMineBudgetContext = {}) {
  if (Array.isArray(context.availableScenes)) {
    return context.availableScenes.filter(
      (scene) =>
        scene?.isAvailable !== false &&
        Boolean(
          cleanOptionalString(scene.sceneId, 120) ||
            cleanOptionalString(scene.locationKey, 120),
        ),
    ).length;
  }
  return cleanNonNegativeInteger(context.availableSceneCount);
}

export function calculateEventMineBudget(
  board: unknown,
  context: EventMineBudgetContext = {},
): EventMineBudget {
  const current = normalizeEventBoard(board);
  const availableSceneCount = getAvailableSceneCount(context);
  const scenesPerMine =
    cleanNonNegativeInteger(context.scenesPerMine) || SCENES_PER_ARMED_EVENT_MINE;
  const maxArmedMines =
    cleanNonNegativeInteger(context.maxArmedMines) || MAX_ARMED_EVENT_MINES;
  const maxNewMinesPerRun =
    cleanNonNegativeInteger(context.maxNewMinesPerRun) ||
    MAX_NEW_EVENT_MINES_PER_RUN;
  const targetArmedMines = Math.min(
    maxArmedMines,
    Math.floor(availableSceneCount / scenesPerMine),
  );
  const armedMines = current.eventMines.filter((mine) => mine.status === "armed");
  const armedMineCount = armedMines.length;
  const status =
    armedMineCount < targetArmedMines
      ? "too_few"
      : armedMineCount > targetArmedMines
        ? "too_many"
        : "balanced";
  const occupiedSceneIds = [
    ...new Set(
      armedMines
        .map((mine) => cleanOptionalString(mine.sceneId, 120))
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const occupiedLocationKeys = [
    ...new Set(
      armedMines
        .map((mine) => cleanOptionalString(mine.locationKey, 120))
        .filter((key): key is string => Boolean(key)),
    ),
  ];

  return {
    availableSceneCount,
    scenesPerMine,
    targetArmedMines,
    armedMineCount,
    totalMineCount: current.eventMines.length,
    maxNewMines:
      status === "too_few"
        ? Math.min(maxNewMinesPerRun, targetArmedMines - armedMineCount)
        : 0,
    status,
    occupiedSceneIds,
    occupiedLocationKeys,
  };
}

export function appendWorldUpdateRecentEvents(
  board: unknown,
  updates: WorldStateUpdate[] | null | undefined,
  context?: EventBoardUpdateContext,
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  if (!Array.isArray(updates) || updates.length === 0) return current;

  const now = Date.now();
  const nextEvents = updates
    .map((update, index) =>
      update && typeof update === "object"
        ? buildRecentEventFromWorldUpdate(update, index, now, context)
        : null,
    )
    .filter((event): event is DirectorRecentEvent => Boolean(event));

  if (!nextEvents.length) return current;

  return refreshDirectorSummary(
    mergeRecentEventsAndCompact(current, nextEvents, now),
    { now },
  );
}

export function appendStatusLogRecentEvents(
  board: unknown,
  logs: StatusPanelLogEntry[] | null | undefined,
  context?: EventBoardUpdateContext,
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  if (!Array.isArray(logs) || logs.length === 0) return current;

  const now = Date.now();
  const nextEvents = logs
    .map((log, index) =>
      log && typeof log === "object"
        ? buildRecentEventFromStatusLog(log, index, now, context)
        : null,
    )
    .filter((event): event is DirectorRecentEvent => Boolean(event));

  if (!nextEvents.length) return current;

  return refreshDirectorSummary(
    mergeRecentEventsAndCompact(current, nextEvents, now),
    { now },
  );
}

function getDeckByKind(board: DirectorEventBoard, kind: DirectorCardKind) {
  return kind === "discovery" ? board.discoveryDeck : board.revisitDeck;
}

function patchDeckByKind(
  board: DirectorEventBoard,
  kind: DirectorCardKind,
  deck: DirectorCard[],
) {
  return kind === "discovery"
    ? { ...board, discoveryDeck: deck }
    : { ...board, revisitDeck: deck };
}

function getRefreshStateByKind(board: DirectorEventBoard, kind: DirectorCardKind) {
  return kind === "discovery"
    ? board.discoveryDeckRefresh
    : board.revisitDeckRefresh;
}

function patchRefreshStateByKind(
  board: DirectorEventBoard,
  kind: DirectorCardKind,
  refresh: DirectorDeckRefreshState,
) {
  return kind === "discovery"
    ? { ...board, discoveryDeckRefresh: refresh }
    : { ...board, revisitDeckRefresh: refresh };
}

function getDirectorDeckDefaults(kind: DirectorCardKind) {
  return kind === "discovery"
    ? {
        targetCount: DISCOVERY_DECK_TARGET_SIZE,
        lowWatermark: DISCOVERY_DECK_LOW_WATERMARK,
      }
    : {
        targetCount: REVISIT_DECK_TARGET_SIZE,
        lowWatermark: REVISIT_DECK_LOW_WATERMARK,
      };
}

function getDirectorCardPriority(card: DirectorCard) {
  return Number.isFinite(card.priority) ? Number(card.priority) : 0;
}

function getDirectorCardDedupeKey(card: Pick<DirectorCard, "title" | "targetName" | "targetKind">) {
  return [
    cleanString(card.title, 120).toLowerCase(),
    cleanString(card.targetKind, 40).toLowerCase(),
    cleanString(card.targetName, 120).toLowerCase(),
  ].join("|");
}

function normalizeDirectorCardDraft(
  draft: DirectorCardDraft,
  index: number,
  now: number,
  kind: DirectorCardKind,
): DirectorCard | null {
  const title = cleanString(draft.title, 120);
  const summary = cleanOptionalString(draft.summary, 520);
  const visualIntent = cleanOptionalString(draft.visualIntent, 420);
  const openingLine = cleanOptionalString(draft.openingLine, 260);
  if (!title && !summary && !visualIntent && !openingLine) return null;
  const minTurns = cleanIntegerInRange(draft.minTurns, 2, 1, 8);
  const maxTurns = Math.max(
    minTurns,
    cleanIntegerInRange(draft.maxTurns, 8, minTurns, 8),
  );
  return {
    id:
      cleanOptionalString(draft.id, 100) ||
      createDirectorCardId(kind, index, now),
    kind,
    status: "ready",
    title: title || openingLine || summary || "Director card",
    summary,
    visualIntent,
    targetKind: cleanEnum(draft.targetKind, DIRECTOR_CARD_TARGET_KINDS, "auto") || "auto",
    targetName: cleanOptionalString(draft.targetName, 120),
    openingLine,
    playerPrompt: cleanOptionalString(draft.playerPrompt, 220),
    rewardHint: cleanOptionalString(draft.rewardHint, 240),
    penaltyHint: cleanOptionalString(draft.penaltyHint, 240),
    minTurns,
    maxTurns,
    priority: cleanNumber(draft.priority),
    createdAt: now,
    updatedAt: now,
  };
}

export function mergeDirectorCards(
  board: unknown,
  drafts: DirectorCardDraft[] | null | undefined,
  options: MergeDirectorCardsOptions,
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  if (!Array.isArray(drafts) || drafts.length === 0) return current;
  const now = options.now || Date.now();
  const maxCards = cleanNonNegativeInteger(options.maxCards) || MAX_DIRECTOR_CARDS_PER_DECK;
  const existingDeck = getDeckByKind(current, options.kind);
  const existingKeys = new Set(existingDeck.map(getDirectorCardDedupeKey));
  const nextDeck = [...existingDeck];

  for (const draft of drafts) {
    const card = normalizeDirectorCardDraft(draft, nextDeck.length, now, options.kind);
    if (!card) continue;
    const key = getDirectorCardDedupeKey(card);
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    nextDeck.push(card);
  }

  const trimmedDeck = nextDeck
    .slice(-maxCards)
    .sort((left, right) => {
      if (left.status === "ready" && right.status !== "ready") return -1;
      if (left.status !== "ready" && right.status === "ready") return 1;
      const priorityDelta = getDirectorCardPriority(right) - getDirectorCardPriority(left);
      if (priorityDelta) return priorityDelta;
      return left.createdAt - right.createdAt;
    });

  const patched = patchDeckByKind(current, options.kind, trimmedDeck);
  const refresh = {
    ...getRefreshStateByKind(patched, options.kind),
    status: "idle" as const,
    requestId: undefined,
    startedAt: undefined,
    lastFinishedAt: now,
    dirty: false,
    error: undefined,
  };
  return refreshDirectorSummary({
    ...patchRefreshStateByKind(patched, options.kind, refresh),
    updatedAt: now,
  }, { now });
}

export function getDirectorDeckRefreshNeed(
  board: unknown,
  kind: DirectorCardKind,
): DirectorDeckRefreshNeed {
  const current = normalizeEventBoard(board);
  const deck = getDeckByKind(current, kind);
  const refresh = getRefreshStateByKind(current, kind);
  const defaults = getDirectorDeckDefaults(kind);
  const readyCount = deck.filter((card) => card.status === "ready").length;
  const inFlight = refresh.status === "planning" && Boolean(refresh.requestId);
  const shouldRefresh =
    !inFlight &&
    (readyCount < defaults.lowWatermark || refresh.dirty === true);
  return {
    kind,
    shouldRefresh,
    readyCount,
    targetCount: defaults.targetCount,
    lowWatermark: defaults.lowWatermark,
    inFlight,
    dirty: refresh.dirty === true,
    requestId: refresh.requestId,
  };
}

export function markDirectorDeckDirty(
  board: unknown,
  kind?: DirectorCardKind,
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  const kinds = kind ? [kind] : DIRECTOR_CARD_KINDS;
  let next = current;
  for (const targetKind of kinds) {
    const refresh = getRefreshStateByKind(next, targetKind);
    next = patchRefreshStateByKind(next, targetKind, {
      ...refresh,
      dirty: true,
    });
  }
  return refreshDirectorSummary({
    ...next,
    updatedAt: Date.now(),
  });
}

export function beginDirectorDeckRefresh(
  board: unknown,
  kind: DirectorCardKind,
  now = Date.now(),
): BeginDirectorDeckRefreshResult {
  const current = normalizeEventBoard(board);
  const requestId = `${kind}_refresh_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const next = patchRefreshStateByKind(current, kind, {
    status: "planning",
    requestId,
    startedAt: now,
    lastFinishedAt: getRefreshStateByKind(current, kind).lastFinishedAt,
    dirty: false,
    error: undefined,
  });
  return {
    board: refreshDirectorSummary({
      ...next,
      updatedAt: now,
    }, { now }),
    requestId,
  };
}

export function finishDirectorDeckRefresh(
  board: unknown,
  kind: DirectorCardKind,
  requestId: string,
  options: {
    cards?: DirectorCardDraft[] | null;
    error?: string | null;
    now?: number;
  } = {},
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  const refresh = getRefreshStateByKind(current, kind);
  if (refresh.requestId && refresh.requestId !== requestId) return current;
  const now = options.now || Date.now();
  const dirty = refresh.dirty === true;
  const merged = options.cards?.length
    ? mergeDirectorCards(current, options.cards, {
        kind,
        now,
        maxCards: MAX_DIRECTOR_CARDS_PER_DECK,
      })
    : current;
  const nextRefresh: DirectorDeckRefreshState = {
    status: "idle",
    requestId: undefined,
    startedAt: undefined,
    lastFinishedAt: now,
    dirty,
    error: cleanOptionalString(options.error, 240),
  };
  return refreshDirectorSummary({
    ...patchRefreshStateByKind(merged, kind, nextRefresh),
    updatedAt: now,
  }, { now });
}

export function drawDirectorCard(
  board: unknown,
  context: DirectorDeckDrawContext = {},
): DirectorDeckDrawResult {
  const current = normalizeEventBoard(board);
  const kind = context.kind || "discovery";
  const now = context.now || Date.now();
  const deck = getDeckByKind(current, kind);
  const candidates = deck
    .filter((card) => card.status === "ready")
    .sort((left, right) => {
      const priorityDelta = getDirectorCardPriority(right) - getDirectorCardPriority(left);
      if (priorityDelta) return priorityDelta;
      return left.createdAt - right.createdAt;
    });
  const card = candidates[0] || null;
  if (!card) {
    return { board: current, card: null };
  }
  const reserved: DirectorCard = {
    ...card,
    status: "reserved",
    reservedAt: now,
    reservedForSceneId: cleanOptionalString(context.sceneId, 120),
    reservedForLocationKey: cleanOptionalString(context.locationKey, 120),
    updatedAt: now,
  };
  const nextDeck = deck.map((item) => (item.id === card.id ? reserved : item));
  return {
    card: reserved,
    board: refreshDirectorSummary({
      ...patchDeckByKind(current, kind, nextDeck),
      updatedAt: now,
    }, { now }),
  };
}

export function markDirectorCardUsed(
  board: unknown,
  cardId: string | null | undefined,
  options: { kind?: DirectorCardKind; now?: number } = {},
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  const id = cleanOptionalString(cardId, 120);
  if (!id) return current;
  const now = options.now || Date.now();
  const kinds = options.kind ? [options.kind] : DIRECTOR_CARD_KINDS;
  let next = current;
  let changed = false;
  for (const kind of kinds) {
    const deck = getDeckByKind(next, kind);
    const nextDeck = deck.map((card) => {
      if (card.id !== id) return card;
      changed = true;
      return {
        ...card,
        status: "used" as const,
        usedAt: now,
        updatedAt: now,
      };
    });
    next = patchDeckByKind(next, kind, nextDeck);
  }
  return changed
    ? refreshDirectorSummary({
        ...next,
        updatedAt: now,
      }, { now })
    : current;
}

export function expireDirectorCard(
  board: unknown,
  cardId: string | null | undefined,
  options: { kind?: DirectorCardKind; now?: number } = {},
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  const id = cleanOptionalString(cardId, 120);
  if (!id) return current;
  const now = options.now || Date.now();
  const kinds = options.kind ? [options.kind] : DIRECTOR_CARD_KINDS;
  let next = current;
  let changed = false;
  for (const kind of kinds) {
    const deck = getDeckByKind(next, kind);
    const nextDeck = deck.map((card) => {
      if (card.id !== id) return card;
      changed = true;
      return {
        ...card,
        status: "expired" as const,
        expiredAt: now,
        updatedAt: now,
      };
    });
    next = patchDeckByKind(next, kind, nextDeck);
  }
  return changed
    ? refreshDirectorSummary({
        ...next,
        updatedAt: now,
      }, { now })
    : current;
}

export function createActiveDirectedEventFromCard({
  board,
  card,
  sceneId,
  locationKey,
  hotspotId,
  now = Date.now(),
}: {
  board: unknown;
  card: DirectorCard;
  sceneId: string;
  locationKey?: string | null;
  hotspotId: string;
  now?: number;
}): DirectorEventBoard {
  const current = markDirectorCardUsed(board, card.id, {
    kind: card.kind,
    now,
  });
  const minTurns = cleanIntegerInRange(card.minTurns, 2, 1, 8);
  const maxTurns = Math.max(
    minTurns,
    cleanIntegerInRange(card.maxTurns, 8, minTurns, 8),
  );
  const activeDirectedEvent: ActiveDirectedEvent = {
    id: createDirectedEventId(card.id, now),
    cardId: card.id,
    sceneId,
    locationKey: cleanOptionalString(locationKey, 120),
    hotspotId,
    status: "active",
    title: card.title,
    openingLine: card.openingLine,
    playerPrompt: card.playerPrompt,
    rewardHint: card.rewardHint,
    penaltyHint: card.penaltyHint,
    minTurns,
    maxTurns,
    turnCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  return refreshDirectorSummary({
    ...current,
    activeDirectedEvent,
    updatedAt: now,
  }, { now });
}

export function advanceActiveDirectedEventTurn(
  board: unknown,
  options: {
    eventId: string;
    outcome?: DirectedEventOutcome;
    settled?: boolean;
    now?: number;
  },
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  const active = current.activeDirectedEvent;
  if (!active || active.id !== options.eventId || active.status !== "active") {
    return current;
  }
  const now = options.now || Date.now();
  const nextTurnCount = Math.min(active.maxTurns, active.turnCount + 1);
  const outcome = cleanEnum(options.outcome, DIRECTED_EVENT_OUTCOMES);
  const shouldSettle =
    options.settled === true ||
    outcome === "reward" ||
    outcome === "penalty" ||
    outcome === "settle" ||
    nextTurnCount >= active.maxTurns;
  const nextActive: ActiveDirectedEvent = {
    ...active,
    turnCount: nextTurnCount,
    outcome: outcome || active.outcome,
    status: shouldSettle ? "settled" : "active",
    updatedAt: now,
    settledAt: shouldSettle ? now : active.settledAt,
  };
  return refreshDirectorSummary({
    ...current,
    activeDirectedEvent: nextActive,
    updatedAt: now,
  }, { now });
}

export function abandonActiveDirectedEvent(
  board: unknown,
  eventId: string,
  now = Date.now(),
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  const active = current.activeDirectedEvent;
  if (!active || active.id !== eventId || active.status !== "active") return current;
  return refreshDirectorSummary({
    ...current,
    activeDirectedEvent: {
      ...active,
      status: "abandoned",
      updatedAt: now,
      settledAt: now,
    },
    updatedAt: now,
  }, { now });
}

function getMinePlacementKeys(mine: Pick<RuntimeEventMine, "sceneId" | "locationKey">) {
  const keys: string[] = [];
  const sceneId = cleanOptionalString(mine.sceneId, 120);
  if (sceneId) keys.push(`scene:${sceneId}`);
  const locationKey = cleanOptionalString(mine.locationKey, 120);
  if (locationKey) keys.push(`location:${locationKey.toLowerCase()}`);
  return keys;
}

function normalizeDirectorMineDraft(
  draft: DirectorEventMineDraft,
  index: number,
  now: number,
): RuntimeEventMine | null {
  const title = cleanString(draft.title, 120);
  const openingLine = cleanOptionalString(draft.openingLine, 220);
  const lines = Array.isArray(draft.lines)
    ? draft.lines
        .map((line) => cleanString(line, 420))
        .filter(Boolean)
        .slice(0, MAX_EVENT_MINE_LINES)
    : [];
  const summary = cleanOptionalString(draft.summary, 480);
  const sceneId = cleanOptionalString(draft.sceneId, 120);
  const locationKey = cleanOptionalString(draft.locationKey, 120);
  const hotspotId = cleanOptionalString(draft.hotspotId, 120);
  if (!sceneId && !locationKey) return null;
  if (!title && !openingLine && !summary && !lines.length) return null;

  return {
    id:
      cleanOptionalString(draft.id, 80) ||
      createFallbackId("director_mine", index, now),
    status: "armed",
    trigger:
      cleanEnum(draft.trigger, EVENT_MINE_TRIGGERS) ||
      (hotspotId ? "on_hotspot_interact" : "on_enter_scene"),
    sceneId,
    locationKey,
    hotspotId,
    anchorType: cleanEnum(draft.anchorType, EVENT_MINE_ANCHOR_TYPES, "scene"),
    anchorName: cleanOptionalString(draft.anchorName, 80),
    title: title || openingLine || lines[0] || summary || "未命名事件",
    openingLine,
    lines,
    summary,
    priority: cleanNumber(draft.priority),
    delayMs: cleanNumber(draft.delayMs),
    createdAt: now,
    updatedAt: now,
  };
}

export function addRuntimeEventMines(
  board: unknown,
  drafts: DirectorEventMineDraft[] | null | undefined,
  options: AddRuntimeEventMinesOptions = {},
): DirectorEventBoard {
  const current = normalizeEventBoard(board);
  if (!Array.isArray(drafts) || !drafts.length) return current;
  const now = options.now || Date.now();
  const hasMaxNewMinesOption =
    options.maxNewMines !== undefined && options.maxNewMines !== null;
  const maxNewMines = hasMaxNewMinesOption
    ? cleanNonNegativeInteger(options.maxNewMines)
    : MAX_NEW_EVENT_MINES_PER_RUN;
  if (maxNewMines <= 0) return current;

  const occupied = new Set(
    current.eventMines
      .filter((mine) => mine.status === "armed")
      .flatMap(getMinePlacementKeys),
  );
  const nextMines = [...current.eventMines];
  let added = 0;

  for (const draft of drafts) {
    if (added >= maxNewMines) break;
    const mine = normalizeDirectorMineDraft(draft, added, now);
    if (!mine) continue;
    const placementKeys = getMinePlacementKeys(mine);
    if (!placementKeys.length || placementKeys.some((key) => occupied.has(key))) continue;
    placementKeys.forEach((key) => occupied.add(key));
    nextMines.push(mine);
    added += 1;
  }

  if (!added) return current;
  return refreshDirectorSummary({
    ...current,
    eventMines: nextMines,
    updatedAt: now,
  }, { now });
}

function matchesSceneEnterMine(
  mine: RuntimeEventMine,
  context: SceneEnterEventMineContext,
) {
  if (mine.status !== "armed" || mine.trigger !== "on_enter_scene") return false;
  const sceneId = cleanOptionalString(context.sceneId, 120);
  const locationKey = cleanOptionalString(context.locationKey, 120);
  if (mine.sceneId) return mine.sceneId === sceneId;
  if (mine.locationKey) return mine.locationKey === locationKey;
  return false;
}

function getMinePriority(mine: RuntimeEventMine) {
  return Number.isFinite(mine.priority) ? Number(mine.priority) : 0;
}

function getTriggeredMineLogText(mine: RuntimeEventMine) {
  const body = cleanString(
    mine.openingLine || mine.lines?.[0] || mine.summary || mine.title,
    360,
  );
  const title = cleanString(mine.title, 120);
  if (title && body && title !== body) return `${title}\n${body}`;
  return body || title || "这里发生了一件事。";
}

function createTriggeredMineRecentEvent(
  mine: RuntimeEventMine,
  context: SceneEnterEventMineContext,
  now: number,
): DirectorRecentEvent {
  const detail = cleanString(mine.summary || mine.openingLine || "", 160);
  const text = detail
    ? `事件触发：${mine.title}。${detail}`
    : `事件触发：${mine.title}`;
  return {
    id: createRecentEventId(0, now),
    text: cleanString(text, 360),
    sceneId: cleanOptionalString(context.sceneId, 120),
    locationKey: cleanOptionalString(context.locationKey, 120),
    importance: "major",
    createdAt: now,
  };
}

function resolveRuntimeEventMine(
  current: DirectorEventBoard,
  triggeredMine: RuntimeEventMine,
  context: SceneEnterEventMineContext,
  now: number,
): SceneEnterEventMineResult {
  const resolvedMine: RuntimeEventMine = {
    ...triggeredMine,
    status: "resolved",
    updatedAt: now,
    triggeredAt: now,
    resolvedAt: now,
  };
  const recentEvent = createTriggeredMineRecentEvent(resolvedMine, context, now);
  const boardWithRecentEvent = mergeRecentEventsAndCompact(
    current,
    [recentEvent],
    now,
  );

  return {
    board: refreshDirectorSummary({
      ...boardWithRecentEvent,
      eventMines: boardWithRecentEvent.eventMines.map((mine) =>
        mine.id === resolvedMine.id ? resolvedMine : mine,
      ),
      updatedAt: now,
    }, { now }),
    triggeredMine: resolvedMine,
    logText: getTriggeredMineLogText(resolvedMine),
  };
}

export function triggerSceneEnterEventMine(
  board: unknown,
  context: SceneEnterEventMineContext,
): SceneEnterEventMineResult {
  const current = normalizeEventBoard(board);
  const now = context.now || Date.now();
  const candidates = current.eventMines
    .filter((mine) => matchesSceneEnterMine(mine, context))
    .sort((left, right) => {
      const priorityDelta = getMinePriority(right) - getMinePriority(left);
      if (priorityDelta) return priorityDelta;
      return left.createdAt - right.createdAt;
    });
  const triggeredMine = candidates[0] || null;
  if (!triggeredMine) {
    return {
      board: current,
      triggeredMine: null,
      logText: "",
    };
  }

  return resolveRuntimeEventMine(current, triggeredMine, context, now);
}

export function triggerRuntimeEventMineById(
  board: unknown,
  mineId: string,
  context: SceneEnterEventMineContext,
): SceneEnterEventMineResult {
  const current = normalizeEventBoard(board);
  const now = context.now || Date.now();
  const targetId = cleanString(mineId, 120);
  const triggeredMine = current.eventMines.find(
    (mine) => mine.id === targetId && mine.status === "armed",
  ) || null;
  if (!triggeredMine) {
    return {
      board: current,
      triggeredMine: null,
      logText: "",
    };
  }

  return resolveRuntimeEventMine(current, triggeredMine, context, now);
}
