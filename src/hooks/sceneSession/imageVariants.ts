import type { SceneImageVariant, SceneSnapshot } from "../../types/game";

export function isFallbackImageVariant(image: SceneImageVariant | null | undefined) {
  return Boolean(
    image?.error ||
      image?.url?.startsWith("data:image/svg+xml") ||
      image?.url?.includes("Fallback/Error"),
  );
}

export function getUsableImageVariants(scene: SceneSnapshot | null | undefined) {
  return (scene?.imageVariants || []).filter(
    (image) =>
      !isFallbackImageVariant(image) &&
      !image.patchOfHotspotId &&
      !image.sourceImageId,
  );
}

export function getDurableImageVariants(scene: SceneSnapshot | null | undefined) {
  return getUsableImageVariants(scene).filter((image) => !image.transient);
}

export function imageHasExplicitOwner(image: SceneImageVariant) {
  return Boolean(image.ownerSceneId || image.ownerLocationKey);
}

export function imageExplicitlyBelongsToScene(
  image: SceneImageVariant,
  scene: SceneSnapshot | null | undefined,
) {
  if (!scene || image.transient) return false;
  if (image.ownerSceneId) return image.ownerSceneId === scene.id;
  if (image.ownerLocationKey) return image.ownerLocationKey === scene.locationKey;
  return false;
}

export function hasExplicitOwnedImage(scene: SceneSnapshot | null | undefined) {
  return getUsableImageVariants(scene).some((image) =>
    imageExplicitlyBelongsToScene(image, scene),
  );
}

export function imageBelongsToScene(
  image: SceneImageVariant,
  scene: SceneSnapshot | null | undefined,
) {
  if (!scene) return false;
  if (image.transient) return false;
  if (imageHasExplicitOwner(image)) {
    return imageExplicitlyBelongsToScene(image, scene);
  }
  return !hasExplicitOwnedImage(scene);
}

export function getOwnedImageVariants(scene: SceneSnapshot | null | undefined) {
  return getUsableImageVariants(scene).filter((image) =>
    imageBelongsToScene(image, scene),
  );
}

export function getActiveImage(
  scene: SceneSnapshot | null,
  segmentIndex = 0,
): SceneImageVariant | null {
  const ownedImages = getOwnedImageVariants(scene);
  const usableImages = ownedImages.length ? ownedImages : getUsableImageVariants(scene);
  if (!usableImages.length) return null;
  const currentSegment = scene.segments?.[segmentIndex] || scene.segments?.[0];
  const desiredImageIndex = Number.isFinite(Number(currentSegment?.imageIndex))
    ? Number(currentSegment?.imageIndex)
    : 0;
  const indexedImages = usableImages.filter(
    (image) => (image.imageIndex ?? 0) === desiredImageIndex,
  );
  const activeImage = scene.activeImageId
    ? usableImages.find((image) => image.id === scene.activeImageId)
    : null;

  if (activeImage) return activeImage;

  if (indexedImages.length > 0) {
    return indexedImages[indexedImages.length - 1];
  }

  return activeImage || usableImages[usableImages.length - 1] || null;
}

export function getRequiredImageIndexes(scene: SceneSnapshot) {
  const promptCount = Math.max(1, scene.imagePrompts?.length || 1);
  const indexes = new Set<number>();
  for (const segment of scene.segments || []) {
    const index = Number(segment.imageIndex);
    if (Number.isFinite(index)) {
      indexes.add(Math.min(promptCount - 1, Math.max(0, index)));
    }
  }
  if (indexes.size === 0) indexes.add(0);
  return [...indexes].sort((a, b) => a - b);
}

export function getSegmentImageIndex(scene: SceneSnapshot, segmentIndex = 0) {
  const promptCount = Math.max(1, scene.imagePrompts?.length || 1);
  const index = Number(scene.segments?.[segmentIndex]?.imageIndex);
  if (!Number.isFinite(index)) return 0;
  return Math.min(promptCount - 1, Math.max(0, index));
}
