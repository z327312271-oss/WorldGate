import type { BackgroundGenerationTask, IllustratedRegionMapTile, RegionActionPayload, RuntimeRegionGenerationOptions, SceneSnapshot, WorldCharacterState } from "../types/game";
import { createSceneActivityLocation } from "./characterDossiers";
import { ROOT_MAP_SPACE_ID } from "./worldExtensions";

// A pending review cannot survive an app restart. Open its source so the player
// can retry or dismiss it, but never let an older failure eclipse a later job.
export function initialCreationTile(tiles: IllustratedRegionMapTile[], sceneId: string | undefined,
  tasks: Pick<BackgroundGenerationTask, "mapExpansion" | "createdAt" | "status" | "interruptedOnLoad">[]) {
  const last = tasks.filter(task => task.mapExpansion).sort((a, b) => b.createdAt - a.createdAt)[0];
  const source = last?.status === "failed" && last.interruptedOnLoad && last.mapExpansion?.placement.sourceTileId;
  return (source && tiles.find(tile => !tile.hidden && tile.id === source)?.id) ||
    tiles.find(tile => !tile.hidden && tile.markers.some(marker => marker.sceneId === sceneId))?.id;
}

export function creationRegionRequest(tile: IllustratedRegionMapTile, scene: SceneSnapshot,
  cell: { gridX: number; gridY: number }, wish: string, size: 3 | 5 | 7 = 5,
  retryOptions?: RuntimeRegionGenerationOptions): RegionActionPayload {
  const image = creationSceneImage(scene);
  if (!image) throw new Error("这个场景还没有可用画面。");
  return {
    actionType: "enter", actionText: wish, entrySceneMode: "natural_panorama",
    activeImageUrl: image.url, activeImageId: image.id,
    selection: { x: 0, y: 0, width: 1, height: 1, viewportWidth: 1, viewportHeight: 1 },
    runtimeRegionOptions: retryOptions || {
      reviewMode: "joint", // The legacy stage builder never auto-creates the reviewed residents.
      source: "map", sourceSceneId: scene.id, size, newCharacterCount: 0, automaticCharacters: false, fastProgressive: true,
      locationDescriptions: Array.from({ length: size }, (_, index) => index ? "" : wish),
      mapPlacement: { mode: "adjacent", sourceMapSpaceId: tile.mapSpaceId || ROOT_MAP_SPACE_ID,
        sourceTileId: tile.id, targetGridX: cell.gridX, targetGridY: cell.gridY },
    },
  };
}

export function moveCreationTile(
  tiles: IllustratedRegionMapTile[], tileId: string, x: number, y: number, elevation: number, snap = true,
  axes: "all" | "horizontal" | "vertical" = "all",
) {
  const tile = tiles.find(item => item.id === tileId);
  if (!tile || ![x, y, elevation].every(Number.isFinite)) throw new Error("无效的地块位置。");
  const quantize = (value: number, enabled: boolean) => {
    const bounded = Math.max(-24, Math.min(24, value));
    return enabled && Math.abs(bounded - Math.round(bounded)) < 0.22 ? Math.round(bounded) : bounded;
  };
  x = quantize(x, snap && axes !== "vertical"); y = quantize(y, snap && axes !== "vertical");
  const gridX = Math.round(x), gridY = Math.round(y);
  if (tiles.some(other => other.id !== tileId && !other.hidden
    && (other.mapSpaceId || ROOT_MAP_SPACE_ID) === (tile.mapSpaceId || ROOT_MAP_SPACE_ID)
    && (other.gridX === gridX && other.gridY === gridY
      || Math.abs(other.gridX + (other.creatorLayout?.offsetX || 0) - x) < 0.98
        && Math.abs(other.gridY + (other.creatorLayout?.offsetY || 0) - y) < 0.98))) {
    throw new Error("这个位置与已有区域重叠。");
  }
  return tiles.map(item => item.id !== tileId ? item : {
    ...item, gridX, gridY,
    creatorLayout: {
      offsetX: x - gridX, offsetY: y - gridY,
      elevation: Math.max(-4, Math.min(4, quantize(elevation, snap && axes !== "horizontal"))),
    },
  });
}

export function creationRegionScenes(tile: IllustratedRegionMapTile | undefined, scenes: Record<string, SceneSnapshot>) {
  if (!tile) return [];
  const ids = new Set(tile.markers.map(marker => marker.sceneId));
  return Object.values(scenes).filter(scene => ids.has(scene.id)
    || scene.state?.flags?.presetRegionId === tile.regionId);
}

export function creationSceneExits(scene: SceneSnapshot) {
  return (scene.hotspots || []).filter(hotspot =>
    (hotspot.type === "entrance" || hotspot.type === "return") && hotspot.targetSceneId).length;
}

export function creationSceneImage(scene: SceneSnapshot) {
  const images = (scene.imageVariants || []).filter(image => image.url && !image.error && !image.transient);
  return images.find(image => image.id === scene.activeImageId) || images.at(-1);
}

export function creationExpansionSource(scenes: SceneSnapshot[], preferredId: string) {
  const available = scenes.filter(scene => creationSceneExits(scene) < 4 && creationSceneImage(scene));
  return available.find(scene => scene.id === preferredId) || available[0];
}

export function creationCharacterPlacement(
  scene: SceneSnapshot,
  state?: { id: string; label: string },
  existing?: Partial<WorldCharacterState> | null,
): Partial<WorldCharacterState> {
  const sceneLoc = createSceneActivityLocation(scene, "manual");
  const existingLocs = Array.isArray(existing?.activityLocations) ? existing.activityLocations : [];
  const mergedLocs = existingLocs.some(
    (loc) => loc.sceneId === scene.id || (loc.locationKey && loc.locationKey === scene.locationKey),
  )
    ? existingLocs
    : [sceneLoc, ...existingLocs];
  const keepMobile = existing
    ? existing.mobilityMode === "mobile" ||
      (existing.mobilityMode !== "fixed" && existing.autoMove !== false) ||
      Boolean(existing.routineProfile?.rules?.length)
    : false;
  return {
    homeSceneId: existing?.homeSceneId || scene.id,
    homeLocationKey: existing?.homeLocationKey || scene.locationKey,
    currentSceneId: scene.id,
    currentLocationKey: scene.locationKey,
    presence: "present",
    mobilityMode: keepMobile ? "mobile" : "fixed",
    autoMove: keepMobile,
    companion: false,
    activityLocations: mergedLocs,
    schedule: existing?.schedule,
    routineProfile: existing?.routineProfile,
    movement: null,
    currentStateId: state?.id || null,
    currentStateLabel: state?.label || null,
  };
}
