import type {
  CharacterRoutineGravityRule,
  CharacterRoutineProfile,
  DialogueTimeTransitionDeparture,
  DialogueTimeTransitionNotice,
  DialogueTurnTimeTransition,
  SceneMapEdge,
  SceneSnapshot,
  WorldCharacterMovementState,
  WorldCharacterSchedule,
  WorldCharacterScheduleAction,
  WorldCharacterState,
} from "../types/game";
import { getHotspotWorldCharacterId, isFollowingPlayer } from "./worldCharacters";
import { activeHabits } from "../../shared/routineHabits";
import { isSoftScheduleMirror } from "./softSchedule";
import { describeWorldTimePhase } from "./worldRuntime";

export const CHARACTER_MOVEMENT_TICK_MINUTES = 10;
export const DEFAULT_FREE_MOVE_PROBABILITY = 0.15;

export type CharacterMovementReason = WorldCharacterMovementState["reason"];

export type CharacterMovementEvent = {
  characterId: string;
  characterName: string;
  kind: "departed" | "moved" | "arrived";
  reason: CharacterMovementReason;
  fromSceneId?: string | null;
  toSceneId?: string | null;
  destinationSceneId?: string | null;
  atTotalMinutes: number;
};

export interface CharacterActiveRoutineStatus {
  activeJob?: {
    activity: string;
    startMinute: number;
    endMinute: number;
    sceneId: string;
    locationName: string;
    atWorkplace: boolean;
  };
  activeGravity?: {
    activity: string;
    sceneId: string;
    locationName: string;
  };
  isInTransit: boolean;
  destinationSceneId?: string;
  destinationName?: string;
  movementReason?: CharacterMovementReason;
  isSleepingTime: boolean;
  /** True when today's fixed job was already helped to early completion. */
  jobCompletedToday?: boolean;
}

const TRANSIT_SCENE_PATTERN =
  /参道|小路|小道|山道|道路|街道|大路|大道|马路|步行街|长街|走廊|廊下|长廊|回廊|廊道|过道|连廊|甬道|通道|入口|门口|正门|桥|天桥|渡口|码头|路口|境界边缘|石阶|台阶|楼梯间|电梯厅|站台|月台|栈道|外缘|外围|街口|巷口|巷道|小巷|小径|竹径|林道|山路/;

const PRIVATE_ROOM_PATTERN =
  /卧室|寝室|寝房|睡房|卧房|卧铺|私室|闺房|闺阁|居室|起居间|私宅|私邸|私人房间|个人房间|私人公寓|宿舍|内室/;

const HOMEBODY_HINT_PATTERN =
  /宅|足不出户|闭门|深居|很少外出|不喜出门|常守在|看守|闭关|卧病|怕生/;

const SOCIAL_HINT_PATTERN =
  /爱串门|爱凑热闹|四处|到处|游逛|巡逻|采访|收集|热心|外向|爱玩|闲不住|常去|奔波|行商/;

const POSITIVE_RELATIONSHIP_PATTERN =
  /熟人|朋友|友人|好友|信任|亲近|熟识|喜欢|好感|同伴|搭档|信赖|恋|倾心|亲密|照顾|赏识/;

const HOSTILE_RELATIONSHIP_PATTERN = /敌对|厌恶|讨厌|反感|憎恨|仇视|警惕/;

function isOwnedByAnotherCharacter(
  characterId: string,
  sceneId: string,
  privateHomeOwners?: Map<string, Set<string>>,
): boolean {
  if (!privateHomeOwners) return false;
  const owners = privateHomeOwners.get(sceneId);
  return Boolean(owners && owners.size > 0 && !owners.has(characterId));
}

function collectSleepDestinationCandidates(
  character: WorldCharacterState,
  scenesById: Record<string, SceneSnapshot>,
  includeFollowRestore = false,
  privateHomeOwners?: Map<string, Set<string>>,
): string[] {
  const candidateIds: string[] = [];
  if (character.homeSceneId && scenesById[character.homeSceneId]) {
    candidateIds.push(character.homeSceneId);
  }
  for (const loc of character.activityLocations || []) {
    if (loc.sceneId && scenesById[loc.sceneId] && !candidateIds.includes(loc.sceneId)) {
      if (
        isPrivateBedroomScene(scenesById[loc.sceneId]) &&
        !isOwnedByAnotherCharacter(character.id, loc.sceneId, privateHomeOwners)
      ) {
        candidateIds.push(loc.sceneId);
      }
    }
  }
  if (includeFollowRestore) {
    const restoreId = character.followRestore?.currentSceneId;
    if (
      restoreId &&
      scenesById[restoreId] &&
      !candidateIds.includes(restoreId) &&
      !isOwnedByAnotherCharacter(character.id, restoreId, privateHomeOwners)
    ) {
      candidateIds.push(restoreId);
    }
    for (const loc of character.activityLocations || []) {
      if (
        loc.sceneId &&
        scenesById[loc.sceneId] &&
        !candidateIds.includes(loc.sceneId) &&
        !isOwnedByAnotherCharacter(character.id, loc.sceneId, privateHomeOwners)
      ) {
        candidateIds.push(loc.sceneId);
      }
    }
  }
  return candidateIds;
}

function resolveSleepDestinationSceneId(
  character: WorldCharacterState,
  scenesById: Record<string, SceneSnapshot>,
  sceneMapEdges: SceneMapEdge[],
  allowCrossLayerFallback = false,
  privateHomeOwners?: Map<string, Set<string>>,
): string | null {
  if (!character.currentSceneId) return null;
  const candidateIds = collectSleepDestinationCandidates(
    character,
    scenesById,
    allowCrossLayerFallback,
    privateHomeOwners,
  );
  for (const targetId of candidateIds) {
    if (targetId === character.currentSceneId) return targetId;
    const route = findSceneRoute(character.currentSceneId, targetId, sceneMapEdges);
    if (route.length > 1) return targetId;
  }
  if (allowCrossLayerFallback && candidateIds.length > 0) {
    return candidateIds.find((id) => id !== character.currentSceneId) || candidateIds[0];
  }
  return null;
}

function releaseFollowingForSleep(character: WorldCharacterState): WorldCharacterState {
  const restore = character.followRestore;
  const restoredMode =
    restore?.mobilityMode && restore.mobilityMode !== "following"
      ? restore.mobilityMode
      : "mobile";
  return {
    ...character,
    companion: false,
    mobilityMode: restoredMode,
    autoMove: restore?.autoMove ?? restoredMode === "mobile",
    followRestore: undefined,
    followPortrait: null,
  };
}

export function syncFollowingCharactersToScene(
  worldCharacters: Record<string, WorldCharacterState>,
  scene: Pick<SceneSnapshot, "id" | "locationKey"> | null | undefined,
): Record<string, WorldCharacterState> {
  if (!scene?.id) return worldCharacters;
  let changed = false;
  const next: Record<string, WorldCharacterState> = { ...worldCharacters };
  for (const [id, ch] of Object.entries(worldCharacters)) {
    if (!isFollowingPlayer(ch)) continue;
    const targetLocationKey = scene.locationKey || ch.currentLocationKey || null;
    if (ch.currentSceneId === scene.id && ch.currentLocationKey === targetLocationKey && ch.presence === "present") {
      continue;
    }
    next[id] = {
      ...ch,
      currentSceneId: scene.id,
      currentLocationKey: targetLocationKey,
      presence: "present",
    };
    changed = true;
  }
  return changed ? next : worldCharacters;
}

export function summarizeSceneMovementEventsForScene(
  events: CharacterMovementEvent[],
  sceneId: string | null | undefined,
): { enteredNames: string[]; leftNames: string[] } {
  if (!sceneId || !events?.length) return { enteredNames: [], leftNames: [] };
  const enteredNames: string[] = [];
  const leftNames: string[] = [];
  for (const ev of events) {
    if (ev.kind !== "moved" && ev.kind !== "arrived") continue;
    if (ev.toSceneId === sceneId && ev.fromSceneId !== sceneId) {
      if (!enteredNames.includes(ev.characterName)) enteredNames.push(ev.characterName);
    } else if (ev.fromSceneId === sceneId && ev.toSceneId && ev.toSceneId !== sceneId) {
      if (!leftNames.includes(ev.characterName)) leftNames.push(ev.characterName);
    }
  }
  return { enteredNames, leftNames };
}

function canPlayerTagAlongWithDeparture(
  character: WorldCharacterState,
  reason: CharacterMovementReason,
  destinationScene: SceneSnapshot | undefined,
): boolean {
  if (reason === "sleep") return false;
  if (isPrivateBedroomScene(destinationScene)) return false;
  if (character.moodState === "annoyed" || character.moodState === "angry") return false;
  const rel = String(character.relationship || "").trim();
  if (rel && HOSTILE_RELATIONSHIP_PATTERN.test(rel)) return false;
  if (Number.isFinite(character.relationshipValue) && Number(character.relationshipValue) < -10) {
    return false;
  }
  return true;
}

function stableNumber(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function stableUnit(value: string) {
  return stableNumber(value) / 0xffffffff;
}

export function formatMinuteOfDay(minute: number): string {
  const safe = ((Math.floor(Number(minute) || 0) % 1440) + 1440) % 1440;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function isTransitPassThroughScene(scene: SceneSnapshot | null | undefined): boolean {
  if (!scene) return false;
  const title = String(scene.title || "").trim();
  const key = String(scene.locationKey || "").trim();
  return TRANSIT_SCENE_PATTERN.test(title) || TRANSIT_SCENE_PATTERN.test(key);
}

export function isPrivateBedroomScene(scene: SceneSnapshot | null | undefined): boolean {
  if (!scene) return false;
  if (isTransitPassThroughScene(scene)) return false;
  const title = String(scene.title || "").trim();
  const key = String(scene.locationKey || "").trim();
  return PRIVATE_ROOM_PATTERN.test(title) || PRIVATE_ROOM_PATTERN.test(key);
}

function hasPositivePlayerAttitude(character: WorldCharacterState): boolean {
  if (Number(character.relationshipValue) >= 20) return true;
  const rel = String(character.relationship || "").trim();
  if (rel && POSITIVE_RELATIONSHIP_PATTERN.test(rel)) return true;
  return false;
}

function blockContainsMinute(
  block: Pick<WorldCharacterSchedule["blocks"][number], "startMinute" | "endMinute">,
  minute: number,
) {
  if (block.startMinute === block.endMinute) return false;
  return block.startMinute < block.endMinute
    ? minute >= block.startMinute && minute < block.endMinute
    : minute >= block.startMinute || minute < block.endMinute;
}

function resolveRuleSceneId(
  rule: CharacterRoutineGravityRule,
  scenesById: Record<string, SceneSnapshot>,
): string | null {
  if (rule.sceneId && scenesById[rule.sceneId]) return rule.sceneId;
  if (rule.locationId) {
    const byPreset = Object.values(scenesById).find(
      (scene) => String(scene.state?.flags?.presetLocationId || "") === rule.locationId,
    );
    if (byPreset) return byPreset.id;
  }
  if (rule.locationName) {
    const target = rule.locationName.trim();
    const byName = Object.values(scenesById).find(
      (scene) => scene.title?.trim() === target || scene.locationKey?.trim() === target,
    );
    if (byName) return byName.id;
  }
  return null;
}

export function resolveEffectiveRoutineProfile(
  character: WorldCharacterState,
  scenesById: Record<string, SceneSnapshot>,
): Required<Pick<CharacterRoutineProfile, "activeStartMinute" | "activeEndMinute" | "visitTendency">> &
  Pick<CharacterRoutineProfile, "preferredSceneIds" | "avoidSceneIds" | "companionCharacterIds" | "rules"> {
  const explicit = character.routineProfile || {};
  const settingBlob = [
    character.characterSetting,
    character.personality,
    character.role,
    character.identity,
    character.dossierNotes,
  ]
    .filter(Boolean)
    .join(" ");

  const inferredTendency: "homebody" | "balanced" | "social" =
    explicit.visitTendency ||
    (HOMEBODY_HINT_PATTERN.test(settingBlob)
      ? "homebody"
      : SOCIAL_HINT_PATTERN.test(settingBlob) || (character.activityLocations?.length || 0) >= 6
        ? "social"
        : "balanced");

  const preferredSet = new Set<string>(explicit.preferredSceneIds || []);
  if (preferredSet.size === 0) {
    if (character.homeSceneId && scenesById[character.homeSceneId]) {
      preferredSet.add(character.homeSceneId);
    }
    const topLocations = [...(character.activityLocations || [])]
      .filter((loc) => loc.sceneId && scenesById[loc.sceneId])
      .sort((a, b) => (Number(b.weight) || 0) - (Number(a.weight) || 0))
      .slice(0, 2);
    for (const loc of topLocations) {
      if (loc.sceneId) preferredSet.add(loc.sceneId);
    }
  }

  return {
    activeStartMinute:
      Number.isFinite(explicit.activeStartMinute) ? Number(explicit.activeStartMinute) : 6 * 60,
    activeEndMinute:
      Number.isFinite(explicit.activeEndMinute) ? Number(explicit.activeEndMinute) : 23 * 60,
    visitTendency: inferredTendency,
    preferredSceneIds: Array.from(preferredSet),
    avoidSceneIds: explicit.avoidSceneIds || [],
    companionCharacterIds: explicit.companionCharacterIds || [],
    rules: explicit.rules || [],
  };
}

function chooseBlockAction(
  characterId: string,
  schedule: WorldCharacterSchedule,
  block: WorldCharacterSchedule["blocks"][number],
  occurrenceDay: number,
) {
  const occurrenceKey = `${schedule.regionId}:${characterId}:${block.id}:${occurrenceDay}`;
  const totalWeight = block.candidates.reduce(
    (sum, candidate) => sum + Math.max(1, candidate.weight),
    0,
  );
  let roll = stableNumber(occurrenceKey) % Math.max(1, totalWeight);
  let actionId = block.candidates[0]?.actionId || "";
  for (const candidate of block.candidates) {
    const weight = Math.max(1, candidate.weight);
    if (roll < weight) {
      actionId = candidate.actionId;
      break;
    }
    roll -= weight;
  }
  return schedule.actions.find((action) => action.id === actionId) || null;
}

function occurrenceStartTotalMinutes(
  block: WorldCharacterSchedule["blocks"][number],
  occurrenceDay: number,
) {
  return occurrenceDay * 1440 + block.startMinute;
}

function currentScheduleTarget(character: WorldCharacterState, totalMinutes: number) {
  const schedule = character.schedule;
  if (schedule?.version !== 1 || !schedule.actions.length || !schedule.blocks.length) return null;
  const day = Math.floor(totalMinutes / 1440);
  const minute = ((totalMinutes % 1440) + 1440) % 1440;
  const block = schedule.blocks.find(candidate => blockContainsMinute(candidate, minute) && !isSoftScheduleMirror(character, candidate));
  if (!block) return null;
  const occurrenceDay = block.startMinute > block.endMinute && minute < block.endMinute
    ? day - 1
    : day;
  const action = chooseBlockAction(character.id, schedule, block, occurrenceDay);
  if (!action) return null;
  return {
    action,
    block,
    startTotalMinutes: occurrenceStartTotalMinutes(block, occurrenceDay),
  };
}

function upcomingScheduleTargets(character: WorldCharacterState, totalMinutes: number) {
  const schedule = character.schedule;
  if (schedule?.version !== 1 || !schedule.actions.length || !schedule.blocks.length) return [];
  const currentDay = Math.floor(totalMinutes / 1440);
  return [currentDay, currentDay + 1]
    .flatMap((day) => schedule.blocks.map((block) => {
      if (isSoftScheduleMirror(character, block)) return null;
      const action = chooseBlockAction(character.id, schedule, block, day);
      return action
        ? {
            action,
            block,
            startTotalMinutes: occurrenceStartTotalMinutes(block, day),
          }
        : null;
    }))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .filter((item) => item.startTotalMinutes >= totalMinutes)
    .sort((a, b) => a.startTotalMinutes - b.startTotalMinutes);
}

function activeRoutineRule(
  character: WorldCharacterState,
  totalMinutes: number,
  scenesById: Record<string, SceneSnapshot>,
): { rule: CharacterRoutineGravityRule; sceneId: string; learned?: boolean } | null {
  const rules = character.routineProfile?.rules || [];
  if (!rules.length && !character.learnedHabits?.length) return null;
  const minute = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const currentDay = Math.floor(Math.max(0, totalMinutes) / 1440) + 1;
  const jobCompletedToday = Boolean(character.workCompletedDay && character.workCompletedDay === currentDay);
  // 1) Fixed job rules always take strict priority over soft gravity rules (unless already finished early today).
  if (!jobCompletedToday) {
    for (const rule of rules) {
      if (rule.kind !== "job") continue;
      if (!blockContainsMinute(rule, minute)) continue;
      const sceneId = resolveRuleSceneId(rule, scenesById);
      if (!sceneId) continue;
      return { rule, sceneId };
    }
  }
  // Only a free window can pick up a learned preference. Static jobs always win.
  const habits = activeHabits(character.learnedHabits, totalMinutes);
  for (const h of habits) {
    const scene = scenesById[h.sceneId];
    if (h.direction !== "visit" || character.mobilityMode !== "mobile" || !scene ||
        character.routineProfile?.avoidSceneIds?.includes(h.sceneId) ||
        !character.activityLocations?.some(l => l.sceneId === h.sceneId) ||
        (isPrivateBedroomScene(scene) && h.sceneId !== character.homeSceneId)) continue;
    return { sceneId: h.sceneId, learned: true, rule: { id: `learned_${h.sceneId}`, kind: "gravity", sceneId: h.sceneId,
      startMinute: h.minute, endMinute: (h.minute + 120) % 1440, activity: character.schedule?.actions.find(a => a.sceneId === h.sceneId)?.stateLabel || "顺路来看看" } };
  }
  // 2) Among overlapping soft gravity rules, rotate deterministically by hour block so characters visit all their spots.
  const matchingGravity: Array<{ rule: CharacterRoutineGravityRule; sceneId: string }> = [];
  for (const rule of rules) {
    if (rule.kind === "job") continue;
    if (!blockContainsMinute(rule, minute)) continue;
    const sceneId = resolveRuleSceneId(rule, scenesById);
    if (!sceneId) continue;
    if (!habits.some(h => h.direction === "avoid" && h.sceneId === sceneId)) matchingGravity.push({ rule, sceneId });
  }
  if (!matchingGravity.length) return null;
  if (matchingGravity.length === 1) return matchingGravity[0];
  const hourBucket = Math.floor(Math.max(0, totalMinutes) / 60);
  const pickIdx = stableNumber(`${character.id}:gravity_hour:${hourBucket}`) % matchingGravity.length;
  return matchingGravity[pickIdx] || matchingGravity[0];
}

/** Normal awake gaps only. A completed job today does not erase tomorrow's shift. */
export function routineFreeWindows(character: WorldCharacterState, scenes: Record<string, SceneSnapshot>) {
  if (character.mobilityMode !== "mobile") return [];
  const profile = resolveEffectiveRoutineProfile(character, scenes);
  const shifts = [
    ...(profile.rules || []).filter(r => r.kind === "job" && resolveRuleSceneId(r, scenes)),
    ...(character.schedule?.blocks || []).filter(b => b.candidates.length && !isSoftScheduleMirror(character, b)),
  ];
  const awake = { startMinute: profile.activeStartMinute, endMinute: profile.activeEndMinute };
  const times = Array.from(new Set([0, 1440, ...[awake, ...shifts].flatMap(b => [b.startMinute, b.endMinute])]))
    .filter(t => Number.isFinite(t) && t >= 0 && t <= 1440).sort((a, b) => a - b);
  return times.slice(0, -1).flatMap((start, i) => {
    if ((awake.startMinute !== awake.endMinute && !blockContainsMinute(awake, start)) ||
        shifts.some(b => blockContainsMinute(b, start))) return [];
    return [{ start, end: times[i + 1] }];
  });
}

export function getCharacterActiveRoutineStatus(
  character: WorldCharacterState | null | undefined,
  totalMinutes: number,
  scenesById: Record<string, SceneSnapshot>,
): CharacterActiveRoutineStatus {
  if (!character) {
    return { isInTransit: false, isSleepingTime: false };
  }
  const minute = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const profile = resolveEffectiveRoutineProfile(character, scenesById);
  const isAwake = blockContainsMinute(
    { startMinute: profile.activeStartMinute, endMinute: profile.activeEndMinute },
    minute,
  );
  const isSleepingTime = profile.activeStartMinute !== profile.activeEndMinute && !isAwake;

  let activeJob: CharacterActiveRoutineStatus["activeJob"];
  let activeGravity: CharacterActiveRoutineStatus["activeGravity"];

  const ruleHit = activeRoutineRule(character, totalMinutes, scenesById);
  if (ruleHit) {
    const locationName =
      scenesById[ruleHit.sceneId]?.title || ruleHit.rule.locationName || ruleHit.sceneId;
    if (ruleHit.rule.kind === "job") {
      activeJob = {
        activity: ruleHit.rule.activity,
        startMinute: ruleHit.rule.startMinute,
        endMinute: ruleHit.rule.endMinute,
        sceneId: ruleHit.sceneId,
        locationName,
        atWorkplace: character.currentSceneId === ruleHit.sceneId,
      };
    } else if (character.currentSceneId === ruleHit.sceneId ||
        character.movement?.destinationSceneId === ruleHit.sceneId ||
        !openChoices(character, totalMinutes).some(c => c.sceneId === ruleHit.sceneId)) {
      activeGravity = {
        activity: ruleHit.rule.activity,
        sceneId: ruleHit.sceneId,
        locationName,
      };
    }
  }

  const currentDay = Math.floor(Math.max(0, totalMinutes) / 1440) + 1;
  const jobCompletedToday = Boolean(character.workCompletedDay && character.workCompletedDay === currentDay);

  if (!activeJob && !jobCompletedToday) {
    const sched = currentScheduleTarget(character, totalMinutes);
    if (sched) {
      const locationName =
        scenesById[sched.action.sceneId]?.title || sched.action.locationKey || sched.action.sceneId;
      activeJob = {
        activity: sched.action.stateLabel || "固定事务",
        startMinute: sched.block.startMinute,
        endMinute: sched.block.endMinute,
        sceneId: sched.action.sceneId,
        locationName,
        atWorkplace: character.currentSceneId === sched.action.sceneId,
      };
    }
  }

  const destId = character.movement?.destinationSceneId;
  const isInTransit = Boolean(destId && destId !== character.currentSceneId);
  const destinationName = destId ? scenesById[destId]?.title || character.movement?.destinationLocationKey || undefined : undefined;

  return {
    activeJob,
    activeGravity: activeJob || isSleepingTime ? undefined : activeGravity,
    isInTransit,
    destinationSceneId: destId || undefined,
    destinationName,
    movementReason: character.movement?.reason,
    isSleepingTime,
    jobCompletedToday: jobCompletedToday || undefined,
  };
}

export function findSceneRoute(
  fromSceneId: string | null | undefined,
  toSceneId: string | null | undefined,
  edges: SceneMapEdge[],
) {
  if (!fromSceneId || !toSceneId) return [];
  if (fromSceneId === toSceneId) return [fromSceneId];
  const neighbors = new Map<string, string[]>();
  for (const edge of edges || []) {
    const from = String(edge.fromSceneId || "");
    const to = String(edge.toSceneId || "");
    if (!from || !to) continue;
    neighbors.set(from, [...(neighbors.get(from) || []), to]);
    neighbors.set(to, [...(neighbors.get(to) || []), from]);
  }
  const queue = [fromSceneId];
  const previous = new Map<string, string | null>([[fromSceneId, null]]);
  while (queue.length) {
    const current = queue.shift()!;
    for (const next of neighbors.get(current) || []) {
      if (previous.has(next)) continue;
      previous.set(next, current);
      if (next === toSceneId) {
        const route = [toSceneId];
        let cursor: string | null = current;
        while (cursor) {
          route.unshift(cursor);
          cursor = previous.get(cursor) || null;
        }
        return route;
      }
      queue.push(next);
    }
  }
  return [];
}

function buildNeighborMap(edges: SceneMapEdge[]): Map<string, string[]> {
  const neighbors = new Map<string, string[]>();
  for (const edge of edges || []) {
    const from = String(edge.fromSceneId || "");
    const to = String(edge.toSceneId || "");
    if (!from || !to) continue;
    const fromList = neighbors.get(from) || [];
    if (!fromList.includes(to)) fromList.push(to);
    neighbors.set(from, fromList);
    const toList = neighbors.get(to) || [];
    if (!toList.includes(from)) toList.push(from);
    neighbors.set(to, toList);
  }
  return neighbors;
}

function isSceneForbiddenForCharacter(
  character: WorldCharacterState,
  sceneId: string,
  scenesById: Record<string, SceneSnapshot>,
  avoidSet: Set<string>,
  privateHomeOwners: Map<string, Set<string>>,
): boolean {
  if (avoidSet.has(sceneId)) return true;
  if (character.homeSceneId === sceneId) return false;
  if ((character.activityLocations || []).some((loc) => loc.sceneId === sceneId)) return false;
  if ((character.routineProfile?.preferredSceneIds || []).includes(sceneId)) return false;
  const scene = scenesById[sceneId];
  if (!scene) return true;
  if (isPrivateBedroomScene(scene)) {
    const owners = privateHomeOwners.get(sceneId);
    if (owners && owners.size > 0 && !owners.has(character.id)) return true;
  }
  return false;
}

// Only activity locations get a day stamp; moving through a corridor doesn't
// grow the save. Old saves start neutral rather than treating every trip as overdue.
function visitDaysAfterStep(character: WorldCharacterState, next: string, minute: number) {
  const day = Math.floor(minute / 1440);
  const days = character.activityVisitDays || {};
  const locations = character.activityLocations || [];
  if (!locations.some(l => l.sceneId && (l.sceneId === character.currentSceneId || l.sceneId === next) && days[l.sceneId] !== day)) {
    return character.activityVisitDays;
  }
  const updated: Record<string, number> = {};
  for (const { sceneId } of locations) {
    if (!sceneId) continue;
    if (sceneId === character.currentSceneId || sceneId === next) updated[sceneId] = day;
    else if (Number.isFinite(days[sceneId])) updated[sceneId] = days[sceneId];
  }
  return updated;
}

function pickActivityDestination(
  character: WorldCharacterState,
  scenesById: Record<string, SceneSnapshot>,
  roll: number,
  avoidSet: Set<string>,
  preferredSet: Set<string>,
  privateHomeOwners: Map<string, Set<string>>,
  tick: number,
  makeRoom: boolean,
) {
  const day = Math.floor(tick / 1440);
  const candidates = (character.activityLocations || [])
    .map((location) => {
      const sid = String(location.sceneId || "");
      const baseWeight = Math.max(1, Math.round(Number(location.weight) || 1));
      const scene = scenesById[sid];
      const inactiveDays = day - (character.activityVisitDays?.[sid] ?? 0);
      const revisit = sid === character.currentSceneId || !character.activityVisitDays
        ? 1 : 1 + Math.min(2, Math.max(0, inactiveDays - 3) / 4);
      let mult = revisit;
      if (preferredSet.has(sid)) mult *= 1.35;
      // 过道/参道这类低停留点不作为长时间驻留终点（降权），但路过时会经过
      if (scene && isTransitPassThroughScene(scene) && sid !== character.homeSceneId) mult *= 0.45;
      return {
        ...location,
        sceneId: sid,
        revisit,
        weight: Math.max(1, Math.round(baseWeight * mult)),
      };
    })
    .filter((location) =>
      location.sceneId &&
      Boolean(scenesById[location.sceneId]) &&
      (!makeRoom || location.sceneId !== character.currentSceneId) &&
      !isSceneForbiddenForCharacter(character, location.sceneId, scenesById, avoidSet, privateHomeOwners),
    );
  if (!candidates.length) return null;
  const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0);
  let cursor = Math.max(0, Math.min(0.999999, roll)) * total;
  for (const candidate of candidates) {
    if (cursor < candidate.weight) {
      return candidate.sceneId === character.currentSceneId ? null : candidate;
    }
    cursor -= candidate.weight;
  }
  return candidates.at(-1) || null;
}

function sceneStateForCharacter(
  characterId: string,
  scene: SceneSnapshot | undefined,
  preferredAction?: WorldCharacterScheduleAction | null,
) {
  if (!scene) return { stateId: null, stateLabel: null };
  const matching = (scene.hotspots || []).filter((hotspot) =>
    hotspot.type === "visual_patch" &&
    getHotspotWorldCharacterId(hotspot) === characterId &&
    Boolean(hotspot.characterStateId),
  );
  const selected = matching.find((hotspot) =>
    preferredAction?.stateId && hotspot.characterStateId === preferredAction.stateId,
  ) || matching[0];
  return {
    stateId: selected?.characterStateId || preferredAction?.stateId || null,
    stateLabel: preferredAction?.stateLabel || selected?.label || null,
  };
}

function scheduleTravelTarget(
  character: WorldCharacterState,
  totalMinutes: number,
  edges: SceneMapEdge[],
) {
  const active = currentScheduleTarget(character, totalMinutes);
  const candidates = active ? [active] : upcomingScheduleTargets(character, totalMinutes);
  for (const candidate of candidates) {
    const route = findSceneRoute(character.currentSceneId, candidate.action.sceneId, edges);
    if (!route.length) continue;
    const travelMinutes = Math.max(0, route.length - 1) * CHARACTER_MOVEMENT_TICK_MINUTES;
    const departureAt = candidate.startTotalMinutes - travelMinutes;
    if (active || totalMinutes >= departureAt) {
      return { ...candidate, route, departureAt };
    }
  }
  return null;
}

export function moveOneStep(params: {
  character: WorldCharacterState;
  scenesById: Record<string, SceneSnapshot>;
  atTotalMinutes: number;
  events: CharacterMovementEvent[];
}) {
  const movement = params.character.movement;
  if (!movement?.routeSceneIds.length) return params.character;
  const fromSceneId = params.character.currentSceneId;
  const remaining = [...movement.routeSceneIds];
  if (remaining[0] === fromSceneId) remaining.shift();
  const nextSceneId = remaining.shift();
  if (!nextSceneId) {
    return { ...params.character, movement: null };
  }
  const arrived = nextSceneId === movement.destinationSceneId || remaining.length === 0;
  const preferredAction = movement.scheduledActionId
    ? params.character.schedule?.actions.find((action) => action.id === movement.scheduledActionId)
    : null;
  const state = sceneStateForCharacter(params.character.id, params.scenesById[nextSceneId], preferredAction);
  params.events.push({
    characterId: params.character.id,
    characterName: params.character.name,
    kind: arrived ? "arrived" : "moved",
    reason: movement.reason,
    fromSceneId,
    toSceneId: nextSceneId,
    destinationSceneId: movement.destinationSceneId,
    atTotalMinutes: params.atTotalMinutes,
  });
  return {
    ...params.character,
    ...(params.character.outing ? { outing: {
      ...params.character.outing,
      trail: [...params.character.outing.trail, nextSceneId].slice(-8),
    }} : {}),
    sceneIslandSuppressed: undefined,
    activityVisitDays: visitDaysAfterStep(params.character, nextSceneId, params.atTotalMinutes),
    currentSceneId: nextSceneId,
    currentLocationKey: params.scenesById[nextSceneId]?.locationKey || movement.destinationLocationKey || null,
    currentStateId: state.stateId,
    currentStateLabel: state.stateLabel,
    presence: "present" as const,
    movement: arrived
      ? null
      : {
          ...movement,
          routeSceneIds: remaining,
          lastProcessedAtTotalMinutes: params.atTotalMinutes,
        },
    lastPresenceMoveTick: params.atTotalMinutes,
    updatedAt: Date.now(),
  };
}

// A visit is a choice, not a ten-minute retry loop. Keep only open windows;
// a cross-midnight window has one expiry even across sleep/save boundaries.
function openChoices(character: WorldCharacterState, tick: number) {
  return (character.routineChoices || []).filter(c => c.until > tick && c.until <= tick + 1440);
}

function settlingIn(c: WorldCharacterState, tick: number, scene?: SceneSnapshot) {
  const elapsed = tick - (c.lastPresenceMoveTick ?? -Infinity);
  return elapsed >= 0 && elapsed < 40 && !isTransitPassThroughScene(scene);
}

export function advanceCharactersForTime(params: {
  worldCharacters: Record<string, WorldCharacterState>;
  scenesById: Record<string, SceneSnapshot>;
  sceneMapEdges: SceneMapEdge[];
  fromTotalMinutes: number;
  toTotalMinutes: number;
  playerSceneId?: string;
  activeDialogueCharacterIds?: Iterable<string>;
  pinnedCharacterIds?: Iterable<string>;
  freeMoveProbability?: number;
  random?: (characterId: string, totalMinutes: number, purpose: string) => number;
}) {
  const from = Math.max(0, Math.floor(Number(params.fromTotalMinutes) || 0));
  const to = Math.max(from, Math.floor(Number(params.toTotalMinutes) || from));
  if (to - from < CHARACTER_MOVEMENT_TICK_MINUTES) {
    return { worldCharacters: params.worldCharacters, events: [] as CharacterMovementEvent[], changed: false };
  }
  const activeDialogueIds = new Set(params.activeDialogueCharacterIds || []);
  const pinnedIds = new Set(params.pinnedCharacterIds || []);
  const baseProbability = Math.max(0, Math.min(1, Number(params.freeMoveProbability ?? DEFAULT_FREE_MOVE_PROBABILITY)));
  const random = params.random || ((characterId: string, totalMinutes: number, purpose: string) =>
    stableUnit(`${characterId}:${totalMinutes}:${purpose}`));
  const events: CharacterMovementEvent[] = [];
  let worldCharacters = { ...params.worldCharacters };
  let changed = false;

  const neighborMap = buildNeighborMap(params.sceneMapEdges);
  const privateHomeOwners = new Map<string, Set<string>>();
  for (const [id, ch] of Object.entries(worldCharacters)) {
    if (ch.homeSceneId && isPrivateBedroomScene(params.scenesById[ch.homeSceneId])) {
      const owners = privateHomeOwners.get(ch.homeSceneId) || new Set<string>();
      owners.add(id);
      privateHomeOwners.set(ch.homeSceneId, owners);
    }
  }

  for (
    let tick = from + CHARACTER_MOVEMENT_TICK_MINUTES;
    tick <= to;
    tick += CHARACTER_MOVEMENT_TICK_MINUTES
  ) {
    // 联动结伴队列：当某角色启动行程移动时，同场景空闲搭档（双向声明均可）可一起同行
    const companionFollowRoutes = new Map<
      string,
      { fromSceneId: string; destinationSceneId: string; route: string[]; reason: CharacterMovementReason }
    >();
    const departedRoutesByMover = new Map<
      string,
      { fromSceneId: string; destinationSceneId: string; route: string[]; reason: CharacterMovementReason }
    >();

    for (const [characterId, rawOriginal] of Object.entries(worldCharacters)) {
      // Self-heal characters whose currentSceneId was cleared in legacy saves (e.g. before persistent routine presence)
      const fallbackHomeSceneId =
        !rawOriginal.currentSceneId && rawOriginal.homeSceneId && params.scenesById[rawOriginal.homeSceneId]
          ? rawOriginal.homeSceneId
          : !rawOriginal.currentSceneId
            ? (rawOriginal.activityLocations || []).find((loc) => loc.sceneId && params.scenesById[loc.sceneId])?.sceneId || null
            : null;
      const original: WorldCharacterState = fallbackHomeSceneId
        ? {
            ...rawOriginal,
            currentSceneId: fallbackHomeSceneId,
            currentLocationKey:
              params.scenesById[fallbackHomeSceneId]?.locationKey || rawOriginal.currentLocationKey || null,
            presence: "present",
          }
        : rawOriginal;
      if (!original.currentSceneId) {
        continue;
      }
      if (fallbackHomeSceneId) {
        worldCharacters[characterId] = original;
        changed = true;
      }
      // 正在进行活世界事件的角色原地锁定，绝不漂走
      if (pinnedIds.has(characterId)) continue;

      const wasFollowing = isFollowingPlayer(original);
      const profile = resolveEffectiveRoutineProfile(original, params.scenesById);
      const routineStatusAtTick = getCharacterActiveRoutineStatus(original, tick, params.scenesById);

      // 0) eraTW 起床就寝処理（SLEEP.ERB）：到了就寝时间（超过活跃时段）自动告辞返回住处休息，同行也会温柔散场（含跨层无直连边回退）
      if (routineStatusAtTick.isSleepingTime) {
        const sleepSceneId = resolveSleepDestinationSceneId(
          original,
          params.scenesById,
          params.sceneMapEdges,
          wasFollowing,
          privateHomeOwners,
        );
        if (sleepSceneId && sleepSceneId !== original.currentSceneId) {
          const mappedRoute = findSceneRoute(original.currentSceneId, sleepSceneId, params.sceneMapEdges);
          const sleepRoute =
            mappedRoute.length > 1
              ? mappedRoute
              : wasFollowing
                ? [original.currentSceneId, sleepSceneId]
                : [];
          if (sleepRoute.length > 1) {
            let sleepingChar: WorldCharacterState = wasFollowing
              ? releaseFollowingForSleep(original)
              : original;
            const shouldReplaceMovement =
              sleepingChar.movement?.reason !== "sleep" ||
              sleepingChar.movement.destinationSceneId !== sleepSceneId;
            if (shouldReplaceMovement) {
              events.push({
                characterId,
                characterName: sleepingChar.name,
                kind: "departed",
                reason: "sleep",
                fromSceneId: sleepingChar.currentSceneId,
                toSceneId: sleepSceneId,
                destinationSceneId: sleepSceneId,
                atTotalMinutes: tick,
              });
              sleepingChar = {
                ...sleepingChar,
                movement: {
                  destinationSceneId: sleepSceneId,
                  destinationLocationKey: params.scenesById[sleepSceneId]?.locationKey || null,
                  routeSceneIds: sleepRoute,
                  reason: "sleep",
                  startedAtTotalMinutes: tick,
                  lastProcessedAtTotalMinutes: tick - CHARACTER_MOVEMENT_TICK_MINUTES,
                },
              };
            }
            sleepingChar = moveOneStep({
              character: sleepingChar,
              scenesById: params.scenesById,
              atTotalMinutes: tick,
              events,
            });
            worldCharacters[characterId] = sleepingChar;
            changed = true;
            continue;
          }
        }
        // 已在住处休息（或同住处就寝），解除同行并停止游荡
        if (wasFollowing || original.movement) {
          const restedChar = wasFollowing ? releaseFollowingForSleep(original) : original;
          worldCharacters[characterId] = { ...restedChar, movement: null };
          changed = true;
        }
        continue;
      }

      if (wasFollowing) continue;
      if (original.mobilityMode === "fixed" && !original.schedule && !(original.routineProfile?.rules?.length)) {
        continue;
      }

      let character = original;
      const interactionFreezesOrdinaryMovement = activeDialogueIds.has(characterId);
      const avoidSet = new Set<string>(profile.avoidSceneIds || []);
      for (const h of activeHabits(character.learnedHabits, tick)) {
        if (h.direction === "avoid") avoidSet.add(h.sceneId);
      }
      const preferredSet = new Set<string>(profile.preferredSceneIds || []);

      // 1) Formal schedule priority (existing schedule.blocks; skipped if today's job was finished early)
      const tickDay = Math.floor(Math.max(0, tick) / 1440) + 1;
      const tickJobCompletedToday = Boolean(character.workCompletedDay && character.workCompletedDay === tickDay);
      const scheduleTarget = tickJobCompletedToday
        ? null
        : scheduleTravelTarget(character, tick, params.sceneMapEdges);
      const scheduleHasPriority = Boolean(
        scheduleTarget && character.currentSceneId !== scheduleTarget.action.sceneId,
      );

      // 2) eraTW routineProfile job / gravity rules
      const ruleHit = !scheduleTarget ? activeRoutineRule(character, tick, params.scenesById) : null;
      const isActiveJobRule = Boolean(ruleHit && ruleHit.rule.kind === "job");
      const isAtJobWorkplace = Boolean(
        (scheduleTarget && character.currentSceneId === scheduleTarget.action.sceneId) ||
        (isActiveJobRule && ruleHit && character.currentSceneId === ruleHit.sceneId),
      );

      let choseVisit = false;
      const choices = openChoices(character, tick);
      if (ruleHit && !isActiveJobRule && !interactionFreezesOrdinaryMovement && !character.movement &&
          !choices.some(c => c.sceneId === ruleHit.sceneId)) {
        const { sceneId, rule } = ruleHit;
        const remaining = (rule.endMinute - tick % 1440 + 1440) % 1440 || 1440;
        choices.push({ sceneId, until: tick + remaining });
        character = { ...character, routineChoices: choices };
        const chance = ruleHit.learned ? 0.85 : profile.visitTendency === "homebody" ? 0.55 : 0.7;
        choseVisit = !avoidSet.has(sceneId) && random(characterId, tick, "gravity") < chance;
      }
      // A rejected or already visited place is not a free-roam fallback. This
      // excludes destinations, never a necessary intermediate step on a route.
      const roamExclusions = new Set(avoidSet);
      for (const c of choices) roamExclusions.add(c.sceneId);

      if (scheduleHasPriority && scheduleTarget) {
        const shouldReplaceMovement =
          character.movement?.reason !== "schedule" ||
          character.movement.destinationSceneId !== scheduleTarget.action.sceneId;
        if (shouldReplaceMovement) {
          events.push({
            characterId,
            characterName: character.name,
            kind: "departed",
            reason: "schedule",
            fromSceneId: character.currentSceneId,
            toSceneId: scheduleTarget.action.sceneId,
            destinationSceneId: scheduleTarget.action.sceneId,
            atTotalMinutes: tick,
          });
          character = {
            ...character,
            movement: {
              destinationSceneId: scheduleTarget.action.sceneId,
              destinationLocationKey: scheduleTarget.action.locationKey,
              routeSceneIds: scheduleTarget.route,
              reason: "schedule",
              scheduledActionId: scheduleTarget.action.id,
              startedAtTotalMinutes: tick,
              lastProcessedAtTotalMinutes: tick - CHARACTER_MOVEMENT_TICK_MINUTES,
            },
          };
        }
      } else if (scheduleTarget && character.currentSceneId === scheduleTarget.action.sceneId) {
        const state = sceneStateForCharacter(characterId, params.scenesById[character.currentSceneId], scheduleTarget.action);
        character = {
          ...character,
          currentStateId: state.stateId,
          currentStateLabel: state.stateLabel,
          movement: null,
        };
      } else if (ruleHit && character.currentSceneId !== ruleHit.sceneId && (isActiveJobRule || !interactionFreezesOrdinaryMovement)) {
        const reason: CharacterMovementReason = isActiveJobRule ? "schedule" : "gravity";
        const shouldPull = isActiveJobRule || choseVisit;
        if (shouldPull && character.movement?.destinationSceneId !== ruleHit.sceneId) {
          const route = findSceneRoute(character.currentSceneId, ruleHit.sceneId, params.sceneMapEdges);
          const safeRoute = !ruleHit.learned || route.slice(1).every(id =>
            params.scenesById[id] && !avoidSet.has(id) &&
            (!isPrivateBedroomScene(params.scenesById[id]) || id === character.homeSceneId));
          if (safeRoute && route.length > 1) {
            const startSceneId = character.currentSceneId;
            events.push({
              characterId,
              characterName: character.name,
              kind: "departed",
              reason,
              fromSceneId: startSceneId,
              toSceneId: ruleHit.sceneId,
              destinationSceneId: ruleHit.sceneId,
              atTotalMinutes: tick,
            });
            departedRoutesByMover.set(characterId, {
              fromSceneId: startSceneId,
              destinationSceneId: ruleHit.sceneId,
              route,
              reason,
            });
            for (const partnerId of profile.companionCharacterIds || []) {
              if (partnerId !== characterId && !companionFollowRoutes.has(partnerId)) {
                companionFollowRoutes.set(partnerId, {
                  fromSceneId: startSceneId,
                  destinationSceneId: ruleHit.sceneId,
                  route,
                  reason,
                });
              }
            }
            character = {
              ...character,
              movement: {
                destinationSceneId: ruleHit.sceneId,
                destinationLocationKey: params.scenesById[ruleHit.sceneId]?.locationKey || null,
                routeSceneIds: route,
                reason,
                startedAtTotalMinutes: tick,
                lastProcessedAtTotalMinutes: tick - CHARACTER_MOVEMENT_TICK_MINUTES,
              },
            };
          }
        }
      } else if (isActiveJobRule && ruleHit && character.currentSceneId === ruleHit.sceneId) {
        // 正在固定岗位上专心干活，清空旧移动并不乱晃
        if (character.movement) {
          character = { ...character, movement: null };
        }
      }

      if (character.movement) {
        const isMandatorySchedule =
          character.movement.reason === "schedule" || character.movement.reason === "sleep";
        if (!interactionFreezesOrdinaryMovement || isMandatorySchedule) {
          character = moveOneStep({
            character,
            scenesById: params.scenesById,
            atTotalMinutes: tick,
            events,
          });
        }
      } else if (
        !scheduleTarget &&
        !isAtJobWorkplace &&
        !settlingIn(character, tick, params.scenesById[character.currentSceneId!]) &&
        !interactionFreezesOrdinaryMovement &&
        character.mobilityMode === "mobile"
      ) {
        // 3) Linked companion follow (eraTW 連動設定：支持单向或双向声明)
        const linked =
          companionFollowRoutes.get(characterId) ||
          (profile.companionCharacterIds || [])
            .map((pid) => departedRoutesByMover.get(pid))
            .find(Boolean);
        if (
          linked &&
          linked.fromSceneId === character.currentSceneId &&
          !isSceneForbiddenForCharacter(character, linked.destinationSceneId, params.scenesById, avoidSet, privateHomeOwners) &&
          random(characterId, tick, "companion_follow") < 0.55
        ) {
          events.push({
            characterId,
            characterName: character.name,
            kind: "departed",
            reason: linked.reason,
            fromSceneId: character.currentSceneId,
            toSceneId: linked.destinationSceneId,
            destinationSceneId: linked.destinationSceneId,
            atTotalMinutes: tick,
          });
          character = moveOneStep({
            character: {
              ...character,
              movement: {
                destinationSceneId: linked.destinationSceneId,
                destinationLocationKey: params.scenesById[linked.destinationSceneId]?.locationKey || null,
                routeSceneIds: [...linked.route],
                reason: linked.reason,
                startedAtTotalMinutes: tick,
                lastProcessedAtTotalMinutes: tick - CHARACTER_MOVEMENT_TICK_MINUTES,
              },
            },
            scenesById: params.scenesById,
            atTotalMinutes: tick,
            events,
          });
        } else {
          // 4) Player attitude attraction (eraTW 態度引力: adjacent familiar/social character walks into player's room)
          const playerSceneId = params.playerSceneId;
          const adjacentToPlayer = Boolean(
            playerSceneId &&
            playerSceneId !== character.currentSceneId &&
            (neighborMap.get(character.currentSceneId) || []).includes(playerSceneId) &&
            !isSceneForbiddenForCharacter(character, playerSceneId, params.scenesById, avoidSet, privateHomeOwners),
          );
          const positiveAttitude = hasPositivePlayerAttitude(character);
          const approachChance =
            baseProbability <= 0
              ? 0
              : positiveAttitude
                ? 0.28
                : profile.visitTendency === "social"
                  ? 0.14
                  : 0;

          if (adjacentToPlayer && playerSceneId && approachChance > 0 && random(characterId, tick, "approach_player") < approachChance) {
            const route = [character.currentSceneId, playerSceneId];
            events.push({
              characterId,
              characterName: character.name,
              kind: "departed",
              reason: "approach",
              fromSceneId: character.currentSceneId,
              toSceneId: playerSceneId,
              destinationSceneId: playerSceneId,
              atTotalMinutes: tick,
            });
            character = moveOneStep({
              character: {
                ...character,
                movement: {
                  destinationSceneId: playerSceneId,
                  destinationLocationKey: params.scenesById[playerSceneId]?.locationKey || null,
                  routeSceneIds: route,
                  reason: "approach",
                  startedAtTotalMinutes: tick,
                  lastProcessedAtTotalMinutes: tick - CHARACTER_MOVEMENT_TICK_MINUTES,
                },
              },
              scenesById: params.scenesById,
              atTotalMinutes: tick,
              events,
            });
          } else if ((character.activityLocations?.length || 0) > 1 && baseProbability > 0) {
            // 5) Free movement modulated by eraTW stay rate (transit low-stay / preferred high-stay / player same-room stay)
            let effectiveProbability = baseProbability;
            if (baseProbability < 1) {
              const tendencyMult =
                profile.visitTendency === "social" ? 1.3 : profile.visitTendency === "homebody" ? 0.65 : 1;
              effectiveProbability *= tendencyMult;
              const curScene = params.scenesById[character.currentSceneId];
              if (isTransitPassThroughScene(curScene)) {
                effectiveProbability = Math.min(0.85, effectiveProbability + 0.35);
              } else if (preferredSet.has(character.currentSceneId)) {
                effectiveProbability = Math.max(0.04, effectiveProbability - 0.05);
              }
              if (playerSceneId && character.currentSceneId === playerSceneId && positiveAttitude) {
                effectiveProbability = Math.max(0.03, effectiveProbability - 0.07);
              }
            }
            // Only the ordinary free-roam branch can yield a crowded spot.
            // Never interrupt a conversation, event, commute, job or sleep.
            const wait = character.sceneIslandSuppressed;
            const makeRoom = character.presence === "nearby" && !!wait && wait.sceneId === character.currentSceneId
              && wait.stateId === character.currentStateId && !ruleHit && !character.outing;
            if (makeRoom) effectiveProbability = Math.min(1, effectiveProbability * 1.8);
            if (random(characterId, tick, "move") < effectiveProbability) {
              const destination = pickActivityDestination(
                character,
                params.scenesById,
                random(characterId, tick, "destination"),
                roamExclusions,
                preferredSet,
                privateHomeOwners,
                tick,
                makeRoom,
              );
              const route = destination
                ? findSceneRoute(character.currentSceneId, destination.sceneId, params.sceneMapEdges)
                : [];
              // Only casual roaming is distance-sensitive. A long trip is still
              // possible for an actual preference, appointment or companion.
              const willingToTravel = route.length <= 4 || baseProbability === 1 ||
                random(characterId, tick, "excursion") < (3 / (route.length - 1)) ** 2 * (destination?.revisit ?? 1);
              if (destination && route.length > 1 && willingToTravel) {
                const startSceneId = character.currentSceneId;
                events.push({
                  characterId,
                  characterName: character.name,
                  kind: "departed",
                  reason: "free",
                  fromSceneId: startSceneId,
                  toSceneId: destination.sceneId,
                  destinationSceneId: destination.sceneId,
                  atTotalMinutes: tick,
                });
                departedRoutesByMover.set(characterId, {
                  fromSceneId: startSceneId,
                  destinationSceneId: destination.sceneId,
                  route,
                  reason: "free",
                });
                for (const partnerId of profile.companionCharacterIds || []) {
                  if (partnerId !== characterId && !companionFollowRoutes.has(partnerId)) {
                    companionFollowRoutes.set(partnerId, {
                      fromSceneId: startSceneId,
                      destinationSceneId: destination.sceneId,
                      route,
                      reason: "free",
                    });
                  }
                }
                character = moveOneStep({
                  character: {
                    ...character,
                    movement: {
                      destinationSceneId: destination.sceneId,
                      destinationLocationKey: destination.locationKey,
                      routeSceneIds: route,
                      reason: "free",
                      startedAtTotalMinutes: tick,
                      lastProcessedAtTotalMinutes: tick - CHARACTER_MOVEMENT_TICK_MINUTES,
                    },
                  },
                  scenesById: params.scenesById,
                  atTotalMinutes: tick,
                  events,
                });
              }
            }
          }
        }
      }

      if (character !== original) {
        worldCharacters[characterId] = character;
        changed = true;
      }
    }

    // Each person gets their own recurring window, even if no player is nearby.
    // Only the first two available walkers may divert toward the same meeting point.
    if (baseProbability <= 0) continue;
    const here = params.playerSceneId;
    let slots = 2 - Object.values(worldCharacters).filter(c => c.outing && c.outing.expires > tick &&
      (c.currentSceneId === here || c.movement?.destinationSceneId === here)).length;
    for (const [id, c] of Object.entries(worldCharacters)) {
      if (!c.currentSceneId || c.mobilityMode !== "mobile" || isFollowingPlayer(c) || pinnedIds.has(id) || activeDialogueIds.has(id)) continue;
      const profile = resolveEffectiveRoutineProfile(c, params.scenesById);
      const interval = profile.visitTendency === "social" ? 90 : profile.visitTendency === "homebody" ? 360 : 160;
      const offset = stableNumber(`${id}:outing`) % interval;
      const due = tick - ((tick + offset) % interval);
      const status = getCharacterActiveRoutineStatus(c,tick,params.scenesById);
      const busy = status.isSleepingTime || status.activeJob || c.movement?.reason === "schedule" || c.moodState === "angry" ||
        c.presence === "away" || HOSTILE_RELATIONSHIP_PATTERN.test(c.relationship || "");
      let outing = c.outing;
      if (outing && (busy || outing.expires <= tick || outing.trail.at(-1) !== c.currentSceneId)) outing = undefined;
      const known = !!c.playerContact || hasPositivePlayerAttitude(c);
      if (!outing && !busy && due >= 0 && tick - due < 40 && (known || profile.visitTendency !== "homebody") &&
          tick - (c.playerContact?.lastInvitation ?? -1000) >= 180) {
        const destination = c.movement?.destinationSceneId ||
          profile.preferredSceneIds?.find(x => x !== c.currentSceneId && x !== c.homeSceneId);
        const kind = c.movement && !["visit", "approach"].includes(c.movement.reason) ? "errand" : known ? "revisit" : "company";
        const activity = (c.movement?.reason === "gravity" && status.activeGravity?.activity) || c.activityTags?.[0] ||
          profile.rules?.find(r=>r.kind==='job' && r.endMinute <= tick % 1440 && tick % 1440-r.endMinute<=90)?.activity ||
          (c.currentStateLabel !== '在场' ? c.currentStateLabel : undefined);
        const place = destination && params.scenesById[destination]?.title;
        outing = { kind, due, expires: due + 60, trail: [c.currentSceneId], destination,
          purpose: [activity ? `出发前：${activity.slice(0, 100)}` : undefined, place ? `原本想去${place}` : undefined,
            kind === "revisit" ? "想去见一位见过的人" : kind === "errand" ? "路上还有自己的事要办" : "出门办自己的事，愿意邀人同行"].filter(Boolean).join("，") };
      }
      if (outing !== c.outing) { worldCharacters[id] = {...c, outing}; changed = true; }
      if (!outing || c.movement || c.lastPresenceMoveTick === tick || outing.kind === "errand" || outing.trail.length > 1) continue;
      // Someone seeking company picks a public haunt even when the player is elsewhere.
      const meetingPoint = outing.kind === "revisit" ? here : outing.destination;
      if (settlingIn(c, tick, params.scenesById[c.currentSceneId]) || openChoices(c, tick).some(x => x.sceneId === meetingPoint)) continue;
      if(!meetingPoint || meetingPoint===c.currentSceneId || (meetingPoint===here && slots<=0))continue;
      // A stranger only looks for company nearby in public. A known visitor may go further.
      const route = findSceneRoute(c.currentSceneId, meetingPoint, params.sceneMapEdges);
      const avoid = new Set(profile.avoidSceneIds || []);
      for (const h of activeHabits(c.learnedHabits, tick)) if (h.direction === "avoid") avoid.add(h.sceneId);
      const familiarPlace = profile.preferredSceneIds?.includes(meetingPoint) || c.activityLocations?.some(loc=>loc.sceneId===meetingPoint);
      if (route.length < 2 || route.length > (outing.kind === "revisit" || familiarPlace ? 6 : 4) || route.slice(1).some(x =>
        !params.scenesById[x] || (isPrivateBedroomScene(params.scenesById[x]) && c.homeSceneId !== x) ||
        isSceneForbiddenForCharacter(c,x,params.scenesById,avoid,privateHomeOwners))) continue;
      if(meetingPoint===here) slots--;
      events.push({characterId:id,characterName:c.name,kind:"departed",reason:"visit",fromSceneId:c.currentSceneId,toSceneId:meetingPoint,destinationSceneId:meetingPoint,atTotalMinutes:tick});
      worldCharacters[id] = moveOneStep({character:{...c,outing,movement:{destinationSceneId:meetingPoint,routeSceneIds:route,reason:"visit",startedAtTotalMinutes:tick,lastProcessedAtTotalMinutes:tick-10}},scenesById:params.scenesById,atTotalMinutes:tick,events});
      changed = true;
    }
  }
  return {
    worldCharacters: changed ? worldCharacters : params.worldCharacters,
    events,
    changed,
  };
}

export function previewDialogueTurnClockTransition(params: {
  worldCharacters: Record<string, WorldCharacterState>;
  scenesById: Record<string, SceneSnapshot>;
  sceneMapEdges: SceneMapEdge[];
  fromTotalMinutes: number;
  deltaMinutes?: number;
  playerSceneId: string;
  stageParticipantCharacterIds: Iterable<string>;
  pinnedCharacterIds?: Iterable<string>;
  freeMoveProbability?: number;
  random?: (characterId: string, totalMinutes: number, purpose: string) => number;
}): DialogueTurnTimeTransition {
  const deltaMinutes = Math.max(1, Math.round(Number(params.deltaMinutes) || CHARACTER_MOVEMENT_TICK_MINUTES));
  const fromTotalMinutes = Math.max(0, Math.floor(Number(params.fromTotalMinutes) || 0));
  const toTotalMinutes = fromTotalMinutes + deltaMinutes;
  const stageIds = new Set(Array.from(params.stageParticipantCharacterIds || []).filter(Boolean));

  const simulation = advanceCharactersForTime({
    worldCharacters: params.worldCharacters,
    scenesById: params.scenesById,
    sceneMapEdges: params.sceneMapEdges,
    fromTotalMinutes,
    toTotalMinutes,
    playerSceneId: params.playerSceneId,
    activeDialogueCharacterIds: stageIds,
    pinnedCharacterIds: params.pinnedCharacterIds,
    freeMoveProbability: params.freeMoveProbability,
    random: params.random,
  });

  return describeDialogueMovement({ ...params, fromTotalMinutes, toTotalMinutes,
    stageParticipantCharacterIds: stageIds, simulation });
}

// The preview guides the writer; only actual clock settlement decides the UI and portrait exits.
export function describeDialogueMovement(params: {
  worldCharacters: Record<string, WorldCharacterState>;
  scenesById: Record<string, SceneSnapshot>;
  playerSceneId: string;
  fromTotalMinutes: number;
  toTotalMinutes: number;
  stageParticipantCharacterIds: Iterable<string>;
  simulation: { worldCharacters: Record<string, WorldCharacterState>; events: CharacterMovementEvent[] };
  separatelyHandled?: Set<string>;
}): DialogueTurnTimeTransition {
  const { fromTotalMinutes, toTotalMinutes, simulation } = params;
  const deltaMinutes = toTotalMinutes - fromTotalMinutes;
  const fromPhase = describeWorldTimePhase(fromTotalMinutes);
  const toPhase = describeWorldTimePhase(toTotalMinutes);
  const stageIds = new Set(params.stageParticipantCharacterIds);
  const departures: DialogueTimeTransitionDeparture[] = [];
  const departedStageIds = new Set<string>();
  const bystanderByChar = new Map<string, DialogueTimeTransitionNotice>();
  const currentSceneTitle = params.scenesById[params.playerSceneId]?.title || "";

  for (const ev of simulation.events) {
    if (ev.kind !== "moved" && ev.kind !== "arrived") continue;
    const origChar = params.worldCharacters[ev.characterId];
    const after = simulation.worldCharacters[ev.characterId];
    if (!origChar || !after || params.separatelyHandled?.has(ev.characterId)) continue;

    if (ev.fromSceneId === params.playerSceneId && ev.toSceneId && ev.toSceneId !== params.playerSceneId) {
      if (!after.currentSceneId || after.currentSceneId === params.playerSceneId) continue;
      const finalDestId = after.movement?.destinationSceneId || after.currentSceneId;
      const finalDestScene = params.scenesById[finalDestId] || params.scenesById[ev.toSceneId];
      const finalDestName = finalDestScene?.title || params.scenesById[ev.toSceneId]?.title || finalDestId;
      const nextStepName = params.scenesById[ev.toSceneId]?.title || finalDestName;

      if (stageIds.has(ev.characterId)) {
        if (!departedStageIds.has(ev.characterId)) {
          departedStageIds.add(ev.characterId);
          const statusAfter = getCharacterActiveRoutineStatus(
            simulation.worldCharacters[ev.characterId] || origChar,
            toTotalMinutes,
            params.scenesById,
          );
          const scheduleMatch = currentScheduleTarget(origChar, toTotalMinutes);
          const activityLabel =
            ev.reason === "sleep"
              ? "回去休息睡觉"
              : statusAfter.activeJob?.activity ||
                scheduleMatch?.action?.stateLabel ||
                undefined;
          const departureReason: DialogueTimeTransitionDeparture["reason"] =
            ev.reason === "sleep"
              ? "sleep"
              : ev.reason === "schedule"
                ? "schedule"
                : ev.reason === "gravity"
                  ? "gravity"
                  : "free";
          departures.push({
            characterId: ev.characterId,
            characterName: ev.characterName,
            reason: departureReason,
            destinationSceneId: finalDestId,
            destinationName: finalDestName,
            arrived: after.currentSceneId === finalDestId,
            activityLabel,
            wasFollowing: isFollowingPlayer(origChar),
            canTagAlong: canPlayerTagAlongWithDeparture(origChar, ev.reason, finalDestScene),
          });
        }
      } else {
        bystanderByChar.set(ev.characterId, {
          characterId: ev.characterId,
          characterName: ev.characterName,
          direction: "departed",
          fromSceneName: currentSceneTitle || undefined,
          toSceneName: nextStepName,
          destinationSceneId: finalDestId,
          destinationName: finalDestName,
          reason: ev.reason,
          canTagAlong: canPlayerTagAlongWithDeparture(origChar, ev.reason, finalDestScene),
        });
      }
    } else if (ev.toSceneId === params.playerSceneId && ev.fromSceneId && ev.fromSceneId !== params.playerSceneId) {
      if (!stageIds.has(ev.characterId) && after.currentSceneId === params.playerSceneId) {
        const finalDestId = ev.destinationSceneId && ev.destinationSceneId !== params.playerSceneId
          ? ev.destinationSceneId
          : undefined;
        bystanderByChar.set(ev.characterId, {
          characterId: ev.characterId,
          characterName: ev.characterName,
          direction: "arrived",
          fromSceneName: params.scenesById[ev.fromSceneId]?.title || undefined,
          toSceneName: currentSceneTitle || undefined,
          destinationSceneId: finalDestId,
          destinationName: finalDestId ? params.scenesById[finalDestId]?.title || undefined : undefined,
          reason: ev.reason,
        });
      }
    }
  }

  return {
    deltaMinutes,
    fromTotalMinutes,
    toTotalMinutes,
    fromClockLabel: `${fromPhase.timeText} ${fromPhase.phaseLabel}`,
    toClockLabel: `${toPhase.timeText} ${toPhase.phaseLabel}`,
    departures,
    bystanderNotices: Array.from(bystanderByChar.values()).slice(0, 3),
  };
}

export function getCharacterScheduleDialogueGuidance(params: {
  character: WorldCharacterState | null | undefined;
  totalMinutes: number;
  sceneMapEdges: SceneMapEdge[];
  scenesById?: Record<string, SceneSnapshot>;
}) {
  const character = params.character;
  if (!character?.currentSceneId) return "";
  if (isFollowingPlayer(character)) return "";

  // 1) If currently doing a fixed routine job right here, tell the dialogue engine so the character reacts authentically if disturbed or wants help!
  if (params.scenesById) {
    const routineStatus = getCharacterActiveRoutineStatus(character, params.totalMinutes, params.scenesById);
    if (routineStatus.activeJob?.atWorkplace) {
      return `当前固定事务（${formatMinuteOfDay(routineStatus.activeJob.startMinute)}–${formatMinuteOfDay(routineStatus.activeJob.endMinute)}）：${character.name}此刻正在「${routineStatus.activeJob.locationName}」忙着「${routineStatus.activeJob.activity}」。若来访者此时打扰或搭话，请按角色性格自然反应——可以略显被打断的烦躁、随口拉对方搭把手帮忙，或一边忙手头活一边简短回应。`;
    }
    if (routineStatus.isInTransit && routineStatus.destinationName) {
      return `行进中动向：${character.name}正路过这里、原本打算前往「${routineStatus.destinationName}」。对话时可自然体现是在路上停步交谈，必要时可提及自己正要去那儿办的事。`;
    }
  }

  // 2) Upcoming schedule departure reminder
  if (character.schedule?.version !== 1) return "";
  const candidates = upcomingScheduleTargets(character, params.totalMinutes);
  for (const candidate of candidates) {
    const route = findSceneRoute(character.currentSceneId, candidate.action.sceneId, params.sceneMapEdges);
    if (!route.length) continue;
    const travelMinutes = Math.max(0, route.length - 1) * CHARACTER_MOVEMENT_TICK_MINUTES;
    const departureAt = candidate.startTotalMinutes - travelMinutes;
    const minutesUntilDeparture = departureAt - params.totalMinutes;
    if (minutesUntilDeparture > 30) return "";
    if (minutesUntilDeparture <= 0) {
      return `固定事务提醒：${character.name}现在必须结束当前互动，并自然说明自己要去“${candidate.action.stateLabel}”，本轮回复应完成告辞。`;
    }
    if (minutesUntilDeparture <= 10) {
      return `固定事务提醒：${character.name}距离出发去“${candidate.action.stateLabel}”只剩约${minutesUntilDeparture}分钟，应在回复中明确提醒玩家自己很快就得走。`;
    }
    return `固定事务提醒：${character.name}约${minutesUntilDeparture}分钟后需要出发去“${candidate.action.stateLabel}”，可以在回复中自然提到时间快到了，但不要立刻中断互动。`;
  }
  return "";
}

/**
 * Picks a realistic nearby destination scene when a character genuinely storms off
 * or walks out of the current scene (`[[LEAVE_SCENE]]`). Prefers an adjacent connected
 * scene (favoring their home scene if connected), avoiding other characters' private rooms.
 */
export function pickWalkOffDestinationSceneId(
  character: WorldCharacterState,
  currentSceneId: string,
  scenesById: Record<string, SceneSnapshot>,
  sceneMapEdges: SceneMapEdge[],
): string | null {
  const avoidSet = new Set<string>(character.routineProfile?.avoidSceneIds || []);
  const neighborIds = new Set<string>();
  for (const edge of sceneMapEdges || []) {
    const from = String(edge.fromSceneId || "");
    const to = String(edge.toSceneId || "");
    if (from === currentSceneId && to && to !== currentSceneId && scenesById[to]) {
      neighborIds.add(to);
    } else if (to === currentSceneId && from && from !== currentSceneId && scenesById[from]) {
      neighborIds.add(from);
    }
  }
  const safeNeighbors = Array.from(neighborIds).filter((id) => !avoidSet.has(id));
  const homeId = character.homeSceneId && character.homeSceneId !== currentSceneId && scenesById[character.homeSceneId]
    ? character.homeSceneId
    : null;
  if (homeId && safeNeighbors.includes(homeId)) return homeId;
  if (safeNeighbors.length > 0) return safeNeighbors[0];
  if (neighborIds.size > 0) return Array.from(neighborIds)[0];
  if (homeId) return homeId;
  const fallback = Object.keys(scenesById).find((id) => id !== currentSceneId && !avoidSet.has(id));
  return fallback || null;
}

export interface PasserbyCardPresentation {
  badge: string;
  isPassing: boolean;
  intentLine: string;
  actionLabel: "叫住" | "搭话";
}

function findNextUpcomingRoutineDestination(
  character: WorldCharacterState,
  currentSceneId: string,
  totalMinutes: number,
  scenesById: Record<string, SceneSnapshot>,
): { locationName: string; activity?: string } | null {
  const nowMin = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const rules = character.routineProfile?.rules || [];
  let bestRule: { delta: number; locationName: string; activity?: string } | null = null;
  for (const rule of rules) {
    const sceneId = resolveRuleSceneId(rule, scenesById);
    if (!sceneId || sceneId === currentSceneId) continue;
    const startMin = ((Math.floor(rule.startMinute) % 1440) + 1440) % 1440;
    const delta = (startMin - nowMin + 1440) % 1440;
    if (delta === 0 || delta > 360) continue; // look ahead up to 6 in-world hours
    const locationName = scenesById[sceneId]?.title || rule.locationName || "";
    if (!locationName) continue;
    if (!bestRule || delta < bestRule.delta) {
      bestRule = {
        delta,
        locationName,
        activity: String(rule.activity || "").trim() || undefined,
      };
    }
  }
  if (bestRule) {
    return { locationName: bestRule.locationName, activity: bestRule.activity };
  }
  const upcoming = upcomingScheduleTargets(character, totalMinutes);
  for (const item of upcoming) {
    const delta = item.startTotalMinutes - totalMinutes;
    if (delta <= 0 || delta > 360) continue;
    const destId = item.action.sceneId;
    if (!destId || destId === currentSceneId) continue;
    const locationName = scenesById[destId]?.title || item.action.locationKey || "";
    if (!locationName) continue;
    return {
      locationName,
      activity: String(item.action.stateLabel || "").trim() || undefined,
    };
  }
  return null;
}

/**
 * Builds clear, self-explanatory copy for the bottom-right framed passerby card
 * so the player immediately sees BOTH that the character is passing through /
 * visiting AND where they are headed or what they plan to do next.
 */
export function describePasserbyCardStatus(params: {
  character: WorldCharacterState;
  currentScene: SceneSnapshot;
  scenesById: Record<string, SceneSnapshot>;
  totalMinutes: number;
  routineStatus?: CharacterActiveRoutineStatus;
  justArrived?: boolean;
  activitySnippet?: string | null;
}): PasserbyCardPresentation {
  const { character, currentScene, scenesById, totalMinutes, justArrived } = params;
  const status =
    params.routineStatus ||
    getCharacterActiveRoutineStatus(character, totalMinutes, scenesById);
  const trim = (raw?: string | null, max = 24) => {
    const s = String(raw || "").trim().replace(/[。！？.!?]+$/, "");
    return s.length > max ? `${s.slice(0, max)}…` : s;
  };
  const cleanOutingPurpose = (raw?: string | null): string => {
    const text = String(raw || "").trim();
    if (!text) return "";
    // 旧邀约 outing.purpose 可能存成内部提示句（如「出发前：抬手在黑板上书写，原本想去博丽神社前庭」），
    // 玩家侧只提炼清晰可读的去向与意图，不把「出发前：」内部标签露出来。
    const destClause = text.match(/(?:原本想去|原本打算去|打算去|准备去|想去|前往)(.+)$/);
    if (destClause && destClause[1].trim()) {
      return trim(`正想去${destClause[1].trim()}`, 26);
    }
    return trim(text.replace(/^出发前\s*[:：]\s*/, ""), 24);
  };
  const snippet = trim(params.activitySnippet, 20);
  const isAtOwnHome = Boolean(character.homeSceneId && character.homeSceneId === currentScene.id);
  const homeTitle =
    character.homeSceneId && character.homeSceneId !== currentScene.id
      ? scenesById[character.homeSceneId]?.title || ""
      : "";
  const outingPurpose = cleanOutingPurpose(character.outing?.purpose);
  const outingDestTitle =
    character.outing?.destination && character.outing.destination !== currentScene.id
      ? scenesById[character.outing.destination]?.title || ""
      : "";

  // 1) 行进中途经此地：明确标「路过 ↗」+ 正往哪儿去干什么
  if (status.isInTransit && status.destinationName) {
    const dest = status.destinationName;
    if (status.movementReason === "sleep") {
      return {
        badge: "路过 ↗",
        isPassing: true,
        intentLine: `正往「${dest}」回去休息`,
        actionLabel: "叫住",
      };
    }
    const jobAct =
      status.activeJob && status.activeJob.sceneId === status.destinationSceneId
        ? trim(status.activeJob.activity, 14)
        : "";
    if (jobAct) {
      return {
        badge: "路过 ↗",
        isPassing: true,
        intentLine: `正去「${dest}」· ${jobAct}`,
        actionLabel: "叫住",
      };
    }
    const gravAct =
      status.activeGravity && status.activeGravity.sceneId === status.destinationSceneId
        ? trim(status.activeGravity.activity, 14)
        : "";
    if (gravAct) {
      return {
        badge: "路过 ↗",
        isPassing: true,
        intentLine: `正去「${dest}」· ${gravAct}`,
        actionLabel: "叫住",
      };
    }
    if (outingPurpose) {
      return {
        badge: "路过 ↗",
        isPassing: true,
        intentLine: `正往「${dest}」· ${outingPurpose}`,
        actionLabel: "叫住",
      };
    }
    return {
      badge: "路过 ↗",
      isPassing: true,
      intentLine: `路过这里，正往「${dest}」去`,
      actionLabel: "叫住",
    };
  }

  // 2) 非主场且非在岗值守：属于顺路路过 / 来访歇脚
  if (!isAtOwnHome && !status.activeJob?.atWorkplace) {
    const badge = justArrived ? "刚路过" : "路过";
    if (status.activeJob && !status.activeJob.atWorkplace && status.activeJob.locationName) {
      const act = trim(status.activeJob.activity, 14);
      return {
        badge,
        isPassing: true,
        intentLine: `路过歇脚 · 稍后去「${status.activeJob.locationName}」${act ? act : ""}`,
        actionLabel: "叫住",
      };
    }
    if (status.activeGravity && status.activeGravity.sceneId === currentScene.id && status.activeGravity.activity) {
      return {
        badge: justArrived ? "刚到" : "来访",
        isPassing: true,
        intentLine: `顺路来此 · ${trim(status.activeGravity.activity, 18)}`,
        actionLabel: "叫住",
      };
    }
    if (status.activeGravity && status.activeGravity.locationName && status.activeGravity.sceneId !== currentScene.id) {
      return {
        badge,
        isPassing: true,
        intentLine: `路过此地 · 打算往「${status.activeGravity.locationName}」去`,
        actionLabel: "叫住",
      };
    }
    if (outingPurpose || outingDestTitle) {
      return {
        badge,
        isPassing: true,
        intentLine: outingDestTitle
          ? `顺路经过 · 正去「${outingDestTitle}」${outingPurpose ? `（${outingPurpose}）` : ""}`
          : `顺路经过 · ${outingPurpose}`,
        actionLabel: "叫住",
      };
    }
    const nextStop = findNextUpcomingRoutineDestination(
      character,
      currentScene.id,
      totalMinutes,
      scenesById,
    );
    if (nextStop) {
      const nextAct = trim(nextStop.activity, 12);
      return {
        badge,
        isPassing: true,
        intentLine: `路过歇脚 · 稍后去「${nextStop.locationName}」${nextAct ? nextAct : ""}`,
        actionLabel: "叫住",
      };
    }
    if (homeTitle) {
      return {
        badge,
        isPassing: true,
        intentLine: snippet
          ? `从「${homeTitle}」过来 · ${snippet}`
          : `从「${homeTitle}」过来顺路转转`,
        actionLabel: "叫住",
      };
    }
    return {
      badge,
      isPassing: true,
      intentLine: snippet ? `路过此处 · ${snippet}` : "正路过这里，顺道停步看看",
      actionLabel: "叫住",
    };
  }

  // 3) 在自己地盘或正在岗位值守（未画进全景的驻场角色）
  if (status.isSleepingTime) {
    return {
      badge: "休息中",
      isPassing: false,
      intentLine: "正在此处休息",
      actionLabel: "搭话",
    };
  }
  if (status.activeJob?.atWorkplace) {
    return {
      badge: "忙碌中",
      isPassing: false,
      intentLine: `正忙着：${trim(status.activeJob.activity, 18) || "手头事务"}`,
      actionLabel: "搭话",
    };
  }
  if (status.activeGravity && status.activeGravity.sceneId === currentScene.id && status.activeGravity.activity) {
    return {
      badge: "在此处",
      isPassing: false,
      intentLine: `正在此处 · ${trim(status.activeGravity.activity, 18)}`,
      actionLabel: "搭话",
    };
  }
  return {
    badge: "在此处",
    isPassing: false,
    intentLine: snippet ? `正在此处 · ${snippet}` : "正在这里处理手头的事",
    actionLabel: "搭话",
  };
}
