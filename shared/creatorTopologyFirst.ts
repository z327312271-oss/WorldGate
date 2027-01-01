import type { ScenarioMapPortalBlueprint, ScenarioMapRegion, ScenarioPresetLocation } from "../src/types/game";
import { regionParentIds } from "./regionEntrances";

export const PROGRAM_TOPOLOGY = "program-topology-v1";
export const BALANCED_TOPOLOGY = "program-topology-v2";
export const CREATOR_REGION_SCENE_COUNT_MIN = 5;
export const CREATOR_REGION_SCENE_COUNT_MAX = 9;
export const CREATOR_SCENE_COUNT_CONTRACT = "llm-5-9";
export const isProgramTopology = (version: unknown) =>
  version === PROGRAM_TOPOLOGY || version === BALANCED_TOPOLOGY;

export interface CreatorTopologyDraft {
  version: 1 | 2;
  seed: string;
  regionKey: string;
  locations: ScenarioPresetLocation[];
  mapPortals: ScenarioMapPortalBlueprint[];
  sceneCountContract?: typeof CREATOR_SCENE_COUNT_CONTRACT;
}

export function creatorTopologyRegionKey(regions: ScenarioMapRegion[], version: 1 | 2 = 1) {
  const includesPlannedCounts = version === 2
    && regions.some(region => region.plannedLocationCount !== undefined);
  return JSON.stringify(regions.map(region => [
    region.id, region.mapSpaceId || "", region.parentRegionId || "",
    [...(region.connectedRegionIds || [])].sort(),
    ...(version === 2 ? [region.description, region.sceneFunctions, region.plannedSceneNames] : []),
    ...(includesPlannedCounts ? [region.plannedLocationCount] : []),
    ...(regionParentIds(region).length > 1 ? [regionParentIds(region).slice().sort()] : []),
  ]));
}

export function assertTopologyMatches(draft: CreatorTopologyDraft, regions: ScenarioMapRegion[]) {
  const currentKey = creatorTopologyRegionKey(regions, draft.version);
  const includesPlannedCounts = draft.version === 2
    && regions.some(region => region.plannedLocationCount !== undefined);
  // v2 drafts created before the LLM-owned count contract did not include the
  // count in their key. Accept those unchanged legacy drafts so existing
  // saved work can still resume; new drafts include the count because it
  // determines the fixed slot structure.
  const legacyV2Key = draft.version === 2
    ? JSON.stringify(regions.map(region => [
      region.id, region.mapSpaceId || "", region.parentRegionId || "",
      [...(region.connectedRegionIds || [])].sort(),
      region.description, region.sceneFunctions, region.plannedSceneNames,
      ...(regionParentIds(region).length > 1 ? [regionParentIds(region).slice().sort()] : []),
    ]))
    : "";
  // Some v2 drafts were persisted while the planned scene count was still
  // serialized before the descriptive fields. Accept that exact legacy shape
  // so saved topology can resume without weakening the region identity check.
  const legacyV2PreCountKey = draft.version === 2
    ? JSON.stringify(regions.map(region => [
      region.id, region.mapSpaceId || "", region.parentRegionId || "",
      [...(region.connectedRegionIds || [])].sort(),
      ...(includesPlannedCounts ? [region.plannedLocationCount] : []),
      region.description, region.sceneFunctions, region.plannedSceneNames,
      ...(regionParentIds(region).length > 1 ? [regionParentIds(region).slice().sort()] : []),
    ]))
    : "";
  if (![1, 2].includes(draft.version)
    || draft.regionKey !== currentKey && draft.regionKey !== legacyV2Key
      && draft.regionKey !== legacyV2PreCountKey) {
    throw new Error("区域关系已改变，原空白结构不能继续使用；已生成内容保留，请重新设计场景。");
  }
}
