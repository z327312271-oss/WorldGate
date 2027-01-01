import type { Scenario } from "../src/types/game";
import { MAX_WORLD_REGION_COUNT } from "../src/lib/creativeWorldSize";
import type { RegionResearchResult } from "./creatorRegionResearch";

export type CreatorRegionPlanReview = {
  createdAt: number;
  status: "needs_review" | "sources_recorded";
  sources: Array<{ title: string; url: string }>;
  evidence: Array<{
    regionId: string;
    basis: "source" | "user" | "design" | "unverified";
    sourceUrls: string[];
    supportedFields: Array<"identity" | "visualGuide" | "connections">;
    uncertainties: string[];
    note: string;
  }>;
  notes: string[];
  // Keep IDs as values so generic archive/dirty-check key rules cannot consume them.
  scenePlanningNotes?: Array<{ regionId: string; notes: string[] }>;
};

export type CreatorRegionCatalog = {
  version: 1;
  inputHash: string;
  createdAt: number;
  completedAt?: number;
  regions: Array<{
    id: string; name: string; mapSpaceId: string; scope: string;
    plannedLocationCount?: number;
    sceneFunctions?: string[];
    plannedSceneNames?: string[];
  }>;
  locations?: Array<{ id: string; name: string; regionId: string; description: string }>;
  mapSpaces: Array<{
    id: string;
    name: string;
    kind: "surface" | "underground" | "upper" | "interior" | "special";
    parentSpaceId?: string;
    parentRelation?: "above" | "below" | "inside" | "outside" | "special";
  }>;
  review: CreatorRegionPlanReview;
  usedWebSearch: boolean;
  searchStatus: string;
  mapDraft?: CreatorRegionMapDraft;
};

export type CreatorRegionMapDraft = {
  version: 1;
  signature: string;
  createdAt: number;
  regions: Array<{ id: string; visualGuide: string; gridX: number; gridY: number }>;
  links: string[][];
  notes: string[];
  error: string;
};

export function completedCreatorRegionResearch(value: unknown): RegionResearchResult | undefined {
  const candidate = value as { completedResult?: unknown } | Partial<RegionResearchResult> | undefined;
  const result = (
    candidate && typeof candidate === "object" && "completedResult" in candidate
      ? candidate.completedResult
      : candidate
  ) as Partial<RegionResearchResult> | undefined;
  if (
    !result
    || typeof result.text !== "string"
    || !result.text.trim()
    || result.usedWebSearch !== true
    || result.searchStatus !== "completed"
    || !Array.isArray(result.sources)
    || result.sources.length === 0
  ) {
    return undefined;
  }
  const sources = result.sources
      .filter((source): source is { title: string; url: string } =>
        Boolean(source)
        && typeof source.title === "string"
        && typeof source.url === "string"
        && /^https?:\/\//i.test(source.url),
      )
      .slice(0, 100);
  if (!sources.length) return undefined;
  return {
    text: result.text,
    sources,
    usedWebSearch: true,
    searchStatus: "completed",
    searchCalls: Array.isArray(result.searchCalls) ? result.searchCalls.slice(-24) : [],
  };
}

export async function creatorRegionMapDraftSignature(
  catalog: CreatorRegionCatalog,
  draft: Omit<CreatorRegionMapDraft, "signature">,
) {
  const key = JSON.stringify([
    catalog.inputHash, catalog.regions, catalog.mapSpaces, catalog.locations,
    draft.version, draft.createdAt, draft.regions, draft.links, draft.notes, draft.error,
  ]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

// Only planning inputs participate. Credentials, old research and checkpoints do not.
export function creatorRegionPlanInputKey(input: Record<string, any>) {
  return JSON.stringify([
    4, input.jointScenePlanning === true, input.connectionPlanningVersion || "", input.title || "", input.description || "", input.creatorBrief || "", input.creatorWish || "",
    input.worldOverview || "", input.worldSourceMode || "unspecified", input.worldSourceName || "",
    input.scenarioPrompt || "", input.scenarioLocationDesignGuide || "",
    input.worldSpaceStructure || "", input.worldCharacterStructure || "",
    getCreatorRegionCountTarget(input), input.regionLocationCountMin ?? null, input.regionLocationCountMax ?? null,
    (input.currentRegions || []).map((region: any) => [
      region.id, region.name, region.description, region.visualGuide, region.mapSpaceId,
      region.gridX, region.gridY, region.connectedRegionIds, region.parentRegionId,
      ...(region.parentRegionIds?.length ? [region.parentRegionIds] : []),
      region.plannedLocationCount, region.sceneFunctions, region.plannedSceneNames,
    ]),
    (input.currentMapSpaces || []).map((space: any) => [
      space.id, space.name, space.kind, space.parentSpaceId, space.parentRelation, space.parentLocationId,
    ]),
    (input.currentLocations || []).map((location: any) => [
      location.id, location.name, location.regionId,
      ...(input.jointScenePlanning === true ? [location.description] : []),
    ]),
  ]);
}

export function readPlannedSceneNames(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > 120
    || value.some(name => typeof name !== "string" || !name.trim() || name.length > 80)) {
    throw new Error("拟定场景名单须为1至120个简短名称，每个名称最多80字。");
  }
  return [...new Set(value.map(name => name.trim()))];
}

export async function creatorRegionPlanInputHash(input: Record<string, any>) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(creatorRegionPlanInputKey(input)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function creatorSceneConnectionInputKey(input: Record<string, any>) {
  return JSON.stringify([
    input.connectionPlanningVersion || "three-exits-20260918", input.reconnectOnly === true,
    input.title, input.scenarioPrompt, input.scenarioLocationDesignGuide, input.creatorBrief,
    input.currentRegions, input.currentLocations, input.currentMapSpaces, input.lockedSceneLinks,
    input.regionalScenePlanning === true, input.currentMapPortals,
    input.creatorWish || "", input.regionPlanningNotes || [], input.regionPlanningNotesByRegion || {},
  ]);
}

export function getCreatorRegionCountTarget(input: {
  regionCountTarget?: unknown;
  regionCount?: unknown;
}): number | null {
  // Only legacy API callers use regionCount as a target. Saved recommendations
  // are deliberately excluded by buildCreatorRegionPlanInput below.
  const value = Object.prototype.hasOwnProperty.call(input, "regionCountTarget")
    ? input.regionCountTarget
    : input.regionCount;
  if (value == null || typeof value === "string" && !value.trim()) return null;
  const count = Number(value);
  if ((typeof value !== "number" && typeof value !== "string")
    || typeof value === "string" && !/^\d+$/.test(value.trim())
    || !Number.isInteger(count) || count < 1 || count > MAX_WORLD_REGION_COUNT) {
    throw new Error(`区域数量请输入1至${MAX_WORLD_REGION_COUNT}的整数，或留空自动规划。`);
  }
  return count;
}

export function buildCreatorRegionPlanInput(scenario: Scenario, creatorBrief = "") {
  return {
    jointScenePlanning: false,
    allowWebSearch: scenario.creativeBrief?.allowWebSearch,
    title: scenario.title,
    description: scenario.description,
    creatorBrief,
    creatorWish: scenario.creativeBrief?.wish,
    worldOverview: scenario.creativeBrief?.planText,
    worldSourceMode: scenario.creativeBrief?.worldSourceMode,
    worldSourceName: scenario.creativeBrief?.worldSourceName,
    regionResearch: completedCreatorRegionResearch(
      scenario.creativeBrief?.worldResearchCheckpoint,
    ),
    // Not part of the plan input key: scene prompts read their own region's entries.
    creatorKnowledge: scenario.creativeBrief?.creatorKnowledge,
    currentLocations: scenario.presetLocations || [],
    currentRegions: scenario.mapRegions || [],
    currentMapSpaces: scenario.mapSpaces || [],
    scenarioPrompt: scenario.systemPrompt,
    scenarioLocationDesignGuide: scenario.locationDesignGuide,
    worldSpaceStructure: scenario.creativeBrief?.worldSpaceStructure,
    worldCharacterStructure: scenario.creativeBrief?.worldCharacterStructure,
    connectionPlanningVersion: scenario.creativeBrief?.connectionPlanningVersion,
    regionCountTarget: getCreatorRegionCountTarget({
      regionCountTarget: scenario.creativeBrief?.regionCountTarget,
    }),
    regionLocationCountMin: scenario.creativeBrief?.regionLocationCountMin,
    regionLocationCountMax: scenario.creativeBrief?.regionLocationCountMax,
  };
}

export function requiresCreatorRegionSearch(input: {
  allowWebSearch?: boolean;
  worldSourceMode?: string;
  currentRegions?: unknown[];
}) {
  if (input.allowWebSearch === false) return false;
  // A full fan-work replan can add new facts. Unclassified new worlds need source discovery.
  return input.worldSourceMode === "fanwork"
    || input.worldSourceMode !== "original" && !(input.currentRegions?.length);
}
