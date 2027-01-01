import type { IllustratedRegionMapTile, ScenarioMapRegion } from "../types/game";
import { ILLUSTRATED_MAP_OVERLAP_RATIO, ROOT_MAP_SPACE_ID } from "./worldExtensions";

export type LayeredMapTile = Omit<IllustratedRegionMapTile, "imageUrl" | "markers" | "createdAt"> & {
  imageUrl?: string;
  markers: IllustratedRegionMapTile["markers"];
  createdAt?: number;
};

export function buildLayeredMapTiles(
  tiles: IllustratedRegionMapTile[],
  regions: ScenarioMapRegion[],
  planningMode = false,
): LayeredMapTile[] {
  const byRegion = new Map(regions.map((region) => [region.id, region]));
  const existing = new Set(tiles.map((tile) => tile.regionId));
  const runtimeOffsets = new Map<string, { x: number; y: number }>();
  for (const tile of tiles) {
    const region = byRegion.get(tile.regionId);
    const spaceId = tile.mapSpaceId || ROOT_MAP_SPACE_ID;
    if (region && (region.mapSpaceId || ROOT_MAP_SPACE_ID) === spaceId && !runtimeOffsets.has(spaceId)) {
      runtimeOffsets.set(spaceId, {
        x: tile.gridX - Number(region.gridX || 0),
        y: tile.gridY - Number(region.gridY || 0),
      });
    }
  }
  const rendered: LayeredMapTile[] = tiles
    .filter((tile) => !planningMode || byRegion.has(tile.regionId))
    .map((tile) => {
      const region = byRegion.get(tile.regionId);
      if (!planningMode || !region) return tile;
      return {
        ...tile, name: region.name,
        mapSpaceId: region.mapSpaceId || ROOT_MAP_SPACE_ID,
        gridX: Number(region.gridX || 0), gridY: Number(region.gridY || 0),
      };
    });
  // Hidden tiles stay hidden; only genuinely missing artwork receives a white model.
  for (const region of regions) {
    if (existing.has(region.id)) continue;
    // Published artwork may use coordinates translated to zero by the creator.
    const offset = !planningMode && runtimeOffsets.get(region.mapSpaceId || ROOT_MAP_SPACE_ID);
    rendered.push({
      id: `planning_map_tile:${region.id}`, regionId: region.id, name: region.name,
      mapSpaceId: region.mapSpaceId || ROOT_MAP_SPACE_ID,
      gridX: Number(region.gridX || 0) + (offset ? offset.x : 0),
      gridY: Number(region.gridY || 0) + (offset ? offset.y : 0),
      overlapRatio: ILLUSTRATED_MAP_OVERLAP_RATIO, markers: [],
    });
  }
  return rendered;
}
