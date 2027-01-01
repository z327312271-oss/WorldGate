import { getAvailableAdjacentMapTargets, type AvailableMapGridTarget } from "../../lib/worldExtensions";
import type { IllustratedRegionMapTile } from "../../types/game";

type Inputs = {
  currentSceneMapTile: IllustratedRegionMapTile | null;
  illustratedRegionMaps: IllustratedRegionMapTile[];
  currentSceneMapSpaceId: string;
  runtimeRegionTargetGrid: {
    gridX: number;
    gridY: number;
  } | null;
};

export function useRuntimeRegionTargets({ currentSceneMapTile, illustratedRegionMaps, currentSceneMapSpaceId, runtimeRegionTargetGrid }: Inputs) {
  const runtimeRegionAdjacentTargets: AvailableMapGridTarget[] = currentSceneMapTile
    ? getAvailableAdjacentMapTargets({
        tiles: illustratedRegionMaps,
        sourceTileId: currentSceneMapTile.id,
        mapSpaceId: currentSceneMapSpaceId,
      })
    : [];

  const selectedRuntimeRegionTarget = runtimeRegionAdjacentTargets.find(
    (target) =>
      target.gridX === runtimeRegionTargetGrid?.gridX &&
      target.gridY === runtimeRegionTargetGrid?.gridY,
  ) || null;

  return { runtimeRegionAdjacentTargets, selectedRuntimeRegionTarget };
}
