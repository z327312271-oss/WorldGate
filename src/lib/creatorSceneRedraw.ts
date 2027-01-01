import type { Scenario, SceneSnapshot, SceneImageVariant, SceneHotspot } from "../types/game";
import type { GenerateSceneImageParams, OpeningHotspotPlacement } from "./api";
import { creatorWorldEditRevision } from "../../shared/creatorWorldEdits";
import { buildCreatorNeighborEntrancePrompt, buildCreatorVisualPromptSignature } from "./openingWorldBuilder";
import { applyCreatorEntranceRepair, prepareCreatorEntranceRepair } from "./creatorEntranceRepair";

const navigation = (hotspot: SceneHotspot) => hotspot.type === "entrance" || hotspot.type === "return";

export function creatorSceneRedrawNeighbors(scenario: Scenario, locationId: string) {
  const locations = scenario.presetLocations || [];
  const location = locations.find(item => item.id === locationId);
  if (!location) throw new Error("找不到这个地点。");
  const ids = new Set([
    ...(location.connections || []),
    ...locations.filter(item => item.connections?.includes(locationId)).map(item => item.id),
    ...(scenario.mapPortals || []).flatMap(portal => portal.sourceLocationId === locationId
      ? [portal.targetLocationId] : portal.targetLocationId === locationId ? [portal.sourceLocationId] : []),
  ]);
  ids.delete(locationId);
  return [...ids].sort().map(id => {
    const target = locations.find(item => item.id === id);
    if (!target) throw new Error("相邻地点已丢失，请先修复连接。");
    return target;
  });
}

function sceneAt(scenario: Scenario, locationId: string) {
  const matches = (scenario.openingScenes || []).flatMap(opening =>
    [opening.scene, ...(opening.scenes || [])].filter(scene => scene.state.flags.presetLocationId === locationId)
      .map(scene => ({ openingId: opening.id, scene })));
  const first = matches[0];
  if (!first || matches.some(item => JSON.stringify(item.scene) !== JSON.stringify(first.scene))) {
    throw new Error("地点尚未生成场景，或多个开局中的版本不一致，请先整理该地点。");
  }
  return first;
}

function activeImage(scene: SceneSnapshot) {
  const images = scene.imageVariants.filter(image => image.id === scene.activeImageId);
  const image = images[0];
  if (images.length !== 1 || !image?.url || image.error || image.transient
    || image.url.startsWith("data:image/svg+xml")
    || (image.ownerSceneId && image.ownerSceneId !== scene.id)
    || (image.ownerLocationKey && image.ownerLocationKey !== scene.locationKey)) {
    throw new Error(`「${scene.title}」缺少可用的当前图片，不能作为参考。`);
  }
  return image;
}

export function prepareCreatorSceneRedraw(scenario: Scenario, locationId: string) {
  const location = scenario.presetLocations?.find(item => item.id === locationId);
  if (!location) throw new Error("地点已不存在。");
  const selected = sceneAt(scenario, locationId);
  const destinations = creatorSceneRedrawNeighbors(scenario, locationId);
  if (destinations.length > 4) throw new Error("此地点超过四个直接邻居，请先检查连接。参考图不会被截断。");
  const references = [location, ...destinations].map(item => {
    const image = activeImage(sceneAt(scenario, item.id).scene);
    return { locationId: item.id, imageId: image.id, url: image.url, name: item.name };
  });
  return structuredClone({
    scenarioId: scenario.id, revision: creatorWorldEditRevision(scenario), location,
    ...selected, destinations, references, image: activeImage(selected.scene),
  });
}
export type CreatorSceneRedrawSnapshot = ReturnType<typeof prepareCreatorSceneRedraw>;
export type CreatorSceneRedrawCandidate = { snapshot: CreatorSceneRedrawSnapshot; image: SceneImageVariant };

export function creatorSceneRedrawRequest(
  snapshot: CreatorSceneRedrawSnapshot, scenario: Scenario,
  settings: GenerateSceneImageParams["settings"], instruction: string,
): GenerateSceneImageParams {
  assertUnchanged(scenario, snapshot);
  const prompt = [snapshot.location.imagePromptHint || snapshot.scene.imagePrompt,
    buildCreatorNeighborEntrancePrompt(snapshot.destinations)].filter(Boolean).join("\n\n");
  return {
    scene: { ...snapshot.scene, imagePrompt: prompt, imagePrompts: [prompt] },
    activeScenario: scenario, settings: { ...settings, imageGenerationMode: "contextual" },
    sceneHistory: [], gameSeed: Date.now(), reason: "manual", creatorImageMode: "panorama",
    panoramaReferenceMode: "text", panoramaReferenceDepth: 0,
    creatorRedraw: { references: snapshot.references, instruction: instruction.trim() },
  };
}

function assertUnchanged(current: Scenario, snapshot: CreatorSceneRedrawSnapshot) {
  if (current.id !== snapshot.scenarioId || creatorWorldEditRevision(current) !== snapshot.revision) {
    throw new Error("工程在生成后已有变化。请重新生成，避免覆盖新的修改。");
  }
}

export function creatorSceneRedrawEntranceRequests(candidate: CreatorSceneRedrawCandidate,
  scenario: Scenario, settings: GenerateSceneImageParams["settings"],
): Array<Parameters<typeof import("./api").placeOpeningHotspots>[0]> {
  assertUnchanged(scenario, candidate.snapshot);
  return candidate.snapshot.destinations.map(destination => ({
    scene: candidate.snapshot.scene, settings, activeScenario: scenario,
    imageUrl: candidate.image.url, sourceLocation: candidate.snapshot.location,
    destinations: [destination], allowProgramConfirmedRouteFallback: false, placementMode: "calibrate",
    placementInstruction: candidate.snapshot.destinations.length > 1
      ? `本图的全部出口分别通往：${candidate.snapshot.destinations.map(item => item.name).join("、")}。本次只定位通往「${destination.name}」的入口，请结合其他出口区分，不把其他目的地的门或道路误认成这一个；看不清就不要猜测。`
      : undefined,
  }));
}

export function acceptCreatorSceneRedrawResult(
  snapshot: CreatorSceneRedrawSnapshot, image: SceneImageVariant, instruction: string,
): CreatorSceneRedrawCandidate {
  if (!image.id || !image.url || image.error || image.transient || image.url.startsWith("data:image/svg+xml")
    || snapshot.scene.imageVariants.some(item => item.id === image.id || item.url === image.url)) {
    throw new Error("没有收到可用的新图片，原图未改变。");
  }
  if (JSON.stringify(image.creatorRedrawReferences) !== JSON.stringify(snapshot.references)) {
    throw new Error("图片服务没有确认使用全部参考图，本次结果不能采用。原图未改变。");
  }
  return { snapshot, image: {
    ...image, sourceImageId: undefined, ownerSceneId: snapshot.scene.id,
    ownerLocationKey: snapshot.scene.locationKey, generatedReason: "manual",
    refreshInstruction: instruction.trim(), creatorRedrawPreviousImageId: snapshot.image.id,
    creatorConnectionSignature: snapshot.destinations.map(item => item.id).sort().join("|"),
    creatorVisualPromptSignature: buildCreatorVisualPromptSignature(snapshot.location.imagePromptHint, snapshot.destinations),
  } };
}

function replaceScene(current: Scenario, scene: SceneSnapshot): Scenario {
  return { ...current, openingScenes: current.openingScenes?.map(opening => ({
    ...opening,
    scene: opening.scene.id === scene.id ? scene : opening.scene,
    scenes: opening.scenes?.map(item => item.id === scene.id ? scene : item),
  })) };
}

function changeVersion(current: Scenario, snapshot: CreatorSceneRedrawSnapshot, image: SceneImageVariant,
  entrances: SceneHotspot[]) {
  const source = snapshot.scene;
  const previous = { ...snapshot.image,
    creatorSavedNavigation: structuredClone((source.hotspots || []).filter(item => navigation(item)
      && (!item.baseImageId || item.baseImageId === snapshot.image.id))) };
  const variants = source.imageVariants.map(item => item.id === previous.id ? previous : item);
  const existing = variants.findIndex(item => item.id === image.id);
  if (existing >= 0) variants[existing] = image;
  else variants.push(image);
  const flags = { ...source.state.flags };
  delete flags.creatorNavigationCache;
  return replaceScene(current, {
    ...source, activeImageId: image.id, imageVariants: variants,
    state: { ...source.state, flags },
    // Old character patches keep their baseImageId, so the existing freshness check marks them stale.
    hotspots: [...(source.hotspots || []).filter(item => !navigation(item)), ...entrances],
  });
}

export function applyCreatorSceneRedraw(
  current: Scenario, candidate: CreatorSceneRedrawCandidate, placements: OpeningHotspotPlacement[],
): Scenario {
  const { snapshot, image } = candidate;
  assertUnchanged(current, snapshot);
  acceptCreatorSceneRedrawResult(snapshot, image, image.refreshInstruction || "");
  if (placements.length !== snapshot.destinations.length
    || new Set(placements.map(item => item.destinationLocationId)).size !== placements.length
    || snapshot.destinations.some(target => !placements.some(item => item.destinationLocationId === target.id))) {
    throw new Error("新图没有识别出全部入口，原图保留。可以重试入口识别。");
  }
  const entrances = snapshot.destinations.map(target => {
    const targetScene = sceneAt(current, target.id).scene;
    const matches = (snapshot.scene.hotspots || []).filter(item => navigation(item)
      && (!item.baseImageId || item.baseImageId === snapshot.image.id)
      && (item.targetSceneId === targetScene.id || item.targetLocationKey === targetScene.locationKey));
    if (matches.length > 1) throw new Error("原场景存在重复入口，请先整理连接。");
    return {
      ...matches[0], id: matches[0]?.id || `${snapshot.scene.id}_entrance_${target.id}`,
      type: matches[0]?.type || "entrance", label: matches[0]?.label || target.name,
      x: 0.5, y: 0.5, createdAt: matches[0]?.createdAt || image.createdAt,
      sourceSceneId: snapshot.scene.id, targetSceneId: targetScene.id,
      targetLocationKey: targetScene.locationKey, baseImageId: image.id, generationStatus: "ready",
    } satisfies SceneHotspot;
  });
  let result = changeVersion(current, snapshot, image, entrances);
  // Reuse the existing vision/confidence/geometry validation and cache update, one entrance at a time.
  for (let index = 0; index < entrances.length; index++) {
    const selection = { openingId: snapshot.openingId, sceneId: snapshot.scene.id, hotspotId: entrances[index].id };
    const repair = prepareCreatorEntranceRepair(result, selection);
    result = applyCreatorEntranceRepair(result, repair,
      placements.find(item => item.destinationLocationId === snapshot.destinations[index].id)!);
  }
  const finalScene = sceneAt(result, snapshot.location.id).scene;
  result = replaceScene(result, { ...finalScene, imageVariants: finalScene.imageVariants.map(item => item.id === image.id
    ? { ...item, creatorSavedNavigation: structuredClone((finalScene.hotspots || []).filter(navigation)) } : item) });
  const pending = result.creativeBrief?.worldEditPendingVisuals;
  if (pending) result = { ...result, creativeBrief: { ...result.creativeBrief, worldEditPendingVisuals: {
    ...pending, locationIds: pending.locationIds.filter(id => id !== snapshot.location.id),
  } } };
  return result;
}

export function restoreCreatorSceneImage(current: Scenario, locationId: string, imageId: string): Scenario {
  const snapshot = prepareCreatorSceneRedraw(current, locationId);
  const image = snapshot.scene.imageVariants.find(item => item.id === imageId);
  if (!image?.creatorSavedNavigation || !image.url || image.error || image.id === snapshot.image.id) {
    throw new Error("此版本没有保留入口定位，不能直接换回。");
  }
  const targetIds = image.creatorSavedNavigation.map(hotspot => {
    const matches = snapshot.destinations.filter(target => {
      const scene = sceneAt(current, target.id).scene;
      return (!hotspot.targetSceneId || hotspot.targetSceneId === scene.id)
        && (!hotspot.targetLocationKey || hotspot.targetLocationKey === scene.locationKey)
        && Boolean(hotspot.targetSceneId || hotspot.targetLocationKey);
    });
    return matches.length === 1 ? matches[0].id : "";
  });
  if (targetIds.includes("") || new Set(targetIds).size !== snapshot.destinations.length
    || targetIds.length !== snapshot.destinations.length) {
    throw new Error("连接已变化，旧版本的入口不再匹配，不能直接换回。");
  }
  return changeVersion(current, snapshot, image, structuredClone(image.creatorSavedNavigation));
}
