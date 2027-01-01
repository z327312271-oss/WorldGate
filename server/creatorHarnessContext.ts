import { createHash } from "node:crypto";
import type { Scenario } from "../src/types/game";
import { buildCreatorRegionFillRequest, buildCreatorVisualBriefRequest, stringifyCreatorTextRequest } from "../shared/creatorTextRequests";
import { assertCreatorRegionRequest, groupCreatorRegions } from "../shared/creatorRegionRequests";
import { assertTopologyMatches, isProgramTopology } from "../shared/creatorTopologyFirst";
import { normalizeLocationImagePrompt } from "../shared/locationImagePrompt";
import { mergeCreatorResearch } from "../src/lib/creatorResearch";
import { mergeTopologyRegion, completeTopologyLocations } from "../src/lib/creatorRegionalScenePlanning";
import { validateCreatorLocationGraph } from "../src/lib/creatorWorldPlan";
import { prepareTopology } from "./creatorTopologyFirst";
import type { HarnessOutcome, HarnessRequest } from "./creatorHarness";

export type HarnessContextPlan = { id: string; version: 2; scenario: Scenario; regionBatches: string[][] };
export type HarnessContext = { revision: string; scenario: Scenario };
export const contextRevision = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const contextFor = (scenario: Scenario): HarnessContext => ({ revision: contextRevision(scenario), scenario });
const cleanText = <T>(value: T): T => JSON.parse(stringifyCreatorTextRequest(value));

export function contextTopology(scenario: Scenario) {
  const saved = scenario.creativeBrief?.worldDesignTopology;
  if (!saved || !isProgramTopology(scenario.creativeBrief?.connectionPlanningVersion)) {
    throw new Error("The shared-context experiment requires confirmed program topology.");
  }
  const regions = scenario.mapRegions || [];
  assertTopologyMatches(saved, regions);
  return prepareTopology(regions, saved.seed, scenario.mapSpaces || [], saved.version);
}

export function validateContextPlan(plan: HarnessContextPlan) {
  const s = plan.scenario;
  if (plan.version !== 2 || !s?.id || !s.creativeBrief?.wish?.trim() || !s.creativeBrief?.planText?.trim()
    || !Array.isArray(plan.regionBatches) || !plan.regionBatches.length || plan.regionBatches.length > 8) {
    throw new Error("Shared context requires an original wish, overview and 1-8 regional batches.");
  }
  if (s.creativeBrief.jointPlanningDraft) throw new Error("Retired joint planning is not migrated.");
  const seen = new Set<string>();
  for (const batch of plan.regionBatches) {
    assertCreatorRegionRequest(batch.map(id => ({ id })), s.mapRegions);
    for (const id of batch) {
      if (seen.has(id) || s.presetLocations?.some(p => p.regionId === id)) {
        throw new Error("Only missing regions are allowed; accepted scenes cannot be overwritten.");
      }
      seen.add(id);
    }
  }
  const draft = contextTopology(s);
  for (const region of s.mapRegions || []) {
    const existing = s.presetLocations?.filter(p => p.regionId === region.id) || [];
    const expected = draft.locations.filter(p => p.regionId === region.id);
    if (existing.length !== (seen.has(region.id) ? 0 : expected.length)) {
      throw new Error("Every missing region must belong to this task; partial regions cannot be overwritten.");
    }
  }
  const ids = new Set((s.presetLocations || []).map(p => p.id));
  if (ids.size !== (s.presetLocations || []).length) throw new Error("Duplicate existing scenes.");
  for (const place of s.presetLocations || []) {
    const slot = draft.locations.find(p => p.id === place.id && p.regionId === place.regionId);
    if (!slot || !place.name?.trim() || !place.description?.trim()
      || JSON.stringify([...(place.connections || [])].sort()) !== JSON.stringify(slot.connections.filter(id => ids.has(id)).sort())) {
      throw new Error("Existing scenes do not match the confirmed topology.");
    }
  }
}

function withResearch(request: HarnessRequest, scenario: Scenario): HarnessRequest {
  return cleanText({ ...request, body: { ...request.body, creatorResearch: {
    projectId: scenario.id, allowWebSearch: scenario.creativeBrief?.allowWebSearch !== false,
    worldSourceMode: scenario.creativeBrief?.worldSourceMode,
    worldSourceName: scenario.creativeBrief?.worldSourceName,
    records: scenario.creativeBrief?.researchRecords || [],
  } } });
}

export function fillContextRequest(plan: HarnessContextPlan, index: number): HarnessRequest {
  const targetRegions = plan.regionBatches[index].map(id => plan.scenario.mapRegions!.find(r => r.id === id)!);
  return withResearch({
    id: `fill-${index}`, path: "/api/expand-map-region-locations",
    body: buildCreatorRegionFillRequest({
      scenario: plan.scenario, targetRegion: targetRegions[0], targetRegions,
      creatorBrief: plan.scenario.creativeBrief?.regionPlanInstruction || "",
      automaticSceneCount: true, allowWebSearch: plan.scenario.creativeBrief?.allowWebSearch !== false,
    }),
  }, plan.scenario);
}

export function briefContextRequest(context: HarnessContext, regionIds: string[], index: number): HarnessRequest | null {
  const scenario = context.scenario;
  const targetRegions = regionIds.map(id => scenario.mapRegions!.find(r => r.id === id)!);
  const locations = (scenario.presetLocations || []).filter(p =>
    regionIds.includes(p.regionId!) && !String(p.imagePromptHint || "").trim());
  if (!locations.length) return null;
  return withResearch({
    id: `brief-${index}`, path: "/api/generate-location-visual-briefs",
    body: buildCreatorVisualBriefRequest({ scenario, targetRegion: targetRegions[0], targetRegions, locations }),
  }, scenario);
}

export const contextBriefBatches = (plan: HarnessContextPlan) => groupCreatorRegions(plan.scenario.mapRegions!.map(r => r.id));

function researchScenario(scenario: Scenario, outcomes: HarnessOutcome[]) {
  const records = new Map((scenario.creativeBrief?.researchRecords || []).map(r => [r.id, r]));
  for (const outcome of outcomes) {
    const report = outcome.body?.creatorResearch;
    if (!report) continue;
    if (report.projectId !== scenario.id) throw new Error("Research belongs to another project.");
    // Retain the full task ledger; the original middleware still selects its bounded prompt context.
    for (const raw of report.records || []) for (const record of mergeCreatorResearch([raw])) records.set(record.id, record);
  }
  return { ...scenario, creativeBrief: { ...scenario.creativeBrief,
    researchRecords: [...records.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
  } };
}

export function mergeContextScenes(plan: HarnessContextPlan, outcomes: Record<string, HarnessOutcome>): HarnessContext {
  const rows = plan.regionBatches.map((_, index) => outcomes[`fill-${index}`]);
  let scenario = researchScenario(plan.scenario, rows);
  const draft = contextTopology(scenario);
  let locations = scenario.presetLocations || [];
  for (const outcome of rows) {
    for (const id of outcome.acceptedRegionIds) {
      const additions = outcome.body.regionalResults.find((r: any) => r.regionId === id).locations;
      locations = mergeTopologyRegion(draft, locations, additions, id);
    }
  }
  if (rows.every(row => !row.issues.length)) {
    locations = completeTopologyLocations(draft, locations);
    const issues = validateCreatorLocationGraph(scenario.mapRegions || [], locations, draft.mapPortals);
    if (issues.length) throw new Error(issues.join("; "));
  }
  scenario = { ...scenario, presetLocations: locations, mapPortals: draft.mapPortals };
  return contextFor(scenario);
}

export function briefOutcome(request: HarnessRequest, reply: { status: number; body: any }): HarnessOutcome {
  const issues: string[] = [];
  const targets = new Set<string>(request.body.locations.map((p: any) => p.id));
  const seen = new Set<string>();
  const briefs: Array<{ id: string; imagePromptHint: string }> = [];
  if (reply.status !== 200 || !Array.isArray(reply.body?.briefs)
    || reply.body.failures !== undefined && !Array.isArray(reply.body.failures)) {
    return { ...reply, issues: ["Missing visual-brief response."], acceptedRegionIds: [] };
  }
  for (const raw of reply.body.briefs) {
    if (!targets.has(raw?.id) || seen.has(raw.id)) throw new Error("Duplicate/foreign visual brief; response was not applied.");
    seen.add(raw.id);
    const prompt = normalizeLocationImagePrompt(raw.imagePromptHint);
    if (!prompt) issues.push(`${raw.id}: empty visual brief`);
    else briefs.push({ id: raw.id, imagePromptHint: prompt });
  }
  for (const failure of reply.body.failures || []) {
    if (!targets.has(failure?.id) || seen.has(failure.id)) throw new Error("Duplicate/foreign failed visual brief.");
    seen.add(failure.id);
    issues.push(`${failure.id}: ${String(failure.error || "missing visual brief").slice(0, 500)}`);
  }
  for (const id of targets) if (!seen.has(id)) issues.push(`${id}: missing visual brief`);
  return { ...reply, body: { ...reply.body, briefs }, issues, acceptedRegionIds: [] };
}

export function mergeContextBriefs(context: HarnessContext, outcomes: Record<string, HarnessOutcome>) {
  const rows = Object.entries(outcomes).filter(([key]) => key.startsWith("brief-")).map(([, value]) => value);
  const scenario = researchScenario(context.scenario, rows);
  const byId = new Map(rows.flatMap(row => row.body?.briefs || []).map((brief: any) => [brief.id, brief.imagePromptHint]));
  return contextFor({ ...scenario, presetLocations: (scenario.presetLocations || []).map(p =>
    byId.has(p.id) ? { ...p, imagePromptHint: byId.get(p.id) as string } : p) });
}
