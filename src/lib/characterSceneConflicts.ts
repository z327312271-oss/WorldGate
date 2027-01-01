import type { SceneHotspot, SceneSnapshot, WorldCharacterState } from "../types/game";
import { getEquivalentImageIds } from "../../shared/characterPatchFreshness";
import { chooseSceneIslands } from "./chooseSceneIslands";
import { getHotspotWorldCharacterId, isFollowingPlayer } from "./worldCharacters";

export function compatibleScenePatchPreview(hotspots: SceneHotspot[]) {
  const candidates = hotspots.filter(h => h.patchVisible !== false && h.characterStatePackageId
    && h.characterStateId && Array.isArray(h.conflictingStateIds)).map(h => ({
      id: `${h.characterStatePackageId}:${h.characterStateId}`, hotspot: h,
      conflictingStateIds: h.conflictingStateIds!.map(id => `${h.characterStatePackageId}:${id}`),
    }));
  const kept = new Set(chooseSceneIslands(candidates).map(item => item.hotspot.id));
  const checked = new Set(candidates.map(item => item.hotspot.id));
  return hotspots.filter(h => !checked.has(h.id) || kept.has(h.id));
}

export function resolveCharacterSceneConflicts(params: {
  scenesById: Record<string, SceneSnapshot>;
  worldCharacters: Record<string, WorldCharacterState>;
  totalMinutes?: number;
  activeDialogueCharacterIds?: string[];
}) {
  let worldCharacters = params.worldCharacters;
  let scenesById = params.scenesById;
  const pinned = new Set(params.activeDialogueCharacterIds || []);
  for (const scene of Object.values(params.scenesById)) {
    // Clean backgrounds often have their own id even when the panorama is identical.
    // Resolve aliases lazily: most scenes have no conflicts or use the active id directly.
    let displayIds: Set<string> | undefined;
    const patches = (scene.hotspots || []).filter(patch => patch.type === "visual_patch"
      && Array.isArray(patch.conflictingStateIds) && patch.characterStateId && patch.characterStatePackageId
      && (!patch.baseImageId || !scene.activeImageId || patch.baseImageId === scene.activeImageId
        || (displayIds ??= getEquivalentImageIds(scene.activeImageId, scene.imageVariants || [], "display")).has(patch.baseImageId)));
    if (!patches.length) continue;
    const eligible = patches.flatMap(patch => {
      const characterId = getHotspotWorldCharacterId(patch);
      const person = characterId ? worldCharacters[characterId] : undefined;
      if (!person || isFollowingPlayer(person) || person.currentSceneId !== scene.id || person.currentStateId !== patch.characterStateId
        || (person.presence !== "present" && !(person.presence === "nearby"
          && person.sceneIslandSuppressed?.sceneId === scene.id && person.sceneIslandSuppressed.stateId === patch.characterStateId))) return [];
      const prefix = `${patch.characterStatePackageId}:`;
      return [{ id: prefix + patch.characterStateId, characterId: characterId!,
        stateId: patch.characterStateId!, conflictingStateIds: patch.conflictingStateIds!.map(id => prefix + id) }];
    }).sort((a, b) => a.id.localeCompare(b.id));
    const epoch = params.totalMinutes === undefined
      ? Number(scene.state?.flags?.sceneIslandPresenceEpoch) || 0
      : Math.floor(Math.max(0, params.totalMinutes) / 30);
    const offset = eligible.length ? epoch % eligible.length : 0;
    const sameEpoch = scene.state?.flags?.sceneIslandPresenceEpoch === epoch;
    const previous = scene.state?.flags?.sceneIslandReservations;
    const reserved = new Set(sameEpoch && Array.isArray(previous) ? previous : []);
    const rotated = [...eligible.slice(offset), ...eligible.slice(0, offset)].map(item => {
      const person = worldCharacters[item.characterId];
      const wait = person.sceneIslandSuppressed;
      const since = wait?.sceneId === scene.id && wait.stateId === item.stateId
        ? Math.min(wait.sinceEpoch ?? epoch, epoch) : epoch;
      const waited = epoch - since;
      // Re-projecting a scene (including a save reload) must not undo a turn
      // just granted to a speaker or to the center of a star-shaped conflict.
      const retained = sameEpoch && !wait && patches.some(p => p.characterStateId === item.stateId && p.patchVisible);
      const protectedTurn = retained && reserved.has(item.id);
      const speaking = pinned.has(item.characterId);
      return { ...item, speaking, retained, protectedTurn, waited, since, priority: speaking || protectedTurn || waited >= 3 };
    }).sort((a, b) => Number(b.speaking) - Number(a.speaking)
      || Number(b.protectedTurn) - Number(a.protectedTurn)
      || Number(b.retained) - Number(a.retained) || b.waited - a.waited);
    const winners = chooseSceneIslands(rotated);
    const reservations = winners.filter(item => item.priority).map(item => item.id).sort();
    const selected = new Set(winners.map(item => item.characterId));
    const eligibleIds = new Set(eligible.map(item => item.characterId));
    for (const item of rotated) {
      const person = worldCharacters[item.characterId];
      const visible = selected.has(item.characterId);
      if ((visible && person.presence === "present" && !person.sceneIslandSuppressed)
        || (!visible && person.presence === "nearby" && person.sceneIslandSuppressed?.sceneId === scene.id
          && person.sceneIslandSuppressed.stateId === item.stateId
          && person.sceneIslandSuppressed.sinceEpoch === item.since)) continue;
      if (worldCharacters === params.worldCharacters) worldCharacters = { ...worldCharacters };
      worldCharacters[item.characterId] = {
        ...person, presence: visible ? "present" : "nearby",
        sceneIslandSuppressed: visible ? undefined : { sceneId: scene.id, stateId: item.stateId, sinceEpoch: item.since },
      };
    }
    let changed = false;
    const hotspots = (scene.hotspots || []).map(hotspot => {
      const personId = getHotspotWorldCharacterId(hotspot);
      if (!personId || !eligibleIds.has(personId) || !hotspot.characterStateId) return hotspot;
      const visible = selected.has(personId) && hotspot.characterStateId === worldCharacters[personId].currentStateId;
      if (hotspot.type === "visual_patch") {
        if (hotspot.patchVisible === visible) return hotspot;
        changed = true;
        return { ...hotspot, patchVisible: visible };
      }
      if (hotspot.type === "dialogue" && hotspot.visible !== visible) { changed = true; return { ...hotspot, visible }; }
      return hotspot;
    });
    const objects = (scene.objects || []).map(object => {
      const id = String(object.state?.characterId || "");
      if (!eligibleIds.has(id) || !object.state?.stateId) return object;
      const visible = selected.has(id) && object.state.stateId === worldCharacters[id].currentStateId;
      if (object.state.visible === visible) return object;
      changed = true;
      return { ...object, state: { ...object.state, visible } };
    });
    const reservationChanged = reservations.length !== reserved.size || reservations.some(id => !reserved.has(id));
    if (changed || !sameEpoch || reservationChanged) {
      if (scenesById === params.scenesById) scenesById = { ...scenesById };
      scenesById[scene.id] = {
        ...scene, hotspots, objects,
        state: { ...scene.state, flags: { ...scene.state?.flags, sceneIslandPresenceEpoch: epoch,
          sceneIslandReservations: reservations.length ? reservations : undefined } },
      };
    }
  }
  return { scenesById, worldCharacters, changed: scenesById !== params.scenesById || worldCharacters !== params.worldCharacters };
}
