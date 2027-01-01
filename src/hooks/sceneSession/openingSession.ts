import { syncReplacedOpeningPortraits } from "../../lib/openingWorld/openingPortraits";
import type {
  Scenario,
  ScenarioOpeningScene,
  SceneHotspot,
  SceneMapEdge,
  SceneMapNode,
  SceneSnapshot,
  WorldCharacterState,
} from "../../types/game";
import { createMapFloorLabel, normalizeMapZ } from "./mapCoordinates";

function getOpeningPackageScenes(openingScene: ScenarioOpeningScene) {
  return [openingScene.scene, ...(openingScene.scenes || [])].filter(Boolean);
}

function isGeneratedRegionOpening(openingScene: ScenarioOpeningScene) {
  return getOpeningPackageScenes(openingScene).some(
    (scene) =>
      scene.state?.flags?.openingWorldPackage === true &&
      String(scene.state?.flags?.presetRegionId || "").trim(),
  );
}

function getPresetLocationId(scene: SceneSnapshot) {
  return String(scene.state?.flags?.presetLocationId || "").trim();
}

function mergeOpeningCharacters(
  openings: ScenarioOpeningScene[],
): Record<string, WorldCharacterState> {
  const selected = new Map<string, { score: number; character: WorldCharacterState }>();
  for (const opening of openings) {
    const packageSceneIds = new Set(getOpeningPackageScenes(opening).map((scene) => scene.id));
    for (const [id, character] of Object.entries(opening.worldCharacters || {})) {
      const scheduleFitsPackage = character.schedule?.actions.some((action) =>
        packageSceneIds.has(action.sceneId),
      );
      const score = scheduleFitsPackage
        ? 4
        : character.currentSceneId && packageSceneIds.has(character.currentSceneId)
          ? 3
          : character.homeSceneId && packageSceneIds.has(character.homeSceneId)
            ? 2
            : 1;
      const previous = selected.get(id);
      if (!previous || score > previous.score) {
        selected.set(id, { score, character });
      }
    }
  }
  return Object.fromEntries(
    Array.from(selected, ([id, value]) => [id, { ...value.character }]),
  );
}

/** Load every generated batch as one playable world while keeping the selected batch as the entry point. */
export function composeGeneratedRegionOpeningScene(
  scenario: Scenario,
  selectedOpening: ScenarioOpeningScene,
): ScenarioOpeningScene {
  if (!isGeneratedRegionOpening(selectedOpening)) return selectedOpening;

  const generatedOpenings = (scenario.openingScenes || []).filter(isGeneratedRegionOpening);
  const orderedOpenings = [
    selectedOpening,
    ...generatedOpenings.filter((opening) => opening.id !== selectedOpening.id),
  ];
  if (orderedOpenings.length < 2) {
    const worldCharacters = syncReplacedOpeningPortraits(scenario, selectedOpening.worldCharacters);
    return worldCharacters === selectedOpening.worldCharacters ? selectedOpening : { ...selectedOpening, worldCharacters };
  }

  const scenesById = new Map<string, SceneSnapshot>();
  for (const opening of orderedOpenings) {
    for (const scene of getOpeningPackageScenes(opening)) {
      if (!scenesById.has(scene.id)) {
        scenesById.set(scene.id, { ...scene, hotspots: [...(scene.hotspots || [])] });
      }
    }
  }

  // A world can contain a regional batch and a later all-regions batch for the
  // same location. Prefer the version that has a durable panorama and the most
  // real navigation hotspots, then use its creation time as the tie breaker.
  const sceneQuality = (scene: SceneSnapshot) => {
    const imageReady = (scene.imageVariants || []).some(
      (image) => !image.transient && !image.error && Boolean(image.url),
    );
    const navigationCount = (scene.hotspots || []).filter(
      (hotspot) =>
        (hotspot.type === "entrance" || hotspot.type === "return") &&
        hotspot.generationStatus !== "failed" &&
        Boolean(hotspot.targetSceneId),
    ).length;
    return {
      imageReady,
      navigationCount,
      createdAt: Number(scene.createdAt || 0),
    };
  };
  const isBetterSceneVersion = (candidate: SceneSnapshot, current: SceneSnapshot) => {
    const candidateQuality = sceneQuality(candidate);
    const currentQuality = sceneQuality(current);
    if (candidateQuality.imageReady !== currentQuality.imageReady) {
      return candidateQuality.imageReady;
    }
    if (candidateQuality.navigationCount !== currentQuality.navigationCount) {
      return candidateQuality.navigationCount > currentQuality.navigationCount;
    }
    return candidateQuality.createdAt > currentQuality.createdAt;
  };
  const sceneByLocationId = new Map<string, SceneSnapshot>();
  const sceneIdByLocationId = new Map<string, string>();
  const locationIdBySceneId = new Map<string, string>();
  for (const scene of scenesById.values()) {
    const locationId = getPresetLocationId(scene);
    if (!locationId) continue;
    locationIdBySceneId.set(scene.id, locationId);
    const previous = sceneByLocationId.get(locationId);
    if (!previous || isBetterSceneVersion(scene, previous)) {
      sceneByLocationId.set(locationId, scene);
      sceneIdByLocationId.set(locationId, scene.id);
    }
  }

  // Remap targets from an older batch to the canonical scene version chosen
  // above. This keeps the visible hotspot and its map edge on the same scene.
  for (const scene of sceneByLocationId.values()) {
    scene.hotspots = (scene.hotspots || []).map((hotspot) => {
      const targetLocationId = hotspot.targetSceneId
        ? locationIdBySceneId.get(hotspot.targetSceneId)
        : undefined;
      const canonicalTargetId = targetLocationId
        ? sceneIdByLocationId.get(targetLocationId)
        : undefined;
      return canonicalTargetId && canonicalTargetId !== hotspot.targetSceneId
        ? { ...hotspot, targetSceneId: canonicalTargetId }
        : hotspot;
    });
  }
  const locationById = new Map((scenario.presetLocations || []).map((location) => [location.id, location]));

  const edgeByKey = new Map<string, SceneMapEdge>();
  for (const opening of orderedOpenings) {
    for (const edge of opening.mapEdges || []) {
      const fromLocationId = locationIdBySceneId.get(edge.fromSceneId);
      const toLocationId = locationIdBySceneId.get(edge.toSceneId);
      const fromSceneId = fromLocationId ? sceneIdByLocationId.get(fromLocationId) : undefined;
      const toSceneId = toLocationId ? sceneIdByLocationId.get(toLocationId) : undefined;
      if (!fromSceneId || !toSceneId || fromSceneId === toSceneId) continue;
      const fromScene = scenesById.get(fromSceneId);
      const toScene = scenesById.get(toSceneId);
      const sourceHotspot = fromScene?.hotspots?.find(
        (hotspot) =>
          (hotspot.type === "entrance" || hotspot.type === "return") &&
          hotspot.targetSceneId === toSceneId,
      );
      const targetHotspot = toScene?.hotspots?.find(
        (hotspot) =>
          (hotspot.type === "entrance" || hotspot.type === "return") &&
          hotspot.targetSceneId === fromSceneId,
      );
      // A map edge is only real when both panoramas retain the corresponding
      // visual placements. Planned region links are not enough.
      if (!sourceHotspot || !targetHotspot) continue;
      const key = [fromSceneId, toSceneId].sort().join("::");
      if (!edgeByKey.has(key)) {
        edgeByKey.set(key, {
          ...edge,
          fromSceneId,
          toSceneId,
          sourceHotspotId: sourceHotspot.id,
          targetHotspotId: targetHotspot.id,
        });
      }
    }
  }

  // Some older saves kept the visual hotspots but lost their derived map edge
  // during a batch merge. Rebuild only from reciprocal saved hotspots; the
  // scene image remains the sole source of placement coordinates.
  for (const [sourceLocationId, sourceScene] of sceneByLocationId) {
    for (const hotspot of sourceScene.hotspots || []) {
      if (
        (hotspot.type !== "entrance" && hotspot.type !== "return") ||
        hotspot.generationStatus === "failed" ||
        !hotspot.targetSceneId
      ) continue;
      const targetLocationId = locationIdBySceneId.get(hotspot.targetSceneId);
      const targetSceneId = targetLocationId ? sceneIdByLocationId.get(targetLocationId) : undefined;
      const targetScene = targetSceneId ? sceneByLocationId.get(targetLocationId!) : undefined;
      if (!targetSceneId || !targetScene || targetSceneId === sourceScene.id) continue;
      const reciprocal = (targetScene.hotspots || []).find(
        (candidate) =>
          (candidate.type === "entrance" || candidate.type === "return") &&
          candidate.generationStatus !== "failed" &&
          candidate.targetSceneId === sourceScene.id,
      );
      if (!reciprocal) continue;
      const edgeKey = [sourceScene.id, targetSceneId].sort().join("::");
      if (edgeByKey.has(edgeKey)) continue;
      const sourceLocation = locationById.get(sourceLocationId);
      const targetLocation = targetLocationId ? locationById.get(targetLocationId) : undefined;
      const verticalDelta = Number(
        ((Number(targetLocation?.z) || 0) - (Number(sourceLocation?.z) || 0)).toFixed(2),
      );
      edgeByKey.set(edgeKey, {
        id: `opening_recovered_edge_${sourceScene.id}_${targetSceneId}`,
        fromSceneId: sourceScene.id,
        toSceneId: targetSceneId,
        label: `${sourceLocation?.name || sourceScene.title} / ${targetLocation?.name || targetScene.title}`,
        relation: verticalDelta > 0 ? "up" : verticalDelta < 0 ? "down" : "adjacent",
        verticalDelta: verticalDelta || undefined,
        connectionType: verticalDelta ? "vertical" : "path",
        floorLabel: targetLocation?.floorLabel,
        sourceHotspotId: hotspot.id,
        targetHotspotId: reciprocal.id,
        createdAt: Math.max(sourceScene.createdAt || 0, targetScene.createdAt || 0),
      });
    }
  }

  const mapNodesBySceneId = new Map<string, SceneMapNode>();
  for (const opening of orderedOpenings) {
    for (const node of opening.mapNodes || []) {
      const locationId =
        locationIdBySceneId.get(node.sceneId) ||
        (node.locationKey
          ? [...sceneByLocationId.entries()].find(([, scene]) => scene.locationKey === node.locationKey)?.[0]
          : undefined);
      const canonicalSceneId = locationId ? sceneIdByLocationId.get(locationId) : undefined;
      if (!canonicalSceneId || mapNodesBySceneId.has(canonicalSceneId)) continue;
      mapNodesBySceneId.set(canonicalSceneId, { ...node, sceneId: canonicalSceneId });
    }
  }
  for (const scene of sceneByLocationId.values()) {
    if (mapNodesBySceneId.has(scene.id)) continue;
    const location = locationById.get(getPresetLocationId(scene));
    mapNodesBySceneId.set(scene.id, {
      sceneId: scene.id,
      locationKey: scene.locationKey,
      regionId: location?.regionId,
      x: Number(location?.x) || 0,
      y: Number(location?.y) || 0,
      z: Number(location?.z) || 0,
      floorLabel: location?.floorLabel || "",
      visits: 1,
    });
  }

  const selectedLocationId = getPresetLocationId(selectedOpening.scene);
  const primary = sceneByLocationId.get(selectedLocationId) || selectedOpening.scene;
  const allScenes = Array.from(sceneByLocationId.values());
  return {
    ...selectedOpening,
    description: `已装载 ${orderedOpenings.length} 个区域、${allScenes.length} 个可进入场景。`,
    scene: primary,
    scenes: allScenes.filter((scene) => scene.id !== primary.id),
    mapNodes: Array.from(mapNodesBySceneId.values()),
    mapEdges: Array.from(edgeByKey.values()),
    statusValues: Object.assign(
      {},
      ...orderedOpenings.slice(1).map((opening) => opening.statusValues || {}),
      selectedOpening.statusValues || {},
    ),
    worldCharacters: syncReplacedOpeningPortraits(scenario, mergeOpeningCharacters(orderedOpenings)),
  };
}

function clonePresetSceneSnapshot(source: SceneSnapshot, fallbackTitle: string, fallbackSubtitle: string, createdAt: number): SceneSnapshot {
  const locationKey = source.locationKey || source.title || fallbackTitle;
  const imageVariants = (source.imageVariants || []).map((image, index) => ({
    ...image,
    id: image.id || `${source.id || "preset_scene"}_image_${index + 1}`,
    createdAt: image.createdAt || createdAt,
    ownerSceneId: source.id,
    ownerLocationKey: locationKey,
    generatedReason: image.generatedReason || "initial",
  }));
  const narrativeText = String(source.narrativeText || "").trim();
  const segments = source.segments?.length ? source.segments : [{ text: narrativeText, imageIndex: 0 }];
  return {
    ...source,
    title: source.title || fallbackTitle,
    subtitle: source.subtitle || fallbackSubtitle || "",
    locationKey,
    narrativeText,
    segments,
    state: { ...source.state, location: source.state?.location || locationKey },
    objects: source.objects || [],
    hotspots: (source.hotspots || []).map((hotspot) => ({ ...hotspot, createdAt: hotspot.createdAt || createdAt })),
    options: source.options || [],
    imagePrompt: source.imagePrompt || "",
    imageVariants,
    activeImageId: source.activeImageId || imageVariants[0]?.id,
    createdAt,
    needsNewImage: false,
  };
}

export function cloneOpeningSceneSnapshots(openingScene: ScenarioOpeningScene, createdAt: number): SceneSnapshot[] {
  const primary = clonePresetSceneSnapshot(openingScene.scene, openingScene.title, openingScene.description || "", createdAt);
  // Preserve the primary scene and the last data for duplicate secondary IDs,
  // as the old scenesById conversion did. Keep each ID in the visit order once.
  const additional = new Map<string, SceneSnapshot>();
  for (const scene of Array.isArray(openingScene.scenes) ? openingScene.scenes : []) {
    if (scene?.id && scene.id !== primary.id) additional.set(scene.id, scene);
  }
  return [primary, ...Array.from(additional.values(), scene => clonePresetSceneSnapshot(
    scene, scene.title || openingScene.title, scene.subtitle || openingScene.description || "", createdAt,
  ))];
}

export function createOpeningMapNodes(openingScene: ScenarioOpeningScene, scenes: SceneSnapshot[]): SceneMapNode[] {
  const nodes = Array.isArray(openingScene.mapNodes) ? openingScene.mapNodes : [];
  const sceneById = new Map(scenes.map((scene) => [scene.id, scene]));
  if (nodes.length) {
    return nodes.map((node) => {
      const z = normalizeMapZ(node);
      const sceneId = node.sceneId || scenes[0]?.id || "";
      const scene = sceneById.get(sceneId);
      return {
        locationKey: node.locationKey || scenes[0]?.locationKey || "",
        sceneId,
        regionId: String(node.regionId || "").trim() || String(scene?.state?.flags?.presetRegionId || "").trim() || undefined,
        x: Number.isFinite(node.x) ? node.x : 0,
        y: Number.isFinite(node.y) ? node.y : 0,
        z,
        floorLabel: node.floorLabel || createMapFloorLabel(z),
        visits: Math.max(1, Math.floor(Number(node.visits) || 1)),
        visitState: sceneId === scenes[0]?.id ? "visited" : "unvisited",
      };
    });
  }
  return scenes.map((scene, index) => ({
    locationKey: scene.locationKey,
    sceneId: scene.id,
    regionId: String(scene.state?.flags?.presetRegionId || "").trim() || undefined,
    x: index === 0 ? 0 : Math.cos(((index - 1) / Math.max(1, scenes.length - 1)) * Math.PI * 2) * 1.5,
    y: index === 0 ? 0 : Math.sin(((index - 1) / Math.max(1, scenes.length - 1)) * Math.PI * 2) * 1.5,
    z: 0,
    floorLabel: "",
    visits: 1,
    visitState: index === 0 ? "visited" : "unvisited",
  }));
}

export function normalizeOpeningHotspotTarget(hotspot: SceneHotspot, sceneIds: ReadonlySet<string>): SceneHotspot {
  if ((hotspot.type === "entrance" || hotspot.type === "return") && hotspot.targetSceneId && sceneIds.has(hotspot.targetSceneId)) {
    return { ...hotspot, generationStatus: hotspot.generationStatus === "failed" ? "failed" : "ready", generationMessage: undefined };
  }
  return hotspot;
}

export function createOpeningMapEdges(openingScene: ScenarioOpeningScene, createdAt: number): SceneMapEdge[] {
  return (Array.isArray(openingScene.mapEdges) ? openingScene.mapEdges : []).map((edge, index) => ({
    ...edge,
    id: edge.id || `opening_edge_${openingScene.id}_${index + 1}`,
    createdAt: edge.createdAt || createdAt,
  }));
}
