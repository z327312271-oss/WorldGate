import type { MapPortal, SceneMapNode, SceneHotspot, SceneSnapshot } from "../../types/game";
import { buildIllustratedMapConnections } from "../../lib/illustratedMapConnections";
import { buildRegionMap3DGraph, buildRegionPlanning3DGraph, REGION_SPACE_NODE_PREFIX } from "../../lib/mapRegionGraph";
import type { GameScreenProps } from "./GameScreen.types";
import type { SceneMap3DNode, SceneMap3DEdge } from "./SceneMap3DView";
import type { SceneMapScope } from "./viewPreferences";
import type { buildSceneMapIndex } from "./sceneMapIndex";
import {
  buildFallbackKnownMapLocations,
  getGraphFloorLabel,
  mapConnectionTypeLabels,
  normalizeGraphZ,
  normalizeMapLocationKey,
  presetLocationRoleLabels,
  type KnownMapLocation,
  type MapGraphNode,
  type PresetMapGraphNode,
  type SceneMapGraphNode,
} from "./mapHelpers";

type MapGraphInput = Pick<GameScreenProps, "currentScene" | "sceneMapEdges" | "activeWorldSaveId" | "activeScenario"> & {
  index: ReturnType<typeof buildSceneMapIndex>;
  includeConnections: boolean;
  mapPortals?: MapPortal[];
  hoveredHotspotId?: string | null;
  sceneMapScope: SceneMapScope;
  sceneMapRegionId: string | null;
  sceneHotspots: SceneHotspot[];
  getSceneDisplayTitle: (scene: SceneSnapshot | undefined, index: number) => string;
};

function navigationHotspot(sceneHotspots: SceneHotspot[], hoveredHotspotId?: string | null) {
  return hoveredHotspotId
      ? sceneHotspots.find(
          (hotspot) =>
            hotspot.id === hoveredHotspotId &&
            (hotspot.type === "entrance" || hotspot.type === "return") &&
            Boolean(hotspot.targetSceneId),
        )
      : null;
}

// Hover changes far more often than the underlying scene or route graph.
export function navigationTargetLabel(hotspots: SceneHotspot[], hoveredId: string | null,
  nodes: readonly Pick<SceneMap3DNode, "sceneId" | "label">[]) {
  const target = navigationHotspot(hotspots, hoveredId);
  if (!target?.targetSceneId) return "";
  return nodes.find(node => node.sceneId === target.targetSceneId)?.label ||
    target.label || target.targetLocationKey || "未知地点";
}

export function buildSceneMapGraph({
  index, currentScene, sceneMapEdges, activeWorldSaveId, activeScenario,
  hoveredHotspotId, sceneMapScope, sceneMapRegionId, sceneHotspots,
  getSceneDisplayTitle, includeConnections, mapPortals = [],
}: MapGraphInput) {
  const { mapSceneById, mapNodes, nodesByName, illustratedRegionMaps, firstSceneId } = index;
  const knownMapLocations = buildFallbackKnownMapLocations(activeScenario);
  const knownLocationByKey = new Map<string, KnownMapLocation>();
  for (const location of knownMapLocations) {
    for (const value of [location.id, location.name]) {
      const key = normalizeMapLocationKey(value);
      if (key && !knownLocationByKey.has(key)) knownLocationByKey.set(key, location);
    }
  }
  const getKnownRegionIdForSceneNode = (node: SceneMapNode) => {
    const directRegionId =
      String(node.regionId || "").trim() ||
      String(mapSceneById.get(node.sceneId)?.state?.flags?.presetRegionId || "").trim();
    if (directRegionId) return directRegionId;
    const scene = mapSceneById.get(node.sceneId);
    const matchedLocation = [
      node.locationKey,
      scene?.title,
      scene?.subtitle,
      scene?.state?.location,
    ]
      .map((value) => knownLocationByKey.get(normalizeMapLocationKey(value)))
      .find(Boolean);
    return matchedLocation?.regionId || knownMapLocations[0]?.regionId || activeScenario.mapRegions?.[0]?.id;
  };
  const findActualNodeForKnownLocation = (location: KnownMapLocation) => {
    const targetKey = normalizeMapLocationKey(location.name);
    const matchedByText = nodesByName.get(targetKey)?.[0];
    if (matchedByText) return matchedByText;
    if (location.role === "start") {
      return mapNodes.find((node) => node.sceneId === firstSceneId) || mapNodes[0];
    }
    return undefined;
  };
  const knownLocationActualNodeById = new globalThis.Map<string, SceneMapNode>(
    knownMapLocations
      .map((location) => [location.id, findActualNodeForKnownLocation(location)] as const)
      .filter((entry): entry is readonly [string, SceneMapNode] => Boolean(entry[1])),
  );
  const shouldShowPresetMapNodes = !activeWorldSaveId;
  const presetMapNodes: PresetMapGraphNode[] = shouldShowPresetMapNodes
    ? knownMapLocations
        .filter((location) => !knownLocationActualNodeById.has(location.id))
        .map((location) => ({
          kind: "preset" as const,
          id: location.id,
          label: location.name,
          locationKey: location.name,
          regionId: location.regionId,
          x: location.x,
          y: location.y,
          z: normalizeGraphZ(location),
          floorLabel: getGraphFloorLabel(location),
          role: location.role || "other",
          description: location.description,
        }))
    : [];
  const sceneMapGraphNodes: SceneMapGraphNode[] = mapNodes.map((node, index) => {
    const scene = mapSceneById.get(node.sceneId);
    return {
      kind: "scene" as const,
      id: node.sceneId,
      label: getSceneDisplayTitle(scene, index),
      locationKey: node.locationKey,
      sceneId: node.sceneId,
      regionId: getKnownRegionIdForSceneNode(node),
      x: node.x,
      y: node.y,
      z: normalizeGraphZ(node),
      floorLabel: getGraphFloorLabel(node),
      visits: node.visits,
      visitState: node.visitState,
    };
  });
  const rawGraphMapNodes = [...sceneMapGraphNodes, ...presetMapNodes];
  const rawGraphXs = rawGraphMapNodes.map((node) => node.x);
  const rawGraphYs = rawGraphMapNodes.map((node) => node.y);
  const rawGraphMinX = Math.min(...rawGraphXs);
  const rawGraphMaxX = Math.max(...rawGraphXs);
  const rawGraphMinY = Math.min(...rawGraphYs);
  const rawGraphMaxY = Math.max(...rawGraphYs);
  const rawGraphSpanX = rawGraphMaxX - rawGraphMinX;
  const rawGraphSpanY = rawGraphMaxY - rawGraphMinY;
  const shouldNormalizeGraphCoordinates =
    rawGraphSpanX > 6 ||
    rawGraphSpanY > 5 ||
    rawGraphXs.some((x) => Math.abs(x) > 20) ||
    rawGraphYs.some((y) => Math.abs(y) > 20);
  const graphCoordinateCenter = {
    x: (rawGraphMinX + rawGraphMaxX) / 2,
    y: (rawGraphMinY + rawGraphMaxY) / 2,
  };
  const graphCoordinateScale = shouldNormalizeGraphCoordinates
    ? Math.max(rawGraphSpanX / 1.25, rawGraphSpanY / 1.05, 1)
    : 1;
  const graphMapNodes: MapGraphNode[] = rawGraphMapNodes.map((node) =>
    shouldNormalizeGraphCoordinates
      ? {
          ...node,
          x: (node.x - graphCoordinateCenter.x) / graphCoordinateScale,
          y: (node.y - graphCoordinateCenter.y) / graphCoordinateScale,
          z: normalizeGraphZ(node),
          floorLabel: getGraphFloorLabel(node),
        }
      : node,
  );
  const sceneGraphNodeBySceneId = new globalThis.Map<string, SceneMapGraphNode>(
    graphMapNodes
      .filter((node): node is SceneMapGraphNode => node.kind === "scene")
      .map((node) => [node.sceneId, node]),
  );
  const presetGraphNodeById = new globalThis.Map<string, PresetMapGraphNode>(
    graphMapNodes
      .filter((node): node is PresetMapGraphNode => node.kind === "preset")
      .map((node) => [node.id, node]),
  );
  const pendingHotspotStatusBySceneId = new globalThis.Map<
    string,
    "generating" | "failed"
  >();
  sceneHotspots.forEach((hotspot) => {
    if (
      (hotspot.type !== "entrance" && hotspot.type !== "return") ||
      !hotspot.targetSceneId
    ) {
      return;
    }
    if (hotspot.generationStatus === "generating") {
      pendingHotspotStatusBySceneId.set(hotspot.targetSceneId, "generating");
      return;
    }
    if (
      hotspot.generationStatus === "failed" &&
      pendingHotspotStatusBySceneId.get(hotspot.targetSceneId) !== "generating"
    ) {
      pendingHotspotStatusBySceneId.set(hotspot.targetSceneId, "failed");
    }
  });
  const isSceneMapNodeVisited = (node?: Pick<SceneMapNode, "sceneId" | "visitState" | "visits"> | null) =>
    Boolean(
      node &&
        (node.sceneId === currentScene.id ||
          node.visitState === "visited" ||
          (!node.visitState && (node.visits > 1 || node.sceneId === firstSceneId))),
    );

  const mapNodeBySceneId = new globalThis.Map(
    mapNodes.map((node) => [node.sceneId, node]),
  );
  const currentMapNodeForFocus =
    sceneGraphNodeBySceneId.get(currentScene.id) ||
    graphMapNodes.find((node) => node.locationKey === currentScene.locationKey) ||
    graphMapNodes[0];
  const currentMapNodeId = currentMapNodeForFocus?.id || null;
  const hoveredNavigationHotspot = navigationHotspot(sceneHotspots, hoveredHotspotId);
  const hoveredMapNodeId = hoveredNavigationHotspot?.targetSceneId
    ? sceneGraphNodeBySceneId.get(hoveredNavigationHotspot.targetSceneId)?.id || null
    : null;
  const visibleMapEdges = sceneMapEdges.filter(
    (edge) =>
      mapNodeBySceneId.has(edge.fromSceneId) &&
      mapNodeBySceneId.has(edge.toSceneId),
  );
  const map3DNodes: SceneMap3DNode[] = graphMapNodes.map((node) => {
    if (node.kind === "scene") {
      const scene = mapSceneById.get(node.sceneId);
      const pendingStatus = pendingHotspotStatusBySceneId.get(node.sceneId);
      const status: SceneMap3DNode["status"] =
        node.sceneId === currentScene.id
          ? "current"
          : pendingStatus ||
            (isSceneMapNodeVisited(mapNodeBySceneId.get(node.sceneId))
              ? "visited"
              : "unvisited");
      return {
        id: node.id,
        kind: "scene",
        label: node.label,
        x: node.x,
        y: node.y,
        z: normalizeGraphZ(node),
        floorLabel: getGraphFloorLabel(node),
        sceneId: node.sceneId,
        visits: node.visits,
        status,
        highlighted: node.id === hoveredMapNodeId,
        description: scene?.subtitle || scene?.state?.location || node.locationKey,
      };
    }
    return {
      id: node.id,
      kind: "preset",
      label: node.label,
      x: node.x,
      y: node.y,
      z: normalizeGraphZ(node),
      floorLabel: getGraphFloorLabel(node),
      roleLabel: presetLocationRoleLabels[node.role || "other"] || "已知",
      status: "preset",
      description: node.description,
    };
  });
  const illustratedMapConnections = includeConnections ? buildIllustratedMapConnections({
    tiles: illustratedRegionMaps,
    scenes: [...mapSceneById.values()],
    nodes: mapNodes,
    locations: knownMapLocations,
    edges: sceneMapEdges,
    portals: mapPortals,
    currentSceneId: currentScene.id,
    firstSceneId,
    pending: pendingHotspotStatusBySceneId,
  }) : undefined;
  const map3DNodeById = new globalThis.Map(map3DNodes.map((node) => [node.id, node]));
  const currentRegionId =
    graphMapNodes.find((node) => node.id === currentMapNodeId)?.regionId ||
    knownMapLocations.find((location) => location.role === "start")?.regionId ||
    activeScenario.mapRegions?.[0]?.id ||
    null;
  const hoveredRegionId = hoveredMapNodeId
    ? graphMapNodes.find((node) => node.id === hoveredMapNodeId)?.regionId || null
    : null;
  const regionIdsWithMapNodes = new Set(
    graphMapNodes.map((node) => node.regionId).filter(Boolean) as string[],
  );
  const regionIdsWithMapNodesKey = Array.from(regionIdsWithMapNodes).sort().join("|");
  const configuredSceneMapRegions = activeScenario.mapRegions || [];
  const configuredSceneMapRegionIds = new Set(
    configuredSceneMapRegions.map((region) => region.id),
  );
  const runtimeSceneMapRegions = Array.from(regionIdsWithMapNodes)
    .filter((regionId) => !configuredSceneMapRegionIds.has(regionId))
    .map((regionId, index) => {
      const regionSceneNode = graphMapNodes.find((node) => node.regionId === regionId);
      const regionScene = regionSceneNode?.kind === "scene"
        ? mapSceneById.get(regionSceneNode.sceneId)
        : undefined;
      const runtimeName = String(
        regionScene?.state?.flags?.presetRegionName ||
          regionScene?.state?.flags?.regionName ||
          "",
      ).trim();
      return {
        id: regionId,
        name: runtimeName || regionId,
        type: "other" as const,
        order: configuredSceneMapRegions.length + index,
      };
    });
  const sceneMapRegions = [...configuredSceneMapRegions, ...runtimeSceneMapRegions];
  const availableSceneMapRegions = sceneMapRegions.filter((region) =>
    regionIdsWithMapNodes.has(region.id),
  );
  const fallbackSceneMapRegionId =
    (currentRegionId && regionIdsWithMapNodes.has(currentRegionId) ? currentRegionId : null) ||
    availableSceneMapRegions[0]?.id ||
    Array.from(regionIdsWithMapNodes)[0] ||
    null;
  const activeRegionId =
    sceneMapRegionId && regionIdsWithMapNodes.has(sceneMapRegionId)
      ? sceneMapRegionId
      : fallbackSceneMapRegionId;
  // map3DNodes preserves graphMapNodes order, including preset locations.
  const regionScopedMap3DNodes = activeRegionId
    ? map3DNodes.filter((_, index) => graphMapNodes[index].regionId === activeRegionId)
    : map3DNodes;
  // Only the region diagram needs the extra preset edges and 3D layout.
  // The panorama, layered map and daily book use the direct connections above.
  function buildDiagram() {
    const graphNodeLookup = new globalThis.Map<string, MapGraphNode>();
    graphMapNodes
      .filter((node): node is SceneMapGraphNode => node.kind === "scene")
      .forEach((node) => {
      const scene = mapSceneById.get(node.sceneId);
      [
        node.id,
        node.locationKey,
        node.label,
        scene?.title,
        scene?.subtitle,
        scene?.state?.location,
      ].forEach((value) => {
        const key = normalizeMapLocationKey(value);
        if (key && !graphNodeLookup.has(key)) graphNodeLookup.set(key, node);
      });
    });
    knownMapLocations.forEach((location) => {
      const actualNode = knownLocationActualNodeById.get(location.id);
      const graphNode = actualNode
        ? sceneGraphNodeBySceneId.get(actualNode.sceneId)
        : presetGraphNodeById.get(location.id);
      if (!graphNode) return;
      [location.id, location.name].forEach((value) => {
        const key = normalizeMapLocationKey(value);
        if (key) graphNodeLookup.set(key, graphNode);
      });
    });
    const visiblePresetMapEdges = knownMapLocations.flatMap((location) => {
      const from =
        graphNodeLookup.get(normalizeMapLocationKey(location.id)) ||
        graphNodeLookup.get(normalizeMapLocationKey(location.name));
      if (!from || !location.connections?.length) return [];
      return location.connections
        .map((connection) => {
          const to = graphNodeLookup.get(normalizeMapLocationKey(connection));
          if (!to || to.id === from.id) return null;
          return {
            id: `preset_edge_${location.id}_${connection}`,
            from,
            to,
          };
        })
        .filter(Boolean) as { id: string; from: MapGraphNode; to: MapGraphNode }[];
    });
    const map3DEdges: SceneMap3DEdge[] = [
      ...visiblePresetMapEdges.map((edge) => ({
        id: edge.id,
        fromId: edge.from.id,
        toId: edge.to.id,
        kind: "preset" as const,
        label: "已知连接",
      })),
      ...visibleMapEdges
        .map((edge) => {
          const from = sceneGraphNodeBySceneId.get(edge.fromSceneId);
          const to = sceneGraphNodeBySceneId.get(edge.toSceneId);
          if (!from || !to) return null;
          const isVerticalEdge =
            normalizeGraphZ(from) !== normalizeGraphZ(to) ||
            edge.connectionType === "vertical" ||
            Boolean(edge.verticalDelta);
          const connectionLabel = edge.connectionType
            ? mapConnectionTypeLabels[edge.connectionType] || ""
            : "";
          const levelLabel = isVerticalEdge
            ? edge.floorLabel || getGraphFloorLabel(to)
            : "";
          const label = [
            edge.label?.trim(),
            isVerticalEdge
              ? levelLabel
              : connectionLabel && connectionLabel !== "路径"
                ? connectionLabel
                : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return {
            id: edge.id,
            fromId: from.id,
            toId: to.id,
            kind: "scene" as const,
            label,
            relation: edge.relation,
            connectionType: edge.connectionType,
            floorLabel: edge.floorLabel,
          };
        })
        .filter(Boolean) as SceneMap3DEdge[],
    ];
    const graphConnectionsByNodeId = new globalThis.Map<string, string[]>();
    map3DEdges.forEach((edge) => {
      graphConnectionsByNodeId.set(edge.fromId, [
        ...(graphConnectionsByNodeId.get(edge.fromId) || []),
        edge.toId,
      ]);
      graphConnectionsByNodeId.set(edge.toId, [
        ...(graphConnectionsByNodeId.get(edge.toId) || []),
        edge.fromId,
      ]);
    });
    const visibleWorldMapRegions = activeWorldSaveId
      ? availableSceneMapRegions
      : sceneMapRegions;
    const fallbackWorldMapRegionGraph = buildRegionMap3DGraph({
      regions: visibleWorldMapRegions,
      locations: graphMapNodes.map((node) => {
        const viewNode = map3DNodeById.get(node.id);
        return {
          id: node.id,
          name: node.label,
          regionId: node.regionId,
          x: node.x,
          y: node.y,
          z: normalizeGraphZ(node),
          floorLabel: getGraphFloorLabel(node),
          description: node.kind === "preset" ? node.description : viewNode?.description,
          connections: graphConnectionsByNodeId.get(node.id) || [],
          status: viewNode?.status,
          kind: viewNode?.kind || node.kind,
        };
      }),
      selectedRegionId: sceneMapScope === "regions" ? currentRegionId : null,
      currentRegionId,
    });
    const shouldUseCreatorRegionLayout = Boolean(
      activeScenario.mapSpaces?.length &&
      visibleWorldMapRegions.some((region) => configuredSceneMapRegionIds.has(region.id)),
    );
    const creatorRegionPlanningGraph = shouldUseCreatorRegionLayout
      ? buildRegionPlanning3DGraph({
          regions: visibleWorldMapRegions,
          spaces: activeScenario.mapSpaces || [],
          selectedRegionId: sceneMapScope === "regions" ? currentRegionId : null,
        })
      : null;
    const fallbackRegionNodeById = new globalThis.Map(
      fallbackWorldMapRegionGraph.nodes.map((node) => [node.id, node]),
    );
    const worldMapRegionGraph = creatorRegionPlanningGraph
      ? {
          ...creatorRegionPlanningGraph,
          nodes: creatorRegionPlanningGraph.nodes.map((node) => {
            if (node.id.startsWith(REGION_SPACE_NODE_PREFIX)) return node;
            const fallbackNode = fallbackRegionNodeById.get(node.id);
            return {
              ...node,
              status: node.id === currentRegionId ? "current" as const : fallbackNode?.status || "preset" as const,
              description: fallbackNode?.description || node.description,
            };
          }),
        }
      : {
          ...fallbackWorldMapRegionGraph,
          surfaces: [],
          adjacencyCount: fallbackWorldMapRegionGraph.edges.length,
          spaceRelationCount: 0,
        };
    const regionScopedNodeIds = new Set(regionScopedMap3DNodes.map((node) => node.id));
    const regionScopedMap3DEdges = map3DEdges.filter(
      (edge) => regionScopedNodeIds.has(edge.fromId) && regionScopedNodeIds.has(edge.toId),
    );
    return { map3DEdges, worldMapRegionGraph, regionScopedMap3DEdges };
  }
  let diagram: ReturnType<typeof buildDiagram> | undefined;
  const getDiagram = () => diagram ??= buildDiagram();
  return {
    graphMapNodes, isSceneMapNodeVisited, mapNodeBySceneId, currentMapNodeId,
    hoveredNavigationHotspot, hoveredMapNodeId, visibleMapEdges, map3DNodes,
    illustratedMapConnections, map3DNodeById, currentRegionId, hoveredRegionId,
    availableSceneMapRegions, activeRegionId, regionScopedMap3DNodes,
    regionIdsWithMapNodesKey, fallbackSceneMapRegionId,
    get map3DEdges() { return getDiagram().map3DEdges; },
    get worldMapRegionGraph() { return getDiagram().worldMapRegionGraph; },
    get regionScopedMap3DEdges() { return getDiagram().regionScopedMap3DEdges; },
  };
}
