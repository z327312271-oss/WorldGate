import type { Scenario, ScenarioMapRegion, ScenarioMapSpaceBlueprint } from "../src/types/game";
import { validateConnectedPassages, type CreatorPassage } from "./creatorConnectedScenes";
import { validateCreatorWorldEditStructure } from "./creatorWorldEditValidation";
import { readPlannedSceneNames } from "./creatorRegionPlan";
import { regionParentIds, setRegionParentIds } from "./regionEntrances";

const ROOT_SPACE = "map_space_surface";
const shortText = (value: unknown, max: number) =>
  typeof value === "string" && Boolean(value.trim()) && value.length <= max;

/** Check the actual plan, not just its phase flag. No scene endpoints exist at this stage. */
export function assertCreatorRegionOnlyDraft(scenario: Scenario): void {
  if (scenario.creativeBrief?.creatorDraft !== true
    || scenario.creativeBrief.worldDesign?.planningMode !== "connected"
    || scenario.creativeBrief.worldDesign.phase !== "locations"
    || !Array.isArray(scenario.mapRegions) || !scenario.mapRegions.length
    || !Array.isArray(scenario.mapSpaces)
    || !Array.isArray(scenario.creativeBrief.worldDesignPassages)
    || scenario.presetLocations != null && (!Array.isArray(scenario.presetLocations) || scenario.presetLocations.length)
    || scenario.mapPortals != null && (!Array.isArray(scenario.mapPortals) || scenario.mapPortals.length)
    || scenario.openingScenes != null && (!Array.isArray(scenario.openingScenes) || scenario.openingScenes.length)
    || scenario.creativeBrief.regionCatalog?.locations?.length) {
    throw new Error("当前工程不是尚无具体场景的完整区域初稿，不能使用区域阶段编辑。");
  }
  const regions = scenario.mapRegions;
  const spaces = scenario.mapSpaces;
  const structuralIssues = validateCreatorWorldEditStructure({
    id: scenario.id, mapRegions: [], presetLocations: [], mapPortals: [],
    mapSpaces: [{ id: ROOT_SPACE, name: "地表", kind: "surface" }],
  } as Scenario, scenario, false);
  if (structuralIssues.length) throw new Error(structuralIssues.slice(0, 8).join("；"));
  let suggestedTotal = 0;
  for (const region of regions) {
    if (!shortText(region.name, 80) || !shortText(region.description, 700) || !shortText(region.visualGuide, 1200)
      || !Array.isArray(region.connectedRegionIds)
      || new Set(region.connectedRegionIds).size !== region.connectedRegionIds.length
      || Math.abs(region.gridX!) > 24 || Math.abs(region.gridY!) > 24) {
      throw new Error(`区域“${region.name || region.id}”的文字、布局或邻接关系无效。`);
    }
    if (region.plannedSceneNames !== undefined) {
      readPlannedSceneNames(region.plannedSceneNames);
    } else if (region.plannedLocationCount !== undefined || region.sceneFunctions !== undefined) {
      if (!Number.isInteger(region.plannedLocationCount) || region.plannedLocationCount! < 1
        || region.plannedLocationCount! > 120 || !Array.isArray(region.sceneFunctions)
        || !region.sceneFunctions.length || region.sceneFunctions.length > 12
        || region.sceneFunctions.some(value => !shortText(value, 120))) {
        throw new Error(`区域“${region.name}”的建议场景数量须为1至120整数，用途须为1至12项短文字。`);
      }
    }
    suggestedTotal += region.plannedLocationCount || 0;
  }
  if (suggestedTotal > 1500) throw new Error("建议场景总数超过1500，请缩小本次展开数量。");
  for (const space of spaces) {
    if (!shortText(space.name, 80) || space.parentLocationId
      || space.id !== ROOT_SPACE && (!["above", "below", "inside", "outside", "special"].includes(space.parentRelation || "")
        || !regions.some(region => region.mapSpaceId === space.id && regionParentIds(region).length))) {
      throw new Error(`空间“${space.name}”缺少有效区域级入口，或错误引用了尚未生成的场景。`);
    }
  }
  const passages = scenario.creativeBrief.worldDesignPassages;
  // Older drafts may contain misplaced roads; they still need the region editor
  // to repair them. Edits reject regressions; scene generation checks all roads.
  validateConnectedPassages(regions, passages, false);
  if (new Set(passages.map(p => p.id.toLowerCase())).size !== passages.length) {
    throw new Error("共同通路编号重复。");
  }
  const reachable = new Set([regions.find(region => region.mapSpaceId === ROOT_SPACE)?.id]);
  for (const current of reachable) {
    for (const passage of passages) {
      if (passage.sourceRegionId === current) reachable.add(passage.targetRegionId);
      if (passage.targetRegionId === current) reachable.add(passage.sourceRegionId);
    }
  }
  if (reachable.has(undefined) || reachable.size !== regions.length) {
    throw new Error(`区域图存在无法从主空间到达的区域：${regions.filter(region => !reachable.has(region.id)).map(region => region.name).join("、")}`);
  }
}

export function isCreatorRegionOnlyDraft(scenario: Scenario): boolean {
  try {
    assertCreatorRegionOnlyDraft(scenario);
    return true;
  } catch {
    return false;
  }
}

/** Derive the existing neighbor/parent contract from explicit passage edits, without inventing edges. */
export function syncCreatorRegionPassageRelations(
  regions: ScenarioMapRegion[], spaces: ScenarioMapSpaceBlueprint[], passages: CreatorPassage[],
) {
  const byId = new Map(regions.map(region => [region.id, region]));
  const neighbors = new Map(regions.map(region => [region.id, new Set<string>()]));
  const parents = new Map<string, string[]>();
  for (const passage of passages) {
    const a = byId.get(passage.sourceRegionId), b = byId.get(passage.targetRegionId);
    if (!a || !b || a === b) throw new Error("共同通路引用无效区域或连接自身。");
    if (a.mapSpaceId === b.mapSpaceId) {
      neighbors.get(a.id)!.add(b.id);
      neighbors.get(b.id)!.add(a.id);
    } else {
      const parent = spaces.find(space => space.id === b.mapSpaceId)?.parentSpaceId === a.mapSpaceId ? a
        : spaces.find(space => space.id === a.mapSpaceId)?.parentSpaceId === b.mapSpaceId ? b : undefined;
      if (!parent) throw new Error("区域通路只能连接直接父子空间，不可跳层或连接兄弟空间。");
      const child = parent === a ? b : a;
      parents.set(child.id, [...new Set([...(parents.get(child.id) || []), parent.id])]);
    }
  }
  for (const region of regions) {
    const adjacent = neighbors.get(region.id)!;
    if (region.connectedRegionIds?.length !== adjacent.size
      || region.connectedRegionIds.some(key => !adjacent.has(key))) {
      region.connectedRegionIds = [...adjacent];
    }
    setRegionParentIds(region, parents.get(region.id) || []);
  }
}
