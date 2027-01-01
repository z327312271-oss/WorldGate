import { readJourney } from "../../shared/journey";
﻿import { restoreInvitation } from "../../shared/characterInvitation";
import { normalizeStorytellerState } from "../../shared/worldStoryteller";
import { normalizeDailyChronicleState } from "../../shared/dailyChronicle";
import type {
  LiveWorldEvent,
  LiveWorldEventBeat,
  LiveWorldEventStatus,
  Scenario,
  StatusStepEffect,
  WorldCharacterState,
  WorldClue,
  WorldInventoryItem,
  WorldInventoryItemType,
  WorldMoney,
  WorldQuest,
  WorldQuestStatus,
  WorldRumor,
  WorldState,
  WorldStateUpdate,
} from "../types/game";
import {
  createWorldCharacterId,
  isNavigationCharacterName,
  normalizeWorldCharacterHeightCm,
} from "./worldCharacters";
import {
  normalizeActivityLocations,
  normalizeCharacterArtProfile,
} from "./characterDossiers";
import {
  normalizeWorldEntityRegistry,
  registerInventoryEntities,
  registerWorldUpdateEntities,
} from "./worldEntities";
import { createInitialCharacterStatusValues } from "./statusPanel";
import { hydrateWorldStateGameplay } from "./gameplayItems";
import { normalizeWorldRuntime, WORLD_START_MINUTES, worldStartMinutesForTimeOfDay } from "./worldRuntime";

export const WORLD_MONEY_ITEM_ID = "__world_money__";
export const DEFAULT_WORLD_MONEY_AMOUNT = 20;
export const DEFAULT_WORLD_MONEY_NAME = "钱";

export type SharedStorageTransferDirection = "deposit" | "withdraw";

export interface SharedStorageTransferResult {
  changed: boolean;
  message: string;
  worldState: WorldState;
}

const itemTypes = new Set<WorldInventoryItemType>([
  "common",
  "consumable",
  "equipment",
  "skill",
  "key",
  "quest",
  "clue",
]);

const questStatuses = new Set<WorldQuestStatus>([
  "active",
  "completed",
  "failed",
  "hidden",
]);

const clueImportance = new Set(["minor", "normal", "major"]);
const characterPresenceValues = new Set(["present", "nearby", "away", "unknown"]);
const characterImportanceValues = new Set(["preset", "temporary", "promoted", "key"]);
const characterAppearanceFrequencyValues = new Set(["common", "occasional", "rare"]);
const characterMobilityValues = new Set(["fixed", "mobile", "following"]);

function cleanText(value: unknown, maxLength = 280) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function cleanMoneyName(value: unknown) {
  const text = cleanText(value, 30);
  if (!text) return "";
  if (/^[?\uFFFD]+$/.test(text)) return "";
  if (/閽/.test(text)) return "";
  return text;
}

function cleanLongText(value: unknown, maxLength = 1200) {
  return String(value || "").trim().slice(0, maxLength);
}

function createWorldStateId(label: unknown, prefix: string, existingIds: Iterable<string> = []) {
  const raw = cleanText(label, 80);
  const base =
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 42) || prefix;
  const used = new Set(existingIds);
  let id = base.startsWith(`${prefix}_`) ? base : `${prefix}_${base}`;
  let index = 2;
  while (used.has(id)) {
    id = `${base}_${index}`;
    index += 1;
  }
  return id;
}

function normalizeStringList(value: unknown, limit = 12) {
  const source = Array.isArray(value)
    ? value
    : String(value || "").split(/[,\n，、]/);
  const used = new Set<string>();
  return source
    .map((item) => cleanText(item, 80))
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, limit);
}

function normalizeQuantity(value: unknown, fallback = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(999, Math.floor(number)));
}

function normalizeMoneyAmount(value: unknown, fallback = DEFAULT_WORLD_MONEY_AMOUNT) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(999999, Math.floor(number)));
}

function normalizeTimestamp(value: unknown, fallback = Date.now()) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function normalizeItemType(value: unknown): WorldInventoryItemType {
  const type = cleanText(value, 30) as WorldInventoryItemType;
  return itemTypes.has(type) ? type : "common";
}

function normalizeStoredEffects(value: unknown): StatusStepEffect[] | undefined {
  const effects = (Array.isArray(value) ? value : [])
    .map((raw) => {
      if (!raw || typeof raw !== "object") return null;
      const record = raw as Partial<StatusStepEffect>;
      const statusId = cleanText(record.statusId, 80);
      const steps = Number(record.steps);
      if (!statusId || !Number.isInteger(steps) || steps === 0) return null;
      return { statusId, steps: Math.max(-3, Math.min(3, steps)) };
    })
    .filter(Boolean)
    .slice(0, 8) as StatusStepEffect[];
  return effects.length ? effects : undefined;
}

function normalizeGameplayRuleStates(value: unknown): WorldState["ruleStates"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .map(([rawId, rawState]) => {
        const id = cleanText(rawId, 100);
        if (!id || !rawState || typeof rawState !== "object" || Array.isArray(rawState)) return null;
        const state = rawState as Record<string, unknown>;
        const triggerCount = normalizeQuantity(state.triggerCount, 0);
        const lastTriggeredAtMinutes = normalizeQuestMinutes(state.lastTriggeredAtMinutes);
        const nextAvailableAtMinutes = normalizeQuestMinutes(state.nextAvailableAtMinutes);
        return [id, {
          triggerCount,
          lastTriggeredAtMinutes,
          nextAvailableAtMinutes,
          completed: state.completed === true ? true : undefined,
        }];
      })
      .filter(Boolean)
      .slice(0, 240) as Array<[string, NonNullable<WorldState["ruleStates"]>[string]]>,
  );
}

function normalizeCharacterPresence(value: unknown): WorldCharacterState["presence"] | undefined {
  const presence = cleanText(value, 30) as WorldCharacterState["presence"];
  return characterPresenceValues.has(presence || "") ? presence : undefined;
}

function normalizeCharacterImportance(value: unknown): WorldCharacterState["importance"] | undefined {
  const importance = cleanText(value, 30) as WorldCharacterState["importance"];
  return characterImportanceValues.has(importance || "") ? importance : undefined;
}

function normalizeCharacterAppearanceFrequency(value: unknown): WorldCharacterState["appearanceFrequency"] | undefined {
  const frequency = cleanText(value, 30) as WorldCharacterState["appearanceFrequency"];
  return characterAppearanceFrequencyValues.has(frequency || "") ? frequency : undefined;
}

function normalizeCharacterMobilityMode(value: unknown): WorldCharacterState["mobilityMode"] | undefined {
  const mobility = cleanText(value, 30) as WorldCharacterState["mobilityMode"];
  return characterMobilityValues.has(mobility || "") ? mobility : undefined;
}

function normalizeMoney(value: unknown): WorldMoney {
  const record =
    value && typeof value === "object"
      ? value as Record<string, unknown>
      : { amount: value };
  return {
    amount: normalizeMoneyAmount(record.amount ?? record.quantity ?? record.value),
    currencyName: cleanMoneyName(record.currencyName || record.name || record.label) || DEFAULT_WORLD_MONEY_NAME,
    updatedAt: normalizeTimestamp(record.updatedAt),
  };
}

function normalizeQuestStatus(value: unknown): WorldQuestStatus {
  const status = cleanText(value, 30) as WorldQuestStatus;
  return questStatuses.has(status) ? status : "active";
}

function normalizeInventory(value: unknown): WorldInventoryItem[] {
  const source = Array.isArray(value) ? value : [];
  const usedIds = new Set<string>();
  const byName = new Map<string, WorldInventoryItem>();

  for (const item of source) {
    const record: Record<string, unknown> =
      item && typeof item === "object" ? item as Record<string, unknown> : { name: item };
    const name = cleanText(record.name || record.title, 80);
    if (!name) continue;
    const id = cleanText(record.id, 80) || createWorldStateId(name, "item", usedIds);
    const key = name.toLowerCase();
    const existing = byName.get(key);
    const quantity = normalizeQuantity(record.quantity, 1);
    const normalized: WorldInventoryItem = {
      id,
      name,
      entityId: cleanText(record.entityId, 80) || undefined,
      definitionId: cleanText(record.definitionId, 80) || undefined,
      type: normalizeItemType(record.type || record.itemType),
      quantity,
      description: cleanLongText(record.description, 500),
      source: cleanText(record.source, 120),
      usable: typeof record.usable === "boolean" ? record.usable : undefined,
      consumeOnUse: typeof record.consumeOnUse === "boolean" ? record.consumeOnUse : undefined,
      equipSlotId: cleanText(record.equipSlotId, 80) || undefined,
      useEffects: normalizeStoredEffects(record.useEffects),
      equipmentModifiers: normalizeStoredEffects(record.equipmentModifiers),
      imageUrl: cleanText(record.imageUrl, 500) || undefined,
      cutoutImageUrl: cleanText(record.cutoutImageUrl, 500) || undefined,
      sourceSceneId: cleanText(record.sourceSceneId, 80) || undefined,
      sourceLocationKey: cleanText(record.sourceLocationKey, 120) || undefined,
      sourceHotspotId: cleanText(record.sourceHotspotId, 80) || undefined,
      sourceHotspotLabel: cleanText(record.sourceHotspotLabel, 120) || undefined,
      updatedAt: normalizeTimestamp(record.updatedAt),
    };
    usedIds.add(id);
    if (existing) {
      existing.quantity = Math.min(999, existing.quantity + normalized.quantity);
      existing.description ||= normalized.description;
      existing.source ||= normalized.source;
      existing.entityId ||= normalized.entityId;
      existing.definitionId ||= normalized.definitionId;
      existing.usable ??= normalized.usable;
      existing.consumeOnUse ??= normalized.consumeOnUse;
      existing.equipSlotId ||= normalized.equipSlotId;
      existing.useEffects ||= normalized.useEffects;
      existing.equipmentModifiers ||= normalized.equipmentModifiers;
      existing.imageUrl ||= normalized.imageUrl;
      existing.cutoutImageUrl ||= normalized.cutoutImageUrl;
      existing.sourceSceneId ||= normalized.sourceSceneId;
      existing.sourceLocationKey ||= normalized.sourceLocationKey;
      existing.sourceHotspotId ||= normalized.sourceHotspotId;
      existing.sourceHotspotLabel ||= normalized.sourceHotspotLabel;
      existing.updatedAt = Math.max(existing.updatedAt, normalized.updatedAt);
      continue;
    }
    byName.set(key, normalized);
  }

  return [...byName.values()].filter((item) => item.quantity > 0).slice(0, 80);
}

function normalizeQuestMinutes(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0
    ? Math.min(100_000_000, Math.round(number))
    : undefined;
}

function normalizeQuests(value: unknown, currentMinutes: number): WorldQuest[] {
  const source = Array.isArray(value) ? value : [];
  const usedIds = new Set<string>();
  return source
    .map((quest) => {
      const record: Record<string, unknown> =
        quest && typeof quest === "object" ? quest as Record<string, unknown> : { title: quest };
      const title = cleanText(record.title || record.name, 100);
      if (!title) return null;
      const id = cleanText(record.id, 80) || createWorldStateId(title, "quest", usedIds);
      usedIds.add(id);
      const kind = record.kind === "main" || record.questKind === "main"
        ? "main" as const
        : record.kind === "side" || record.questKind === "side"
          ? "side" as const
          : id === "quest_main_objective"
            ? "main" as const
            : undefined;
      const deadlineMinutes = kind === "main"
        ? undefined
        : normalizeQuestMinutes(record.deadlineMinutes) || (
            normalizeQuestMinutes(record.timeLimitMinutes)
              ? currentMinutes + normalizeQuestMinutes(record.timeLimitMinutes)!
              : undefined
          );
      return {
        id,
        title,
        description: cleanLongText(record.description || record.content, 700),
        status: normalizeQuestStatus(record.status),
        kind,
        progress: cleanLongText(record.progress, 500),
        requirements: normalizeStringList(record.requirements, 12),
        rewards: normalizeStringList(record.rewards, 12),
        deadlineMinutes,
        failureReason: cleanLongText(record.failureReason, 300),
        relatedLocationKeys: normalizeStringList(record.relatedLocationKeys, 16),
        relatedCharacterIds: normalizeStringList(record.relatedCharacterIds, 16),
        settlementRule:
          record.settlementRule && typeof record.settlementRule === "object"
            ? record.settlementRule as WorldQuest["settlementRule"]
            : undefined,
        updatedAt: normalizeTimestamp(record.updatedAt),
      } satisfies WorldQuest;
    })
    .filter(Boolean)
    .slice(0, 80) as WorldQuest[];
}

function normalizeClues(value: unknown): WorldClue[] {
  const source = Array.isArray(value) ? value : [];
  const usedIds = new Set<string>();
  const seen = new Set<string>();
  return source
    .map((clue) => {
      const record: Record<string, unknown> =
        clue && typeof clue === "object" ? clue as Record<string, unknown> : { content: clue };
      const title = cleanText(record.title || record.name, 100);
      const content = cleanLongText(record.content || record.description, 900);
      if (!title && !content) return null;
      const dedupeKey = `${title.toLowerCase()}|${content.toLowerCase()}`;
      if (seen.has(dedupeKey)) return null;
      seen.add(dedupeKey);
      const id = cleanText(record.id, 80) || createWorldStateId(title || content, "clue", usedIds);
      usedIds.add(id);
      const importance = cleanText(record.importance, 30);
      return {
        id,
        title: title || content.slice(0, 24) || "绾跨储",
        content,
        sourceSceneId: cleanText(record.sourceSceneId, 80),
        sourceLocationKey: cleanText(record.sourceLocationKey, 120),
        relatedQuestId: cleanText(record.relatedQuestId, 80),
        importance: clueImportance.has(importance) ? importance as WorldClue["importance"] : "normal",
        discoveredAt: normalizeTimestamp(record.discoveredAt),
        isNew: record.isNew === true,
      } satisfies WorldClue;
    })
    .filter(Boolean)
    .slice(0, 120) as WorldClue[];
}

export const MAX_RECENT_WORLD_RUMORS = 8;

export function normalizeWorldRumors(value: unknown): WorldRumor[] {
  const source = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  const normalized: WorldRumor[] = [];
  for (const item of source) {
    if (!item || typeof item !== "object") continue;
    const record = item as Partial<WorldRumor>;
    const summary = cleanText(record.summary, 60);
    if (!summary) continue;
    const locationName = cleanText(record.locationName, 60) || "某处";
    const dedupeKey = `${locationName.toLowerCase()}|${summary.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    normalized.push({
      id: cleanText(record.id, 80) || `rumor_${normalizeTimestamp(record.timestamp)}_${normalized.length + 1}`,
      ...(record.sourceTurnId ? { sourceTurnId: cleanText(record.sourceTurnId, 240) } : {}),
      locationName,
      summary,
      timestamp: normalizeTimestamp(record.timestamp),
    });
  }
  return normalized.slice(-MAX_RECENT_WORLD_RUMORS);
}

export function appendWorldRumor(
  currentState: WorldState,
  rumor: { locationName?: string | null; summary?: string | null; timestamp?: number; sourceTurnId?: string },
): WorldState {
  const summary = cleanText(rumor.summary, 60);
  if (!summary || /^(null|none|无|暂无)$/i.test(summary)) return currentState;
  const locationName = cleanText(rumor.locationName, 60) || "某处";
  const timestamp = normalizeTimestamp(rumor.timestamp, Date.now());
  const existing = normalizeWorldRumors(currentState.recentWorldRumors);
  // One public report per exchange, regardless of how many speakers evaluate it in parallel.
  const sourceTurnId = cleanText(rumor.sourceTurnId, 240);
  if (sourceTurnId && existing.some(item => item.sourceTurnId === sourceTurnId && item.locationName === locationName)) {
    return currentState;
  }
  const dedupeKey = `${locationName.toLowerCase()}|${summary.toLowerCase()}`;
  const filtered = existing.filter(
    (item) => `${item.locationName.toLowerCase()}|${item.summary.toLowerCase()}` !== dedupeKey,
  );
  const nextRumors = [
    ...filtered,
    {
      id: `rumor_${timestamp}_${Math.random().toString(36).slice(2, 6)}`,
      ...(sourceTurnId ? { sourceTurnId } : {}),
      locationName,
      summary,
      timestamp,
    },
  ].slice(-MAX_RECENT_WORLD_RUMORS);
  return {
    ...currentState,
    recentWorldRumors: nextRumors,
  };
}

export const MAX_LIVE_WORLD_EVENTS = 16;
export const LIVE_WORLD_EVENT_PROMPT_VERSION = 2;

const liveEventStatuses = new Set<LiveWorldEventStatus>(["active", "seen", "completed"]);
const liveEventMotions = new Set(["none", "stepIn", "stepBack", "leanIn", "recoil"]);

export function normalizeLiveWorldEvents(value: unknown): LiveWorldEvent[] {
  const source = Array.isArray(value) ? value : [];
  const seenIds = new Set<string>();
  const out: LiveWorldEvent[] = [];
  for (const item of source) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<LiveWorldEvent>;
    const id = cleanText(rec.id, 100);
    const sceneId = cleanText(rec.sceneId, 120);
    const eventTitle = cleanText(rec.eventTitle, 40);
    if (!id || !sceneId || !eventTitle || seenIds.has(id)) continue;
    seenIds.add(id);
    const openingBeats: LiveWorldEventBeat[] = (Array.isArray(rec.openingBeats) ? rec.openingBeats : [])
      .map((beat) => {
        if (!beat || typeof beat !== "object") return null;
        const b = beat as Partial<LiveWorldEventBeat>;
        const text = cleanLongText(b.text, 400);
        if (!text) return null;
        const kind = b.kind === "action" ? "action" : "speech";
        const motion =
          typeof b.motion === "string" && liveEventMotions.has(b.motion)
            ? (b.motion as LiveWorldEventBeat["motion"])
            : "none";
        return {
          kind,
          speakerId: cleanText(b.speakerId, 100) || undefined,
          speakerName: cleanText(b.speakerName, 60) || undefined,
          text,
          portraitMood: cleanText(b.portraitMood, 40) || undefined,
          motion,
        };
      })
      .filter(Boolean)
      .slice(0, 14) as LiveWorldEventBeat[];
    if (openingBeats.length === 0) continue;
    const suggestedActions = (Array.isArray(rec.suggestedActions) ? rec.suggestedActions : [])
      .map((s) => cleanText(s, 40))
      .filter(Boolean)
      .slice(0, 4);
    const status =
      typeof rec.status === "string" && liveEventStatuses.has(rec.status as LiveWorldEventStatus)
        ? (rec.status as LiveWorldEventStatus)
        : "active";
    const promptVersion = Number.isFinite(Number(rec.promptVersion))
      ? Math.max(1, Math.floor(Number(rec.promptVersion)))
      : 1;
    // 丢弃旧架构缓存的未完成事件，保留已完成历史，让玩家刷新后立刻吃到新版自然开场。
    if (status !== "completed" && promptVersion < LIVE_WORLD_EVENT_PROMPT_VERSION) {
      continue;
    }
    out.push({
      id,
      sceneId,
      locationName: cleanText(rec.locationName, 80) || "某处",
      eventTitle,
      hookSummary: cleanText(rec.hookSummary, 100) || eventTitle,
      primaryCharacterId: cleanText(rec.primaryCharacterId, 100) || undefined,
      primaryCharacterName: cleanText(rec.primaryCharacterName, 60) || "在场人物",
      companionCharacterId: cleanText(rec.companionCharacterId, 100) || undefined,
      companionCharacterName: cleanText(rec.companionCharacterName, 60) || undefined,
      goalHint: cleanText(rec.goalHint, 360),
      openingBeats,
      suggestedActions,
      status,
      mode: rec.mode === "companion_collision" ? "companion_collision" : "batch_plan",
      promptVersion,
      createdAt: normalizeTimestamp(rec.createdAt),
      completedSummary: cleanText(rec.completedSummary, 160) || undefined,
    });
  }
  return out.slice(-MAX_LIVE_WORLD_EVENTS);
}

export function normalizeCompletedLiveEventIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const id = cleanText(item, 100);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out.slice(-80);
}

export function mergeLiveWorldEventsInState(
  currentState: WorldState,
  incoming: LiveWorldEvent[],
): WorldState {
  const existing = normalizeLiveWorldEvents(currentState.liveWorldEvents);
  const completedIds = new Set(normalizeCompletedLiveEventIds(currentState.completedLiveEventIds));
  const byId = new Map(existing.map((e) => [e.id, e]));
  const activeScenes = new Set(
    existing.filter((e) => e.status !== "completed").map((e) => e.sceneId),
  );
  for (const ev of normalizeLiveWorldEvents(incoming)) {
    if (completedIds.has(ev.id) || byId.has(ev.id)) continue;
    if (ev.mode !== "companion_collision" && activeScenes.has(ev.sceneId)) continue;
    byId.set(ev.id, ev);
    if (ev.status !== "completed") activeScenes.add(ev.sceneId);
  }
  return {
    ...currentState,
    liveWorldEvents: Array.from(byId.values()).slice(-MAX_LIVE_WORLD_EVENTS),
  };
}

export function setLiveWorldEventStatusInState(
  currentState: WorldState,
  eventId: string,
  status: LiveWorldEventStatus,
  completedSummary?: string,
): WorldState {
  const existing = normalizeLiveWorldEvents(currentState.liveWorldEvents);
  let changed = false;
  const nextEvents = existing.map((ev) => {
    if (ev.id !== eventId) return ev;
    if (ev.status === status && (!completedSummary || ev.completedSummary === completedSummary)) {
      return ev;
    }
    changed = true;
    return {
      ...ev,
      status,
      completedSummary: completedSummary ? cleanText(completedSummary, 160) : ev.completedSummary,
    };
  });
  const completedIds = normalizeCompletedLiveEventIds(currentState.completedLiveEventIds);
  const nextCompletedIds =
    status === "completed" && !completedIds.includes(eventId)
      ? [...completedIds, eventId].slice(-80)
      : completedIds;
  if (!changed && nextCompletedIds === completedIds) return currentState;
  return {
    ...currentState,
    liveWorldEvents: nextEvents,
    completedLiveEventIds: nextCompletedIds,
  };
}

export function normalizeWorldState(
  value: unknown,
  scenario?: Scenario | null,
): WorldState {
  const record = value && typeof value === "object" ? value as Partial<WorldState> : {};
  const rawRuntime =
    record.runtime && typeof record.runtime === "object"
      ? (record.runtime as Partial<WorldState["runtime"]>)
      : undefined;
  const runtimeInput =
    rawRuntime?.totalMinutes === undefined && scenario?.worldTimeOfDay
      ? {
          ...(rawRuntime || {}),
          totalMinutes: worldStartMinutesForTimeOfDay(scenario.worldTimeOfDay),
        }
      : record.runtime;
  const runtime = normalizeWorldRuntime(runtimeInput);
  const inventory = normalizeInventory(record.inventory);
  const sharedStorage = normalizeInventory(record.sharedStorage);
  const entities = registerInventoryEntities(
    normalizeWorldEntityRegistry(record.entities),
    inventory,
  );
  const characterInvitation = restoreInvitation(record.characterInvitation);
  const normalized: WorldState = {
    money: normalizeMoney(record.money),
    inventory,
    sharedStorage,
    quests: normalizeQuests(record.quests, runtime.totalMinutes),
    clues: normalizeClues(record.clues),
    entities,
    equipment: Object.fromEntries(
      Object.entries(record.equipment || {})
        .map(([slotId, itemId]) => [cleanText(slotId, 80), cleanText(itemId, 80)])
        .filter(([slotId, itemId]) => Boolean(slotId && itemId))
        .slice(0, 12),
    ),
    ruleStates: normalizeGameplayRuleStates(record.ruleStates),
    runtime,
    recentWorldRumors: normalizeWorldRumors(record.recentWorldRumors),
    liveWorldEvents: normalizeLiveWorldEvents(record.liveWorldEvents),
    ...(Array.isArray(record.recentInvitations) ? {recentInvitations: record.recentInvitations.filter((s): s is string=>typeof s==='string').slice(-5).map(s=>s.slice(0,160))} : {}),
    ...(characterInvitation ? { characterInvitation } : {}),
    completedLiveEventIds: normalizeCompletedLiveEventIds(record.completedLiveEventIds),
    ...(record.journey ? { journey: readJourney(record.journey) } : {}),
    ...(typeof record.journeySeed === "number" ? { journeySeed: record.journeySeed } : {}),
    ...(record.openingScenePlayed === true ? { openingScenePlayed: true } : {}),
    ...(record.storyteller
      ? { storyteller: normalizeStorytellerState(record.storyteller, runtime.totalMinutes) }
      : {}),
    ...(record.dailyChronicle
      ? { dailyChronicle: normalizeDailyChronicleState(record.dailyChronicle, runtime.totalMinutes) }
      : {}),
  };
  return scenario ? hydrateWorldStateGameplay(normalized, scenario) : normalized;
}

export function transferSharedStorageItem(
  currentState: WorldState,
  itemId: string,
  direction: SharedStorageTransferDirection,
  quantity = 1,
): SharedStorageTransferResult {
  const state = normalizeWorldState(currentState);
  const source = direction === "deposit" ? state.inventory : state.sharedStorage || [];
  const target = direction === "deposit" ? state.sharedStorage || [] : state.inventory;
  const sourceItem = source.find((item) => item.id === itemId);
  const unchanged = (message: string): SharedStorageTransferResult => ({
    changed: false,
    message,
    worldState: state,
  });

  if (!sourceItem || sourceItem.quantity <= 0) {
    return unchanged(direction === "deposit" ? "这个物品已经不在背包里了。" : "这个物品已经不在共享存储中。");
  }

  const requestedQuantity = Math.max(1, Math.min(999, Math.floor(Number(quantity) || 1)));
  const targetItem = target.find(
    (item) => item.id === sourceItem.id || item.name.toLowerCase() === sourceItem.name.toLowerCase(),
  );
  const targetCapacity = Math.max(0, 999 - (targetItem?.quantity || 0));
  const transferQuantity = Math.min(requestedQuantity, sourceItem.quantity, targetCapacity);
  if (transferQuantity <= 0) return unchanged(`${sourceItem.name}已经达到存放上限。`);

  const isEquipped = Object.values(state.equipment || {}).includes(sourceItem.id);
  if (direction === "deposit" && isEquipped && transferQuantity >= sourceItem.quantity) {
    return unchanged(`${sourceItem.name}正在装备，至少要在背包中保留 1 个。`);
  }

  const now = Date.now();
  const nextSource = sourceItem.quantity === transferQuantity
    ? source.filter((item) => item.id !== sourceItem.id)
    : source.map((item) => item.id === sourceItem.id
        ? { ...item, quantity: item.quantity - transferQuantity, updatedAt: now }
        : item);
  const nextTarget = targetItem
    ? target.map((item) => item.id === targetItem.id
        ? { ...item, quantity: item.quantity + transferQuantity, updatedAt: now }
        : item)
    : [...target, { ...sourceItem, quantity: transferQuantity, updatedAt: now }];
  const inventory = direction === "deposit" ? nextSource : nextTarget;
  const sharedStorage = direction === "deposit" ? nextTarget : nextSource;
  const worldState: WorldState = {
    ...state,
    inventory,
    sharedStorage,
    entities: registerInventoryEntities(state.entities, inventory),
  };
  return {
    changed: true,
    message: direction === "deposit"
      ? `已存入：${sourceItem.name} x${transferQuantity}`
      : `已取出：${sourceItem.name} x${transferQuantity}`,
    worldState,
  };
}

export function createInitialWorldState(scenario: Scenario | null | undefined): WorldState {
  const normalized = normalizeWorldState(scenario?.initialWorldState, scenario);
  // RULES T25: a world painted at one time of day starts its clock there. 08:00 is only the old
  // default, so a stored 08:00 in a world that has worldTimeOfDay is moved; any other stored time stays.
  const startMinutes = worldStartMinutesForTimeOfDay(scenario?.worldTimeOfDay);
  const initial = normalized.runtime.totalMinutes === WORLD_START_MINUTES && startMinutes !== WORLD_START_MINUTES
    ? { ...normalized, runtime: { ...normalized.runtime, totalMinutes: startMinutes } }
    : normalized;
  if (initial.quests.length > 0) return initial;

  const mainObjective = cleanLongText(scenario?.mainObjective, 700);
  if (!mainObjective) return initial;
  return {
    ...initial,
    quests: [
      {
        id: "quest_main_objective",
        title: "主要目标",
        description: mainObjective,
        status: "active",
        kind: "main",
        progress: "刚刚开始",
        relatedLocationKeys: scenario?.startingLocation ? [scenario.startingLocation] : [],
        relatedCharacterIds: [],
        updatedAt: Date.now(),
      },
    ],
  };
}

function mergeItem(
  current: WorldInventoryItem[],
  update: WorldStateUpdate,
  now: number,
  context?: { sceneId?: string | null; locationKey?: string | null },
) {
  const name = cleanText(update.name || update.title, 80);
  const id = cleanText(update.id, 80) || (name ? createWorldStateId(name, "item", current.map((item) => item.id)) : "");
  if (!id && !name) return current;
  const quantity = normalizeQuantity(update.quantity, 1);
  const existingIndex = current.findIndex((item) =>
    item.id === id || (name && item.name.toLowerCase() === name.toLowerCase())
  );
  if (update.operation === "remove") {
    if (existingIndex < 0) return current;
    const existing = current[existingIndex];
    const nextQuantity = existing.quantity - quantity;
    if (nextQuantity > 0 && update.quantity !== undefined) {
      return current.map((item, index) =>
        index === existingIndex ? { ...item, quantity: nextQuantity, updatedAt: now } : item,
      );
    }
    return current.filter((_, index) => index !== existingIndex);
  }
  const patch = {
    id,
    name: name || id,
    entityId: cleanText(update.entityId, 80) || id,
    definitionId: cleanText(update.definitionId, 80) || undefined,
    type: normalizeItemType(update.itemType || update.type),
    quantity,
    description: cleanLongText(update.description || update.content, 500),
    source: cleanText(update.source || update.reason, 120),
    usable: typeof update.usable === "boolean" ? update.usable : undefined,
    consumeOnUse: typeof update.consumeOnUse === "boolean" ? update.consumeOnUse : undefined,
    useEffects: normalizeStoredEffects(update.useEffects),
    imageUrl: cleanText(update.imageUrl, 500) || undefined,
    cutoutImageUrl: cleanText(update.cutoutImageUrl, 500) || undefined,
    sourceSceneId: cleanText(update.sourceSceneId || context?.sceneId, 80) || undefined,
    sourceLocationKey: cleanText(update.sourceLocationKey || context?.locationKey, 120) || undefined,
    sourceHotspotId: cleanText(update.sourceHotspotId, 80) || undefined,
    sourceHotspotLabel: cleanText(update.sourceHotspotLabel, 120) || undefined,
    updatedAt: now,
  } satisfies WorldInventoryItem;
  if (existingIndex < 0) return [...current, patch].slice(-80);
  return current.map((item, index) => {
    if (index !== existingIndex) return item;
    return {
      ...item,
      name: patch.name || item.name,
      entityId: patch.entityId || item.entityId,
      definitionId: patch.definitionId || item.definitionId,
      type: patch.type || item.type,
      quantity:
        update.operation === "add"
          ? Math.min(999, item.quantity + patch.quantity)
          : patch.quantity || item.quantity,
      description: patch.description || item.description,
      source: patch.source || item.source,
      usable: patch.usable ?? item.usable,
      consumeOnUse: patch.consumeOnUse ?? item.consumeOnUse,
      useEffects: patch.useEffects || item.useEffects,
      imageUrl: patch.imageUrl || item.imageUrl,
      cutoutImageUrl: patch.cutoutImageUrl || item.cutoutImageUrl,
      sourceSceneId: patch.sourceSceneId || item.sourceSceneId,
      sourceLocationKey: patch.sourceLocationKey || item.sourceLocationKey,
      sourceHotspotId: patch.sourceHotspotId || item.sourceHotspotId,
      sourceHotspotLabel: patch.sourceHotspotLabel || item.sourceHotspotLabel,
      updatedAt: now,
    };
  });
}

function mergeMoney(current: WorldMoney, update: WorldStateUpdate, now: number): WorldMoney {
  const normalized = normalizeMoney(current);
  const amount = normalizeMoneyAmount(update.amount ?? update.quantity ?? update.value, 0);
  const nextAmount =
    update.operation === "set"
      ? amount
      : update.operation === "remove"
        ? Math.max(0, normalized.amount - amount)
        : update.operation === "add"
          ? Math.min(999999, normalized.amount + amount)
          : normalized.amount;
  return {
    amount: nextAmount,
    currencyName: cleanMoneyName(update.currencyName || update.name) || normalized.currencyName,
    updatedAt: now,
  };
}

function mergeQuest(
  current: WorldQuest[],
  update: WorldStateUpdate,
  now: number,
  currentMinutes: number,
) {
  const title = cleanText(update.title || update.name, 100);
  const id = cleanText(update.id, 80) || (title ? createWorldStateId(title, "quest", current.map((quest) => quest.id)) : "");
  if (!id && !title) return current;
  const existingIndex = current.findIndex((quest) =>
    quest.id === id || (title && quest.title.toLowerCase() === title.toLowerCase())
  );
  if (update.operation === "remove") {
    return existingIndex >= 0 ? current.filter((_, index) => index !== existingIndex) : current;
  }
  const status =
    update.operation === "complete"
      ? "completed"
      : update.operation === "fail"
        ? "failed"
        : normalizeQuestStatus(update.status);
  const kind = update.questKind || (id === "quest_main_objective" ? "main" : undefined);
  const deadlineMinutes = kind === "main"
    ? undefined
    : normalizeQuestMinutes(update.deadlineMinutes) || (
        normalizeQuestMinutes(update.timeLimitMinutes)
          ? currentMinutes + normalizeQuestMinutes(update.timeLimitMinutes)!
          : undefined
      );
  const patch: WorldQuest = {
    id,
    title: title || id,
    description: cleanLongText(update.description || update.content, 700),
    status,
    kind,
    progress: cleanLongText(update.progress || update.reason, 500),
    requirements: normalizeStringList(update.requirements, 12),
    rewards: normalizeStringList(update.rewards, 12),
    deadlineMinutes,
    failureReason: cleanLongText(update.failureReason, 300),
    relatedLocationKeys: normalizeStringList(update.relatedLocationKeys, 16),
    relatedCharacterIds: normalizeStringList(update.relatedCharacterIds, 16),
    settlementRule:
      update.settlementRule && typeof update.settlementRule === "object"
        ? update.settlementRule
        : undefined,
    updatedAt: now,
  };
  if (existingIndex < 0) return [...current, patch].slice(-80);
  return current.map((quest, index) =>
    index === existingIndex
      ? {
          ...quest,
          title: patch.title || quest.title,
          description: patch.description || quest.description,
          status: patch.status || quest.status,
          kind: patch.kind || quest.kind,
          progress: patch.progress || quest.progress,
          requirements: patch.requirements?.length ? patch.requirements : quest.requirements,
          rewards: patch.rewards?.length ? patch.rewards : quest.rewards,
          deadlineMinutes: patch.kind === "main"
            ? undefined
            : patch.deadlineMinutes ?? quest.deadlineMinutes,
          failureReason: patch.failureReason || quest.failureReason,
          relatedLocationKeys: patch.relatedLocationKeys?.length
            ? patch.relatedLocationKeys
            : quest.relatedLocationKeys,
          relatedCharacterIds: patch.relatedCharacterIds?.length
            ? patch.relatedCharacterIds
            : quest.relatedCharacterIds,
          settlementRule: patch.settlementRule || quest.settlementRule,
          updatedAt: now,
        }
      : quest,
  );
}

function mergeClue(
  current: WorldClue[],
  update: WorldStateUpdate,
  now: number,
  context?: { sceneId?: string | null; locationKey?: string | null },
) {
  const title = cleanText(update.title || update.name, 100);
  const content = cleanLongText(update.content || update.description || update.reason, 900);
  if (!title && !content) return current;
  const id = cleanText(update.id, 80) || createWorldStateId(title || content, "clue", current.map((clue) => clue.id));
  if (update.operation === "remove") {
    return current.filter((clue) => clue.id !== id && clue.title.toLowerCase() !== title.toLowerCase());
  }
  const existingIndex = current.findIndex((clue) =>
    clue.id === id ||
    (title && clue.title.toLowerCase() === title.toLowerCase()) ||
    (content && clue.content.toLowerCase() === content.toLowerCase())
  );
  const importance = cleanText(update.importance, 30);
  const patch: WorldClue = {
    id,
    title: title || content.slice(0, 24) || "绾跨储",
    content,
    sourceSceneId: cleanText(update.source || context?.sceneId, 80),
    sourceLocationKey: cleanText(context?.locationKey, 120),
    relatedQuestId: cleanText(update.relatedQuestId, 80),
    importance: clueImportance.has(importance) ? importance as WorldClue["importance"] : "normal",
    discoveredAt: now,
    isNew: true,
  };
  if (existingIndex < 0) return [patch, ...current].slice(0, 120);
  return current.map((clue, index) =>
    index === existingIndex
      ? {
          ...clue,
          title: patch.title || clue.title,
          content: patch.content || clue.content,
          relatedQuestId: patch.relatedQuestId || clue.relatedQuestId,
          importance: patch.importance || clue.importance,
          sourceSceneId: patch.sourceSceneId || clue.sourceSceneId,
          sourceLocationKey: patch.sourceLocationKey || clue.sourceLocationKey,
          isNew: true,
        }
      : clue,
  );
}

export function applyWorldUpdates(
  currentState: WorldState | null | undefined,
  updates: WorldStateUpdate[] | null | undefined,
  context?: { sceneId?: string | null; locationKey?: string | null },
) {
  if (!Array.isArray(updates) || updates.length === 0) {
    return normalizeWorldState(currentState);
  }

  let next = normalizeWorldState(currentState);
  const now = Date.now();
  for (const update of updates) {
    if (!update || typeof update !== "object") continue;
    if (update.kind === "money") {
      next = { ...next, money: mergeMoney(next.money, update, now) };
      continue;
    }
    if (update.kind === "inventory") {
      const inventory = mergeItem(next.inventory, update, now, context);
      next = {
        ...next,
        inventory,
        entities: registerInventoryEntities(next.entities, inventory),
      };
      continue;
    }
    if (update.kind === "quest") {
      next = {
        ...next,
        quests: mergeQuest(next.quests, update, now, next.runtime.totalMinutes),
      };
      continue;
    }
    if (update.kind === "clue") {
      next = { ...next, clues: mergeClue(next.clues, update, now, context) };
    }
  }
  return {
    ...next,
    entities: registerWorldUpdateEntities(next.entities, updates, context),
  };
}

export function isNewQuestOffer(
  update: WorldStateUpdate | null | undefined,
  currentState: WorldState | null | undefined,
) {
  if (
    update?.kind !== "quest" ||
    update.operation === "remove" ||
    update.operation === "complete" ||
    update.operation === "fail" ||
    (update.status && update.status !== "active")
  ) {
    return false;
  }
  const id = String(update.id || "").trim();
  const title = String(update.title || update.name || "").trim().toLowerCase();
  if (!id && !title) return false;
  return !normalizeWorldState(currentState).quests.some(
    (quest) => quest.id === id || Boolean(title && quest.title.trim().toLowerCase() === title),
  );
}

export function applyWorldCharacterUpdates(
  currentCharacters: Record<string, WorldCharacterState> | null | undefined,
  updates: WorldStateUpdate[] | null | undefined,
  context?: {
    sceneId?: string | null;
    locationKey?: string | null;
    characterId?: string | null;
    characterName?: string | null;
    scenario?: Scenario | null;
  },
) {
  if (!Array.isArray(updates) || updates.length === 0) return currentCharacters || {};
  let next = { ...(currentCharacters || {}) };
  const now = Date.now();

  for (const update of updates) {
    if (update?.kind !== "character") continue;
    const characterName = cleanText(update.characterName || update.name || update.title, 80);
    if (isNavigationCharacterName(characterName)) continue;
    const contextCharacterId = cleanText(context?.characterId, 80);
    const contextCharacterName = cleanText(context?.characterName, 80);
    const explicitId = cleanText(update.characterId || update.id, 80);
    const shouldUseContextCharacter =
      !explicitId &&
      contextCharacterId &&
      (!characterName ||
        !contextCharacterName ||
        characterName.toLowerCase() === contextCharacterName.toLowerCase());
    const requestedId =
      explicitId ||
      (shouldUseContextCharacter ? contextCharacterId : "") ||
      (characterName ? createWorldCharacterId(characterName) : "");
    const nameKey = characterName.toLowerCase();
    const matchedId = Object.entries(next).find(
      ([id, character]) =>
        Boolean(requestedId && (id === requestedId || character.profileId === requestedId)) ||
        Boolean(nameKey && character.name.trim().toLowerCase() === nameKey),
    )?.[0];
    const id = matchedId || requestedId;
    if (!id) continue;
    if (update.operation === "remove") {
      const { [id]: _removed, ...rest } = next;
      next = rest;
      continue;
    }
    const existing = next[id];
    const memory = cleanLongText(update.memory || update.content || update.reason, 600);
    const notes = normalizeStringList(update.notes, 12);
    const presence = normalizeCharacterPresence(update.presence);
    const importance = normalizeCharacterImportance(update.importance);
    const appearanceFrequency = normalizeCharacterAppearanceFrequency(update.appearanceFrequency);
    const mobilityMode = normalizeCharacterMobilityMode(update.mobilityMode);
    const isFollowing =
      mobilityMode === "following" ||
      update.companion === true ||
      (!mobilityMode && update.companion !== false && existing?.companion === true);
    const nextMobilityMode = existing
      ? mobilityMode ||
        (isFollowing ? "following" : existing.mobilityMode || (existing.autoMove === false ? "fixed" : "mobile"))
      : "fixed";
    const nextCompanion = !existing
      ? false
      : nextMobilityMode === "following"
        ? true
        : typeof update.companion === "boolean"
          ? update.companion
          : mobilityMode === "fixed" || mobilityMode === "mobile"
            ? false
            : existing?.companion;
    const activityTags = normalizeStringList(update.activityTags, 10);
    const birthSceneId = context?.sceneId || update.currentSceneId || null;
    const birthLocationKey = context?.locationKey || update.currentLocationKey || null;
    const birthLocation =
      birthSceneId || birthLocationKey
        ? {
            sceneId: birthSceneId,
            locationKey: birthLocationKey,
            title: birthLocationKey || characterName || "人物出现地点",
            weight: 100,
            source: "home" as const,
            updatedAt: now,
          }
        : null;
    next[id] = {
      ...(existing || {}),
      id,
      name: characterName || existing?.name || contextCharacterName || id,
      age: cleanText(update.age, 40) || existing?.age,
      gender: cleanText(update.gender, 40) || existing?.gender,
      heightCm: normalizeWorldCharacterHeightCm(update.heightCm, existing?.heightCm),
      identity: cleanText(update.identity, 120) || existing?.identity,
      personality: cleanLongText(update.personality, 700) || existing?.personality,
      speakingStyle: cleanLongText(update.speakingStyle, 700) || existing?.speakingStyle,
      speechExamples: normalizeStringList(update.speechExamples, 8).length
        ? normalizeStringList(update.speechExamples, 8)
        : existing?.speechExamples,
      appearance: cleanLongText(update.appearance, 900) || existing?.appearance,
      visualPrompt: cleanLongText(update.visualPrompt, 1200) || existing?.visualPrompt,
      currentSceneId: update.currentSceneId ?? existing?.currentSceneId ?? context?.sceneId ?? null,
      currentLocationKey:
        update.currentLocationKey ?? existing?.currentLocationKey ?? context?.locationKey ?? null,
      presence: isFollowing ? "present" : presence || existing?.presence || (update.currentSceneId === null ? "away" : undefined),
      homeSceneId: update.homeSceneId ?? existing?.homeSceneId ?? context?.sceneId ?? null,
      homeLocationKey: update.homeLocationKey ?? existing?.homeLocationKey ?? context?.locationKey ?? null,
      activityTags: activityTags.length > 0 ? activityTags : existing?.activityTags,
      activityLocations: normalizeActivityLocations(
        update.activityLocations,
        existing?.activityLocations || (birthLocation ? [birthLocation] : []),
      ),
      mobilityMode: nextMobilityMode,
      importance: existing ? importance || existing.importance : "temporary",
      appearanceFrequency: appearanceFrequency || existing?.appearanceFrequency,
      promoted: typeof update.promoted === "boolean" ? update.promoted : existing?.promoted,
      currentStateId: update.currentStateId ?? existing?.currentStateId,
      currentStateLabel: cleanText(update.currentStateLabel, 80) || existing?.currentStateLabel,
      role: cleanText(update.role, 120) || existing?.role,
      relationship: cleanText(update.relationship, 160) || existing?.relationship,
      memory: memory || existing?.memory,
      statusValues: existing?.statusValues || createInitialCharacterStatusValues(
        context?.scenario,
        update.statusValues,
      ),
      companion: nextCompanion,
      notes: notes.length > 0 ? notes : existing?.notes,
      dossierNotes: cleanLongText(update.dossierNotes, 1200) || existing?.dossierNotes,
      artProfile: normalizeCharacterArtProfile(update.artProfile, existing?.artProfile) || existing?.artProfile,
      autoMove: nextMobilityMode === "mobile",
      source: existing?.source || "manual",
      updatedAt: now,
      lastSeenAt: now,
    };
  }

  return next;
}
