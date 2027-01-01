import type { GameSettings } from "../../config/defaultSettings";
import type { Scenario, ScenarioMapRegion, ScenarioPresetLocation, IllustratedRegionMapTile, MapPortal, SceneSnapshot, WorldExtensions } from "../../types/game";
import type { RuntimeRegionMapContext } from ".././runtimeRegionPlan";
import { generateIllustratedMapVisualBriefs, generateRuntimeRegionMapImages, prepareMapImageDepth } from ".././api";
import { createWorldExtensionsFromScenario, getMapGridNeighbors, ILLUSTRATED_MAP_OVERLAP_RATIO, ILLUSTRATED_MAP_OVERLAP_SIZE, ILLUSTRATED_MAP_TILE_SIZE, normalizeWorldExtensions, ROOT_MAP_SPACE_ID } from ".././worldExtensions";
import { buildCreatorIllustratedMapLayout, buildCreatorMapGenerationWaves, CREATOR_ILLUSTRATED_MAP_SEAM_CORRECTION_VERSION, CREATOR_ILLUSTRATED_MAP_STITCH_VERSION, isCurrentCreatorIllustratedMapTile } from ".././creatorWorldPlan";
import { MAX_ILLUSTRATED_MAP_LANDMARKS, type OpeningWorldPackageProgress, type OpeningWorldPackageReport, applyCreatorVisualAssetResults, type GeneratedLocationScene } from "./openingUtils";



export function mergeWorldExtensionsForCreatorOpenings(
  scenario: Scenario,
): WorldExtensions {
  const base = createWorldExtensionsFromScenario(scenario);
  const tiles = new Map<string, IllustratedRegionMapTile>();
  const tileRegionById = new Map<string, string>();
  const upsertTile = (tile: IllustratedRegionMapTile) => {
    const previousRegionId = tileRegionById.get(tile.id);
    if (previousRegionId && previousRegionId !== tile.regionId) {
      tiles.delete(previousRegionId);
    }
    const previousRegionTile = tiles.get(tile.regionId);
    if (previousRegionTile && previousRegionTile.id !== tile.id) {
      tileRegionById.delete(previousRegionTile.id);
    }
    tiles.set(tile.regionId, tile);
    tileRegionById.set(tile.id, tile.regionId);
  };
  for (const tile of base.illustratedRegionMaps || []) upsertTile(tile);
  const spaces = new Map((base.mapSpaces || []).map((space) => [space.id, space]));
  const portals = new Map((base.mapPortals || []).map((portal) => [portal.id, portal]));
  const locationIdBySceneId = new Map((scenario.openingScenes || []).flatMap(opening =>
    [opening.scene, ...(opening.scenes || [])].map(scene =>
      [scene.id, String(scene.state?.flags?.presetLocationId || "")] as const)));

  for (const opening of (scenario.openingScenes || []).slice().reverse()) {
    const current = normalizeWorldExtensions({
      ...(opening.worldExtensions || {}),
      mapSpaces: [
        ...(base.mapSpaces || []),
        ...(opening.worldExtensions?.mapSpaces || []),
      ],
    });
    for (const tile of current.illustratedRegionMaps || []) upsertTile(tile);
    for (const space of current.mapSpaces || []) spaces.set(space.id, space);
    for (const portal of current.mapPortals || []) {
      if (scenario.creativeBrief?.worldEditNotes?.length) {
        const planned = scenario.mapPortals?.find(item => item.id === portal.id);
        if (!planned || planned.sourceLocationId !== locationIdBySceneId.get(portal.sourceSceneId)
          || planned.targetLocationId !== locationIdBySceneId.get(portal.targetSceneId)) continue;
      }
      portals.set(portal.id, portal);
    }
  }
  // A creator can redraw only the illustrated maps without touching panorama
  // openings. Those explicit scenario-level tiles are the newest source.
  for (const tile of scenario.illustratedRegionMaps || []) upsertTile(tile);

  const locationById = new Map((scenario.presetLocations || []).map((location) => [location.id, location]));
  const mapSpaceByRegionId = new Map(
    (scenario.mapRegions || []).map((region) => [region.id, region.mapSpaceId || ROOT_MAP_SPACE_ID]),
  );
  const sceneByLocationId = new Map<string, SceneSnapshot>();
  for (const opening of scenario.openingScenes || []) {
    for (const scene of [opening.scene, ...(opening.scenes || [])]) {
      const locationId = String(scene.state?.flags?.presetLocationId || "");
      if (locationId && !sceneByLocationId.has(locationId)) sceneByLocationId.set(locationId, scene);
    }
  }
  const scenesByRegion = new Map<string, Array<{ location: ScenarioPresetLocation; scene: SceneSnapshot }>>();
  for (const [locationId, scene] of sceneByLocationId) {
    const location = locationById.get(locationId);
    if (!location?.regionId) continue;
    scenesByRegion.set(location.regionId, [
      ...(scenesByRegion.get(location.regionId) || []),
      { location, scene },
    ]);
  }
  const illustratedLayoutByRegionId = new Map(
    buildCreatorIllustratedMapLayout(scenario.mapRegions || [])
      .map((region) => [region.id, region]),
  );
  const refreshedTiles = [...tiles.values()].map((tile) => {
    const layout = illustratedLayoutByRegionId.get(tile.regionId);
    const mapSpaceId =
      layout?.mapSpaceId ||
      mapSpaceByRegionId.get(tile.regionId) ||
      tile.mapSpaceId ||
      ROOT_MAP_SPACE_ID;
    const gridX = layout?.gridX ?? tile.gridX;
    const gridY = layout?.gridY ?? tile.gridY;
    const layoutChanged =
      mapSpaceId !== (tile.mapSpaceId || ROOT_MAP_SPACE_ID) ||
      gridX !== tile.gridX ||
      gridY !== tile.gridY;
    return refreshCreatorIllustratedMapTileMarkers(
      {
        ...tile,
        mapSpaceId,
        gridX,
        gridY,
        seamCorrectionVersion: layoutChanged ? undefined : tile.seamCorrectionVersion,
      },
      scenesByRegion.get(tile.regionId) || [],
    );
  });

  return normalizeWorldExtensions({
    ...base,
    illustratedRegionMaps: refreshedTiles,
    mapSpaces: [...spaces.values()],
    mapPortals: [...portals.values()],
  });
}


export function buildCreatorRegionMapContext(
  region: NonNullable<Scenario["mapRegions"]>[number],
  extensions: WorldExtensions,
): RuntimeRegionMapContext {
  const mapSpaceId = region.mapSpaceId || ROOT_MAP_SPACE_ID;
  const gridX = region.gridX ?? 0;
  const gridY = region.gridY ?? 0;
  const neighbors = getMapGridNeighbors(
    (extensions.illustratedRegionMaps || []).filter(
      (tile) => (tile.mapSpaceId || ROOT_MAP_SPACE_ID) === mapSpaceId,
    ),
    { mapSpaceId, gridX, gridY },
  ).map(({ side, neighbor }) => ({
    side,
    tileId: neighbor.id,
    regionId: neighbor.regionId,
    name: neighbor.name,
    imageUrl: neighbor.imageUrl,
  }));
  return {
    mapSpaceId,
    sourceMapSpaceId: mapSpaceId,
    placementMode: "adjacent",
    targetGridX: gridX,
    targetGridY: gridY,
    // The first existing neighbour is the actual side from which this tile
    // joins the illustrated map. Keeping this derived from the grid prevents
    // a right/top/bottom tile from being described to the image model as left.
    entrySide: neighbors[0]?.side || "left",
    neighbors,
  };
}


export function alignCreatorIllustratedMapTilesToLayout(
  extensions: WorldExtensions,
  layoutRegions: ScenarioMapRegion[],
  denseLayoutSpaceIds: ReadonlySet<string>,
) {
  const layoutByRegionId = new Map(layoutRegions.map((region) => [region.id, region]));
  return normalizeWorldExtensions({
    ...extensions,
    illustratedRegionMaps: (extensions.illustratedRegionMaps || []).map((tile) => {
      const layout = layoutByRegionId.get(tile.regionId);
      const mapSpaceId = layout?.mapSpaceId || ROOT_MAP_SPACE_ID;
      if (!layout || !denseLayoutSpaceIds.has(mapSpaceId)) return tile;
      const gridX = layout.gridX ?? 0;
      const gridY = layout.gridY ?? 0;
      const layoutChanged =
        mapSpaceId !== (tile.mapSpaceId || ROOT_MAP_SPACE_ID) ||
        gridX !== tile.gridX ||
        gridY !== tile.gridY;
      return {
        ...tile,
        mapSpaceId,
        gridX,
        gridY,
        seamCorrectionVersion: layoutChanged ? undefined : tile.seamCorrectionVersion,
      };
    }),
  });
}


export function refreshCreatorIllustratedMapTileMarkers(
  tile: IllustratedRegionMapTile,
  scenes: Array<{ location: ScenarioPresetLocation; scene: SceneSnapshot }>,
  options: { preserveUnmatchedMarkers?: boolean } = {},
) {
  const mapScenes = scenes
    .filter((item) => Boolean(getCreatorMapLandmarkDescription(item.location)))
    .slice(0, MAX_ILLUSTRATED_MAP_LANDMARKS);
  if (options.preserveUnmatchedMarkers && mapScenes.length < tile.markers.length) {
    // Session restore must retain planned landmarks without inventing scene ids.
    return {
      ...tile,
      markers: tile.markers.map((marker) => {
        const match = mapScenes.find((item) => marker.sceneId === item.scene.id
          || marker.label === item.scene.title || marker.label === item.location.name);
        return match ? { ...marker, sceneId: match.scene.id, label: match.scene.title } : { ...marker, sceneId: undefined };
      }),
    };
  }
  if (!mapScenes.length) return tile;
  const usedMarkers = new Set<string>();
  const markers = mapScenes.map((item, index) => {
    const oldMarker = tile.markers.find((candidate) => {
      if (usedMarkers.has(candidate.id)) return false;
      return candidate.label === item.scene.title || candidate.label === item.location.name;
    }) || tile.markers.find((candidate) => !usedMarkers.has(candidate.id)) || tile.markers[index];
    if (oldMarker?.id) usedMarkers.add(oldMarker.id);
    return {
      id: `${tile.regionId}_marker_${index + 1}`,
      sceneId: item.scene.id,
      label: item.scene.title,
      x: oldMarker?.x ?? item.location.markerX ?? 0.5,
      y: oldMarker?.y ?? item.location.markerY ?? 0.5,
    };
  });
  return {
    ...tile,
    overlapRatio:
      tile.overlapRatio ?? (tile.stitchVersion ? ILLUSTRATED_MAP_OVERLAP_RATIO : undefined),
    displayOverlap: tile.displayOverlap,
    markers,
  };
}


export function getCreatorMapScenarioStructureKey(scenario: Scenario) {
  const openingSceneIds = (scenario.openingScenes || [])
    .map((opening) => opening.id)
    .filter(Boolean)
    .sort();
  if (!openingSceneIds.length) return "";
  return JSON.stringify({
    openingSceneIds,
    regionIds: (scenario.mapRegions || []).map((region) => region.id).sort(),
    locationIds: (scenario.presetLocations || []).map((location) => location.id).sort(),
  });
}


export function hasCompleteCurrentCreatorMaps(scenario: Scenario) {
  const regionIds = (scenario.mapRegions || []).map((region) => region.id);
  if (!regionIds.length) return false;
  const tileByRegionId = new Map(
    (scenario.illustratedRegionMaps || []).map((tile) => [tile.regionId, tile]),
  );
  return regionIds.every((regionId) => {
    const tile = tileByRegionId.get(regionId);
    return Boolean(tile?.imageUrl && isCurrentCreatorIllustratedMapTile(tile));
  });
}


export function getScenarioMapRegionAssignmentKey(scenario: Scenario) {
  const assignments = (scenario.mapRegions || [])
    .map((region) => `${region.id}:${region.mapSpaceId || ROOT_MAP_SPACE_ID}`)
    .sort();
  return assignments.length ? JSON.stringify(assignments) : "";
}


export function getWorldExtensionMapRegionAssignmentKey(extensions: WorldExtensions) {
  const assignments = [...new Set(
    (extensions.illustratedRegionMaps || []).map(
      (tile) => `${tile.regionId}:${tile.mapSpaceId || ROOT_MAP_SPACE_ID}`,
    ),
  )].sort();
  return assignments.length ? JSON.stringify(assignments) : "";
}


export function sortCompatibleCreatorMapScenarios(
  scenarios: Scenario[],
  preferredScenarioId?: string,
) {
  return scenarios.sort((left, right) => {
    const leftUpdatedAt = Number((left as Scenario & { updatedAt?: number }).updatedAt || 0);
    const rightUpdatedAt = Number((right as Scenario & { updatedAt?: number }).updatedAt || 0);
    if (leftUpdatedAt !== rightUpdatedAt) return rightUpdatedAt - leftUpdatedAt;
    if (left.id === preferredScenarioId) return -1;
    if (right.id === preferredScenarioId) return 1;
    return left.id.localeCompare(right.id);
  });
}


export function findLatestCompatibleCreatorMapScenario(
  scenarios: Scenario[],
  scenario: Scenario,
) {
  const structureKey = getCreatorMapScenarioStructureKey(scenario);
  if (!structureKey) return scenario;
  const compatible = scenarios
    .filter(
      (candidate) =>
        getCreatorMapScenarioStructureKey(candidate) === structureKey &&
        hasCompleteCurrentCreatorMaps(candidate),
    );
  sortCompatibleCreatorMapScenarios(compatible, scenario.id);
  return compatible[0] || scenario;
}


export function findLatestCreatorMapScenarioForWorldExtensions(
  scenarios: Scenario[],
  extensions: WorldExtensions,
) {
  const assignmentKey = getWorldExtensionMapRegionAssignmentKey(extensions);
  if (!assignmentKey) return null;
  const compatible = scenarios.filter(
    (candidate) =>
      getScenarioMapRegionAssignmentKey(candidate) === assignmentKey &&
      hasCompleteCurrentCreatorMaps(candidate),
  );
  sortCompatibleCreatorMapScenarios(compatible);
  return compatible[0] || null;
}


export function mergeCompleteCreatorIllustratedMapsIntoWorldExtensions(params: {
  scenario: Scenario;
  extensions: WorldExtensions;
  scenesById: Record<string, SceneSnapshot>;
}) {
  const creatorTiles = params.scenario.illustratedRegionMaps || [];
  const scenarioExtensions = createWorldExtensionsFromScenario(params.scenario);
  const regionById = new Map((params.scenario.mapRegions || []).map((region) => [region.id, region]));
  const tileByRegionId = new Map(creatorTiles.map((tile) => [tile.regionId, tile]));
  const sessionTiles = params.extensions.illustratedRegionMaps || [];
  const runtimeTiles = sessionTiles.filter((tile) => !regionById.has(tile.regionId));
  const runtimeSpaceIds = new Set(runtimeTiles
    .map((tile) => tile.mapSpaceId || ROOT_MAP_SPACE_ID));
  const preservedSpaceIds = new Set<string>();
  for (const tile of sessionTiles) {
    if (tile.creatorLayout) preservedSpaceIds.add(tile.mapSpaceId || ROOT_MAP_SPACE_ID);
  }
  // A legacy runtime expansion cannot follow a creator layout migration piecemeal.
  for (const tile of sessionTiles) {
    const region = regionById.get(tile.regionId);
    if (!region) continue;
    const previousSpaceId = tile.mapSpaceId || ROOT_MAP_SPACE_ID;
    const nextSpaceId = region.mapSpaceId || ROOT_MAP_SPACE_ID;
    const layoutChanged = previousSpaceId !== nextSpaceId
      || [region, tileByRegionId.get(tile.regionId)].some((layout) => layout && (
        tile.gridX !== (Number(layout.gridX) || 0) || tile.gridY !== (Number(layout.gridY) || 0)
      ));
    if (!layoutChanged) continue;
    for (const spaceId of [previousSpaceId, nextSpaceId]) {
      if (runtimeSpaceIds.has(spaceId)) preservedSpaceIds.add(spaceId);
    }
  }
  // Newly added creator regions can also occupy a legacy runtime tile's cell.
  for (const tile of creatorTiles) {
    const region = regionById.get(tile.regionId);
    if (!region) continue;
    const mapSpaceId = region.mapSpaceId || ROOT_MAP_SPACE_ID;
    if (runtimeTiles.some((runtimeTile) =>
      (runtimeTile.mapSpaceId || ROOT_MAP_SPACE_ID) === mapSpaceId
      && runtimeTile.gridX === tile.gridX && runtimeTile.gridY === tile.gridY
    )) preservedSpaceIds.add(mapSpaceId);
  }
  const preservedRegionIds = new Set(sessionTiles.filter((tile) =>
    preservedSpaceIds.has(tile.mapSpaceId || ROOT_MAP_SPACE_ID)
    || preservedSpaceIds.has(regionById.get(tile.regionId)?.mapSpaceId || tile.mapSpaceId || ROOT_MAP_SPACE_ID),
  ).map((tile) => tile.regionId));
  // Building the creator template stamps it with Date.now(). Refreshing an
  // existing layer is not creating a new one: keep its original creation time
  // so an unchanged map does not force the entire session to be saved again.
  const sessionSpaces = params.extensions.mapSpaces || [];
  const createdBySpace = new Map(sessionSpaces.map(space => [space.id, space.createdAt]));
  // Normalization keeps the FIRST valid surface, unlike other spaces (last wins).
  // Refresh just its explicit label, not the fallback surface or the save's metadata.
  const surfaceLabel = params.scenario.mapSpaces?.find(space =>
    space.id === ROOT_MAP_SPACE_ID && space.kind === "surface" && (space.layer ?? 0) === 0,
  )?.layerName;
  const mergedMapSpaces = [
    ...sessionSpaces.map(space => space.id === ROOT_MAP_SPACE_ID && typeof surfaceLabel === "string"
      && !preservedSpaceIds.has(space.id) ? { ...space, layerName: surfaceLabel } : space),
    ...(scenarioExtensions.mapSpaces || [])
      .filter(space => !preservedSpaceIds.has(space.id))
      .map(space => ({ ...space, createdAt: createdBySpace.get(space.id) ?? space.createdAt })),
  ];
  const normalizedBaseExtensions = normalizeWorldExtensions({
    ...params.extensions,
    mapSpaces: mergedMapSpaces,
    illustratedRegionMaps: sessionTiles.map((tile) => ({
      ...tile,
      mapSpaceId: preservedRegionIds.has(tile.regionId)
        ? tile.mapSpaceId || ROOT_MAP_SPACE_ID
        : regionById.get(tile.regionId)?.mapSpaceId || tile.mapSpaceId || ROOT_MAP_SPACE_ID,
    })),
  });
  if (!creatorTiles.length) return normalizedBaseExtensions;

  const regionsBySpace = new Map<string, ScenarioMapRegion[]>();
  for (const region of params.scenario.mapRegions || []) {
    const mapSpaceId = region.mapSpaceId || ROOT_MAP_SPACE_ID;
    regionsBySpace.set(mapSpaceId, [...(regionsBySpace.get(mapSpaceId) || []), region]);
  }
  const completeSpaceIds = new Set(
    [...regionsBySpace.entries()]
      .filter(([mapSpaceId]) => !preservedSpaceIds.has(mapSpaceId))
      .filter(([, regions]) => regions.every((region) => {
        const tile = tileByRegionId.get(region.id);
        return Boolean(
          tile?.imageUrl && isCurrentCreatorIllustratedMapTile(tile),
        );
      }))
      .map(([mapSpaceId]) => mapSpaceId),
  );
  if (!completeSpaceIds.size) return normalizedBaseExtensions;

  const locationById = new Map(
    (params.scenario.presetLocations || []).map((location) => [location.id, location]),
  );
  const scenesByRegion = new Map<
    string,
    Array<{ location: ScenarioPresetLocation; scene: SceneSnapshot }>
  >();
  for (const scene of Object.values(params.scenesById)) {
    const locationId = String(scene.state?.flags?.presetLocationId || "");
    const location = locationById.get(locationId);
    if (!location?.regionId) continue;
    scenesByRegion.set(location.regionId, [
      ...(scenesByRegion.get(location.regionId) || []),
      { location, scene },
    ]);
  }

  const replacementTiles = creatorTiles
    .filter((tile) => !preservedRegionIds.has(tile.regionId))
    .filter((tile) => completeSpaceIds.has(
      regionById.get(tile.regionId)?.mapSpaceId || ROOT_MAP_SPACE_ID,
    ))
    .map((tile) => {
      const region = regionById.get(tile.regionId);
      return refreshCreatorIllustratedMapTileMarkers(
        {
          ...tile,
          mapSpaceId: region?.mapSpaceId || ROOT_MAP_SPACE_ID,
        },
        scenesByRegion.get(tile.regionId) || [],
        { preserveUnmatchedMarkers: true },
      );
    });
  if (!replacementTiles.length) return normalizedBaseExtensions;
  const replacementRegionIds = new Set(replacementTiles.map((tile) => tile.regionId));
  return normalizeWorldExtensions({
    ...normalizedBaseExtensions,
    mapSpaces: mergedMapSpaces,
    illustratedRegionMaps: [
      ...(normalizedBaseExtensions.illustratedRegionMaps || [])
        .filter((tile) => !replacementRegionIds.has(tile.regionId)),
      ...replacementTiles,
    ],
    updatedAt: Date.now(),
  });
}


export function isCompleteCreatorIllustratedMapBatch(
  regionIds: Iterable<string>,
  tiles: IllustratedRegionMapTile[],
) {
  const generatedRegionIds = new Set(tiles.map((tile) => tile.regionId));
  return [...regionIds].every((regionId) => generatedRegionIds.has(regionId));
}


export function normalizeCreatorMapLandmarkText(value: unknown) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const sentences = text.match(/[^\u3002\uff01\uff1f!?]+[\u3002\uff01\uff1f!?]?/g) || [text];
  if (/360\s*\u5ea6.*\u5168\u666f\u56fe/.test(sentences[0]) && sentences[1]) {
    return sentences.slice(1).join("").trim();
  }
  return text
    .replace(/^\u753b\u4e00\u5f20/, "")
    .replace(/\u7684?360\s*\u5ea6(?:\u5ba4\u5185|\u5ba4\u5916)?\u5168\u666f\u56fe[\u3002.!]?/, "\u3002")
    .trim();
}


export function normalizeLegacyPanoramaMapLandmarkText(value: unknown) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const sentences = text.match(/[^\u3002\uff01\uff1f!?]+[\u3002\uff01\uff1f!?]?/g) || [text];
  return sentences
    .map((sentence) => sentence.trim())
    .filter((sentence) => !/360\s*\u5ea6|\u5168\u666f|\u89c6\u70b9|\u89c2\u770b|\u773c\u9ad8|\u753b\u98ce|\u98ce\u683c|\u4f7f\u7528|\u91c7\u7528|\u4e0d\u51fa\u73b0|\u4e0d\u753b|\u5165\u53e3|\u5f00\u53e3|\u901a\u5411|\u524d\u5f80|\u8fd4\u56de/.test(sentence))
    .map(normalizeCreatorMapLandmarkText)
    .find(Boolean) || "";
}


export function getCreatorMapLandmarkDescription(location: ScenarioPresetLocation) {
  const visualFacts = location.visualFacts;
  const visibleParts = [
    ...(visualFacts?.visibleStructure || []).slice(0, 3),
    ...(visualFacts?.visibleObjects || []).slice(0, 2),
  ]
    .map((value) => String(value || "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (visibleParts.length) return `${visibleParts.join("、")}。`;
  return normalizeCreatorMapLandmarkText(location.description)
    || normalizeLegacyPanoramaMapLandmarkText(location.imagePromptHint);
}


export function getCreatorRegionMapDescription(
  region: ScenarioMapRegion,
  locations: ScenarioPresetLocation[],
) {
  const authored = [region.visualGuide, region.description]
    .map((value) => String(value || "").replace(/\s+/g, " ").trim())
    .find(Boolean);
  if (authored) return authored;
  return locations
    .map(getCreatorMapLandmarkDescription)
    .filter(Boolean)
    .slice(0, 6)
    .join("\uff1b");
}


export function buildCreatorMapPortals(
  scenario: Scenario,
  sceneIdByLocationId: Map<string, string>,
): MapPortal[] {
  return (scenario.mapPortals || []).flatMap((portal) => {
    const sourceSceneId = sceneIdByLocationId.get(portal.sourceLocationId);
    const targetSceneId = sceneIdByLocationId.get(portal.targetLocationId);
    if (!sourceSceneId || !targetSceneId) return [];
    return [{
      id: portal.id,
      parentSpaceId: portal.parentSpaceId,
      childSpaceId: portal.childSpaceId,
      sourceSceneId,
      targetSceneId,
      direction: portal.direction,
      label: portal.label,
      visibleFeature: portal.visibleFeature,
      createdAt: Date.now(),
    }];
  });
}


export async function generateCreatorIllustratedMaps(params: {
  scenario: Scenario;
  orderedScenes: Array<Pick<GeneratedLocationScene, "location" | "scene">>;
  settings: GameSettings;
  regionId?: string | null;
  regionIds?: string[];
  report: OpeningWorldPackageReport;
  onProgress?: (progress: OpeningWorldPackageProgress) => void;
  completedGenerationSteps: number;
  totalGenerationSteps: number;
  reuseExistingIllustratedMaps?: boolean;
  reuseOnlyCurrentStitch?: boolean;
}) {
  let extensions = mergeWorldExtensionsForCreatorOpenings(params.scenario);
  const pendingRegionIds = new Set(params.scenario.creativeBrief?.worldEditPendingVisuals?.regionIds || []);
  const existingRegionIds = new Set(
    (extensions.illustratedRegionMaps || [])
      .filter((tile) =>
        Boolean(tile.imageUrl) && !pendingRegionIds.has(tile.regionId) &&
        (!params.reuseOnlyCurrentStitch ||
          isCurrentCreatorIllustratedMapTile(tile)),
      )
      .map((tile) => tile.regionId),
  );
  const selectedRegionIds = new Set(
    params.regionIds?.length ? params.regionIds : params.regionId ? [params.regionId] : [],
  );
  extensions = normalizeWorldExtensions({
    ...extensions,
    illustratedRegionMaps: (extensions.illustratedRegionMaps || []).map((tile) => {
      if (!tile.imageUrl || (selectedRegionIds.size && !selectedRegionIds.has(tile.regionId))) return tile;
      return refreshCreatorIllustratedMapTileMarkers(
        tile,
        params.orderedScenes.filter((item) => item.location.regionId === tile.regionId),
      );
    }),
  });
  let workingExtensions = extensions;
  const stagedTiles: IllustratedRegionMapTile[] = [];
  const scenarioRegions = params.scenario.mapRegions || [];
  const regionsBySpace = new Map<string, ScenarioMapRegion[]>();
  scenarioRegions.forEach((region) => {
    const mapSpaceId = region.mapSpaceId || ROOT_MAP_SPACE_ID;
    regionsBySpace.set(mapSpaceId, [...(regionsBySpace.get(mapSpaceId) || []), region]);
  });
  const denseLayoutSpaceIds = new Set(
    [...regionsBySpace.entries()]
      .filter(([, spaceRegions]) =>
        !selectedRegionIds.size || spaceRegions.every((region) => selectedRegionIds.has(region.id))
      )
      .map(([mapSpaceId]) => mapSpaceId),
  );
  const illustratedLayoutByRegionId = new Map(
    buildCreatorIllustratedMapLayout(scenarioRegions)
      .map((region) => [region.id, region]),
  );
  extensions = alignCreatorIllustratedMapTilesToLayout(
    extensions,
    [...illustratedLayoutByRegionId.values()],
    denseLayoutSpaceIds,
  );
  workingExtensions = extensions;
  const regions = scenarioRegions
    .filter((region) =>
      (!selectedRegionIds.size || selectedRegionIds.has(region.id)) &&
      (!params.reuseExistingIllustratedMaps || !existingRegionIds.has(region.id))
    )
    .map((region) => illustratedLayoutByRegionId.get(region.id) || region);
  const anchorRegionId =
    params.scenario.illustratedMapStyleReferenceImage &&
    !pendingRegionIds.has(params.scenario.illustratedMapAnchorRegionId || "") &&
    regions.some((region) => region.id === params.scenario.illustratedMapAnchorRegionId)
      ? String(params.scenario.illustratedMapAnchorRegionId)
      : "";
  const anchorRegion = anchorRegionId
    ? regions.find((region) => region.id === anchorRegionId)
    : undefined;
  const generatedRegions = regions.filter((region) => region.id !== anchorRegionId);
  const regeneratingRegionIds = new Set(regions.map((region) => region.id));
  let contextExtensions = normalizeWorldExtensions({
    ...extensions,
    illustratedRegionMaps: (extensions.illustratedRegionMaps || [])
      .filter((tile) => !regeneratingRegionIds.has(tile.regionId)),
  });
  if (anchorRegion && params.scenario.illustratedMapStyleReferenceImage) {
    const anchorScenes = params.orderedScenes
      .filter((item) => item.location.regionId === anchorRegion.id)
      .filter((item) => Boolean(getCreatorMapLandmarkDescription(item.location)))
      .slice(0, MAX_ILLUSTRATED_MAP_LANDMARKS);
    const usesOverlapStitch = denseLayoutSpaceIds.has(
      anchorRegion.mapSpaceId || ROOT_MAP_SPACE_ID,
    );
    const anchorTile: IllustratedRegionMapTile = {
      id: `${anchorRegion.id}_illustrated_map`,
      regionId: anchorRegion.id,
      mapSpaceId: anchorRegion.mapSpaceId || ROOT_MAP_SPACE_ID,
      name: anchorRegion.name,
      imageUrl: params.scenario.illustratedMapStyleReferenceImage,
      depth: await prepareMapImageDepth(params.scenario.illustratedMapStyleReferenceImage),
      gridX: anchorRegion.gridX ?? 0,
      gridY: anchorRegion.gridY ?? 0,
      overlapRatio: usesOverlapStitch ? ILLUSTRATED_MAP_OVERLAP_RATIO : undefined,
      stitchVersion: usesOverlapStitch ? CREATOR_ILLUSTRATED_MAP_STITCH_VERSION : undefined,
      workingCanvasSize: usesOverlapStitch ? ILLUSTRATED_MAP_TILE_SIZE : undefined,
      tileSize: usesOverlapStitch ? ILLUSTRATED_MAP_TILE_SIZE : undefined,
      contextBorder: usesOverlapStitch ? ILLUSTRATED_MAP_OVERLAP_SIZE : undefined,
      displayOverlap: usesOverlapStitch ? ILLUSTRATED_MAP_OVERLAP_RATIO : undefined,
      seamCorrectionVersion: usesOverlapStitch
        ? CREATOR_ILLUSTRATED_MAP_SEAM_CORRECTION_VERSION
        : undefined,
      markers: anchorScenes.map((item, index) => ({
        id: `${anchorRegion.id}_marker_${index + 1}`,
        sceneId: item.scene.id,
        label: item.scene.title,
        x: item.location.markerX ?? 0.5,
        y: item.location.markerY ?? 0.5,
      })),
      createdAt: Date.now(),
    };
    stagedTiles.push(anchorTile);
    contextExtensions = normalizeWorldExtensions({
      ...contextExtensions,
      illustratedRegionMaps: [
        ...(contextExtensions.illustratedRegionMaps || [])
          .filter((tile) => tile.regionId !== anchorRegion.id),
        anchorTile,
      ],
      updatedAt: Date.now(),
    });
    workingExtensions = normalizeWorldExtensions({
      ...workingExtensions,
      illustratedRegionMaps: [
        ...(workingExtensions.illustratedRegionMaps || [])
          .filter((tile) => tile.regionId !== anchorRegion.id),
        anchorTile,
      ],
      updatedAt: Date.now(),
    });
    params.onProgress?.({
      phase: "scene_image",
      message: `使用“${anchorRegion.name}”锚图作为绘卷第一张母图，开始向外生成...`,
      completed: params.completedGenerationSteps,
      total: params.totalGenerationSteps,
    });
  }
  const visualBriefByRegionId = new Map<string, string>();
  if (generatedRegions.length) {
    params.onProgress?.({
      phase: "scene_image",
      message: `正在一次整理 ${generatedRegions.length} 个区域的绘卷画面说明...`,
      completed: params.completedGenerationSteps,
      total: params.totalGenerationSteps,
    });
    try {
      const result = await generateIllustratedMapVisualBriefs({
        scenario: params.scenario,
        settings: params.settings,
        mapSpaceId: "all",
        mapSpaceName: "全部区域",
        regions: generatedRegions,
        locations: params.orderedScenes
          .map((item) => item.location)
          .filter((location) => generatedRegions.some((region) => region.id === location.regionId)),
      });
      const briefById = new Map(result.briefs.map((brief) => [brief.id, brief.mapPrompt]));
      generatedRegions.forEach((region) => {
        const mapPrompt = briefById.get(region.id)?.trim();
        if (!mapPrompt) {
          params.report.illustratedMapFailures.push(
            `${region.name}地图：文字模型没有返回可用的绘卷画面说明。`,
          );
          return;
        }
        visualBriefByRegionId.set(region.id, mapPrompt);
      });
    } catch (error) {
      params.report.illustratedMapFailures.push(
        `全部区域绘卷说明：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  const waves = buildCreatorMapGenerationWaves(
    regions.filter((region) => region.id === anchorRegionId || visualBriefByRegionId.has(region.id)),
    anchorRegionId ? [anchorRegionId] : [],
  );

  for (const [waveIndex, wave] of waves.entries()) {
    const baseExtensions = contextExtensions;
    const prepared = wave.flatMap((region) => {
      if (region.id === anchorRegionId) return [];
      const mapPrompt = visualBriefByRegionId.get(region.id);
      if (!mapPrompt) return [];
      const regionScenes = params.orderedScenes.filter((item) => item.location.regionId === region.id);
      const mapScenes = regionScenes
        .filter((item) => Boolean(getCreatorMapLandmarkDescription(item.location)))
        .slice(0, MAX_ILLUSTRATED_MAP_LANDMARKS);
      if (!mapScenes.length) {
        params.report.illustratedMapFailures.push(`${region.name}地图：${
          regionScenes.length === 0
            ? "这个区域还没有成功生成可用场景。"
            : "这个区域的地点还没有可画的描述。"
        }`);
        return [];
      }
      const regionMapDescription = getCreatorRegionMapDescription(
        region,
        mapScenes.map((item) => item.location),
      );
      if (!regionMapDescription) {
        params.report.illustratedMapFailures.push(`${region.name}地图：这个区域还没有可画的概况。`);
        return [];
      }
      params.onProgress?.({
        phase: "scene_image",
        message: `正在生成“${region.name}”的绘卷地图...`,
        completed: params.completedGenerationSteps,
        total: params.totalGenerationSteps,
      });
      const mapContext = buildCreatorRegionMapContext(region, baseExtensions);
      const legacyNeighbor = mapContext.neighbors.find(neighbor =>
        (baseExtensions.illustratedRegionMaps || []).some(tile =>
          tile.regionId === neighbor.regionId && !isCurrentCreatorIllustratedMapTile(tile)));
      if (legacyNeighbor) {
        params.report.illustratedMapFailures.push(
          `${region.name}地图：相邻绘卷仍是旧拼接格式，请在“只重画绘卷”中重画该地图层；未扩大本次范围。`,
        );
        return [];
      }
      const requiresNeighborEdges =
        waveIndex > 0 &&
        denseLayoutSpaceIds.has(region.mapSpaceId || ROOT_MAP_SPACE_ID);
      if (requiresNeighborEdges && !mapContext.neighbors.length) {
        params.report.illustratedMapFailures.push(
          `${region.name}地图：后续波次没有读取到已完成邻图，已停止独立生成。`,
        );
        return [];
      }
      return [{
        region,
        mapScenes,
        plan: {
          id: region.id,
          name: region.name,
          description: regionMapDescription,
          mapPrompt,
          // RULES T22: an underground or never-changing place says so on its map too.
          fixedLight: params.scenario.creativeBrief?.creatorStudio?.regionMeta?.[region.id]?.lightMode === "fixed"
            ? params.scenario.creativeBrief.creatorStudio.regionMeta[region.id].fixedLight || "" : "",
          scenes: mapScenes.map((item, index) => ({
            name: `地点 ${index + 1}`,
            description: getCreatorMapLandmarkDescription(item.location),
            mapLandmark: getCreatorMapLandmarkDescription(item.location),
          })),
        },
        mapContext: {
          ...mapContext,
          requireNeighborEdges: requiresNeighborEdges,
        },
      }];
    });
    // The batch endpoint streams whichever image finishes first. Keep the
    // persisted tile order tied to the planned wave order instead, because
    // overlap ownership and preview layering use generation order, not network
    // completion order.
    const tilesByRegionId = new Map<string, IllustratedRegionMapTile>();
    prepared.forEach((item) => params.report.illustratedMapPromptSummaries.push({
      regionId: item.region.id,
      regionName: item.region.name,
      mapPrompt: item.plan.mapPrompt,
    }));
    if (prepared.length) {
      try {
        await generateRuntimeRegionMapImages({
          settings: params.settings,
          // RULES G55: a layer's first tile without neighbours copies the way the
          // world's first drawn tile is painted, so every layer looks like one map.
          activeScenario: params.scenario.illustratedMapArtReferenceImage ? params.scenario : {
            ...params.scenario,
            illustratedMapArtReferenceImage: (baseExtensions.illustratedRegionMaps || [])
              .find(tile => tile.imageUrl && isCurrentCreatorIllustratedMapTile(tile))?.displayImageUrl
              || (baseExtensions.illustratedRegionMaps || []).find(tile => tile.imageUrl)?.imageUrl || "",
          },
          requests: prepared.map((item) => ({
            requestId: item.region.id,
            plan: item.plan,
            mapContext: item.mapContext,
          })),
          onResult: (event) => {
            const item = prepared.find((candidate) => candidate.region.id === event.requestId);
            if (!item) return;
            if (!event.ok || !event.result?.image?.trim()) {
              params.report.illustratedMapFailures.push(
                `${item.region.name}地图：${event.error || "生成失败"}`,
              );
              return;
            }
            const { region, mapScenes } = item;
            const mapResult = event.result;
            const promptSummary = params.report.illustratedMapPromptSummaries.find(
              (candidate) => candidate.regionId === region.id,
            );
            if (promptSummary) promptSummary.finalImagePrompt = mapResult.prompt;
            const usesOverlapStitch = params.reuseExistingIllustratedMaps === true || denseLayoutSpaceIds.has(
              region.mapSpaceId || ROOT_MAP_SPACE_ID,
            );
            tilesByRegionId.set(region.id, {
              id: `${region.id}_illustrated_map`,
              regionId: region.id,
              mapSpaceId: region.mapSpaceId || ROOT_MAP_SPACE_ID,
              name: region.name,
              imageUrl: mapResult.image,
              displayImageUrl: mapResult.displayImage,
              depth: mapResult.depth,
              gridX: region.gridX ?? 0,
              gridY: region.gridY ?? 0,
              overlapRatio: usesOverlapStitch ? ILLUSTRATED_MAP_OVERLAP_RATIO : undefined,
              stitchVersion: usesOverlapStitch
                ? CREATOR_ILLUSTRATED_MAP_STITCH_VERSION
                : undefined,
              workingCanvasSize: usesOverlapStitch ? ILLUSTRATED_MAP_TILE_SIZE : undefined,
              tileSize: usesOverlapStitch ? ILLUSTRATED_MAP_TILE_SIZE : undefined,
              contextBorder: usesOverlapStitch ? ILLUSTRATED_MAP_OVERLAP_SIZE : undefined,
              displayOverlap: usesOverlapStitch ? ILLUSTRATED_MAP_OVERLAP_RATIO : undefined,
              seamCorrectionVersion: usesOverlapStitch
                ? CREATOR_ILLUSTRATED_MAP_SEAM_CORRECTION_VERSION
                : undefined,
              markers: mapScenes.map((mapScene, index) => {
                const marker = mapResult.markers.find((candidate) => candidate.sceneIndex === index);
                return {
                  id: `${region.id}_marker_${index + 1}`,
                  sceneId: mapScene.scene.id,
                  label: mapScene.scene.title,
                  x: marker?.x ?? mapScene.location.markerX ?? 0.5,
                  y: marker?.y ?? mapScene.location.markerY ?? 0.5,
                };
              }),
              createdAt: mapResult.createdAt,
            });
          },
        });
      } catch (error) {
        prepared.forEach((item) => params.report.illustratedMapFailures.push(
          `${item.region.name}地图：${error instanceof Error ? error.message : String(error)}`,
        ));
      }
    }
    const tiles = wave.flatMap((region) => {
      const tile = tilesByRegionId.get(region.id);
      return tile ? [tile] : [];
    });
    if (tiles.length) {
      stagedTiles.push(...tiles);
      const generatedRegionIds = new Set(tiles.map((tile) => tile.regionId));
      workingExtensions = normalizeWorldExtensions({
        ...workingExtensions,
        illustratedRegionMaps: [
          ...(workingExtensions.illustratedRegionMaps || []).filter((tile) => !generatedRegionIds.has(tile.regionId)),
          ...tiles,
        ],
        updatedAt: Date.now(),
      });
      contextExtensions = normalizeWorldExtensions({
        ...contextExtensions,
        illustratedRegionMaps: [
          ...(contextExtensions.illustratedRegionMaps || [])
            .filter((tile) => !generatedRegionIds.has(tile.regionId)),
          ...tiles,
        ],
        updatedAt: Date.now(),
      });
    }
  }

  extensions = workingExtensions;
  if (stagedTiles.length) params.report.illustratedMapCount += stagedTiles.length;
  params.report.generatedIllustratedMapRegionIds.push(...stagedTiles.map(tile => tile.regionId));
  if (!isCompleteCreatorIllustratedMapBatch(regions.map((region) => region.id), stagedTiles)) {
    params.report.illustratedMapFailures.push(
      "本批绘卷没有全部生成成功；成功图块已经保存，下次只补缺失区域。",
    );
  }

  const sceneIdByLocationId = new Map<string, string>();
  for (const opening of params.scenario.openingScenes || []) {
    for (const scene of [opening.scene, ...(opening.scenes || [])]) {
      const locationId = String(scene.state?.flags?.presetLocationId || "");
      if (locationId) sceneIdByLocationId.set(locationId, scene.id);
    }
  }
  for (const item of params.orderedScenes) sceneIdByLocationId.set(item.location.id, item.scene.id);
  const mapPortals = buildCreatorMapPortals(params.scenario, sceneIdByLocationId);
  return normalizeWorldExtensions({
    ...extensions,
    mapPortals: [
      ...(extensions.mapPortals || []).filter((item) => !mapPortals.some((portal) => portal.id === item.id)),
      ...mapPortals,
    ],
    updatedAt: Date.now(),
  });
}


export function createIllustratedMapOnlyReport(): OpeningWorldPackageReport {
  return {
    generatedSceneCount: 0,
    naturalPanoramaCount: 0,
    statePackageCount: 0,
    hotspotCount: 0,
    fallbackHotspotCount: 0,
    visualPlacementCount: 0,
    materializedConnectionCount: 0,
    requiredCharacterStateCount: 0,
    generatedCharacterStateCount: 0,
    requiredScheduledCharacterCount: 0,
    scheduledCharacterCount: 0,
    illustratedMapCount: 0,
    generatedSceneImageLocationIds: [],
    generatedIllustratedMapRegionIds: [],
    sceneSummaries: [],
    routePlacementSummaries: [],
    sceneImageFailures: [],
    statePackageFailures: [],
    illustratedMapPromptSummaries: [],
    illustratedMapFailures: [],
    hotspotPlacementFailures: [],
  };
}


export function createIllustratedMapOnlyScene(location: ScenarioPresetLocation): SceneSnapshot {
  return {
    id: `creator_map_marker_${location.id}`,
    title: location.name,
    subtitle: "",
    locationKey: location.id,
    narrativeText: "",
    segments: [],
    state: {
      flags: {
        presetLocationId: location.id,
        presetRegionId: location.regionId || "",
      },
    },
    objects: [],
    options: [],
    imagePrompt: "",
    imageVariants: [],
    createdAt: Date.now(),
  };
}


export async function generateCreatorIllustratedMapsOnly(params: {
  scenario: Scenario;
  settings: GameSettings;
  regionIds?: string[];
  reuseExistingIllustratedMaps?: boolean;
  reuseOnlyCurrentStitch?: boolean;
  onProgress?: (progress: OpeningWorldPackageProgress) => void;
}) {
  const regionIds = params.regionIds?.length
    ? params.regionIds
    : (params.scenario.mapRegions || []).map((region) => region.id);
  const selectedRegionIds = new Set(regionIds);
  const orderedScenes = (params.scenario.presetLocations || [])
    .filter((location) => location.regionId && selectedRegionIds.has(location.regionId))
    .map((location) => ({
      location,
      scene: createIllustratedMapOnlyScene(location),
    }));
  const report = createIllustratedMapOnlyReport();
  const extensions = await generateCreatorIllustratedMaps({
    scenario: params.scenario,
    orderedScenes,
    settings: params.settings,
    regionIds,
    report,
    onProgress: params.onProgress,
    completedGenerationSteps: 0,
    totalGenerationSteps: regionIds.length,
    reuseExistingIllustratedMaps: params.reuseExistingIllustratedMaps,
    reuseOnlyCurrentStitch: params.reuseOnlyCurrentStitch,
  });
  return {
    illustratedRegionMaps: extensions.illustratedRegionMaps || [],
    scenario: applyCreatorVisualAssetResults(params.scenario, report, extensions.illustratedRegionMaps),
    report,
  };
}
