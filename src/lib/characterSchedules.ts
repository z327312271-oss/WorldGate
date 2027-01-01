import { isSoftScheduleMirror } from "./softSchedule";
import { resolveCharacterSceneConflicts } from "./characterSceneConflicts";
import type {
  ScenarioCharacterRosterEntry,
  ScenarioCharacterCoreScheduleEntry,
  ScenarioCharacterProfile,
  SceneHotspot,
  SceneSnapshot,
  WorldCharacterSchedule,
  WorldCharacterScheduleAction,
  WorldCharacterState,
} from "../types/game";
import type { RuntimeRegionPlan } from "./runtimeRegionPlan";
import { normalizeActivityLocations } from "./characterDossiers";
import { getHotspotWorldCharacterId, isFollowingPlayer } from "./worldCharacters";

function normalizeIdentity(value: unknown) {
  return String(value || "").trim().toLocaleLowerCase().replace(/[\s\u3000]+/g, "");
}

// A name is a legacy fallback, never a reason to take the first namesake
// before checking all persistent ids. Index once per schedule batch.
function indexScheduleCharacters(characters: Record<string, WorldCharacterState>) {
  const ids = new Map<string, string>();
  const profiles = new Map<string, string>();
  const names = new Map<string, string | null>();
  for (const [key, character] of Object.entries(characters)) {
    if (character.id && !ids.has(character.id)) ids.set(character.id, key);
    if (character.profileId && !profiles.has(character.profileId)) profiles.set(character.profileId, key);
    const name = normalizeIdentity(character.name);
    if (name) names.set(name, names.has(name) ? null : key);
  }
  return (id: string, name?: string) => Object.hasOwn(characters, id) ? id
    : ids.get(id) ?? profiles.get(id) ?? (name ? names.get(normalizeIdentity(name)) : undefined);
}

function parseCreatorScheduleMinute(value: unknown) {
  if (typeof value === "string" && /^\d{1,2}:\d{2}$/.test(value.trim())) {
    const [hour, minute] = value.trim().split(":").map(Number);
    if (hour === 24 && minute === 0) return 1440;
    if (hour >= 0 && hour < 24 && minute >= 0 && minute < 60) return hour * 60 + minute;
  }
  const numeric = Math.round(Number(value));
  return Number.isFinite(numeric) && numeric >= 0 && numeric <= 1440 ? numeric : null;
}

export function normalizeCreatorCoreSchedule(
  value: unknown,
  allowedLocationIds?: Iterable<string>,
): ScenarioCharacterCoreScheduleEntry[] {
  const allowed = allowedLocationIds ? new Set(allowedLocationIds) : null;
  const usedIds = new Set<string>();
  return (Array.isArray(value) ? value : []).flatMap<ScenarioCharacterCoreScheduleEntry>((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const source = item as Record<string, unknown>;
    const locationId = String(source.locationId || "").trim().slice(0, 120);
    const startMinute = parseCreatorScheduleMinute(source.startMinute ?? source.start);
    let endMinute = parseCreatorScheduleMinute(source.endMinute ?? source.end);
    if (endMinute === 1440) endMinute = 0;
    if (!locationId || allowed && !allowed.has(locationId) || startMinute === null || endMinute === null || startMinute === endMinute) {
      return [];
    }
    const baseId = String(source.id || `core_${index + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 80) || `core_${index + 1}`;
    let id = baseId;
    for (let suffix = 2; usedIds.has(id); suffix += 1) id = `${baseId}_${suffix}`;
    usedIds.add(id);
    return [{
      id,
      startMinute,
      endMinute,
      locationId,
      ...(source.kind === "gravity" || source.kind === "job" ? { kind: source.kind } : {}),
      activity: String(source.activity || source.label || "固定安排").trim().slice(0, 160) || "固定安排",
    }];
  }).slice(0, 8);
}

function buildCreatorScheduleBlocks(
  coreSchedule: ScenarioCharacterCoreScheduleEntry[],
  actionByLocationId: Map<string, WorldCharacterScheduleAction>,
): WorldCharacterSchedule["blocks"] {
  return coreSchedule.flatMap((block) => {
    if (block.kind === "gravity") return [];
    const action = actionByLocationId.get(block.locationId);
    return action ? [{
      id: block.id,
      startMinute: block.startMinute,
      endMinute: block.endMinute,
      candidates: [{ actionId: action.id, weight: 100 }],
    }] : [];
  });
}

/** Turn the creator's location assignments and generated patches into runtime schedules. */
export function materializeCreatorCharacterSchedules(params: {
  scenarioId: string;
  roster: ScenarioCharacterRosterEntry[];
  profiles?: ScenarioCharacterProfile[];
  scenesById: Record<string, SceneSnapshot>;
  worldCharacters: Record<string, WorldCharacterState>;
  totalMinutes: number;
  now?: number;
}) {
  const now = params.now || Date.now();
  const sceneByLocationId = new Map<string, SceneSnapshot>();
  for (const scene of Object.values(params.scenesById)) {
    const locationId = String(scene.state?.flags?.presetLocationId || "").trim();
    if (locationId) sceneByLocationId.set(locationId, scene);
  }
  let changed = false;
  const worldCharacters = { ...params.worldCharacters };

  const resolveCharacter = indexScheduleCharacters(worldCharacters);
  for (const entry of params.roster) {
    const identity = normalizeIdentity(entry.name);
    const characterId = resolveCharacter(entry.id, entry.name);
    if (!characterId) continue;
    const character = worldCharacters[characterId];
    const locationIds = Array.from(new Set([
      entry.primaryLocationId,
      ...(entry.frequentLocationIds || []),
    ].filter(Boolean))) as string[];
    const actionsByLocationId = new Map<string, WorldCharacterScheduleAction>();
    const actions = locationIds.flatMap((locationId) => {
      const scene = sceneByLocationId.get(locationId);
      if (!scene) return [];
      const patches = (scene.hotspots || []).filter(hotspot => {
        if (hotspot.type !== "visual_patch" || !hotspot.characterStateId) return false;
        const id = getHotspotWorldCharacterId(hotspot);
        if (id === entry.id || id === characterId) return true;
        const owner = id && resolveCharacter(id);
        if (owner) return owner === characterId;
        return resolveCharacter("", hotspot.characterName || hotspot.entityName) === characterId;
      });
      const patch = patches.find((hotspot) =>
        scene.id === character.currentSceneId && hotspot.characterStateId === character.currentStateId,
      ) || patches[0];
      if (!patch?.characterStateId) return [];
      const action = {
        id: patch.characterStateId,
        regionId: String(scene.state?.flags?.presetRegionId || "creator_world"),
        sceneId: scene.id,
        locationKey: scene.locationKey,
        stateId: patch.characterStateId,
        stateLabel: String(patch.label || "").replace(/^.*?[：:]/, "").trim() || "在场",
      } satisfies WorldCharacterScheduleAction;
      actionsByLocationId.set(locationId, action);
      return [action];
    });
    if (!actions.length) continue;
    const profile = params.profiles?.find(candidate => candidate.id === entry.id)
      ?? params.profiles?.find(candidate => candidate.id === character.profileId)
      ?? params.profiles?.find(candidate => normalizeIdentity(candidate.name) === identity);
    const core = normalizeCreatorCoreSchedule(profile?.coreSchedule ?? entry.coreSchedule, actionsByLocationId.keys());
    // Keep independent rules and legacy overrides of untyped shifts.
    const routine = character.routineProfile || profile?.routineProfile;
    const typed = core.filter(b => b.kind);
    const rules = (routine?.rules || []).filter(rule => !rule.fromCore && !typed.some(b => b.id === rule.id));
    for (const block of typed) {
      const scene = sceneByLocationId.get(block.locationId)!;
      rules.push({ ...block, kind: block.kind!, fromCore: true, sceneId: scene.id, locationName: scene.title });
    }
    const activityLocations = normalizeActivityLocations(
      actions.map((action) => ({
        sceneId: action.sceneId,
        locationKey: action.locationKey,
        title: params.scenesById[action.sceneId]?.title || action.locationKey,
        weight: Math.max(1, Math.min(1000, Math.round(
          Number(entry.activityLocationWeights?.[locationIds.find((locationId) => sceneByLocationId.get(locationId)?.id === action.sceneId) || ""])
            || (action.sceneId === sceneByLocationId.get(entry.primaryLocationId || "")?.id ? 100 : 70),
        ))),
        source: "scene" as const,
        updatedAt: now,
      })),
      character.activityLocations,
    );
    // Roster projection may move the initial position without changing the last package's state.
    const currentAction = actions.find((action) => action.sceneId === character.currentSceneId);
    worldCharacters[characterId] = {
      ...character,
      ...(currentAction && currentAction.stateId !== character.currentStateId
        ? { currentStateId: currentAction.stateId, currentStateLabel: currentAction.stateLabel }
        : {}),
      activityLocations,
      ...(typed.length || routine?.rules?.some(rule => rule.fromCore) ? { routineProfile: { ...routine, rules } } : {}),
      mobilityMode: "mobile",
      autoMove: true,
      schedule: {
        version: 1,
        regionId: `creator_world_${params.scenarioId}`,
        actions,
        blocks: buildCreatorScheduleBlocks(core, actionsByLocationId),
      },
      updatedAt: Math.max(character.updatedAt || 0, now),
    };
    changed = true;
  }

  if (!changed) {
    return {
      worldCharacters: params.worldCharacters,
      scenesById: params.scenesById,
      changed: false,
    };
  }
  const settled = settleCharacterSchedules({ worldCharacters, scenesById: params.scenesById,
    totalMinutes: params.totalMinutes, now, force: true });
  return { ...settled, changed: true };
}

function stableNumber(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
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

function chooseScheduledAction(characterId: string, schedule: WorldCharacterSchedule, totalMinutes: number) {
  const safeTotalMinutes = Math.max(0, Math.floor(Number(totalMinutes) || 0));
  const dayIndex = Math.floor(safeTotalMinutes / 1440);
  const minuteOfDay = safeTotalMinutes % 1440;
  const block = schedule.blocks.find((candidate) => blockContainsMinute(candidate, minuteOfDay));
  if (!block) return null;
  const occurrenceDay = block.startMinute > block.endMinute && minuteOfDay < block.endMinute
    ? dayIndex - 1
    : dayIndex;
  const occurrenceKey = `${schedule.regionId}:${characterId}:${block.id}:${occurrenceDay}`;
  const totalWeight = block.candidates.reduce((sum, candidate) => sum + Math.max(1, candidate.weight), 0);
  let roll = stableNumber(occurrenceKey) % Math.max(1, totalWeight);
  let selectedActionId = block.candidates[0]?.actionId || "";
  for (const candidate of block.candidates) {
    const weight = Math.max(1, candidate.weight);
    if (roll < weight) {
      selectedActionId = candidate.actionId;
      break;
    }
    roll -= weight;
  }
  const action = schedule.actions.find((candidate) => candidate.id === selectedActionId);
  return action ? { action, occurrenceKey } : null;
}

function hotspotScheduleVisibility(
  hotspot: SceneHotspot,
  scene: SceneSnapshot,
  worldCharacters: Record<string, WorldCharacterState>,
) {
  const characterId = getHotspotWorldCharacterId(hotspot);
  const character = characterId ? worldCharacters[characterId] : null;
  if (!character || !hotspot.characterStateId) return null;
  if (isFollowingPlayer(character)) return false;
  return character.presence !== "nearby" && character.presence !== "away"
    && character.currentSceneId === scene.id && character.currentStateId === hotspot.characterStateId;
}

function projectSchedulesToScene(
  scene: SceneSnapshot,
  worldCharacters: Record<string, WorldCharacterState>,
) {
  let changed = false;
  const hotspots = (scene.hotspots || []).map((hotspot) => {
    const visible = hotspotScheduleVisibility(hotspot, scene, worldCharacters);
    if (visible === null) return hotspot;
    if (hotspot.type === "visual_patch") {
      if (hotspot.patchVisible === visible && hotspot.visible !== false) return hotspot;
      changed = true;
      return { ...hotspot, visible: true, patchVisible: visible };
    }
    if (hotspot.type === "dialogue") {
      if (hotspot.visible === visible) return hotspot;
      changed = true;
      return { ...hotspot, visible };
    }
    return hotspot;
  });
  const objects = (scene.objects || []).map((object) => {
    const characterId = String(object.state?.characterId || "");
    const stateId = String(object.state?.stateId || "");
    const character = characterId ? worldCharacters[characterId] : null;
    if (!character?.schedule || !stateId) return object;
    const visible = !isFollowingPlayer(character) && character.presence !== "nearby" && character.presence !== "away"
      && character.currentSceneId === scene.id && character.currentStateId === stateId;
    if (object.state?.visible === visible) return object;
    changed = true;
    return { ...object, state: { ...(object.state || {}), visible } };
  });
  return changed ? { ...scene, hotspots, objects } : scene;
}

export function projectCharacterPresenceToScenes(params: {
  scenesById: Record<string, SceneSnapshot>;
  worldCharacters: Record<string, WorldCharacterState>;
  totalMinutes?: number;
  activeDialogueCharacterIds?: string[];
}) {
  const resolved = resolveCharacterSceneConflicts(params);
  let changed = false;
  const scenesById = Object.fromEntries(
    Object.entries(resolved.scenesById).map(([sceneId, scene]) => {
      const projected = projectSchedulesToScene(scene, resolved.worldCharacters);
      if (projected !== scene) changed = true;
      return [sceneId, projected];
    }),
  );
  return { scenesById: changed ? scenesById : resolved.scenesById, worldCharacters: resolved.worldCharacters, changed: changed || resolved.changed };
}

export function hasFormalCharacterSchedule(character: WorldCharacterState | null | undefined) {
  // 跟随玩家期间作息让位；停止跟随后作息照常生效。
  return character?.schedule?.version === 1 &&
    character.schedule.actions.length > 0 &&
    !isFollowingPlayer(character);
}

export function settleCharacterSchedules(params: {
  worldCharacters: Record<string, WorldCharacterState>;
  scenesById: Record<string, SceneSnapshot>;
  totalMinutes: number;
  now?: number;
  force?: boolean;
  pinnedCharacterIds?: Iterable<string>;
}) {
  const now = params.now || Date.now();
  const pinnedIds = new Set(params.pinnedCharacterIds || []);
  let charactersChanged = false;
  const worldCharacters: Record<string, WorldCharacterState> = { ...params.worldCharacters };
  for (const [characterId, character] of Object.entries(params.worldCharacters)) {
    if (!hasFormalCharacterSchedule(character)) continue;
    if (pinnedIds.has(characterId)) continue;
    if (!params.force && character.currentSceneId) continue;
    const scheduleSource = character.schedule!;
    const selected = chooseScheduledAction(characterId, { ...scheduleSource,
      blocks: scheduleSource.blocks.filter(block => !isSoftScheduleMirror(character, block)),
    }, params.totalMinutes);
    if (!selected) continue;
    const { action, occurrenceKey } = selected;
    const schedule: WorldCharacterSchedule = {
      ...character.schedule!,
      lastOccurrenceKey: occurrenceKey,
      lastActionId: action.id,
      settledAtTotalMinutes: Math.max(0, Math.floor(Number(params.totalMinutes) || 0)),
    };
    const unchanged =
      character.currentSceneId === action.sceneId &&
      character.currentLocationKey === action.locationKey &&
      character.currentStateId === action.stateId &&
      character.currentStateLabel === action.stateLabel &&
      character.presence === "present" &&
      character.schedule?.lastOccurrenceKey === schedule.lastOccurrenceKey &&
      character.schedule?.lastActionId === schedule.lastActionId &&
      character.schedule?.settledAtTotalMinutes === schedule.settledAtTotalMinutes;
    if (unchanged) continue;
    worldCharacters[characterId] = {
      ...character,
      currentSceneId: action.sceneId,
      currentLocationKey: action.locationKey,
      currentStateId: action.stateId,
      currentStateLabel: action.stateLabel,
      presence: "present",
      schedule,
      updatedAt: now,
    };
    charactersChanged = true;
  }

  const projected = projectCharacterPresenceToScenes({ ...params, worldCharacters: charactersChanged ? worldCharacters : params.worldCharacters });
  return {
    ...projected,
    changed: charactersChanged || projected.changed,
  };
}

// Generation can take several minutes. Keep the latest live character and
// add only the locations created by this expansion, even for profile aliases.
export function mergeRegionCharacters(
  plan: RuntimeRegionPlan,
  live: Record<string, WorldCharacterState>,
  generated: Record<string, WorldCharacterState>,
  regionSceneIds: string[],
  startedAt: number,
) {
  const merged = { ...generated, ...live };
  if (!plan.characters.length) return merged;
  const resolveCharacter = indexScheduleCharacters(live);
  const region = new Set(regionSceneIds);
  for (const planned of plan.characters) {
    const id = planned.characterId;
    if (plan.version === 6 && "source" in planned && planned.source === "existing") {
      const key = resolveCharacter(id);
      if (!key) continue;
      const additions = generated[key]?.activityLocations?.filter(location => location.sceneId && region.has(location.sceneId));
      if (additions?.length) {
        merged[key] = {
          ...live[key],
          activityLocations: normalizeActivityLocations(additions, live[key].activityLocations),
          updatedAt: Math.max(live[key].updatedAt, generated[key].updatedAt),
        };
      }
    } else if (generated[id] && (!live[id] || live[id].updatedAt <= startedAt)) {
      merged[id] = generated[id];
    }
  }
  return merged;
}

export function materializeRuntimeRegionCharacterSchedules(params: {
  plan: RuntimeRegionPlan;
  scenesById: Record<string, SceneSnapshot>;
  worldCharacters: Record<string, WorldCharacterState>;
  previousWorldCharacters?: Record<string, WorldCharacterState>;
  totalMinutes: number;
  now?: number;
}) {
  const sceneByPlannedLocationId = new Map<string, SceneSnapshot>();
  for (const scene of Object.values(params.scenesById)) {
    const plannedLocationId = String(scene.state?.flags?.presetLocationId || "");
    if (plannedLocationId) sceneByPlannedLocationId.set(plannedLocationId, scene);
  }
  const worldCharacters = { ...params.worldCharacters };
  const now = params.now || Date.now();

  if (params.plan.version === 6) {
    const fastProgressive = params.plan.fastProgressive === true;
    const resolveCharacter = indexScheduleCharacters(worldCharacters);
    for (const characterPlan of params.plan.characters) {
      const worldCharacterKey = resolveCharacter(characterPlan.characterId, characterPlan.characterName);
      if (!worldCharacterKey) {
        throw new Error(`新区人物 ${characterPlan.characterName} 没有进入世界人物表，新区已取消提交。`);
      }
      const previous = characterPlan.source === "existing" ? params.previousWorldCharacters?.[worldCharacterKey] : undefined;
      const existing = previous || worldCharacters[worldCharacterKey];
      const actions: WorldCharacterScheduleAction[] = characterPlan.actions.map((actionPlan) => {
        const scene = sceneByPlannedLocationId.get(actionPlan.sceneId);
        if (!scene) throw new Error(`${characterPlan.characterName} 的贴片找不到真实场景。`);
        const matchingPatch = (scene.hotspots || []).find((hotspot) =>
          hotspot.type === "visual_patch" &&
          hotspot.characterStateId === actionPlan.id &&
          (hotspot.characterId === characterPlan.characterId ||
            resolveCharacter(getHotspotWorldCharacterId(hotspot) || "", hotspot.characterName) === worldCharacterKey) &&
          Boolean(hotspot.patchImageUrl && hotspot.patchTextureRect),
        );
        if (!matchingPatch && !fastProgressive) {
          throw new Error(`${characterPlan.characterName} 在“${scene.title}”没有生成真实可贴回的人物贴片。`);
        }
        return {
          id: actionPlan.id,
          regionId: params.plan.id,
          sceneId: scene.id,
          locationKey: scene.locationKey,
          stateId: actionPlan.id,
          stateLabel: actionPlan.stateLabel,
        };
      });
      const actionByPlannedSceneId = new Map(
        characterPlan.actions.map((actionPlan, index) => [actionPlan.sceneId, actions[index]]),
      );
      const plannedActivityLocations = characterPlan.activityLocations.map((location) => {
        const generatedScene = sceneByPlannedLocationId.get(location.sceneId);
        return {
          sceneId: generatedScene?.id || location.sceneId,
          locationKey: generatedScene?.locationKey || location.locationKey || location.sceneId,
          title: generatedScene?.title || location.title,
          weight: location.weight,
          source: "ai" as const,
          updatedAt: now,
        };
      });
      const activityLocations = characterPlan.source === "existing"
        ? normalizeActivityLocations(plannedActivityLocations, existing.activityLocations)
        : normalizeActivityLocations(plannedActivityLocations, []);
      // This collection contains only the expansion. A character outside it
      // still has a valid location in the full world, including an absence.
      if (previous) {
        worldCharacters[worldCharacterKey] = { ...previous, activityLocations, updatedAt: now };
        continue;
      }
      const fixedSchedule = characterPlan.schedule.length
        ? {
            version: 1 as const,
            regionId: params.plan.id,
            actions,
            blocks: characterPlan.schedule.map((block) => ({
              id: block.id,
              startMinute: block.startMinute,
              endMinute: block.endMinute,
              candidates: block.candidates.map((candidate) => ({ ...candidate })),
            })),
          }
        : characterPlan.source === "existing"
          ? existing.schedule
          : undefined;
      const hasValidCurrentScene = Boolean(
        existing.currentSceneId && params.scenesById[String(existing.currentSceneId)],
      );
      const currentLocation = hasValidCurrentScene
        ? null
        : activityLocations.find((location) => Boolean(params.scenesById[String(location.sceneId || "")])) ||
          activityLocations[0];
      const currentAction = currentLocation
        ? actions.find((action) => action.sceneId === currentLocation.sceneId)
        : null;
      worldCharacters[worldCharacterKey] = {
        ...existing,
        id: existing.id || worldCharacterKey,
        profileId: existing.profileId || characterPlan.characterId,
        name: characterPlan.characterName,
        relationshipValue: Number.isFinite(existing.relationshipValue)
          ? existing.relationshipValue
          : 0,
        homeSceneId: existing.homeSceneId || currentLocation?.sceneId || null,
        homeLocationKey: existing.homeLocationKey || currentLocation?.locationKey || null,
        currentSceneId: hasValidCurrentScene ? existing.currentSceneId : currentLocation?.sceneId || null,
        currentLocationKey: hasValidCurrentScene
          ? existing.currentLocationKey
          : currentLocation?.locationKey || null,
        currentStateId: existing.currentStateId || currentAction?.stateId || null,
        currentStateLabel: existing.currentStateLabel || currentAction?.stateLabel || null,
        presence: existing.presence || "present",
        mobilityMode: characterPlan.source === "existing" ? existing.mobilityMode : "mobile",
        autoMove: characterPlan.source === "existing" ? existing.autoMove : true,
        activityLocations,
        schedule: characterPlan.source === "existing" ? existing.schedule : fixedSchedule,
        updatedAt: now,
      };
    }
    const projected = projectCharacterPresenceToScenes({
      scenesById: params.scenesById,
      worldCharacters,
      totalMinutes: params.totalMinutes,
    });
    return {
      worldCharacters: projected.worldCharacters,
      scenesById: projected.scenesById,
      changed: true,
    };
  }

  for (const characterPlan of params.plan.characters) {
    const existing = worldCharacters[characterPlan.characterId];
    if (!existing) {
      throw new Error(`区域人物 ${characterPlan.characterName} 没有进入 worldCharacters，区域已取消提交。`);
    }
    const actions: WorldCharacterScheduleAction[] = characterPlan.actions.map((actionPlan) => {
      const scene = sceneByPlannedLocationId.get(actionPlan.sceneId);
      if (!scene) throw new Error(`${characterPlan.characterName} 的动作 ${actionPlan.stateLabel} 找不到真实场景。`);
      const matchingPatch = (scene.hotspots || []).find((hotspot) =>
        hotspot.type === "visual_patch" &&
        hotspot.characterStateId === actionPlan.id &&
        getHotspotWorldCharacterId(hotspot) === characterPlan.characterId &&
        Boolean(hotspot.patchImageUrl && hotspot.patchTextureRect),
      );
      if (!matchingPatch) {
        throw new Error(`${characterPlan.characterName} 的动作 ${actionPlan.stateLabel} 没有生成真实可贴回的人物贴片。`);
      }
      return {
        id: actionPlan.id,
        regionId: params.plan.id,
        sceneId: scene.id,
        locationKey: scene.locationKey,
        stateId: actionPlan.id,
        stateLabel: actionPlan.stateLabel,
      };
    });
    worldCharacters[characterPlan.characterId] = {
      ...existing,
      id: characterPlan.characterId,
      name: characterPlan.characterName,
      mobilityMode: "fixed",
      autoMove: false,
      schedule: {
        version: 1,
        regionId: params.plan.id,
        actions,
        blocks: characterPlan.schedule.map((block) => ({
          id: block.id,
          startMinute: block.startMinute,
          endMinute: block.endMinute,
          candidates: block.candidates.map((candidate) => ({ ...candidate })),
        })),
      },
      updatedAt: now,
    };
  }

  return settleCharacterSchedules({
    worldCharacters,
    scenesById: params.scenesById,
    totalMinutes: params.totalMinutes,
    now,
    force: true,
  });
}
