import type { Scenario, SceneSnapshot } from "../../types/game";
import { creatorPatchLinkProblem } from "./creatorPatchLinks";
import { syncReplacedOpeningPortraits } from "./openingPortraits";
import { findStaleCharacterPatches } from "../../../shared/characterPatchFreshness";

// Maintenance only: never synthesize an interaction from the display label.
// A partial import needs the matching source package, not just a panorama URL.
export function recoverCreatorOpeningLinks(current: Scenario, previous: Scenario) {
  if (!current.id || current.id !== previous.id) throw new Error("不能跨世界恢复人物记录");
  const result = structuredClone(current);
  const sources = new Map<string, SceneSnapshot[]>();
  for (const opening of previous.openingScenes || []) {
    for (const scene of [opening.scene, ...(opening.scenes || [])]) {
      const key = scene.id;
      sources.set(key, [...(sources.get(key) || []), scene]);
    }
  }
  const restored: string[] = [], portraits: string[] = [], skipped: string[] = [];
  for (const opening of result.openingScenes || []) {
    const characters = syncReplacedOpeningPortraits(result, opening.worldCharacters);
    for (const [id, c] of Object.entries(characters || {})) {
      if (c !== opening.worldCharacters?.[id]) portraits.push(c.name);
    }
    if (characters) opening.worldCharacters = characters;
    for (const scene of [opening.scene, ...(opening.scenes || [])]) {
      const active = scene.imageVariants.find(i => i.id === scene.activeImageId);
      for (const patch of scene.hotspots || []) {
        const problem = creatorPatchLinkProblem(scene, patch);
        if (!problem) continue;
        const name = `${scene.title} / ${patch.characterName || patch.id}`;
        const source = sources.get(patch.sourceSceneId || "") || [];
        const src = source[0];
        const loc = scene.state?.flags?.presetLocationId;
        if (!loc || source.length !== 1 || src.state?.flags?.presetLocationId !== loc || !active?.url || active.error) {
          skipped.push(`${name}：原场景不唯一或底图不可用`); continue;
        }
        const base = src.imageVariants.find(i => i.id === patch.baseImageId);
        const old = src.hotspots?.find(h => h.type === "visual_patch" && h.id === patch.id);
        const links = (src.hotspots || []).filter(h => h.type === "dialogue" && h.linkedPatchHotspotId === patch.id);
        const link = links[0];
        const mother = scene.imageVariants.find(i => i.id === patch.patchImageId);
        const original = src.imageVariants.find(i => i.id === patch.patchImageId);
        if (base?.url !== active.url || base.error || !old || !old.characterId || !old.patchImageUrl
          || old.characterId !== patch.characterId || old.characterStateId !== patch.characterStateId
          || old.characterStatePackageId !== patch.characterStatePackageId || old.patchImageUrl !== patch.patchImageUrl
          || old.sourceDesignKey !== patch.sourceDesignKey || old.baseImageId !== patch.baseImageId
          || old.patchImageId !== patch.patchImageId || links.length !== 1 || creatorPatchLinkProblem(src, old)
          || !mother?.url || mother.url !== original?.url || ![src.id, scene.id].includes(mother.ownerSceneId || "")
          || ![base.id, active.id].includes(mother.sourceImageId || "")) {
          skipped.push(`${name}：底图、人物或原包不符`); continue;
        }
        const ids = [patch.id, link.id];
        const objects = (src.objects || []).filter(o => ids.includes(o.id));
        if (objects.length !== 2 || new Set(objects.map(o => o.id)).size !== 2
          || scene.objects?.some(o => ids.includes(o.id)) || scene.hotspots?.some(h => h !== patch && (ids.includes(h.id) || h.linkedPatchHotspotId === patch.id))) {
          skipped.push(`${name}：现有记录冲突，未覆盖`); continue;
        }
        const binding = { baseImageId: active.id, sourceSceneId: scene.id };
        Object.assign(patch, binding);
        scene.hotspots!.push({ ...structuredClone(link), ...binding });
        (scene.objects ??= []).push(...structuredClone(objects));
        Object.assign(mother, { sourceImageId: active.id, ownerSceneId: scene.id, ownerLocationKey: scene.locationKey });
        if (creatorPatchLinkProblem(scene, patch) || findStaleCharacterPatches({
          scenes: [{ ...scene, hotspots: [patch] }], profiles: current.characterProfiles, worldCharacters: characters,
        }).length) throw new Error(`${name} 恢复后仍不匹配，取消输出`);
        restored.push(name);
      }
    }
  }
  return { result, restored, portraits, skipped };
}
