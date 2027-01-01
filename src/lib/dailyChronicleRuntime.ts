import {
  DOORSTEP_GUARANTEE_MAX_MINUTES,
  computeCharacterAwakeOverlap,
  normalizeDailyChronicleState,
  formatMinuteClock,
  type CharacterAwakeOverlap,
  type DailyCharacterEvolution,
  type DailyChronicleState,
  type DailyWorldEvent,
} from "../../shared/dailyChronicle";
import type {
  DirectedEventTurnResult,
  LiveWorldEvent,
  LiveWorldEventBeat,
  ScenarioCharacterProfile,
  ScenarioStatusPanel,
  SceneMapEdge,
  SceneSnapshot,
  WorldCharacterState,
} from "../types/game";
import {
  findSceneRoute,
  getCharacterActiveRoutineStatus,
  isPrivateBedroomScene,
  routineFreeWindows,
} from "./characterMovement";
import { isFollowingPlayer } from "./worldCharacters";
import { composeCharacterSettingText } from "./characterDossiers";
import { learnHabit, validHabit } from "../../shared/routineHabits";
import { normalizeNightlyInteraction, type NightlyInteractionInput } from "../../shared/nightlyInteraction";
import { adjustedInteractionValues } from "./interactionEvaluation";
import { estimateTextTokens } from "./contextBudget";

/**
 * Compute routine × player-awake-window overlaps for all characters in the world.
 */
export function computeAllCharacterAwakeOverlaps(params: {
  worldCharacters: Record<string, WorldCharacterState>;
  dayStartMinutes: number;
  nextSleepAtMinutes: number;
}): Record<string, CharacterAwakeOverlap> {
  const result: Record<string, CharacterAwakeOverlap> = {};
  for (const ch of Object.values(params.worldCharacters || {})) {
    if (!ch?.id || !ch?.name) continue;
    const settingText = composeCharacterSettingText(ch, undefined);
    result[ch.id] = computeCharacterAwakeOverlap(
      {
        id: ch.id,
        name: ch.name,
        activeStartMinute: ch.routineProfile?.activeStartMinute ?? null,
        activeEndMinute: ch.routineProfile?.activeEndMinute ?? null,
        settingText,
      },
      params.dayStartMinutes,
      params.nextSleepAtMinutes,
    );
  }
  return result;
}

export function noteImmediateStatus(ch: WorldCharacterState, day: number, ids: string[]) {
  const prior = ch.immediateStatus?.day === day ? ch.immediateStatus.itemIds : [];
  return { day, itemIds: [...new Set([...prior, ...ids])] };
}

function nightlyInteractionInput(
  ch: WorldCharacterState, day: number, speakers?: string[], panel?: ScenarioStatusPanel,
): NightlyInteractionInput | undefined {
  if (!speakers?.includes(ch.id) || ch.lastInteractionSettlementDay === day) return;
  const locked = ch.immediateStatus?.day === day ? ch.immediateStatus.itemIds : [];
  const fields = !panel || panel.enabled === false ? [] : panel.items
    .filter(item => item.group === "character" && item.type === "number" && item.aiWritable !== false && !locked.includes(item.id))
    .map(item => ({ id: item.id, label: item.label, description: item.description,
      value: Number(ch.statusValues?.[item.id] ?? item.initialValue) || 0, step: item.step || 1 }));
  return { relationshipValue: Number(ch.relationshipValue) || 0, fields };
}

/** Only the nightly narrator sees the whole cast and today's dialogue ledger.
 * Keep the next day's event lottery and individual conversation prompts separate. */
export function buildNightlyStoryContext(
  day: DailyChronicleState,
  people: Record<string, WorldCharacterState>,
  scenes: Record<string, SceneSnapshot>,
  profiles: ScenarioCharacterProfile[] = [],
  inputBudget = Infinity,
  statusPanel?: ScenarioStatusPanel,
) {
  const overlaps = computeAllCharacterAwakeOverlaps({
    worldCharacters: people,
    dayStartMinutes: day.dayStartedAtMinutes,
    nextSleepAtMinutes: day.nextAutoSleepAtMinutes,
  });
  const characters = Object.values(people).filter(c => c?.id && c?.name).map(c => {
    const profile = profiles.find(p => p.id === c.profileId || p.name === c.name);
    const routine = c.routineProfile ?? profile?.routineProfile;
    const places = (c.activityLocations ?? profile?.activityLocations ?? [])
      .map(loc => (loc.sceneId && scenes[loc.sceneId]?.title) || loc.title).filter(Boolean);
    const habitWindows = routineFreeWindows(c, scenes);
    const habitPlaces = habitWindows.length ? (c.activityLocations || []).flatMap(loc => {
      const sceneId = loc.sceneId;
      if (!sceneId || !scenes[sceneId]?.title || routine?.avoidSceneIds?.includes(sceneId) ||
          (isPrivateBedroomScene(scenes[sceneId]) && c.homeSceneId !== sceneId)) return [];
      return [{ sceneId, title: scenes[sceneId].title }];
    }) : [];
    const rules = (routine?.rules ?? []).map(rule => {
      const where = (rule.sceneId && scenes[rule.sceneId]?.title) || rule.locationName || "";
      return `${rule.kind === "job" ? "固定" : "偏好"}${formatMinuteClock(rule.startMinute)}–${formatMinuteClock(rule.endMinute)} ${where} ${rule.activity}`;
    });
    const companions = (routine?.companionCharacterIds ?? []).map(id => people[id]?.name).filter(Boolean);
    return {
      id: c.id,
      name: c.name,
      homeSceneTitle: c.homeSceneId ? scenes[c.homeSceneId]?.title : undefined,
      currentSceneTitle: c.currentSceneId ? scenes[c.currentSceneId]?.title : undefined,
      settingText: composeCharacterSettingText(c, profile),
      habitPlaces,
      habitWindows,
      routineText: [habitPlaces.length ? `空闲${habitWindows.map(w => `${formatMinuteClock(w.start)}–${formatMinuteClock(w.end)}`).join("、")}` : places.join("、"), ...rules,
        ...(c.learnedHabits || []).filter(h => h.until > day.dayStartedAtMinutes)
          .map(h => `近期${formatMinuteClock(h.minute)}${h.direction === "visit" ? "常去" : "少去"}${h.title}：${h.reason}`), companions.length ? `常结伴：${companions.join("、")}` : ""]
        .filter(Boolean).join("；"),
      relationship: c.relationship,
      interaction: nightlyInteractionInput(c, day.dayNumber, day.todaySpeakerIds, statusPanel),
      livingCondition: c.livingCondition,
      livingHistory: c.livingHistory,
      activeDuringPlayerSleep: overlaps[c.id]?.activeDuringPlayerSleep ?? false,
    };
  });
  const engagedEvents = [];
  const unattendedEvents = [];
  for (const ev of day.todayEvents) {
    const { title, locationName, actorNames, premise, openingProse, transcript, delivery } = ev;
    const event = { title, locationName, actorNames, premise, openingProse, storyPreference: ev.storyPreference };
    if (transcript.length) engagedEvents.push({ ...event, transcript });
    else unattendedEvents.push({ ...event, delivery });
  }
  const casualTalks = day.todayCasualTalks.map(({ characterNames, sceneTitle, turns }) =>
    ({ characterNames, sceneTitle, turns }));
  const context = { characters, engagedEvents, unattendedEvents, casualTalks };
  // Old story records, all witnesses and every dynamic field stay verbatim. Only
  // replace unrelated static dossiers when the configured input budget is tight.
  if (Number.isFinite(inputBudget) && estimateTextTokens(context) + 1500 > inputBudget) {
    const involved = new Set(day.focusCharacterIds || []);
    const names = new Set<string>();
    for (const talk of day.todayCasualTalks) {
      talk.characterIds.forEach(id => involved.add(id));
      talk.characterNames.forEach(name => names.add(name));
    }
    for (const ev of day.todayEvents) {
      ev.actorIds.forEach(id => involved.add(id));
      ev.actorNames.forEach(name => names.add(name));
      ev.transcript.forEach(t => t.speakerNames?.forEach(name => names.add(name)));
    }
    const mentioned = JSON.stringify([engagedEvents, unattendedEvents, casualTalks, day.narratorPreference]);
    for (const row of characters) {
      const person = people[row.id];
      if (!person || involved.has(row.id) || names.has(row.name) ||
          (row.name.length > 1 && mentioned.includes(row.name)) || row.livingCondition) continue;
      const profile = profiles.find(p => p.id === person.profileId || p.name === row.name);
      const identity = String(person.identity || profile?.identity || person.role || profile?.role || "").trim();
      if (identity && identity.length < row.settingText.length) row.settingText = identity;
    }
  }
  return context;
}

/**
 * Stamps concrete chase start & half-day catch-up guarantee timestamps on planned doorstep events,
 * strictly grounded in the chaser's real awake overlap with the player.
 */
export function stampPlannedDailyEventTimings(params: {
  events: DailyWorldEvent[];
  overlaps: Record<string, CharacterAwakeOverlap>;
  dayStartMinutes: number;
  nextAutoSleepAtMinutes: number;
}): DailyWorldEvent[] {
  const { events, overlaps, dayStartMinutes, nextAutoSleepAtMinutes } = params;
  return events.map((ev) => {
    if (ev.delivery !== "doorstep") {
      return {
        ...ev,
        status: ev.status === "resolved" || ev.status === "missed" ? ev.status : "active",
      };
    }
    const chaserId = ev.chaserCharacterId || ev.actorIds[0];
    const overlap = chaserId ? overlaps[chaserId] : undefined;
    const earliest = overlap?.earliestOverlapAtMinutes ?? dayStartMinutes;
    const latest = overlap?.latestOverlapAtMinutes ?? nextAutoSleepAtMinutes;
    // Let the player breathe for ~10-20 in-game minutes (1-2 moves) after waking / overlap open
    const chaseStart = Math.max(dayStartMinutes + 10, earliest + 10);
    const maxSafeCatchup = Math.max(chaseStart + 30, latest - 30);
    const guaranteeAt = Math.min(
      chaseStart + DOORSTEP_GUARANTEE_MAX_MINUTES,
      maxSafeCatchup,
      Math.max(chaseStart + 30, nextAutoSleepAtMinutes - 45),
    );
    return {
      ...ev,
      chaserCharacterId: chaserId,
      chaserCharacterName: ev.chaserCharacterName || ev.actorNames[0],
      status: ev.status === "engaged" || ev.status === "resolved" ? ev.status : "scheduled",
      chaseStartedAtMinutes: chaseStart,
      guaranteeCatchupAtMinutes: guaranteeAt,
      overlapEndAtMinutes: latest,
      chaseHopsTaken: ev.chaseHopsTaken || 0,
    };
  });
}

export interface DoorstepChaseStepResult {
  dailyChronicle: DailyChronicleState;
  worldCharacters: Record<string, WorldCharacterState>;
  caughtEvent: DailyWorldEvent | null;
  chaserMovedNotice?: string;
}

/**
 * Zero-AI-cost map-walking engine for today's "doorstep" (主动上门) event:
 * - Walks the chaser along real `sceneMapEdges` toward `playerSceneId`.
 * - Speeds up after 2 hours of chasing and guarantees arrival within half a day (~6h)
 *   as long as the player is in a walkable, non-private-bedroom scene.
 */
export function advanceDoorstepChase(params: {
  dailyChronicle: DailyChronicleState;
  worldCharacters: Record<string, WorldCharacterState>;
  scenesById: Record<string, SceneSnapshot>;
  sceneMapEdges: SceneMapEdge[];
  playerSceneId: string | null | undefined;
  currentTotalMinutes: number;
  activeDialogueCharacterIds?: string[];
}): DoorstepChaseStepResult {
  const {
    dailyChronicle,
    worldCharacters,
    scenesById,
    sceneMapEdges,
    playerSceneId,
    currentTotalMinutes,
    activeDialogueCharacterIds = [],
  } = params;

  const doorstepIdx = dailyChronicle.todayEvents.findIndex(
    (ev) =>
      ev.delivery === "doorstep" &&
      (ev.status === "scheduled" || ev.status === "chasing"),
  );
  if (doorstepIdx < 0 || !playerSceneId || !scenesById[playerSceneId]) {
    return { dailyChronicle, worldCharacters, caughtEvent: null };
  }

  const ev = dailyChronicle.todayEvents[doorstepIdx];
  const chaserId = ev.chaserCharacterId || ev.actorIds[0];
  const chaser = chaserId ? worldCharacters[chaserId] : undefined;
  if (!chaser) {
    return { dailyChronicle, worldCharacters, caughtEvent: null };
  }

  const chaseStart = ev.chaseStartedAtMinutes ?? dailyChronicle.dayStartedAtMinutes + 10;
  if (currentTotalMinutes < chaseStart) {
    return { dailyChronicle, worldCharacters, caughtEvent: null };
  }

  const overlapEnd = ev.overlapEndAtMinutes ?? dailyChronicle.nextAutoSleepAtMinutes;
  const routineStatus = getCharacterActiveRoutineStatus(chaser, currentTotalMinutes, scenesById);
  if (routineStatus.isSleepingTime || currentTotalMinutes > overlapEnd) {
    // Character's active window passed before catching up
    const updatedEvents = dailyChronicle.todayEvents.map((item, idx) =>
      idx === doorstepIdx ? { ...item, status: "missed" as const } : item,
    );
    return {
      dailyChronicle: { ...dailyChronicle, todayEvents: updatedEvents },
      worldCharacters,
      caughtEvent: null,
    };
  }

  // If the chaser is already actively in a dialogue or already following the player, catch right here!
  const playerScene = scenesById[playerSceneId];
  const isPlayerInPrivateRoom =
    isPrivateBedroomScene(playerScene) && chaser.homeSceneId !== playerSceneId;

  if (chaser.currentSceneId === playerSceneId || isFollowingPlayer(chaser)) {
    const caught: DailyWorldEvent = {
      ...ev,
      status: "active",
      sceneId: playerSceneId,
      locationName: playerScene.title || ev.locationName,
      caughtAtMinutes: currentTotalMinutes,
      caughtSceneId: playerSceneId,
    };
    const updatedEvents = dailyChronicle.todayEvents.map((item, idx) =>
      idx === doorstepIdx ? caught : item,
    );
    const updatedChars: Record<string, WorldCharacterState> = {
      ...worldCharacters,
      [chaser.id]: {
        ...chaser,
        currentSceneId: playerSceneId,
        currentLocationKey: playerScene.locationKey || chaser.currentLocationKey || null,
        presence: "present",
        movement: null,
      },
    };
    return {
      dailyChronicle: { ...dailyChronicle, todayEvents: updatedEvents },
      worldCharacters: updatedChars,
      caughtEvent: caught,
    };
  }

  // Respect player's private bedroom privacy while chasing (wait outside / adjacent until player exits)
  if (isPlayerInPrivateRoom) {
    const updatedEvents = dailyChronicle.todayEvents.map((item, idx) =>
      idx === doorstepIdx && item.status === "scheduled"
        ? { ...item, status: "chasing" as const }
        : item,
    );
    return {
      dailyChronicle: { ...dailyChronicle, todayEvents: updatedEvents },
      worldCharacters,
      caughtEvent: null,
    };
  }

  // Don't rip the chaser out of an active dialogue elsewhere (unlikely, since active dialogue is at playerScene)
  if (activeDialogueCharacterIds.includes(chaser.id)) {
    return { dailyChronicle, worldCharacters, caughtEvent: null };
  }

  const fromSceneId = chaser.currentSceneId || chaser.homeSceneId || null;
  const route = fromSceneId ? findSceneRoute(fromSceneId, playerSceneId, sceneMapEdges) : [];
  const elapsedChase = Math.max(0, currentTotalMinutes - chaseStart);
  const guaranteeAt =
    ev.guaranteeCatchupAtMinutes ?? chaseStart + DOORSTEP_GUARANTEE_MAX_MINUTES;
  const hitGuarantee = currentTotalMinutes >= guaranteeAt;

  let nextSceneId: string | null = null;
  let hopsMoved = 0;

  if (hitGuarantee) {
    // Half-day catch-up guarantee: step directly into player's current walkable scene
    nextSceneId = playerSceneId;
    hopsMoved = Math.max(1, route.length - 1);
  } else if (route.length >= 2) {
    // Natural walking: 1 hop/tick for first 2 hours, 2 hops/tick afterwards so chaser always gains ground
    const stepBudget = elapsedChase >= 120 ? 2 : 1;
    const nextIdx = Math.min(route.length - 1, stepBudget);
    nextSceneId = route[nextIdx];
    hopsMoved = nextIdx;
  } else if (route.length === 0 && elapsedChase >= 90) {
    // Disconnected map layer fallback (e.g. underground <-> surface): catch up after 90m travel
    nextSceneId = playerSceneId;
    hopsMoved = 1;
  }

  if (!nextSceneId || !scenesById[nextSceneId]) {
    const updatedEvents = dailyChronicle.todayEvents.map((item, idx) =>
      idx === doorstepIdx ? { ...item, status: "chasing" as const } : item,
    );
    return {
      dailyChronicle: { ...dailyChronicle, todayEvents: updatedEvents },
      worldCharacters,
      caughtEvent: null,
    };
  }

  const destScene = scenesById[nextSceneId];
  const arrivedAtPlayer = nextSceneId === playerSceneId;
  const remainingRoute = arrivedAtPlayer
    ? []
    : findSceneRoute(nextSceneId, playerSceneId, sceneMapEdges);

  const nextChaser: WorldCharacterState = {
    ...chaser,
    currentSceneId: nextSceneId,
    currentLocationKey: destScene.locationKey || chaser.currentLocationKey || null,
    presence: "present",
    movement: arrivedAtPlayer
      ? null
      : {
          destinationSceneId: playerSceneId,
          destinationLocationKey: playerScene.locationKey || null,
          routeSceneIds: remainingRoute,
          reason: "approach",
          startedAtTotalMinutes: chaseStart,
          lastProcessedAtTotalMinutes: currentTotalMinutes,
        },
    updatedAt: Date.now(),
  };

  const nextEvent: DailyWorldEvent = {
    ...ev,
    status: arrivedAtPlayer ? "active" : "chasing",
    chaseHopsTaken: (ev.chaseHopsTaken || 0) + hopsMoved,
    ...(arrivedAtPlayer
      ? {
          sceneId: playerSceneId,
          locationName: playerScene.title || ev.locationName,
          caughtAtMinutes: currentTotalMinutes,
          caughtSceneId: playerSceneId,
        }
      : {}),
  };

  const updatedEvents = dailyChronicle.todayEvents.map((item, idx) =>
    idx === doorstepIdx ? nextEvent : item,
  );
  const updatedChars: Record<string, WorldCharacterState> = {
    ...worldCharacters,
    [chaser.id]: nextChaser,
  };

  return {
    dailyChronicle: { ...dailyChronicle, todayEvents: updatedEvents },
    worldCharacters: updatedChars,
    caughtEvent: arrivedAtPlayer ? nextEvent : null,
    chaserMovedNotice: arrivedAtPlayer
      ? `${chaser.name}一路寻着你的方向走了过来。`
      : undefined,
  };
}

/**
 * Converts today's active/engaged map events into LiveWorldEvent objects for the 3D/2D map badges.
 */
export function buildDailyMapLiveEvents(
  dailyChronicle: DailyChronicleState | undefined,
  scenesById: Record<string, SceneSnapshot>,
): LiveWorldEvent[] {
  if (!dailyChronicle?.todayEvents?.length) return [];
  const results: LiveWorldEvent[] = [];
  for (const ev of dailyChronicle.todayEvents) {
    if (ev.delivery !== "map") continue;
    if (ev.status !== "active" && ev.status !== "engaged") continue;
    const scene = scenesById[ev.sceneId];
    if (!scene) continue;
    results.push({
      id: ev.id,
      sceneId: ev.sceneId,
      locationName: ev.locationName || scene.title || ev.sceneId,
      eventTitle: ev.title,
      hookSummary: `${ev.actorNames.join("、")}${ev.teaser ? ` · ${ev.teaser}` : ""}`,
      primaryCharacterId: ev.actorIds[0],
      primaryCharacterName: ev.actorNames[0] || "",
      companionCharacterId: ev.actorIds[1],
      companionCharacterName: ev.actorNames[1],
      goalHint: ev.teaser || ev.premise,
      openingBeats: [],
      suggestedActions: [],
      status: ev.status === "engaged" ? "seen" : "active",
      createdAt: ev.dayNumber,
    });
  }
  return results;
}

/**
 * Finds an active or in-progress Daily World Event for the given scene (map event OR caught doorstep).
 */
export function findDailyEventForScene(
  dailyChronicle: DailyChronicleState | undefined,
  sceneId: string | null | undefined,
): DailyWorldEvent | null {
  if (!dailyChronicle?.todayEvents?.length || !sceneId) return null;
  // Prioritize caught doorstep event at this scene, then active/engaged map event at this scene
  const doorstep = dailyChronicle.todayEvents.find(
    (ev) =>
      ev.delivery === "doorstep" &&
      (ev.status === "active" || ev.status === "engaged") &&
      (ev.caughtSceneId === sceneId || ev.sceneId === sceneId),
  );
  if (doorstep) return doorstep;
  return (
    dailyChronicle.todayEvents.find(
      (ev) =>
        ev.delivery === "map" &&
        ev.sceneId === sceneId &&
        (ev.status === "active" || ev.status === "engaged"),
    ) || null
  );
}

/**
 * Places map event actors at their event scene when the player enters, if those actors are
 * currently awake and not following the player elsewhere.
 */
export function ensureMapEventActorsPresent(params: {
  event: DailyWorldEvent;
  worldCharacters: Record<string, WorldCharacterState>;
  scenesById: Record<string, SceneSnapshot>;
  currentTotalMinutes: number;
}): Record<string, WorldCharacterState> {
  const { event, worldCharacters, scenesById, currentTotalMinutes } = params;
  const targetScene = scenesById[event.sceneId];
  if (!targetScene) return worldCharacters;
  let changed = false;
  const next = { ...worldCharacters };
  for (const actorId of event.actorIds) {
    const ch = next[actorId];
    if (!ch || isFollowingPlayer(ch)) continue;
    const status = getCharacterActiveRoutineStatus(ch, currentTotalMinutes, scenesById);
    if (status.isSleepingTime) continue;
    if (ch.currentSceneId !== event.sceneId || ch.presence !== "present") {
      next[actorId] = {
        ...ch,
        currentSceneId: event.sceneId,
        currentLocationKey: targetScene.locationKey || ch.currentLocationKey || null,
        presence: "present",
        movement: null,
        updatedAt: Date.now(),
      };
      changed = true;
    }
  }
  return changed ? next : worldCharacters;
}

/** Keep the complete rendered text. Recover speaker labels only when beats exactly match it. */
export function nightlyReplyText(
  turn: Pick<DirectedEventTurnResult, "text" | "beats" | "participants">,
  stage: NonNullable<DirectedEventTurnResult["participants"]> = [],
) {
  const { text, beats } = turn;
  const participants = [...(turn.participants || []), ...stage];
  if (!beats?.length || !participants?.length || beats.map(b => b.text).join("\n") !== text) return text;
  return beats.map(beat => {
    const speaker = beat.kind === "speech" && beat.speakerId
      ? participants.find(p => p.id === beat.speakerId || p.characterId === beat.speakerId || p.hotspotId === beat.speakerId)
      : undefined;
    return speaker ? `${speaker.name}：${beat.text}` : beat.text;
  }).join("\n");
}

/**
 * Records a completed daytime conversation turn into either the matching active DailyWorldEvent
 * transcript (so mid-event departure & returning with backup works seamlessly!) or today's
 * casual talks ledger (so chatting without joining any event still shapes tonight's storybook).
 */
export function recordDailyDialogueTurn(params: {
  dailyChronicle: DailyChronicleState;
  currentTotalMinutes: number;
  sceneId: string;
  sceneTitle: string;
  characterIds: string[];
  characterNames: string[];
  playerText: string;
  aiText: string;
  activeDailyEventId?: string | null;
  speakerIds?: string[];
}): DailyChronicleState {
  const cleanPlayer = String(params.playerText || "").trim();
  const cleanAi = String(params.aiText || "").trim();
  if (!cleanPlayer && !cleanAi) return params.dailyChronicle;

  // The stage can include silent bystanders. Only a completed exchange with the player counts.
  const day = cleanPlayer && cleanAi && params.speakerIds?.length ? {
    ...params.dailyChronicle,
    todaySpeakerIds: [...new Set([...(params.dailyChronicle.todaySpeakerIds || []), ...params.speakerIds])],
  } : params.dailyChronicle;

  // 1) Check if this turn belongs to an active/engaged daily event
  const matchedEventIdx = day.todayEvents.findIndex((ev) => {
    if (params.activeDailyEventId !== undefined && ev.id !== params.activeDailyEventId) return false;
    const involved = ev.actorIds.length && params.characterIds.length
      ? ev.actorIds.some(id => params.characterIds.includes(id))
      : ev.actorNames.some(name => params.characterNames.includes(name));
    if (!involved) return false;
    if (ev.status !== "active" && ev.status !== "engaged") return false;
    if (ev.delivery === "map" && ev.sceneId === params.sceneId) return true;
    if (
      ev.delivery === "doorstep" &&
      (ev.caughtSceneId === params.sceneId || ev.sceneId === params.sceneId)
    ) {
      return true;
    }
    return false;
  });

  if (matchedEventIdx >= 0) {
    const updatedEvents = day.todayEvents.map((ev, idx) => {
      if (idx !== matchedEventIdx) return ev;
      return {
        ...ev,
        status: "engaged" as const,
        engagedAtMinutes: ev.engagedAtMinutes ?? params.currentTotalMinutes,
        transcript: [
          ...ev.transcript,
          {
            atMinutes: params.currentTotalMinutes,
            sceneId: params.sceneId,
            sceneTitle: params.sceneTitle,
            speakerNames: params.characterNames.slice(0, 4),
            playerText: cleanPlayer,
            aiText: cleanAi,
          },
        ],
      };
    });
    return {
      ...day,
      todayEvents: updatedEvents,
    };
  }

  // 2) Otherwise record into today's casual talks (grouped by main character set)
  const key = [...params.characterIds].sort().join("+") || params.characterNames.join("+") || params.sceneId;
  const talkId = `casual_d${day.dayNumber}_${key}`;
  const existingIdx = day.todayCasualTalks.findIndex((t) => t.id === talkId);
  const turn = {
    atMinutes: params.currentTotalMinutes,
    sceneTitle: params.sceneTitle,
    playerText: cleanPlayer,
    aiExcerpt: cleanAi,
  };

  if (existingIdx >= 0) {
    const nextTalks = day.todayCasualTalks.map((t, idx) =>
      idx === existingIdx
        ? {
            ...t,
            characterIds: Array.from(new Set([...t.characterIds, ...params.characterIds])).slice(0, 6),
            characterNames: Array.from(new Set([...t.characterNames, ...params.characterNames])).slice(0, 6),
            turns: [...t.turns, turn],
          }
        : t,
    );
    return {
      ...day,
      todayCasualTalks: nextTalks,
    };
  }

  return {
    ...day,
    todayCasualTalks: [
      ...day.todayCasualTalks,
      {
        id: talkId,
        characterIds: params.characterIds.slice(0, 6),
        characterNames: params.characterNames.slice(0, 6),
        sceneTitle: params.sceneTitle,
        turns: [turn],
      },
    ],
  };
}

/**
 * Applies nightly Storybook character evolutions onto live `worldCharacters`
 * so `livingCondition` (short-term state) and `livingHistory` (durable impressions/events)
 * genuinely change how characters talk and behave starting tomorrow.
 */
export function applyDailyEvolutionsToCharacters(params: {
  worldCharacters: Record<string, WorldCharacterState>;
  evolutions: DailyCharacterEvolution[];
  dayNumber: number;
  wakeMinutes?: number;
  todaySpeakerIds?: string[];
  statusPanel?: ScenarioStatusPanel;
}): Record<string, WorldCharacterState> {
  const { worldCharacters, evolutions, dayNumber } = params;
  if (!evolutions.length) return worldCharacters;
  let changed = false;
  const next = { ...worldCharacters };

  for (const ev of evolutions) {
    const matchedId =
      (ev.characterId && next[ev.characterId] ? ev.characterId : null) ||
      Object.values(next).find(
        (c) => c.name.trim().toLowerCase() === ev.characterName.trim().toLowerCase(),
      )?.id ||
      null;
    if (!matchedId) continue;
    const ch = next[matchedId];
    if (ev.interaction && ch.lastInteractionSettlementDay === dayNumber) continue;
    const allowed = ev.interaction && ev.characterId === ch.id && ev.characterName === ch.name &&
      Object.values(next).filter(person => person.name === ch.name).length === 1
      ? nightlyInteractionInput(ch, dayNumber, params.todaySpeakerIds, params.statusPanel) : undefined;
    const change = allowed && normalizeNightlyInteraction(ev.interaction, allowed);
    if (!change && !ev.habit && !ev.livingImpression && ev.currentCondition === undefined) continue;
    const habit = ev.habit;
    const learned = validHabit(habit) && params.wakeMinutes !== undefined && ch.mobilityMode === "mobile" &&
      matchedId === ev.characterId && ch.name === ev.characterName &&
      ch.activityLocations?.some(loc => loc.sceneId === habit.sceneId) &&
      !ch.routineProfile?.avoidSceneIds?.includes(habit.sceneId)
      ? learnHabit(ch.learnedHabits, habit, dayNumber, params.wakeMinutes) : undefined;
    const nextCondition =
      ev.currentCondition !== undefined
        ? ev.currentCondition.trim() === "无" || ev.currentCondition.trim() === "已恢复"
          ? undefined
          : ev.currentCondition.trim() || undefined
        : ch.livingCondition;

    const existingHistory = Array.isArray(ch.livingHistory) ? ch.livingHistory : [];
    const impression = String(ev.livingImpression || "").trim();
    const stampedImpression = impression
      ? /^第\s*\d+\s*天/.test(impression)
        ? impression
        : `第 ${dayNumber} 天：${impression}`
      : "";
    const dedupedHistory = stampedImpression
      ? [
          ...existingHistory.filter(
            (line) => line.replace(/^第\s*\d+\s*天[：:]\s*/, "") !== impression,
          ),
          stampedImpression,
        ].slice(-8)
      : existingHistory;

    // Also keep legacy `memory` field gently enriched so older systems stay coherent
    const nextMemory = stampedImpression
      ? [ch.memory, stampedImpression]
          .map((s) => String(s || "").trim())
          .filter(Boolean)
          .join("\n")
          .slice(-900)
      : ch.memory;

    next[matchedId] = {
      ...ch,
      ...(change ? {
        ...adjustedInteractionValues(ch, change, params.statusPanel),
        lastInteractionSettlementDay: dayNumber,
      } : {}),
      ...(learned ? { learnedHabits: learned } : {}),
      livingCondition: nextCondition,
      livingHistory: dedupedHistory,
      memory: nextMemory,
      updatedAt: Date.now(),
    };
    changed = true;
  }

  return changed ? next : worldCharacters;
}

export function ensureDailyChronicleOnWorldState(
  raw: unknown,
  currentTotalMinutes: number,
): DailyChronicleState {
  return normalizeDailyChronicleState(raw, currentTotalMinutes);
}

function buildActorAliases(character: WorldCharacterState): string[] {
  const full = character.name.trim();
  if (!full) return [];
  const aliases = new Set<string>([full]);
  if (full.includes("·")) {
    const firstPart = full.split("·")[0].trim();
    if (firstPart.length >= 2) aliases.add(firstPart);
  }
  if (/^[\u4e00-\u9fa5]{3,5}$/.test(full)) {
    // e.g. 博丽灵梦 -> 灵梦, 雾雨魔理沙 -> 魔理沙, 本居小铃 -> 小铃, 稗田阿求 -> 阿求, 上白泽慧音 -> 慧音
    aliases.add(full.slice(-2));
    if (full.length >= 5) aliases.add(full.slice(-3));
  }
  return [...aliases].sort((a, b) => b.length - a.length);
}

function matchActorByAlias(
  candidate: string,
  actorChars: WorldCharacterState[],
): WorldCharacterState | null {
  const clean = candidate.trim();
  if (!clean) return null;
  for (const c of actorChars) {
    if (c.name === clean) return c;
  }
  for (const c of actorChars) {
    const aliases = buildActorAliases(c);
    if (aliases.some((alias) => alias === clean || clean.includes(alias) || alias.includes(clean))) {
      return c;
    }
  }
  return null;
}

/**
 * Parses a DailyWorldEvent's SillyTavern/era-style opening prose into stage beats
 * for the existing 48% portrait stage + right-side dark curtain (RULES G64/G66/G71).
 */
export function parseDailyEventOpeningToBeats(
  event: DailyWorldEvent,
  worldCharacters: Record<string, WorldCharacterState>,
): LiveWorldEventBeat[] {
  const actorChars = event.actorIds
    .map((id) => worldCharacters[id])
    .filter((c): c is WorldCharacterState => Boolean(c));
  const lead = actorChars[0] || null;
  const lines = String(event.openingProse || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let currentSpeaker = lead;
  const beats: LiveWorldEventBeat[] = [];

  for (const rawLine of lines) {
    let line = rawLine;
    let mood: string | undefined;

    // Optional [角色名|表情词] or [表情词] tag at start
    const tagMatch = line.match(/^\[([^\]|]+)(?:\|([^\]]+))?\]\s*/);
    if (tagMatch) {
      const first = tagMatch[1].trim();
      const second = tagMatch[2]?.trim();
      if (second) {
        const matched = matchActorByAlias(first, actorChars);
        if (matched) currentSpeaker = matched;
        mood = second;
      } else {
        const matched = matchActorByAlias(first, actorChars);
        if (matched) currentSpeaker = matched;
        else mood = first;
      }
      line = line.slice(tagMatch[0].length).trim();
    }

    // Standalone era/light-novel speaker label line: "爱丽丝·玛格特罗伊德：" or "博丽灵梦："
    const standaloneSpeakerMatch = line.match(/^([^「『“"（(：:]{1,22})[：:]\s*$/);
    if (standaloneSpeakerMatch) {
      const matched = matchActorByAlias(standaloneSpeakerMatch[1], actorChars);
      if (matched) {
        currentSpeaker = matched;
        continue;
      }
    }

    // Optional inline "角色名：……" prefix
    const colonMatch = line.match(/^([^「『“"（(：:]{1,22})[：:]\s*(.+)$/);
    if (colonMatch) {
      const matched = matchActorByAlias(colonMatch[1], actorChars);
      if (matched) {
        currentSpeaker = matched;
        line = colonMatch[2].trim();
      }
    }

    if (!line) continue;

    // Check if line is quoted speech
    const isQuotedSpeech =
      (line.startsWith("「") && line.endsWith("」")) ||
      (line.startsWith("“") && line.endsWith("”")) ||
      (line.startsWith("『") && line.endsWith("』"));

    if (isQuotedSpeech) {
      const spoken = line.slice(1, -1).trim();
      if (spoken) {
        beats.push({
          kind: "speech",
          speakerId: currentSpeaker?.id || event.actorIds[0],
          speakerName: currentSpeaker?.name || event.actorNames[0] || "",
          text: spoken,
          portraitMood: mood,
          motion: "none",
        });
      }
      continue;
    }

    // Check if an action line mentions a specific actor as subject (including short aliases like 爱丽丝 / 灵梦 / 小铃)
    let matchedSubject: WorldCharacterState | null = null;
    for (const c of actorChars) {
      const aliases = buildActorAliases(c);
      if (
        aliases.some(
          (alias) =>
            line.startsWith(alias) ||
            line.includes(`${alias}说`) ||
            line.includes(`${alias}道`) ||
            line.includes(`${alias}喊`) ||
            line.includes(`${alias}问`) ||
            line.includes(`${alias}笑`) ||
            line.includes(`${alias}哼`) ||
            line.includes(`${alias}叹`),
        )
      ) {
        matchedSubject = c;
        break;
      }
    }
    if (matchedSubject) {
      currentSpeaker = matchedSubject;
    }

    // Mixed action + quote on one line? Split cleanly
    const inlineQuote = line.match(/^([^「]+?)「([^」]+)」(.*)$/);
    if (inlineQuote) {
      const pre = inlineQuote[1].trim();
      const quote = inlineQuote[2].trim();
      const post = inlineQuote[3].trim();
      if (pre) {
        beats.push({
          kind: "action",
          speakerId: currentSpeaker?.id || event.actorIds[0],
          speakerName: currentSpeaker?.name || event.actorNames[0] || "",
          text: pre,
          portraitMood: mood,
          motion: "none",
        });
      }
      if (quote) {
        beats.push({
          kind: "speech",
          speakerId: currentSpeaker?.id || event.actorIds[0],
          speakerName: currentSpeaker?.name || event.actorNames[0] || "",
          text: quote,
          portraitMood: mood,
          motion: "none",
        });
      }
      if (post) {
        beats.push({
          kind: "action",
          speakerId: currentSpeaker?.id || event.actorIds[0],
          speakerName: currentSpeaker?.name || event.actorNames[0] || "",
          text: post,
          motion: "none",
        });
      }
      continue;
    }

    beats.push({
      kind: "action",
      speakerId: currentSpeaker?.id || event.actorIds[0],
      speakerName: currentSpeaker?.name || event.actorNames[0] || "",
      text: line,
      portraitMood: mood,
      motion: "none",
    });
  }

  return beats.length
    ? beats
    : [
        {
          kind: "action",
          speakerId: lead?.id || event.actorIds[0],
          speakerName: lead?.name || event.actorNames[0] || "",
          text: event.teaser || event.title,
          motion: "none",
        },
      ];
}
