// Read-only creator map geometry, real connections, and growth (G27/G54).
import type { Scenario, ScenarioMapRegion, ScenarioMapSpaceBlueprint } from "../src/types/game";
import { regionParentIds } from "./regionEntrances";

export const STUDIO_ROOT_SPACE_ID = "map_space_surface";

export const regionSpaceId = (region: Pick<ScenarioMapRegion, "mapSpaceId">) =>
  region.mapSpaceId || STUDIO_ROOT_SPACE_ID;

export function isVerticalSpace(space: ScenarioMapSpaceBlueprint | undefined) {
  if (!space || !space.parentSpaceId) return false;
  if (space.parentRelation) return space.parentRelation === "above" || space.parentRelation === "below";
  return space.kind === "upper" || space.kind === "underground";
}

export type Cell = { x: number; y: number };

/**
 * Offset of a layer's local grid inside its stacking frame. A vertical layer
 * shares the frame of its parent; any other layer starts its own frame.
 * Stored offsets win so a layer never jumps after its entrance is unlinked.
 */
export function studioSpaceOffset(scenario: Scenario, spaceId: string, seen = new Set<string>()): Cell {
  const spaces = scenario.mapSpaces || [];
  const space = spaces.find(item => item.id === spaceId);
  if (!isVerticalSpace(space) || seen.has(spaceId)) return { x: 0, y: 0 };
  seen.add(spaceId);
  const stored = scenario.creativeBrief?.creatorStudio?.spaceOffsets?.[spaceId];
  if (stored) return { x: stored.x, y: stored.y };
  const parentSpaceId = space!.parentSpaceId!;
  const parentOffset = studioSpaceOffset(scenario, parentSpaceId, seen);
  const regions = scenario.mapRegions || [];
  for (const region of regions) {
    if (regionSpaceId(region) !== spaceId) continue;
    const ids = regionParentIds(region);
    if (!ids.length) continue;
    // Region order, not the order of the hints, decides the first matching entrance.
    const parent = regions.find(item => ids.includes(item.id) && regionSpaceId(item) === parentSpaceId);
    if (!parent) continue;
    return {
      x: Number(parent.gridX || 0) + parentOffset.x - Number(region.gridX || 0),
      y: Number(parent.gridY || 0) + parentOffset.y - Number(region.gridY || 0),
    };
  }
  return parentOffset;
}

/** Root of the stacking frame a layer belongs to. */
export function studioSpaceFrame(scenario: Scenario, spaceId: string): string {
  const spaces = scenario.mapSpaces || [];
  let current = spaces.find(item => item.id === spaceId);
  const seen = new Set<string>();
  while (current && isVerticalSpace(current) && !seen.has(current.id)) {
    seen.add(current.id);
    const parent = spaces.find(item => item.id === current!.parentSpaceId);
    if (!parent) break;
    current = parent;
  }
  return current?.id || spaceId;
}

export function studioRegionCell(scenario: Scenario, region: ScenarioMapRegion): Cell {
  const offset = studioSpaceOffset(scenario, regionSpaceId(region));
  return { x: Number(region.gridX || 0) + offset.x, y: Number(region.gridY || 0) + offset.y };
}

// One snapshot only. Cache complete queries, never a recursive partial result:
// legacy worlds can have cycles in their layer parents.
export function indexStudioCells(scenario: Scenario) {
  const offsets = new Map<string, Cell>();
  return (region: ScenarioMapRegion): Cell => {
    const space = regionSpaceId(region);
    let offset = offsets.get(space);
    if (!offset) {
      offset = studioSpaceOffset(scenario, space);
      offsets.set(space, offset);
    }
    return { x: Number(region.gridX || 0) + offset.x, y: Number(region.gridY || 0) + offset.y };
  };
}

export type StudioLinkKind = "route" | "portal";

/** Can these two regions be linked? Returns the kind, or the reason they cannot. */
export type StudioLinkCheck = { kind: StudioLinkKind; parentId?: string; reason?: undefined }
  | { kind: null; reason: string; parentId?: undefined };

export function studioLinkability(scenario: Scenario, left: ScenarioMapRegion, right: ScenarioMapRegion,
  cellOf = (region: ScenarioMapRegion) => studioRegionCell(scenario, region)): StudioLinkCheck {
  if (left.id === right.id) return { kind: null, reason: "同一个区域" };
  const spaces = scenario.mapSpaces || [];
  const leftSpace = regionSpaceId(left);
  const rightSpace = regionSpaceId(right);
  if (leftSpace === rightSpace) {
    const distance = Math.abs(Number(left.gridX || 0) - Number(right.gridX || 0))
      + Math.abs(Number(left.gridY || 0) - Number(right.gridY || 0));
    return distance === 1 ? { kind: "route" } : { kind: null, reason: "同一层里只连挨着的区域" };
  }
  const leftChild = spaces.find(space => space.id === leftSpace)?.parentSpaceId === rightSpace;
  const rightChild = spaces.find(space => space.id === rightSpace)?.parentSpaceId === leftSpace;
  if (!leftChild && !rightChild) return { kind: null, reason: "不在同一层，也不是上下挨着的两层" };
  const [parent, child] = leftChild ? [right, left] : [left, right];
  const childSpace = spaces.find(space => space.id === regionSpaceId(child));
  if (!isVerticalSpace(childSpace)) return { kind: "portal", parentId: parent.id };
  const a = cellOf(parent);
  const b = cellOf(child);
  return a.x === b.x && a.y === b.y
    ? { kind: "portal", parentId: parent.id }
    : { kind: null, reason: `“${child.name}”要在“${parent.name}”的正${childSpace?.parentRelation === "below" || childSpace?.kind === "underground" ? "下" : "上"}方才能相连` };
}

export const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());
export const studioPairIds = (key: string) => JSON.parse(key) as [string, string];

/** Region pairs that have a real scene-level connection or portal. */
export function studioLinkedPairs(scenario: Scenario) {
  const locations = scenario.presetLocations || [];
  const regionOf = new Map(locations.map(location => [location.id, location.regionId || ""]));
  const pairs = new Set<string>();
  for (const location of locations) {
    for (const target of location.connections || []) {
      const other = regionOf.get(target);
      if (other && other !== location.regionId) pairs.add(pairKey(location.regionId || "", other));
    }
  }
  for (const portal of scenario.mapPortals || []) {
    const a = regionOf.get(portal.sourceLocationId);
    const b = regionOf.get(portal.targetLocationId);
    if (a && b && a !== b) pairs.add(pairKey(a, b));
  }
  return pairs;
}

export function studioLinkedRegionIds(scenario: Scenario) {
  const ids = new Set<string>();
  for (const key of studioLinkedPairs(scenario)) studioPairIds(key).forEach(id => ids.add(id));
  return ids;
}

// Build once per immutable map, not once per selected region or per ring.
export function indexStudioTopology(scenario: Scenario) {
  const regions = scenario.mapRegions || [];
  const linked = new Map<string, Set<string>>();
  for (const key of studioLinkedPairs(scenario)) {
    const [a, b] = studioPairIds(key);
    linked.set(a, (linked.get(a) || new Set()).add(b));
    linked.set(b, (linked.get(b) || new Set()).add(a));
  }
  const cellOf = indexStudioCells(scenario);
  const spaceOf = new Map(regions.map(region => [region.id, regionSpaceId(region)]));
  const layerLinksOut = new Set<string>();
  const cells = regions.map(region => {
    const space = regionSpaceId(region);
    const neighbors = [...(linked.get(region.id) || [])];
    if (neighbors.some(id => spaceOf.get(id) !== space)) layerLinksOut.add(space);
    const { x, y } = cellOf(region);
    const key = (x: number, y: number) => `${space}:${x}:${y}`;
    return { id: region.id, space, neighbors, key: key(x, y),
      adjacent: [key(x + 1, y), key(x - 1, y), key(x, y + 1), key(x, y - 1)] };
  });

  function drawable(drawn: ReadonlySet<string>, startRegionId = "") {
    const open = new Set<string>();
    const drawnCells = new Set<string>();
    const drawnLayers = new Set<string>();
    for (const cell of cells) {
      if (!drawn.has(cell.id)) continue;
      drawnCells.add(cell.key);
      drawnLayers.add(cell.space);
    }
    if (!drawnCells.size) {
      const start = cells.find(cell => cell.id === startRegionId) || cells[0];
      if (start) open.add(start.id);
      return open;
    }
    for (const cell of cells) {
      if (drawn.has(cell.id)) continue;
      const opensLayer = !drawnLayers.has(cell.space) && (!layerLinksOut.has(cell.space)
        || cell.neighbors.some(id => drawn.has(id)));
      if (opensLayer || cell.adjacent.some(key => drawnCells.has(key))) open.add(cell.id);
    }
    return open;
  }
  return { linkedIds: new Set(linked.keys()), drawable, cellOf,
    unreachable: () => unreachableIds(regions, linked) };
}

/**
 * RULES G54 (owner 2026-11-23): the white world grows like placing blocks.
 * A region can be drawn when it touches a drawn region on its own layer.
 * A layer with nothing drawn yet opens at a region linked to a drawn region;
 * a layer linked to nothing drawn can start anywhere. With nothing drawn at
 * all, only the start region opens.
 */
export function studioDrawableRegionIds(scenario: Scenario, drawnRegionIds: ReadonlySet<string>, startRegionId = "") {
  return indexStudioTopology(scenario).drawable(drawnRegionIds, startRegionId);
}

/** Selected regions that cannot be reached ring by ring from what is drawn (RULES G54). */
export function studioUnreachableSelection(scenario: Scenario, drawnRegionIds: ReadonlySet<string>,
  selectedRegionIds: readonly string[], startRegionId = "") {
  const done = new Set(drawnRegionIds);
  let pending = selectedRegionIds.filter(id => !done.has(id));
  const topology = indexStudioTopology(scenario);
  while (pending.length) {
    const open = topology.drawable(done, startRegionId);
    const next = pending.filter(id => open.has(id));
    if (!next.length) return pending;
    next.forEach(id => done.add(id));
    pending = pending.filter(id => !done.has(id));
  }
  return pending;
}

/** Regions not reachable from the first region (whole map). */
export function studioUnreachableRegionIds(scenario: Scenario) {
  return indexStudioTopology(scenario).unreachable();
}

function unreachableIds(regions: ScenarioMapRegion[], edges: Map<string, Set<string>>) {
  if (regions.length < 2) return [];
  const seen = new Set([regions[0].id]);
  const valid = new Set(regions.map(region => region.id));
  for (const id of seen) for (const next of edges.get(id) || []) if (valid.has(next)) seen.add(next);
  return regions.filter(region => !seen.has(region.id)).map(region => region.id);
}
