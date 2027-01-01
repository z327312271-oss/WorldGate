import { creatorWorldEditRevision } from "../../shared/creatorWorldEdits";
import type { OpeningHotspotPlacement } from "./api";
import type { Scenario, ScenarioPresetLocation, SceneHotspot, SceneImageVariant, SceneSnapshot } from "../types/game";

export interface CreatorEntranceRepairSelection {
  openingId: string;
  sceneId: string;
  hotspotId: string;
}

export interface CreatorEntranceRepairSnapshot {
  scenarioId: string;
  revision: string;
  selection: CreatorEntranceRepairSelection;
  scene: SceneSnapshot;
  image: SceneImageVariant;
  hotspot: SceneHotspot;
  sourceLocation: ScenarioPresetLocation;
  destination: ScenarioPresetLocation;
}

function unique<T>(items: T[], label: string): T {
  if (items.length !== 1) throw new Error(`${label}不存在或不唯一，请重新选择。`);
  return items[0];
}

function locationId(scene: SceneSnapshot) {
  const id = scene.state?.flags?.presetLocationId;
  if (typeof id !== "string" || !id) throw new Error("场景缺少地点编号，无法定位入口。");
  return id;
}

function currentImage(scene: SceneSnapshot) {
  if (!scene.activeImageId) throw new Error("场景尚未选择图片。");
  const image = unique(scene.imageVariants.filter(item => item.id === scene.activeImageId), "当前图片");
  if (!image.url?.trim() || image.error || image.transient
    || (image.ownerSceneId && image.ownerSceneId !== scene.id)
    || (image.ownerLocationKey && image.ownerLocationKey !== scene.locationKey)) {
    throw new Error("当前图片不可用或不属于此场景。");
  }
  return image;
}

function destinationId(hotspot: SceneHotspot, scenes: SceneSnapshot[]) {
  const resolve = (matches: SceneSnapshot[], label: string) =>
    unique([...new Set(matches.map(locationId))], label);
  const byId = hotspot.targetSceneId
    ? resolve(scenes.filter(scene => scene.id === hotspot.targetSceneId), "目标场景") : undefined;
  const byKey = hotspot.targetLocationKey
    ? resolve(scenes.filter(scene => scene.locationKey === hotspot.targetLocationKey), "目标地点标识") : undefined;
  if ((!byId && !byKey) || (byId && byKey && byId !== byKey)) {
    throw new Error("入口目标缺失或互相矛盾，无法定位。");
  }
  return (byId || byKey)!;
}

function navigationHotspot(scene: SceneSnapshot, hotspotId: string, imageId: string) {
  const hotspot = unique((scene.hotspots || []).filter(item => item.id === hotspotId), "入口");
  if ((hotspot.type !== "entrance" && hotspot.type !== "return")
    || (hotspot.sourceSceneId && hotspot.sourceSceneId !== scene.id)
    || (hotspot.baseImageId && hotspot.baseImageId !== imageId)
    || (hotspot.generationStatus && hotspot.generationStatus !== "ready")) {
    throw new Error("所选入口不属于当前图片或尚未就绪。");
  }
  return hotspot;
}

/** Select exact persisted IDs. No image, name, target or placement fallback. */
export function prepareCreatorEntranceRepair(
  scenario: Scenario,
  selection: CreatorEntranceRepairSelection,
): CreatorEntranceRepairSnapshot {
  if (!scenario.id || !selection.openingId || !selection.sceneId || !selection.hotspotId) {
    throw new Error("请先选择工程、场景和入口。");
  }
  const openings = scenario.openingScenes || [];
  const opening = unique(openings.filter(item => item.id === selection.openingId), "开局");
  const scene = unique([opening.scene, ...(opening.scenes || [])]
    .filter(item => item.id === selection.sceneId), "场景");
  const image = currentImage(scene);
  const hotspot = navigationHotspot(scene, selection.hotspotId, image.id);
  const scenes = openings.flatMap(item => [item.scene, ...(item.scenes || [])]);
  const locations = scenario.presetLocations || [];
  const sourceLocation = unique(locations.filter(item => item.id === locationId(scene)), "来源地点");
  const targetId = destinationId(hotspot, scenes);
  const destination = unique(locations.filter(item => item.id === targetId), "目标地点");
  const connected = sourceLocation.connections?.includes(targetId)
    || destination.connections?.includes(sourceLocation.id)
    || scenario.mapPortals?.some(portal =>
      (portal.sourceLocationId === sourceLocation.id && portal.targetLocationId === targetId)
      || (portal.targetLocationId === sourceLocation.id && portal.sourceLocationId === targetId));
  if (sourceLocation.id === targetId || !connected) {
    throw new Error("地图中已没有这条通路，不能重定位入口。");
  }
  return structuredClone({
    scenarioId: scenario.id, revision: creatorWorldEditRevision(scenario),
    selection, scene, image, hotspot, sourceLocation, destination,
  });
}

function placementGeometry(placement: OpeningHotspotPlacement) {
  const { x, y, width, height } = placement;
  if (![x, y, width, height].every(value => typeof value === "number" && Number.isFinite(value))
    || width! <= 0 || width! > 1 || height! <= 0 || height! > 1
    || x - width! / 2 < 0 || x + width! / 2 > 1
    || y - height! / 2 < 0 || y + height! / 2 > 1) {
    throw new Error("识别出的入口范围无效，请重新识别。");
  }
  const minX = x - width! / 2;
  const maxX = x + width! / 2;
  const minY = y - height! / 2;
  const maxY = y + height! / 2;
  const geometry = {
    x, y, width: width!, height: height!,
    yaw: (x - 0.5) * Math.PI * 2,
    pitch: Math.PI / 2 - y * Math.PI,
    bounds: {
      minX, maxX, minY, maxY,
      minYaw: (minX - 0.5) * Math.PI * 2,
      maxYaw: (maxX - 0.5) * Math.PI * 2,
      minPitch: Math.PI / 2 - maxY * Math.PI,
      maxPitch: Math.PI / 2 - minY * Math.PI,
    },
  };
  // The existing API returns a rectangle center and redundant angular anchors.
  // Reject contradictory anchors; derive missing ones from that same rectangle.
  const matches = (value: unknown, expected: number) => value === undefined
    || (typeof value === "number" && Number.isFinite(value) && Math.abs(value - expected) <= 1e-6);
  if (!matches(placement.yaw, geometry.yaw) || !matches(placement.pitch, geometry.pitch)
    || (placement.bounds !== undefined
      && (!placement.bounds || typeof placement.bounds !== "object" || Array.isArray(placement.bounds)))
    || Object.entries(geometry.bounds).some(([key, value]) =>
      !matches(placement.bounds?.[key as keyof typeof geometry.bounds], value))) {
    throw new Error("识别出的入口范围与朝向不一致。");
  }
  return geometry;
}

/** Returns an unsaved candidate. The caller must await its existing atomic save before publishing. */
export function applyCreatorEntranceRepair(
  current: Scenario,
  snapshot: CreatorEntranceRepairSnapshot,
  placement: OpeningHotspotPlacement,
): Scenario {
  if (current.id !== snapshot.scenarioId || creatorWorldEditRevision(current) !== snapshot.revision) {
    throw new Error("识别期间工程已变化，请重新选择入口。");
  }
  const fresh = prepareCreatorEntranceRepair(current, snapshot.selection);
  if (JSON.stringify(fresh) !== JSON.stringify(snapshot)) {
    throw new Error("入口快照已不匹配，请重新选择。");
  }
  if (!placement || placement.destinationLocationId !== snapshot.destination.id
    || placement.placementSource !== "vision"
    || typeof placement.confidence !== "number" || !Number.isFinite(placement.confidence)
    || placement.confidence < 0.45 || placement.confidence > 1) {
    throw new Error("未可靠识别到通往此地点的入口，原位置保留。");
  }
  const geometry = placementGeometry(placement);
  const scenes = (current.openingScenes || []).flatMap(opening => [opening.scene, ...(opening.scenes || [])]);
  const repairScene = (scene: SceneSnapshot): SceneSnapshot => {
    if (scene.id !== snapshot.scene.id || scene.activeImageId !== snapshot.image.id) return scene;
    const image = currentImage(scene);
    if (image.url !== snapshot.image.url) return scene;
    if (locationId(scene) !== snapshot.sourceLocation.id || scene.locationKey !== snapshot.scene.locationKey) {
      throw new Error("同图场景副本的地点信息冲突，未修改。");
    }
    const hotspot = navigationHotspot(scene, snapshot.hotspot.id, image.id);
    if (destinationId(hotspot, scenes) !== snapshot.destination.id) {
      throw new Error("开局副本的入口目标冲突，未修改。");
    }
    const flags = scene.state.flags;
    const cache = flags.creatorNavigationCache as {
      imageId?: string; imageUrl?: string; placements?: OpeningHotspotPlacement[];
    } | undefined;
    const matchingCache = cache?.imageId === image.id && cache?.imageUrl === image.url;
    let state = scene.state;
    // A cache for a different image is not ours to replace. The current hotspot
    // remains authoritative in collectCreatorOpeningNavigationPlacementsByLocationId.
    if (cache === undefined || matchingCache) {
      if (matchingCache && !Array.isArray(cache.placements)) {
        throw new Error("当前图片的导航缓存格式异常，未修改。");
      }
      const placements = cache?.placements || [];
      const cachedTarget = placements.filter(item => item?.destinationLocationId === snapshot.destination.id);
      if (cachedTarget.length > 1) throw new Error("导航缓存中有重复目标，未修改。");
      const repairedPlacement: OpeningHotspotPlacement = {
        ...cachedTarget[0],
        destinationLocationId: snapshot.destination.id,
        label: hotspot.label,
        actionText: hotspot.createdByAction,
        reason: typeof placement.reason === "string" ? placement.reason : hotspot.content,
        confidence: placement.confidence,
        placementSource: "vision",
        ...geometry,
      };
      state = {
        ...scene.state, flags: {
          ...flags,
          creatorNavigationCache: {
            ...cache, imageId: image.id, imageUrl: image.url,
            placements: cachedTarget.length
              ? placements.map(item => item === cachedTarget[0] ? repairedPlacement : item)
              : [...placements, repairedPlacement],
          },
        },
      };
    }
    return {
      ...scene, state,
      hotspots: scene.hotspots!.map(item => item === hotspot
        ? { ...item, ...structuredClone(geometry), baseImageId: image.id } : item),
    };
  };
  return {
    ...current,
    openingScenes: current.openingScenes!.map(opening => {
      const scene = repairScene(opening.scene);
      const scenes = opening.scenes?.map(repairScene);
      if (scene === opening.scene && (!scenes || scenes.every((item, index) => item === opening.scenes![index]))) {
        return opening;
      }
      return { ...opening, scene, ...(scenes ? { scenes } : {}) };
    }),
  };
}
