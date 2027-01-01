import type { SceneHotspot, SceneSnapshot } from "../../types/game";
import { getEquivalentImageIds } from "../../../shared/characterPatchFreshness";

// Check the playable links, not just the roster. Do not treat a broken link as
// a missing image in the paid generation queue: the original art may be intact.
export function creatorPatchLinkProblem(scene: SceneSnapshot, patch: SceneHotspot) {
  if (patch.type !== "visual_patch" || patch.entityKind !== "character" || !patch.characterStatePackageId) return;
  const images = scene.imageVariants || [];
  const active = scene.activeImageId;
  const matches = (hotspot: SceneHotspot) => !hotspot.baseImageId || !active || hotspot.baseImageId === active
    || getEquivalentImageIds(active, images).has(hotspot.baseImageId);
  if ((patch.sourceSceneId && patch.sourceSceneId !== scene.id) || !matches(patch)) return "人物贴片与当前场景不匹配";
  // Older packages did not always have linked dialogue or scene objects.
  if (patch.interactionMode !== "dialogue" || (!patch.patchImageId && !patch.sourceDesignKey)) return;
  if (!patch.patchImageUrl?.trim() || !patch.baseImageId || !images.some(image => image.id === active && image.url)) {
    return "人物贴片或底图缺失";
  }
  const linked = (scene.hotspots || []).filter(h => h.type === "dialogue" && h.linkedPatchHotspotId === patch.id);
  const dialogue = linked[0];
  if (linked.length !== 1 || dialogue.characterId !== patch.characterId || dialogue.characterStateId !== patch.characterStateId
    || dialogue.characterStatePackageId !== patch.characterStatePackageId || !dialogue.baseImageId || !matches(dialogue)
    || (dialogue.sourceSceneId && dialogue.sourceSceneId !== scene.id)) return "配套对话入口缺失或不匹配";
  if (![patch.id, dialogue.id].every(id => scene.objects?.some(object => object.id === id))) return "人物互动对象缺失";
}
