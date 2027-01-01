import type { IllustratedRegionMapTile, SceneMapNode, SceneSnapshot } from "../../types/game";
import { normalizeMapLocationKey } from "./mapHelpers";

// A regenerated world may contain several places with the same label. Preserve
// the original first-match order, including nodes without an assigned region.
function indexLocationNames(nodes: SceneMapNode[], scenes: Map<string, SceneSnapshot>) {
  const byName = new Map<string, SceneMapNode[]>();
  for (const node of nodes) {
    const scene = scenes.get(node.sceneId);
    const aliases = [node.locationKey, scene?.title, scene?.subtitle, scene?.state?.location];
    for (const key of new Set(aliases.map(normalizeMapLocationKey))) {
      const matches = byName.get(key);
      if (matches) matches.push(node);
      else byName.set(key, [node]);
    }
  }
  return byName;
}

export function buildSceneMapIndex(
  sceneHistory: SceneSnapshot[], currentScene: SceneSnapshot, sceneMapNodes: SceneMapNode[],
  rawIllustratedRegionMaps: IllustratedRegionMapTile[] = [],
) {
  const rawMapNodes =
    sceneMapNodes.length > 0
      ? sceneMapNodes
      : [
          {
            locationKey: currentScene.locationKey,
            sceneId: currentScene.id,
            x: 0,
            y: 0,
            z: 0,
            floorLabel: "",
            visits: 1,
          },
        ];
  const mapSceneById = new globalThis.Map(
    sceneHistory.map((scene) => [scene.id, scene]),
  );
  if (!mapSceneById.has(currentScene.id)) {
    mapSceneById.set(currentScene.id, currentScene);
  }
  const hiddenAutoPreloadMapSceneIds = new Set(
    sceneHistory
      .filter(
        (scene) =>
          scene.id !== currentScene.id &&
          scene.createdByAction === "继续深入" &&
          Boolean(scene.state?.flags?.fastEntryScene),
      )
      .map((scene) => scene.id),
  );
  const mapNodes = rawMapNodes.filter(
    (node) => !hiddenAutoPreloadMapSceneIds.has(node.sceneId),
  );
  const nodesByName = indexLocationNames(mapNodes, mapSceneById);
  // A saved session can outlive a regenerated creator batch. In that case the
  // tile image and its marker coordinates are still useful, but the marker may
  // point at the previous snapshot's scene id. Rebind by the visible location
  // label so the map remains playable without regenerating the artwork.
  const illustratedRegionMaps = rawIllustratedRegionMaps.map((tile) => ({
    ...tile,
    markers: tile.markers.map((marker) => {
      if (marker.sceneId && mapSceneById.has(marker.sceneId)) return marker;
      const markerKey = normalizeMapLocationKey(marker.label);
      if (!markerKey) return marker;
      const match = nodesByName.get(markerKey)?.find((node) =>
        !node.regionId || !tile.regionId || node.regionId === tile.regionId,
      );
      return match
        ? {
            ...marker,
            sceneId: match.sceneId,
            label: mapSceneById.get(match.sceneId)?.title || marker.label,
          }
        : marker;
    }),
  }));
  const illustratedMapVisitedSceneIds = new Set(
    mapNodes
      .filter((node) => node.visits > 0 || node.visitState === "visited")
      .map((node) => node.sceneId),
  );
  const firstSceneId = sceneHistory[0]?.id || currentScene.id;
  return { mapSceneById, mapNodes, nodesByName, illustratedRegionMaps, illustratedMapVisitedSceneIds, firstSceneId };
}
