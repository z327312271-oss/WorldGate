import { creatorPatchLinkProblem } from "./openingWorld/creatorPatchLinks";
import type { Scenario } from "../types/game";
import { getCharacterAssignmentIssues } from "./creatorAssignmentIssues";
import { normalizeCharacterPortraitLibraryTarget } from "../../shared/characterPortraitLibrary";
import { validateCreatorLocationGraph } from "./creatorWorldPlan";
import {
  buildCreatorCharacterStatesByLocationId,
  getCreatorCharacterStateCoverage,
  validateCreatorPlayableScenario,
  validateCreatorScenePreview,
} from "./openingWorldBuilder";

export function creatorCharacterAssignmentsReady(scenario: Scenario): boolean {
  return getCharacterAssignmentIssues(scenario).length === 0;
}

// Check stored image sources without fetching assets or depending on window.location.
export function hasCreatorImageUrl(value: string | undefined): boolean {
  const source = value?.trim();
  if (!source || source.startsWith("#") || source.startsWith("?")) return false;
  try {
    const url = new URL(source, "http://creator.invalid/");
    return ["http:", "https:", "blob:"].includes(url.protocol)
      || (url.protocol === "data:" && /^data:image\/[^,]+,.+/s.test(source));
  } catch {
    return false;
  }
}

export function getCreatorBuildIssues(scenario: Scenario): string[] {
  const locations = scenario.presetLocations || [];
  const issues = [
    ...(scenario.creativeBrief?.worldDesign && scenario.creativeBrief.worldDesign.phase !== "complete"
      ? ["世界方案尚未完成最终连接确认"] : []),
    ...validateCreatorScenePreview(scenario),
    ...validateCreatorPlayableScenario(scenario),
    ...validateCreatorLocationGraph(scenario.mapRegions || [], locations, scenario.mapPortals || []),
    // Versioned rosters are checked by validateCreatorPlayableScenario too.
    ...(!scenario.creativeBrief?.characterPlanningVersion ? getCharacterAssignmentIssues(scenario) : []),
  ];
  const profiles = scenario.characterProfiles || [];
  for (const entry of scenario.creativeBrief?.characterRoster || []) {
    const profile = profiles.find((candidate) => candidate.id === entry.id)
      || profiles.find((candidate) => candidate.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase());
    if (!profile) {
      issues.push(`${entry.name}缺少名单对应的人物档案`);
      continue;
    }
    const references = profile.referenceImages || [];
    const referenceId = profile.artProfile?.selectedReferenceId || references[0]?.id;
    const reference = references.find((candidate) => candidate.id === referenceId);
    if (!referenceId || !reference || !hasCreatorImageUrl(reference.image)) {
      issues.push(`${entry.name}的当前人设图缺少有效图片 URL`);
      continue;
    }
    const target = normalizeCharacterPortraitLibraryTarget(profile.portraitVariantTargetCount);
    const variants = (profile.portraitVariants || []).filter((variant) =>
      variant.id?.trim() && hasCreatorImageUrl(variant.image) &&
      (variant.sourceReferenceImageId
        ? variant.sourceReferenceImageId === referenceId
        : referenceId === references[0]?.id),
    );
    const count = new Set(variants.map((variant) => variant.id)).size;
    if (count < target) issues.push(`${entry.name}当前人设的有效差分为 ${count}/${target}`);
  }
  const scenes = (scenario.openingScenes || []).flatMap((opening) => [
    opening.scene, ...(opening.scenes || []),
  ]);
  const sceneByLocationId = new Map(
    scenes.map((scene) => [String(scene.state?.flags?.presetLocationId || ""), scene]),
  );
  const statesByLocationId = buildCreatorCharacterStatesByLocationId(scenario, locations);
  for (const [locationId, requiredStates] of Object.entries(statesByLocationId)) {
    const scene = sceneByLocationId.get(locationId);
    if (scene) {
      for (const hotspot of scene.hotspots || []) {
        const problem = creatorPatchLinkProblem(scene, hotspot);
        if (problem) issues.push(`${scene.title}的${hotspot.characterName || "人物"}：${problem}，请先核对原入景记录`);
      }
    }
    const coverage = getCreatorCharacterStateCoverage(scene && {
      ...scene,
      hotspots: (scene.hotspots || []).filter((hotspot) =>
        hotspot.type !== "visual_patch" || hasCreatorImageUrl(hotspot.patchImageUrl),
      ),
    }, requiredStates);
    if (!coverage.complete) {
      const name = locations.find((location) => location.id === locationId)?.name || locationId;
      issues.push(`${name}的人物入景未完成：${coverage.missingStates.map((state) => state.characterName).join("、")}`);
    }
  }
  return [...new Set(issues)];
}
