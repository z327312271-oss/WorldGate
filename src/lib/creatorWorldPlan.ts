import { CREATOR_MAX_SCENE_EXITS } from "../../shared/creatorConnectionPolicy";
import type {
  IllustratedRegionMapTile,
  ScenarioMapPortalBlueprint,
  ScenarioMapRegion,
  ScenarioMapSpaceBlueprint,
  ScenarioPresetLocation,
} from "../types/game";
import {
  CROPPED_ILLUSTRATED_MAP_STITCH_VERSION,
  ILLUSTRATED_MAP_OVERLAP_RATIO,
  ILLUSTRATED_MAP_OVERLAP_SIZE,
  ILLUSTRATED_MAP_TILE_SIZE,
  ILLUSTRATED_MAP_SEAM_CORRECTION_VERSION,
  getMapGridNeighborCoordinate,
  MAP_GRID_DIRECTIONS,
} from "./worldExtensions";

export type CreatorConnectorTask = {
  locationId: string;
  leftLocationId: string;
  /** Equal to leftLocationId for a one-exit connector (one reference image, RULES G38). */
  rightLocationId: string;
};

export const CREATOR_ILLUSTRATED_MAP_STITCH_VERSION = CROPPED_ILLUSTRATED_MAP_STITCH_VERSION;
export const CREATOR_ILLUSTRATED_MAP_SEAM_CORRECTION_VERSION =
  ILLUSTRATED_MAP_SEAM_CORRECTION_VERSION;

export function isCurrentCreatorIllustratedMapTile(
  tile: Pick<IllustratedRegionMapTile,
    | "stitchVersion"
    | "workingCanvasSize"
    | "tileSize"
    | "contextBorder"
    | "overlapRatio"
    | "displayOverlap"
  > | null | undefined,
) {
  return Boolean(
    tile &&
    tile.stitchVersion === CREATOR_ILLUSTRATED_MAP_STITCH_VERSION &&
    tile.workingCanvasSize === ILLUSTRATED_MAP_TILE_SIZE &&
    tile.tileSize === ILLUSTRATED_MAP_TILE_SIZE &&
    tile.contextBorder === ILLUSTRATED_MAP_OVERLAP_SIZE &&
    tile.overlapRatio === ILLUSTRATED_MAP_OVERLAP_RATIO &&
    tile.displayOverlap === ILLUSTRATED_MAP_OVERLAP_RATIO,
  );
}

/**
 * The blueprint is the coordinate authority for full and partial art batches.
 * Re-centering on the current minimum would move existing art when a player
 * expands to the left or above it. The viewer handles fitting the visible map.
 */
export function buildCreatorIllustratedMapLayout<T extends ScenarioMapRegion>(regions: T[]): T[] {
  return regions.map((region) => ({
    ...region,
    gridX: Number(region.gridX) || 0,
    gridY: Number(region.gridY) || 0,
  }));
}

export function describeCreatorLocationGraphIssue(issue: string) {
  const normalized = String(issue || "").trim();
  const disconnected = normalized.match(
    /^世界路线还有\s*(\d+)\s*个地点未连接：(.+?)[。.]?$/,
  );
  if (!disconnected) {
    return { summary: normalized, detail: "" };
  }
  return {
    summary: `还有 ${disconnected[1]} 个地点没有接入开局路线（从开局地点暂时走不到）。点击“设计地点与连接”会整理具体地点路线，不会修改第二步区域地图。`,
    detail: `当前未接入：${disconnected[2]}`,
  };
}

function buildAdjacency(
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[] = [],
) {
  const ids = new Set(locations.map((location) => location.id));
  const adjacency = new Map(locations.map((location) => [location.id, new Set<string>()]));
  const connect = (left: string, right: string) => {
    if (!ids.has(left) || !ids.has(right) || left === right) return;
    adjacency.get(left)?.add(right);
    adjacency.get(right)?.add(left);
  };
  locations.forEach((location) =>
    (location.connections || []).forEach((targetId) => connect(location.id, targetId)),
  );
  portals.forEach((portal) => connect(portal.sourceLocationId, portal.targetLocationId));
  return adjacency;
}

function looksLikeEnclosedInterior(location: ScenarioPresetLocation) {
  const text = `${location.name || ""} ${location.description || ""}`.toLowerCase();
  // This is only a legacy-data fallback. Prefer the structured connectionRole
  // returned by the location-design step and keep the fallback world-neutral.
  return /(?:封闭空间|封闭区域|室内空间|建筑内部|房间|居室|起居空间|卧室|客房|内室|书房|藏书室|书库|厨房|教室|店堂|店内|店铺|酒馆|医馆|住宅内部|宅邸内部|仓库|储藏室|room|bedroom|classroom|library|shop|store|tavern|clinic|warehouse|interior|indoors|enclosed space|inside the building)/i.test(text);
}

function looksLikePublicTransition(location: ScenarioPresetLocation) {
  const text = `${location.name || ""} ${location.description || ""}`;
  return /(?:公共|对外|来访|访客|来客|接待|参拜|礼拜|仪式|集会|讲授|讲经|诊疗|问诊|往来|通行|连接|分流|通往|入口|出口|门前|门厅|山门|正门|大门|侧门|门口|门廊|门扉|大厅|前厅|正厅|本堂|讲堂|礼堂|会堂|走廊|内廊|通道|庭院|中庭|前庭|后庭|院落|墓地|街|巷|道路|路口|广场|平台|桥|码头|public|communal|visitor|reception|worship|ritual|assembly|lecture|clinic|entrance|exit|gate|doorway|lobby|hall|corridor|passage|courtyard|street|road|plaza|platform|bridge)/i.test(text);
}

function isExplicitRouteHub(location: ScenarioPresetLocation) {
  const text = `${location.name || ""} ${location.description || ""}`.toLowerCase();
  if (location.connectionRole === "leaf") return false;
  if (looksLikeEnclosedInterior(location) && !looksLikePublicTransition(location)) return false;
  if (location.connectionRole === "hub") return true;
  return /(?:主街|广场|前庭|路口|岔路|岔道|分岔|交叉(?:口|处)|枢纽|中转|换乘|站厅|中央大厅|公共大厅|集散|分流|多方向|四通八达|(?:多条|数条).{0,8}(?:道路|通路|路径).{0,8}(?:汇合|交汇|分流)|main street|plaza|forecourt|intersection|junction|fork|concourse|interchange|transit hub)/i.test(text);
}

function isEnclosedLeafLocation(location: ScenarioPresetLocation) {
  const text = `${location.name || ""} ${location.description || ""}`.toLowerCase();
  if (location.connectionRole === "leaf") return true;
  if (isExplicitRouteHub(location)) return false;
  if (looksLikePublicTransition(location)) return false;
  if (/(?:门前|入口|出口|前厅|大厅|门厅|走廊|通道|前庭|庭院|院子|街|巷|道路|路口|广场|平台|桥|码头|doorway|entrance|exit|lobby|hall|corridor|passage|courtyard|street|road|plaza)/i.test(text)) {
    return false;
  }
  return looksLikeEnclosedInterior(location);
}

function isImplausibleIndependentInteriorPair(
  left: ScenarioPresetLocation,
  right: ScenarioPresetLocation,
) {
  if (!isEnclosedLeafLocation(left) || !isEnclosedLeafLocation(right)) return false;
  const relationText = `${left.description || ""} ${right.description || ""}`;
  const explicitlyShared = /(?:同一建筑|相邻房间|内门相连|走廊相连|内部相通|直接连通|shared building|adjoining rooms|connected corridor)/i.test(relationText)
    || (Boolean(left.name) && String(right.description || "").includes(left.name))
    || (Boolean(right.name) && String(left.description || "").includes(right.name));
  return !explicitlyShared;
}

function creatorRouteEdgeKey(leftId: string, rightId: string) {
  return [leftId, rightId].sort().join("__");
}

function canServeCreatorRegionConnection(
  location: ScenarioPresetLocation,
  _targetRegionId: string,
) {
  return !isEnclosedLeafLocation(location);
}

function creatorLocationConnectionCap(_location: ScenarioPresetLocation) {
  return CREATOR_MAX_SCENE_EXITS;
}

function creatorPublicTransitionScore(location: ScenarioPresetLocation) {
  const text = `${location.name || ""} ${location.description || ""}`;
  return (location.role === "transit" ? 60 : 0)
    + (location.role === "start" ? 12 : 0)
    + (location.connectionCandidateRegionIds?.length || 0) * 16
    + (/(?:入口|出口|门前|前厅|大厅|正厅|门厅|走廊|通道|街|巷|道路|路口|广场|前庭|庭院|平台|桥|码头|边界|交界|开阔地|公共空间|集散|分流|候诊|接待|大堂|中庭|entrance|exit|lobby|hall|corridor|passage|street|road|plaza|courtyard|platform|bridge|boundary|public space|junction)/i.test(text) ? 24 : 0);
}

function prepareCreatorConnectionCapacity(
  regions: ScenarioMapRegion[],
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[] = [],
) {
  const prepared = locations.map((location) => ({ ...location }));
  const locationById = new Map(prepared.map((location) => [location.id, location]));
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const externalRelations = new Map(regions.map((region) => [region.id, new Set<string>()]));
  const addExternalRelation = (leftRegionId: string | undefined, rightRegionId: string | undefined) => {
    if (!leftRegionId || !rightRegionId || leftRegionId === rightRegionId) return;
    if (!regionById.has(leftRegionId) || !regionById.has(rightRegionId)) return;
    externalRelations.get(leftRegionId)?.add(rightRegionId);
    externalRelations.get(rightRegionId)?.add(leftRegionId);
  };

  buildCreatorRegionConnectionPairs(regions, prepared).forEach((pairKey) => {
    const [leftRegionId, rightRegionId] = pairKey.split("__");
    addExternalRelation(leftRegionId, rightRegionId);
  });
  regions.forEach((childRegion) => regionParentIds(childRegion).forEach(parentId => {
    const parentRegion = regionById.get(parentId);
    if (parentRegion && parentRegion.mapSpaceId !== childRegion.mapSpaceId) {
      addExternalRelation(parentRegion.id, childRegion.id);
    }
  }));
  portals.forEach((portal) => addExternalRelation(
    locationById.get(portal.sourceLocationId)?.regionId,
    locationById.get(portal.targetLocationId)?.regionId,
  ));

  // A cross-space portal endpoint must still have room for one local route.
  // Legacy drafts often label an otherwise open boundary as a leaf, which
  // would consume its only edge on the portal and strand the child space.
  const portalUseCount = new Map<string, number>();
  portals.forEach((portal) => {
    [portal.sourceLocationId, portal.targetLocationId].forEach((locationId) => {
      portalUseCount.set(locationId, (portalUseCount.get(locationId) || 0) + 1);
    });
  });
  prepared.forEach((location) => {
    const useCount = portalUseCount.get(location.id) || 0;
    if (!useCount || looksLikeEnclosedInterior(location)) return;
    if (useCount >= 2) {
      location.connectionRole = "hub";
    } else if (location.connectionRole === "leaf") {
      location.connectionRole = "ordinary";
    }
  });

  const locationOrder = new Map(prepared.map((location, index) => [location.id, index]));
  regions.forEach((region) => {
    const localLocations = prepared.filter((location) => location.regionId === region.id);
    if (!localLocations.length) return;
    const requiredDegree = 2 * Math.max(0, localLocations.length - 1)
      + (externalRelations.get(region.id)?.size || 0);
    let availableDegree = localLocations.reduce(
      (sum, location) => sum + creatorLocationConnectionCap(location),
      0,
    );
    if (availableDegree >= requiredDegree) return;

    const sortCandidates = (candidates: ScenarioPresetLocation[]) => candidates.sort((left, right) =>
      creatorPublicTransitionScore(right) - creatorPublicTransitionScore(left)
      || (locationOrder.get(left.id) || 0) - (locationOrder.get(right.id) || 0));
    const promote = (location: ScenarioPresetLocation, connectionRole: "ordinary" | "hub") => {
      const before = creatorLocationConnectionCap(location);
      location.connectionRole = connectionRole;
      availableDegree += creatorLocationConnectionCap(location) - before;
    };

    sortCandidates(localLocations.filter((location) =>
      !looksLikeEnclosedInterior(location)
      && location.connectionRole !== "leaf"
      && !isExplicitRouteHub(location)))
      .some((location) => {
        promote(location, "hub");
        return availableDegree >= requiredDegree;
      });
    if (availableDegree >= requiredDegree) return;

    const flexibleLeaves = sortCandidates(localLocations.filter((location) =>
      location.connectionRole === "leaf"
      && (!looksLikeEnclosedInterior(location) || creatorPublicTransitionScore(location) >= 24)
      && (location.role === "transit"
        || Boolean(location.connectionCandidateRegionIds?.length)
        || creatorPublicTransitionScore(location) >= 24)));
    flexibleLeaves.some((location) => {
      promote(location, "ordinary");
      return availableDegree >= requiredDegree;
    });
    if (availableDegree >= requiredDegree) return;
    flexibleLeaves.some((location) => {
      if (location.connectionRole === "ordinary") promote(location, "hub");
      return availableDegree >= requiredDegree;
    });
  });
  return prepared;
}

function creatorRouteEndpointScore(
  location: ScenarioPresetLocation,
  ownRegion: ScenarioMapRegion,
  otherRegion: ScenarioMapRegion,
) {
  const text = `${location.name || ""} ${location.description || ""}`;
  let score = 0;
  if (location.role === "transit") score += 18;
  if (/(?:入口|出口|门厅|街|路|道|桥|岸|渡口|码头|关口|洞口|隧道|阶梯|楼梯|前庭|广场|平台|走廊|通道|交叉口|岔路|分岔)/i.test(text)) score += 12;
  if (/(?:卧室|起居室|书房|厨房|教室|客房|内室|浴室|储藏室|仓库)/i.test(text)) score -= 18;

  if (ownRegion.mapSpaceId === otherRegion.mapSpaceId) {
    const dx = Number(otherRegion.gridX || 0) - Number(ownRegion.gridX || 0);
    const dy = Number(otherRegion.gridY || 0) - Number(ownRegion.gridY || 0);
    const markerX = Number.isFinite(Number(location.markerX)) ? Number(location.markerX) : 0.5;
    const markerY = Number.isFinite(Number(location.markerY)) ? Number(location.markerY) : 0.5;
    if (Math.abs(dx) >= Math.abs(dy) && dx !== 0) score += (dx > 0 ? markerX : 1 - markerX) * 8;
    if (Math.abs(dy) > Math.abs(dx) && dy !== 0) score += (dy > 0 ? markerY : 1 - markerY) * 8;
  }
  return score;
}

function creatorRouteDistanceScore(left: ScenarioPresetLocation, right: ScenarioPresetLocation) {
  const leftX = Number.isFinite(Number(left.markerX)) ? Number(left.markerX) : 0.5;
  const leftY = Number.isFinite(Number(left.markerY)) ? Number(left.markerY) : 0.5;
  const rightX = Number.isFinite(Number(right.markerX)) ? Number(right.markerX) : 0.5;
  const rightY = Number.isFinite(Number(right.markerY)) ? Number(right.markerY) : 0.5;
  return -((leftX - rightX) ** 2 + (leftY - rightY) ** 2);
}

export function stabilizeCreatorLocationGraph(
  regions: ScenarioMapRegion[],
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[] = [],
) {
  locations = prepareCreatorConnectionCapacity(regions, locations, portals);
  if (locations.length < 2) return locations;

  const locationById = new Map(locations.map((location) => [location.id, location]));
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const locationsByRegion = new Map(
    regions.map((region) => [region.id, locations.filter((location) => location.regionId === region.id)]),
  );
  const locationOrder = new Map(locations.map((location, index) => [location.id, index]));
  const originalEdges = new Set<string>();
  locations.forEach((location) => (location.connections || []).forEach((targetId) => {
    if (locationById.has(targetId) && targetId !== location.id) {
      originalEdges.add(creatorRouteEdgeKey(location.id, targetId));
    }
  }));

  const adjacency = new Map(locations.map((location) => [location.id, new Set<string>()]));
  const cap = creatorLocationConnectionCap;
  const connect = (leftId: string, rightId: string) => {
    if (!locationById.has(leftId) || !locationById.has(rightId) || leftId === rightId) return;
    adjacency.get(leftId)?.add(rightId);
    adjacency.get(rightId)?.add(leftId);
  };

  const validPortals = portals.filter((portal) => {
    const source = locationById.get(portal.sourceLocationId);
    const target = locationById.get(portal.targetLocationId);
    return source
      && target
      && source.regionId !== target.regionId
      && canServeCreatorRegionConnection(source, target.regionId || "")
      && canServeCreatorRegionConnection(target, source.regionId || "");
  });
  validPortals.forEach((portal) => connect(portal.sourceLocationId, portal.targetLocationId));

  const findLocalTree = (
    localLocations: ScenarioPresetLocation[],
    externalDegree: Map<string, number>,
  ): Array<[string, string]> | null => {
    if (localLocations.length < 2) return [];
    const localIds = new Set(localLocations.map((location) => location.id));
    const internalDegree = new Map(localLocations.map((location) => [location.id, 0]));
    const selected: Array<[string, string]> = [];
    const edges = localLocations.flatMap((left, leftIndex) =>
      localLocations.slice(leftIndex + 1).flatMap((right) => {
        if (isImplausibleIndependentInteriorPair(left, right)) return [];
        const score = (originalEdges.has(creatorRouteEdgeKey(left.id, right.id)) ? 1000 : 0)
          + creatorRouteDistanceScore(left, right)
          - Math.abs((locationOrder.get(left.id) || 0) - (locationOrder.get(right.id) || 0)) * 0.001;
        return [{ leftId: left.id, rightId: right.id, score }];
      }),
    ).sort((left, right) => right.score - left.score);

    if (localLocations.some((location) => cap(location) - (externalDegree.get(location.id) || 0) < 1)) {
      return null;
    }
    const availableDegree = localLocations.reduce(
      (sum, location) => sum + cap(location) - (externalDegree.get(location.id) || 0),
      0,
    );
    if (availableDegree < 2 * (localLocations.length - 1)) return null;

    const components = () => {
      const result: string[][] = [];
      const remaining = new Set(localIds);
      const selectedAdjacency = new Map(localLocations.map((location) => [location.id, new Set<string>()]));
      selected.forEach(([leftId, rightId]) => {
        selectedAdjacency.get(leftId)?.add(rightId);
        selectedAdjacency.get(rightId)?.add(leftId);
      });
      while (remaining.size) {
        const first = remaining.values().next().value as string;
        const component: string[] = [];
        const pending = [first];
        while (pending.length) {
          const id = pending.pop()!;
          if (!remaining.delete(id)) continue;
          component.push(id);
          selectedAdjacency.get(id)?.forEach((nextId) => {
            if (remaining.has(nextId)) pending.push(nextId);
          });
        }
        result.push(component);
      }
      return result;
    };

    const search = (): boolean => {
      const currentComponents = components();
      if (currentComponents.length === 1) return true;
      const componentIndex = new Map<string, number>();
      currentComponents.forEach((component, index) => component.forEach((id) => componentIndex.set(id, index)));
      const usableEdges = edges.filter((edge) => {
        if (componentIndex.get(edge.leftId) === componentIndex.get(edge.rightId)) return false;
        const left = locationById.get(edge.leftId)!;
        const right = locationById.get(edge.rightId)!;
        return (externalDegree.get(edge.leftId) || 0) + (internalDegree.get(edge.leftId) || 0) < cap(left)
          && (externalDegree.get(edge.rightId) || 0) + (internalDegree.get(edge.rightId) || 0) < cap(right);
      });
      if (!usableEdges.length) return false;
      if (currentComponents.some((component, index) => !usableEdges.some((edge) =>
        componentIndex.get(edge.leftId) === index || componentIndex.get(edge.rightId) === index))) return false;

      const constrainedComponent = currentComponents
        .map((component, index) => ({
          index,
          edgeCount: usableEdges.filter((edge) =>
            componentIndex.get(edge.leftId) === index || componentIndex.get(edge.rightId) === index).length,
        }))
        .sort((left, right) => left.edgeCount - right.edgeCount || left.index - right.index)[0];
      const candidates = usableEdges.filter((edge) =>
        componentIndex.get(edge.leftId) === constrainedComponent.index
        || componentIndex.get(edge.rightId) === constrainedComponent.index);
      for (const edge of candidates) {
        selected.push([edge.leftId, edge.rightId]);
        internalDegree.set(edge.leftId, (internalDegree.get(edge.leftId) || 0) + 1);
        internalDegree.set(edge.rightId, (internalDegree.get(edge.rightId) || 0) + 1);
        if (search()) return true;
        selected.pop();
        internalDegree.set(edge.leftId, (internalDegree.get(edge.leftId) || 0) - 1);
        internalDegree.set(edge.rightId, (internalDegree.get(edge.rightId) || 0) - 1);
      }
      return false;
    };

    return search() ? [...selected] : null;
  };

  // A legacy location draft can mark too many places as independent interior
  // leaves. In that case the strict room-to-public-space rule may make a
  // mathematically valid bounded tree appear impossible. Keep the strict
  // result whenever it exists; only this deterministic fallback relaxes the
  // pair preference inside one region, never the region topology or degree cap.
  const findRelaxedLocalTree = (
    localLocations: ScenarioPresetLocation[],
    externalDegree: Map<string, number>,
  ): Array<[string, string]> | null => {
    if (localLocations.length < 2) return [];
    const localIds = new Set(localLocations.map((location) => location.id));
    const internalDegree = new Map(localLocations.map((location) => [location.id, 0]));
    const selected: Array<[string, string]> = [];
    const edges = localLocations.flatMap((left, leftIndex) =>
      localLocations.slice(leftIndex + 1).map((right) => {
        const score = (originalEdges.has(creatorRouteEdgeKey(left.id, right.id)) ? 1000 : 0)
          + creatorRouteDistanceScore(left, right)
          - (isImplausibleIndependentInteriorPair(left, right) ? 120 : 0)
          - Math.abs((locationOrder.get(left.id) || 0) - (locationOrder.get(right.id) || 0)) * 0.001;
        return { leftId: left.id, rightId: right.id, score };
      }),
    ).sort((left, right) => right.score - left.score);
    if (localLocations.some((location) => cap(location) - (externalDegree.get(location.id) || 0) < 1)) {
      return null;
    }
    const availableDegree = localLocations.reduce(
      (sum, location) => sum + cap(location) - (externalDegree.get(location.id) || 0),
      0,
    );
    if (availableDegree < 2 * (localLocations.length - 1)) return null;

    const components = () => {
      const result: string[][] = [];
      const remaining = new Set(localIds);
      const selectedAdjacency = new Map(localLocations.map((location) => [location.id, new Set<string>()]));
      selected.forEach(([leftId, rightId]) => {
        selectedAdjacency.get(leftId)?.add(rightId);
        selectedAdjacency.get(rightId)?.add(leftId);
      });
      while (remaining.size) {
        const first = remaining.values().next().value as string;
        const component: string[] = [];
        const pending = [first];
        while (pending.length) {
          const id = pending.pop()!;
          if (!remaining.delete(id)) continue;
          component.push(id);
          selectedAdjacency.get(id)?.forEach((nextId) => {
            if (remaining.has(nextId)) pending.push(nextId);
          });
        }
        result.push(component);
      }
      return result;
    };
    const search = (): boolean => {
      const currentComponents = components();
      if (currentComponents.length === 1) return true;
      const componentIndex = new Map<string, number>();
      currentComponents.forEach((component, index) => component.forEach((id) => componentIndex.set(id, index)));
      const usableEdges = edges.filter((edge) => {
        if (componentIndex.get(edge.leftId) === componentIndex.get(edge.rightId)) return false;
        const left = locationById.get(edge.leftId)!;
        const right = locationById.get(edge.rightId)!;
        return (externalDegree.get(edge.leftId) || 0) + (internalDegree.get(edge.leftId) || 0) < cap(left)
          && (externalDegree.get(edge.rightId) || 0) + (internalDegree.get(edge.rightId) || 0) < cap(right);
      });
      if (!usableEdges.length) return false;
      const constrainedComponent = currentComponents
        .map((component, index) => ({
          index,
          edgeCount: usableEdges.filter((edge) =>
            componentIndex.get(edge.leftId) === index || componentIndex.get(edge.rightId) === index).length,
        }))
        .sort((left, right) => left.edgeCount - right.edgeCount || left.index - right.index)[0];
      const candidates = usableEdges.filter((edge) =>
        componentIndex.get(edge.leftId) === constrainedComponent.index
        || componentIndex.get(edge.rightId) === constrainedComponent.index);
      for (const edge of candidates) {
        selected.push([edge.leftId, edge.rightId]);
        internalDegree.set(edge.leftId, (internalDegree.get(edge.leftId) || 0) + 1);
        internalDegree.set(edge.rightId, (internalDegree.get(edge.rightId) || 0) + 1);
        if (search()) return true;
        selected.pop();
        internalDegree.set(edge.leftId, (internalDegree.get(edge.leftId) || 0) - 1);
        internalDegree.set(edge.rightId, (internalDegree.get(edge.rightId) || 0) - 1);
      }
      return false;
    };
    return search() ? [...selected] : null;
  };

  const requiredPairTasks = [...buildCreatorRegionConnectionPairs(regions, locations)]
    .map((pairKey) => {
      const [leftRegionId, rightRegionId] = pairKey.split("__");
      return { pairKey, leftRegionId, rightRegionId };
    })
    .filter(({ pairKey }) => !validPortals.some((portal) => {
      const sourceRegionId = locationById.get(portal.sourceLocationId)?.regionId || "";
      const targetRegionId = locationById.get(portal.targetLocationId)?.regionId || "";
      return creatorRouteEdgeKey(sourceRegionId, targetRegionId) === pairKey;
    }));
  const endpointByRegionAndPair = new Map<string, string>();

  for (const region of regions) {
    const localLocations = locationsByRegion.get(region.id) || [];
    if (!localLocations.length) continue;
    const tasks = requiredPairTasks
      .filter((task) => task.leftRegionId === region.id || task.rightRegionId === region.id)
      .map((task) => ({
        ...task,
        targetRegionId: task.leftRegionId === region.id ? task.rightRegionId : task.leftRegionId,
      }))
      .sort((left, right) => {
        const candidateCount = (task: typeof left) => localLocations.filter((location) =>
          location.connectionCandidateRegionIds?.includes(task.targetRegionId)).length;
        return candidateCount(left) - candidateCount(right) || left.pairKey.localeCompare(right.pairKey);
      });
    const externalDegree = new Map(
      localLocations.map((location) => [location.id, adjacency.get(location.id)?.size || 0]),
    );
    const chosen = new Map<string, string>();
    const assign = (taskIndex: number): boolean => {
      if (taskIndex >= tasks.length) {
        return (findLocalTree(localLocations, externalDegree)
          || findRelaxedLocalTree(localLocations, externalDegree)) !== null;
      }
      const task = tasks[taskIndex];
      const targetRegion = regionById.get(task.targetRegionId);
      if (!targetRegion) return false;
      const candidates = localLocations
        .filter((location) => canServeCreatorRegionConnection(location, task.targetRegionId))
        .filter((location) => {
          const reserveForLocalRoute = localLocations.length > 1 ? 1 : 0;
          return (externalDegree.get(location.id) || 0) < cap(location) - reserveForLocalRoute;
        })
        .sort((left, right) => {
          const score = (location: ScenarioPresetLocation) => {
            const keptRoute = (location.connections || []).some((targetId) =>
              locationById.get(targetId)?.regionId === task.targetRegionId);
            return (keptRoute ? 1000 : 0)
              + (location.connectionCandidateRegionIds?.includes(task.targetRegionId) ? 80 : 0)
              + creatorRouteEndpointScore(location, region, targetRegion)
              - (externalDegree.get(location.id) || 0) * 30;
          };
          return score(right) - score(left)
            || (locationOrder.get(left.id) || 0) - (locationOrder.get(right.id) || 0);
        });
      for (const location of candidates) {
        externalDegree.set(location.id, (externalDegree.get(location.id) || 0) + 1);
        chosen.set(task.pairKey, location.id);
        const remainingExternalTasks = tasks.length - taskIndex - 1;
        const remainingCapacity = localLocations.reduce(
          (sum, candidate) => sum + cap(candidate) - (externalDegree.get(candidate.id) || 0),
          0,
        );
        if (
          remainingCapacity >= remainingExternalTasks + 2 * Math.max(0, localLocations.length - 1)
          && assign(taskIndex + 1)
        ) return true;
        chosen.delete(task.pairKey);
        externalDegree.set(location.id, (externalDegree.get(location.id) || 0) - 1);
      }
      return false;
    };
    if (assign(0)) {
      chosen.forEach((locationId, pairKey) =>
        endpointByRegionAndPair.set(`${region.id}::${pairKey}`, locationId));
    }
  }

  requiredPairTasks.forEach((task) => {
    const leftId = endpointByRegionAndPair.get(`${task.leftRegionId}::${task.pairKey}`);
    const rightId = endpointByRegionAndPair.get(`${task.rightRegionId}::${task.pairKey}`);
    if (leftId && rightId) connect(leftId, rightId);
  });

  for (const region of regions) {
    const localLocations = locationsByRegion.get(region.id) || [];
    const externalDegree = new Map(
      localLocations.map((location) => [
        location.id,
        [...(adjacency.get(location.id) || [])].filter((targetId) =>
          locationById.get(targetId)?.regionId !== region.id).length,
      ]),
    );
    const localTree = findLocalTree(localLocations, externalDegree)
      || findRelaxedLocalTree(localLocations, externalDegree);
    localTree?.forEach(([leftId, rightId]) => connect(leftId, rightId));
  }

  return locations.map((location) => ({
    ...location,
    connections: [...(adjacency.get(location.id) || [])],
  }));
}

export function buildCreatorProgrammaticConnectionCandidate(
  regions: ScenarioMapRegion[],
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[] = [],
  mapSpaces: ScenarioMapSpaceBlueprint[] = [],
) {
  const capacityPreparedLocations = prepareCreatorConnectionCapacity(regions, locations, portals);
  const mapPortals = buildCreatorProgrammaticMapPortals(
    regions,
    capacityPreparedLocations,
    portals,
    mapSpaces,
  );
  const stabilizedLocations = stabilizeCreatorLocationGraph(
    regions,
    capacityPreparedLocations,
    mapPortals,
  );
  if (validateCreatorLocationGraph(regions, stabilizedLocations, mapPortals).length > 0) {
    try {
      return buildCreatorEmergencyConnectionCandidate(
        regions,
        locations,
        mapPortals.length ? mapPortals : portals,
        mapSpaces,
      );
    } catch {
      // Keep the first deterministic candidate for diagnostics when the
      // stricter whole-world solver cannot satisfy a legacy draft.
    }
  }
  return {
    locations: stabilizedLocations,
    routePairs: buildCreatorRoutePairs(stabilizedLocations),
    mapPortals,
  };
}

export function buildCreatorEmergencyConnectionCandidate(
  regions: ScenarioMapRegion[],
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[] = [],
  mapSpaces: ScenarioMapSpaceBlueprint[] = [],
) {
  if (!regions.length || !locations.length) {
    throw new Error("应急接通需要已经完成的区域和地点文字。");
  }
  const prepared = prepareCreatorConnectionCapacity(
    regions,
    locations.map((location) => ({
      ...location,
      connections: [],
      connectionRole: location.connectionRole === "leaf" && looksLikePublicTransition(location)
        ? "ordinary"
        : location.connectionRole,
    })),
    [],
  );
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const locationById = new Map(prepared.map((location) => [location.id, location]));
  const locationOrder = new Map(prepared.map((location, index) => [location.id, index]));
  const locationsByRegion = new Map(
    regions.map((region) => [region.id, prepared.filter((location) => location.regionId === region.id)]),
  );
  regions.forEach((region) => {
    if (!(locationsByRegion.get(region.id)?.length)) {
      throw new Error(`“${region.name}”还没有具体地点，无法应急接通。`);
    }
  });

  type EmergencyTask = {
    key: string;
    leftRegionId: string;
    rightRegionId: string;
    kind: "route" | "portal";
    parentRegionId?: string;
    childRegionId?: string;
    existingPortal?: ScenarioMapPortalBlueprint;
  };
  const tasks = new Map<string, EmergencyTask>();
  const addTask = (task: EmergencyTask) => {
    const existing = tasks.get(task.key);
    if (!existing || task.kind === "portal") tasks.set(task.key, task);
  };
  buildCreatorRegionConnectionPairs(regions, prepared).forEach((pairKey) => {
    const [leftRegionId, rightRegionId] = pairKey.split("__");
    addTask({ key: pairKey, leftRegionId, rightRegionId, kind: "route" });
  });
  regions.forEach((childRegion) => regionParentIds(childRegion).forEach(parentId => {
    const parentRegion = regionById.get(parentId);
    if (!parentRegion || parentRegion.mapSpaceId === childRegion.mapSpaceId) return;
    const key = creatorRouteEdgeKey(parentRegion.id, childRegion.id);
    const existingPortal = portals.find((portal) => {
      const source = locationById.get(portal.sourceLocationId);
      const target = locationById.get(portal.targetLocationId);
      return source?.regionId === parentRegion.id && target?.regionId === childRegion.id;
    });
    addTask({
      key,
      leftRegionId: parentRegion.id,
      rightRegionId: childRegion.id,
      kind: "portal",
      parentRegionId: parentRegion.id,
      childRegionId: childRegion.id,
      existingPortal,
    });
  }));

  const regionComponents = () => {
    const adjacency = new Map(regions.map((region) => [region.id, new Set<string>()]));
    tasks.forEach((task) => {
      adjacency.get(task.leftRegionId)?.add(task.rightRegionId);
      adjacency.get(task.rightRegionId)?.add(task.leftRegionId);
    });
    const remaining = new Set(regions.map((region) => region.id));
    const components: string[][] = [];
    while (remaining.size) {
      const first = remaining.values().next().value as string;
      const component: string[] = [];
      const pending = [first];
      while (pending.length) {
        const regionId = pending.pop()!;
        if (!remaining.delete(regionId)) continue;
        component.push(regionId);
        adjacency.get(regionId)?.forEach((targetId) => {
          if (remaining.has(targetId)) pending.push(targetId);
        });
      }
      components.push(component);
    }
    return components;
  };
  while (regionComponents().length > 1) {
    const components = regionComponents();
    const connected = new Set(components[0]);
    const disconnected = new Set(components[1]);
    const candidates = regions.flatMap((left) => regions.flatMap((right) => {
      if (!connected.has(left.id) || !disconnected.has(right.id)) return [];
      const sameSpace = (left.mapSpaceId || "map_space_surface") === (right.mapSpaceId || "map_space_surface");
      const distance = Math.abs(Number(left.gridX || 0) - Number(right.gridX || 0))
        + Math.abs(Number(left.gridY || 0) - Number(right.gridY || 0));
      return [{ left, right, score: (sameSpace ? 1000 : 0) - distance }];
    })).sort((left, right) => right.score - left.score);
    const candidate = candidates[0];
    if (!candidate) throw new Error("第二步区域关系彼此断开，程序无法选择补接区域。");
    const key = creatorRouteEdgeKey(candidate.left.id, candidate.right.id);
    addTask({
      key,
      leftRegionId: candidate.left.id,
      rightRegionId: candidate.right.id,
      kind: "route",
    });
  }

  const taskEndpointByRegion = new Map<string, string>();
  const externalDegree = new Map(prepared.map((location) => [location.id, 0]));
  regions.forEach((region) => {
    const localLocations = locationsByRegion.get(region.id) || [];
    const incidentTasks = [...tasks.values()].filter((task) =>
      task.leftRegionId === region.id || task.rightRegionId === region.id);
    incidentTasks.forEach((task) => {
      const targetRegionId = task.leftRegionId === region.id ? task.rightRegionId : task.leftRegionId;
      const preferredPortalId = task.existingPortal
        ? task.parentRegionId === region.id
          ? task.existingPortal.sourceLocationId
          : task.existingPortal.targetLocationId
        : "";
      const candidates = localLocations
        .filter((location) => {
          const maximumExternalDegree = localLocations.length > 1 ? 2 : 3;
          return (externalDegree.get(location.id) || 0) < maximumExternalDegree;
        })
        .sort((left, right) => {
          const score = (location: ScenarioPresetLocation) =>
            (location.id === preferredPortalId ? 10000 : 0)
            + (location.connectionCandidateRegionIds?.includes(targetRegionId) ? 500 : 0)
            + (!isEnclosedLeafLocation(location) ? 200 : 0)
            + creatorPublicTransitionScore(location)
            - (externalDegree.get(location.id) || 0) * 120;
          return score(right) - score(left)
            || (locationOrder.get(left.id) || 0) - (locationOrder.get(right.id) || 0);
        });
      const endpoint = candidates[0];
      if (!endpoint) {
        throw new Error(`“${region.name}”没有足够的入口容量来接通全部区域关系。`);
      }
      taskEndpointByRegion.set(`${region.id}::${task.key}`, endpoint.id);
      externalDegree.set(endpoint.id, (externalDegree.get(endpoint.id) || 0) + 1);
    });
  });

  const adjacency = new Map(prepared.map((location) => [location.id, new Set<string>()]));
  const connect = (leftId: string, rightId: string) => {
    if (!locationById.has(leftId) || !locationById.has(rightId) || leftId === rightId) return;
    adjacency.get(leftId)?.add(rightId);
    adjacency.get(rightId)?.add(leftId);
  };
  tasks.forEach((task) => {
    const leftId = taskEndpointByRegion.get(`${task.leftRegionId}::${task.key}`);
    const rightId = taskEndpointByRegion.get(`${task.rightRegionId}::${task.key}`);
    if (!leftId || !rightId) throw new Error("应急连接端点分配不完整。");
    connect(leftId, rightId);
  });

  regions.forEach((region) => {
    const localLocations = locationsByRegion.get(region.id) || [];
    if (localLocations.length < 2) return;
    const strictLeaves = localLocations.filter(isEnclosedLeafLocation);
    const coreLocations = localLocations.filter((location) => !strictLeaves.includes(location));
    if (!coreLocations.length) {
      localLocations.slice(1).forEach((location, index) =>
        connect(localLocations[index].id, location.id));
      return;
    }

    const endpointCandidates = [...coreLocations].sort((left, right) =>
      (externalDegree.get(right.id) || 0) - (externalDegree.get(left.id) || 0)
      || creatorPublicTransitionScore(right) - creatorPublicTransitionScore(left)
      || (locationOrder.get(left.id) || 0) - (locationOrder.get(right.id) || 0));
    const firstEndpoint = endpointCandidates[0];
    const secondEndpoint = endpointCandidates.find((location) => location.id !== firstEndpoint.id);
    const interior = coreLocations
      .filter((location) => location.id !== firstEndpoint.id && location.id !== secondEndpoint?.id)
      .sort((left, right) =>
        Number(left.x || 0) - Number(right.x || 0)
        || Number(left.y || 0) - Number(right.y || 0)
        || (locationOrder.get(left.id) || 0) - (locationOrder.get(right.id) || 0));
    const corePath = secondEndpoint
      ? [firstEndpoint, ...interior, secondEndpoint]
      : [firstEndpoint];
    corePath.slice(1).forEach((location, index) => connect(corePath[index].id, location.id));

    strictLeaves.forEach((leaf) => {
      const candidates = coreLocations
        .filter((location) => {
          const currentDegree = adjacency.get(location.id)?.size || 0;
          return currentDegree < 3;
        })
        .sort((left, right) =>
          (adjacency.get(left.id)?.size || 0) - (adjacency.get(right.id)?.size || 0)
          || creatorPublicTransitionScore(right) - creatorPublicTransitionScore(left)
          || (locationOrder.get(left.id) || 0) - (locationOrder.get(right.id) || 0));
      const parent = candidates[0];
      if (!parent) {
        throw new Error(`“${region.name}”的单入口地点过多，现有公共地点不足以在 3 个出口以内接通。`);
      }
      connect(parent.id, leaf.id);
    });
  });

  let connectedLocations: ScenarioPresetLocation[] = prepared.map((location) => {
    const degree = adjacency.get(location.id)?.size || 0;
    return {
      ...location,
      connectionRole: degree >= 3 ? "hub" as const : degree <= 1 ? "leaf" as const : "ordinary" as const,
      connections: [...(adjacency.get(location.id) || [])],
    };
  });
  connectedLocations = assignCreatorSceneGenerationModes(connectedLocations, []);
  const spaceById = new Map(mapSpaces.map((space) => [space.id, space]));
  const mapPortals = [...tasks.values()].flatMap((task) => {
    if (task.kind !== "portal" || !task.parentRegionId || !task.childRegionId) return [];
    const parentRegion = regionById.get(task.parentRegionId);
    const childRegion = regionById.get(task.childRegionId);
    const sourceLocationId = taskEndpointByRegion.get(`${task.parentRegionId}::${task.key}`);
    const targetLocationId = taskEndpointByRegion.get(`${task.childRegionId}::${task.key}`);
    if (!parentRegion || !childRegion || !sourceLocationId || !targetLocationId) return [];
    const existing = task.existingPortal;
    return [{
      id: existing?.id || `creator_emergency_portal_${task.childRegionId}`,
      parentSpaceId: parentRegion.mapSpaceId || "map_space_surface",
      childSpaceId: childRegion.mapSpaceId || "",
      sourceLocationId,
      targetLocationId,
      direction: existing?.direction || creatorPortalDirection(spaceById.get(childRegion.mapSpaceId || "")),
      label: existing?.label || `前往${childRegion.name}`,
      visibleFeature: existing?.visibleFeature || `通往${childRegion.name}的入口`,
      ...(existing?.gameplayRule ? { gameplayRule: existing.gameplayRule } : {}),
    } satisfies ScenarioMapPortalBlueprint];
  });
  const issues = validateCreatorLocationGraph(regions, connectedLocations, mapPortals);
  if (issues.length) {
    throw new Error(`程序应急接通仍未通过：${issues.slice(0, 3).join("；")}`);
  }
  return {
    locations: connectedLocations,
    routePairs: buildCreatorRoutePairs(connectedLocations),
    mapPortals,
  };
}

function creatorPortalDirection(space: ScenarioMapSpaceBlueprint | undefined) {
  if (space?.parentRelation === "above" || space?.kind === "upper") return "up" as const;
  if (space?.parentRelation === "below" || space?.kind === "underground") return "down" as const;
  if (space?.parentRelation === "special" || space?.kind === "special") return "special" as const;
  return "inward" as const;
}

export function buildCreatorProgrammaticMapPortals(
  regions: ScenarioMapRegion[],
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[] = [],
  mapSpaces: ScenarioMapSpaceBlueprint[] = [],
) {
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const spaceById = new Map(mapSpaces.map((space) => [space.id, space]));
  const locationsByRegion = new Map(
    regions.map((region) => [region.id, locations.filter((location) => location.regionId === region.id)]),
  );
  const portalDegree = new Map(locations.map((location) => [location.id, 0]));
  const result: ScenarioMapPortalBlueprint[] = [];
  const usedChildSpaces = new Set<string>();

  const addPortal = (portal: ScenarioMapPortalBlueprint) => {
    if (usedChildSpaces.has(portal.childSpaceId)) return;
    usedChildSpaces.add(portal.childSpaceId);
    result.push(portal);
    portalDegree.set(portal.sourceLocationId, (portalDegree.get(portal.sourceLocationId) || 0) + 1);
    portalDegree.set(portal.targetLocationId, (portalDegree.get(portal.targetLocationId) || 0) + 1);
  };
  const canTakePortalEndpoint = (location: ScenarioPresetLocation, ownRegion: ScenarioMapRegion) => {
    const localCount = locationsByRegion.get(ownRegion.id)?.length || 0;
    const reserveForLocalRoute = localCount > 1 ? 1 : 0;
    return (portalDegree.get(location.id) || 0)
      < Math.max(0, creatorLocationConnectionCap(location) - reserveForLocalRoute);
  };

  const crossSpaceRelations = regions.flatMap((childRegion) => regionParentIds(childRegion).flatMap(parentId => {
    const parentRegion = regionById.get(parentId);
    return parentRegion && parentRegion.mapSpaceId !== childRegion.mapSpaceId
      ? [{ parentRegion, childRegion }]
      : [];
  }));

  crossSpaceRelations.forEach(({ parentRegion, childRegion }) => {
    const existing = portals.find((portal) => {
      const source = locationById.get(portal.sourceLocationId);
      const target = locationById.get(portal.targetLocationId);
      return portal.parentSpaceId === parentRegion.mapSpaceId
        && portal.childSpaceId === childRegion.mapSpaceId
        && source?.regionId === parentRegion.id
        && target?.regionId === childRegion.id
        && canServeCreatorRegionConnection(source, childRegion.id)
        && canServeCreatorRegionConnection(target, parentRegion.id)
        && canTakePortalEndpoint(source, parentRegion)
        && canTakePortalEndpoint(target, childRegion);
    });
    if (existing) addPortal(existing);
  });

  const pickEndpoint = (
    candidates: ScenarioPresetLocation[],
    ownRegion: ScenarioMapRegion,
    otherRegion: ScenarioMapRegion,
  ) => candidates
    .filter((location) => canServeCreatorRegionConnection(
      location,
      otherRegion.id,
    ))
    .filter((location) => canTakePortalEndpoint(location, ownRegion))
    .sort((left, right) => {
      const score = (location: ScenarioPresetLocation) =>
        creatorRouteEndpointScore(location, ownRegion, otherRegion)
        + (location.connectionCandidateRegionIds?.includes(otherRegion.id) ? 40 : 0)
        - (portalDegree.get(location.id) || 0) * 30;
      return score(right) - score(left);
    })[0];

  crossSpaceRelations.forEach(({ parentRegion, childRegion }) => {
    if (usedChildSpaces.has(childRegion.mapSpaceId || "")) return;
    const source = pickEndpoint(locationsByRegion.get(parentRegion.id) || [], parentRegion, childRegion);
    const target = pickEndpoint(locationsByRegion.get(childRegion.id) || [], childRegion, parentRegion);
    if (!source || !target) return;
    const childSpace = spaceById.get(childRegion.mapSpaceId || "");
    addPortal({
      id: `creator_portal_${childRegion.mapSpaceId || childRegion.id}`,
      parentSpaceId: parentRegion.mapSpaceId || "map_space_surface",
      childSpaceId: childRegion.mapSpaceId || "",
      sourceLocationId: source.id,
      targetLocationId: target.id,
      direction: creatorPortalDirection(childSpace),
      label: `前往${childRegion.name}`,
      visibleFeature: `通往${childRegion.name}的入口`,
    });
  });

  return result;
}

export function buildCreatorRoutePairs(locations: ScenarioPresetLocation[]) {
  const seen = new Set<string>();
  return locations.flatMap((location) =>
    (location.connections || []).flatMap((targetId) => {
      if (!locations.some((candidate) => candidate.id === targetId)) return [];
      const key = [location.id, targetId].sort().join("__");
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ sourceLocationId: location.id, targetLocationId: targetId }];
    }),
  );
}

export function applyCreatorRouteReview(
  locations: ScenarioPresetLocation[],
  review: unknown,
  options: {
    affectedLocationIds?: string[];
    regions?: ScenarioMapRegion[];
    portals?: ScenarioMapPortalBlueprint[];
  } = {},
) {
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const allowedRegionPairs = new Set<string>();
  const addRegionPair = (left: string | undefined, right: string | undefined) => {
    if (!left || !right || left === right) return;
    allowedRegionPairs.add([left, right].sort().join("__"));
  };
  locations.forEach((location) => {
    (location.connections || []).forEach((targetId) =>
      addRegionPair(location.regionId, locationById.get(targetId)?.regionId),
    );
  });
  const adjacency = new Map(
    locations.map((location) => [location.id, new Set(location.connections || [])]),
  );
  const remove = (sourceValue: unknown, targetValue: unknown) => {
    const sourceId = String(sourceValue || "").trim();
    const targetId = String(targetValue || "").trim();
    if (!locationById.has(sourceId) || !locationById.has(targetId) || sourceId === targetId) return;
    adjacency.get(sourceId)?.delete(targetId);
    adjacency.get(targetId)?.delete(sourceId);
  };
  const connect = (sourceValue: unknown, targetValue: unknown) => {
    const sourceId = String(sourceValue || "").trim();
    const targetId = String(targetValue || "").trim();
    const source = locationById.get(sourceId);
    const target = locationById.get(targetId);
    if (!source || !target || sourceId === targetId) return;
    if (source.regionId !== target.regionId) {
      const pairKey = [source.regionId || "", target.regionId || ""].sort().join("__");
      if (!allowedRegionPairs.has(pairKey)) return;
    }
    adjacency.get(sourceId)?.add(targetId);
    adjacency.get(targetId)?.add(sourceId);
  };
  const edits = Array.isArray((review as any)?.routeEdits) ? (review as any).routeEdits : [];
  const affectedLocationIds = new Set(options.affectedLocationIds || []);
  const reviewRegions = options.regions || [...new Set(
    locations.map((location) => location.regionId).filter(Boolean),
  )].map((regionId) => ({ id: regionId!, name: regionId!, connectedRegionIds: [] }));
  const snapshot = () => locations.map((location) => ({
    ...location,
    connections: [...(adjacency.get(location.id) || [])].filter((id) => locationById.has(id)),
  }));
  edits.forEach((edit: any) => {
    if (
      affectedLocationIds.size > 0
      && ![
        edit?.sourceLocationId,
        edit?.targetLocationId,
        edit?.removeTargetLocationId,
      ].some((value) => affectedLocationIds.has(String(value || "").trim()))
    ) return;
    const before = new Map([...adjacency].map(([id, targets]) => [id, new Set(targets)]));
    if (edit?.action === "remove") {
      remove(edit.sourceLocationId, edit.targetLocationId);
    } else if (edit?.action === "replace") {
      const sourceId = String(edit.sourceLocationId || "").trim();
      const removeTargetId = String(edit.removeTargetLocationId || "").trim();
      const targetId = String(edit.targetLocationId || "").trim();
      const source = locationById.get(sourceId);
      const target = locationById.get(targetId);
      if (
        !source
        || !target
        || !adjacency.get(sourceId)?.has(removeTargetId)
        || isImplausibleIndependentInteriorPair(source, target)
        || (source.regionId !== target.regionId
          && (!allowedRegionPairs.has(creatorRouteEdgeKey(source.regionId || "", target.regionId || ""))
            || !canServeCreatorRegionConnection(source, target.regionId || "")
            || !canServeCreatorRegionConnection(target, source.regionId || "")))
      ) return;
      remove(sourceId, removeTargetId);
      connect(sourceId, targetId);
    } else {
      return;
    }
    if (validateCreatorLocationGraph(reviewRegions, snapshot(), options.portals || []).length > 0) {
      adjacency.clear();
      before.forEach((targets, id) => adjacency.set(id, targets));
    }
  });
  return snapshot();
}

export function applyCreatorMapPortalReview(
  portals: ScenarioMapPortalBlueprint[],
  locations: ScenarioPresetLocation[],
  review: unknown,
  options: { affectedLocationIds?: string[]; regions?: ScenarioMapRegion[] } = {},
) {
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const affectedLocationIds = new Set(options.affectedLocationIds || []);
  const edits = Array.isArray((review as any)?.portalEdits) ? (review as any).portalEdits : [];
  const editByPortalId = new Map(edits.map((edit: any) => [String(edit?.portalId || "").trim(), edit]));
  let acceptedPortals = [...portals];
  portals.forEach((portal, portalIndex) => {
    const edit: any = editByPortalId.get(portal.id);
    if (edit?.action !== "replace") return;
    const sourceId = String(edit.sourceLocationId || "").trim();
    const targetId = String(edit.targetLocationId || "").trim();
    const source = locationById.get(sourceId);
    const target = locationById.get(targetId);
    const originalSourceRegionId = locationById.get(portal.sourceLocationId)?.regionId;
    const originalTargetRegionId = locationById.get(portal.targetLocationId)?.regionId;
    if (!source || !target || source.regionId !== originalSourceRegionId || target.regionId !== originalTargetRegionId) {
      return;
    }
    if (
      !canServeCreatorRegionConnection(source, target.regionId || "")
      || !canServeCreatorRegionConnection(target, source.regionId || "")
    ) return;
    if (
      affectedLocationIds.size > 0
      && ![portal.sourceLocationId, portal.targetLocationId, sourceId, targetId]
        .some((id) => affectedLocationIds.has(id))
    ) return;
    const candidatePortal = {
      ...portal,
      sourceLocationId: sourceId,
      targetLocationId: targetId,
    };
    const candidatePortals = acceptedPortals.map((item, index) =>
      index === portalIndex ? candidatePortal : item);
    const portalEdgeKeys = new Set(acceptedPortals.map((item) =>
      creatorRouteEdgeKey(item.sourceLocationId, item.targetLocationId)));
    const routeLocations = locations.map((location) => ({
      ...location,
      connections: (location.connections || []).filter((targetId) =>
        !portalEdgeKeys.has(creatorRouteEdgeKey(location.id, targetId))),
    }));
    if (
      options.regions
      && validateCreatorLocationGraph(options.regions, routeLocations, candidatePortals).length > 0
    ) return;
    acceptedPortals = candidatePortals;
  });
  return acceptedPortals;
}

export function buildCreatorRegionConnectionPairs(
  regions: ScenarioMapRegion[],
  locations: ScenarioPresetLocation[],
) {
  const pairs = new Set<string>();
  const hasExplicitTopology = regions.some((region) => Array.isArray(region.connectedRegionIds));
  const add = (left: string, right: string) => {
    if (!left || !right || left === right) return;
    pairs.add([left, right].sort().join("__"));
  };
  if (hasExplicitTopology) {
    regions.forEach((region) => (region.connectedRegionIds || []).forEach((targetId) => add(region.id, targetId)));
  } else {
    const locationById = new Map(locations.map((location) => [location.id, location]));
    locations.forEach((location) => (location.connections || []).forEach((targetId) => {
      const target = locationById.get(targetId);
      if (target && target.regionId !== location.regionId) {
        add(location.regionId || "", target.regionId || "");
      }
    }));
  }
  return pairs;
}

export type CreatorSceneModeOptions = {
  /**
   * RULES G35/G38: worlds started from the one-idea chat aim for about half text
   * scenes and half connector scenes. Any non-start scene with two exits (two
   * reference images) or one exit (one reference image: rooms at the end of a
   * path) may be a connector. Older worlds keep the transit-only two-exit rule.
   */
  balancedConnectors?: boolean;
};

// 2026-11-24 owner: back to the old Gensokyo way. Only real passages (two exits,
// planned as transit) are drawn from their neighbours; rooms, shops and squares are
// drawn from text. The half-and-half rule (G35/G38 ②) made neighbours look alike.
export function creatorSceneModeOptions(_scenario?: { creativeBrief?: { creatorInterview?: unknown } } | null): CreatorSceneModeOptions {
  return { balancedConnectors: false };
}

export function assignCreatorSceneGenerationModes(
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[] = [],
  options: CreatorSceneModeOptions = {},
) {
  const adjacency = buildAdjacency(locations, portals);
  const selected = new Set<string>();
  const exits = (location: ScenarioPresetLocation) => adjacency.get(location.id)?.size || 0;
  const rank = (location: ScenarioPresetLocation) =>
    location.generationMode === "connector" || location.role === "transit" ? 0 : exits(location) === 2 ? 1 : 2;
  const candidates = locations.filter((location) => location.role !== "start" && (
    exits(location) === 2
      ? options.balancedConnectors || location.generationMode === "connector" || location.role === "transit"
      : options.balancedConnectors && exits(location) === 1),
  ).map((location, index) => ({ location, index }))
    // Prefer real passages; otherwise keep the authored order (stable).
    .sort((a, b) => rank(a.location) - rank(b.location) || a.index - b.index)
    .map(item => item.location);
  for (const location of candidates) {
    const neighbors = [...(adjacency.get(location.id) || [])];
    if (neighbors.some((id) => selected.has(id))) continue;
    selected.add(location.id);
  }
  return locations.map((location) => ({
    ...location,
    generationMode: selected.has(location.id) ? "connector" as const : "text" as const,
  }));
}

export function buildCreatorSceneGenerationPlan(
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[] = [],
  options: CreatorSceneModeOptions & {
    allowDisconnected?: boolean;
    /**
     * The whole world. Connector or text is decided on the whole world (as the
     * description writer does), not on the drawn batch; a connector whose other
     * end is outside the batch becomes an `outsideConnectorTask`.
     */
    worldLocations?: ScenarioPresetLocation[];
  } = {},
) {
  if (!locations.length) throw new Error("世界地图还没有具体地点。");
  if (options.worldLocations?.length) {
    return buildBatchSceneGenerationPlan(locations, portals, options.worldLocations, options);
  }
  const normalized = assignCreatorSceneGenerationModes(locations, portals, options);
  const adjacency = buildAdjacency(normalized, portals);
  const byId = new Map(normalized.map((location) => [location.id, location]));

  const visited = new Set<string>();
  const pending = [normalized.find((location) => location.role === "start")?.id || normalized[0].id];
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    adjacency.get(id)?.forEach((nextId) => {
      if (!visited.has(nextId)) pending.push(nextId);
    });
  }
  if (!options.allowDisconnected && visited.size !== normalized.length) {
    const missing = normalized.filter((location) => !visited.has(location.id));
    throw new Error(`世界路线还有 ${missing.length} 个地点未连接：${missing.slice(0, 4).map((item) => item.name).join("、")}。`);
  }

  const connectorTasks: CreatorConnectorTask[] = normalized
    .filter((location) => location.generationMode === "connector")
    .map((location) => {
      const neighbors = [...(adjacency.get(location.id) || [])];
      if (neighbors.length !== 2 && !(options.balancedConnectors && neighbors.length === 1)) {
        throw new Error(`连接场景“${location.name}”必须正好连接两个地点。`);
      }
      if (neighbors.some((id) => byId.get(id)?.generationMode === "connector")) {
        throw new Error(`连接场景“${location.name}”不能等待另一个连接场景。`);
      }
      return {
        locationId: location.id,
        leftLocationId: neighbors[0],
        rightLocationId: neighbors[1] ?? neighbors[0],
      };
    });

  return {
    locations: normalized,
    textLocationIds: normalized
      .filter((location) => location.generationMode !== "connector")
      .map((location) => location.id),
    connectorTasks,
    outsideConnectorTasks: [] as CreatorOutsideConnectorTask[],
    adjacency,
  };
}

export type CreatorOutsideConnectorTask = CreatorConnectorTask & {
  /** Endpoints that are not in the drawn batch (their region is drawn separately). */
  outsideLocationIds: string[];
};

/** Batch plan whose connector/text decision is taken on the whole world. */
function buildBatchSceneGenerationPlan(
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[],
  worldLocations: ScenarioPresetLocation[],
  options: CreatorSceneModeOptions,
) {
  const batchIds = new Set(locations.map(location => location.id));
  const world = [...worldLocations.filter(location => !batchIds.has(location.id)), ...locations];
  const worldModes = new Map(assignCreatorSceneGenerationModes(world, portals, options)
    .map(location => [location.id, location.generationMode]));
  const worldAdjacency = buildAdjacency(world, portals);
  const normalized = locations.map(location => ({
    ...location,
    generationMode: worldModes.get(location.id) === "connector" ? "connector" as const : "text" as const,
  }));
  const connectorTasks: CreatorConnectorTask[] = [];
  const outsideConnectorTasks: CreatorOutsideConnectorTask[] = [];
  for (const location of normalized.filter(item => item.generationMode === "connector")) {
    const [leftLocationId, second] = [...(worldAdjacency.get(location.id) || [])];
    const rightLocationId = second ?? leftLocationId;
    const outsideLocationIds = [...new Set([leftLocationId, rightLocationId])].filter(id => !batchIds.has(id));
    const task = { locationId: location.id, leftLocationId, rightLocationId };
    if (outsideLocationIds.length) outsideConnectorTasks.push({ ...task, outsideLocationIds });
    else connectorTasks.push(task);
  }
  return {
    locations: normalized,
    textLocationIds: normalized.filter(location => location.generationMode !== "connector").map(location => location.id),
    connectorTasks,
    outsideConnectorTasks,
    adjacency: buildAdjacency(normalized, portals),
  };
}

export function validateCreatorLocationGraph(
  regions: ScenarioMapRegion[],
  locations: ScenarioPresetLocation[],
  portals: ScenarioMapPortalBlueprint[] = [],
) {
  const issues = new Set<string>();
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const regionById = new Map(regions.map((region) => [region.id, region]));

  regions.forEach((region) => {
    if (!locations.some((location) => location.regionId === region.id)) {
      issues.add(`“${region.name}”还没有具体地点`);
    }
  });

  if (locations.length) {
    try {
      buildCreatorSceneGenerationPlan(locations, portals);
    } catch (error) {
      issues.add(error instanceof Error ? error.message : String(error));
    }
  }

  const fullAdjacency = buildAdjacency(locations, portals);
  const overcrowdedLocations = locations.filter(
    (location) => (fullAdjacency.get(location.id)?.size || 0) > creatorLocationConnectionCap(location),
  );
  if (overcrowdedLocations.length > 0) {
    issues.add(
      `这些地点超过了 ${CREATOR_MAX_SCENE_EXITS} 个出入口：${overcrowdedLocations.slice(0, 4).map((location) => `${location.name}（${fullAdjacency.get(location.id)?.size || 0}个）`).join("、")}。`,
    );
  }

  const requiredRegionPairs = buildCreatorRegionConnectionPairs(regions, locations);
  for (let index = 0; index < regions.length; index += 1) {
    const leftRegion = regions[index];
    for (let targetIndex = index + 1; targetIndex < regions.length; targetIndex += 1) {
      const rightRegion = regions[targetIndex];
      if (!requiredRegionPairs.has([leftRegion.id, rightRegion.id].sort().join("__"))) continue;
      const hasConcreteConnection = locations.some((location) => {
        if (location.regionId !== leftRegion.id && location.regionId !== rightRegion.id) return false;
        return (location.connections || []).some((targetId) => {
          const target = locationById.get(targetId);
          return target && target.regionId !== location.regionId
            && (target.regionId === leftRegion.id || target.regionId === rightRegion.id);
        });
      });
      if (!hasConcreteConnection) {
        issues.add(`“${leftRegion.name}”与“${rightRegion.name}”还没有绑定具体连接地点`);
      }
    }
  }

  regions.forEach((childRegion) => regionParentIds(childRegion).forEach(parentId => {
    const parentRegion = regionById.get(parentId);
    if (!parentRegion || parentRegion.mapSpaceId === childRegion.mapSpaceId) return;
    const hasConcretePortal = portals.some((portal) => {
      const source = locationById.get(portal.sourceLocationId);
      const target = locationById.get(portal.targetLocationId);
      return source?.regionId === parentRegion.id && target?.regionId === childRegion.id;
    });
    if (!hasConcretePortal) {
      issues.add(`“${parentRegion.name}”与“${childRegion.name}”还没有绑定具体跨空间入口`);
    }
  }));

  return [...issues];
}

export function buildCreatorMapGenerationWaves(
  regions: ScenarioMapRegion[],
  preferredCenterIds: ReadonlyArray<string> = [],
) {
  if (!regions.length) return [];
  const nodes = regions.map((region, index) => ({
    region,
    index,
    mapSpaceId: region.mapSpaceId || "map_space_surface",
    gridX: Math.round(Number(region.gridX) || 0),
    gridY: Math.round(Number(region.gridY) || 0),
  }));
  const nodeById = new Map(nodes.map((node) => [node.region.id, node]));
  if (nodeById.size !== nodes.length) throw new Error("区域列表中存在重复 ID。");
  const nodeByPosition = new Map<string, typeof nodes[number]>();
  for (const node of nodes) {
    const key = `${node.mapSpaceId}:${node.gridX}:${node.gridY}`;
    if (nodeByPosition.has(key)) {
      throw new Error(`“${node.region.name}”与另一个区域占用了同一地图格。`);
    }
    nodeByPosition.set(key, node);
  }
  const neighborsById = new Map(nodes.map((node) => [
    node.region.id,
    MAP_GRID_DIRECTIONS
      .map((direction) => getMapGridNeighborCoordinate(node, direction.side))
      .map((coordinate) => nodeByPosition.get(
        `${coordinate.mapSpaceId}:${coordinate.gridX}:${coordinate.gridY}`,
      )?.region.id)
      .filter((id): id is string => Boolean(id)),
  ]));
  const distancesFrom = (startId: string, allowedIds: ReadonlySet<string>) => {
    const distances = new Map([[startId, 0]]);
    const queue = [startId];
    for (let index = 0; index < queue.length; index += 1) {
      const currentId = queue[index];
      const nextDistance = Number(distances.get(currentId)) + 1;
      for (const neighborId of neighborsById.get(currentId) || []) {
        if (!allowedIds.has(neighborId) || distances.has(neighborId)) continue;
        distances.set(neighborId, nextDistance);
        queue.push(neighborId);
      }
    }
    return distances;
  };

  const remainingIds = new Set(nodes.map((node) => node.region.id));
  const centerIds: string[] = [];
  while (remainingIds.size) {
    const seedId = remainingIds.values().next().value as string;
    const componentIds = new Set(distancesFrom(seedId, remainingIds).keys());
    componentIds.forEach((id) => remainingIds.delete(id));
    const preferredCenterId = preferredCenterIds.find((id) => componentIds.has(id));
    const center = preferredCenterId || [...componentIds]
      .map((id) => {
        const distances = [...distancesFrom(id, componentIds).values()];
        return {
          id,
          maxDistance: Math.max(...distances),
          totalDistance: distances.reduce((total, distance) => total + distance, 0),
          degree: (neighborsById.get(id) || []).length,
          index: nodeById.get(id)?.index || 0,
        };
      })
      .sort((a, b) => a.maxDistance - b.maxDistance
        || a.totalDistance - b.totalDistance
        || b.degree - a.degree
        || a.index - b.index)[0].id;
    centerIds.push(center);
  }

  const waveDistanceById = new Map(centerIds.map((id) => [id, 0]));
  const queue = [...centerIds];
  for (let index = 0; index < queue.length; index += 1) {
    const currentId = queue[index];
    const nextDistance = Number(waveDistanceById.get(currentId)) + 1;
    for (const neighborId of neighborsById.get(currentId) || []) {
      if (waveDistanceById.has(neighborId)) continue;
      waveDistanceById.set(neighborId, nextDistance);
      queue.push(neighborId);
    }
  }
  const maxDistance = Math.max(...waveDistanceById.values());
  return Array.from({ length: maxDistance + 1 }, (_, distance) => nodes
    .filter((node) => waveDistanceById.get(node.region.id) === distance)
    .sort((a, b) => a.mapSpaceId.localeCompare(b.mapSpaceId)
      || a.gridY - b.gridY
      || a.gridX - b.gridX
      || a.index - b.index)
    .map((node) => node.region));
}
import { regionParentIds } from "../../shared/regionEntrances";
