import type { DirectorEventBoard, SceneSnapshot, WorldCharacterState, WorldState } from "../../types/game";
import { applyMechanicalScenePresence, normalizeOpeningLedgers, normalizeSceneObjectsForWorldRules } from "../../lib/scenePresence";
import { normalizeWorldState } from "../../lib/worldState";
import { ensureLightSceneObjectHotspots } from "./lightPlacement";
import { normalizeOpeningHotspotTarget } from "./openingSession";
import { recoverGeneratedEntranceHotspots } from "./sceneRecovery";

// Only the starting scene rolls presence. Other locations see the same people,
// items and pending events, with no entrance recovery from the previous world.
export function prepareOpeningPresence(
  scenes: SceneSnapshot[], characters: Record<string, WorldCharacterState>, worldState: WorldState,
  eventBoard: DirectorEventBoard, now: number,
) {
  const ids = new Set(scenes.map(scene => scene.id));
  const prepared = scenes.map(scene => normalizeSceneObjectsForWorldRules({
    ...scene,
    hotspots: (scene.hotspots || []).map(hotspot => normalizeOpeningHotspotTarget(hotspot, ids)),
  }));
  const first = applyMechanicalScenePresence({ scene: prepared[0], worldCharacters: characters, worldState, eventBoard, now });
  const byId = Object.fromEntries(prepared.map(scene => [scene.id, scene]));
  const remaining = prepared.slice(1).map(scene => normalizeSceneObjectsForWorldRules(
    ensureLightSceneObjectHotspots(recoverGeneratedEntranceHotspots(scene, byId)),
  ));
  const others = normalizeOpeningLedgers(remaining, {
    worldCharacters: first.worldCharacters, worldState: normalizeWorldState(worldState), eventBoard,
  });
  return { scenes: [first.scene, ...others], worldCharacters: first.worldCharacters };
}
