import type { IllustratedRegionMapTile } from "../types/game";
import type { MapDepthSurface } from "./illustratedMapDepth";

// The body is also the cache key. Keep tile order for stacked legacy regions.
export function mapSurfaceRequest(tiles: readonly IllustratedRegionMapTile[]) {
  return JSON.stringify({ tiles: tiles.map((tile) => ({
    regionId: tile.regionId, mapSpaceId: tile.mapSpaceId, imageUrl: tile.imageUrl,
    gridX: tile.gridX, gridY: tile.gridY, hidden: tile.hidden,
    displayOverlap: tile.displayOverlap, overlapRatio: tile.overlapRatio, stitchVersion: tile.stitchVersion,
    depth: tile.depth && {
      imageUrl: tile.depth.imageUrl, sourceImageUrl: tile.depth.sourceImageUrl, sourceHash: tile.depth.sourceHash,
    },
  })) });
}

const reports = new Map<string, Promise<MapDepthSurface>>();
export function surfaceReport(body: string) {
  const existing = reports.get(body);
  if (existing) return existing;
  const pending = fetch("/api/map-depth/space", {
    method: "POST", headers: { "Content-Type": "application/json" }, body,
  }).then(async (response) => {
    if (!response.ok) throw new Error("Map depth unavailable");
    const report: MapDepthSurface = await response.json();
    if (!report?.image || !report.depth || !report.mask || !report.signature || !report.regions?.length ||
        !(report.originalSize?.[0] > 0 && report.originalSize[1] > 0)) throw new Error("Incomplete map depth report");
    return report;
  }).catch((error) => {
    // An evicted request may fail after a newer request for this key has begun.
    if (reports.get(body) === pending) reports.delete(body);
    throw error;
  });
  if (reports.size >= 24) reports.delete(reports.keys().next().value!);
  reports.set(body, pending);
  return pending;
}
