import type { Scenario, ScenarioCharacterProfile, SceneHotspot, SceneSnapshot, WorldCharacterArtReference, WorldCharacterState } from '../types/game';
import { CHARACTER_RUNTIME_V6 } from './characterAnimationAssets';
import { getScenarioCharacterReferenceCalmPortrait } from './worldCharacters';

// P12: suspend pose swaps in play, not facial animation or the author's library.
export const USE_SECONDARY_STAGE_ART = false;

export function gameplayBasePortrait(profile?: ScenarioCharacterProfile, actor?: WorldCharacterState) {
  if (USE_SECONDARY_STAGE_ART) return null;
  // A previous beat's variant id is not a wardrobe choice.
  const identity = profile?.referenceImages?.some(r => r.usage === 'style')
    ? { ...profile, referenceImages: profile.referenceImages.filter(r => r.usage !== 'style') }
    : profile;
  return getScenarioCharacterReferenceCalmPortrait(identity, undefined, actor && { artProfile: actor.artProfile });
}

// A save owns its outfit and state. Only follow a reviewed cutout of the very
// same drawing, with its own matching animation, without migrating the save.
export function displayCharacters(scenario: Scenario, saved: Record<string, WorldCharacterState>) {
  if (!scenario.characterAnimations?.length) return saved;
  const profiles = new Map(scenario.characterProfiles?.map(p => [p.id, p]));
  let result = saved;
  for (const [key, actor] of Object.entries(saved)) {
    const profile = profiles.get(actor.profileId || actor.id);
    const art = actor.artProfile;
    if (!profile || !art?.references?.length) continue;
    const profileId = profile.id;
    let follow = actor.followPortrait;
    const references = art.references.map(ref => {
      const source = profile.referenceImages?.find(r => r.id === ref.id && r.image === ref.image);
      if (!source) return ref;
      function repair<T extends WorldCharacterArtReference>(old: T, next: WorldCharacterArtReference | undefined, base: boolean): T {
        if (!next?.cutoutImage || !old.cutoutImage || next.cutoutImage === old.cutoutImage || next.image !== old.image ||
            next.cutoutMeta?.method !== 'source_color_recovery_v1' || next.cutoutMeta.qualityStatus !== 'reviewed' ||
            !(Number(next.cutoutMeta.createdAt) > Number(old.cutoutMeta?.createdAt))) return old;
        const bindings = scenario.characterAnimations?.filter(b => b.characterId === profileId &&
          b.portraitKind === (base ? 'reference' : 'variant') && b.portraitId === next.id &&
          b.source === next.cutoutImage && b.runtimeVersion === CHARACTER_RUNTIME_V6);
        if (bindings?.length !== 1) return old;
        if (follow?.src === old.cutoutImage && (!follow.profileId || follow.profileId === profileId) &&
            (!follow.portraitId || follow.portraitId === old.id || follow.portraitId === next.id)) {
          follow = { ...follow, src: next.cutoutImage };
        }
        return { ...old, cutoutImage: next.cutoutImage, cutoutMeta: next.cutoutMeta };
      }
      const updated = repair(ref, source, true);
      const variants = ref.portraitVariants?.map(v => {
        if (v.sourceReferenceImageId !== ref.id) return v;
        if (v.id === `portrait_reference_${ref.id}_calm`) return repair(v, source, true);
        return repair(v, profile.portraitVariants?.find(n => n.id === v.id && n.sourceReferenceImageId === ref.id), false);
      });
      return variants?.some((v, i) => v !== ref.portraitVariants![i]) ? { ...updated, portraitVariants: variants } : updated;
    });
    if (references.every((r, i) => r === art.references![i])) continue;
    if (result === saved) result = { ...saved };
    result[key] = { ...actor, artProfile: { ...art, references }, followPortrait: follow };
  }
  return result;
}

// Old event pages can bypass the normal selection. Resolve only a known
// variant of this exact source, never substitute an unrelated costume.
export function relaxedStagePortrait(scenario: Scenario, characterId: string | undefined, portraitId: string | undefined, src: string) {
  if (!characterId || !src) return;
  const profile = scenario.characterProfiles?.find(p => p.id === characterId);
  const state = profile?.portraitVariants?.find(v => (!portraitId || v.id === portraitId) && (v.cutoutImage === src || v.image === src));
  if (!state?.sourceReferenceImageId) return;
  if (USE_SECONDARY_STAGE_ART && (state.variantRole !== 'state' || !/^(警惕|警觉|戒备|防备)$/.test(state.mood || state.label) ||
      !state.prompt?.includes('用清楚的身体动作和面部表情表现'))) return;
  const base = profile?.referenceImages?.find(r => r.id === state.sourceReferenceImageId);
  if (base && (base.cutoutImage || base.image)) return { src: base.cutoutImage || base.image, portraitId: base.id };
}

function redrawPosition(h: SceneHotspot) {
  const { x, y, yaw, pitch, width, height, bounds } = h;
  if (!bounds || ![x, y, yaw, pitch, width, height, bounds.minYaw, bounds.maxYaw, bounds.minPitch, bounds.maxPitch,
    bounds.minX, bounds.maxX, bounds.minY, bounds.maxY].every(Number.isFinite) ||
    !width || !height || width <= 0 || height <= 0 || width > 1 || height > 1 || x < 0 || x > 1 || y < 0 || y > 1) return;
  return { x, y, yaw, pitch, width, height, bounds };
}

// An explicit replacement link distinguishes a reviewed repair from a player's edit.
export function displayScenePatches(scenario: Scenario, scene: SceneSnapshot): SceneSnapshot {
  if (!scene.activeImageId || !scene.hotspots?.length) return scene;
  const base = scene.imageVariants.find(i => i.id === scene.activeImageId)?.url;
  if (!base) return scene;
  const original = scenario.openingScenes?.flatMap(o => [o.scene, ...(o.scenes || [])]).find(s =>
    s.id === scene.id && s.imageVariants.some(i => i.id === scene.activeImageId && i.url === base));
  const repairs = original?.hotspots?.filter(h => h.type === 'visual_patch' && h.replacesPatchImageUrl);
  if (!original || !repairs?.length) return scene;
  const moved = new Map<string, SceneHotspot>();
  let imageVariants = scene.imageVariants;
  const hotspots = scene.hotspots.map(h => {
    if (h.type !== 'visual_patch' || !h.characterId || !h.characterStateId || !h.baseImageId ||
        !scene.imageVariants.some(i => i.id === h.baseImageId && i.url === base)) return h;
    const fix = repairs.find(r => r.characterStatePackageId === h.characterStatePackageId &&
      r.sourceDesignKey === h.sourceDesignKey && r.id === h.id && r.characterId === h.characterId && r.characterStateId === h.characterStateId &&
      r.baseImageId === h.baseImageId && r.replacesPatchImageUrl === h.patchImageUrl);
    if (!fix?.patchImageUrl || !fix.patchSilhouetteUrl || !fix.patchTextureRect || !fix.patchImageSize) return h;
    const { patchImageUrl, patchImageSize, patchTextureRect, patchSilhouetteUrl, patchImageId } = fix;
    const updated = { ...h, patchImageUrl, patchImageSize, patchTextureRect, patchSilhouetteUrl, patchImageId };
    if (!fix.reviewedRedraw) return updated;
    const position = redrawPosition(fix);
    const material = original.imageVariants.find(i => i.id === patchImageId && i.transient && i.url &&
      i.ownerSceneId === scene.id && i.sourceImageId === h.baseImageId);
    if (!position || !material || patchImageSize.width !== patchTextureRect.width || patchImageSize.height !== patchTextureRect.height) return h;
    const existing = imageVariants.find(i => i.id === patchImageId);
    if (existing && (existing.url !== material.url || !existing.transient || existing.sourceImageId !== h.baseImageId)) return h;
    if (!existing) imageVariants = [...imageVariants, material];
    moved.set(h.id, fix);
    return { ...updated, ...position };
  });
  if (!hotspots.some((h, i) => h !== scene.hotspots![i])) return scene;
  // Linked dialogue may precede the patch in a save. Keep its history and visibility.
  if (moved.size) hotspots.forEach((h, index) => {
    if (h.type !== 'dialogue' || !h.linkedPatchHotspotId) return;
    const fix = moved.get(h.linkedPatchHotspotId);
    if (fix && fix.characterId === h.characterId && fix.characterStateId === h.characterStateId &&
        fix.characterStatePackageId === h.characterStatePackageId && fix.baseImageId === h.baseImageId) {
      hotspots[index] = { ...h, ...redrawPosition(fix) };
    }
  });
  return { ...scene, hotspots, imageVariants };
}
