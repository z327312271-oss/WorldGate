import type { SceneImageVariant } from "../types/game";

export const MAX_PANORAMA_REFERENCE_DEPTH = 3;

export function getPanoramaReferenceDepth(
  image: Pick<SceneImageVariant, "panoramaReferenceDepth"> | null | undefined,
) {
  const depth = Number(image?.panoramaReferenceDepth);
  return Number.isFinite(depth) ? Math.max(0, Math.floor(depth)) : 0;
}

export function getNextPanoramaReferenceLineage(
  sourceImage:
    | Pick<SceneImageVariant, "id" | "panoramaReferenceDepth">
    | { id?: string; panoramaReferenceDepth?: number }
    | null
    | undefined,
  options: { forceImageReference?: boolean } = {},
) {
  if (!sourceImage) {
    return {
      mode: "text" as const,
      depth: 0,
      parentImageId: undefined,
    };
  }
  const sourceDepth = getPanoramaReferenceDepth(sourceImage);
  if (!options.forceImageReference && sourceDepth >= MAX_PANORAMA_REFERENCE_DEPTH) {
    return {
      mode: "text_reset" as const,
      depth: 0,
      parentImageId: sourceImage.id,
    };
  }
  return {
    mode: "image" as const,
    depth: sourceDepth + 1,
    parentImageId: sourceImage.id,
  };
}
