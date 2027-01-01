import { useMemo } from "react";
import type { SceneHotspot } from "../../types/game";

type Inputs = {
  isCreatorMode: boolean;
  compositionHotspots: SceneHotspot[];
  creatorPreviewPatchId: string | null;
  versionScopedHotspots: SceneHotspot[];
  creatorCharacterPatchesVisible: boolean;
};

export function useSceneCharacterVisibility({ isCreatorMode, compositionHotspots, creatorPreviewPatchId, versionScopedHotspots, creatorCharacterPatchesVisible }: Inputs) {
  const displayCompositionHotspots = useMemo(() => {
    if (!isCreatorMode) return compositionHotspots;
    const nonCharacterPatches = compositionHotspots.filter(
      (hotspot) => !hotspot.characterStatePackageId,
    );
    if (creatorPreviewPatchId) {
      const previewPatch = versionScopedHotspots.find(
        (hotspot) =>
          hotspot.id === creatorPreviewPatchId &&
          hotspot.type === "visual_patch" &&
          hotspot.patchImageUrl &&
          hotspot.patchTextureRect,
      );
      return previewPatch
        ? [...nonCharacterPatches, { ...previewPatch, patchVisible: true }]
        : nonCharacterPatches;
    }
    return creatorCharacterPatchesVisible
      ? compositionHotspots
      : nonCharacterPatches;
  }, [
    compositionHotspots,
    creatorCharacterPatchesVisible,
    creatorPreviewPatchId,
    isCreatorMode,
    versionScopedHotspots,
  ]);

  return { displayCompositionHotspots };
}
