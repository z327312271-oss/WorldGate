import type { Scenario, ScenarioCharacterRosterEntry } from "../src/types/game";
import { buildCreatorRegionPlanInput, creatorRegionPlanInputKey } from "./creatorRegionPlan";

export type JointSceneOutline = {
  id: string;
  name: string;
  description: string;
  reason: string;
  access: "public" | "functional" | "private" | "vertical";
  basis: "source" | "design" | "uncertain";
};

export type JointPlaceOutline = {
  regions: Array<{
    id: string;
    name: string;
    mapSpaceId: string;
    scope: string;
    reason: string;
    scenes: JointSceneOutline[];
  }>;
  mapSpaces: import("./creatorRegionPlan").CreatorRegionCatalog["mapSpaces"];
  notes: string[];
  openQuestions?: string[];
};

export type JointCharacterOutline = {
  id: string;
  name: string;
  role: string;
  reason: string;
  relationships: string[];
  placeNeeds: string[];
  basis: "source" | "design" | "uncertain";
  locationIds?: string[];
};

export type JointWorldPlan = JointPlaceOutline & {
  characters: JointCharacterOutline[];
  changes: string[];
};

export type JointPlanningDraft = {
  version: 1;
  inputHash: string;
  research?: {
    text: string;
    sources: Array<{ title: string; url: string }>;
    usedWebSearch: boolean;
    searchStatus: string;
  };
  places?: JointPlaceOutline;
  characters?: JointCharacterOutline[];
  result?: JointWorldPlan;
};

export type JointPlanningEvent =
  | { type: "heartbeat" }
  | { type: "progress"; message: string }
  | { type: "checkpoint"; draft: JointPlanningDraft }
  | { type: "result"; draft: JointPlanningDraft; regionCatalog: import("./creatorRegionPlan").CreatorRegionCatalog }
  | { type: "error"; error: string };

export function buildJointPlanningInput(scenario: Scenario, creatorBrief = "") {
  return {
    ...buildCreatorRegionPlanInput(scenario, creatorBrief),
    characterInstruction: scenario.creativeBrief?.characterDesignInstruction || "",
  };
}

export function jointPlanningInputKey(input: Record<string, any>) {
  return JSON.stringify(["joint-world-v1", creatorRegionPlanInputKey(input), input.characterInstruction || ""]);
}

export function jointPlanRoster(plan: JointWorldPlan): ScenarioCharacterRosterEntry[] {
  const scenes = plan.regions.flatMap(region => region.scenes.map(scene => ({ ...scene, regionId: region.id })));
  return plan.characters.map(character => ({
    id: character.id,
    name: character.name,
    role: character.role,
    selectionReason: character.reason,
    supportingLocationIds: [...(character.locationIds || [])],
    sourceRegionIds: [...new Set(scenes.filter(scene => character.locationIds?.includes(scene.id)).map(scene => scene.regionId))],
    frequentLocationIds: [],
    frequentRegionIds: [],
    profileStatus: "planned",
  }));
}

export function jointPlanRegions(plan: JointWorldPlan): Scenario["mapRegions"] {
  const side = Math.max(1, Math.ceil(Math.sqrt(plan.regions.length)));
  return plan.regions.map((region, index) => ({
    id: region.id,
    name: region.name,
    description: region.scope,
    mapSpaceId: region.mapSpaceId,
    plannedSceneNames: region.scenes.map(scene => scene.name),
    plannedLocationCount: region.scenes.length,
    gridX: index % side,
    gridY: Math.floor(index / side),
    order: index,
  }));
}

export function jointRegionOutline(scenario: Scenario, regionId: string) {
  const plan = scenario.creativeBrief?.jointPlanningDraft?.result;
  const region = plan?.regions.find(item => item.id === regionId);
  if (!region || !plan) return undefined;
  const ids = new Set(region.scenes.map(scene => scene.id));
  return {
    scenes: region.scenes,
    characters: plan.characters.filter(character => character.locationIds?.some(id => ids.has(id))),
  };
}

export function assertJointSceneIdentities(
  actual: Array<{ id: string; name: string; regionId?: string }>,
  scenes: JointSceneOutline[],
  regionId: string,
) {
  const byId = new Map(actual.map(scene => [scene.id, scene]));
  if (actual.length !== scenes.length || byId.size !== actual.length
    || scenes.some(scene => {
      const generated = byId.get(scene.id);
      return !generated || generated.name !== scene.name || generated.regionId !== regionId;
    })) {
    throw new Error("场景展开改变了共同定稿的地点名单、编号或归属；未保存本区，也没有删除重要地点来通过连接。");
  }
}
