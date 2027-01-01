import type {
  ScenarioMapRegion,
  ScenarioMapSpaceBlueprint,
  ScenarioPresetLocation,
} from "../types/game";
import type {
  SceneMap3DEdge,
  SceneMap3DNode,
  SceneMap3DSurface,
} from "../components/gameScreen/SceneMap3DView";
import { ROOT_SCENARIO_MAP_SPACE_ID } from "./illustratedMapBlueprint";
import { MAP_GRID_DIRECTIONS } from "./worldExtensions";

export const REGION_SPACE_NODE_PREFIX = "__region_space__:";

const planningSpaceColors: Record<ScenarioMapSpaceBlueprint["kind"], number> = {
  surface: 0x9c8758,
  underground: 0x546c7a,
  upper: 0x788da8,
  interior: 0x667c70,
  special: 0x756b88,
};

const planningRelationLabels: Partial<Record<NonNullable<ScenarioMapSpaceBlueprint["parentRelation"]>, string>> = {
  above: "位于上方",
  below: "位于下方",
  inside: "位于内部",
  outside: "位于外部",
  special: "特殊相连",
};

type LocationLike = Pick<
  ScenarioPresetLocation,
  "id" | "name" | "regionId" | "x" | "y" | "z" | "floorLabel" | "description" | "connections"
>;

type RegionGraphSourceLocation = LocationLike & {
  status?: SceneMap3DNode["status"];
  kind?: SceneMap3DNode["kind"];
};

function toFiniteNumber(value: unknown, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

export function connectRegionPlanGrid<T extends ScenarioMapRegion>(regions: T[]): T[] {
  const regionsBySpace = new Map<string, T[]>();
  regions.forEach((region) => {
    const mapSpaceId = String(region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID).trim()
      || ROOT_SCENARIO_MAP_SPACE_ID;
    region.mapSpaceId = mapSpaceId;
    region.gridX = Math.round(Number(region.gridX) || 0);
    region.gridY = Math.round(Number(region.gridY) || 0);
    regionsBySpace.set(mapSpaceId, [...(regionsBySpace.get(mapSpaceId) || []), region]);
  });

  const cellKey = (x: number, y: number) => `${x}:${y}`;

  regionsBySpace.forEach((spaceRegions) => {
    if (spaceRegions.length < 2) return;
    const regionAt = new Map(spaceRegions.map((region) => [cellKey(region.gridX, region.gridY), region]));
    const unvisited = new Set(spaceRegions);
    const components: T[][] = [];
    while (unvisited.size) {
      const first = unvisited.values().next().value!;
      const component: T[] = [];
      const queue = [first];
      unvisited.delete(first);
      while (queue.length) {
        const current = queue.shift()!;
        component.push(current);
        MAP_GRID_DIRECTIONS.forEach((direction) => {
          const adjacent = regionAt.get(cellKey(current.gridX + direction.dx, current.gridY + direction.dy));
          if (adjacent && unvisited.delete(adjacent)) queue.push(adjacent);
        });
      }
      components.push(component);
    }
    if (components.length < 2) return;

    components.sort((a, b) => b.length - a.length);
    const connected = [...components.shift()!];
    while (components.length) {
      const component = components.shift()!;
      const occupied = new Set(connected.map((region) => cellKey(region.gridX, region.gridY)));
      let best: { dx: number; dy: number; cost: number } | null = null;
      connected.forEach((anchor) => {
        component.forEach((candidate) => {
          MAP_GRID_DIRECTIONS.forEach((direction) => {
            const dx = anchor.gridX + direction.dx - candidate.gridX;
            const dy = anchor.gridY + direction.dy - candidate.gridY;
            const collides = component.some((region) =>
              occupied.has(cellKey(region.gridX + dx, region.gridY + dy)),
            );
            if (collides) return;
            const cost = Math.abs(dx) + Math.abs(dy);
            if (!best || cost < best.cost) best = { dx, dy, cost };
          });
        });
      });
      if (!best) continue;
      component.forEach((region) => {
        region.gridX += best!.dx;
        region.gridY += best!.dy;
      });
      connected.push(...component);
    }
  });

  return regions;
}

function compareRegionOrder(left: ScenarioMapRegion, right: ScenarioMapRegion) {
  return toFiniteNumber(left.order, Number.MAX_SAFE_INTEGER)
    - toFiniteNumber(right.order, Number.MAX_SAFE_INTEGER);
}

export function connectRegionPlanTopology<
  T extends ScenarioMapRegion,
  S extends ScenarioMapSpaceBlueprint,
>(regions: T[], spaces: S[]): T[] {
  connectRegionPlanGrid(regions);
  const spaceById = new Map(spaces.map((space) => [space.id, space]));
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const regionsBySpace = new Map<string, T[]>();
  regions.forEach((region) => {
    const spaceId = String(region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID);
    regionsBySpace.set(spaceId, [...(regionsBySpace.get(spaceId) || []), region]);
  });

  spaces.forEach((space) => {
    if (space.id === ROOT_SCENARIO_MAP_SPACE_ID || !(regionsBySpace.get(space.id)?.length)) return;
    if (!space.parentSpaceId || !spaceById.has(space.parentSpaceId) || space.parentSpaceId === space.id) {
      space.parentSpaceId = ROOT_SCENARIO_MAP_SPACE_ID;
    }
    const parentRegions = (regionsBySpace.get(space.parentSpaceId) || [])
      .slice()
      .sort(compareRegionOrder);
    const childRegions = (regionsBySpace.get(space.id) || [])
      .slice()
      .sort(compareRegionOrder);
    if (!parentRegions.length || !childRegions.length) return;

    const hasRegionBridge = childRegions.some((region) => {
      return regionParentIds(region).some(id => regionById.get(id)?.mapSpaceId === space.parentSpaceId);
    });
    if (hasRegionBridge) return;

    const childText = `${space.name} ${childRegions.map((region) => `${region.name} ${region.description || ""}`).join(" ")}`;
    const parent = parentRegions
      .slice()
      .sort((left, right) => {
        const leftMentioned = left.name && childText.includes(left.name) ? 1 : 0;
        const rightMentioned = right.name && childText.includes(right.name) ? 1 : 0;
        return rightMentioned - leftMentioned || compareRegionOrder(left, right);
      })[0];
    childRegions[0].parentRegionId = parent.id;
  });

  regionsBySpace.forEach((spaceRegions) => {
    const ids = new Set(spaceRegions.map((region) => region.id));
    const parent = new Map(spaceRegions.map((region) => [region.id, region.id]));
    const degree = new Map(spaceRegions.map((region) => [region.id, 0]));
    const selected = new Map(spaceRegions.map((region) => [region.id, new Set<string>()]));
    const find = (id: string): string => {
      const current = parent.get(id) || id;
      if (current === id) return id;
      const root = find(current);
      parent.set(id, root);
      return root;
    };
    const connect = (left: T, right: T, allowCycle = false) => {
      if (left.id === right.id || selected.get(left.id)?.has(right.id)) return false;
      const joinsComponents = find(left.id) !== find(right.id);
      if (!allowCycle && !joinsComponents) return false;
      if ((degree.get(left.id) || 0) >= 3 || (degree.get(right.id) || 0) >= 3) return false;
      if (joinsComponents) parent.set(find(right.id), find(left.id));
      degree.set(left.id, (degree.get(left.id) || 0) + 1);
      degree.set(right.id, (degree.get(right.id) || 0) + 1);
      selected.get(left.id)?.add(right.id);
      selected.get(right.id)?.add(left.id);
      return true;
    };

    const authoredPairs = new Map<string, [T, T]>();
    spaceRegions.forEach((region) => {
      (region.connectedRegionIds || []).forEach((targetId) => {
        if (!ids.has(targetId)) return;
        const target = spaceRegions.find((candidate) => candidate.id === targetId);
        if (!target) return;
        authoredPairs.set([region.id, target.id].sort().join("__"), [region, target]);
      });
    });
    authoredPairs.forEach(([left, right]) => connect(left, right, true));

    const fallbackPairs: Array<{ left: T; right: T; distance: number }> = [];
    spaceRegions.forEach((left, index) => {
      spaceRegions.slice(index + 1).forEach((right) => {
        fallbackPairs.push({
          left,
          right,
          distance: Math.abs(toFiniteNumber(left.gridX) - toFiniteNumber(right.gridX))
            + Math.abs(toFiniteNumber(left.gridY) - toFiniteNumber(right.gridY)),
        });
      });
    });
    fallbackPairs
      .sort((left, right) => left.distance - right.distance)
      .forEach((pair) => connect(pair.left, pair.right));

    spaceRegions.forEach((region) => {
      region.connectedRegionIds = [...(selected.get(region.id) || [])];
    });
  });

  return regions;
}

export function pruneEmptyRegionMapSpaces<
  S extends ScenarioMapSpaceBlueprint,
>(regions: ScenarioMapRegion[], spaces: S[]): S[] {
  const usedSpaceIds = new Set(
    regions.map((region) => String(region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID)),
  );
  usedSpaceIds.add(ROOT_SCENARIO_MAP_SPACE_ID);
  const spaceById = new Map(spaces.map((space) => [space.id, space]));
  const keptSpaces = spaces.filter((space) => usedSpaceIds.has(space.id));
  const keptIds = new Set(keptSpaces.map((space) => space.id));

  return keptSpaces.map((space) => {
    if (space.id === ROOT_SCENARIO_MAP_SPACE_ID) {
      return { ...space, parentSpaceId: undefined } as S;
    }
    let parentSpaceId = space.parentSpaceId;
    while (parentSpaceId && !keptIds.has(parentSpaceId)) {
      parentSpaceId = spaceById.get(parentSpaceId)?.parentSpaceId;
    }
    return {
      ...space,
      parentSpaceId: parentSpaceId || ROOT_SCENARIO_MAP_SPACE_ID,
    } as S;
  });
}

function getLocationRegionId(location: LocationLike, fallbackRegionId: string) {
  return String(location.regionId || fallbackRegionId || "").trim();
}

function getRegionFloorLabel(region: ScenarioMapRegion, locations: RegionGraphSourceLocation[]) {
  const explicit = String(region.floorLabel || "").trim();
  if (explicit) return explicit;
  const labels = Array.from(
    new Set(locations.map((location) => String(location.floorLabel || "").trim()).filter(Boolean)),
  );
  if (labels.length === 1) return labels[0];
  if (labels.length > 1) return `${labels[0]} 等`;
  const minZ = Number(region.zMin);
  const maxZ = Number(region.zMax);
  if (Number.isFinite(minZ) && Number.isFinite(maxZ) && minZ !== maxZ) {
    return `z ${minZ} 到 ${maxZ}`;
  }
  return "";
}

function getRegionStatus(locations: RegionGraphSourceLocation[]): SceneMap3DNode["status"] {
  if (locations.some((location) => location.status === "current")) return "current";
  if (locations.some((location) => location.status === "generating")) return "generating";
  if (locations.some((location) => location.status === "failed")) return "failed";
  if (locations.some((location) => location.status === "unvisited")) return "unvisited";
  if (locations.some((location) => location.kind === "scene" || location.status === "visited")) {
    return "visited";
  }
  return "preset";
}

export function buildRegionMap3DGraph(params: {
  regions: ScenarioMapRegion[];
  locations: RegionGraphSourceLocation[];
  selectedRegionId?: string | null;
  currentRegionId?: string | null;
  fallbackRegionId?: string;
}): { nodes: SceneMap3DNode[]; edges: SceneMap3DEdge[] } {
  const fallbackRegionId =
    params.fallbackRegionId || params.regions[0]?.id || "default_region";
  const locationsByRegion = new Map<string, RegionGraphSourceLocation[]>();
  params.locations.forEach((location) => {
    const regionId = getLocationRegionId(location, fallbackRegionId);
    const current = locationsByRegion.get(regionId) || [];
    current.push(location);
    locationsByRegion.set(regionId, current);
  });

  const explicitRegionIds = new Set(params.regions.map((region) => region.id));
  const allRegionIds = Array.from(
    new Set([...params.regions.map((region) => region.id), ...locationsByRegion.keys()]),
  );
  const regionById = new Map(params.regions.map((region) => [region.id, region]));

  const nodes = allRegionIds.map((regionId, index) => {
    const region =
      regionById.get(regionId) ||
      ({
        id: regionId,
        name: regionId === fallbackRegionId ? "默认区域" : regionId,
        order: index,
        type: "other",
      } satisfies ScenarioMapRegion);
    const regionLocations = locationsByRegion.get(regionId) || [];
    const count = regionLocations.length;
    const x =
      count > 0
        ? regionLocations.reduce((sum, location) => sum + toFiniteNumber(location.x), 0) / count
        : index * 1.4;
    const y =
      count > 0
        ? regionLocations.reduce((sum, location) => sum + toFiniteNumber(location.y), 0) / count
        : 0;
    const z =
      count > 0
        ? regionLocations.reduce((sum, location) => sum + toFiniteNumber(location.z), 0) / count
        : toFiniteNumber(region.zMin, 0);
    const descriptionParts = [
      String(region.description || "").trim(),
      count > 0 ? `${count} 个地点` : explicitRegionIds.has(regionId) ? "暂未放入地点" : "",
    ].filter(Boolean);
    return {
      id: region.id,
      kind: "preset" as const,
      label: region.name || region.id,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number(z.toFixed(2)),
      floorLabel: getRegionFloorLabel(region, regionLocations),
      roleLabel: "区域",
      status:
        region.id === params.currentRegionId
          ? "current"
          : getRegionStatus(regionLocations),
      highlighted: region.id === params.selectedRegionId,
      description: descriptionParts.join("\n"),
    } satisfies SceneMap3DNode;
  });

  const edgeIds = new Set<string>();
  const edges: SceneMap3DEdge[] = [];
  params.locations.forEach((location) => {
    const fromRegionId = getLocationRegionId(location, fallbackRegionId);
    (location.connections || []).forEach((connectionId) => {
      const target = params.locations.find((item) => item.id === connectionId);
      if (!target) return;
      const toRegionId = getLocationRegionId(target, fallbackRegionId);
      if (!toRegionId || toRegionId === fromRegionId) return;
      const edgeId = [fromRegionId, toRegionId].sort().join("__");
      if (edgeIds.has(edgeId)) return;
      edgeIds.add(edgeId);
      edges.push({
        id: `region_edge_${edgeId}`,
        fromId: fromRegionId,
        toId: toRegionId,
        kind: "preset",
        label: "区域连接",
        connectionType: "path",
      });
    });
  });

  return { nodes, edges };
}

function getPlanningSpaceElevation(
  space: ScenarioMapSpaceBlueprint,
  spaceById: Map<string, ScenarioMapSpaceBlueprint>,
  cache: Map<string, number>,
  visiting = new Set<string>(),
): number {
  const cached = cache.get(space.id);
  if (cached !== undefined) return cached;
  if (!space.parentSpaceId || !spaceById.has(space.parentSpaceId) || visiting.has(space.id)) {
    cache.set(space.id, 0);
    return 0;
  }
  visiting.add(space.id);
  const parent = spaceById.get(space.parentSpaceId)!;
  const parentElevation = getPlanningSpaceElevation(parent, spaceById, cache, visiting);
  visiting.delete(space.id);
  const relationDelta = space.parentRelation === "above"
    ? 1.4
    : space.parentRelation === "below"
      ? -1.4
      : space.parentRelation === "inside"
        ? 0.62
        : space.parentRelation === "outside"
          ? -0.62
          : space.kind === "upper"
            ? 1.4
            : space.kind === "underground"
              ? -1.4
              : 0.86;
  const elevation = Number((parentElevation + relationDelta).toFixed(2));
  cache.set(space.id, elevation);
  return elevation;
}

function orderPlanningSpaces(spaces: ScenarioMapSpaceBlueprint[]) {
  const spaceById = new Map(spaces.map((space) => [space.id, space]));
  const ordered: ScenarioMapSpaceBlueprint[] = [];
  const visited = new Set<string>();
  const visit = (space: ScenarioMapSpaceBlueprint) => {
    if (visited.has(space.id)) return;
    visited.add(space.id);
    ordered.push(space);
    spaces
      .filter((candidate) => candidate.parentSpaceId === space.id)
      .forEach(visit);
  };
  spaces
    .filter((space) => !space.parentSpaceId || !spaceById.has(space.parentSpaceId))
    .forEach(visit);
  spaces.forEach(visit);
  return ordered;
}

export function buildRegionPlanning3DGraph(params: {
  regions: ScenarioMapRegion[];
  spaces: ScenarioMapSpaceBlueprint[];
  selectedRegionId?: string | null;
}): {
  nodes: SceneMap3DNode[];
  edges: SceneMap3DEdge[];
  surfaces: SceneMap3DSurface[];
  adjacencyCount: number;
  spaceRelationCount: number;
} {
  const normalizedSpaces = params.spaces.length
    ? pruneEmptyRegionMapSpaces(params.regions, params.spaces).map((space) => ({ ...space }))
    : [{ id: ROOT_SCENARIO_MAP_SPACE_ID, name: "主地图", kind: "surface" as const }];
  const spaces = normalizedSpaces.some((space) => space.id === ROOT_SCENARIO_MAP_SPACE_ID)
    ? normalizedSpaces
    : [
        { id: ROOT_SCENARIO_MAP_SPACE_ID, name: "主地图", kind: "surface" as const },
        ...normalizedSpaces,
      ];
  const regions = params.regions.map((region) => ({ ...region }));
  if (!regions.some((region) => Array.isArray(region.connectedRegionIds))) {
    connectRegionPlanTopology(regions, spaces);
  }
  const spaceById = new Map(spaces.map((space) => [space.id, space]));
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const regionsBySpace = new Map<string, ScenarioMapRegion[]>();
  regions.forEach((region) => {
    const authoredSpaceId = String(region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID);
    const spaceId = spaceById.has(authoredSpaceId)
      ? authoredSpaceId
      : ROOT_SCENARIO_MAP_SPACE_ID;
    regionsBySpace.set(spaceId, [...(regionsBySpace.get(spaceId) || []), region]);
  });

  const orderedSpaces = orderPlanningSpaces(spaces);
  const elevationBySpace = new Map<string, number>();
  const centerBySpace = new Map<string, { x: number; y: number }>();
  const regionPositionById = new Map<string, { x: number; y: number }>();
  const surfaces: SceneMap3DSurface[] = [];
  const nodes: SceneMap3DNode[] = [];

  orderedSpaces.forEach((space, spaceIndex) => {
    const spaceRegions = regionsBySpace.get(space.id) || [];
    const localXs = spaceRegions.map((region) => toFiniteNumber(region.gridX));
    const localYs = spaceRegions.map((region) => toFiniteNumber(region.gridY));
    const localCenterX = localXs.length
      ? (Math.min(...localXs) + Math.max(...localXs)) / 2
      : 0;
    const localCenterY = localYs.length
      ? (Math.min(...localYs) + Math.max(...localYs)) / 2
      : 0;
    const parentCenter = space.parentSpaceId
      ? centerBySpace.get(space.parentSpaceId)
      : undefined;
    const parentRegionId = spaceRegions
      .map((region) => String(region.parentRegionId || ""))
      .find((regionId) => regionPositionById.has(regionId));
    const parentRegionPosition = parentRegionId
      ? regionPositionById.get(parentRegionId)
      : undefined;
    const siblings = spaces.filter((candidate) => candidate.parentSpaceId === space.parentSpaceId);
    const siblingIndex = Math.max(0, siblings.findIndex((candidate) => candidate.id === space.id));
    const siblingAngle = siblings.length > 1
      ? (Math.PI * 2 * siblingIndex) / siblings.length - Math.PI / 2
      : -Math.PI / 4;
    const siblingDistance = siblings.length > 1 ? 2.7 + Math.min(2.2, siblings.length * 0.12) : 1.8;
    const rootOffset = space.parentSpaceId ? { x: 0, y: 0 } : { x: spaceIndex * 5.5, y: 0 };
    const anchorCenter = parentRegionPosition || parentCenter;
    const center = anchorCenter
      ? {
          x: anchorCenter.x + Math.cos(siblingAngle) * siblingDistance,
          y: anchorCenter.y + Math.sin(siblingAngle) * siblingDistance,
        }
      : rootOffset;
    centerBySpace.set(space.id, center);

    const elevation = getPlanningSpaceElevation(space, spaceById, elevationBySpace);
    const localScale = 1.25;
    spaceRegions.forEach((region) => {
      const position = {
        x: center.x + (toFiniteNumber(region.gridX) - localCenterX) * localScale,
        y: center.y + (toFiniteNumber(region.gridY) - localCenterY) * localScale,
      };
      regionPositionById.set(region.id, position);
      nodes.push({
        id: region.id,
        kind: "preset",
        label: region.name || region.id,
        x: Number(position.x.toFixed(2)),
        y: Number(position.y.toFixed(2)),
        z: elevation,
        floorLabel: space.id === ROOT_SCENARIO_MAP_SPACE_ID
          ? "主地图"
          : `${space.name} · ${planningRelationLabels[space.parentRelation || "special"] || "独立空间"}`,
        roleLabel: "区域",
        status: "preset",
        highlighted: region.id === params.selectedRegionId,
        description: String(region.description || "").trim(),
      });
    });

    const minLocalX = localXs.length ? Math.min(...localXs) : -0.5;
    const maxLocalX = localXs.length ? Math.max(...localXs) : 0.5;
    const minLocalY = localYs.length ? Math.min(...localYs) : -0.5;
    const maxLocalY = localYs.length ? Math.max(...localYs) : 0.5;
    const surfaceWidth = Math.max(2.6, (maxLocalX - minLocalX) * localScale + 2.2);
    const surfaceDepth = Math.max(2.6, (maxLocalY - minLocalY) * localScale + 2.2);
    surfaces.push({
      id: `region_space_surface:${space.id}`,
      label: space.id === ROOT_SCENARIO_MAP_SPACE_ID ? "主地图" : space.name,
      x: Number(center.x.toFixed(2)),
      y: Number(center.y.toFixed(2)),
      z: elevation,
      width: Number(surfaceWidth.toFixed(2)),
      depth: Number(surfaceDepth.toFixed(2)),
      color: planningSpaceColors[space.kind],
    });
    nodes.push({
      id: `${REGION_SPACE_NODE_PREFIX}${space.id}`,
      kind: "preset",
      label: space.id === ROOT_SCENARIO_MAP_SPACE_ID ? "主地图" : space.name,
      x: Number((center.x - surfaceWidth / 2 + 0.35).toFixed(2)),
      y: Number((center.y - surfaceDepth / 2 + 0.35).toFixed(2)),
      z: elevation,
      floorLabel: planningRelationLabels[space.parentRelation || "special"] || "区域所在平面",
      roleLabel: "地图空间",
      status: "preset",
      description: space.parentSpaceId
        ? `与“${spaceById.get(space.parentSpaceId)?.name || "上一层"}”${planningRelationLabels[space.parentRelation || "special"] || "相连"}。具体入口在下一步确定。`
        : "世界的主地图平面。",
    });
  });

  const edges: SceneMap3DEdge[] = [];
  let adjacencyCount = 0;
  const hasExplicitRegionTopology = regions.some((region) => Array.isArray(region.connectedRegionIds));
  const regionByIdForEdges = new Map(regions.map((region) => [region.id, region]));
  const emittedRegionEdges = new Set<string>();
  regions.forEach((from) => {
    const targets = hasExplicitRegionTopology
      ? (from.connectedRegionIds || [])
      : regions.filter((to) =>
          to.mapSpaceId === from.mapSpaceId
          && Math.abs(toFiniteNumber(from.gridX) - toFiniteNumber(to.gridX))
            + Math.abs(toFiniteNumber(from.gridY) - toFiniteNumber(to.gridY)) === 1,
        ).map((to) => to.id);
    targets.forEach((targetId) => {
      const to = regionByIdForEdges.get(targetId);
      if (!to || to.id === from.id) return;
      const edgeKey = [from.id, to.id].sort().join("__");
      if (emittedRegionEdges.has(edgeKey)) return;
      emittedRegionEdges.add(edgeKey);
      adjacencyCount += 1;
      edges.push({
        id: `region_planning_connection:${from.id}:${to.id}`,
        fromId: from.id,
        toId: to.id,
        kind: "preset",
        label: "区域互通",
        connectionType: "region-adjacency",
      });
    });
  });

  let spaceRelationCount = 0;
  spaces.forEach((space) => {
    if (!space.parentSpaceId || !spaceById.has(space.parentSpaceId)) return;
    (regionsBySpace.get(space.id) || []).forEach((childRegion) => regionParentIds(childRegion).forEach(parentId => {
      const parentRegion = regionById.get(parentId);
      if (!parentRegion || parentRegion.mapSpaceId !== space.parentSpaceId) return;
      spaceRelationCount += 1;
      edges.push({
        id: `region_planning_space:${parentRegion.id}:${childRegion.id}`,
        fromId: parentRegion.id,
        toId: childRegion.id,
        kind: "preset",
        label: planningRelationLabels[space.parentRelation || "special"] || "空间关系",
        relation: space.parentRelation,
        connectionType: "space-relation",
        floorLabel: space.name,
      });
    }));
  });

  return { nodes, edges, surfaces, adjacencyCount, spaceRelationCount };
}
import { regionParentIds } from "../../shared/regionEntrances";
