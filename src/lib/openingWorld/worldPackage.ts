import type { GameSettings } from "../../config/defaultSettings";
import { CREATOR_PANORAMA_PROMPT_VERSION } from "../../../shared/creatorPanoramaPrompt";
import { summarizeConnectedLocationForVisualBrief } from "../../../shared/locationVisualBriefContext";
import { creatorSceneCharacterLimit } from "../../../shared/creatorCharacterPlanning";
import type { CharacterStatePackageResult, ExplorationPlan, Scenario, ScenarioOpeningFirstMomentEvent, ScenarioOpeningScene, ScenarioMapPortalBlueprint, ScenarioPresetLocation, IllustratedRegionMapTile, SceneHotspot, SceneImageVariant, SceneMapEdge, SceneMapNode, SceneSnapshot, SpaceTopology, WorldCharacterState, WorldExtensions } from "../../types/game";
import { generateCharacterStatePackage, generateSceneImage, generateSceneImages, placeOpeningHotspots, placeOpeningHotspotsBatch, placeReturnHotspot, type GenerateSceneImageParams, type OpeningHotspotPlacement, type SceneTransitionReferenceImage } from ".././api";
import { getNextPanoramaReferenceLineage, getPanoramaReferenceDepth } from ".././panoramaLineage";
import { buildOpeningWorldPlan, type OpeningWorldPlanLocation } from ".././openingWorldPlan";
import { createInitialStatusValues } from ".././statusPanel";
import { normalizeActivityLocations } from ".././characterDossiers";
import { createWorldCharacterId, registerScenarioCharacterProfiles } from ".././worldCharacters";
import { ensureCharacterLocationAssignments } from ".././presetLocationBlueprint";
import { materializeCreatorCharacterSchedules } from ".././characterSchedules";
import { worldStartMinutesForTimeOfDay } from ".././worldRuntime";
import { buildCreatorSceneGenerationPlan, creatorSceneModeOptions } from ".././creatorWorldPlan";
import { placeImagePromptQualityAfterStyle } from ".././imagePromptRules";
import { ensureLocationIdentityInImagePrompt } from ".././worldSourcePrompt";
import { normalizeLocationImagePrompt } from "../../../shared/locationImagePrompt";
import { normalizeCreatorPendingVisuals } from "../../../shared/creatorPendingVisuals";
import { masterImageUrl } from ".././masterImageUrl";
import { GENERATED_OPENING_ID_PREFIX, type OpeningWorldPackageReport, type GenerateOpeningWorldPackageResult, applyCreatorVisualAssetResults, mergeExistingOpeningCharacters, type GenerateOpeningWorldPackageParams, type GeneratedLocationScene, buildCreatorConnectionSignature, buildCreatorVisualPromptSignature, type OpeningPerformanceTarget, cleanText, makeSafeId, createHotspotId, clampUnit, clampPitch, getSceneImage } from "./openingUtils";
import { applyCreatorRosterSceneAssignments, buildCreatorCharacterStatesByLocationId, applyCharacterPackageToOpeningScene } from "./characters";
import { mergeWorldExtensionsForCreatorOpenings, generateCreatorIllustratedMaps } from "./maps";
import { creatorLocationDestinations, creatorSceneImageMatchesConnections, getLocationConnections } from "./sceneConnections";
export { creatorLocationDestinations, creatorSceneImageMatchesConnections, getLocationConnections, readCreatorNeighborNamesFromPrompt } from "./sceneConnections";
export { assessCreatorRegionReadiness, validateCreatorScenePreview, validateCreatorPlayableScenario, validateCreatorRegionPanoramaPreview } from "./creatorReadiness";

export function markCreatorVisualsPending(
  scenario: Scenario,
  locationIds: string[],
  regionIds: string[],
): Scenario {
  const pending = scenario.creativeBrief?.worldEditPendingVisuals;
  const nextLocations = [...new Set([...(pending?.locationIds || []), ...locationIds])];
  const nextRegions = [...new Set([...(pending?.regionIds || []), ...regionIds])];
  if (!nextLocations.length && !nextRegions.length) return normalizeCreatorPendingVisuals(scenario);
  return normalizeCreatorPendingVisuals({
    ...scenario,
    creativeBrief: {
      ...scenario.creativeBrief,
      worldEditPendingVisuals: { locationIds: nextLocations, regionIds: nextRegions },
    },
  });
}


export function openingScenesOutsideRegions(scenario: Scenario, regionIds: ReadonlySet<string>) {
  return (scenario.openingScenes || []).flatMap((opening) =>
    [opening.scene, ...(opening.scenes || [])].filter((scene) =>
      !regionIds.size || !regionIds.has(String(scene.state?.flags?.presetRegionId || "")),
    ),
  );
}


export function validateCreatorRegionScenePreview(
  scenario: Scenario,
  regionId: string,
) {
  const region = (scenario.mapRegions || []).find((item) => item.id === regionId);
  if (!region) return ["区域不存在"];
  if (scenario.creativeBrief?.worldEditPendingVisuals?.regionIds.includes(regionId)
    || scenario.presetLocations?.some(location => location.regionId === regionId
      && scenario.creativeBrief?.worldEditPendingVisuals?.locationIds.includes(location.id))) {
    return [`${region.name}的文字方案已修改，原素材保留但需要更新后再试玩`];
  }
  const allLocations = scenario.presetLocations || [];
  const locations = allLocations.filter(
    (location) => location.regionId === regionId,
  );
  if (!locations.length) return [`${region.name}还没有具体地点`];

  const scenes = (scenario.openingScenes || []).flatMap((opening) => [
    opening.scene,
    ...(opening.scenes || []),
  ]);
  const sceneByLocationId = new Map(
    scenes.map((scene) => [String(scene.state?.flags?.presetLocationId || ""), scene]),
  );
  const issues: string[] = [];
  for (const location of locations) {
    const scene = sceneByLocationId.get(location.id);
    const image = scene
      ? (scene.imageVariants || []).find((candidate) => candidate.id === scene.activeImageId)
        || (scene.imageVariants || []).at(-1)
      : null;
    if (!image?.url || image.error) issues.push(`${location.name}还没有可预览的全景`);
    else if (!creatorSceneImageMatchesConnections(
      image,
      creatorLocationDestinations(scenario, location),
      location.imagePromptHint,
      scene?.imageVariants,
    )) {
      issues.push(`${location.name}的全景仍按旧地点连接绘制，需要重新生成`);
    }
  }

  const hasIllustratedMap = (mergeWorldExtensionsForCreatorOpenings(scenario).illustratedRegionMaps || [])
    .some((tile) => tile.regionId === regionId && Boolean(tile.imageUrl));
  if (!hasIllustratedMap) issues.push(`${region.name}还没有区域绘卷`);

  const locationIds = new Set(locations.map((location) => location.id));
  const pendingLocationIds = new Set(scenario.creativeBrief?.worldEditPendingVisuals?.locationIds || []);
  const readyExternalIds = new Set(allLocations.filter(location => {
    if (locationIds.has(location.id) || pendingLocationIds.has(location.id)) return false;
    const scene = sceneByLocationId.get(location.id);
    const image = scene && getSceneImage(scene);
    return image?.url && !image.error && !image.transient && creatorSceneImageMatchesConnections(
      image, creatorLocationDestinations(scenario, location), location.imagePromptHint, scene?.imageVariants,
    );
  }).map(location => location.id));
  const routePairs = new Set<string>();
  const addPair = (left: string, right: string) => {
    // Check the batch boundary when its neighbor is ready; unfinished neighboring art
    // must not prevent checking this region's already completed interior.
    if (left !== right && (
      (locationIds.has(left) && (locationIds.has(right) || readyExternalIds.has(right)))
      || (locationIds.has(right) && readyExternalIds.has(left))
    )) {
      routePairs.add([left, right].sort().join("::"));
    }
  };
  allLocations.forEach((location) =>
    (location.connections || []).forEach((targetId) => addPair(location.id, targetId)),
  );
  (scenario.mapPortals || []).forEach((portal) =>
    addPair(portal.sourceLocationId, portal.targetLocationId),
  );
  routePairs.forEach((pair) => {
    const [leftId, rightId] = pair.split("::");
    const left = allLocations.find((location) => location.id === leftId);
    const right = allLocations.find((location) => location.id === rightId);
    const leftScene = sceneByLocationId.get(leftId);
    const rightScene = sceneByLocationId.get(rightId);
    if (!left || !right || !leftScene || !rightScene) {
      issues.push(`${left?.name || leftId}与${right?.name || rightId}缺少真实场景`);
      return;
    }
    const leftReady = (leftScene.hotspots || []).some((hotspot) =>
      (hotspot.type === "entrance" || hotspot.type === "return") &&
      hotspot.targetSceneId === rightScene.id,
    );
    const rightReady = (rightScene.hotspots || []).some((hotspot) =>
      (hotspot.type === "entrance" || hotspot.type === "return") &&
      hotspot.targetSceneId === leftScene.id,
    );
    if (!leftReady || !rightReady) issues.push(`${left.name}与${right.name}的双向入口不完整`);
  });

  return Array.from(new Set(issues));
}


/**
 * RULES S5/G35: connector scenes are drawn after both ends. For a batch of
 * regions, `waiting` are its connectors whose other end is in an undrawn region
 * (not a failure); `catchUpRegionIds` are other regions holding an undrawn
 * connector that this batch completes, so the same click also draws it.
 */
export function creatorConnectorBatchStatus(scenario: Scenario, regionIds: string[]) {
  const locations = scenario.presetLocations || [];
  // A world with no places yet has nothing to wait for (the plan builder throws on empty input).
  if (!locations.length) return { waiting: [] as string[], catchUpRegionIds: [] as string[] };
  const drawn = new Set(collectCreatorOpeningScenesByLocationId(scenario).keys());
  const regionOf = new Map(locations.map(location => [location.id, location.regionId || ""]));
  const plan = buildCreatorSceneGenerationPlan(locations, scenario.mapPortals || [],
    { allowDisconnected: true, ...creatorSceneModeOptions(scenario) });
  const inBatch = (id: string) => regionIds.includes(regionOf.get(id) || "");
  const waiting: string[] = [];
  const catchUp = new Set<string>();
  for (const task of plan.connectorTasks) {
    if (drawn.has(task.locationId)) continue;
    const ends = [task.leftLocationId, task.rightLocationId];
    const endsReady = ends.every(id => drawn.has(id) || inBatch(id));
    if (inBatch(task.locationId)) {
      if (!endsReady) waiting.push(task.locationId);
    } else if (endsReady && ends.some(id => inBatch(id))) {
      catchUp.add(regionOf.get(task.locationId) || "");
    }
  }
  catchUp.delete("");
  return { waiting, catchUpRegionIds: [...catchUp] };
}


/** Undrawn connectors that wait for an undrawn end in another region (RULES S5/G35). */
export function creatorWaitingConnectorIds(scenario: Scenario) {
  return new Set(creatorWaitingConnectorTargets(scenario).keys());
}

/** For each waiting connector, the other regions whose undrawn scene it waits for. */
export function creatorWaitingConnectorTargets(scenario: Scenario) {
  const result = new Map<string, string[]>();
  const locations = scenario.presetLocations || [];
  if (!locations.length) return result;
  const drawn = new Set(collectCreatorOpeningScenesByLocationId(scenario).keys());
  const regionOf = new Map(locations.map(location => [location.id, location.regionId || ""]));
  for (const task of buildCreatorSceneGenerationPlan(locations, scenario.mapPortals || [],
    { allowDisconnected: true, ...creatorSceneModeOptions(scenario) }).connectorTasks) {
    if (drawn.has(task.locationId)) continue;
    const own = regionOf.get(task.locationId);
    const others = [task.leftLocationId, task.rightLocationId]
      .filter(id => !drawn.has(id) && regionOf.get(id) !== own)
      .map(id => regionOf.get(id) || "").filter(Boolean);
    if (others.length) result.set(task.locationId, [...new Set(others)]);
  }
  return result;
}


export function collectCreatorOpeningScenesByLocationId(scenario: Scenario) {
  const result = new Map<string, SceneSnapshot>();
  for (const opening of scenario.openingScenes || []) {
    for (const scene of [opening.scene, ...(opening.scenes || [])]) {
      const locationId = String(scene.state?.flags?.presetLocationId || "").trim();
      if (!locationId) continue;
      const image = getSceneImage(scene);
      if (image?.url && !image.error) result.set(locationId, scene);
    }
  }
  return result;
}


export function collectCreatorOpeningSceneImagesByLocationId(scenario: Scenario) {
  return Object.fromEntries(
    [...collectCreatorOpeningScenesByLocationId(scenario)]
      .map(([locationId, scene]) => [locationId, getSceneImage(scene)!]),
  );
}


export function collectCreatorReusableSceneAssets(scenario: Scenario, reuseExisting = true) {
  const pending = new Set(scenario.creativeBrief?.worldEditPendingVisuals?.locationIds || []);
  return {
    imagesByLocationId: Object.fromEntries(
      Object.entries(collectCreatorOpeningSceneImagesByLocationId(scenario))
        .filter(([id]) => reuseExisting && !pending.has(id)),
    ),
    navigationPlacementsByLocationId: Object.fromEntries(
      Object.entries(collectCreatorOpeningNavigationPlacementsByLocationId(scenario))
        .filter(([id]) => reuseExisting && !pending.has(id)),
    ),
  };
}


export function collectCreatorOpeningNavigationPlacementsByLocationId(scenario: Scenario) {
  const scenes = (scenario.openingScenes || []).flatMap((opening) => [
    opening.scene,
    ...(opening.scenes || []),
  ]);
  const locationIdBySceneId = new Map(
    scenes
      .map((scene) => [scene.id, String(scene.state?.flags?.presetLocationId || "").trim()] as const)
      .filter((entry) => Boolean(entry[1])),
  );
  const locationIdByKey = new Map<string, string | null>();
  for (const scene of scenes) {
    const locationId = locationIdBySceneId.get(scene.id);
    if (!locationId || !scene.locationKey) continue;
    const previous = locationIdByKey.get(scene.locationKey);
    locationIdByKey.set(scene.locationKey,
      previous !== undefined && previous !== locationId ? null : locationId);
  }
  const result: Record<string, OpeningHotspotPlacement[]> = {};
  for (const scene of collectCreatorOpeningScenesByLocationId(scenario).values()) {
    const sourceLocationId = String(scene.state?.flags?.presetLocationId || "").trim();
    if (!sourceLocationId) continue;
    const byDestinationId = new Map<string, OpeningHotspotPlacement>();
    const image = getSceneImage(scene);
    const cached = scene.state?.flags?.creatorNavigationCache as {
      imageId?: string; imageUrl?: string; placements?: OpeningHotspotPlacement[];
    } | undefined;
    if (cached?.imageId === image?.id && cached?.imageUrl === image?.url
      && Array.isArray(cached?.placements)) {
      for (const placement of cached.placements) {
        if (typeof placement?.destinationLocationId === "string"
          && Number.isFinite(placement.x) && Number.isFinite(placement.y)) {
          byDestinationId.set(placement.destinationLocationId, placement);
        }
      }
    }
    for (const hotspot of scene.hotspots || []) {
      if (hotspot.type !== "entrance" && hotspot.type !== "return") continue;
      const byId = locationIdBySceneId.get(String(hotspot.targetSceneId || ""));
      const byKey = locationIdByKey.get(String(hotspot.targetLocationKey || ""));
      if (byKey === null || (byId && byKey && byId !== byKey)) continue;
      const destinationLocationId = byId || byKey;
      if (!destinationLocationId) continue;
      if (
        (hotspot.generationStatus && hotspot.generationStatus !== "ready")
        || (hotspot.baseImageId && hotspot.baseImageId !== image?.id)
        || (hotspot.sourceSceneId && hotspot.sourceSceneId !== scene.id)
        || !Number.isFinite(hotspot.x) || !Number.isFinite(hotspot.y)
        || hotspot.x < 0 || hotspot.x > 1 || hotspot.y < 0 || hotspot.y > 1
      ) continue;
      byDestinationId.set(destinationLocationId, {
        destinationLocationId,
        label: hotspot.label || destinationLocationId,
        actionText: hotspot.createdByAction,
        reason: hotspot.content,
        placementSource: "vision",
        x: hotspot.x,
        y: hotspot.y,
        width: hotspot.width,
        height: hotspot.height,
        yaw: hotspot.yaw,
        pitch: hotspot.pitch,
        bounds: hotspot.bounds,
        ...(hotspot.walkable === false ? { walkable: false } : {}),
      });
    }
    result[sourceLocationId] = [...byDestinationId.values()];
  }
  return result;
}


export function buildCreatorNeighborEntrancePrompt(
  destinations: ScenarioPresetLocation[],
) {
  const entranceCount = new Set(destinations.map((destination) => destination.id).filter(Boolean)).size;
  if (!entranceCount) return "";
  return `在当前空间中自然呈现 ${entranceCount} 处彼此可区分、实际可通行的入口。请根据当前地点自身的空间结构，选择最适合作为入口的位置和可见形式；入口只占必要的画面比重。不要额外叠加地点标签、导航文字、箭头或热点标记。`;
}


export function withCreatorNaturalEntrances(
  scene: SceneSnapshot,
  destinations: ScenarioPresetLocation[],
) {
  const entrancePrompt = buildCreatorNeighborEntrancePrompt(destinations);
  if (!entrancePrompt) return scene;
  const basePrompt = placeImagePromptQualityAfterStyle(scene.imagePrompt || "");
  return {
    ...scene,
    imagePrompt: [basePrompt, entrancePrompt].filter(Boolean).join("\n\n"),
    imagePrompts: (scene.imagePrompts?.length ? scene.imagePrompts : [scene.imagePrompt])
      .map((prompt) => [placeImagePromptQualityAfterStyle(prompt || ""), entrancePrompt].filter(Boolean).join("\n\n")),
  };
}


export function findMissingCreatorOpeningDestinations(
  destinations: ScenarioPresetLocation[],
  placements: OpeningHotspotPlacement[],
) {
  const placedIds = new Set(
    placements.map((placement) => placement.destinationLocationId).filter(Boolean),
  );
  return destinations.filter((destination) => !placedIds.has(destination.id));
}


export function mergeCreatorOpeningPlacements(
  current: OpeningHotspotPlacement[],
  incoming: OpeningHotspotPlacement[],
) {
  const byDestinationId = new Map(
    current.map((placement) => [placement.destinationLocationId, placement]),
  );
  incoming.forEach((placement) => {
    if (placement.destinationLocationId) {
      byDestinationId.set(placement.destinationLocationId, placement);
    }
  });
  return [...byDestinationId.values()];
}


export async function placeRequiredCreatorOpeningHotspots(params: {
  scene: SceneSnapshot;
  imageUrl: string;
  sourceLocation: ScenarioPresetLocation;
  destinations: ScenarioPresetLocation[];
  settings: GameSettings;
  activeScenario: Scenario;
  onProgress?: (message: string) => void;
}) {
  let placements: OpeningHotspotPlacement[] = [];
  let firstError: unknown = null;
  try {
    placements = await placeOpeningHotspots({
      scene: params.scene,
      settings: params.settings,
      activeScenario: params.activeScenario,
      imageUrl: params.imageUrl,
      sourceLocation: params.sourceLocation,
      destinations: params.destinations,
    });
  } catch (error) {
    firstError = error;
  }

  for (let retryRound = 1; retryRound <= 2; retryRound += 1) {
    const missing = findMissingCreatorOpeningDestinations(params.destinations, placements);
    if (!missing.length) return placements;
    params.onProgress?.(
      `${params.sourceLocation.name}还有 ${missing.length} 个入口未识别，正在逐个重试（${retryRound}/2）。`,
    );
    const retries = await Promise.allSettled(
      missing.map((destination) => placeOpeningHotspots({
        scene: params.scene,
        settings: params.settings,
        activeScenario: params.activeScenario,
        imageUrl: params.imageUrl,
        sourceLocation: params.sourceLocation,
        destinations: [destination],
        allowProgramConfirmedRouteFallback: true,
      })),
    );
    retries.forEach((result) => {
      if (result.status === "fulfilled") {
        placements = mergeCreatorOpeningPlacements(placements, result.value);
      }
    });
  }

  const missing = findMissingCreatorOpeningDestinations(params.destinations, placements);
  if (missing.length) {
    const detail = firstError instanceof Error ? `；首次识别：${firstError.message}` : "";
    throw new Error(
      `${params.sourceLocation.name}的全景没有为这些规划连接找到可验证入口：${missing.map((item) => item.name).join("、")}${detail}`,
    );
  }
  return placements;
}


export async function prepareCreatorSceneImages(params: {
  drafts: Array<{ location: ScenarioPresetLocation; scene: SceneSnapshot }>;
  activeScenario: Scenario;
  settings: GameSettings;
  gameSeed: number;
  creatorImageMode?: "panorama";
  initialImagesByLocationId?: Record<string, SceneImageVariant>;
  initialNavigationPlacementsByLocationId?: Record<string, OpeningHotspotPlacement[]>;
  seedReferenceImage?: string;
  onImageReady?: (locationId: string, image: SceneImageVariant) => void;
  // Only newly playable scenes. Existing complete assets are already in the editor.
  onScenePlayableReady?: (
    locationId: string,
    image: SceneImageVariant,
    placements: OpeningHotspotPlacement[],
  ) => void;
  allowDisconnected?: boolean;
  retryDelayMs?: number;
  onProgress?: (message: string) => void;
}) {
  const plan = buildCreatorSceneGenerationPlan(
    params.drafts.map((draft) => draft.location),
    params.activeScenario.mapPortals || [],
    {
      allowDisconnected: params.allowDisconnected,
      ...creatorSceneModeOptions(params.activeScenario),
      // RULES G35: connector or text is decided on the whole world, as for the descriptions.
      worldLocations: params.activeScenario.presetLocations || [],
    },
  );
  const draftsById = new Map(params.drafts.map((draft) => [draft.location.id, draft]));
  const draftLocationIds = new Set(params.drafts.map((draft) => draft.location.id));
  const worldLocations = params.activeScenario.presetLocations?.length
    ? params.activeScenario.presetLocations
    : params.drafts.map((draft) => draft.location);
  const worldLocationById = new Map(worldLocations.map((location) => [location.id, location]));
  const destinationsByLocationId = new Map(params.drafts.map((draft) => [
    draft.location.id,
    getLocationConnections(
      draft.location,
      worldLocations,
      params.activeScenario.mapPortals || [],
    )
      .map((id) => worldLocationById.get(id))
      .filter(Boolean) as ScenarioPresetLocation[],
  ]));
  const pendingLocationIds = new Set(params.activeScenario.creativeBrief?.worldEditPendingVisuals?.locationIds || []);
  const initialImageEntries = Object.entries(params.initialImagesByLocationId || {}).filter(
    ([locationId, image]) => !pendingLocationIds.has(locationId)
      && draftLocationIds.has(locationId) && Boolean(image?.url) && !image.error,
  );
  const existingScenesByLocationId = collectCreatorOpeningScenesByLocationId(params.activeScenario);
  const generated = new Map<string, SceneImageVariant>(
    initialImageEntries.filter(
      ([locationId, image]) => creatorSceneImageMatchesConnections(
        image,
        destinationsByLocationId.get(locationId) || [],
        draftsById.get(locationId)?.location.imagePromptHint,
        existingScenesByLocationId.get(locationId)?.imageVariants
          || draftsById.get(locationId)?.scene.imageVariants,
      ),
    ),
  );
  const reusedLocationIds = new Set(generated.keys());
  const staleExistingImageCount = initialImageEntries.length - generated.size;
  const textLocationIds = plan.textLocationIds.filter((locationId) => !generated.has(locationId));
  // A connector whose other end lies in another region is drawn now only if that
  // end already has its panorama; otherwise it waits for that region (RULES S5).
  const outsideEndpoint = (locationId: string) => {
    const location = worldLocationById.get(locationId);
    const scene = existingScenesByLocationId.get(locationId);
    const image = scene && getSceneImage(scene);
    return location && scene && image?.url && !image.error ? { location, scene, image } : null;
  };
  const deferredConnectorLocationIds: string[] = [];
  const connectorTasks = [
    ...plan.connectorTasks,
    ...plan.outsideConnectorTasks.filter((task) => {
      const ready = task.outsideLocationIds.every((id) => outsideEndpoint(id));
      if (!ready && !generated.has(task.locationId)) deferredConnectorLocationIds.push(task.locationId);
      return ready;
    }),
  ].filter((task) => !generated.has(task.locationId));
  const total = textLocationIds.length + connectorTasks.length;
  let completed = 0;
  const sceneImageFailures: string[] = [];
  let startReadyConnectors = () => {};

  const navigationPlacementsByLocationId: Record<string, OpeningHotspotPlacement[]> = {};
  const placementErrors = new Map<string, string>();
  const placementSettings = {
    ...params.settings,
    textModel: params.settings.textModel === "gpt-5.6-terra"
      ? "gpt-5.6-sol"
      : params.settings.textModel,
  };
  const runPlacementBatch = async (
    requests: Array<{
      requestId: string;
      scene: SceneSnapshot;
      imageUrl: string;
      sourceLocation: ScenarioPresetLocation;
      destinations: ScenarioPresetLocation[];
      allowProgramConfirmedRouteFallback?: boolean;
    }>,
  ) => {
    if (!requests.length) return;
    try {
      await placeOpeningHotspotsBatch({
        settings: placementSettings,
        activeScenario: params.activeScenario,
        requests,
        onResult: (event) => {
          if (!event.ok) {
            placementErrors.set(event.requestId, event.error || "入口识别失败");
            return;
          }
          navigationPlacementsByLocationId[event.requestId] = mergeCreatorOpeningPlacements(
            navigationPlacementsByLocationId[event.requestId] || [],
            event.placements || [],
          );
        },
      });
    } catch (error) {
      requests.forEach((request) => placementErrors.set(
        request.requestId,
        error instanceof Error ? error.message : String(error),
      ));
    }
    // A refinement batch can contain multiple exits for one scene. Only signal
    // completion once all destinations are present, including on a later retry.
    if (!params.onScenePlayableReady) return;
    for (const id of new Set(requests.map(request => request.requestId))) {
      const placements = navigationPlacementsByLocationId[id] || [];
      const image = generated.get(id);
      if (image && !findMissingCreatorOpeningDestinations(destinationsByLocationId.get(id) || [], placements).length) {
        params.onScenePlayableReady(id, image, placements);
      }
    }
  };

  // Stream hotspot placement immediately as each panorama completes so vision calls
  // overlap with remaining image generation instead of queuing behind the slowest image.
  const scheduledPlacementIds = new Set<string>();
  const inFlightPlacements: Promise<void>[] = [];
  const scheduleHotspotPlacementForLocation = (locationId: string) => {
    if (scheduledPlacementIds.has(locationId)) return;
    const draft = draftsById.get(locationId);
    const image = generated.get(locationId);
    if (!draft || !image?.url) return;
    scheduledPlacementIds.add(locationId);
    const destinations = destinationsByLocationId.get(locationId) || [];
    if (!destinations.length) {
      navigationPlacementsByLocationId[locationId] = [];
      if (!reusedLocationIds.has(locationId)) params.onScenePlayableReady?.(locationId, image, []);
      return;
    }
    const reusablePlacements = (reusedLocationIds.has(locationId)
      ? params.initialNavigationPlacementsByLocationId?.[locationId] || [] : [])
      .filter((placement) => destinations.some((destination) => destination.id === placement.destinationLocationId));
    navigationPlacementsByLocationId[locationId] = reusablePlacements;
    const missingDestinations = findMissingCreatorOpeningDestinations(destinations, reusablePlacements);
    if (reusedLocationIds.has(locationId) && missingDestinations.length === 0) {
      return;
    }
    const promptScene = withCreatorNaturalEntrances(draft.scene, destinations);
    const jobPromise = runPlacementBatch([{
      requestId: locationId,
      scene: attachGeneratedImage(promptScene, image),
      imageUrl: image.url,
      sourceLocation: draft.location,
      destinations: missingDestinations,
    }]);
    inFlightPlacements.push(jobPromise);
  };
  for (const locationId of generated.keys()) {
    scheduleHotspotPlacementForLocation(locationId);
  }

  const reportProgress = (label: string) => {
    params.onProgress?.(`${label}（${completed}/${total}）`);
  };

  type GenerationTask = {
    locationId: string;
    buildParams: (attempt: number) => Omit<GenerateSceneImageParams, "settings" | "activeScenario"> & {
      settings?: GameSettings;
    };
  };

  const runGenerationBatch = async (
    tasks: GenerationTask[],
    stageLabel: string,
    onAttemptSettled?: () => void,
  ) => {
    const errors = new Map<string, string>();
    const runAttempt = async (attemptTasks: GenerationTask[], attempt: number) => {
      if (!attemptTasks.length) return [];
      const succeeded = new Set<string>();
      const requests: Parameters<typeof generateSceneImages>[0]["requests"] = [];
      attemptTasks.forEach((task) => {
        try {
          requests.push({ requestId: task.locationId, params: task.buildParams(attempt) });
        } catch (error) {
          errors.set(task.locationId, error instanceof Error ? error.message : String(error));
        }
      });
      if (!requests.length) return attemptTasks;
      try {
        await generateSceneImages({
          settings: params.settings,
          activeScenario: params.activeScenario,
          requests,
          onResult: (event) => {
            if (succeeded.has(event.requestId)) return;
            if (!event.ok || !event.image?.url || event.image.error) {
              errors.set(event.requestId, event.error || event.image?.error || "图片模型没有返回场景图。");
              return;
            }
            const locationId = event.requestId;
            const imageWithConnections = {
              ...event.image,
              creatorConnectionSignature: buildCreatorConnectionSignature(
                destinationsByLocationId.get(locationId) || [],
              ),
              creatorVisualPromptSignature: buildCreatorVisualPromptSignature(
                draftsById.get(locationId)?.location.imagePromptHint,
                destinationsByLocationId.get(locationId) || [],
              ),
            };
            generated.set(locationId, imageWithConnections);
            params.onImageReady?.(locationId, imageWithConnections);
            succeeded.add(locationId);
            completed += 1;
            reportProgress(`已生成：${draftsById.get(locationId)?.location.name || locationId}`);
            // Overlap both ready connectors and this scene's hotspot placement immediately
            // rather than waiting for the slowest sibling panorama to finish.
            onAttemptSettled?.();
            scheduleHotspotPlacementForLocation(locationId);
          },
        });
      } catch (error) {
        requests.forEach((request) => {
          if (!succeeded.has(request.requestId)) {
            errors.set(request.requestId, error instanceof Error ? error.message : String(error));
          }
        });
      }
      onAttemptSettled?.();
      return attemptTasks.filter((task) => !succeeded.has(task.locationId));
    };

    let failedTasks = await runAttempt(tasks, 1);
    if (failedTasks.length) {
      params.onProgress?.(`${stageLabel}首次生成有 ${failedTasks.length} 个地点失败，正在补发重试。`);
      await new Promise((resolve) => setTimeout(resolve, params.retryDelayMs ?? 1500));
      failedTasks = await runAttempt(failedTasks, 2);
    }
    if (!failedTasks.length) return;

    failedTasks.forEach((task) => sceneImageFailures.push(
      `${draftsById.get(task.locationId)?.location.name || task.locationId}：${errors.get(task.locationId) || "图片未生成"}`,
    ));
    const names = failedTasks.map((task) => (
      draftsById.get(task.locationId)?.location.name || task.locationId
    ));
    const detail = errors.get(failedTasks[0]?.locationId || "")
      ? `：${errors.get(failedTasks[0]?.locationId || "")}`
      : "";
    params.onProgress?.(
      `${stageLabel}补发后仍有 ${failedTasks.length} 个地点失败（${names.join("、")}）${detail}；已成功图片将先保存。`,
    );
  };

  if (!total) {
    params.onProgress?.("所选区域的全景已经存在，本次不会重复生成。");
  } else {
    if (staleExistingImageCount > 0) {
      params.onProgress?.(`发现 ${staleExistingImageCount} 张全景仍按旧连接绘制，正在重新生成。`);
    }
    reportProgress(`正在并发生成 ${textLocationIds.length} 个纯文字场景`);
    const textTasks = textLocationIds.map((locationId, index): GenerationTask => ({
      locationId,
      buildParams: (attempt) => {
        const draft = draftsById.get(locationId);
        if (!draft) throw new Error(`找不到地点草稿：${locationId}`);
        return {
          scene: params.creatorImageMode !== "panorama" && params.settings.enablePanorama === false
            ? withCreatorNaturalEntrances(draft.scene, destinationsByLocationId.get(locationId) || [])
            : {
            ...draft.scene,
            state: {
              ...draft.scene.state,
              flags: {
                ...draft.scene.state?.flags,
                creatorPanoramaPromptVersion: CREATOR_PANORAMA_PROMPT_VERSION,
              },
            },
          },
          settings: attempt > 1
            ? { ...params.settings, imageGenerationMode: "contextual" }
            : params.settings,
          sceneHistory: [],
          gameSeed: params.gameSeed + index + (attempt - 1) * 1009,
          reason: "initial",
          creatorImageMode: params.creatorImageMode,
          imageIndex: 0,
          panoramaReferenceMode: "text",
          panoramaReferenceDepth: 0,
          transitionReferenceImage: params.seedReferenceImage && draft.location.role === "start"
            ? { dataUrl: params.seedReferenceImage, kind: "context_image", purpose: "transition" }
            : undefined,
        };
      },
    }));
    const connectorGenerationTasks = connectorTasks.map((task, index): GenerationTask => ({
      locationId: task.locationId,
      buildParams: (attempt) => {
        const draft = draftsById.get(task.locationId);
        const leftOutside = draftsById.has(task.leftLocationId) ? null : outsideEndpoint(task.leftLocationId);
        const rightOutside = draftsById.has(task.rightLocationId) ? null : outsideEndpoint(task.rightLocationId);
        const leftDraft = draftsById.get(task.leftLocationId) || leftOutside || undefined;
        const rightDraft = draftsById.get(task.rightLocationId) || rightOutside || undefined;
        const leftImage = generated.get(task.leftLocationId) || leftOutside?.image;
        const rightImage = generated.get(task.rightLocationId) || rightOutside?.image;
        if (!draft || !leftDraft || !rightDraft || !leftImage || !rightImage) {
          throw new Error(`连接场景“${draft?.location.name || task.locationId}”缺少两端真实全景。`);
        }
        // RULES G38: a one-exit connector has one neighbour and one reference image.
        const single = task.leftLocationId === task.rightLocationId;
        return {
          scene: draft.scene,
          settings: { ...params.settings, imageGenerationMode: "contextual" },
          sceneHistory: single ? [attachGeneratedImage(leftDraft.scene, leftImage)] : [
            attachGeneratedImage(leftDraft.scene, leftImage),
            attachGeneratedImage(rightDraft.scene, rightImage),
          ],
          connectorReferences: (single ? [leftDraft] : [leftDraft, rightDraft]).map(endpoint => ({
            sceneId: endpoint.scene.id,
            description: summarizeConnectedLocationForVisualBrief(endpoint.location),
          })),
          gameSeed: params.gameSeed + textLocationIds.length + index + (attempt - 1) * 1009,
          reason: "initial",
          creatorImageMode: params.creatorImageMode,
          imageIndex: 0,
          panoramaReferenceMode: "text",
          panoramaReferenceDepth: 0,
        };
      },
    }));
    const startedConnectorIds = new Set<string>();
    // The image-edit endpoint rejects bursts with 429 after holding each request
    // for ~75 s (2026-11-07: 14 of 76 connector requests). Keep at most
    // CONNECTOR_IN_FLIGHT connector edits running; the next one starts as soon as
    // one finishes. Panoramas use the generation endpoint and stay fully parallel.
    const CONNECTOR_IN_FLIGHT = 5;
    const connectorQueue: GenerationTask[] = [];
    let connectorsRunning = 0;
    let connectorDrained: () => void = () => {};
    const connectorIdle = () => !connectorsRunning && !connectorQueue.length;
    const pumpConnectors = () => {
      while (connectorsRunning < CONNECTOR_IN_FLIGHT && connectorQueue.length) {
        const task = connectorQueue.shift()!;
        connectorsRunning += 1;
        runGenerationBatch([task], "参考邻图的连接场景").catch(error => {
          if (!generated.has(task.locationId)) sceneImageFailures.push(`${draftsById.get(task.locationId)?.location.name || task.locationId}：${
            error instanceof Error ? error.message : String(error)}`);
        }).finally(() => {
          connectorsRunning -= 1;
          pumpConnectors();
        });
      }
      if (connectorIdle()) connectorDrained();
    };
    startReadyConnectors = () => {
      const ready = connectorGenerationTasks.filter((task, index) =>
        !startedConnectorIds.has(task.locationId)
        && [connectorTasks[index].leftLocationId, connectorTasks[index].rightLocationId]
          .every(id => generated.has(id) || (!draftsById.has(id) && outsideEndpoint(id))));
      if (!ready.length) return;
      ready.forEach(task => startedConnectorIds.add(task.locationId));
      reportProgress(`相邻全景已就绪，排队生成 ${ready.length} 个参考邻图的连接场景（同时最多 ${CONNECTOR_IN_FLIGHT} 张）`);
      connectorQueue.push(...ready);
      pumpConnectors();
    };
    // Overlap ready bridges with the remaining panoramas and their retries.
    startReadyConnectors();
    await runGenerationBatch(textTasks, "纯文字场景", startReadyConnectors);
    // The plan forbids connector-to-connector dependencies; every runnable task is now queued.
    if (!connectorIdle()) await new Promise<void>(resolve => { connectorDrained = resolve; });
    connectorGenerationTasks.filter(task => !startedConnectorIds.has(task.locationId)).forEach(task => {
      const message = `连接场景“${draftsById.get(task.locationId)?.location.name || task.locationId}”缺少两端真实全景。`;
      sceneImageFailures.push(message);
      params.onProgress?.(`${message}已完成图片保留，本次不发送该连接图。`);
    });
  }

  params.onProgress?.(`已取得 ${generated.size}/${params.drafts.length} 张全景，正在收尾入口定位。`);
  for (const locationId of generated.keys()) {
    scheduleHotspotPlacementForLocation(locationId);
  }
  if (inFlightPlacements.length) {
    await Promise.allSettled(inFlightPlacements);
  }
  const placementJobs = params.drafts.flatMap((draft) => {
    const image = generated.get(draft.location.id);
    const destinations = destinationsByLocationId.get(draft.location.id) || [];
    if (!image?.url || !destinations.length) {
      navigationPlacementsByLocationId[draft.location.id] ||= [];
      return [];
    }
    const currentPlacements = navigationPlacementsByLocationId[draft.location.id] || [];
    if (
      reusedLocationIds.has(draft.location.id)
      && findMissingCreatorOpeningDestinations(destinations, currentPlacements).length === 0
    ) {
      return [];
    }
    const promptScene = withCreatorNaturalEntrances(draft.scene, destinations);
    return [{
      draft,
      scene: attachGeneratedImage(promptScene, image),
      imageUrl: image.url,
      destinations,
    }];
  });
  for (let retryRound = 1; retryRound <= 2; retryRound += 1) {
    const retryRequests = placementJobs.flatMap((job) => {
      // The API owns transport retries; only a successful but incomplete recognition can be refined here.
      if (placementErrors.has(job.draft.location.id)) return [];
      const missing = findMissingCreatorOpeningDestinations(
        job.destinations,
        navigationPlacementsByLocationId[job.draft.location.id] || [],
      );
      if (missing.length) {
        params.onProgress?.(
          `${job.draft.location.name}还有 ${missing.length} 个入口未识别，正在并发逐个重试（${retryRound}/2）。`,
        );
      }
      return missing.map((destination) => ({
        requestId: job.draft.location.id,
        scene: job.scene,
        imageUrl: job.imageUrl,
        sourceLocation: job.draft.location,
        destinations: [destination],
        allowProgramConfirmedRouteFallback: true,
      }));
    });
    if (!retryRequests.length) break;
    await runPlacementBatch(retryRequests);
  }
  const placementFailures = placementJobs.flatMap((job) => {
    const missing = findMissingCreatorOpeningDestinations(
      job.destinations,
      navigationPlacementsByLocationId[job.draft.location.id] || [],
    );
    if (!missing.length) return [];
    return [`${job.draft.location.name}：${missing.map((item) => item.name).join("、")}没有找到入口${
      placementErrors.get(job.draft.location.id)
        ? `（${placementErrors.get(job.draft.location.id)}）`
        : ""
    }`];
  });
  if (placementFailures.length) {
    params.onProgress?.(
      `已有图片和成功入口将继续保留；${placementFailures.length} 个地点的入口仍需稍后局部重试。`,
    );
  }

  if (deferredConnectorLocationIds.length) {
    params.onProgress?.(`${deferredConnectorLocationIds.length} 个连接场景要等另一头的区域画好后再画。`);
  }
  return {
    imagesByLocationId: Object.fromEntries(generated),
    navigationPlacementsByLocationId,
    sceneImageFailures,
    hotspotPlacementFailures: placementFailures,
    /** Connectors waiting for the other end's region (not failures). */
    deferredConnectorLocationIds,
  };
}


export function loadOpeningCanvasImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("无法读取创作者模式的全景图。"));
    image.src = masterImageUrl(url);
  });
}


export function drawOpeningTransitionMarker(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  imageWidth: number,
) {
  context.strokeStyle = "rgba(242, 190, 92, 0.96)";
  context.lineWidth = Math.max(4, Math.round(imageWidth * 0.004));
  context.setLineDash([
    Math.max(12, Math.round(imageWidth * 0.012)),
    Math.max(8, Math.round(imageWidth * 0.007)),
  ]);
  context.strokeRect(x, y, width, height);
  context.setLineDash([]);
  context.strokeStyle = "rgba(0, 0, 0, 0.82)";
  context.lineWidth = Math.max(2, Math.round(imageWidth * 0.0015));
  context.strokeRect(x, y, width, height);
}


export async function createMarkedOpeningPanorama(
  imageUrl: string,
  placement: OpeningHotspotPlacement,
) {
  const image = await loadOpeningCanvasImage(imageUrl);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const markerWidth = Math.max(0.035, Math.min(0.3, Number(placement.width) || 0.1));
  const markerHeight = Math.max(0.045, Math.min(0.35, Number(placement.height) || 0.12));
  const boundsLeft = Number(placement.bounds?.minX);
  const boundsTop = Number(placement.bounds?.minY);
  const left = Number.isFinite(boundsLeft)
    ? ((boundsLeft % 1) + 1) % 1
    : ((clampUnit(Number(placement.x) || 0.5) - markerWidth / 2) % 1 + 1) % 1;
  const top = Number.isFinite(boundsTop)
    ? Math.max(0, Math.min(1 - markerHeight, boundsTop))
    : Math.max(0, Math.min(1 - markerHeight, clampUnit(Number(placement.y) || 0.5) - markerHeight / 2));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("浏览器无法创建创作者模式带框全景图。");
  context.drawImage(image, 0, 0, width, height);
  const pixelX = left * width;
  const pixelY = top * height;
  const pixelWidth = markerWidth * width;
  const pixelHeight = Math.min(markerHeight, 1 - top) * height;
  if (left + markerWidth > 1) {
    const rightWidth = (1 - left) * width;
    drawOpeningTransitionMarker(context, pixelX, pixelY, rightWidth, pixelHeight, width);
    drawOpeningTransitionMarker(
      context,
      0,
      pixelY,
      pixelWidth - rightWidth,
      pixelHeight,
      width,
    );
  } else {
    drawOpeningTransitionMarker(context, pixelX, pixelY, pixelWidth, pixelHeight, width);
  }
  return canvas.toDataURL("image/png");
}


export function openingPerformanceLines(event: ScenarioOpeningFirstMomentEvent) {
  const lines = Array.isArray(event.lines)
    ? event.lines
        .map((line) => cleanText(line, 240))
        .filter(Boolean)
        .slice(0, 6)
    : [];
  const fallback = cleanText(event.line, 420);
  return lines.length ? lines : fallback ? [fallback] : [];
}


export function openingPerformanceEntityKind(
  targetType: ScenarioOpeningFirstMomentEvent["targetType"],
): OpeningPerformanceTarget["targetType"] {
  if (targetType === "character") return "character";
  if (targetType === "mechanism") return "mechanism";
  if (targetType === "clue") return "clue";
  if (targetType === "region") return "region";
  return "item";
}


export function inferOpeningPerformanceAutoTarget(text: string): {
  targetType: OpeningPerformanceTarget["targetType"];
  targetName: string;
  title: string;
  presentation: ScenarioOpeningFirstMomentEvent["presentation"];
} {
  const normalized = text.toLowerCase();
  if (/终端|屏幕|电脑|显示器|记录|数据|日志|信号|通讯|terminal|screen|log|signal/.test(normalized)) {
    return {
      targetType: "mechanism",
      targetName: "信息载体",
      title: "信息载体出现变化",
      presentation: "event_prompt",
    };
  }
  if (/广播|喇叭|扬声|声音|警报|报警|铃|播报|announcement|alarm|speaker/.test(normalized)) {
    return {
      targetType: "mechanism",
      targetName: "声音来源",
      title: "声音响起",
      presentation: "event_prompt",
    };
  }
  if (/门|闸|锁|升降|电梯|机关|装置|开关|阀|管线|设备|door|gate|lock|switch|valve/.test(normalized)) {
    return {
      targetType: "mechanism",
      targetName: "发生变化的装置",
      title: "装置启动",
      presentation: "event_prompt",
    };
  }
  if (/线索|痕迹|标记|记号|裂缝|血|脚印|涂写|遗留|clue|trace|mark/.test(normalized)) {
    return {
      targetType: "clue",
      targetName: "异常痕迹",
      title: "异常痕迹",
      presentation: "inspect",
    };
  }
  if (/窗|远处|外面|天井|深处|下方|上方|建筑|结构|城市|光|黑暗|画面|区域|window|outside|below|above/.test(normalized)) {
    return {
      targetType: "region",
      targetName: "值得注意的画面区域",
      title: "画面中出现异常",
      presentation: "event_prompt",
    };
  }
  return {
    targetType: "item",
    targetName: "引起注意的物件",
    title: "物件出现变化",
    presentation: "event_prompt",
  };
}


export function createOpeningPerformanceTarget(
  scenario: Scenario,
  createdAt: number,
): OpeningPerformanceTarget | null {
  const event = scenario.openingFirstMomentEvent;
  if (!event?.enabled) return null;
  const profile =
    event.targetProfileId && Array.isArray(scenario.characterProfiles)
      ? scenario.characterProfiles.find((item) => item.id === event.targetProfileId)
      : null;
  const lines = openingPerformanceLines(event);
  if (!lines.length) return null;
  const targetType =
    event.targetType === "auto" && profile
      ? "character"
      : openingPerformanceEntityKind(event.targetType);
  const line = lines.join("\n");
  const inferredTarget =
    targetType === "item" && event.targetType === "auto" && !profile
      ? inferOpeningPerformanceAutoTarget(
          [
            line,
            event.title,
            event.targetName,
            scenario.title,
            scenario.description,
            scenario.systemPrompt,
          ].join("\n"),
        )
      : null;
  const resolvedTargetType = inferredTarget?.targetType || targetType;
  const targetName =
    cleanText(event.targetName, 80) ||
    cleanText(profile?.name, 80) ||
    inferredTarget?.targetName ||
    (resolvedTargetType === "character" ? "开局角色" : "引起注意的物件");
  const title =
    cleanText(event.title, 80) ||
    inferredTarget?.title ||
    targetName ||
    "开局演出";
  const resolvedLine = line || title;
  const characterId =
    resolvedTargetType === "character"
      ? createWorldCharacterId(targetName)
      : undefined;
  return {
    event,
    hotspotId:
      cleanText(event.targetHotspotId, 140) ||
      `opening_performance_${makeSafeId(scenario.id, "scenario")}_${makeSafeId(targetName, "target")}_${createdAt}`,
    targetType: resolvedTargetType,
    targetName,
    title,
    line: resolvedLine,
    lines,
    presentation:
      (event.targetType === "auto" && !profile && inferredTarget
        ? inferredTarget.presentation
        : event.presentation) ||
      inferredTarget?.presentation ||
      (resolvedTargetType === "character" ? "dialogue" : "event_prompt"),
    characterId,
    profileId: profile?.id,
    profileRole: cleanText(profile?.role, 120) || undefined,
    profileDescription: cleanText(profile?.description, 220) || undefined,
    profileAppearance: cleanText(profile?.appearance, 220) || undefined,
  };
}


export function describeOpeningPerformanceTarget(target: OpeningPerformanceTarget | null) {
  if (!target) return "";
  return [
    `画面里有${target.targetName}。`,
    target.profileAppearance ? `${target.profileAppearance}。` : "",
  ]
    .filter(Boolean)
    .join("\n");
}


export function createOpeningPerformanceHotspot(params: {
  scene: SceneSnapshot;
  target: OpeningPerformanceTarget;
  createdAt: number;
}): SceneHotspot {
  const { scene, target, createdAt } = params;
  const isCharacter = target.targetType === "character";
  const isMechanism = target.targetType === "mechanism";
  const interactionMode: "dialogue" | "inspect" | "use" = isCharacter
    ? "dialogue"
    : isMechanism
      ? "use"
      : "inspect";
  const x = 0.52;
  const y = isCharacter ? 0.48 : 0.5;
  const width = isCharacter ? 0.14 : 0.12;
  const height = isCharacter ? 0.24 : 0.12;
  const minX = clampUnit(x - width / 2);
  const maxX = clampUnit(x + width / 2);
  const minY = clampUnit(y - height / 2);
  const maxY = clampUnit(y + height / 2);
  const yaw = 0;
  const pitch = isCharacter ? -0.04 : -0.02;
  const minYaw = -0.22;
  const maxYaw = 0.22;
  const minPitch = pitch - (isCharacter ? 0.22 : 0.12);
  const maxPitch = pitch + (isCharacter ? 0.22 : 0.12);
  return {
    id: target.hotspotId,
    type: isCharacter ? "dialogue" : "note",
    label: isCharacter
      ? `互动 ${target.targetName}`
      : isMechanism
        ? `操作 ${target.targetName}`
        : `查看 ${target.targetName}`,
    x,
    y,
    yaw,
    pitch,
    width,
    height,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      minYaw,
      maxYaw,
      minPitch,
      maxPitch,
    },
    content: target.line || target.title,
    sourceSceneId: scene.id,
    createdByAction: "开局演出绑定对象",
    createdAt,
    expandedByDefault: false,
    entityKind: target.targetType === "region" ? "background" : target.targetType,
    entityName: target.targetName,
    interactionMode,
    characterName: isCharacter ? target.targetName : undefined,
    characterId: isCharacter ? target.characterId : undefined,
    dialogueHistory: isCharacter && target.line
      ? [
          {
            id: createHotspotId("opening_performance_line"),
            role: "character",
            text: target.line,
            createdAt,
          },
        ]
      : undefined,
    dialogueSettings: isCharacter
      ? {
          tailSide: "auto",
          width: 332,
          opacity: 82,
          offsetX: 0,
          offsetY: 0,
        }
      : undefined,
  };
}


export function createNavigationLabel(location: ScenarioPresetLocation) {
  const name = cleanText(location.name, 18) || "目标地点";
  return `前往 ${name}`;
}


export function inferOpeningSpaceTopology(
  location: ScenarioPresetLocation,
  connectedDestinations: ScenarioPresetLocation[],
): SpaceTopology {
  const text = [
    location.name,
    location.description,
    location.navigationHint,
    location.interactionFocus,
    location.role,
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
  if (
    text.includes("space topology: enclosed") ||
    text.includes("space topology: bounded") ||
    text.includes("space topology: interior room")
  ) {
    return "enclosed";
  }
  if (
    text.includes("space topology: passage") ||
    text.includes("space topology: corridor") ||
    text.includes("space topology: crawlspace") ||
    text.includes("space topology: vertical shaft") ||
    text.includes("space topology: transit")
  ) {
    return "passage";
  }
  if (
    text.includes("space topology: hub") ||
    text.includes("space topology: junction")
  ) {
    return "hub";
  }
  if (
    text.includes("space topology: open_area") ||
    text.includes("space topology: open area") ||
    text.includes("space topology: exterior") ||
    text.includes("space topology: outdoor")
  ) {
    return "open_area";
  }
  const enclosedPattern =
    /房间|房门|门内|室内|屋内|屋子|卧室|客厅|办公室|商店|店铺|小店|舱室|隔室|空室|炮台间|厨房层|登记口|观景廊|船舱|车厢|牢房|密室|储藏|仓库|库房|柜|room|chamber|shop|store|cabin|cell|office|interior|closet|warehouse|home|market|safe/;
  const passagePattern =
    /走廊|窄廊|过道|通道|甬道|长廊|楼梯|台阶|阶梯|坡道|电梯|梯井|竖井|检修缝|爬行|桥|隧道|管道|门廊|货轨|管束背面|corridor|hallway|passage|tunnel|stairs|stairwell|elevator|bridge|duct|shaft|transit|service|crawlspace/;
  const hubPattern =
    /广场|枢纽|交叉|岔路|大厅|门厅|中庭|站台|车站|码头|集散|壁龛群|外壳平台|plaza|square|intersection|crossroad|junction|hub|station|terminal|lobby|atrium|landmark/;
  const openPattern =
    /室外|户外|街|道路|街区|庭院|院子|平台|露台|屋顶|荒野|森林|河岸|外环|壳外|外壳|open|outdoor|street|road|courtyard|platform|terrace|rooftop|field|exterior/;
  if (passagePattern.test(text)) return "passage";
  if (hubPattern.test(text) || connectedDestinations.length >= 3) return "hub";
  if (openPattern.test(text)) return "open_area";
  if (enclosedPattern.test(text)) return "enclosed";
  return connectedDestinations.length >= 2 ? "hub" : "unknown";
}


export function buildOpeningSceneImagePrompt(params: {
  scenario: Scenario;
  location: ScenarioPresetLocation;
  planItem: OpeningWorldPlanLocation;
  connectedDestinations: ScenarioPresetLocation[];
  allLocationsById: Map<string, ScenarioPresetLocation>;
  openingPerformanceTarget?: OpeningPerformanceTarget | null;
}) {
  const { scenario, location, openingPerformanceTarget } = params;
  const region = scenario.mapRegions?.find((item) => item.id === location.regionId);
  const regionPrompt = [region?.visualGuide ? cleanText(region.visualGuide, 420) : ""]
    .filter(Boolean)
    .join("\n");
  const explicitImagePrompt = location.imagePromptHint
    ? normalizeLocationImagePrompt(location.imagePromptHint)
    : "";
  if (scenario.creativeBrief && !explicitImagePrompt) {
    throw new Error(`地点“${location.name}”还没有给画师看的图片句，请先在创作者模式第五步生成或填写。`);
  }
  // A creator's display name can be private to the project. Keep names
  // already present in the approved visual text, without inventing a prefix.
  const brief = scenario.creativeBrief;
  const locationPrompt = [
    brief && brief.worldSourceMode !== "fanwork"
      ? explicitImagePrompt
      : ensureLocationIdentityInImagePrompt({
          prompt: explicitImagePrompt,
          mode: brief?.worldSourceMode,
          sourceName: brief?.worldSourceName,
          locationName: location.name,
        }),
    explicitImagePrompt ? "" : regionPrompt,
    explicitImagePrompt
      ? ""
      : location.description
        ? cleanText(location.description, 520)
        : location.name
          ? `画出${cleanText(location.name, 80)}。`
          : "",
  ]
    .filter(Boolean)
    .join("\n");

  const prompt = [
    locationPrompt,
    describeOpeningPerformanceTarget(openingPerformanceTarget || null),
  ]
    .filter(Boolean)
    .join("\n");
  return normalizeLocationImagePrompt(scenario.creativeBrief && location.generationMode !== "connector"
    ? prompt
    : placeImagePromptQualityAfterStyle(prompt));
}


export function buildOpeningSceneSnapshot(params: {
  scenario: Scenario;
  location: ScenarioPresetLocation;
  planItem: OpeningWorldPlanLocation;
  connectedDestinations: ScenarioPresetLocation[];
  allLocationsById: Map<string, ScenarioPresetLocation>;
  createdAt: number;
  openingPerformanceTarget?: OpeningPerformanceTarget | null;
}) {
  const {
    scenario,
    location,
    planItem,
    connectedDestinations,
    allLocationsById,
    createdAt,
    openingPerformanceTarget,
  } = params;
  const title = cleanText(location.name, 60) || "开局地点";
  const locationKey = `preset_${makeSafeId(location.id || location.name)}`;
  const modeLabel =
    planItem.resolvedMode === "state_package" ? "重互动" : "轻互动";
  const routeText = connectedDestinations.length
    ? `这里已经和${connectedDestinations.map((item) => `“${item.name}”`).join("、")}相连。画面中的门、楼梯、桥、管道口或通道会成为可点击入口。`
    : "这里暂时没有连接到其他已生成开局场景。";
  const spaceTopology = inferOpeningSpaceTopology(location, connectedDestinations);
  const narrativeText = [
    `你位于“${title}”。`,
    location.description || "这里是作者在世界地图蓝图里设置的开局地点之一。",
    routeText,
    location.interactionFocus ? `这里的互动重点是：${location.interactionFocus}` : "",
    scenario.mainObjective ? `当前目标：${scenario.mainObjective}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const explorationPlan: ExplorationPlan = {
    role:
      planItem.resolvedMode === "state_package"
        ? "content_room"
        : connectedDestinations.length >= 3
          ? "hub"
          : "connector",
    interactionDensity: planItem.resolvedMode === "state_package" ? "full" : "light",
    visualGenerationMode:
      planItem.resolvedMode === "state_package" ? "state_package" : "natural_panorama",
    spaceTopology,
    reason: `世界卡开局包生成：${modeLabel}`,
    navigationFocus: connectedDestinations.map((item) => item.name),
    inSceneInteractionFocus: location.interactionFocus
      ? [location.interactionFocus]
      : [],
  };
  const imagePrompt = buildOpeningSceneImagePrompt({
    scenario,
    location,
    planItem,
    connectedDestinations,
    allLocationsById,
    openingPerformanceTarget,
  });

  return {
    id: `opening_scene_${makeSafeId(location.id || location.name)}_${createdAt}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    subtitle: modeLabel,
    locationKey,
    narrativeText,
    segments: [{ text: narrativeText, imageIndex: 0 }],
    state: {
      location: title,
      flags: {
        autoOpeningScene: true,
        openingWorldPackage: true,
        presetLocationId: location.id,
        presetRegionId: location.regionId,
        openingGenerationMode: planItem.resolvedMode,
        characterProfileId: location.characterProfileId,
      },
    },
    objects: [
      {
        id: `preset_location_${makeSafeId(location.id)}`,
        name: title,
        description: location.description || narrativeText,
        state: {
          presetLocationId: location.id,
          openingMode: planItem.resolvedMode,
          openingPriority: planItem.openingPriority,
          connections: connectedDestinations.map((item) => item.id),
        },
      },
    ],
    hotspots: [],
    options: [
      { id: "look_around_opening", iconName: "Eye", label: "环顾四周" },
      { id: "custom", iconName: "PenLine", label: "自由行动" },
    ],
    imagePrompt,
    imagePrompts: [imagePrompt],
    imageVariants: [],
    createdByAction: "世界卡开局世界包生成",
    createdAt,
    needsNewImage: true,
    explorationPlan,
  } satisfies SceneSnapshot;
}


export function attachGeneratedImage(scene: SceneSnapshot, image: SceneImageVariant) {
  const activeImage = getSceneImage(scene);
  if (activeImage?.id === image.id && activeImage.url === image.url) {
    return { ...scene, needsNewImage: false };
  }
  const ownedImage: SceneImageVariant = {
    ...image,
    ownerSceneId: scene.id,
    ownerLocationKey: scene.locationKey,
    generatedReason: "initial",
  };
  return {
    ...scene,
    imageVariants: [ownedImage],
    activeImageId: ownedImage.id,
    needsNewImage: false,
  };
}


export function createNavigationHotspot(params: {
  sourceScene: SceneSnapshot;
  targetScene: SceneSnapshot;
  targetLocation: ScenarioPresetLocation;
  placement: OpeningHotspotPlacement;
  gameplayRule?: SceneHotspot["gameplayRule"];
}) {
  const { sourceScene, targetScene, targetLocation, placement, gameplayRule } = params;
  const label = createNavigationLabel(targetLocation);
  const visualAnchorLabel = cleanText(
    placement.label?.trim().replace(/^前往\s*/, ""),
    40,
  );
  const visualAnchorText =
    visualAnchorLabel && visualAnchorLabel !== cleanText(targetLocation.name, 40)
      ? `画面识别入口：${visualAnchorLabel}。`
      : "";
  return {
    id: createHotspotId("opening_entrance"),
    type: "entrance",
    label,
    x: clampUnit(placement.x),
    y: clampUnit(placement.y),
    yaw:
      typeof placement.yaw === "number" && Number.isFinite(placement.yaw)
        ? placement.yaw
        : (clampUnit(placement.x) - 0.5) * Math.PI * 2,
    pitch:
      typeof placement.pitch === "number" && Number.isFinite(placement.pitch)
        ? clampPitch(placement.pitch)
        : Math.PI / 2 - clampUnit(placement.y) * Math.PI,
    width: placement.width,
    height: placement.height,
    bounds: placement.bounds,
    ...(placement.walkable === false ? { walkable: false } : {}),
    content: `前往“${targetLocation.name}”。${visualAnchorText}${placement.reason || ""}`.trim(),
    targetSceneId: targetScene.id,
    targetLocationKey: targetScene.locationKey,
    sourceSceneId: sourceScene.id,
    createdByAction: `前往${targetLocation.name}`,
    createdAt: Date.now(),
    generationStatus: "ready",
    expandedByDefault: false,
    gameplayRule,
  } satisfies SceneHotspot;
}


export function buildOpeningMapEdges(params: {
  generatedScenes: Array<Pick<GeneratedLocationScene, "location" | "scene">>;
  hotspotIdByPair: Map<string, string>;
}) {
  const { generatedScenes, hotspotIdByPair } = params;
  const used = new Set<string>();
  const edges: SceneMapEdge[] = [];

  for (const source of generatedScenes) {
    for (const target of generatedScenes) {
      if (target.location.id === source.location.id) continue;
      const sourceHotspotId = hotspotIdByPair.get(`${source.location.id}->${target.location.id}`);
      const targetHotspotId = hotspotIdByPair.get(`${target.location.id}->${source.location.id}`);
      if (!sourceHotspotId || !targetHotspotId) continue;
      const edgeKey = [source.location.id, target.location.id].sort().join("__");
      if (used.has(edgeKey)) continue;
      used.add(edgeKey);
      const sourceZ = Number((source.location as { z?: unknown }).z);
      const targetZ = Number((target.location as { z?: unknown }).z);
      const normalizedSourceZ = Number.isFinite(sourceZ) ? sourceZ : 0;
      const normalizedTargetZ = Number.isFinite(targetZ) ? targetZ : 0;
      const verticalDelta = Number((normalizedTargetZ - normalizedSourceZ).toFixed(2));
      const isVertical = Math.abs(verticalDelta) > 0.001;
      edges.push({
        id: `opening_edge_${source.scene.id}_${target.scene.id}`,
        fromSceneId: source.scene.id,
        toSceneId: target.scene.id,
        label: `${source.location.name} / ${target.location.name}`,
        relation: isVertical ? (verticalDelta > 0 ? "up" : "down") : "adjacent",
        verticalDelta: isVertical ? verticalDelta : undefined,
        connectionType: isVertical ? "vertical" : "path",
        floorLabel: isVertical
          ? String((target.location as { floorLabel?: unknown }).floorLabel || "").trim() ||
            target.location.name
          : undefined,
        sourceHotspotId,
        targetHotspotId,
        createdAt: Date.now(),
      });
    }
  }
  return edges;
}


export function rebindCreatorScopedOpeningNavigation(
  scenario: Scenario,
  regionIds: ReadonlySet<string>,
  previousScenario: Scenario = scenario,
): Scenario {
  const opening = scenario.openingScenes?.[0];
  if (!opening || !isGeneratedOpeningScene(opening)) return scenario;
  const affectedRegionIds = regionIds.size ? regionIds
    : new Set((scenario.mapRegions || []).map(region => region.id));
  const scenes = [opening.scene, ...(opening.scenes || [])];
  const byLocation = new Map<string, SceneSnapshot | null>();
  const byKey = new Map<string, string | null>();
  const locationBySceneId = new Map<string, string>();
  for (const old of previousScenario.openingScenes || []) {
    for (const scene of [old.scene, ...(old.scenes || [])]) {
      const id = String(scene.state?.flags?.presetLocationId || "");
      if (id) locationBySceneId.set(scene.id, id);
    }
  }
  for (const scene of scenes) {
    const id = String(scene.state?.flags?.presetLocationId || "");
    if (!id) continue;
    const previous = byLocation.get(id);
    byLocation.set(id, previous === null || (previous && previous.id !== scene.id) ? null : scene);
    locationBySceneId.set(scene.id, id);
    if (scene.locationKey) {
      const previousId = byKey.get(scene.locationKey);
      byKey.set(scene.locationKey, previousId !== undefined && previousId !== id ? null : id);
    }
  }
  const pending = new Set(scenario.creativeBrief?.worldEditPendingVisuals?.locationIds || []);
  const reboundIds = new Map<string, string>();
  const locations = scenario.presetLocations || [];
  const locationById = new Map(locations.map(location => [location.id, location]));
  const replacements = new Map<string, SceneSnapshot>();
  const edgeReplacements = new Map<string, SceneMapEdge>();
  const targetLocationId = (hotspot: SceneHotspot) => {
    const byId = locationBySceneId.get(hotspot.targetSceneId || "");
    const byLocationKey = byKey.get(hotspot.targetLocationKey || "");
    if (byLocationKey === null || (byId && byLocationKey && byId !== byLocationKey)) return undefined;
    return byId || byLocationKey;
  };
  const readyScene = (location: ScenarioPresetLocation) => {
    const scene = byLocation.get(location.id);
    const image = scene && getSceneImage(scene);
    return scene && image?.url && !image.error && !image.transient && !pending.has(location.id)
      && creatorSceneImageMatchesConnections(
        image, creatorLocationDestinations(scenario, location), location.imagePromptHint, scene.imageVariants,
      ) ? scene : undefined;
  };
  const navigation = (scene: SceneSnapshot, destinationId: string) => {
    const image = getSceneImage(scene)!;
    const validPosition = (point: { x: number; y: number }) =>
      Number.isFinite(point.x) && Number.isFinite(point.y)
      && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
    const hotspots = (scene.hotspots || []).filter(hotspot =>
      (hotspot.type === "entrance" || hotspot.type === "return")
      && targetLocationId(hotspot) === destinationId);
    if (hotspots.length > 1) return {};
    const hotspot = hotspots[0];
    if (hotspot) return validPosition(hotspot)
      && (!hotspot.baseImageId || hotspot.baseImageId === image.id)
      && (!hotspot.sourceSceneId || hotspot.sourceSceneId === scene.id)
      && (!hotspot.generationStatus || hotspot.generationStatus === "ready") ? { hotspot } : {};
    const cache = scene.state?.flags?.creatorNavigationCache as {
      imageId?: string; imageUrl?: string; placements?: OpeningHotspotPlacement[];
    } | undefined;
    const placements = cache?.imageId === image.id && cache.imageUrl === image.url
      && Array.isArray(cache.placements) ? cache.placements.filter(placement =>
        placement.destinationLocationId === destinationId
        && placement.placementSource === "vision" && validPosition(placement)) : [];
    return placements.length === 1 ? { placement: placements[0] } : {};
  };
  const previousEdges = [...(opening.mapEdges || []),
    ...(previousScenario.openingScenes || []).flatMap(item => item.mapEdges || [])];
  const pairKey = (left: string, right: string) => [left, right].sort().join("::");
  const edgePairKey = (edge: SceneMapEdge) => pairKey(
    locationBySceneId.get(edge.fromSceneId) || edge.fromSceneId,
    locationBySceneId.get(edge.toSceneId) || edge.toSceneId,
  );
  // Only bridge the batch boundary, using the current image's verified entrances.
  for (const left of locations.filter(location => affectedRegionIds.has(location.regionId || ""))) {
    for (const rightId of getLocationConnections(left, locations, scenario.mapPortals)) {
      const right = locationById.get(rightId);
      if (!right || affectedRegionIds.has(right.regionId || "")) continue;
      const leftScene = readyScene(left);
      const rightScene = readyScene(right);
      if (!leftScene || !rightScene) continue;
      const leftNav = navigation(leftScene, right.id);
      const rightNav = navigation(rightScene, left.id);
      if ((!leftNav.hotspot && !leftNav.placement) || (!rightNav.hotspot && !rightNav.placement)) continue;
      const makeHotspot = (source: SceneSnapshot, target: SceneSnapshot,
        location: ScenarioPresetLocation, nav: ReturnType<typeof navigation>) =>
        nav.hotspot || createNavigationHotspot({
          sourceScene: source, targetScene: target, targetLocation: location, placement: nav.placement!,
          gameplayRule: scenario.mapPortals?.find(portal =>
            portal.sourceLocationId === source.state.flags?.presetLocationId
            && portal.targetLocationId === location.id)?.gameplayRule,
        });
      const leftHotspot = makeHotspot(leftScene, rightScene, right, leftNav);
      const rightHotspot = makeHotspot(rightScene, leftScene, left, rightNav);
      const bind = (source: SceneSnapshot, target: SceneSnapshot, hotspot: SceneHotspot, reverse: SceneHotspot) => {
        if (hotspot.targetSceneId && hotspot.targetSceneId !== target.id) {
          reboundIds.set(hotspot.targetSceneId, target.id);
          locationBySceneId.set(hotspot.targetSceneId, String(target.state.flags?.presetLocationId || ""));
        }
        if (hotspot.targetSceneId === target.id && hotspot.sourceSceneId === source.id
          && hotspot.targetLocationKey === target.locationKey && hotspot.pairedHotspotId === reverse.id
          && source.hotspots?.includes(hotspot)) return;
        const current = replacements.get(source.id) || source;
        replacements.set(source.id, { ...current, hotspots: [
          ...(current.hotspots || []).filter(item => item.id !== hotspot.id),
          { ...hotspot, sourceSceneId: source.id, targetSceneId: target.id,
            targetLocationKey: target.locationKey, pairedHotspotId: reverse.id },
        ] });
      };
      if (!leftNav.hotspot && rightHotspot.type === "entrance") leftHotspot.type = "return";
      if (!rightNav.hotspot && leftHotspot.type === "entrance") rightHotspot.type = "return";
      bind(leftScene, rightScene, leftHotspot, rightHotspot);
      bind(rightScene, leftScene, rightHotspot, leftHotspot);
      const key = pairKey(left.id, right.id);
      const previousEdge = previousEdges.find(edge => edgePairKey(edge) === key);
      const forward = !previousEdge || locationBySceneId.get(previousEdge.fromSceneId) === left.id;
      const source = forward ? leftScene : rightScene;
      const target = forward ? rightScene : leftScene;
      const sourceHotspot = forward ? leftHotspot : rightHotspot;
      const targetHotspot = forward ? rightHotspot : leftHotspot;
      const edge = previousEdge ? { ...previousEdge,
        fromSceneId: source.id, toSceneId: target.id,
        sourceHotspotId: sourceHotspot.id, targetHotspotId: targetHotspot.id,
      } : buildOpeningMapEdges({
        generatedScenes: [{ location: left, scene: leftScene }, { location: right, scene: rightScene }],
        hotspotIdByPair: new Map([
          [`${left.id}->${right.id}`, leftHotspot.id], [`${right.id}->${left.id}`, rightHotspot.id],
        ]),
      })[0];
      if (!previousEdge || !opening.mapEdges?.includes(previousEdge)
        || JSON.stringify(previousEdge) !== JSON.stringify(edge)) edgeReplacements.set(key, edge);
    }
  }
  for (const [oldId, locationId] of locationBySceneId) {
    const scene = byLocation.get(locationId);
    if (scene && oldId !== scene.id && affectedRegionIds.has(locationById.get(locationId)?.regionId || "")) {
      reboundIds.set(oldId, scene.id);
    }
  }
  const rebindId = <T extends string | null | undefined>(id: T): T =>
    (id && reboundIds.get(id) || id) as T;
  const rebindCharacter = (character: WorldCharacterState): WorldCharacterState => {
    const references = [character.currentSceneId, character.homeSceneId, character.lastPresenceSceneId,
      ...(character.activityLocations || []).map(location => location.sceneId),
      ...(character.schedule?.actions || []).map(action => action.sceneId),
      character.movement?.destinationSceneId, ...(character.movement?.routeSceneIds || [])];
    if (!references.some(id => id && reboundIds.has(id))) return character;
    return {
      ...character,
      ...(character.currentSceneId ? { currentSceneId: rebindId(character.currentSceneId) } : {}),
      ...(character.homeSceneId ? { homeSceneId: rebindId(character.homeSceneId) } : {}),
      ...(character.lastPresenceSceneId ? { lastPresenceSceneId: rebindId(character.lastPresenceSceneId) } : {}),
      ...(character.activityLocations ? { activityLocations: character.activityLocations.map(location =>
        location.sceneId && reboundIds.has(location.sceneId)
          ? { ...location, sceneId: rebindId(location.sceneId) } : location) } : {}),
      ...(character.schedule ? { schedule: { ...character.schedule,
        actions: character.schedule.actions.map(action => ({ ...action, sceneId: rebindId(action.sceneId) })),
      } } : {}),
      ...(character.movement ? { movement: { ...character.movement,
        destinationSceneId: rebindId(character.movement.destinationSceneId),
        routeSceneIds: character.movement.routeSceneIds.map(id => rebindId(id)),
      } } : {}),
    };
  };
  const rebindScene = (scene: SceneSnapshot) => {
    const current = replacements.get(scene.id) || scene;
    return current.parentSceneId && reboundIds.has(current.parentSceneId)
      ? { ...current, parentSceneId: rebindId(current.parentSceneId) } : current;
  };
  const hotspotReboundIds = new Map<string, string>();
  for (const oldOpening of previousScenario.openingScenes || []) {
    for (const oldScene of [oldOpening.scene, ...(oldOpening.scenes || [])]) {
      const current = byLocation.get(locationBySceneId.get(oldScene.id) || "");
      if (!current) continue;
      const currentHotspots = (replacements.get(current.id) || current).hotspots || [];
      for (const hotspot of oldScene.hotspots || []) {
        if ((hotspot.type !== "entrance" && hotspot.type !== "return")
          || currentHotspots.some(candidate => candidate.id === hotspot.id)) continue;
        const destinationId = targetLocationId(hotspot);
        if (!destinationId) continue;
        const matches = currentHotspots.filter(candidate =>
          (candidate.type === "entrance" || candidate.type === "return")
          && targetLocationId(candidate) === destinationId
          && (!candidate.generationStatus || candidate.generationStatus === "ready"));
        if (matches.length === 1) hotspotReboundIds.set(hotspot.id, matches[0].id);
      }
    }
  }
  if (!replacements.size && !edgeReplacements.size && !reboundIds.size && !hotspotReboundIds.size) return scenario;
  const rebindTiles = (tiles: IllustratedRegionMapTile[] | undefined) => tiles?.map(tile => {
    if (!tile.markers?.some(marker => reboundIds.has(marker.sceneId || ""))) return tile;
    return { ...tile, markers: tile.markers.map(marker => reboundIds.has(marker.sceneId || "")
      ? { ...marker, sceneId: reboundIds.get(marker.sceneId!)! } : marker) };
  });
  const updatedOpening: ScenarioOpeningScene = {
    ...opening,
    scene: rebindScene(opening.scene),
    scenes: opening.scenes?.map(rebindScene),
    ...(edgeReplacements.size ? { mapEdges: [
      ...(opening.mapEdges || []).filter(edge => !edgeReplacements.has(edgePairKey(edge))),
      ...edgeReplacements.values(),
    ] } : {}),
    ...(opening.worldCharacters ? { worldCharacters: Object.fromEntries(
      Object.entries(opening.worldCharacters).map(([id, character]) => [id, rebindCharacter(character)]),
    ) } : {}),
    ...(opening.worldExtensions ? { worldExtensions: { ...opening.worldExtensions,
      illustratedRegionMaps: rebindTiles(opening.worldExtensions.illustratedRegionMaps),
      ...(opening.worldExtensions.mapSpaces ? { mapSpaces: opening.worldExtensions.mapSpaces.map(space =>
        space.parentSceneId && reboundIds.has(space.parentSceneId)
          ? { ...space, parentSceneId: rebindId(space.parentSceneId) } : space) } : {}),
      mapPortals: opening.worldExtensions.mapPortals?.map(portal => ({
        ...portal,
        sourceSceneId: rebindId(portal.sourceSceneId),
        targetSceneId: rebindId(portal.targetSceneId),
        ...(portal.sourceHotspotId && hotspotReboundIds.has(portal.sourceHotspotId)
          ? { sourceHotspotId: hotspotReboundIds.get(portal.sourceHotspotId) } : {}),
        ...(portal.targetHotspotId && hotspotReboundIds.has(portal.targetHotspotId)
          ? { targetHotspotId: hotspotReboundIds.get(portal.targetHotspotId) } : {}),
      })),
    } } : {}),
  };
  return { ...scenario, illustratedRegionMaps: rebindTiles(scenario.illustratedRegionMaps),
    openingScenes: [updatedOpening, ...scenario.openingScenes!.slice(1)] };
}


export function makeOpeningMapNodes(
  generatedScenes: Array<Pick<GeneratedLocationScene, "location" | "scene">>,
) {
  return generatedScenes.map(
    (item) =>
      ({
        locationKey: item.scene.locationKey,
        sceneId: item.scene.id,
        regionId: item.location.regionId,
        x: Number.isFinite(Number(item.location.x)) ? Number(item.location.x) : 0,
        y: Number.isFinite(Number(item.location.y)) ? Number(item.location.y) : 0,
        z: Number.isFinite(Number((item.location as { z?: unknown }).z))
          ? Number(Number((item.location as { z?: unknown }).z).toFixed(2))
          : 0,
        floorLabel:
          String((item.location as { floorLabel?: unknown }).floorLabel || "").trim(),
        visits: 1,
      }) satisfies SceneMapNode,
  );
}


export function isGeneratedOpeningScene(openingScene: ScenarioOpeningScene) {
  return (
    openingScene.id.startsWith(GENERATED_OPENING_ID_PREFIX) ||
    openingScene.scene?.state?.flags?.openingWorldPackage === true
  );
}


export function isGeneratedOpeningSceneForRegion(
  openingScene: ScenarioOpeningScene,
  regionIds: ReadonlySet<string>,
) {
  if (!isGeneratedOpeningScene(openingScene)) return false;
  if (!regionIds.size) return true;
  const scenes = [
    openingScene.scene,
    ...(openingScene.scenes || []),
  ].filter(Boolean);
  return scenes.some((scene) => regionIds.has(String(scene?.state?.flags?.presetRegionId || "")));
}


export function orderGeneratedScenes<T extends Pick<GeneratedLocationScene, "location" | "scene">>(
  generatedScenes: T[],
  startLocationId?: string,
): T[] {
  const start =
    generatedScenes.find((item) => item.location.id === startLocationId) ||
    generatedScenes.find((item) => item.location.role === "start") ||
    generatedScenes[0];
  if (!start) return generatedScenes;
  return [
    start,
    ...generatedScenes.filter((item) => item.location.id !== start.location.id),
  ];
}


export async function runOpeningWorldConcurrently<T>(
  items: T[],
  worker: (item: T, index: number) => Promise<void>,
) {
  if (!items.length) return;
  await Promise.all(items.map((item, index) => worker(item, index)));
}


export async function generateOpeningWorldPackage({
  scenario,
  settings,
  creatorImageMode,
  scope = "recommended",
  regionId = null,
  regionIds,
  initialStatusValues,
  initialWorldCharacters,
  entryContext,
  requireSingleConnectedComponent = false,
  allowPartialConnectedCommit = false,
  generateIllustratedMap = false,
  reuseExistingIllustratedMaps = false,
  skipAutomaticStatePackages = false,
  requiredCharacterStatesByLocationId,
  locationImagePromptOverrides,
  initialSceneImagesByLocationId,
  prepareInitialSceneImages,
  reuseCharacterStatePackageImagesByLocationId,
  createMarkedPanorama,
  onProgress,
}: GenerateOpeningWorldPackageParams): Promise<GenerateOpeningWorldPackageResult> {
  const createdAt = Date.now();
  // Creator media work must not resettle characters; runtime entry builds still own placement.
  const preserveExistingCharacterState = skipAutomaticStatePackages && !entryContext;
  if (skipAutomaticStatePackages && initialSceneImagesByLocationId) {
    const pending = new Set(scenario.creativeBrief?.worldEditPendingVisuals?.locationIds || []);
    initialSceneImagesByLocationId = Object.fromEntries(
      Object.entries(initialSceneImagesByLocationId).filter(([id]) => !pending.has(id)),
    );
  }
  const targetRegionIds = new Set(
    (regionIds?.length ? regionIds : regionId ? [regionId] : []).filter(Boolean),
  );
  const assignedScenarioLocations = ensureCharacterLocationAssignments(
    scenario.presetLocations || [],
    scenario.characterProfiles,
    scenario.creativeBrief?.characterRoster,
  );
  const creatorRequirementLocations = targetRegionIds.size
    ? assignedScenarioLocations.filter((location) => targetRegionIds.has(String(location.regionId || "")))
    : assignedScenarioLocations;
  const creatorCharacterStatesByLocationId = buildCreatorCharacterStatesByLocationId(
    scenario,
    creatorRequirementLocations,
  );
  const characterLimit = creatorSceneCharacterLimit(scenario.creativeBrief?.characterPlanningVersion);
  const crowdedLocation = Object.entries(creatorCharacterStatesByLocationId)
    .find(([, candidates]) => candidates.length > characterLimit);
  if (crowdedLocation) {
    const locationName = assignedScenarioLocations.find((location) => location.id === crowdedLocation[0])?.name || "某个地点";
    throw new Error(`“${locationName}”同时安排了 ${crowdedLocation[1].length} 个人物。一个场景首批最多安排 ${characterLimit} 人，请回到第四步把人物分到其他场景。`);
  }
  const effectiveRequiredCharacterStatesByLocationId =
    requiredCharacterStatesByLocationId || creatorCharacterStatesByLocationId;
  const allScenarioLocations = assignedScenarioLocations.map((location) =>
    effectiveRequiredCharacterStatesByLocationId[location.id]?.length
      ? { ...location, openingMode: "state_package" as const, openingPriority: "core" as const }
      : location,
  );
  const scenarioWithCharacterLocations: Scenario = {
    ...scenario,
    presetLocations: allScenarioLocations,
  };
  const locations = targetRegionIds.size
    ? allScenarioLocations.filter((location) => targetRegionIds.has(String(location.regionId || "")))
    : allScenarioLocations;
  const activeScenario = targetRegionIds.size && !skipAutomaticStatePackages
    ? { ...scenarioWithCharacterLocations, presetLocations: locations }
    : scenarioWithCharacterLocations;
  const regionLabel = targetRegionIds.size
    ? (scenario.mapRegions || [])
        .filter((region) => targetRegionIds.has(region.id))
        .map((region) => region.name)
        .join("、") || "所选区域"
    : "";
  const plan = buildOpeningWorldPlan(locations);
  const planItems =
    scope === "all"
      ? plan.locations.map((item) => ({
          ...item,
          shouldPrebuild: true,
          resolvedMode:
            skipAutomaticStatePackages || item.resolvedMode === "seed_only"
              ? "natural_panorama"
              : item.resolvedMode,
          reason: item.shouldPrebuild
            ? item.reason
            : `一键生成全部：这个地点原本只作为种子，现在也生成成轻互动场景。 ${item.reason}`,
        }))
      : plan.locations.filter((item) => item.shouldPrebuild);
  if (!locations.length) {
    throw new Error(targetRegionIds.size ? "所选区域还没有地点，请先展开或添加地点。" : "请先在世界地图蓝图里添加地点。");
  }
  if (!planItems.length) {
    throw new Error("当前地图计划没有任何建议生成的开局地点，请至少保留一个核心地点。");
  }

  const allLocationsById = new Map(locations.map((location) => [location.id, location]));
  const openingPerformanceTarget =
    !preserveExistingCharacterState &&
    (!targetRegionIds.size || locations.some((location) => location.role === "start"))
      ? createOpeningPerformanceTarget(activeScenario, createdAt)
      : null;
  const primaryOpeningLocationId =
    plan.startLocationId ||
    locations.find((location) => location.role === "start")?.id ||
    planItems[0]?.locationId;
  const generatedScenes: GeneratedLocationScene[] = [];
  const hotspotIdByPair = new Map<string, string>();
  const statusValues = initialStatusValues
    ? { ...initialStatusValues }
    : createInitialStatusValues(scenarioWithCharacterLocations);
  let worldCharacters: Record<string, WorldCharacterState> = registerScenarioCharacterProfiles({
    scenario: scenarioWithCharacterLocations,
    currentCharacters: initialWorldCharacters || mergeExistingOpeningCharacters(scenario),
    now: createdAt,
  });
  const report: OpeningWorldPackageReport = {
    generatedSceneCount: 0,
    naturalPanoramaCount: 0,
    statePackageCount: 0,
    hotspotCount: 0,
    fallbackHotspotCount: 0,
    visualPlacementCount: 0,
    materializedConnectionCount: 0,
    requiredCharacterStateCount: Object.values(effectiveRequiredCharacterStatesByLocationId)
      .reduce((sum, candidates) => sum + candidates.length, 0),
    generatedCharacterStateCount: 0,
    requiredScheduledCharacterCount: new Set(
      Object.values(effectiveRequiredCharacterStatesByLocationId)
        .flatMap((candidates) => candidates.map((candidate) => candidate.characterId).filter(Boolean)),
    ).size,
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
  const gameSeed = Math.floor(Math.random() * 2000000000) + 1;
  const totalGenerationSteps =
    planItems.length + planItems.filter((item) => item.resolvedMode === "state_package").length;
  let completedGenerationSteps = 0;

  onProgress?.({
    phase: "planning",
    message:
      targetRegionIds.size
        ? `准备生成“${regionLabel}”的 ${planItems.length} 个地点。`
        : scope === "all"
        ? `准备生成全部 ${planItems.length} 个地图地点。`
        : `准备生成 ${planItems.length} 个建议开局场景。`,
    completed: 0,
    total: totalGenerationSteps,
  });

  const existingScenesByLocationId = collectCreatorOpeningScenesByLocationId(scenario);
  const freshScenesByLocationId = new Map<string, SceneSnapshot>();
  const reusedSceneLocationIds = new Set<string>();
  const imageMatchesDraft = (image: SceneImageVariant, location: ScenarioPresetLocation) =>
    Boolean(image?.url) && !image.error && !image.transient
    && creatorSceneImageMatchesConnections(
      image,
      getLocationConnections(location, allScenarioLocations, scenario.mapPortals)
        .map((id) => allScenarioLocations.find((candidate) => candidate.id === id))
        .filter((candidate): candidate is ScenarioPresetLocation => Boolean(candidate)),
      location.imagePromptHint,
      existingScenesByLocationId.get(location.id)?.imageVariants,
    );
  const plannedSceneDrafts = planItems
    .map((planItem) => {
      const sourceLocation = allLocationsById.get(planItem.locationId);
      if (!sourceLocation) return null;
      const promptOverride = String(
        locationImagePromptOverrides?.[sourceLocation.id] || "",
      ).trim();
      const location = promptOverride
        ? { ...sourceLocation, imagePromptHint: promptOverride }
        : sourceLocation;
      const connectedDestinations = planItem.connectionIds
        .map((id) => allLocationsById.get(id))
        .filter((item): item is ScenarioPresetLocation => Boolean(item))
        .filter((item) => planItems.some((planned) => planned.locationId === item.id));
      const mode =
        planItem.resolvedMode === "state_package" ? "state_package" : "natural_panorama";
      let scene: SceneSnapshot = buildOpeningSceneSnapshot({
        scenario,
        location,
        planItem,
        connectedDestinations,
        allLocationsById,
        createdAt,
        openingPerformanceTarget:
          openingPerformanceTarget && location.id === primaryOpeningLocationId
            ? openingPerformanceTarget
            : null,
      });
      freshScenesByLocationId.set(location.id, scene);
      const existing = existingScenesByLocationId.get(location.id);
      const activeImage = existing && getSceneImage(existing);
      const initialImage = initialSceneImagesByLocationId?.[location.id];
      if (
        skipAutomaticStatePackages && existing && activeImage && initialImage
        && initialImage.id === activeImage.id && initialImage.url === activeImage.url
        && (!initialImage.ownerSceneId || initialImage.ownerSceneId === existing.id)
        && imageMatchesDraft(initialImage, location)
      ) {
        scene = {
          ...existing,
          parentSceneId: undefined,
          pendingTransitionReferenceImage: undefined,
          hotspots: (existing.hotspots || [])
            .filter((hotspot) => hotspot.type !== "entrance" && hotspot.type !== "return"),
          explorationPlan: existing.explorationPlan
            ? {
                ...existing.explorationPlan,
                navigationFocus: scene.explorationPlan?.navigationFocus,
                spaceTopology: scene.explorationPlan?.spaceTopology,
              }
            : scene.explorationPlan,
        };
        reusedSceneLocationIds.add(location.id);
      }
      return {
        location,
        planItem,
        connectedDestinations,
        scene,
        mode,
      };
    })
    .filter(Boolean) as Array<
      GeneratedLocationScene & { connectedDestinations: ScenarioPresetLocation[] }
    >;

  const preparedSceneAssets = prepareInitialSceneImages
    ? await prepareInitialSceneImages({
        drafts: plannedSceneDrafts.map((draft) => ({
          location: draft.location,
          scene: draft.scene,
        })),
        activeScenario,
        gameSeed,
      })
    : {};
  const preparedAssetBundle =
    preparedSceneAssets && "imagesByLocationId" in preparedSceneAssets
      ? preparedSceneAssets as {
          imagesByLocationId: Record<string, SceneImageVariant>;
          navigationPlacementsByLocationId?: Record<string, OpeningHotspotPlacement[]>;
          entryReturnPlacement?: CharacterStatePackageResult["returnHotspotPlacement"] | null;
          sceneImageFailures?: string[];
          hotspotPlacementFailures?: string[];
        }
      : null;
  const preparedSceneImages = preparedAssetBundle
    ? preparedAssetBundle.imagesByLocationId
    : preparedSceneAssets as Record<string, SceneImageVariant>;
  const preparedNavigationPlacementsByLocationId = preparedAssetBundle?.navigationPlacementsByLocationId;
  const preparedEntryReturnPlacement = preparedAssetBundle?.entryReturnPlacement;
  report.sceneImageFailures.push(...(preparedAssetBundle?.sceneImageFailures || []));
  report.hotspotPlacementFailures.push(...(preparedAssetBundle?.hotspotPlacementFailures || []));
  report.visualPlacementCount = preparedNavigationPlacementsByLocationId
    ? Object.values(preparedNavigationPlacementsByLocationId).reduce(
        (total, placements) => total + placements.length,
        0,
      )
    : 0;
  // A preparation failure must not reintroduce a rejected initial panorama.
  const seededSceneImagesByLocationId: Record<string, SceneImageVariant> = Object.fromEntries(
    Object.entries(prepareInitialSceneImages
      ? preparedSceneImages
      : initialSceneImagesByLocationId || {})
      .filter(([locationId, image]) => {
        const draft = plannedSceneDrafts.find((candidate) => candidate.location.id === locationId);
        if (skipAutomaticStatePackages
          && scenario.creativeBrief?.worldEditPendingVisuals?.locationIds.includes(locationId)
          && existingScenesByLocationId.get(locationId)?.imageVariants.some(old =>
            old.id === image.id && old.url === image.url)) return false;
        return draft && (!skipAutomaticStatePackages || !initialSceneImagesByLocationId
          || imageMatchesDraft(image, draft.location));
      }),
  );
  for (const draft of plannedSceneDrafts) {
    if (!reusedSceneLocationIds.has(draft.location.id)) continue;
    const prepared = seededSceneImagesByLocationId[draft.location.id];
    const active = getSceneImage(draft.scene);
    if (!prepared || prepared.id !== active?.id || prepared.url !== active.url) {
      draft.scene = freshScenesByLocationId.get(draft.location.id)!;
      reusedSceneLocationIds.delete(draft.location.id);
    }
  }

  const draftByLocationId = new Map(
    plannedSceneDrafts.map((draft) => [draft.location.id, draft]),
  );
  const processedLocationIds = new Set<string>();

  const recordGeneratedScene = (draft: (typeof plannedSceneDrafts)[number]) => {
    report.generatedSceneCount += 1;
    if (draft.mode === "natural_panorama") report.naturalPanoramaCount += 1;
    completedGenerationSteps += 1;
  };

  const directStatePackageLocationIds = new Set<string>();
  const generateDirectStatePackage = async (
    draft: (typeof plannedSceneDrafts)[number],
    transitionReferenceImage: SceneTransitionReferenceImage,
    lineage: ReturnType<typeof getNextPanoramaReferenceLineage>,
  ) => {
    const panoramaReferenceMode = lineage.mode;
    onProgress?.({
      phase: "state_package",
      message: `直接生成互动场景：${draft.location.name}`,
      completed: completedGenerationSteps,
      total: totalGenerationSteps,
    });
    try {
      const requiredCharacterStates = effectiveRequiredCharacterStatesByLocationId[draft.location.id];
      const reusableImages = reuseCharacterStatePackageImagesByLocationId?.[draft.location.id];
      const targetCharacterId = requiredCharacterStates?.length === 1
        ? requiredCharacterStates[0].characterId || draft.location.characterProfileId
        : requiredCharacterStates?.length
          ? undefined
          : draft.location.characterProfileId;
      const packageResult = await generateCharacterStatePackage({
        currentScene: draft.scene,
        sceneHistory: plannedSceneDrafts
          .filter((item) => item.location.id !== draft.location.id && getSceneImage(item.scene))
          .map((item) => item.scene),
        settings,
        activeScenario,
        statusValues,
        worldCharacters,
        targetCharacterId,
        requiredCharacterStates,
        reuseExistingLayerMaterials: Boolean(reusableImages),
        reuseFullStateImageUrl: reusableImages?.fullStateImageUrl,
        reuseCleanBackgroundImageUrl: reusableImages?.cleanBackgroundImageUrl,
        gameSeed,
        directorEventType: "first_enter_scene",
        transitionReferenceImage,
        freshSceneFromTransition: true,
      });
      if (!packageResult.returnHotspotPlacement) {
        throw new Error("直出全状态图中没有可验证的返回路线。");
      }
      const resultWithLineage: CharacterStatePackageResult = {
        ...packageResult,
        cleanBackgroundImage: packageResult.cleanBackgroundImage
          ? {
              ...packageResult.cleanBackgroundImage,
              panoramaReferenceMode,
              panoramaReferenceDepth: lineage.depth,
              panoramaParentImageId: lineage.parentImageId,
            }
          : packageResult.cleanBackgroundImage,
      };
      const applied = applyCharacterPackageToOpeningScene({
        scene: draft.scene,
        result: resultWithLineage,
        worldCharacters,
        characterProfiles: scenario.characterProfiles,
      });
      draft.scene = applied.scene;
      worldCharacters = applied.worldCharacters;
      directStatePackageLocationIds.add(draft.location.id);
      report.statePackageCount += 1;
      return resultWithLineage;
    } finally {
      completedGenerationSteps += 1;
    }
  };

  const generateRootScene = async (draft: (typeof plannedSceneDrafts)[number]) => {
    onProgress?.({
      phase: "scene_image",
      message: `生成独立起点：${draft.location.name}`,
      completed: completedGenerationSteps,
      total: totalGenerationSteps,
    });
    try {
      const isEntryRoot = Boolean(
        entryContext && draft.location.id === primaryOpeningLocationId,
      );
      const sourceImage = isEntryRoot ? getSceneImage(entryContext?.sourceScene) : null;
      const lineage = getNextPanoramaReferenceLineage(sourceImage, {
        forceImageReference: targetRegionIds.size > 0,
      });
      const panoramaReferenceMode = lineage.mode;
      const directPackage =
        isEntryRoot && entryContext && draft.mode === "state_package"
          ? await generateDirectStatePackage(
              draft,
              entryContext.transitionReferenceImage,
              lineage,
            )
          : null;
      if (!directPackage) {
        const generatedImage = { ...(seededSceneImagesByLocationId[draft.location.id] ||
          await generateSceneImage({
            scene: draft.scene,
            settings,
            activeScenario,
            sceneHistory: isEntryRoot && entryContext ? [entryContext.sourceScene] : [],
            gameSeed,
            reason: "initial",
            creatorImageMode,
            imageIndex: 0,
            transitionReferenceImage: isEntryRoot
              ? entryContext?.transitionReferenceImage
              : undefined,
            panoramaReferenceMode,
            panoramaReferenceDepth: lineage.depth,
            panoramaParentImageId: lineage.parentImageId,
          })) };
        generatedImage.panoramaReferenceMode ||= panoramaReferenceMode;
        generatedImage.panoramaReferenceDepth ??= lineage.depth;
        generatedImage.panoramaParentImageId ??= lineage.parentImageId;
        draft.scene = attachGeneratedImage(draft.scene, generatedImage);
      }
      const image = getSceneImage(draft.scene);
      if (!image?.url) throw new Error("场景没有生成可用的干净全景。");
      if (isEntryRoot && entryContext) {
        let returnPlacement = directPackage?.returnHotspotPlacement || null;
        let returnPlacementError: unknown = null;
        for (let attempt = 1; !returnPlacement && attempt <= 2; attempt += 1) {
          try {
            returnPlacement = await placeReturnHotspot({
              currentScene: draft.scene,
              settings,
              activeScenario,
              imageDataUrl: image.url,
              transitionReferenceImage: entryContext.transitionReferenceImage,
            });
          } catch (error) {
            returnPlacementError = error;
            // Transport failures have already exhausted the server's retry budget.
            break;
          }
          if (!returnPlacement && attempt < 2) {
            onProgress?.({
              phase: "hotspots",
              message: `入口全景已经生成，正在重试返回路线定位：${draft.location.name}`,
              completed: completedGenerationSteps,
              total: totalGenerationSteps,
            });
          }
        }
        if (!returnPlacement) {
          const detail = returnPlacementError instanceof Error
            ? `：${returnPlacementError.message}`
            : "";
          throw new Error(`新区域入口图已经生成，但返回路线定位失败${detail}`);
        }
        const sourceLocation: ScenarioPresetLocation = {
          id: entryContext.sourceScene.locationKey || entryContext.sourceScene.id,
          name: entryContext.sourceScene.title || "上一区域",
          description: entryContext.sourceScene.narrativeText,
          role: "transit",
          x: 0,
          y: 0,
        };
        const returnHotspot = {
          ...createNavigationHotspot({
            sourceScene: draft.scene,
            targetScene: entryContext.sourceScene,
            targetLocation: sourceLocation,
            placement: {
              destinationLocationId: sourceLocation.id,
              label: sourceLocation.name,
              actionText: `返回${sourceLocation.name}`,
              reason: returnPlacement.reason,
              confidence: returnPlacement.confidence,
              x: returnPlacement.x,
              y: returnPlacement.y,
              yaw: returnPlacement.yaw,
              pitch: returnPlacement.pitch,
              width: returnPlacement.width,
              height: returnPlacement.height,
              bounds: returnPlacement.bounds,
            },
          }),
          type: "return" as const,
          label: `返回 ${sourceLocation.name}`,
          pairedHotspotId: entryContext.sourceHotspotId,
        };
        draft.scene = {
          ...draft.scene,
          parentSceneId: entryContext.sourceScene.id,
          hotspots: [returnHotspot, ...(draft.scene.hotspots || [])],
        };
        report.hotspotCount += 1;
      }
      recordGeneratedScene(draft);
      return true;
    } catch (error) {
      if (draft.mode === "state_package" && entryContext) {
        report.statePackageFailures.push(
          `${draft.location.name}：${(error as Error).message || "互动对象生成失败"}`,
        );
      }
      report.sceneImageFailures.push(
        `${draft.location.name}：${(error as Error).message || "场景图生成失败"}`,
      );
      completedGenerationSteps += 1;
      return false;
    }
  };

  const generateConnectedScene = async (params: {
    parent: (typeof plannedSceneDrafts)[number];
    child: (typeof plannedSceneDrafts)[number];
    sourcePlacement: OpeningHotspotPlacement;
  }) => {
    const { parent, child, sourcePlacement } = params;
    const parentImage = getSceneImage(parent.scene);
    if (!parentImage?.url) return false;
    const markedPanorama = await (createMarkedPanorama || createMarkedOpeningPanorama)(
      parentImage.url,
      sourcePlacement,
    );
    const lineage = getNextPanoramaReferenceLineage(parentImage, {
      forceImageReference: targetRegionIds.size > 0,
    });
    const panoramaReferenceMode = lineage.mode;
    const transitionReferenceImage: SceneTransitionReferenceImage = {
      dataUrl: markedPanorama,
      kind: "marked_panorama",
      purpose: "transition",
      actionText: sourcePlacement.actionText || `前往${child.location.name}`,
      sourceSceneId: parent.scene.id,
      sourceSceneTitle: parent.scene.title,
      sourceSceneDescription: parent.scene.narrativeText,
      sourceImageId: parentImage.id,
      sourceImageDepth: getPanoramaReferenceDepth(parentImage),
      recognizedTarget: sourcePlacement.label || child.location.name,
      referenceMode: lineage.mode === "text_reset" ? "text_reset" : "image",
    };
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        onProgress?.({
          phase: "scene_image",
          message: `${attempt === 1 ? "生成" : "重试"}相连场景：${child.location.name}`,
          completed: completedGenerationSteps,
          total: totalGenerationSteps,
        });
        const sceneForAttempt =
          attempt === 1
            ? child.scene
            : {
                ...child.scene,
                imagePrompt: [
                  child.scene.imagePrompt,
                  "Retry: the new panorama must visibly include a recognizable reverse-side route back to the selected entrance.",
                ].join("\n"),
                imagePrompts: (child.scene.imagePrompts || [child.scene.imagePrompt]).map((prompt) =>
                  [
                    prompt,
                    "Retry: visibly include a recognizable reverse-side route back to the selected entrance.",
                  ].join("\n"),
                ),
              };
        let directPackage: CharacterStatePackageResult | null = null;
        if (child.mode === "state_package") {
          child.scene = sceneForAttempt;
          directPackage = await generateDirectStatePackage(
            child,
            transitionReferenceImage,
            lineage,
          );
        } else {
          const seededImage = seededSceneImagesByLocationId[child.location.id];
          if (seededImage) {
            child.scene = attachGeneratedImage(child.scene, seededImage);
          } else {
            const generatedImage = await generateSceneImage({
            scene: sceneForAttempt,
            settings,
            activeScenario,
            sceneHistory: [parent.scene],
            gameSeed: gameSeed + attempt - 1,
            reason: "initial",
            creatorImageMode,
            imageIndex: 0,
            transitionReferenceImage,
            panoramaReferenceMode,
            panoramaReferenceDepth: lineage.depth,
            panoramaParentImageId: lineage.parentImageId,
          });
          generatedImage.panoramaReferenceMode = panoramaReferenceMode;
          generatedImage.panoramaReferenceDepth = lineage.depth;
          generatedImage.panoramaParentImageId = lineage.parentImageId;
          child.scene = attachGeneratedImage(child.scene, generatedImage);
          }
        }
        const image = getSceneImage(child.scene);
        if (!image?.url) throw new Error("场景没有生成可用的干净全景。");
        let returnPlacement = directPackage?.returnHotspotPlacement || null;
        if (!returnPlacement) {
          returnPlacement = await placeReturnHotspot({
            currentScene: child.scene,
            settings,
            activeScenario,
            imageDataUrl: image.url,
            transitionReferenceImage,
          });
        }
        if (!returnPlacement) {
          throw new Error(`${child.location.name} 全景中没有识别到可验证的返回入口。`);
        }
        const sourceHotspot = createNavigationHotspot({
          sourceScene: parent.scene,
          targetScene: child.scene,
          targetLocation: child.location,
          placement: sourcePlacement,
        });
        const childReturnHotspot = {
          ...createNavigationHotspot({
            sourceScene: child.scene,
            targetScene: parent.scene,
            targetLocation: parent.location,
            placement: {
              destinationLocationId: parent.location.id,
              label: parent.location.name,
              actionText: `返回${parent.location.name}`,
              reason: returnPlacement.reason,
              confidence: returnPlacement.confidence,
              x: returnPlacement.x,
              y: returnPlacement.y,
              yaw: returnPlacement.yaw,
              pitch: returnPlacement.pitch,
              width: returnPlacement.width,
              height: returnPlacement.height,
              bounds: returnPlacement.bounds,
            },
          }),
          type: "return" as const,
        };
        const sourceWithPair = { ...sourceHotspot, pairedHotspotId: childReturnHotspot.id };
        const returnWithPair = { ...childReturnHotspot, pairedHotspotId: sourceHotspot.id };
        parent.scene = {
          ...parent.scene,
          hotspots: [...(parent.scene.hotspots || []), sourceWithPair],
        };
        child.scene = {
          ...child.scene,
          hotspots: [returnWithPair, ...(child.scene.hotspots || [])],
        };
        hotspotIdByPair.set(`${parent.location.id}->${child.location.id}`, sourceWithPair.id);
        hotspotIdByPair.set(`${child.location.id}->${parent.location.id}`, returnWithPair.id);
        report.hotspotCount += 2;
        report.routePlacementSummaries.push(
          {
            sourceLocationId: parent.location.id,
            sourceLocationName: parent.location.name,
            destinationLocationId: child.location.id,
            destinationLocationName: child.location.name,
            placement: "vision",
            label: sourcePlacement.label,
            confidence: sourcePlacement.confidence,
            reason: sourcePlacement.reason,
          },
          {
            sourceLocationId: child.location.id,
            sourceLocationName: child.location.name,
            destinationLocationId: parent.location.id,
            destinationLocationName: parent.location.name,
            placement: "vision",
            label: parent.location.name,
            confidence: returnPlacement.confidence,
            reason: returnPlacement.reason,
          },
        );
        recordGeneratedScene(child);
        return true;
      } catch (error) {
        lastError = error;
        console.warn("[opening-world:connected-scene-attempt]", {
          parent: parent.location.name,
          child: child.location.name,
          attempt,
          error: (error as Error)?.message || String(error),
        });
        if (attempt < 2) continue;
      }
    }
    report.sceneImageFailures.push(
      `${child.location.name}：${(lastError as Error)?.message || "相连场景生成失败"}`,
    );
    if (child.mode === "state_package") {
      report.statePackageFailures.push(
        `${child.location.name}：${(lastError as Error)?.message || "互动对象生成失败"}`,
      );
    }
    return false;
  };

  const materializePreparedConnectedGraph = () => {
    if (!preparedNavigationPlacementsByLocationId) return false;
    if (!allowPartialConnectedCommit && plannedSceneDrafts.some((draft) => !seededSceneImagesByLocationId[draft.location.id])) {
      return false;
    }

    for (const draft of plannedSceneDrafts) {
      if (!seededSceneImagesByLocationId[draft.location.id]) {
        report.sceneImageFailures.push(`${draft.location.name}：全景尚未生成，保留已有素材等待重试。`);
        processedLocationIds.add(draft.location.id);
        continue;
      }
      draft.scene = attachGeneratedImage(
        draft.scene,
        seededSceneImagesByLocationId[draft.location.id],
      );
      recordGeneratedScene(draft);
      processedLocationIds.add(draft.location.id);
    }

    if (entryContext) {
      const root = draftByLocationId.get(primaryOpeningLocationId || "");
      if (!root || !preparedEntryReturnPlacement) {
        throw new Error("The prepared runtime region is missing its return route to the source scene.");
      }
      const sourceLocation: ScenarioPresetLocation = {
        id: entryContext.sourceScene.locationKey || entryContext.sourceScene.id,
        name: entryContext.sourceScene.title || "上一地区",
        description: entryContext.sourceScene.narrativeText,
        role: "transit",
        x: 0,
        y: 0,
      };
      const returnHotspot = {
        ...createNavigationHotspot({
          sourceScene: root.scene,
          targetScene: entryContext.sourceScene,
          targetLocation: sourceLocation,
          placement: {
            destinationLocationId: sourceLocation.id,
            label: sourceLocation.name,
            actionText: `返回${sourceLocation.name}`,
            reason: preparedEntryReturnPlacement.reason,
            confidence: preparedEntryReturnPlacement.confidence,
            x: preparedEntryReturnPlacement.x,
            y: preparedEntryReturnPlacement.y,
            yaw: preparedEntryReturnPlacement.yaw,
            pitch: preparedEntryReturnPlacement.pitch,
            width: preparedEntryReturnPlacement.width,
            height: preparedEntryReturnPlacement.height,
            bounds: preparedEntryReturnPlacement.bounds,
          },
        }),
        type: "return" as const,
        label: `返回 ${sourceLocation.name}`,
        pairedHotspotId: entryContext.sourceHotspotId,
      };
      root.scene = {
        ...root.scene,
        parentSceneId: entryContext.sourceScene.id,
        hotspots: [returnHotspot, ...(root.scene.hotspots || [])],
      };
      report.hotspotCount += 1;
    }

    const orderByLocationId = new Map(
      plannedSceneDrafts.map((draft, index) => [draft.location.id, index]),
    );
    const completedPairs = new Set<string>();
    for (const source of plannedSceneDrafts) {
      for (const targetId of getLocationConnections(source.location, locations, scenario.mapPortals)) {
        const target = draftByLocationId.get(targetId);
        if (!target) continue;
        if (!seededSceneImagesByLocationId[source.location.id]
          || !seededSceneImagesByLocationId[target.location.id]) continue;
        const pairKey = [source.location.id, target.location.id].sort().join("__");
        if (completedPairs.has(pairKey)) continue;
        completedPairs.add(pairKey);

        const sourcePlacement = preparedNavigationPlacementsByLocationId[source.location.id]
          ?.find((placement) => placement.destinationLocationId === target.location.id);
        const targetPlacement = preparedNavigationPlacementsByLocationId[target.location.id]
          ?.find((placement) => placement.destinationLocationId === source.location.id);
        if (!sourcePlacement || !targetPlacement) {
          const message = `${source.location.name} 与 ${target.location.name} 之间缺少可验证的双向入口。`;
          report.hotspotPlacementFailures.push(message);
          if (!allowPartialConnectedCommit) throw new Error(message);
          continue;
        }
        const resolvedSourcePlacement = sourcePlacement;
        const resolvedTargetPlacement = targetPlacement;

        const sourceHotspot = createNavigationHotspot({
          sourceScene: source.scene,
          targetScene: target.scene,
          targetLocation: target.location,
          placement: resolvedSourcePlacement,
          gameplayRule: scenario.mapPortals?.find((portal) =>
            portal.sourceLocationId === source.location.id &&
            portal.targetLocationId === target.location.id,
          )?.gameplayRule,
        });
        const targetHotspotBase = createNavigationHotspot({
          sourceScene: target.scene,
          targetScene: source.scene,
          targetLocation: source.location,
          placement: resolvedTargetPlacement,
          gameplayRule: scenario.mapPortals?.find((portal) =>
            portal.sourceLocationId === target.location.id &&
            portal.targetLocationId === source.location.id,
          )?.gameplayRule,
        });
        const sourceComesFirst =
          (orderByLocationId.get(source.location.id) || 0) <
          (orderByLocationId.get(target.location.id) || 0);
        const forwardHotspot = sourceComesFirst ? sourceHotspot : targetHotspotBase;
        const backwardHotspot = {
          ...(sourceComesFirst ? targetHotspotBase : sourceHotspot),
          type: "return" as const,
        };
        const pairedForward = { ...forwardHotspot, pairedHotspotId: backwardHotspot.id };
        const pairedBackward = { ...backwardHotspot, pairedHotspotId: forwardHotspot.id };
        const forwardDraft = sourceComesFirst ? source : target;
        const backwardDraft = sourceComesFirst ? target : source;
        forwardDraft.scene = {
          ...forwardDraft.scene,
          hotspots: [...(forwardDraft.scene.hotspots || []), pairedForward],
        };
        backwardDraft.scene = {
          ...backwardDraft.scene,
          hotspots: [pairedBackward, ...(backwardDraft.scene.hotspots || [])],
        };
        hotspotIdByPair.set(
          `${forwardDraft.location.id}->${backwardDraft.location.id}`,
          pairedForward.id,
        );
        hotspotIdByPair.set(
          `${backwardDraft.location.id}->${forwardDraft.location.id}`,
          pairedBackward.id,
        );
        report.hotspotCount += 2;
        report.routePlacementSummaries.push(
          {
            sourceLocationId: source.location.id,
            sourceLocationName: source.location.name,
            destinationLocationId: target.location.id,
            destinationLocationName: target.location.name,
            placement: "vision",
            label: resolvedSourcePlacement.label,
            confidence: resolvedSourcePlacement.confidence,
            reason: resolvedSourcePlacement.reason,
          },
          {
            sourceLocationId: target.location.id,
            sourceLocationName: target.location.name,
            destinationLocationId: source.location.id,
            destinationLocationName: source.location.name,
            placement: "vision",
            label: resolvedTargetPlacement.label,
            confidence: resolvedTargetPlacement.confidence,
            reason: resolvedTargetPlacement.reason,
          },
        );
      }
    }
    // Keep verified placements whose opposite endpoint is not ready, without creating a traversable edge.
    for (const draft of plannedSceneDrafts) {
      const image = getSceneImage(draft.scene);
      const placements = preparedNavigationPlacementsByLocationId[draft.location.id] || [];
      if (!image?.url || !placements.length) continue;
      const unpaired = placements.some(placement => {
        const destination = draftByLocationId.get(placement.destinationLocationId);
        return !destination || !draft.scene.hotspots?.some(hotspot =>
          (hotspot.type === "entrance" || hotspot.type === "return")
          && hotspot.targetSceneId === destination.scene.id);
      });
      if (unpaired) {
        draft.scene = { ...draft.scene, state: { ...draft.scene.state, flags: {
          ...draft.scene.state.flags,
          creatorNavigationCache: { imageId: image.id, imageUrl: image.url, placements },
        } } };
      } else if (draft.scene.state.flags?.creatorNavigationCache) {
        const { creatorNavigationCache: _cached, ...flags } = draft.scene.state.flags;
        draft.scene = { ...draft.scene, state: { ...draft.scene.state, flags } };
      }
    }
    return true;
  };

  materializePreparedConnectedGraph();
  while (processedLocationIds.size < plannedSceneDrafts.length) {
    const componentRoot =
      plannedSceneDrafts.find(
        (draft) =>
          !processedLocationIds.has(draft.location.id) &&
          draft.location.id === primaryOpeningLocationId,
      ) ||
      plannedSceneDrafts.find((draft) => !processedLocationIds.has(draft.location.id));
    if (!componentRoot) break;
    const rootReady = await generateRootScene(componentRoot);
    if (!rootReady) {
      if (requireSingleConnectedComponent && !allowPartialConnectedCommit) {
        throw new Error(
          `区域入口没有完成，第一轮场景图已保留，但本次不会提交残缺区域。${report.sceneImageFailures.at(-1) || ""}`,
        );
      }
      processedLocationIds.add(componentRoot.location.id);
      continue;
    }
    processedLocationIds.add(componentRoot.location.id);
    let frontier = [componentRoot];
    while (frontier.length > 0) {
      const assignments: Array<{
        parent: (typeof plannedSceneDrafts)[number];
        child: (typeof plannedSceneDrafts)[number];
        sourcePlacement: OpeningHotspotPlacement;
      }> = [];
      const assignedChildIds = new Set<string>();
      const parentPlacementResults: Array<{
        parent: (typeof plannedSceneDrafts)[number];
        destinations: ScenarioPresetLocation[];
        placementByDestinationId: Map<string, OpeningHotspotPlacement>;
      }> = [];
      // Hotspot recognition only reads the already generated parent panorama,
      // so sibling parents can be sent to the text/vision provider together.
      await runOpeningWorldConcurrently(frontier, async (parent) => {
        const destinations = getLocationConnections(parent.location, locations, scenario.mapPortals)
          .map((id) => draftByLocationId.get(id)?.location)
          .filter((item): item is ScenarioPresetLocation => Boolean(item))
          .filter((destination) => !processedLocationIds.has(destination.id));
        const parentImage = getSceneImage(parent.scene);
        if (!parentImage?.url || !destinations.length) return;
        let placements: OpeningHotspotPlacement[] = [];
        try {
          placements = await placeOpeningHotspots({
            scene: parent.scene,
            settings: {
              ...settings,
              textModel: settings.textModel === "gpt-5.6-terra" ? "gpt-5.6-sol" : settings.textModel,
            },
            activeScenario,
            imageUrl: parentImage.url,
            sourceLocation: parent.location,
            destinations: destinations.map((destination) => ({
              ...destination,
              navigationHint: destination.navigationHint || `寻找画面里通向${destination.name}的入口。`,
            })),
          });
        } catch (error) {
          report.hotspotPlacementFailures.push(
            `${parent.location.name}：${(error as Error).message || "入口识别失败"}`,
          );
        }
        const placementByDestinationId = new Map(
          placements.map((placement) => [placement.destinationLocationId, placement]),
        );
        if (requireSingleConnectedComponent) {
          const missingDestinations = destinations.filter(
            (destination) => !placementByDestinationId.has(destination.id),
          );
          await runOpeningWorldConcurrently(missingDestinations, async (destination) => {
            try {
              const focusedPlacements = await placeOpeningHotspots({
                scene: parent.scene,
                settings: {
                  ...settings,
                  textModel: settings.textModel === "gpt-5.6-terra" ? "gpt-5.6-sol" : settings.textModel,
                },
                activeScenario,
                imageUrl: parentImage.url,
                sourceLocation: parent.location,
                destinations: [{
                  ...destination,
                  navigationHint: destination.navigationHint || `寻找画面里通向${destination.name}的入口。`,
                }],
              });
              const focusedPlacement = focusedPlacements.find(
                (placement) => placement.destinationLocationId === destination.id,
              );
              if (focusedPlacement) {
                placementByDestinationId.set(destination.id, focusedPlacement);
              }
            } catch (error) {
              report.hotspotPlacementFailures.push(
                `${parent.location.name} -> ${destination.name}：聚焦重试失败，${(error as Error).message || "入口识别失败"}`,
              );
            }
          });
        }
        parentPlacementResults.push({ parent, destinations, placementByDestinationId });
      });
      for (const { parent, destinations, placementByDestinationId } of parentPlacementResults) {
        for (const destination of destinations) {
          const child = draftByLocationId.get(destination.id);
          const sourcePlacement = placementByDestinationId.get(destination.id);
          if (assignedChildIds.has(destination.id)) continue;
          if (!child || !sourcePlacement) {
            report.hotspotPlacementFailures.push(
              `${parent.location.name} -> ${destination.name}：全景中没有找到可验证入口，连接未建立。`,
            );
            continue;
          }
          assignedChildIds.add(destination.id);
          assignments.push({ parent, child, sourcePlacement });
        }
      }
      const nextFrontier: typeof frontier = [];
      await runOpeningWorldConcurrently(assignments, async (assignment) => {
        const ready = await generateConnectedScene(assignment);
        if (!ready) return;
        processedLocationIds.add(assignment.child.location.id);
        nextFrontier.push(assignment.child);
      });
      frontier = nextFrontier;
    }
    if (requireSingleConnectedComponent && processedLocationIds.size < plannedSceneDrafts.length && !allowPartialConnectedCommit) {
      const disconnectedNames = plannedSceneDrafts
        .filter((draft) => !processedLocationIds.has(draft.location.id))
        .map((draft) => draft.location.name)
        .join("、");
      throw new Error(
        `区域必须是一个完整连通图，但以下地点未能从入口连通：${disconnectedNames || "未知地点"}。${report.hotspotPlacementFailures.slice(-3).join("；")}`,
      );
    }
  }

  for (const draft of plannedSceneDrafts) {
    const { location, planItem, mode } = draft;
    let scene = draft.scene;
    if (!getSceneImage(scene)) continue;
    const dedicatedCharacterEntry = location.characterProfileId
      ? Object.entries(worldCharacters).find(
          ([characterId, character]) =>
            characterId === location.characterProfileId ||
            character.profileId === location.characterProfileId,
        )
      : undefined;
    if (!preserveExistingCharacterState && dedicatedCharacterEntry && !reusedSceneLocationIds.has(location.id)) {
      const [characterId, character] = dedicatedCharacterEntry;
      worldCharacters = {
        ...worldCharacters,
        [characterId]: {
          ...character,
          currentSceneId: scene.id,
          currentLocationKey: scene.locationKey,
          presence: "present",
          homeSceneId: character.homeSceneId || scene.id,
          homeLocationKey: character.homeLocationKey || scene.locationKey,
          activityLocations: normalizeActivityLocations(
            [
              {
                sceneId: scene.id,
                locationKey: scene.locationKey,
                title: scene.title || location.name,
                weight: 100,
                source: "home",
                updatedAt: createdAt,
              },
            ],
            character.activityLocations,
          ),
          updatedAt: createdAt,
          lastSeenAt: createdAt,
        },
      };
    }
    if (!preserveExistingCharacterState && !reusedSceneLocationIds.has(location.id)
      && location.id === primaryOpeningLocationId && scenario.openingSceneBlueprint?.presentCharacters?.length) {
      worldCharacters = registerScenarioCharacterProfiles({
        scenario,
        currentCharacters: worldCharacters,
        sceneId: scene.id,
        locationKey: scene.locationKey,
        presentProfileIds: scenario.openingSceneBlueprint.presentCharacters
          .filter((character) => character.role !== "nearby")
          .map((character) => character.profileId || character.id)
          .filter(Boolean) as string[],
        fixedProfileIds: scenario.openingSceneBlueprint.presentCharacters
          .filter((character) => character.role === "fixed")
          .map((character) => character.profileId || character.id)
          .filter(Boolean) as string[],
        now: createdAt,
      });
    }

    if (openingPerformanceTarget && location.id === primaryOpeningLocationId
      && !reusedSceneLocationIds.has(location.id)) {
      const targetHotspot = createOpeningPerformanceHotspot({
        scene,
        target: openingPerformanceTarget,
        createdAt,
      });
      scene = {
        ...scene,
        hotspots: [...(scene.hotspots || []), targetHotspot],
        objects: [
          ...(scene.objects || []),
          {
            id: `opening_performance_${makeSafeId(openingPerformanceTarget.targetName, "target")}`,
            name: openingPerformanceTarget.targetName,
            description:
              openingPerformanceTarget.profileDescription ||
              openingPerformanceTarget.title ||
              openingPerformanceTarget.targetName,
            state: {
              openingPerformanceTarget: true,
              targetType: openingPerformanceTarget.targetType,
              hotspotId: openingPerformanceTarget.hotspotId,
              characterId: openingPerformanceTarget.characterId,
            },
          },
        ],
      };
      report.hotspotCount += 1;
      if (
        openingPerformanceTarget.targetType === "character" &&
        openingPerformanceTarget.characterId
      ) {
        worldCharacters = {
          ...worldCharacters,
          [openingPerformanceTarget.characterId]: {
            id: openingPerformanceTarget.characterId,
            name: openingPerformanceTarget.targetName,
            profileId: openingPerformanceTarget.profileId || null,
            currentSceneId: scene.id,
            currentLocationKey: scene.locationKey,
            currentStateLabel: "开局演出",
            autoMove: false,
            role: openingPerformanceTarget.profileRole,
            memory: openingPerformanceTarget.profileDescription,
            source: "manual",
            updatedAt: createdAt,
            lastSeenAt: createdAt,
          },
        };
      }
    }

    if (mode === "state_package" && !directStatePackageLocationIds.has(location.id)) {
      onProgress?.({
        phase: "state_package",
        message: `生成互动对象：${location.name}`,
        completed: completedGenerationSteps,
        total: totalGenerationSteps,
      });
      try {
        const requiredCharacterStates = effectiveRequiredCharacterStatesByLocationId[location.id];
        const packageResult = await generateCharacterStatePackage({
          currentScene: scene,
          sceneHistory: generatedScenes.map((item) => item.scene),
          settings,
          activeScenario,
          statusValues,
          worldCharacters,
          targetCharacterId: requiredCharacterStates?.length === 1
            ? requiredCharacterStates[0].characterId || dedicatedCharacterEntry?.[0]
            : requiredCharacterStates?.length
              ? undefined
              : dedicatedCharacterEntry?.[0],
          requiredCharacterStates,
          baseImageUrl: getSceneImage(scene)?.url,
          directorEventType: "first_enter_scene",
        });
        const applied = applyCharacterPackageToOpeningScene({
          scene,
          result: packageResult,
          worldCharacters,
          characterProfiles: scenario.characterProfiles,
        });
        scene = applied.scene;
        worldCharacters = applied.worldCharacters;
        report.statePackageCount += 1;
      } catch (error) {
        report.statePackageFailures.push(
          `${location.name}：${(error as Error).message || "互动对象生成失败"}`,
        );
      } finally {
        completedGenerationSteps += 1;
      }
    }

    generatedScenes.push({
      location,
      planItem,
      scene,
      mode,
    });
  }

  const orderedScenes = orderGeneratedScenes(generatedScenes, plan.startLocationId);
  worldCharacters = preserveExistingCharacterState ? worldCharacters : applyCreatorRosterSceneAssignments({
    scenario: scenarioWithCharacterLocations,
    worldCharacters,
    locationScenes: orderedScenes.map((item) => ({
      locationId: item.location.id,
      sceneId: item.scene.id,
      locationKey: item.scene.locationKey,
      title: item.scene.title,
    })),
    now: createdAt,
  });
  const allScheduleScenes = [
    ...openingScenesOutsideRegions(scenario, targetRegionIds),
    ...orderedScenes.map((item) => item.scene),
  ];
  const scheduleScenesById = Object.fromEntries(allScheduleScenes.map((scene) => [scene.id, scene]));
  const scheduled = preserveExistingCharacterState
    ? { worldCharacters, scenesById: scheduleScenesById }
    : materializeCreatorCharacterSchedules({
    scenarioId: scenario.id,
    roster: scenario.creativeBrief?.characterRoster || [],
    profiles: scenario.characterProfiles || [],
    scenesById: scheduleScenesById,
    worldCharacters,
    totalMinutes: worldStartMinutesForTimeOfDay(scenario.worldTimeOfDay),
    now: createdAt,
  });
  worldCharacters = scheduled.worldCharacters;
  orderedScenes.forEach((item) => {
    item.scene = scheduled.scenesById[item.scene.id] || item.scene;
  });
  const generatedStateIds = new Set(
    orderedScenes.flatMap((item) =>
      (item.scene.hotspots || [])
        .filter((hotspot) => hotspot.type === "visual_patch" && hotspot.characterStateId)
        .map((hotspot) => hotspot.characterStateId as string),
    ),
  );
  const missingRequiredStates = Object.entries(effectiveRequiredCharacterStatesByLocationId)
    .flatMap(([locationId, candidates]) => candidates
      .filter((candidate) => !generatedStateIds.has(candidate.id))
      .map((candidate) => ({ locationId, candidate })),
    );
  report.generatedCharacterStateCount = Math.max(
    0,
    report.requiredCharacterStateCount - missingRequiredStates.length,
  );
  for (const missing of missingRequiredStates) {
    const locationName = allScenarioLocations.find((location) => location.id === missing.locationId)?.name || "未知地点";
    const message = `${locationName}：${missing.candidate.characterName}的人物状态贴片没有生成成功`;
    if (!report.statePackageFailures.some((failure) => failure.includes(message))) {
      report.statePackageFailures.push(message);
    }
  }
  const requiredScheduledCharacterIds = new Set(
    Object.values(effectiveRequiredCharacterStatesByLocationId)
      .flatMap((candidates) => candidates.map((candidate) => candidate.characterId).filter(Boolean)),
  );
  report.scheduledCharacterCount = Object.values(worldCharacters).filter((character) =>
    (requiredScheduledCharacterIds.has(character.profileId || "") ||
      requiredScheduledCharacterIds.has(character.id)) &&
    Boolean(character.schedule?.actions.length),
  ).length;
  if (report.scheduledCharacterCount < report.requiredScheduledCharacterCount) {
    report.statePackageFailures.push(
      `人物作息：需要 ${report.requiredScheduledCharacterCount} 人，实际登记 ${report.scheduledCharacterCount} 人`,
    );
  }
  report.sceneSummaries = orderedScenes.map((item) => {
    const activeImage = getSceneImage(item.scene);
    const hotspots = item.scene.hotspots || [];
    return {
      locationId: item.location.id,
      locationName: item.location.name,
      sceneId: item.scene.id,
      title: item.scene.title,
      imageUrl: activeImage?.url,
      hotspotCount: hotspots.length,
      navigationHotspotCount: hotspots.filter(
        (hotspot) => hotspot.type === "entrance" || hotspot.type === "return",
      ).length,
    };
  });
  report.generatedSceneImageLocationIds = orderedScenes.flatMap(item => {
    const image = getSceneImage(item.scene);
    const priorImages = existingScenesByLocationId.get(item.location.id)?.imageVariants || [];
    return image && !image.error && !image.transient && image.url
      && !priorImages.some(prior => prior.id === image.id && prior.url === image.url)
      ? [item.location.id] : [];
  });
  if (skipAutomaticStatePackages) {
    for (const item of orderedScenes) {
      const previous = existingScenesByLocationId.get(item.location.id);
      if (!previous || !report.generatedSceneImageLocationIds.includes(item.location.id)) continue;
      const currentIds = new Set(item.scene.imageVariants.map(image => image.id));
      item.scene = {
        ...item.scene,
        imageVariants: [
          ...previous.imageVariants.filter(image => !currentIds.has(image.id)),
          ...item.scene.imageVariants,
        ],
      };
    }
  }
  const mapNodes = makeOpeningMapNodes(orderedScenes);
  const mapEdges = buildOpeningMapEdges({
    generatedScenes: orderedScenes,
    hotspotIdByPair,
  });
  report.visualPlacementCount = Math.max(
    report.visualPlacementCount,
    report.routePlacementSummaries.length,
  );
  report.materializedConnectionCount = mapEdges.length;
  let openingWorldExtensions: WorldExtensions | undefined;
  if (generateIllustratedMap) {
    openingWorldExtensions = await generateCreatorIllustratedMaps({
      scenario,
      orderedScenes: skipAutomaticStatePackages ? plannedSceneDrafts.map(draft =>
        orderedScenes.find(item => item.location.id === draft.location.id) || draft) : orderedScenes,
      settings,
      regionId,
      regionIds,
      report,
      onProgress,
      completedGenerationSteps,
      totalGenerationSteps,
      reuseExistingIllustratedMaps,
    });
  }
  const failedDrafts = skipAutomaticStatePackages && allowPartialConnectedCommit
    ? plannedSceneDrafts.filter(draft => !orderedScenes.some(item => item.location.id === draft.location.id))
    : [];
  const preservedFailedScenes = failedDrafts.map(draft =>
    existingScenesByLocationId.get(draft.location.id) || draft.scene);
  const primary = orderedScenes[0]?.scene || preservedFailedScenes[0];
  if (!primary) {
    throw new Error(
      `开局世界包没有生成出可用主场景。${report.sceneImageFailures.slice(-3).join("；")}`,
    );
  }

  const preservedOutsideScenes = targetRegionIds.size
    ? openingScenesOutsideRegions(scenario, targetRegionIds)
    : [];
  const preservedOutsideSceneIds = new Set(preservedOutsideScenes.map((scene) => scene.id));
  const preservedMapNodes = (scenario.openingScenes || []).flatMap((item) =>
    (item.mapNodes || []).filter((node) => preservedOutsideSceneIds.has(node.sceneId)),
  );
  const preservedMapEdges = (scenario.openingScenes || []).flatMap((item) =>
    (item.mapEdges || []).filter((edge) =>
      preservedOutsideSceneIds.has(edge.fromSceneId)
      && preservedOutsideSceneIds.has(edge.toSceneId),
    ),
  );
  const mergeByKey = <T,>(items: T[], keyOf: (item: T) => string) => [
    ...new Map(items.map((item) => [keyOf(item), item])).values(),
  ];
  const openingScene: ScenarioOpeningScene = {
    id: `${GENERATED_OPENING_ID_PREFIX}${createdAt}`,
    title: targetRegionIds.size ? `区域世界包：${primary.title}` : `开局世界包：${primary.title}`,
    description: `已生成 ${orderedScenes.length} 个场景、${report.hotspotCount} 个入口热点。`,
    scene: primary,
    scenes: [
      ...orderedScenes.slice(1).map((item) => item.scene),
      ...preservedFailedScenes.filter(scene => scene.id !== primary.id),
      ...preservedOutsideScenes,
    ],
    mapNodes: mergeByKey([...mapNodes, ...preservedMapNodes], (node) => node.sceneId),
    mapEdges: mergeByKey([...mapEdges, ...preservedMapEdges], (edge) => edge.id),
    statusValues,
    worldCharacters,
    worldExtensions: openingWorldExtensions,
  };
  const nextOpeningScenes = [
    openingScene,
    ...(scenario.openingScenes || []).filter(
      (item) => !isGeneratedOpeningSceneForRegion(item, targetRegionIds),
    ),
  ].slice(0, 99).map((item) =>
    isGeneratedOpeningScene(item)
      ? { ...item, worldCharacters }
      : item,
  );
  const nextOpeningFirstMomentEvent = openingPerformanceTarget
    && !reusedSceneLocationIds.has(primaryOpeningLocationId || "")
    ? {
        ...openingPerformanceTarget.event,
        targetHotspotId: openingPerformanceTarget.hotspotId,
        targetName: openingPerformanceTarget.targetName,
        title: openingPerformanceTarget.title,
        line: openingPerformanceTarget.line,
        lines: openingPerformanceTarget.lines,
        presentation: openingPerformanceTarget.presentation,
        waitForPlayerStart: openingPerformanceTarget.event.waitForPlayerStart !== false,
      }
    : scenario.openingFirstMomentEvent;
  let nextScenario: Scenario = applyCreatorVisualAssetResults(markCreatorVisualsPending({
    ...scenarioWithCharacterLocations,
    openingFirstMomentEvent: nextOpeningFirstMomentEvent,
    openingScenes: nextOpeningScenes,
  }, failedDrafts.map(draft => draft.location.id), []), report, openingWorldExtensions?.illustratedRegionMaps);
  if (skipAutomaticStatePackages) {
    nextScenario = rebindCreatorScopedOpeningNavigation(nextScenario, targetRegionIds, scenario);
  }

  onProgress?.({
    phase: "done",
    message: targetRegionIds.size
      ? `区域世界包已生成：${orderedScenes.length} 个场景。`
      : `开局世界包已生成：${orderedScenes.length} 个场景。`,
    completed: completedGenerationSteps,
    total: totalGenerationSteps,
  });

  return {
    scenario: nextScenario,
    openingScene: nextScenario.openingScenes![0],
    report,
  };
}

/**
 * Builds a non-mutating incremental opening-scene snapshot as soon as one or more
 * creator panoramas have finished both image generation and hotspot placement.
 * This lets the player enter the first ready 360° scene immediately while the
 * remaining scenes continue generating in the background.
 */
export function buildIncrementalCreatorOpeningScenario(params: {
  scenario: Scenario;
  drafts: Array<{ location: ScenarioPresetLocation; scene: SceneSnapshot }>;
  imagesByLocationId: Record<string, SceneImageVariant>;
  placementsByLocationId: Record<string, OpeningHotspotPlacement[]>;
  targetRegionIds?: string[];
  preferredStartLocationId?: string;
}): {
  scenario: Scenario;
  readyLocationIds: string[];
  primaryReadyLocation: { id: string; name: string; regionId: string } | null;
} | null {
  const {
    scenario,
    drafts,
    imagesByLocationId,
    placementsByLocationId,
    preferredStartLocationId,
  } = params;
  const targetRegionIds = new Set(
    (params.targetRegionIds || []).filter(Boolean),
  );
  const allLocations = scenario.presetLocations || [];
  const clonedReadyDrafts: Array<Pick<GeneratedLocationScene, "location" | "scene">> = [];
  for (const draft of drafts) {
    const image = imagesByLocationId[draft.location.id];
    if (!image?.url || image.error) continue;
    const baseScene = structuredClone(draft.scene);
    const attached = attachGeneratedImage(baseScene, image);
    clonedReadyDrafts.push({
      location: draft.location,
      scene: attached,
    });
  }
  if (!clonedReadyDrafts.length) return null;

  const readyByLocationId = new Map(
    clonedReadyDrafts.map((item) => [item.location.id, item]),
  );
  const orderByLocationId = new Map(
    drafts.map((draft, index) => [draft.location.id, index]),
  );
  const hotspotIdByPair = new Map<string, string>();
  const completedPairs = new Set<string>();

  for (const source of clonedReadyDrafts) {
    for (const targetId of getLocationConnections(source.location, allLocations, scenario.mapPortals)) {
      const target = readyByLocationId.get(targetId);
      if (!target) continue;
      const pairKey = [source.location.id, target.location.id].sort().join("__");
      if (completedPairs.has(pairKey)) continue;
      completedPairs.add(pairKey);

      const sourcePlacement = (placementsByLocationId[source.location.id] || [])
        .find((placement) => placement.destinationLocationId === target.location.id);
      const targetPlacement = (placementsByLocationId[target.location.id] || [])
        .find((placement) => placement.destinationLocationId === source.location.id);
      if (!sourcePlacement || !targetPlacement) continue;

      const sourceHotspot = createNavigationHotspot({
        sourceScene: source.scene,
        targetScene: target.scene,
        targetLocation: target.location,
        placement: sourcePlacement,
        gameplayRule: scenario.mapPortals?.find(
          (portal) =>
            portal.sourceLocationId === source.location.id &&
            portal.targetLocationId === target.location.id,
        )?.gameplayRule,
      });
      const targetHotspotBase = createNavigationHotspot({
        sourceScene: target.scene,
        targetScene: source.scene,
        targetLocation: source.location,
        placement: targetPlacement,
        gameplayRule: scenario.mapPortals?.find(
          (portal) =>
            portal.sourceLocationId === target.location.id &&
            portal.targetLocationId === source.location.id,
        )?.gameplayRule,
      });
      const sourceComesFirst =
        (orderByLocationId.get(source.location.id) || 0) <
        (orderByLocationId.get(target.location.id) || 0);
      const forwardHotspot = sourceComesFirst ? sourceHotspot : targetHotspotBase;
      const backwardHotspot = {
        ...(sourceComesFirst ? targetHotspotBase : sourceHotspot),
        type: "return" as const,
      };
      const pairedForward = { ...forwardHotspot, pairedHotspotId: backwardHotspot.id };
      const pairedBackward = { ...backwardHotspot, pairedHotspotId: forwardHotspot.id };
      const forwardDraft = sourceComesFirst ? source : target;
      const backwardDraft = sourceComesFirst ? target : source;
      forwardDraft.scene = {
        ...forwardDraft.scene,
        hotspots: [...(forwardDraft.scene.hotspots || []), pairedForward],
      };
      backwardDraft.scene = {
        ...backwardDraft.scene,
        hotspots: [pairedBackward, ...(backwardDraft.scene.hotspots || [])],
      };
      hotspotIdByPair.set(`${forwardDraft.location.id}->${backwardDraft.location.id}`, pairedForward.id);
      hotspotIdByPair.set(`${backwardDraft.location.id}->${forwardDraft.location.id}`, pairedBackward.id);
    }
  }

  for (const draft of clonedReadyDrafts) {
    const image = getSceneImage(draft.scene);
    const placements = placementsByLocationId[draft.location.id] || [];
    if (!image?.url || !placements.length) continue;
    const unpaired = placements.some((placement) => {
      const destination = readyByLocationId.get(placement.destinationLocationId);
      return !destination || !draft.scene.hotspots?.some(
        (hotspot) =>
          (hotspot.type === "entrance" || hotspot.type === "return") &&
          hotspot.targetSceneId === destination.scene.id,
      );
    });
    if (unpaired) {
      draft.scene = {
        ...draft.scene,
        state: {
          ...draft.scene.state,
          flags: {
            ...draft.scene.state.flags,
            creatorNavigationCache: { imageId: image.id, imageUrl: image.url, placements },
          },
        },
      };
    }
  }

  const orderedScenes = orderGeneratedScenes(clonedReadyDrafts, preferredStartLocationId);
  const primary = orderedScenes[0];
  const existingOutsideScenes = targetRegionIds.size
    ? openingScenesOutsideRegions(scenario, targetRegionIds)
    : [];
  const preservedOutsideSceneIds = new Set(existingOutsideScenes.map((scene) => scene.id));
  const preservedMapNodes = (scenario.openingScenes || []).flatMap((item) =>
    (item.mapNodes || []).filter((node) => preservedOutsideSceneIds.has(node.sceneId)),
  );
  const preservedMapEdges = (scenario.openingScenes || []).flatMap((item) =>
    (item.mapEdges || []).filter(
      (edge) =>
        preservedOutsideSceneIds.has(edge.fromSceneId) &&
        preservedOutsideSceneIds.has(edge.toSceneId),
    ),
  );
  const mergeByKey = <T,>(items: T[], keyOf: (item: T) => string) => [
    ...new Map(items.map((item) => [keyOf(item), item])).values(),
  ];
  const mapNodes = makeOpeningMapNodes(orderedScenes);
  const mapEdges = buildOpeningMapEdges({
    generatedScenes: orderedScenes,
    hotspotIdByPair,
  });
  const existingGeneratedOpening = (scenario.openingScenes || []).find((item) =>
    isGeneratedOpeningSceneForRegion(item, targetRegionIds),
  );
  const createdAt = Date.now();
  const statusValues =
    existingGeneratedOpening?.statusValues || createInitialStatusValues(scenario);
  const worldCharacters =
    existingGeneratedOpening?.worldCharacters || mergeExistingOpeningCharacters(scenario);
  const worldExtensions = existingGeneratedOpening?.worldExtensions;

  const openingScene: ScenarioOpeningScene = {
    id: existingGeneratedOpening?.id || `${GENERATED_OPENING_ID_PREFIX}${createdAt}`,
    title: targetRegionIds.size ? `区域世界包：${primary.scene.title}` : `开局世界包：${primary.scene.title}`,
    description: `已生成 ${orderedScenes.length}/${drafts.length} 个场景（其余后台继续绘制）。`,
    scene: primary.scene,
    scenes: [
      ...orderedScenes.slice(1).map((item) => item.scene),
      ...existingOutsideScenes,
    ],
    mapNodes: mergeByKey([...mapNodes, ...preservedMapNodes], (node) => node.sceneId),
    mapEdges: mergeByKey([...mapEdges, ...preservedMapEdges], (edge) => edge.id),
    statusValues,
    worldCharacters,
    worldExtensions,
  };
  const nextOpeningScenes = [
    openingScene,
    ...(scenario.openingScenes || []).filter(
      (item) => !isGeneratedOpeningSceneForRegion(item, targetRegionIds),
    ),
  ].slice(0, 99);

  let nextScenario: Scenario = {
    ...scenario,
    openingScenes: nextOpeningScenes,
  };
  nextScenario = rebindCreatorScopedOpeningNavigation(nextScenario, targetRegionIds, scenario);
  return {
    scenario: nextScenario,
    readyLocationIds: orderedScenes.map((item) => item.location.id),
    primaryReadyLocation: {
      id: primary.location.id,
      name: primary.location.name,
      regionId: primary.location.regionId || "",
    },
  };
}
