import { getCharacterAssignmentIssues } from "../creatorAssignmentIssues";
import { creatorPatchLinkProblem } from "./creatorPatchLinks";
import type { Scenario, ScenarioCharacterRosterEntry, ScenarioMapRegion, ScenarioPresetLocation, SceneImageVariant, SceneSnapshot } from "../../types/game";
import { normalizeCharacterPortraitLibraryTarget } from "../../../shared/characterPortraitLibrary";
import { isCompleteCharacterDossier } from "../characterDossiers";
import { creatorCharacterActionInputSignature } from "./characters";
import { mergeWorldExtensionsForCreatorOpenings } from "./maps";
import { type CreatorRegionReadiness, getSceneImage, mergeExistingOpeningCharacters } from "./openingUtils";
import { creatorSceneImageMatchesConnections, indexCreatorDestinations } from "./sceneConnections";

// A review is scoped to one editor snapshot. Never retain it across edits or saves.
function indexScenes(scenario: Scenario) {
  const sceneByLocationId = new Map<string, SceneSnapshot>();
  for (const opening of scenario.openingScenes || []) {
    for (const scene of [opening.scene, ...(opening.scenes || [])]) {
      // A repeated batch replaces the old result even when its image failed.
      sceneByLocationId.set(String(scene.state?.flags?.presetLocationId || ""), scene);
    }
  }
  const byRegion = new Map<string, ScenarioPresetLocation[]>();
  for (const location of scenario.presetLocations || []) {
    if (location.regionId === undefined) continue;
    const group = byRegion.get(location.regionId);
    if (group) group.push(location);
    else byRegion.set(location.regionId, [location]);
  }
  const regionById = new Map<string, ScenarioMapRegion>();
  for (const region of scenario.mapRegions || []) {
    if (!regionById.has(region.id)) regionById.set(region.id, region);
  }
  return { scenario, sceneByLocationId, byRegion, regionById };
}

type Assignment = { entry: ScenarioCharacterRosterEntry; locationId: string };

function indexAssignments({ scenario, byRegion }: ReturnType<typeof indexScenes>) {
  const assignments = new Map<string, Assignment[]>();
  const roster = scenario.creativeBrief?.characterRoster;
  if (!roster?.length) return assignments;
  // Imported drafts can repeat a location ID, even across regions.
  const regionsByLocation = new Map<string, Set<string>>();
  for (const [regionId, locations] of byRegion) {
    for (const { id } of locations) {
      const regions = regionsByLocation.get(id);
      if (regions) regions.add(regionId);
      else regionsByLocation.set(id, new Set([regionId]));
    }
  }
  for (const entry of roster) {
    const visits = new Set([entry.primaryLocationId, ...(entry.frequentLocationIds || [])]);
    for (const visit of visits) {
      if (!visit) continue;
      const locationId = String(visit);
      for (const regionId of regionsByLocation.get(locationId) || []) {
        const group = assignments.get(regionId);
        if (group) group.push({ entry, locationId });
        else assignments.set(regionId, [{ entry, locationId }]);
      }
    }
  }
  return assignments;
}

function indexWorld(scenario: Scenario) {
  const scenes = indexScenes(scenario);
  const extensions = mergeWorldExtensionsForCreatorOpenings(scenario);
  const illustratedRegionIds = new Set((extensions.illustratedRegionMaps || [])
    .filter(tile => tile.imageUrl).map(tile => tile.regionId));
  const pendingLocations = new Set(scenario.creativeBrief?.worldEditPendingVisuals?.locationIds || []);
  const characters = Object.values(mergeExistingOpeningCharacters(scenario));
  const destinations = indexCreatorDestinations(scenario);
  // The badge and preview warning check the same active image. Key by the
  // location object because imported regions may reuse a location id.
  const freshness = new Map<ScenarioPresetLocation, boolean>();
  function imageIsCurrent(location: ScenarioPresetLocation, image: SceneImageVariant, scene: SceneSnapshot) {
    const current = freshness.get(location);
    if (current !== undefined) return current;
    const matches = creatorSceneImageMatchesConnections(image, destinations(location), location.imagePromptHint, scene.imageVariants);
    freshness.set(location, matches);
    return matches;
  }
  let assignments: Map<string, Assignment[]> | undefined;
  function regionAssignments(regionId: string) {
    assignments ??= indexAssignments(scenes);
    return assignments.get(regionId) || [];
  }
  return { ...scenes, extensions, illustratedRegionIds, pendingLocations, characters, imageIsCurrent, regionAssignments };
}

type Review = ReturnType<typeof indexWorld>;

function assessRegion(review: Review, regionId: string): CreatorRegionReadiness {
  const { scenario, sceneByLocationId, characters, pendingLocations, illustratedRegionIds } = review;
  const locations = review.byRegion.get(regionId) || [];
  const assignments = review.regionAssignments(regionId);
  const generatedCharacterStateCount = assignments.filter(({ entry, locationId }) => {
    const scene = sceneByLocationId.get(locationId);
    if (!scene) return false;
    const edit = scenario.creativeBrief?.creatorCharacterActionEditsByLocationId?.[locationId];
    if (edit && (edit.pendingVisual || scene.state?.flags?.creatorCharacterActionRevision !== edit.revision
      || edit.inputSignature !== creatorCharacterActionInputSignature(scenario, locationId, edit))) return false;
    const name = entry.name.trim().toLocaleLowerCase();
    return (scene.hotspots || []).some((hotspot) =>
      hotspot.type === "visual_patch" &&
      Boolean(hotspot.characterStateId) &&
      !creatorPatchLinkProblem(scene, hotspot) &&
      (hotspot.characterId === entry.id ||
        String(hotspot.characterName || hotspot.entityName || "").trim().toLocaleLowerCase() === name),
    );
  }).length;
  const assignedCharacters = new Map(
    assignments.map(({ entry }) => [entry.id, entry]),
  );
  const scheduledCharacterCount = Array.from(assignedCharacters.values()).filter((entry) => {
    const identity = entry.name.trim().toLocaleLowerCase();
    const character = characters.find((candidate) =>
      candidate.id === entry.id ||
      candidate.profileId === entry.id ||
      candidate.name.trim().toLocaleLowerCase() === identity,
    );
    if (!character?.schedule?.actions.length) return false;
    const expectedSceneIds = assignments
      .filter((assignment) => assignment.entry.id === entry.id)
      .map((assignment) => sceneByLocationId.get(assignment.locationId)?.id)
      .filter(Boolean);
    return expectedSceneIds.every((sceneId) =>
      character.schedule?.actions.some((action) => action.sceneId === sceneId),
    );
  }).length;
  const textEditPending = scenario.creativeBrief?.worldEditPendingVisuals?.regionIds.includes(regionId);
  const sceneEditPending = locations.some(location => pendingLocations.has(location.id));
  const illustratedMapReady = !textEditPending && illustratedRegionIds.has(regionId);
  const staleSceneCount = locations.filter((location) => {
    const scene = sceneByLocationId.get(location.id);
    const image = scene ? getSceneImage(scene) : null;
    return Boolean(image && !review.imageIsCurrent(location, image, scene));
  }).length;
  const sceneCount = locations.filter((location) => {
    const scene = sceneByLocationId.get(location.id);
    const image = scene && getSceneImage(scene);
    return Boolean(image?.url && !image.error);
  }).length;
  const sceneReady = locations.length > 0
    && sceneCount === locations.length
    && staleSceneCount === 0 && !sceneEditPending;
  const missing = [
    !sceneReady ? `场景 ${sceneCount}/${locations.length}` : "",
    textEditPending || sceneEditPending ? "文字方案修改后的美术更新" : "",
    staleSceneCount > 0 ? `旧连接全景 ${staleSceneCount}` : "",
    generatedCharacterStateCount < assignments.length
      ? `人物贴片 ${generatedCharacterStateCount}/${assignments.length}`
      : "",
    scheduledCharacterCount < assignedCharacters.size
      ? `人物作息 ${scheduledCharacterCount}/${assignedCharacters.size}`
      : "",
    !illustratedMapReady ? "区域地图" : "",
  ].filter(Boolean);
  return {
    regionId,
    sceneCount,
    targetSceneCount: locations.length,
    sceneReady,
    requiredCharacterStateCount: assignments.length,
    generatedCharacterStateCount,
    requiredScheduledCharacterCount: assignedCharacters.size,
    scheduledCharacterCount,
    illustratedMapReady,
    complete: sceneReady && missing.length === 0,
    missing,
  };
}

function routeIssues({ scenario, sceneByLocationId }: Review) {
  const locations = scenario.presetLocations || [];
  // Legacy route diagnostics used the first declaration for duplicate IDs.
  const firstById = new Map<string, ScenarioPresetLocation>();
  for (const location of locations) if (!firstById.has(location.id)) firstById.set(location.id, location);
  const issues: string[] = [];
  const routePairs = new Set<string>();
  const addPair = (left: string, right: string) => {
    if (left && right && left !== right) routePairs.add([left, right].sort().join("::"));
  };
  locations.forEach((location) =>
    (location.connections || []).forEach((targetId) => addPair(location.id, targetId)),
  );
  (scenario.mapPortals || []).forEach((portal) =>
    addPair(portal.sourceLocationId, portal.targetLocationId),
  );
  routePairs.forEach((pair) => {
    const [leftId, rightId] = pair.split("::");
    const left = firstById.get(leftId);
    const right = firstById.get(rightId);
    const leftScene = sceneByLocationId.get(leftId);
    const rightScene = sceneByLocationId.get(rightId);
    if (!left || !right || !leftScene || !rightScene) {
      issues.push(`路线${left?.name || leftId}与${right?.name || rightId}缺少真实场景`);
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

  return issues;
}

function sceneIssues(review: Review, routes: string[]) {
  const { scenario, illustratedRegionIds, sceneByLocationId } = review;
  const issues: string[] = [];
  const editedRegionIds = scenario.creativeBrief?.worldEditPendingVisuals?.regionIds || [];
  const editedRegions = (scenario.mapRegions || []).filter(region =>
    editedRegionIds.includes(region.id) || review.byRegion.get(region.id)?.some(location => review.pendingLocations.has(location.id)));
  if (editedRegions.length) issues.push(`文字方案已修改，待更新美术：${editedRegions.map(region => region.name).join("、")}`);
  const regions = scenario.mapRegions || [];
  const locations = scenario.presetLocations || [];
  if (!regions.length) issues.push("还没有区域");
  if (!locations.length) issues.push("还没有具体地点");
  for (const region of regions) {
    const regionLocations = review.byRegion.get(region.id) || [];
    if (!regionLocations.length) {
      issues.push(`${region.name}还没有具体地点`);
      continue;
    }
    for (const location of regionLocations) {
      const scene = sceneByLocationId.get(location.id);
      const image = scene
        ? (scene.imageVariants || []).find((candidate) => candidate.id === scene.activeImageId)
          || (scene.imageVariants || []).at(-1)
        : null;
      if (!image?.url || image.error) issues.push(`${location.name}还没有可预览的全景`);
      else if (!review.imageIsCurrent(location, image, scene)) {
        issues.push(`${location.name}的全景仍按旧地点连接绘制，需要重新生成`);
      }
    }
    if (!illustratedRegionIds.has(region.id)) issues.push(`${region.name}还没有区域绘卷`);
  }

  return issues.concat(routes);
}

function playableIssues(scenario: Scenario, readinessById: Map<string, CreatorRegionReadiness>, routes: string[]) {
  const issues: string[] = [];
  const regions = scenario.mapRegions || [];
  const locations = scenario.presetLocations || [];
  if (!regions.length) issues.push("还没有区域");
  if (!locations.length) issues.push("还没有具体地点");
  regions.forEach((region) => {
    const readiness = readinessById.get(region.id)!;
    if (!readiness.complete) issues.push(`${region.name}还缺${readiness.missing.join("、")}`);
  });

  // Keep partial/legacy scene previews independent of final roster acceptance.
  if (scenario.creativeBrief?.characterPlanningVersion) issues.push(...getCharacterAssignmentIssues(scenario));
  for (const issue of routes) issues.push(issue);
  const profiles = scenario.characterProfiles || [];
  const roster = scenario.creativeBrief?.characterRoster || [];
  if (!roster.length) issues.push("还没有人物名单");
  roster.forEach((entry) => {
    const profile = profiles.find((candidate) =>
      candidate.id === entry.id ||
      candidate.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase(),
    );
    if (!profile || !isCompleteCharacterDossier(profile)) {
      issues.push(`${entry.name}的人物档案不完整`);
      return;
    }
    const referenceId = profile.artProfile?.selectedReferenceId || profile.referenceImages?.[0]?.id;
    if (!referenceId) {
      issues.push(`${entry.name}还没有当前人设图`);
      return;
    }
    const targetCount = normalizeCharacterPortraitLibraryTarget(profile.portraitVariantTargetCount);
    const portraitCount = (profile.portraitVariants || []).filter((variant) =>
      !variant.sourceReferenceImageId || variant.sourceReferenceImageId === referenceId,
    ).length;
    if (portraitCount < targetCount) issues.push(`${entry.name}的立绘为${portraitCount}/${targetCount}`);
  });

  return Array.from(new Set(issues));
}

function panoramaIssues(index: ReturnType<typeof indexScenes>, regionId: string, locationId?: string) {
  const { regionById, sceneByLocationId } = index;
  const region = regionById.get(regionId);
  if (!region) return ["区域不存在"];
  const group = index.byRegion.get(regionId) || [];
  const locations = locationId ? group.filter(location => location.id === locationId) : group;
  if (!locations.length) return [locationId ? "该地点不在当前区域" : `${region.name}还没有具体地点`];
  return Array.from(new Set(locations.flatMap((location) => {
    const scene = sceneByLocationId.get(location.id);
    const image = scene
      ? (scene.imageVariants || []).find((candidate) => candidate.id === scene.activeImageId)
        || (scene.imageVariants || []).at(-1)
      : null;
    return !image?.url || image.error
      ? [`${location.name}还没有可预览的全景`]
      : [];
  })));
}

function assessRegions(review: Review) {
  return new Map((review.scenario.mapRegions || []).map(region => [region.id, assessRegion(review, region.id)]));
}

/** Compute the editor badges, preview warnings and play gate together, once per snapshot. */
export function inspectCreatorWorld(scenario: Scenario, editorRegions = scenario.mapRegions || []) {
  const review = indexWorld(scenario);
  const routes = routeIssues(review);
  const readiness = assessRegions(review);
  const panorama = new Map<string, string[]>();
  for (const { id } of editorRegions) {
    if (!readiness.has(id)) readiness.set(id, assessRegion(review, id));
    panorama.set(id, panoramaIssues(review, id));
  }
  return {
    readiness, panorama, extensions: review.extensions,
    playableIssues: playableIssues(scenario, readiness, routes),
    sceneIssues: sceneIssues(review, routes),
  };
}

export function assessCreatorRegionReadiness(scenario: Scenario, regionId: string) {
  return assessRegion(indexWorld(scenario), regionId);
}

export function validateCreatorPlayableScenario(scenario: Scenario) {
  const review = indexWorld(scenario);
  return playableIssues(scenario, assessRegions(review), routeIssues(review));
}

export function validateCreatorScenePreview(scenario: Scenario) {
  const review = indexWorld(scenario);
  return sceneIssues(review, routeIssues(review));
}

export function validateCreatorRegionPanoramaPreview(scenario: Scenario, regionId: string, locationId?: string) {
  return panoramaIssues(indexScenes(scenario), regionId, locationId);
}
