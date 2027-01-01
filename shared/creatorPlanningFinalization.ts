import { draftLayers, worldLayers } from "./worldLayers";
import { z } from "zod";
import type { Scenario, ScenarioCharacterRosterEntry } from "../src/types/game";
import type { CreatorPlanningSession } from "./creatorInterview";
import type { ConnectedRegionPlan } from "../server/creatorConnectedRegionPlan";
import { assembleConnectedWorld, type ConnectedRegionScenes } from "./creatorConnectedScenes";
import { creatorPlanningPlaces, isPlanningWrapper, parseCreatorPlanningDocument, planningPlaceOwner, planningPlaceSceneList, type PlanningBlock, type PlanningPlace } from "./creatorPlanningDocument";
import { PERSON_ROSTER_CHARACTER_PLANNING } from "./creatorCharacterPlanning";
import { collectCreatorRegionalSceneLinks, ensureSingleStartLocationForWizard } from "../src/lib/creatorRegionalScenePlanning";
import { deriveScenarioLocationFieldsFromBlueprint } from "../src/lib/presetLocationBlueprint";
import { MAX_WORLD_CHARACTER_COUNT } from "../src/lib/creativeWorldSize";

const name = z.string().trim().min(1).max(80);
export const creatorPlanningCatalogSchema = z.object({
  conflict: z.string().nullable(),
  regions: z.array(z.object({
    id: name, name, mapSpaceId: name, scope: z.string().trim().min(1).max(400),
    visualGuide: z.string().trim().min(1).max(1200),
    plannedSceneNames: z.array(name).min(1).max(120),
  })).min(1).max(99),
  mapSpaces: z.array(z.object({
    id: name, name, kind: z.enum(["surface", "underground", "upper", "interior", "special"]),
    parentSpaceId: name.nullable(), parentRelation: z.enum(["above", "below", "inside", "outside", "special"]).nullable(),
  })).min(1).max(99),
  // RULES G37: a scenes-only draft (characterCount 0) yields an empty roster.
  characters: z.array(z.object({ id: name, name, role: z.string().max(300), sourceRegionIds: z.array(name).max(99) })).max(MAX_WORLD_CHARACTER_COUNT),
  notes: z.array(z.string().max(600)).max(12),
});
export type CreatorPlanningCatalog = z.infer<typeof creatorPlanningCatalogSchema>;
export type CreatorPlanningFinalization = {
  version: 1; sourceKey: string; catalog?: CreatorPlanningCatalog;
  regionPlan?: ConnectedRegionPlan; plans: ConnectedRegionScenes[];
  completedAt?: number; confirmedAt?: number;
};
// Detailed topology is validated by the original region/scene validators at use,
// rather than by a second, subtly different map schema.
export const creatorPlanningFinalizationSchema = z.object({
  version: z.literal(1), sourceKey: z.string().max(16000),
  catalog: creatorPlanningCatalogSchema.optional(),
  regionPlan: z.custom<ConnectedRegionPlan>(v => {
    const p = v as Partial<ConnectedRegionPlan> | null;
    return Boolean(p && Array.isArray(p.regions) && Array.isArray(p.mapSpaces) && Array.isArray(p.passages));
  }).optional(),
  plans: z.array(z.custom<ConnectedRegionScenes>(v => {
    const p = v as Partial<ConnectedRegionScenes> | null;
    return Boolean(p && typeof p.regionId === "string" && Array.isArray(p.locations) && Array.isArray(p.endpoints));
  })).max(99),
  completedAt: z.number().optional(),
  confirmedAt: z.number().positive().optional(),
});
export type CreatorFinalizationEvent =
  | { type: "heartbeat" }
  | { type: "progress"; message: string }
  | { type: "checkpoint"; finalization: CreatorPlanningFinalization }
  | { type: "result"; finalization: CreatorPlanningFinalization }
  | { type: "error"; error: string };

export function creatorPlanningSourceKey(state: CreatorPlanningSession): string {
  return JSON.stringify([1, state.plan, state.suggestion]);
}
export function currentCreatorFinalization(state: CreatorPlanningSession) {
  return state.finalization?.sourceKey === creatorPlanningSourceKey(state) ? state.finalization : undefined;
}
export function creatorPlanningCatalogChanges(state: CreatorPlanningSession, catalog: CreatorPlanningCatalog) {
  const places = creatorPlanningPlaces(state.plan).filter(p => p.kind !== "场景");
  return catalog.regions.map(region => {
    const place = places.find(p => p.name === region.name);
    const original = new Set(place ? planningPlaceSceneList(place).scenes.map(s => s.name) : []);
    return { regionId: region.id, addedSceneNames: region.plannedSceneNames.filter(name => !original.has(name)) };
  });
}
/**
 * RULES G38 (2026-11-06): a scenes-only draft (characterCount 0) is already a
 * finished list, so the catalog is read straight from it instead of asking a
 * model to copy it. Layers come from the "N层 / 特殊空间" headings, interiors
 * from "内部另图". Anything this reader is not sure about returns null, and the
 * caller falls back to the original model catalog.
 */
export function scenesOnlyCatalogFromDraft(state: CreatorPlanningSession): CreatorPlanningCatalog | null {
  if ((state.suggestion?.characterCount ?? 1) !== 0) return null;
  const clip = (text: string, max: number) => text.length > max ? text.slice(0, max) : text;
  const clean = (text: string) => text.replace(/^[｜|：:\s]+/, "").replace(/\*\*/g, "").trim();
  const regions: CreatorPlanningCatalog["regions"] = [];
  const mapSpaces: CreatorPlanningCatalog["mapSpaces"] = [];
  const layerSpaces = new Map<number, string>();
  const headings = draftLayers(state.plan);
  const layerSpace = (layer: number): string => {
    if (layerSpaces.has(layer)) return layerSpaces.get(layer)!;
    if (layer === 0) {
      mapSpaces.unshift({ id: "map_space_surface", name: headings.get(0) || "地表", kind: "surface", parentSpaceId: null, parentRelation: null });
    } else {
      const nearer = [...headings.keys()].filter(n => n * layer > 0 && Math.abs(n) < Math.abs(layer)).sort((a,b) => Math.abs(b)-Math.abs(a))[0];
      const parentSpaceId = layerSpace(nearer ?? 0);
      mapSpaces.push({ id: `map_space_layer_${layer > 0 ? "p" : "m"}${Math.abs(layer)}`, name: headings.get(layer) || `${layer > 0 ? "+" : ""}${layer}层`,
        kind: layer > 0 ? "upper" : "underground", parentSpaceId, parentRelation: layer > 0 ? "above" : "below" });
    }
    layerSpaces.set(layer, layer === 0 ? "map_space_surface" : mapSpaces.at(-1)!.id);
    return layerSpaces.get(layer)!;
  };
  // A heading names the layer of the regions under it; null means "not sure".
  const headingSpace = (heading: string | null): string | null => {
    if (heading === null || /^(地表|地面)$/.test(heading)) return layerSpace(0);
    const layer = heading.match(/^(?:第\s*)?([+-]?\d+)\s*层/);
    if (layer && Number.isSafeInteger(Number(layer[1]))) return layerSpace(Number(layer[1]));
    const special = heading.match(/^特殊空间\s*[｜|：:]\s*(.+)$/);
    if (special) {
      const surface = layerSpace(0);
      mapSpaces.push({ id: `map_space_special_${mapSpaces.length}`, name: clip(special[1].trim(), 80), kind: "special",
        parentSpaceId: surface, parentRelation: "special" });
      return mapSpaces.at(-1)!.id;
    }
    return null;
  };
  const scenesOf = (place: PlanningPlace): string[] => place.children.flatMap(child =>
    child.type === "place" && child.kind === "场景" ? [child.name, ...scenesOf(child)] : []);
  const visit = (place: PlanningPlace, spaceId: string, parentName: string | null): boolean => {
    if (place.kind === "场景") return true;
    if (place.path.includes("（第") || regions.some(r => r.name === place.name)) return false;
    const detail = clean(place.detail);
    let ownSpace = spaceId;
    if (place.kind === "子区域") {
      if (!parentName) return false;
      if (/内部另图/.test(detail)) {
        ownSpace = `map_space_interior_r${regions.length + 1}`;
        mapSpaces.push({ id: ownSpace, name: clip(place.name, 80), kind: "interior", parentSpaceId: spaceId, parentRelation: "inside" });
      } else if (/(?:^|[^\d])[+-]?\d+\s*层/.test(detail)) return false; // its own layer is written in prose
    }
    const scenes = scenesOf(place);
    if (!scenes.length || scenes.length > 120 || new Set(scenes).size !== scenes.length) return false;
    regions.push({ id: `r${regions.length + 1}`, name: clip(place.name, 80), mapSpaceId: ownSpace,
      scope: clip(`${detail || place.name}${parentName ? `（属于「${parentName}」）` : ""}`, 400),
      visualGuide: clip(detail || place.name, 1200), plannedSceneNames: scenes });
    return place.children.every(child => child.type !== "place" || visit(child, ownSpace, place.name));
  };
  let heading: string | null = null;
  // A world-name wrapper (G40) is unwrapped: its regions are read as top level.
  const unwrap = (list: PlanningBlock[]): PlanningBlock[] => list.flatMap(block =>
    block.type === "place" && isPlanningWrapper(block) ? unwrap(block.children) : [block]);
  const blocks = unwrap(parseCreatorPlanningDocument(state.plan));
  const topRegions = blocks.flatMap(block => block.type === "place" && block.kind === "区域" ? [block] : []);
  const deferred: Array<{ place: PlanningPlace; parent: PlanningPlace }> = [];
  const regionSpace = new Map<string, string>();
  for (const block of blocks) {
    if (block.type === "text") {
      const match = block.text.match(/^#{1,4}\s+(.+)$/);
      if (match) heading = match[1].replace(/\*\*/g, "").trim();
      continue;
    }
    if (block.kind === "子区域") {
      // Written beside its building's region instead of under it: accept only when
      // the description names exactly one listed region as the place it stands in.
      const owners = topRegions.filter(r => clean(block.detail).includes(r.name));
      if (owners.length !== 1 || !/内部另图/.test(block.detail)) return null;
      deferred.push({ place: block, parent: owners[0] });
      continue;
    }
    if (block.kind !== "区域") return null; // a scene with no owner
    const spaceId = headingSpace(heading);
    if (!spaceId || !visit(block, spaceId, null)) return null;
    regionSpace.set(block.name, spaceId);
  }
  for (const { place, parent } of deferred) {
    if (!regionSpace.has(parent.name) || !visit(place, regionSpace.get(parent.name)!, parent.name)) return null;
  }
  if (!regions.length || regions.length !== state.suggestion?.regionCount || !layerSpaces.has(0)) return null;
  const catalog = { conflict: null, regions, mapSpaces, characters: [], notes: [] };
  return creatorPlanningCatalogSchema.safeParse(catalog).success ? catalog : null;
}
export function assertPlanningCatalogRetained(state: CreatorPlanningSession, catalog: CreatorPlanningCatalog) {
  if (catalog.conflict) throw new Error(catalog.conflict);
  if (catalog.regions.length !== state.suggestion?.regionCount) {
    // Say which regions differ, so the author (and we) can see what the organizer changed.
    const draftRegions = creatorPlanningPlaces(state.plan).filter(p => p.kind !== "场景" && !isPlanningWrapper(p)).map(p => p.name);
    const extra = catalog.regions.map(r => r.name).filter(n => !draftRegions.includes(n));
    const lost = draftRegions.filter(n => !catalog.regions.some(r => r.name === n));
    throw new Error(`整理后的区域数（${catalog.regions.length}）与已讨论的数量（${state.suggestion?.regionCount}）不同`
      + `${extra.length ? `，多出：${extra.join("、")}` : ""}${lost.length ? `，缺少：${lost.join("、")}` : ""}，请先在对话中确认。`);
  }
  const ids = new Set(catalog.regions.map(r => r.id));
  if (ids.size !== catalog.regions.length || new Set(catalog.characters.map(c => c.id)).size !== catalog.characters.length
    || new Set(catalog.characters.map(c => c.name)).size !== catalog.characters.length
    || catalog.characters.some(c => !c.sourceRegionIds.length || c.sourceRegionIds.some(id => !ids.has(id)))) {
    throw new Error("整理后的地点或人物编号重复，或人物没有对应区域。");
  }
  if (catalog.characters.length < (state.suggestion?.characterCount ?? 1)) throw new Error("整理后的名单少于已讨论的人物数量，未采用这份不完整名单。");
  // Lock explicit name lists, not arbitrary prose or discarded chat proposals.
  const listedNames = state.plan.split("\n").flatMap(line => {
    const list = line.match(/(?:具名人物|人物名单)[：:]\s*([^。；;]+)/)?.[1];
    return list ? list.split(/[、，,]/).map(n => n.replace(/\*\*/g, "").trim()).filter(Boolean) : [];
  });
  const missingCharacters = listedNames.filter(n => !catalog.characters.some(c => c.name === n));
  if (missingCharacters.length) throw new Error(`整理时遗漏或改名了已讨论的人物：${missingCharacters.join("、")}。`);
  const missing: string[] = [];
  const places = creatorPlanningPlaces(state.plan);
  for (const place of places) {
    if (place.kind !== "场景") {
      if (!isPlanningWrapper(place) && !catalog.regions.some(r => r.name === place.name)) missing.push(place.name);
      continue;
    }
    const parent = planningPlaceOwner(places, place);
    const retained = catalog.regions.some(r => (!parent || r.name === parent.name) && r.plannedSceneNames.includes(place.name));
    if (!retained) missing.push(`${parent ? `${parent.name} / ` : ""}${place.name}`);
  }
  const sceneCount = catalog.regions.reduce((sum, r) => sum + r.plannedSceneNames.length, 0);
  // RULES G40: a scene the draft lists once is drawn once. A catalog that copies
  // scenes into an extra region would pay for every image twice.
  const draftUses = new Map<string, number>();
  for (const place of places) if (place.kind === "场景") draftUses.set(place.name, (draftUses.get(place.name) || 0) + 1);
  const catalogUses = new Map<string, number>();
  for (const name of catalog.regions.flatMap(r => r.plannedSceneNames)) catalogUses.set(name, (catalogUses.get(name) || 0) + 1);
  const copied = [...catalogUses].filter(([name, n]) => n > Math.max(1, draftUses.get(name) || 0)).map(([name]) => name);
  if (copied.length) throw new Error(`整理后有场景被重复放进多个区域：${copied.slice(0, 8).join("、")}。每个场景只属于草案里写它的那个区域。`);
  if (sceneCount > 1500) throw new Error("场景总数超过1500，未截断已定名单。");
  if (catalog.characters.length * 2 > sceneCount) throw new Error("目前场景不足以安排已定人物，请补齐有实际用途的场景，不能删人压数。");
  if (missing.length) throw new Error(`整理时遗漏或改名了已讨论的地点：${missing.join("、")}。`);
}
export function assertPlanningRegionRelations(state: CreatorPlanningSession, catalog: CreatorPlanningCatalog, regionPlan: ConnectedRegionPlan) {
  const hasPassage = (a: string, b: string) => regionPlan.passages.some(p =>
    p.sourceRegionId === a && p.targetRegionId === b || p.sourceRegionId === b && p.targetRegionId === a);
  const places = creatorPlanningPlaces(state.plan);
  for (const place of places.filter(p => p.kind === "子区域" && p.detail.includes("内部另图"))) {
    const parent = planningPlaceOwner(places, place);
    if (!parent) continue;
    const childRegion = catalog.regions.find(r => r.name === place.name)!;
    const parentRegion = catalog.regions.find(r => r.name === parent.name)!;
    if (catalog.mapSpaces.find(s => s.id === childRegion.mapSpaceId)?.parentSpaceId !== parentRegion.mapSpaceId
      || !hasPassage(childRegion.id, parentRegion.id)) {
      throw new Error(`「${place.name}」应从已确认的外层区域「${parent.name}」进入，不能换到别处。`);
    }
  }
  // Only unambiguous, named same-map relations are mechanically locked. Other
  // prose remains in the full author brief; it is not a second geography parser.
  for (const line of state.plan.split("\n").filter(l => l.includes("↔") && !l.includes("图例"))) {
    const [left, right] = line.split("↔");
    const candidates = (side: string, nearestEnd = false) => catalog.regions.filter(r => side.includes(r.name))
      .sort((a, b) => (nearestEnd ? side.lastIndexOf(b.name) - side.lastIndexOf(a.name)
        : side.indexOf(a.name) - side.indexOf(b.name)) || b.name.length - a.name.length);
    const a = candidates(left, true)[0], b = candidates(right)[0];
    if (a && b && a.id !== b.id && !hasPassage(a.id, b.id)) throw new Error(`未保留草案中的相邻通路：${a.name} ↔ ${b.name}。`);
  }
}
export function assertPlanningSceneNames(catalog: CreatorPlanningCatalog, plans: Array<{ regionId: string; locations: Array<{ name: string }> }>) {
  for (const plan of plans) {
    const region = catalog.regions.find(r => r.id === plan.regionId);
    if (!region || plan.locations.length !== region.plannedSceneNames.length
      || plan.locations.some(l => !region.plannedSceneNames.includes(l.name))) {
      throw new Error(`「${region?.name || plan.regionId}」的场景与整理目录不同，不能擅自增删地点。请沿用目录安排通路；确实缺少场景时先回到讨论。`);
    }
  }
}
export function finalizedPlanningWorld(state: CreatorPlanningSession) {
  const finalization = currentCreatorFinalization(state);
  if (!finalization?.completedAt || !finalization.catalog || !finalization.regionPlan) throw new Error("请先整理名单与连接，检查完成后再生成文字世界。");
  assertPlanningCatalogRetained(state, finalization.catalog);
  const regionPlan = { ...finalization.regionPlan, mapSpaces: worldLayers(finalization.regionPlan.mapSpaces, state.plan) };
  if (regionPlan.regions.length !== finalization.catalog.regions.length
    || finalization.catalog.regions.some(r => !regionPlan.regions.some(p => p.id === r.id && p.name === r.name
      && p.mapSpaceId === r.mapSpaceId && JSON.stringify(p.plannedSceneNames) === JSON.stringify(r.plannedSceneNames)))) {
    throw new Error("连接使用的名单与当前定稿不同，请重新整理。");
  }
  assertPlanningRegionRelations(state, finalization.catalog, regionPlan);
  assertPlanningSceneNames(finalization.catalog, finalization.plans);
  const world = assembleConnectedWorld(regionPlan.regions, regionPlan.mapSpaces, regionPlan.passages, finalization.plans, { allowFourExitHubs: true });
  return { ...world, regionPlan, catalog: finalization.catalog };
}
export function applyFinalizedPlanningWorld(scenario: Scenario, state: CreatorPlanningSession): Scenario {
  const { locations, mapPortals, regionPlan, catalog } = finalizedPlanningWorld(state);
  if (!currentCreatorFinalization(state)?.confirmedAt) throw new Error("请先查看整理后的全部场景，确认本次名单，再生成文字世界。");
  const planned = ensureSingleStartLocationForWizard(locations);
  const roster: ScenarioCharacterRosterEntry[] = catalog.characters.map(c => ({ ...c, profileStatus: "planned" }));
  return {
    ...scenario, mapRegions: regionPlan.regions, presetLocations: planned, mapSpaces: regionPlan.mapSpaces, mapPortals,
    ...deriveScenarioLocationFieldsFromBlueprint(planned, scenario),
    creativeBrief: {
      ...scenario.creativeBrief,
      // A failed earlier run may have an overview for an older draft. Archive it
      // with the discussion and let the original overview stage use this approval.
      planText: "",
      creatorInterview: { ...state, previousOverview: scenario.creativeBrief?.planText?.trim() || state.previousOverview },
      regionCatalog: regionPlan.regionCatalog, regionPlanReview: regionPlan.planningReview,
      worldDesignPassages: regionPlan.passages, worldDesignConnectedDraft: undefined,
      worldDesignConnectedStrategy: "typed-single-graph-v6", worldDesignConnectionDraft: undefined,
      worldDesignSceneLinks: collectCreatorRegionalSceneLinks(planned, mapPortals),
      worldDesign: { wish: scenario.creativeBrief?.wish || "", phase: "complete" },
      characterPlanningVersion: PERSON_ROSTER_CHARACTER_PLANNING, characterRoster: roster,
      characterCount: roster.length, characterCountManual: true,
    },
  };
}
