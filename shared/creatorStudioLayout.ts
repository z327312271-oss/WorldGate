// RULES G27: Minecraft-like map building in the creator studio.
// Pure functions only. Every function returns a new Scenario and never
// mutates its input, so the editor can validate before committing.
//
// Terms (owner, 2026-11-04):
// - stowed: a region put away in the slot bar. It is not in the world at all
//   until placed back; its scenes travel with it.
// - linked: a region with a real scene-level connection (or portal) to
//   another region. Linked regions cannot move or be stowed; unlink first.
// - Same layer: only grid-adjacent regions may connect. Different layers:
//   only through an entrance region placed directly above/below its partner
//   (absolute cells equal). Interior and special spaces attach to any region
//   of their parent layer, they are not stacked.
import type {
  Scenario, ScenarioMapPortalBlueprint, ScenarioMapRegion, ScenarioMapSpaceBlueprint, ScenarioPresetLocation,
} from "../src/types/game";
import { CREATOR_MAX_SCENE_EXITS } from "./creatorConnectionPolicy";
import { regionParentIds, setRegionParentIds } from "./regionEntrances";

import {
  STUDIO_ROOT_SPACE_ID, isVerticalSpace, regionSpaceId, studioSpaceOffset, studioSpaceFrame, studioRegionCell,
  studioLinkability, studioLinkedPairs, studioLinkedRegionIds, studioPairIds, pairKey, indexStudioCells,
  type Cell, type StudioLinkKind,
} from "./creatorStudioTopology";
export {
  STUDIO_ROOT_SPACE_ID, isVerticalSpace, regionSpaceId, studioSpaceOffset, studioSpaceFrame, studioRegionCell,
  studioLinkability, studioLinkedPairs, studioLinkedRegionIds, studioPairIds, studioUnreachableRegionIds,
  studioDrawableRegionIds, studioUnreachableSelection, type StudioLinkKind, type StudioLinkCheck,
} from "./creatorStudioTopology";

export type StudioLightMode = "world" | "fixed";

export type CreatorStudioRegionMeta = {
  /** The player's own words, kept as written (never used as the region intro). */
  idea?: string;
  /** Layer the region's text was written for; a different layer later gives a warning. */
  authoredSpaceId?: string;
  authoredSpaceName?: string;
  /** RULES T22: follow the world time, or keep the region's own fixed light. */
  lightMode?: StudioLightMode;
  fixedLight?: string;
};

export type CreatorStudioStowedRegion = {
  region: ScenarioMapRegion;
  locations: ScenarioPresetLocation[];
  stowedAt: number;
};

export type CreatorStudioState = {
  regionMeta?: Record<string, CreatorStudioRegionMeta>;
  stowed?: CreatorStudioStowedRegion[];
  /** Frozen absolute offset of each layer's local grid (vertical layers only). */
  spaceOffsets?: Record<string, { x: number; y: number }>;
};

export function studioState(scenario: Scenario): CreatorStudioState {
  return scenario.creativeBrief?.creatorStudio || {};
}

function withStudio(scenario: Scenario, patch: Partial<CreatorStudioState>): Scenario {
  return {
    ...scenario,
    creativeBrief: { ...scenario.creativeBrief, creatorStudio: { ...studioState(scenario), ...patch } },
  };
}

/** Freeze every vertical layer's offset, so later edits cannot shift a layer. */
export function freezeStudioSpaceOffsets(scenario: Scenario): Scenario {
  const offsets: Record<string, Cell> = { ...studioState(scenario).spaceOffsets };
  for (const space of scenario.mapSpaces || []) {
    if (isVerticalSpace(space)) offsets[space.id] = studioSpaceOffset(scenario, space.id);
  }
  return withStudio(scenario, { spaceOffsets: offsets });
}

/** The region holding the start scene (the scene named in startingLocation), else the first region. */
export function creatorStartRegionId(scenario: Scenario) {
  const startName = String(scenario.startingLocation || "").trim();
  return (scenario.presetLocations || []).find(location => startName && location.name.trim() === startName)?.regionId
    || scenario.mapRegions?.[0]?.id || "";
}

/**
 * RULES G62 (owner 2026-11-28): step 1 ends with 「先画起点区域」 or 「全部画出来」. With the first,
 * the text world writes painting briefs only for the start region, so it can be drawn at once;
 * the other regions get theirs when the player draws them. Returns undefined for "every region".
 */
export function creatorBriefRegionIds(scenario: Scenario): Set<string> | undefined {
  const interview = scenario.creativeBrief?.creatorInterview as { drawScope?: string } | undefined;
  if (interview?.drawScope !== "start") return undefined;
  const start = creatorStartRegionId(scenario);
  return start ? new Set([start]) : undefined;
}

function removeRegionHints(regions: ScenarioMapRegion[], regionId: string) {
  return regions.map(region => {
    const connected = region.connectedRegionIds?.includes(regionId)
      ? region.connectedRegionIds.filter(id => id !== regionId) : region.connectedRegionIds;
    const parents = regionParentIds(region);
    if (connected === region.connectedRegionIds && !parents.includes(regionId)) return region;
    const next = { ...region, connectedRegionIds: connected };
    if (parents.includes(regionId)) setRegionParentIds(next, parents.filter(id => id !== regionId));
    return next;
  });
}

function rememberAuthoredLayer(scenario: Scenario, region: ScenarioMapRegion): Scenario {
  const meta = studioState(scenario).regionMeta || {};
  if (meta[region.id]?.authoredSpaceId) return scenario;
  const space = (scenario.mapSpaces || []).find(item => item.id === regionSpaceId(region));
  return withStudio(scenario, { regionMeta: { ...meta, [region.id]: {
    ...meta[region.id], authoredSpaceId: regionSpaceId(region), authoredSpaceName: space?.name || "地表",
  } } });
}

/** Put an unlinked region into the slot bar. It is absent from the world until placed again. */
export function stowStudioRegion(scenario: Scenario, regionId: string, now = Date.now()): Scenario {
  const region = (scenario.mapRegions || []).find(item => item.id === regionId);
  if (!region) throw new Error("没有找到这个区域。");
  if (studioLinkedRegionIds(scenario).has(regionId)) throw new Error(`“${region.name}”已经连好，先解除连接才能收起。`);
  let next = rememberAuthoredLayer(freezeStudioSpaceOffsets(scenario), region);
  const own = (next.presetLocations || []).filter(location => location.regionId === regionId);
  const ownIds = new Set(own.map(location => location.id));
  const { connectedRegionIds: _hints, parentRegionIds: _parents, ...bare } = region;
  next = {
    ...next,
    mapRegions: removeRegionHints((next.mapRegions || []).filter(item => item.id !== regionId), regionId),
    presetLocations: (next.presetLocations || []).filter(location => !ownIds.has(location.id)),
    mapPortals: (next.mapPortals || []).filter(portal => !ownIds.has(portal.sourceLocationId) && !ownIds.has(portal.targetLocationId)),
  };
  return withStudio(next, { stowed: [
    ...(studioState(next).stowed || []).filter(item => item.region.id !== regionId),
    { region: { ...bare, parentRegionId: "" }, locations: own.map(location => ({ ...location })), stowedAt: now },
  ] });
}

/** Absolute cell → region currently there, in one layer. */
export function studioRegionAt(scenario: Scenario, spaceId: string, cell: Cell) {
  const cellOf = indexStudioCells(scenario);
  return (scenario.mapRegions || []).find(region => {
    if (regionSpaceId(region) !== spaceId) return false;
    const at = cellOf(region);
    return at.x === cell.x && at.y === cell.y;
  });
}

export type StudioVerticalTarget =
  | { kind: "cell"; spaceId: string; spaceName: string; cell: Cell }
  | { kind: "new-layer"; layerKind: "upper" | "underground" }
  | { kind: "taken"; spaceName: string; regionName: string };

/** Level of a layer inside its stacking frame: surface 0, each "above" +1, each "below" -1. */
function studioSpaceLevel(spaces: ScenarioMapSpaceBlueprint[], spaceId: string) {
  let level = 0;
  let current = spaces.find(item => item.id === spaceId);
  const seen = new Set<string>();
  while (current && isVerticalSpace(current) && !seen.has(current.id)) {
    seen.add(current.id);
    level += current.parentRelation === "below" || (!current.parentRelation && current.kind === "underground") ? -1 : 1;
    current = spaces.find(item => item.id === current!.parentSpaceId);
  }
  return level;
}

/**
 * RULES G28 (2026-11-05): the vertical "+" above / below a region. A layer
 * already stacked there gets a new region in the same column; with no layer
 * there, the "+" creates one; an occupied cell has no "+".
 */
export function studioVerticalTarget(scenario: Scenario, regionId: string, direction: "up" | "down"): StudioVerticalTarget | null {
  const region = (scenario.mapRegions || []).find(item => item.id === regionId);
  if (!region) return null;
  const spaces = scenario.mapSpaces?.length ? scenario.mapSpaces
    : [{ id: STUDIO_ROOT_SPACE_ID, name: "地表", kind: "surface" as const }];
  const spaceId = regionSpaceId(region);
  const own = spaces.find(item => item.id === spaceId);
  // Interior and special spaces are not stacked; their regions have no vertical "+".
  if (own && own.parentSpaceId && !isVerticalSpace(own)) return null;
  const frame = studioSpaceFrame(scenario, spaceId);
  const level = studioSpaceLevel(spaces, spaceId) + (direction === "up" ? 1 : -1);
  const cell = studioRegionCell(scenario, region);
  const candidates = spaces.filter(item => item.id !== spaceId && (item.id === frame || isVerticalSpace(item))
    && studioSpaceFrame(scenario, item.id) === frame && studioSpaceLevel(spaces, item.id) === level);
  let taken: StudioVerticalTarget | null = null;
  for (const space of candidates) {
    const occupant = studioRegionAt(scenario, space.id, cell);
    if (!occupant) return { kind: "cell", spaceId: space.id, spaceName: space.name, cell };
    taken ||= { kind: "taken", spaceName: space.name, regionName: occupant.name };
  }
  if (taken) return taken;
  return { kind: "new-layer", layerKind: direction === "up" ? "upper" : "underground" };
}

/**
 * Place a stowed region at an absolute cell of a layer. An unlinked region
 * already there swaps into the slot bar (like Minecraft); a linked one blocks.
 */
export function placeStudioRegion(scenario: Scenario, regionId: string, spaceId: string, cell: Cell, now = Date.now()): Scenario {
  const entry = (studioState(scenario).stowed || []).find(item => item.region.id === regionId);
  if (!entry) throw new Error("这个区域不在格子栏里。");
  if (!(scenario.mapSpaces || []).some(space => space.id === spaceId) && spaceId !== STUDIO_ROOT_SPACE_ID) throw new Error("没有这一层。");
  let next = freezeStudioSpaceOffsets(scenario);
  const occupant = studioRegionAt(next, spaceId, cell);
  if (occupant) next = stowStudioRegion(next, occupant.id, now);
  const offset = studioSpaceOffset(next, spaceId);
  const region: ScenarioMapRegion = { ...entry.region, mapSpaceId: spaceId, gridX: cell.x - offset.x, gridY: cell.y - offset.y };
  return withStudio({
    ...next,
    mapRegions: [...(next.mapRegions || []), region],
    presetLocations: [...(next.presetLocations || []), ...entry.locations.map(location => ({ ...location, regionId }))],
  }, { stowed: (studioState(next).stowed || []).filter(item => item.region.id !== regionId) });
}

/** Move an unlinked region straight to another cell (stow + place in one step). */
export function moveStudioRegion(scenario: Scenario, regionId: string, spaceId: string, cell: Cell, now = Date.now()) {
  return placeStudioRegion(stowStudioRegion(scenario, regionId, now), regionId, spaceId, cell, now);
}

/** Scenes whose exits changed lose their painting brief; drawn images are marked outdated. */
function invalidateBriefs(scenario: Scenario, locationIds: Iterable<string>): Scenario {
  const ids = new Set(locationIds);
  if (!ids.size) return scenario;
  const pending = scenario.creativeBrief?.worldEditPendingVisuals;
  return {
    ...scenario,
    presetLocations: (scenario.presetLocations || []).map(location => ids.has(location.id) && location.imagePromptHint
      ? { ...location, previousImagePromptHint: location.imagePromptHint, imagePromptHint: "" } : location),
    creativeBrief: { ...scenario.creativeBrief, creatorDraft: true, worldEditPendingVisuals: {
      regionIds: pending?.regionIds || [],
      locationIds: [...new Set([...(pending?.locationIds || []), ...ids])],
    } },
  };
}

/** Remove every connection between this region and other regions. */
export function unlinkStudioRegion(scenario: Scenario, regionId: string): Scenario {
  const next = freezeStudioSpaceOffsets(scenario);
  const locations = next.presetLocations || [];
  const regionOf = new Map(locations.map(location => [location.id, location.regionId || ""]));
  const touched = new Set<string>();
  const crosses = (a: string, b: string) => {
    const ra = regionOf.get(a), rb = regionOf.get(b);
    return ra !== rb && (ra === regionId || rb === regionId);
  };
  const presetLocations = locations.map(location => {
    const kept = (location.connections || []).filter(target => !crosses(location.id, target));
    if (kept.length === (location.connections || []).length) return location;
    touched.add(location.id);
    return { ...location, connections: kept };
  });
  const mapPortals = (next.mapPortals || []).filter(portal => {
    if (!crosses(portal.sourceLocationId, portal.targetLocationId)) return true;
    touched.add(portal.sourceLocationId); touched.add(portal.targetLocationId);
    return false;
  });
  const others = new Set([...touched].map(id => regionOf.get(id)).filter(id => id && id !== regionId) as string[]);
  let mapRegions = removeRegionHints(next.mapRegions || [], regionId);
  mapRegions = mapRegions.map(region => region.id !== regionId ? region : (() => {
    const bare = { ...region, connectedRegionIds: (region.connectedRegionIds || []).filter(id => !others.has(id)) };
    return setRegionParentIds(bare, regionParentIds(region).filter(id => !others.has(id)));
  })());
  return invalidateBriefs({ ...next, presetLocations, mapPortals, mapRegions }, touched);
}

export function studioExitCount(scenario: Scenario, locationId: string) {
  const location = (scenario.presetLocations || []).find(item => item.id === locationId);
  const portals = (scenario.mapPortals || []).filter(portal =>
    portal.sourceLocationId === locationId || portal.targetLocationId === locationId).length;
  return (location?.connections?.length || 0) + portals;
}

const ENDPOINT_ROLES = ["transit", "landmark", "market", "safe", "service"];

/** Program fallback for which scene of a region carries a link to another region. */
export function chooseStudioEndpoint(scenario: Scenario, regionId: string, reserved: Map<string, number> = new Map()) {
  return indexEndpoints(scenario)(regionId, reserved);
}

// Portal exits are counted at both ends (a self-loop counts once). Bookings change
// as the plan grows, so only the original exit counts are indexed.
function indexEndpoints(scenario: Scenario) {
  const byRegion = new Map<string, ScenarioPresetLocation[]>();
  const exitsById = new Map<string, number>();
  for (const location of scenario.presetLocations || []) {
    if (!exitsById.has(location.id)) exitsById.set(location.id, location.connections?.length || 0);
    if (location.regionId === undefined) continue;
    const own = byRegion.get(location.regionId);
    if (own) own.push(location);
    else byRegion.set(location.regionId, [location]);
  }
  for (const portal of scenario.mapPortals || []) {
    for (const id of new Set([portal.sourceLocationId, portal.targetLocationId])) {
      exitsById.set(id, (exitsById.get(id) || 0) + 1);
    }
  }
  return (regionId: string, reserved: Map<string, number>) => {
    const own = byRegion.get(regionId) || [];
    const exits = (id: string) => (exitsById.get(id) || 0) + (reserved.get(id) || 0);
    return own
      .filter(location => exits(location.id) < CREATOR_MAX_SCENE_EXITS)
      .sort((a, b) => Number(ENDPOINT_ROLES.includes(b.role || "")) - Number(ENDPOINT_ROLES.includes(a.role || ""))
        // Spread links over different scenes before stacking them on one hub.
        || Number(reserved.has(a.id)) - Number(reserved.has(b.id))
        || Number((b.connections?.length || 0) > 1) - Number((a.connections?.length || 0) > 1)
        || exits(a.id) - exits(b.id)
        || own.indexOf(a) - own.indexOf(b))[0];
  };
}

export type StudioLinkPlanItem = {
  leftRegionId: string; rightRegionId: string;
  leftLocationId: string; rightLocationId: string;
  /** Portal only: what the entrance looks like, e.g. 山顶云中的石阶. */
  visibleFeature?: string;
};

/**
 * Pick links among the selected regions so that, together with the links
 * already in place, every selected region is reachable from the others.
 * Planning hints (connectedRegionIds / parent entrances) are preferred.
 */
export function planStudioLinks(scenario: Scenario, selectedRegionIds: Iterable<string>) {
  const selected = new Set(selectedRegionIds);
  const regions = (scenario.mapRegions || []).filter(region => selected.has(region.id));
  const parent = new Map(regions.map(region => [region.id, region.id]));
  const find = (id: string): string => { let root = id; while (parent.get(root) !== root) root = parent.get(root)!; parent.set(id, root); return root; };
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra === rb) return false; parent.set(ra, rb); return true; };
  const linked = studioLinkedPairs(scenario);
  for (const key of linked) {
    const [a, b] = studioPairIds(key);
    if (parent.has(a) && parent.has(b)) union(a, b);
  }
  const cellOf = indexStudioCells(scenario);
  const parents = new Map(regions.map(region => [region, regionParentIds(region)]));
  const hinted = (a: ScenarioMapRegion, b: ScenarioMapRegion) => Boolean(a.connectedRegionIds?.includes(b.id)
    || b.connectedRegionIds?.includes(a.id) || parents.get(a)!.includes(b.id) || parents.get(b)!.includes(a.id));
  const candidates: Array<{ left: ScenarioMapRegion; right: ScenarioMapRegion; kind: StudioLinkKind; hint: boolean }> = [];
  const blocked: Array<{ left: string; right: string; reason: string }> = [];
  for (let i = 0; i < regions.length; i += 1) for (let j = i + 1; j < regions.length; j += 1) {
    const [left, right] = [regions[i], regions[j]];
    if (linked.has(pairKey(left.id, right.id))) continue;
    const check = studioLinkability(scenario, left, right, cellOf);
    if (check.kind) candidates.push({ left, right, kind: check.kind, hint: hinted(left, right) });
    else if (hinted(left, right)) blocked.push({ left: left.name, right: right.name, reason: check.reason });
  }
  candidates.sort((a, b) => Number(b.hint) - Number(a.hint) || Number(a.kind === "portal") - Number(b.kind === "portal")
    || regions.indexOf(a.left) - regions.indexOf(b.left) || regions.indexOf(a.right) - regions.indexOf(b.right));
  const reserved = new Map<string, number>();
  const chooseEndpoint = indexEndpoints(scenario);
  const plan: StudioLinkPlanItem[] = [];
  const full: string[] = [];
  for (const candidate of candidates) {
    if (find(candidate.left.id) === find(candidate.right.id)) continue;
    const a = chooseEndpoint(candidate.left.id, reserved);
    const b = chooseEndpoint(candidate.right.id, reserved);
    if (!a || !b) { full.push(`${candidate.left.name}—${candidate.right.name}`); continue; }
    reserved.set(a.id, (reserved.get(a.id) || 0) + 1);
    reserved.set(b.id, (reserved.get(b.id) || 0) + 1);
    union(candidate.left.id, candidate.right.id);
    plan.push({ leftRegionId: candidate.left.id, rightRegionId: candidate.right.id, leftLocationId: a.id, rightLocationId: b.id });
  }
  const groups = new Map<string, string[]>();
  for (const region of regions) groups.set(find(region.id), [...(groups.get(find(region.id)) || []), region.name]);
  return { plan, groups: [...groups.values()], blocked, full };
}

/** Add the planned links. Exit caps and placement rules are checked again here. */
export function applyStudioLinks(scenario: Scenario, plan: StudioLinkPlanItem[]): Scenario {
  let next = freezeStudioSpaceOffsets(scenario);
  const touched = new Set<string>();
  for (const item of plan) {
    const regions = next.mapRegions || [];
    const left = regions.find(region => region.id === item.leftRegionId);
    const right = regions.find(region => region.id === item.rightRegionId);
    if (!left || !right) throw new Error("连接里有已经不在地图上的区域，未写入。");
    const check = studioLinkability(next, left, right);
    if (!check.kind) throw new Error(`“${left.name}”和“${right.name}”不能相连：${check.reason}。`);
    const locations = next.presetLocations || [];
    const a = locations.find(location => location.id === item.leftLocationId && location.regionId === left.id);
    const b = locations.find(location => location.id === item.rightLocationId && location.regionId === right.id);
    if (!a || !b) throw new Error(`“${left.name}”和“${right.name}”的连接场景不属于这两个区域，未写入。`);
    for (const end of [a, b]) {
      if (studioExitCount(next, end.id) >= CREATOR_MAX_SCENE_EXITS) {
        throw new Error(`“${end.name}”已经有 ${CREATOR_MAX_SCENE_EXITS} 个出入口，不能再连。`);
      }
    }
    touched.add(a.id); touched.add(b.id);
    if (check.kind === "route") {
      next = {
        ...next,
        presetLocations: locations.map(location => location.id === a.id
          ? { ...location, connections: [...new Set([...(location.connections || []), b.id])] }
          : location.id === b.id ? { ...location, connections: [...new Set([...(location.connections || []), a.id])] } : location),
        mapRegions: regions.map(region => region.id === left.id
          ? { ...region, connectedRegionIds: [...new Set([...(region.connectedRegionIds || []), right.id])] }
          : region.id === right.id ? { ...region, connectedRegionIds: [...new Set([...(region.connectedRegionIds || []), left.id])] } : region),
      };
    } else {
      const parentRegion = check.parentId === left.id ? left : right;
      const childRegion = parentRegion === left ? right : left;
      const [source, target] = parentRegion === left ? [a, b] : [b, a];
      const childSpace = (next.mapSpaces || []).find(space => space.id === regionSpaceId(childRegion));
      const portal: ScenarioMapPortalBlueprint = {
        id: `studio_portal_${source.id}_${target.id}`,
        parentSpaceId: regionSpaceId(parentRegion), childSpaceId: regionSpaceId(childRegion),
        sourceLocationId: source.id, targetLocationId: target.id,
        direction: childSpace?.parentRelation === "above" || childSpace?.kind === "upper" ? "up"
          : childSpace?.parentRelation === "below" || childSpace?.kind === "underground" ? "down"
            : childSpace?.parentRelation === "special" || childSpace?.kind === "special" ? "special" : "inward",
        label: `前往${childRegion.name}`,
        visibleFeature: (item.visibleFeature || "").slice(0, 240),
      };
      next = {
        ...next,
        mapPortals: [...(next.mapPortals || []).filter(existing => existing.id !== portal.id), portal],
        mapRegions: regions.map(region => region.id === childRegion.id
          ? setRegionParentIds({ ...region }, [...regionParentIds(region), parentRegion.id]) : region),
      };
    }
  }
  return invalidateBriefs(next, touched);
}

/** RULES G27: warn when a region sits in a different layer than the one its text was written for. */
export function studioMisplacement(scenario: Scenario, region: ScenarioMapRegion) {
  const meta = studioState(scenario).regionMeta?.[region.id];
  if (!meta?.authoredSpaceId || meta.authoredSpaceId === regionSpaceId(region)) return "";
  const now = (scenario.mapSpaces || []).find(space => space.id === regionSpaceId(region))?.name || "地表";
  return `这个区域是按“${meta.authoredSpaceName || "原来那一层"}”写的，现在放在“${now}”。`;
}

export function setStudioRegionMeta(scenario: Scenario, regionId: string, patch: CreatorStudioRegionMeta): Scenario {
  const meta = studioState(scenario).regionMeta || {};
  return withStudio(scenario, { regionMeta: { ...meta, [regionId]: { ...meta[regionId], ...patch } } });
}

export function addStudioSpace(scenario: Scenario, input: {
  name: string; kind: ScenarioMapSpaceBlueprint["kind"]; parentSpaceId: string;
}): { scenario: Scenario; spaceId: string } {
  const spaces = scenario.mapSpaces?.length ? scenario.mapSpaces : [{ id: STUDIO_ROOT_SPACE_ID, name: "地表", kind: "surface" as const }];
  if (!spaces.some(space => space.id === input.parentSpaceId)) throw new Error("没有找到上一层。");
  const name = input.name.trim().slice(0, 40);
  if (!name) throw new Error("请给这一层起个名字。");
  let index = spaces.length + 1;
  while (spaces.some(space => space.id === `map_space_studio_${index}`)) index += 1;
  const spaceId = `map_space_studio_${index}`;
  const parentRelation = input.kind === "upper" ? "above" : input.kind === "underground" ? "below"
    : input.kind === "interior" ? "inside" : "special";
  const space: ScenarioMapSpaceBlueprint = { id: spaceId, name, kind: input.kind, parentSpaceId: input.parentSpaceId, parentRelation };
  let next: Scenario = { ...scenario, mapSpaces: [...spaces, space] };
  if (isVerticalSpace(space)) {
    // A new layer is stacked exactly over (or under) its parent frame.
    const offsets = { ...studioState(next).spaceOffsets, [spaceId]: studioSpaceOffset(next, input.parentSpaceId) };
    next = withStudio(next, { spaceOffsets: offsets });
  }
  return { scenario: next, spaceId };
}

export type StudioGeneratedScene = {
  name: string; description: string; spaceType: string; role: string;
  lightMode?: StudioLightMode; fixedLight?: string;
};
export type StudioGeneratedRegion = {
  description: string;
  lightMode: StudioLightMode;
  fixedLight: string;
  scenes: StudioGeneratedScene[];
  links: Array<[number, number]>;
};

const SCENE_ROLES = ["home", "market", "transit", "safe", "danger", "service", "landmark", "other"] as const;
/** Scenes inside a region keep one exit free for a later link to another region. */
const INTERNAL_EXIT_CAP = CREATOR_MAX_SCENE_EXITS - 1;

/** Scenes of one region with its own connections. Links are repaired so the region is connected. */
export function buildStudioRegionLocations(regionId: string, generated: StudioGeneratedRegion, stamp = Date.now().toString(36)) {
  const scenes = generated.scenes.slice(0, 9);
  if (!scenes.length) throw new Error("没有生成任何场景。");
  const ids = scenes.map((_, index) => `${regionId}_${stamp}_${index + 1}`);
  const adjacency = ids.map(() => new Set<number>());
  const parent = ids.map((_, index) => index);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const connect = (a: number, b: number, cap: number) => {
    if (a === b || adjacency[a].has(b) || adjacency[a].size >= cap || adjacency[b].size >= cap) return false;
    adjacency[a].add(b); adjacency[b].add(a); parent[find(a)] = find(b);
    return true;
  };
  for (const [a, b] of generated.links) {
    if (Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 && a < ids.length && b < ids.length) connect(a, b, INTERNAL_EXIT_CAP);
  }
  // Join any separate groups with the least busy scenes on each side.
  for (let i = 1; i < ids.length; i += 1) {
    if (find(i) === find(0)) continue;
    const left = ids.map((_, k) => k).filter(k => find(k) === find(0)).sort((x, y) => adjacency[x].size - adjacency[y].size)[0];
    const right = ids.map((_, k) => k).filter(k => find(k) === find(i)).sort((x, y) => adjacency[x].size - adjacency[y].size)[0];
    if (!connect(left, right, CREATOR_MAX_SCENE_EXITS)) throw new Error("场景之间连不通，未写入。");
  }
  return scenes.map((scene, index): ScenarioPresetLocation => ({
    id: ids[index], regionId,
    name: scene.name.trim().slice(0, 80) || `场景 ${index + 1}`,
    description: scene.description.trim().slice(0, 600),
    role: (SCENE_ROLES as readonly string[]).includes(scene.role) ? scene.role as ScenarioPresetLocation["role"] : "other",
    x: index % 3, y: Math.floor(index / 3), z: 0,
    connections: [...adjacency[index]].map(k => ids[k]),
    visualFacts: scene.spaceType.trim() ? { spaceType: scene.spaceType.trim().slice(0, 160) } : undefined,
    ...(scene.lightMode === "fixed" && scene.fixedLight?.trim()
      ? { lightMode: "fixed" as const, fixedLight: scene.fixedLight.trim().slice(0, 300) }
      : {}),
    generationMode: "text", openingMode: "natural_panorama", openingPriority: "optional",
  }));
}

function lightMeta(generated: StudioGeneratedRegion): CreatorStudioRegionMeta {
  return generated.lightMode === "fixed" && generated.fixedLight.trim()
    ? { lightMode: "fixed", fixedLight: generated.fixedLight.trim().slice(0, 300) }
    : { lightMode: "world", fixedLight: "" };
}

/** Write a freshly generated region into an empty cell. */
export function insertStudioGeneratedRegion(scenario: Scenario, input: {
  regionId: string; name: string; spaceId: string; cell: Cell; idea: string; generated: StudioGeneratedRegion; stamp?: string;
}): Scenario {
  if ((scenario.mapRegions || []).some(region => region.id === input.regionId)) throw new Error("区域编号重复，未写入。");
  let next = freezeStudioSpaceOffsets(scenario);
  if (studioRegionAt(next, input.spaceId, input.cell)) throw new Error("这一格已经有区域了。");
  const offset = studioSpaceOffset(next, input.spaceId);
  const locations = buildStudioRegionLocations(input.regionId, input.generated, input.stamp);
  const region: ScenarioMapRegion = {
    id: input.regionId, name: input.name.trim().slice(0, 80), description: input.generated.description.trim().slice(0, 700),
    mapSpaceId: input.spaceId, gridX: input.cell.x - offset.x, gridY: input.cell.y - offset.y,
    connectedRegionIds: [], parentRegionId: "",
    plannedLocationCount: locations.length, plannedSceneNames: locations.map(location => location.name),
  };
  next = { ...next, mapRegions: [...(next.mapRegions || []), region], presetLocations: [...(next.presetLocations || []), ...locations] };
  const space = (next.mapSpaces || []).find(item => item.id === input.spaceId);
  return setStudioRegionMeta(next, input.regionId, {
    idea: input.idea.trim().slice(0, 2000), authoredSpaceId: input.spaceId, authoredSpaceName: space?.name || "地表",
    ...lightMeta(input.generated),
  });
}

/** Replace the scenes of an unlinked region with a new generation (RULES G27: regenerate). */
export function replaceStudioRegionContent(scenario: Scenario, regionId: string, generated: StudioGeneratedRegion, stamp?: string): Scenario {
  const region = (scenario.mapRegions || []).find(item => item.id === regionId);
  if (!region) throw new Error("没有找到这个区域。");
  if (studioLinkedRegionIds(scenario).has(regionId)) throw new Error(`“${region.name}”已经连好，先解除连接才能重新生成。`);
  const oldIds = new Set((scenario.presetLocations || []).filter(location => location.regionId === regionId).map(location => location.id));
  const locations = buildStudioRegionLocations(regionId, generated, stamp);
  const pending = scenario.creativeBrief?.worldEditPendingVisuals;
  const next: Scenario = {
    ...scenario,
    mapRegions: (scenario.mapRegions || []).map(item => item.id === regionId ? {
      ...item, description: generated.description.trim().slice(0, 700),
      plannedLocationCount: locations.length, plannedSceneNames: locations.map(location => location.name),
    } : item),
    presetLocations: [...(scenario.presetLocations || []).filter(location => !oldIds.has(location.id)), ...locations],
    creativeBrief: { ...scenario.creativeBrief, ...(pending ? { worldEditPendingVisuals: {
      regionIds: pending.regionIds, locationIds: pending.locationIds.filter(id => !oldIds.has(id)),
    } } : {}) },
  };
  const space = (next.mapSpaces || []).find(item => item.id === regionSpaceId(region));
  return setStudioRegionMeta(next, regionId, {
    authoredSpaceId: regionSpaceId(region), authoredSpaceName: space?.name || "地表", ...lightMeta(generated),
  });
}

/** RULES G27 「按新位置改写」: same scenes and roads, text rewritten for the layer the region is in now. */
export function relocateStudioRegionContent(scenario: Scenario, regionId: string, generated: StudioGeneratedRegion): Scenario {
  const region = (scenario.mapRegions || []).find(item => item.id === regionId);
  if (!region) throw new Error("没有找到这个区域。");
  if (studioLinkedRegionIds(scenario).has(regionId)) throw new Error(`“${region.name}”已经连好，先解除连接才能改写。`);
  const own = (scenario.presetLocations || []).filter(location => location.regionId === regionId);
  if (generated.scenes.length !== own.length) throw new Error("改写后场景数量变了，未写入。");
  const byId = new Map(own.map((location, index) => [location.id, generated.scenes[index]]));
  const next = invalidateBriefs({
    ...scenario,
    mapRegions: (scenario.mapRegions || []).map(item => item.id === regionId
      ? { ...item, description: generated.description.trim().slice(0, 700) } : item),
    presetLocations: (scenario.presetLocations || []).map(location => {
      const scene = byId.get(location.id);
      if (!scene) return location;
      return { ...location, description: scene.description.trim().slice(0, 600) || location.description,
        visualFacts: { ...location.visualFacts, spaceType: scene.spaceType.trim().slice(0, 160) || location.visualFacts?.spaceType },
        ...(scene.lightMode === "fixed" && scene.fixedLight?.trim()
          ? { lightMode: "fixed" as const, fixedLight: scene.fixedLight.trim().slice(0, 300) }
          : { lightMode: undefined, fixedLight: undefined }) };
    }),
  }, own.map(location => location.id));
  const space = (next.mapSpaces || []).find(item => item.id === regionSpaceId(region));
  return setStudioRegionMeta(next, regionId, {
    authoredSpaceId: regionSpaceId(region), authoredSpaceName: space?.name || "地表", ...lightMeta(generated),
  });
}
