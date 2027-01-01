/**
 * World-agnostic, zero-AI-cost RimWorld-style Storyteller for era-style live worlds.
 *
 * Responsibilities:
 * 1. Rhythm & breathing room (adaptive cooldown + quiet-step pacing so exploring
 *    feels calm and alive rather than popup-spammed).
 * 2. Archetype diversity ("outing_invite" is only 1 of 4 natural encounter forms;
 *    never repeats the same mold back-to-back).
 * 3. Causal ripple reflux (declines, promises, favors, friction, departures become
 *    concrete fuel for later encounters or acquaintances' reactions).
 * 4. High-density <summary> field-note retention for cross-scene & multi-day continuity.
 */

export type StorytellerEventKind =
  | "local_encounter"
  | "ensemble_vignette"
  | "cause_visit"
  | "outing_invite";

export type ProactiveGreetingFrequency =
  | "off"
  | "rare"
  | "daily_first"
  | "frequent";

export type ProactiveGreetingIntervalUnit = "minute" | "hour" | "day";

export interface ProactiveGreetingInterval {
  enabled: boolean;
  value: number;
  unit: ProactiveGreetingIntervalUnit;
}

export const DEFAULT_PROACTIVE_GREETING_FREQUENCY: ProactiveGreetingFrequency =
  "daily_first";

export const DEFAULT_PROACTIVE_GREETING_INTERVAL: ProactiveGreetingInterval = {
  enabled: true,
  value: 1,
  unit: "day",
};

export const MAX_PROACTIVE_GREETING_INTERVAL_VALUE = 9999;

export const PROACTIVE_GREETING_UNIT_OPTIONS: ReadonlyArray<{
  id: ProactiveGreetingIntervalUnit;
  label: string;
}> = [
  { id: "minute", label: "分钟" },
  { id: "hour", label: "小时" },
  { id: "day", label: "天" },
];

export const PROACTIVE_GREETING_FREQUENCY_OPTIONS: ReadonlyArray<{
  id: ProactiveGreetingFrequency;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: "daily_first",
    label: "每 1 天（默认）",
    shortLabel: "每 1 天",
    description: "每个角色每 1 天第一次见面主动打招呼。",
  },
  {
    id: "rare",
    label: "每 2 天",
    shortLabel: "每 2 天",
    description: "每个角色每 2 天主动打招呼一次。",
  },
  {
    id: "frequent",
    label: "每 30 分钟",
    shortLabel: "每 30 分钟",
    description: "每个角色每隔 30 分钟可再次主动打招呼。",
  },
  {
    id: "off",
    label: "关闭",
    shortLabel: "关闭",
    description: "进场景不再主动拦人，只由你主动点击角色开启对话。",
  },
];

export function normalizeProactiveGreetingFrequency(
  value: unknown,
  legacyEnabled?: boolean,
): ProactiveGreetingFrequency {
  if (
    value === "off" ||
    value === "rare" ||
    value === "daily_first" ||
    value === "frequent"
  ) {
    return value;
  }
  if (legacyEnabled === false) return "off";
  return DEFAULT_PROACTIVE_GREETING_FREQUENCY;
}

export function normalizeProactiveGreetingInterval(
  raw: unknown,
  legacyFrequency?: unknown,
  legacyEnabled?: boolean,
): ProactiveGreetingInterval {
  if (raw && typeof raw === "object") {
    const obj = raw as Partial<ProactiveGreetingInterval>;
    const unit: ProactiveGreetingIntervalUnit =
      obj.unit === "minute" || obj.unit === "hour" || obj.unit === "day"
        ? obj.unit
        : DEFAULT_PROACTIVE_GREETING_INTERVAL.unit;
    const num = Math.floor(Number(obj.value));
    const value = Number.isFinite(num) && num >= 1
      ? Math.min(MAX_PROACTIVE_GREETING_INTERVAL_VALUE, num)
      : DEFAULT_PROACTIVE_GREETING_INTERVAL.value;
    const enabled = typeof obj.enabled === "boolean" ? obj.enabled : true;
    return { enabled, value, unit };
  }
  const legacy = normalizeProactiveGreetingFrequency(legacyFrequency, legacyEnabled);
  if (legacy === "off") {
    return { enabled: false, value: 1, unit: "day" };
  }
  if (legacy === "frequent") {
    return { enabled: true, value: 30, unit: "minute" };
  }
  if (legacy === "rare") {
    return { enabled: true, value: 2, unit: "day" };
  }
  return { ...DEFAULT_PROACTIVE_GREETING_INTERVAL };
}

export function formatProactiveGreetingInterval(
  interval: ProactiveGreetingInterval,
): string {
  const safe = normalizeProactiveGreetingInterval(interval);
  if (!safe.enabled) return "已关闭";
  const unitLabel =
    safe.unit === "minute" ? "分钟" : safe.unit === "hour" ? "小时" : "天";
  return `每 ${safe.value} ${unitLabel}`;
}

export function getWorldDayNumberFromMinutes(totalMinutes: number): number {
  const safe = Number.isFinite(totalMinutes) ? Math.max(0, Math.floor(totalMinutes)) : 0;
  return Math.floor(safe / 1440) + 1;
}

export type StorytellerRippleKind =
  | "declined_outing"
  | "helped_work"
  | "promise"
  | "friction"
  | "shared_moment"
  | "left_scene";

export interface StorytellerRipple {
  id: string;
  summary: string;
  actorNames: string[];
  originSceneId?: string;
  targetSceneId?: string;
  kind: StorytellerRippleKind;
  createdAtMinutes: number;
  expiresAtMinutes: number;
  surfacedCount: number;
}

export interface StageFieldNote {
  turnId: string;
  sceneId: string;
  sceneTitle: string;
  clockLabel: string;
  presentNames: string[];
  presentIds?: string[];
  rawSummary: string;
  spaceAndCast: string;
  deedsAndPromises: string;
  stateAndItems: string;
  freezeAndHooks: string;
  totalMinutes: number;
}

export interface WorldStorytellerState {
  lastEventMinutes: number;
  lastEventSceneId?: string;
  lastEventKind?: StorytellerEventKind;
  recentEventKinds: StorytellerEventKind[];
  lastLeadCharacterIds: string[];
  lastStageActorIds?: string[];
  lastGreetedDayByActorId?: Record<string, number>;
  lastGreetedMinuteByActorId?: Record<string, number>;
  quietSteps: number;
  nextCooldownMinutes: number;
  pendingRipples: StorytellerRipple[];
  recentFieldNotes: StageFieldNote[];
}

export interface StorytellerActorBrief {
  id: string;
  name: string;
  currentSceneId: string | null;
  homeSceneId?: string | null;
  isFollowing?: boolean;
  isSleeping?: boolean;
  moodState?: "cheerful" | "calm" | "annoyed" | "angry";
  activeJobLabel?: string | null;
  jobCompletedToday?: boolean;
  isInTransit?: boolean;
  destinationSceneId?: string | null;
  destinationName?: string | null;
  justArrived?: boolean;
  lastContactMinutes?: number | null;
}

export interface StorytellerReachablePlace {
  sceneId: string;
  title: string;
  hops: number;
  routeTitles: string[];
  presentActorNames: string[];
  brief?: string;
}

export interface StorytellerTriggerPlan {
  kind: StorytellerEventKind;
  leadActorId: string;
  leadActorName: string;
  coActorIds: string[];
  coActorNames: string[];
  directorSeed: string;
  featuredRipple?: StorytellerRipple | null;
  featuredRumor?: string | null;
  suggestedDestination?: StorytellerReachablePlace | null;
  reachablePlaces: StorytellerReachablePlace[];
  triggerReason: string;
}

const DEFAULT_LIGHT_COOLDOWN_MIN = 30;
const DEFAULT_HEAVY_COOLDOWN_MIN = 50;
const MAX_RECENT_KINDS = 4;
const MAX_PENDING_RIPPLES = 10;
const MAX_FIELD_NOTES = 10;
const RIPPLE_DEFAULT_LIFETIME_MIN = 1440 * 2; // 2 in-world days

export function createInitialStorytellerState(initialMinutes = 0): WorldStorytellerState {
  return {
    lastEventMinutes: Math.max(0, initialMinutes) - 60,
    recentEventKinds: [],
    lastLeadCharacterIds: [],
    lastGreetedDayByActorId: {},
    lastGreetedMinuteByActorId: {},
    quietSteps: 1,
    nextCooldownMinutes: DEFAULT_LIGHT_COOLDOWN_MIN,
    pendingRipples: [],
    recentFieldNotes: [],
  };
}

export function normalizeStorytellerState(
  raw: unknown,
  currentMinutes = 0,
): WorldStorytellerState {
  if (!raw || typeof raw !== "object") {
    return createInitialStorytellerState(currentMinutes);
  }
  const src = raw as Partial<WorldStorytellerState>;
  const validKinds = new Set<StorytellerEventKind>([
    "local_encounter",
    "ensemble_vignette",
    "cause_visit",
    "outing_invite",
  ]);
  const recentEventKinds = Array.isArray(src.recentEventKinds)
    ? src.recentEventKinds
        .filter((k): k is StorytellerEventKind => validKinds.has(k as StorytellerEventKind))
        .slice(-MAX_RECENT_KINDS)
    : [];
  const lastLeadCharacterIds = Array.isArray(src.lastLeadCharacterIds)
    ? src.lastLeadCharacterIds.map((v) => String(v || "").trim()).filter(Boolean).slice(-4)
    : [];
  const pendingRipples = Array.isArray(src.pendingRipples)
    ? src.pendingRipples
        .filter(
          (r): r is StorytellerRipple =>
            Boolean(r && typeof r === "object" && String(r.summary || "").trim()),
        )
        .filter((r) => !Number.isFinite(r.expiresAtMinutes) || r.expiresAtMinutes > currentMinutes)
        .slice(-MAX_PENDING_RIPPLES)
    : [];
  const recentFieldNotes = Array.isArray(src.recentFieldNotes)
    ? src.recentFieldNotes
        .filter(
          (n): n is StageFieldNote =>
            Boolean(n && typeof n === "object" && String(n.rawSummary || "").trim()),
        )
        .slice(-MAX_FIELD_NOTES)
    : [];

  const lastGreetedDayByActorId: Record<string, number> = {};
  if (src.lastGreetedDayByActorId && typeof src.lastGreetedDayByActorId === "object") {
    for (const [actorId, dayRaw] of Object.entries(src.lastGreetedDayByActorId)) {
      const cleanId = String(actorId || "").trim();
      const dayNum = Math.floor(Number(dayRaw));
      if (cleanId && Number.isFinite(dayNum) && dayNum >= 1) {
        lastGreetedDayByActorId[cleanId] = dayNum;
      }
    }
  }

  const lastGreetedMinuteByActorId: Record<string, number> = {};
  if (src.lastGreetedMinuteByActorId && typeof src.lastGreetedMinuteByActorId === "object") {
    for (const [actorId, minRaw] of Object.entries(src.lastGreetedMinuteByActorId)) {
      const cleanId = String(actorId || "").trim();
      const minNum = Math.floor(Number(minRaw));
      if (cleanId && Number.isFinite(minNum) && minNum >= 0) {
        lastGreetedMinuteByActorId[cleanId] = minNum;
      }
    }
  }

  return {
    lastEventMinutes: Number.isFinite(Number(src.lastEventMinutes))
      ? Number(src.lastEventMinutes)
      : Math.max(0, currentMinutes) - 60,
    lastEventSceneId: typeof src.lastEventSceneId === "string" ? src.lastEventSceneId : undefined,
    lastEventKind: validKinds.has(src.lastEventKind as StorytellerEventKind)
      ? (src.lastEventKind as StorytellerEventKind)
      : recentEventKinds.at(-1),
    recentEventKinds,
    lastLeadCharacterIds,
    lastStageActorIds: Array.isArray(src.lastStageActorIds)
      ? src.lastStageActorIds.map((v) => String(v || "").trim()).filter(Boolean).slice(-6)
      : [],
    lastGreetedDayByActorId,
    lastGreetedMinuteByActorId,
    quietSteps: Math.max(0, Math.floor(Number(src.quietSteps) || 0)),
    nextCooldownMinutes: Math.max(
      15,
      Math.min(120, Math.floor(Number(src.nextCooldownMinutes) || DEFAULT_LIGHT_COOLDOWN_MIN)),
    ),
    pendingRipples,
    recentFieldNotes,
  };
}

export function recordQuietExplorationStep(
  state: WorldStorytellerState,
): WorldStorytellerState {
  return {
    ...state,
    quietSteps: Math.min(20, (state.quietSteps || 0) + 1),
  };
}

/** Personal context is selected before truncation. Old saves have only exact names. */
export function fieldNotesForActor(notes: StageFieldNote[], id: string | undefined, name: string) {
  if (!Array.isArray(notes)) return [];
  return notes.filter(note => {
    if (!Array.isArray(note?.presentNames)) return false;
    if (Array.isArray(note.presentIds) && note.presentIds.length) return !!id && note.presentIds.includes(id);
    return !!name && note.presentNames.includes(name);
  }).slice(-6);
}

export function appendStageFieldNote(
  state: WorldStorytellerState,
  note: StageFieldNote,
): WorldStorytellerState {
  const deduped = state.recentFieldNotes.filter((n) => n.turnId !== note.turnId);
  return {
    ...state,
    recentFieldNotes: [...deduped, note].slice(-MAX_FIELD_NOTES),
  };
}

export function appendStorytellerRipple(
  state: WorldStorytellerState,
  input: {
    summary: string;
    actorNames: string[];
    kind: StorytellerRippleKind;
    currentMinutes: number;
    originSceneId?: string;
    targetSceneId?: string;
    lifetimeMinutes?: number;
  },
): WorldStorytellerState {
  const cleanSummary = String(input.summary || "").trim().slice(0, 80);
  if (!cleanSummary) return state;
  const normalizedKey = cleanSummary.replace(/\s+/g, "");
  const filtered = state.pendingRipples.filter(
    (r) =>
      r.expiresAtMinutes > input.currentMinutes &&
      r.summary.replace(/\s+/g, "") !== normalizedKey,
  );
  const nextRipple: StorytellerRipple = {
    id: `ripple_${input.currentMinutes}_${Math.random().toString(36).slice(2, 7)}`,
    summary: cleanSummary,
    actorNames: Array.from(
      new Set(input.actorNames.map((n) => String(n || "").trim()).filter(Boolean)),
    ).slice(0, 4),
    originSceneId: input.originSceneId,
    targetSceneId: input.targetSceneId,
    kind: input.kind,
    createdAtMinutes: input.currentMinutes,
    expiresAtMinutes:
      input.currentMinutes + (input.lifetimeMinutes || RIPPLE_DEFAULT_LIFETIME_MIN),
    surfacedCount: 0,
  };
  return {
    ...state,
    pendingRipples: [...filtered, nextRipple].slice(-MAX_PENDING_RIPPLES),
  };
}

export function commitStorytellerEventFired(
  state: WorldStorytellerState,
  plan: StorytellerTriggerPlan,
  currentMinutes: number,
  sceneId?: string,
): WorldStorytellerState {
  const isHeavy = plan.kind === "outing_invite" || plan.kind === "cause_visit";
  const nextCooldownMinutes = isHeavy
    ? DEFAULT_HEAVY_COOLDOWN_MIN
    : DEFAULT_LIGHT_COOLDOWN_MIN;

  const updatedRipples = state.pendingRipples.map((r) =>
    plan.featuredRipple && r.id === plan.featuredRipple.id
      ? { ...r, surfacedCount: (r.surfacedCount || 0) + 1 }
      : r,
  );

  const currentDay = getWorldDayNumberFromMinutes(currentMinutes);
  const safeMinute = Number.isFinite(currentMinutes) ? Math.max(0, Math.floor(currentMinutes)) : 0;
  const nextGreetedDayByActorId: Record<string, number> = {
    ...(state.lastGreetedDayByActorId || {}),
    [plan.leadActorId]: currentDay,
  };
  const nextGreetedMinuteByActorId: Record<string, number> = {
    ...(state.lastGreetedMinuteByActorId || {}),
    [plan.leadActorId]: safeMinute,
  };
  for (const coId of plan.coActorIds) {
    if (coId) {
      nextGreetedDayByActorId[coId] = currentDay;
      nextGreetedMinuteByActorId[coId] = safeMinute;
    }
  }

  return {
    ...state,
    lastEventMinutes: currentMinutes,
    lastEventSceneId: sceneId || state.lastEventSceneId,
    lastEventKind: plan.kind,
    recentEventKinds: [...state.recentEventKinds, plan.kind].slice(-MAX_RECENT_KINDS),
    lastLeadCharacterIds: [...state.lastLeadCharacterIds, plan.leadActorId].slice(-4),
    lastStageActorIds: [plan.leadActorId, ...plan.coActorIds].slice(0, 6),
    lastGreetedDayByActorId: nextGreetedDayByActorId,
    lastGreetedMinuteByActorId: nextGreetedMinuteByActorId,
    quietSteps: 0,
    nextCooldownMinutes,
    pendingRipples: updatedRipples.filter((r) => r.expiresAtMinutes > currentMinutes),
  };
}

function deterministicScoreNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Evaluate whether the background Storyteller should wake the foreground AI Stage Director now,
 * and if so, pick the most fitting natural encounter archetype & concrete world fuel.
 */
export function evaluateStorytellerTrigger(params: {
  state: WorldStorytellerState;
  triggerMode: "room_enter" | "wait_idle" | "explicit_wait";
  currentSceneId: string;
  currentSceneTitle: string;
  currentMinutes: number;
  presentActors: StorytellerActorBrief[];
  reachablePlaces: StorytellerReachablePlace[];
  greetingInterval?: ProactiveGreetingInterval;
  /** Legacy preset kept for backward compatibility with older callers/saves. */
  greetingFrequency?: ProactiveGreetingFrequency;
  /** Legacy callers may still send these. They are not evidence the speaker knows something. */
  recentWorldRumors?: string[];
}): StorytellerTriggerPlan | null {
  const {
    state,
    triggerMode,
    currentSceneId,
    currentMinutes,
    presentActors,
    reachablePlaces,
  } = params;
  const interval = normalizeProactiveGreetingInterval(
    params.greetingInterval,
    params.greetingFrequency,
  );

  if (!interval.enabled) {
    return null;
  }

  const currentDay = getWorldDayNumberFromMinutes(currentMinutes);
  const canActorGreetNow = (actor: StorytellerActorBrief): boolean => {
    const greetedMinute =
      typeof state.lastGreetedMinuteByActorId?.[actor.id] === "number" &&
      Number.isFinite(state.lastGreetedMinuteByActorId[actor.id])
        ? state.lastGreetedMinuteByActorId[actor.id]
        : null;
    const contactMinute =
      typeof actor.lastContactMinutes === "number" &&
      Number.isFinite(actor.lastContactMinutes)
        ? actor.lastContactMinutes
        : null;
    const lastMinute =
      greetedMinute !== null && contactMinute !== null
        ? Math.max(greetedMinute, contactMinute)
        : greetedMinute ?? contactMinute;

    const greetedDay =
      typeof state.lastGreetedDayByActorId?.[actor.id] === "number" &&
      Number.isFinite(state.lastGreetedDayByActorId[actor.id])
        ? state.lastGreetedDayByActorId[actor.id]
        : null;

    if (interval.unit === "day") {
      const minuteDay =
        lastMinute !== null ? getWorldDayNumberFromMinutes(lastMinute) : null;
      const lastDay =
        greetedDay !== null && minuteDay !== null
          ? Math.max(greetedDay, minuteDay)
          : greetedDay ?? minuteDay;
      if (lastDay === null) return true;
      return currentDay - lastDay >= interval.value;
    }

    // minute / hour interval: compare exact elapsed in-world minutes for this specific character
    const neededMinutes = interval.value * (interval.unit === "hour" ? 60 : 1);
    const effectiveLastMinute =
      lastMinute !== null
        ? lastMinute
        : greetedDay !== null && greetedDay === currentDay && Number.isFinite(state.lastEventMinutes)
          ? state.lastEventMinutes
          : null;
    if (effectiveLastMinute === null) return true;
    return currentMinutes - effectiveLastMinute >= neededMinutes;
  };

  // Eligible speakers on stage (awake, physically here, not furious)
  const awakePresent = presentActors.filter(
    (a) => a.currentSceneId === currentSceneId && !a.isSleeping,
  );
  const nonFollowers = awakePresent.filter((a) => !a.isFollowing && a.moodState !== "angry");
  const followers = awakePresent.filter((a) => a.isFollowing && a.moodState !== "angry");
  const readyNonFollowers = nonFollowers.filter((a) => canActorGreetNow(a));

  // On room_enter / wait_idle, honor the player's exact per-character interval (no hidden cross-actor cooldown).
  // Explicit wait skips the cooldown, never the master switch.
  const eligibleLeads =
    triggerMode === "explicit_wait"
      ? nonFollowers.length > 0
        ? nonFollowers
        : followers.filter((f) => state.lastLeadCharacterIds.at(-1) !== f.id)
      : readyNonFollowers;

  if (eligibleLeads.length === 0) return null;

  // Pick lead actor: favor newly arrived & not-just-featured actors so cast feels alive.
  const scoredLeads = eligibleLeads.map((actor, idx) => {
    let score = 10;
    if (actor.justArrived) score += 8;
    if (!actor.isFollowing) score += 4;
    if (state.lastLeadCharacterIds.at(-1) === actor.id) score -= 7;
    if (state.lastLeadCharacterIds.slice(-2).includes(actor.id)) score -= 3;
    if (
      typeof actor.lastContactMinutes === "number" &&
      currentMinutes - actor.lastContactMinutes < 30
    ) {
      score -= 4;
    }
    score += deterministicScoreNoise(currentMinutes + idx * 17 + actor.name.length) * 3;
    return { actor, score };
  });
  scoredLeads.sort((a, b) => b.score - a.score);
  const lead = scoredLeads[0].actor;

  const coActors = awakePresent
    .filter((a) => a.id !== lead.id)
    .slice(0, 2);

  // Only a participant can bring up a previous encounter on their own initiative.
  const activeRipples = state.pendingRipples
    .filter((r) => r.expiresAtMinutes > currentMinutes && r.surfacedCount < 2 &&
      Array.isArray(r.actorNames) && r.actorNames.includes(lead.name))
    .sort((a, b) => {
      if (a.surfacedCount !== b.surfacedCount) return a.surfacedCount - b.surfacedCount;
      return b.createdAtMinutes - a.createdAtMinutes;
    });
  const featuredRipple = activeRipples[0] || null;

  // Reachable places suitable for an outing (1-4 hops away, preferably with life or distinct role)
  const goodOutingTargets = reachablePlaces
    .filter((p) => p.sceneId !== currentSceneId && p.hops >= 1 && p.hops <= 4)
    .sort((a, b) => {
      const aPop = a.presentActorNames.length > 0 ? 4 : 0;
      const bPop = b.presentActorNames.length > 0 ? 4 : 0;
      const aDist = Math.abs(2 - a.hops);
      const bDist = Math.abs(2 - b.hops);
      return bPop - aPop + (aDist - bDist);
    });
  const suggestedDestination = goodOutingTargets[0] || null;

  // Weighted diversity across the 4 RimWorld-style archetypes
  const weights: Record<StorytellerEventKind, number> = {
    local_encounter: 1.0,
    ensemble_vignette: coActors.length > 0 ? 1.25 : 0,
    cause_visit: featuredRipple ? 1.55 : 0.45,
    outing_invite:
      suggestedDestination &&
      !(lead.activeJobLabel && !lead.jobCompletedToday) &&
      !lead.isFollowing
        ? 0.95
        : 0,
  };

  // Anti-repeat decay so the same archetype does not fire twice in a row,
  // and outing_invite stays a true ~25% slice of world life instead of dominating.
  const lastKind = state.recentEventKinds.at(-1);
  if (lastKind && weights[lastKind] > 0) {
    weights[lastKind] *= 0.15;
  }
  if (state.recentEventKinds.slice(-2).includes("outing_invite")) {
    weights.outing_invite *= 0.35;
  }
  if (state.recentEventKinds.length >= 2) {
    const prev2 = state.recentEventKinds.slice(-2);
    if (prev2[0] === prev2[1] && weights[prev2[0]] > 0) {
      weights[prev2[0]] *= 0.1;
    }
  }

  // Deterministic weighted pick keyed by time + scene + cast
  const entries = (Object.entries(weights) as Array<[StorytellerEventKind, number]>).filter(
    ([, w]) => w > 0,
  );
  const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
  const roll =
    deterministicScoreNoise(
      currentMinutes * 3 + currentSceneId.length * 13 + state.recentEventKinds.length * 29,
    ) * totalWeight;
  let acc = 0;
  let chosenKind: StorytellerEventKind = entries[0][0];
  for (const [k, w] of entries) {
    acc += w;
    if (roll <= acc) {
      chosenKind = k;
      break;
    }
  }

  const directorSeed = buildDirectorSeedForArchetype({
    kind: chosenKind,
    lead,
    coActors,
    featuredRipple,
    suggestedDestination,
  });

  return {
    kind: chosenKind,
    leadActorId: lead.id,
    leadActorName: lead.name,
    coActorIds: coActors.map((c) => c.id),
    coActorNames: coActors.map((c) => c.name),
    directorSeed,
    featuredRipple: chosenKind === "cause_visit" ? featuredRipple : null,
    suggestedDestination: chosenKind === "outing_invite" ? suggestedDestination : null,
    reachablePlaces: reachablePlaces.slice(0, 8),
    triggerReason:
      triggerMode === "explicit_wait"
        ? "等待片刻后的自然动静"
        : lead.justArrived
          ? `${lead.name}刚好走到此处`
          : `你在现场碰上了${lead.name}`,
  };
}

export function buildAmbientWorldPulse(params: {
  currentSceneId: string;
  adjacentScenes: ReadonlyArray<{ id: string; title: string }>;
  allActors: ReadonlyArray<StorytellerActorBrief>;
}): string | null {
  const { currentSceneId, adjacentScenes, allActors } = params;
  const adjacentById = new Map(adjacentScenes.map((s) => [s.id, s.title]));
  const nearbyCounts = new Map<string, { title: string; names: string[] }>();

  for (const actor of allActors) {
    if (!actor.currentSceneId || actor.currentSceneId === currentSceneId || actor.isSleeping) continue;
    const title = adjacentById.get(actor.currentSceneId);
    if (!title) continue;
    const entry = nearbyCounts.get(actor.currentSceneId) || { title, names: [] };
    entry.names.push(actor.name);
    nearbyCounts.set(actor.currentSceneId, entry);
  }

  if (nearbyCounts.size === 0) return null;
  const sorted = [...nearbyCounts.values()]
    .sort((a, b) => b.names.length - a.names.length || a.title.localeCompare(b.title))
    .slice(0, 3);
  if (sorted.length === 1) {
    const top = sorted[0];
    return top.names.length >= 2
      ? `相邻的「${top.title}」那边隐约传来交谈声（${top.names.join("、")}）。`
      : `相邻的「${top.title}」方向有动静（${top.names[0]}在那边）。`;
  }
  const parts = sorted.map((entry) => `「${entry.title}」（${entry.names.join("、")}）`);
  return `附近几处有动静：${parts.join("；")}。`;
}

export function pickNearbyWandererForGentleArrival(params: {
  currentSceneId: string;
  isCurrentScenePrivate?: boolean;
  adjacentSceneIds: ReadonlyArray<string>;
  allActors: ReadonlyArray<StorytellerActorBrief>;
  currentMinutes: number;
}): StorytellerActorBrief | null {
  const { currentSceneId, isCurrentScenePrivate, adjacentSceneIds, allActors, currentMinutes } = params;
  if (isCurrentScenePrivate) return null;
  const adjSet = new Set(adjacentSceneIds);
  const candidates = allActors.filter(
    (a) =>
      a.currentSceneId &&
      a.currentSceneId !== currentSceneId &&
      adjSet.has(a.currentSceneId) &&
      !a.isSleeping &&
      !a.isFollowing &&
      a.moodState !== "angry" &&
      !(a.activeJobLabel && !a.jobCompletedToday),
  );
  if (candidates.length === 0) return null;
  const idx = Math.floor(deterministicScoreNoise(currentMinutes * 7 + candidates.length * 19) * candidates.length);
  return candidates[idx] || candidates[0];
}

function buildDirectorSeedForArchetype(params: {
  kind: StorytellerEventKind;
  lead: StorytellerActorBrief;
  coActors: StorytellerActorBrief[];
  featuredRipple: StorytellerRipple | null;
  suggestedDestination: StorytellerReachablePlace | null;
}): string {
  const { kind, lead, coActors, featuredRipple, suggestedDestination } = params;
  const busyPart =
    lead.activeJobLabel && !lead.jobCompletedToday
      ? `正忙着手头的「${lead.activeJobLabel}」`
      : lead.isInTransit && lead.destinationName
        ? `正往「${lead.destinationName}」赶路`
        : "此刻正待在这里";

  switch (kind) {
    case "ensemble_vignette": {
      const partnerNames = coActors.map((c) => c.name).join("、");
      return `【本轮现场起势 · 同场小插曲】${lead.name}（${busyPart}）和在场的${partnerNames}此刻同处一地。先让两人顺着各自脾气和眼下具体小事自然搭一两句，再把注意带到旁边的「你」身上——不必强行换地方，留出让「你」随时插嘴、帮腔、吐槽或走开的口子。`;
    }
    case "cause_visit": {
      const fuel = featuredRipple
        ? `刚发生不久的事：${featuredRipple.summary}`
        : `${lead.name}心里正惦记着一件具体的日常小事或麻烦`;
      return `【本轮现场起势 · 带着来意碰面】${lead.name}（${busyPart}）撞见「你」时，心里正好挂着这件事——${fuel}。按${lead.name}真实的脾气和与「你」的亲疏，自然决定是递句话、顺手拉人帮忙、打听一下、吐槽两句，还是借机躲一会儿清静，把接话和表态的空间留给「你」。`;
    }
    case "outing_invite": {
      const destText = suggestedDestination
        ? `附近真实可达的去处之一是「${suggestedDestination.title}」`
        : "附近有几个真实可达的去处";
      return `【本轮现场起势 · 顺路邀约（只是起头，绝不替对方答应）】${lead.name}（${busyPart}）原本有件顺手想办或想去看看的小事，见了「你」动了念头（${destText}，也可按性格挑列表里另一处顺路的真实地点）。自然聊两句再顺口提议，把去不去或改主意的决定权完全交给「你」，这一轮先留在原地等「你」回应。`;
    }
    case "local_encounter":
    default: {
      return `【本轮现场起势 · 原地日常碰面】${lead.name}（${busyPart}）在原地与「你」自然碰上。顺着人物此刻真实的兴致、手头事务或眼前的日常细节自然搭腔——留在原地轻松过日子、聊两句闲天或打趣就好，不必急着派跑腿活或强行换地图。`;
    }
  }
}
