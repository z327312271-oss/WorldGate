import React from "react";
import {
  Boxes,
  ChevronDown,
  Link2,
  Map as MapIcon,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlink,
} from "lucide-react";
import type {
  ScenarioMapRegion,
  ScenarioMapRegionType,
  ScenarioPresetLocation,
  ScenarioPresetLocationOpeningMode,
  ScenarioPresetLocationOpeningPriority,
  ScenarioPresetLocationRole,
} from "../../types/game";
import {
  buildOpeningWorldPlan,
  type OpeningWorldPlanLocation,
  type ResolvedOpeningGenerationMode,
} from "../../lib/openingWorldPlan";
import {
  createPresetLocationsFromSeeds,
  deriveMapRegionsFromLocations,
  ensureLocationRegionIds,
  normalizeMapRegions,
  normalizePresetLocationBlueprint,
} from "../../lib/presetLocationBlueprint";
import { buildRegionMap3DGraph } from "../../lib/mapRegionGraph";
import {
  SceneMap3DView,
  type SceneMap3DEdge,
  type SceneMap3DNode,
} from "../gameScreen/SceneMap3DView";

type PresetLocationMapScope = "regions" | "allLocations" | "region";

const presetLocationRoleLabels: Record<ScenarioPresetLocationRole, string> = {
  start: "起点",
  home: "住所",
  market: "交易",
  transit: "通路",
  safe: "安全",
  danger: "高危",
  goal: "目标",
  service: "服务",
  landmark: "地标",
  other: "已知",
};

const presetLocationRoleOptions = Object.entries(presetLocationRoleLabels).map(
  ([value, label]) => ({
    value: value as ScenarioPresetLocationRole,
    label,
  }),
);

const openingModeLabels: Record<ScenarioPresetLocationOpeningMode, string> = {
  auto: "自动判断",
  natural_panorama: "轻互动",
  state_package: "重互动",
  seed_only: "只作种子",
};

const resolvedModeLabels: Record<ResolvedOpeningGenerationMode, string> = {
  natural_panorama: "轻互动",
  state_package: "重互动",
  seed_only: "只作种子",
};

const openingPriorityLabels: Record<ScenarioPresetLocationOpeningPriority, string> = {
  core: "核心生成",
  nearby: "开局附近",
  optional: "后续探索",
};

const mapRegionTypeLabels: Record<ScenarioMapRegionType, string> = {
  start_area: "开局区",
  residential: "居住区",
  transit: "交通区",
  market: "交易区",
  industrial: "工业区",
  danger: "高危区",
  landmark: "地标区",
  underground: "地下区",
  upper: "上层区",
  exterior: "外部区",
  unknown: "未知区",
  other: "其他",
};

const mapRegionTypeOptions = Object.entries(mapRegionTypeLabels).map(([value, label]) => ({
  value: value as ScenarioMapRegionType,
  label,
}));

function getPlanBadgeClass(planItem: OpeningWorldPlanLocation | undefined) {
  if (!planItem?.shouldPrebuild) {
    return "border-white/10 bg-white/[0.04] text-white/42";
  }
  if (planItem.resolvedMode === "state_package") {
    return "border-sky-300/25 bg-sky-400/10 text-sky-200";
  }
  return "border-border-gold/24 bg-border-gold/10 text-border-gold";
}

function composeLocationScenePrompt(location: ScenarioPresetLocation) {
  const description = String(location.description || "").trim();
  const interactionFocus = String(location.interactionFocus || "").trim();
  const navigationHint = String(location.navigationHint || "").trim();
  return [
    description,
    interactionFocus ? `互动：${interactionFocus}` : "",
    navigationHint ? `入口：${navigationHint}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

type PresetLocationMapEditorProps = {
  regions: ScenarioMapRegion[];
  setRegions: React.Dispatch<React.SetStateAction<ScenarioMapRegion[]>>;
  locations: ScenarioPresetLocation[];
  setLocations: React.Dispatch<React.SetStateAction<ScenarioPresetLocation[]>>;
  startingLocation: string;
  setStartingLocation: React.Dispatch<React.SetStateAction<string>>;
  seedLocations: string[];
  onGenerateOpeningWorldPackage?: (
    scope?: "recommended" | "all",
    regionId?: string | null,
  ) => void;
  isGeneratingOpeningWorldPackage?: boolean;
  openingWorldGenerationMessage?: string;
  openingWorldGenerationError?: string;
  onGenerateCurrentRegionLocations?: (region: ScenarioMapRegion) => void;
  isExpandingMapRegion?: boolean;
  blueprintOnly?: boolean;
};

function makeConnectionEdges(locations: ScenarioPresetLocation[]) {
  const byId = new Map(locations.map((location) => [location.id, location]));
  const used = new Set<string>();
  return locations.flatMap((location) =>
    (location.connections || [])
      .map((targetId) => {
        const target = byId.get(targetId);
        if (!target) return null;
        const edgeId = [location.id, targetId].sort().join("__");
        if (used.has(edgeId)) return null;
        used.add(edgeId);
        return {
          id: edgeId,
          from: location,
          to: target,
        };
      })
      .filter(Boolean),
  ) as { id: string; from: ScenarioPresetLocation; to: ScenarioPresetLocation }[];
}

function getLocationZ(location?: Pick<ScenarioPresetLocation, "z"> | null) {
  const z = Number(location?.z);
  return Number.isFinite(z) ? Number(z) : 0;
}

function getLocationFloorLabel(location?: Pick<ScenarioPresetLocation, "z" | "floorLabel"> | null) {
  const label = String(location?.floorLabel || "").trim();
  if (label) return label;
  const z = getLocationZ(location);
  if (z === 0) return "";
  return `高度 ${z > 0 ? "+" : ""}${z}`;
}

function updateCoordinateValue(value: string) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Number(numeric.toFixed(2)) : 0;
}

function normalizeMapSearchText(value: unknown) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .trim();
}

function createRegionId(baseName: string, regions: ScenarioMapRegion[]) {
  const base =
    String(baseName || "region")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 42) || "region";
  const used = new Set(regions.map((region) => region.id.toLowerCase()));
  let id = `region_${base}`;
  let index = 2;
  while (used.has(id.toLowerCase())) {
    id = `region_${base}_${index}`;
    index += 1;
  }
  return id;
}

export function PresetLocationMapEditor({
  regions,
  setRegions,
  locations,
  setLocations,
  startingLocation,
  setStartingLocation,
  seedLocations,
  onGenerateOpeningWorldPackage,
  isGeneratingOpeningWorldPackage = false,
  openingWorldGenerationMessage = "",
  openingWorldGenerationError = "",
  onGenerateCurrentRegionLocations,
  isExpandingMapRegion = false,
  blueprintOnly = false,
}: PresetLocationMapEditorProps) {
  const [selectedLocationId, setSelectedLocationId] = React.useState<string | null>(
    locations[0]?.id || null,
  );
  const [selectedRegionId, setSelectedRegionId] = React.useState<string>("all");
  const [mapScope, setMapScope] = React.useState<PresetLocationMapScope>("region");
  const [mapSearchQuery, setMapSearchQuery] = React.useState("");
  const [advancedSettingsOpen, setAdvancedSettingsOpen] = React.useState(blueprintOnly);
  const [openingWorldPlanOpen, setOpeningWorldPlanOpen] = React.useState(false);
  const normalizedRegions = React.useMemo(
    () => deriveMapRegionsFromLocations(locations, regions),
    [locations, regions],
  );
  const regionById = React.useMemo(
    () => new Map(normalizedRegions.map((region) => [region.id, region])),
    [normalizedRegions],
  );
  const locationsWithRegions = React.useMemo(
    () => ensureLocationRegionIds(locations, normalizedRegions),
    [locations, normalizedRegions],
  );
  const connectionEdges = React.useMemo(() => makeConnectionEdges(locations), [locations]);
  const openingWorldPlan = React.useMemo(() => buildOpeningWorldPlan(locations), [locations]);
  const openingPlanByLocationId = React.useMemo(
    () =>
      new Map(
        openingWorldPlan.locations.map((location) => [location.locationId, location]),
      ),
    [openingWorldPlan.locations],
  );
  const selectedLocation =
    locationsWithRegions.find((location) => location.id === selectedLocationId) ||
    locationsWithRegions[0] ||
    null;
  const selectedOpeningPlan = selectedLocation
    ? openingPlanByLocationId.get(selectedLocation.id)
    : undefined;
  const selectedRegion =
    selectedLocation?.regionId ? regionById.get(selectedLocation.regionId) : undefined;
  const selectedMapRegion =
    selectedRegionId === "all" ? null : regionById.get(selectedRegionId) || null;
  const regionLocationCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    locationsWithRegions.forEach((location) => {
      if (!location.regionId) return;
      counts.set(location.regionId, (counts.get(location.regionId) || 0) + 1);
    });
    return counts;
  }, [locationsWithRegions]);
  const selectedRegionLocationCount = selectedMapRegion
    ? regionLocationCounts.get(selectedMapRegion.id) || 0
    : 0;
  const regionLocations = React.useMemo(() => {
    if (selectedRegionId === "all") return locationsWithRegions;
    return locationsWithRegions.filter((location) => location.regionId === selectedRegionId);
  }, [locationsWithRegions, selectedRegionId]);
  const regionLocationIds = React.useMemo(
    () => new Set(regionLocations.map((location) => location.id)),
    [regionLocations],
  );
  const createLocationMapNode = React.useCallback(
    (location: ScenarioPresetLocation, showRegionLabel: boolean): SceneMap3DNode => {
        const planItem = openingPlanByLocationId.get(location.id);
        return {
          id: location.id,
          kind: "preset",
          label: location.name,
          x: Number.isFinite(Number(location.x)) ? Number(location.x) : 0,
          y: Number.isFinite(Number(location.y)) ? Number(location.y) : 0,
          z: getLocationZ(location),
          floorLabel: getLocationFloorLabel(location),
          roleLabel: planItem?.shouldPrebuild
            ? resolvedModeLabels[planItem.resolvedMode]
            : showRegionLabel
              ? regionById.get(location.regionId || "")?.name ||
                presetLocationRoleLabels[location.role || "other"]
              : presetLocationRoleLabels[location.role || "other"],
          description: composeLocationScenePrompt(location),
        };
      },
    [openingPlanByLocationId, regionById],
  );
  const allLocationMap3DNodes = React.useMemo<SceneMap3DNode[]>(
    () => locationsWithRegions.map((location) => createLocationMapNode(location, true)),
    [createLocationMapNode, locationsWithRegions],
  );
  const regionMap3DNodes = React.useMemo<SceneMap3DNode[]>(
    () => regionLocations.map((location) => createLocationMapNode(location, false)),
    [createLocationMapNode, regionLocations],
  );
  const createLocationMapEdges = React.useCallback(
    (visibleLocationIds: Set<string>): SceneMap3DEdge[] =>
      connectionEdges
        .filter(
          (edge) => visibleLocationIds.has(edge.from.id) && visibleLocationIds.has(edge.to.id),
        )
        .map((edge) => {
          const fromZ = getLocationZ(edge.from);
          const toZ = getLocationZ(edge.to);
          const isVertical = Math.abs(fromZ - toZ) > 0.001;
          return {
            id: edge.id,
            fromId: edge.from.id,
            toId: edge.to.id,
            kind: "preset",
            label: "作者连接",
            relation: isVertical ? (toZ > fromZ ? "up" : "down") : "adjacent",
            connectionType: isVertical ? "vertical" : "path",
            floorLabel: isVertical ? getLocationFloorLabel(edge.to) : undefined,
          };
        }),
    [connectionEdges],
  );
  const allLocationMap3DEdges = React.useMemo(
    () => createLocationMapEdges(new Set(locationsWithRegions.map((location) => location.id))),
    [createLocationMapEdges, locationsWithRegions],
  );
  const regionMap3DEdges = React.useMemo(
    () => createLocationMapEdges(regionLocationIds),
    [createLocationMapEdges, regionLocationIds],
  );
  const normalizedMapSearchQuery = React.useMemo(
    () => normalizeMapSearchText(mapSearchQuery),
    [mapSearchQuery],
  );
  const mapSearchResults = React.useMemo(() => {
    if (!normalizedMapSearchQuery) return [];
    return locationsWithRegions.filter((location) =>
      normalizeMapSearchText(location.name).includes(normalizedMapSearchQuery),
    );
  }, [locationsWithRegions, normalizedMapSearchQuery]);
  const regionLocationSearchResults = React.useMemo(() => {
    if (!normalizedMapSearchQuery) return [];
    return regionLocations.filter((location) =>
      normalizeMapSearchText(location.name).includes(normalizedMapSearchQuery),
    );
  }, [normalizedMapSearchQuery, regionLocations]);
  const mapSearchMatchedNodeIds = React.useMemo(
    () => mapSearchResults.map((location) => location.id),
    [mapSearchResults],
  );
  const regionMapSearchMatchedNodeIds = React.useMemo(
    () => mapSearchMatchedNodeIds.filter((id) => regionLocationIds.has(id)),
    [mapSearchMatchedNodeIds, regionLocationIds],
  );
  const regionMapGraph = React.useMemo(
    () =>
      buildRegionMap3DGraph({
        regions: normalizedRegions,
        locations: locationsWithRegions,
        selectedRegionId: selectedRegionId === "all" ? null : selectedRegionId,
        currentRegionId: selectedLocation?.regionId || null,
      }),
    [locationsWithRegions, normalizedRegions, selectedLocation?.regionId, selectedRegionId],
  );
  const regionSearchResults = React.useMemo(() => {
    if (!normalizedMapSearchQuery) return [];
    return normalizedRegions.filter((region) =>
      normalizeMapSearchText(region.name).includes(normalizedMapSearchQuery),
    );
  }, [normalizedMapSearchQuery, normalizedRegions]);
  const regionSearchMatchedNodeIds = React.useMemo(
    () => regionSearchResults.map((region) => region.id),
    [regionSearchResults],
  );
  const activeMapSearchResults =
    mapScope === "regions"
      ? regionSearchResults
      : mapScope === "region"
        ? regionLocationSearchResults
        : mapSearchResults;
  const activeMapSearchMatchedNodeIds =
    mapScope === "regions"
      ? regionSearchMatchedNodeIds
      : mapScope === "region"
        ? regionMapSearchMatchedNodeIds
        : mapSearchMatchedNodeIds;
  const activeMapNodes =
    mapScope === "regions"
      ? regionMapGraph.nodes
      : mapScope === "region"
        ? regionMap3DNodes
        : allLocationMap3DNodes;
  const activeMapEdges =
    mapScope === "regions"
      ? regionMapGraph.edges
      : mapScope === "region"
        ? regionMap3DEdges
        : allLocationMap3DEdges;
  const activeMapSelectedNodeId =
    mapScope === "regions"
      ? selectedRegionId === "all"
        ? selectedLocation?.regionId || null
        : selectedRegionId
      : selectedLocation?.id || null;
  const activeMapSearchPlaceholder =
    mapScope === "regions"
      ? "搜索区域"
      : mapScope === "allLocations"
        ? blueprintOnly ? "搜索全部场景" : "搜索全部地点"
        : blueprintOnly ? "搜索当前区域场景" : "搜索当前区域地点";
  const mapScopeLabels: Record<PresetLocationMapScope, string> = {
    regions: "区域总览",
    allLocations: blueprintOnly ? "全部场景" : "全部地点",
    region: "当前区域",
  };
  const activeMapCountLabel =
    mapScope === "regions"
      ? `${normalizedRegions.length} 个区域`
      : mapScope === "allLocations"
        ? `${locations.length} 个${blueprintOnly ? "场景" : "地点"}`
        : `${regionLocations.length} 个${blueprintOnly ? "场景" : "地点"}`;
  const activeMapCountsLabel =
    mapScope === "regions"
      ? `${normalizedRegions.length} 区域 / ${regionMapGraph.edges.length} 区域连接`
      : mapScope === "allLocations"
        ? `${locations.length} ${blueprintOnly ? "场景" : "地点"} / ${allLocationMap3DEdges.length} 连接`
        : `${regionLocations.length}/${locations.length} ${blueprintOnly ? "场景" : "地点"} / ${regionMap3DEdges.length} 连接`;

  React.useEffect(() => {
    if (locations.length === 0) {
      setSelectedLocationId(null);
      return;
    }
    if (
      !selectedLocationId ||
      !locationsWithRegions.some((location) => location.id === selectedLocationId)
    ) {
      setSelectedLocationId(locationsWithRegions[0].id);
    }
  }, [locationsWithRegions, selectedLocationId]);

  React.useEffect(() => {
    if (selectedRegionId !== "all" && !normalizedRegions.some((region) => region.id === selectedRegionId)) {
      setSelectedRegionId("all");
    }
  }, [normalizedRegions, selectedRegionId]);

  React.useEffect(() => {
    if (mapScope !== "region" || selectedRegionId !== "all") return;
    const nextRegionId = selectedLocation?.regionId || normalizedRegions[0]?.id;
    if (nextRegionId) setSelectedRegionId(nextRegionId);
  }, [mapScope, normalizedRegions, selectedLocation?.regionId, selectedRegionId]);

  const commitLocations = React.useCallback(
    (nextLocations: ScenarioPresetLocation[]) => {
      setLocations(
        ensureLocationRegionIds(
          normalizePresetLocationBlueprint(nextLocations),
          normalizedRegions,
        ),
      );
    },
    [normalizedRegions, setLocations],
  );

  const commitRegions = React.useCallback(
    (nextRegions: ScenarioMapRegion[]) => {
      const normalizedNextRegions = normalizeMapRegions(nextRegions);
      setRegions(normalizedNextRegions);
      setLocations((current) => ensureLocationRegionIds(current, normalizedNextRegions));
    },
    [setLocations, setRegions],
  );

  const addRegion = React.useCallback(() => {
    const index = normalizedRegions.length + 1;
    const id = createRegionId(`区域_${index}`, normalizedRegions);
    const nextRegion: ScenarioMapRegion = {
      id,
      name: `新区域 ${index}`,
      description: "",
      type: "other",
      order: normalizedRegions.length,
    };
    commitRegions([...normalizedRegions, nextRegion]);
    setSelectedRegionId(id);
  }, [commitRegions, normalizedRegions]);

  const updateRegion = React.useCallback(
    (regionId: string, patch: Partial<ScenarioMapRegion>) => {
      commitRegions(
        normalizedRegions.map((region) =>
          region.id === regionId ? { ...region, ...patch } : region,
        ),
      );
    },
    [commitRegions, normalizedRegions],
  );

  const deleteSelectedRegion = React.useCallback(() => {
    if (selectedRegionId === "all") return;
    const hasLocations = locationsWithRegions.some(
      (location) => location.regionId === selectedRegionId,
    );
    if (hasLocations) return;
    commitRegions(normalizedRegions.filter((region) => region.id !== selectedRegionId));
    setSelectedRegionId("all");
  }, [commitRegions, locationsWithRegions, normalizedRegions, selectedRegionId]);

  const selectLocationAndRegion = React.useCallback(
    (location: ScenarioPresetLocation) => {
      setSelectedLocationId(location.id);
      if (location.regionId) setSelectedRegionId(location.regionId);
    },
    [],
  );

  const selectLocationIdAndRegion = React.useCallback(
    (locationId: string | null) => {
      setSelectedLocationId(locationId);
      const location = locationsWithRegions.find((item) => item.id === locationId);
      if (location?.regionId) setSelectedRegionId(location.regionId);
    },
    [locationsWithRegions],
  );

  const addLocation = React.useCallback(() => {
    const index = locations.length;
    const anchor = selectedLocation || locations[0] || null;
    const angle = (index / Math.max(1, locations.length)) * Math.PI * 2 - Math.PI / 2;
    const radius = 1.5 + Math.floor(index / 8) * 0.55;
    const id = `card_location_${Date.now().toString(36)}`;
    const nextLocation: ScenarioPresetLocation = {
      id,
      name: `新地点 ${index + 1}`,
      role: "other",
      regionId:
        selectedRegionId !== "all"
          ? selectedRegionId
          : anchor?.regionId || normalizedRegions[0]?.id,
      x: Number(((anchor?.x || 0) + Math.cos(angle) * radius * 0.45).toFixed(2)),
      y: Number(((anchor?.y || 0) + Math.sin(angle) * radius * 0.45).toFixed(2)),
      z: getLocationZ(anchor),
      floorLabel: String(anchor?.floorLabel || "").trim(),
      description: "",
      openingMode: "auto",
      openingPriority: anchor ? "nearby" : "core",
      interactionFocus: "",
      navigationHint: "",
      connections: anchor ? [anchor.id] : [],
    };
    const nextLocations = ensureLocationRegionIds(
      normalizePresetLocationBlueprint([...locations, nextLocation]),
      normalizedRegions,
    );
    setLocations(nextLocations);
    setSelectedLocationId(id);
    if (nextLocation.regionId) setSelectedRegionId(nextLocation.regionId);
  }, [locations, normalizedRegions, selectedLocation, selectedRegionId, setLocations]);

  const refreshFromSeeds = React.useCallback(() => {
    const nextLocations = createPresetLocationsFromSeeds(startingLocation, seedLocations);
    const nextRegions = deriveMapRegionsFromLocations(nextLocations, normalizedRegions);
    setRegions(nextRegions);
    setLocations(ensureLocationRegionIds(nextLocations, nextRegions));
    setSelectedLocationId(nextLocations[0]?.id || null);
  }, [normalizedRegions, seedLocations, setLocations, setRegions, startingLocation]);

  const updateSelectedLocation = React.useCallback(
    (patch: Partial<ScenarioPresetLocation>) => {
      if (!selectedLocation) return;
      const nextLocations = locations.map((location) => {
        if (location.id === selectedLocation.id) {
          return { ...location, ...patch };
        }
        if (patch.role === "start" && location.role === "start") {
          return { ...location, role: "other" as const };
        }
        return location;
      });
      commitLocations(nextLocations);
      if (patch.name && selectedLocation.role === "start") {
        setStartingLocation(patch.name);
      }
    },
    [commitLocations, locations, selectedLocation, setStartingLocation],
  );

  const setSelectedAsStart = React.useCallback(() => {
    if (!selectedLocation) return;
    commitLocations(
      locations.map((location) =>
        location.id === selectedLocation.id
          ? {
              ...location,
              role: "start",
              openingMode: location.openingMode || "natural_panorama",
              openingPriority: "core",
            }
          : location.role === "start"
            ? { ...location, role: "other" }
            : location,
      ),
    );
    setStartingLocation(selectedLocation.name);
  }, [commitLocations, locations, selectedLocation, setStartingLocation]);

  const deleteSelectedLocation = React.useCallback(() => {
    if (!selectedLocation) return;
    const nextLocations = normalizePresetLocationBlueprint(
      locations
        .filter((location) => location.id !== selectedLocation.id)
        .map((location) => ({
          ...location,
          connections: (location.connections || []).filter(
            (connection) => connection !== selectedLocation.id,
          ),
        })),
    );
    setLocations(ensureLocationRegionIds(nextLocations, normalizedRegions));
    setSelectedLocationId(nextLocations[0]?.id || null);
    if (selectedLocation.role === "start" && nextLocations[0]) {
      setStartingLocation(nextLocations[0].name);
    }
  }, [locations, selectedLocation, setLocations, setStartingLocation]);

  const toggleConnection = React.useCallback(
    (targetId: string) => {
      if (!selectedLocation) return;
      const isConnected =
        selectedLocation.connections?.includes(targetId) ||
        locations
          .find((location) => location.id === targetId)
          ?.connections?.includes(selectedLocation.id);
      commitLocations(
        locations.map((location) => {
          if (location.id !== selectedLocation.id && location.id !== targetId) return location;
          const peerId = location.id === selectedLocation.id ? targetId : selectedLocation.id;
          const currentConnections = location.connections || [];
          return {
            ...location,
            connections: isConnected
              ? currentConnections.filter((connection) => connection !== peerId)
              : [...currentConnections, peerId],
          };
        }),
      );
    },
    [commitLocations, locations, selectedLocation],
  );

  const canRefreshFromSeeds = Boolean(
    startingLocation.trim() || seedLocations.some((location) => location.trim()),
  );

  return (
    <div className="rounded-lg border border-white/10 bg-black/22 p-3">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white/78">
            <MapIcon className="h-4 w-4 text-border-gold" />
            世界地图蓝图
          </div>
          <p className="mt-1 max-w-xl text-[11px] leading-relaxed text-white/42">
            {blueprintOnly
              ? "这张蓝图包含区域、可进入场景、场景坐标和连接。点击地图节点后，可以直接修改右侧内容。"
              : "这里保存的是作者设计的 3D 地点、层名和连接。生成开局世界包和玩家地图时，会沿用这些空间关系。"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={addLocation}
            className="wg-command-button inline-flex items-center gap-1.5 rounded-md border border-border-gold/25 bg-border-gold/12 px-2.5 py-1.5 text-xs font-medium text-border-gold transition hover:border-border-gold/55 hover:bg-border-gold/18"
          >
            <Plus className="h-3.5 w-3.5" />
            {blueprintOnly ? "添加场景" : "添加地点"}
          </button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)_280px]">
        <div className="max-h-[360px] overflow-y-auto rounded-lg border border-white/10 bg-black/20 p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white/68">地图分区</div>
            <button
              type="button"
              onClick={addRegion}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-gold/24 bg-border-gold/10 text-border-gold transition hover:border-border-gold/45 hover:bg-border-gold/16"
              title="添加区域"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedRegionId("all");
              setMapScope("allLocations");
            }}
            className={`mb-1.5 flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition ${
              selectedRegionId === "all"
                ? "border-cyan-300/28 bg-cyan-300/10 text-cyan-100"
                : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/18 hover:text-white"
            }`}
          >
            <span className="min-w-0 truncate">全部区域</span>
            <span className="shrink-0 text-[10px] text-white/38">{locationsWithRegions.length}</span>
          </button>

          <div className="space-y-1.5">
            {normalizedRegions.map((region) => {
              const count = regionLocationCounts.get(region.id) || 0;
              return (
                <button
                  key={region.id}
                  type="button"
                  onClick={() => {
                    setSelectedRegionId(region.id);
                    setMapScope("region");
                  }}
                  className={`w-full rounded-md border px-2.5 py-2 text-left transition ${
                    selectedRegionId === region.id
                      ? "border-border-gold/38 bg-border-gold/10"
                      : "border-white/10 bg-white/[0.025] hover:border-white/18 hover:bg-white/[0.04]"
                  }`}
                >
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-white/76">
                    {region.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-white/36">
                    {mapRegionTypeLabels[region.type || "other"] || "其他"}
                    {region.plannedLocationCount
                      ? ` / 计划 ${region.plannedLocationCount} 个${blueprintOnly ? "场景" : "地点"}`
                      : ""}
                  </span>
                </span>
                <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-white/42">
                  {region.plannedLocationCount ? `${count}/${region.plannedLocationCount}` : count}
                </span>
              </span>
            </button>
              );
            })}
          </div>

          {selectedMapRegion && (
            <div className="mt-3 rounded-md border border-white/10 bg-white/[0.025] p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-white/64">区域设置</div>
                <button
                  type="button"
                  onClick={deleteSelectedRegion}
                  disabled={selectedRegionLocationCount > 0}
                  className="h-7 w-7 rounded-md border border-red-400/15 bg-red-500/8 text-red-300/70 transition hover:border-red-300/35 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-30"
                  title={
                    selectedRegionLocationCount > 0
                      ? "区域里还有地点，不能删除"
                      : "删除区域"
                  }
                >
                  <Trash2 className="m-auto h-3.5 w-3.5" />
                </button>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] text-white/38">区域名称</span>
                <input
                  type="text"
                  value={selectedMapRegion.name}
                  onChange={(event) =>
                    updateRegion(selectedMapRegion.id, { name: event.target.value })
                  }
                  className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                />
              </label>
              <label className="mt-2 block">
                <span className="mb-1 block text-[10px] text-white/38">区域类型</span>
                <select
                  value={selectedMapRegion.type || "other"}
                  onChange={(event) =>
                    updateRegion(selectedMapRegion.id, {
                      type: event.target.value as ScenarioMapRegionType,
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                >
                  {mapRegionTypeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-2 block">
                <span className="mb-1 block text-[10px] text-white/38">{blueprintOnly ? "计划场景数" : "计划地点数"}</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  step={1}
                  value={selectedMapRegion.plannedLocationCount || ""}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    updateRegion(selectedMapRegion.id, {
                      plannedLocationCount:
                        Number.isFinite(value) && value > 0
                          ? Math.min(120, Math.max(1, Math.round(value)))
                          : undefined,
                    });
                  }}
                  className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                  placeholder="例如 12"
                />
              </label>
              <label className="mt-2 block">
                <span className="mb-1 block text-[10px] text-white/38">区域说明</span>
                <textarea
                  rows={3}
                  value={selectedMapRegion.description || ""}
                  onChange={(event) =>
                    updateRegion(selectedMapRegion.id, { description: event.target.value })
                  }
                  className="w-full resize-none rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs leading-relaxed text-white outline-none focus:border-border-gold/50"
                  placeholder="直接说明这是怎样的一大片地方，通常有什么人在这里生活或活动。"
                />
              </label>
              {!blueprintOnly && <label className="mt-2 block">
                <span className="mb-1 block text-[10px] text-white/38">区域视觉提示</span>
                <textarea
                  rows={3}
                  value={selectedMapRegion.visualGuide || ""}
                  onChange={(event) =>
                    updateRegion(selectedMapRegion.id, { visualGuide: event.target.value })
                  }
                  className="w-full resize-none rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs leading-relaxed text-white outline-none focus:border-border-gold/50"
                  placeholder="这个区域的材料、光线、颜色、生活痕迹和整体第一眼观感。"
                />
              </label>}
              {!blueprintOnly && (selectedMapRegion.conceptImages || []).length > 0 && (
                <div className="mt-2">
                  <div className="mb-1 text-[10px] text-white/38">区域概念图</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(selectedMapRegion.conceptImages || []).slice(0, 4).map((concept, index) => (
                      <div
                        key={concept.id || `${selectedMapRegion.id}_concept_${index}`}
                        className="overflow-hidden rounded border border-white/10 bg-black/30"
                      >
                        <div className="aspect-[4/3] bg-black/35">
                          <img
                            src={concept.image}
                            alt={`${selectedMapRegion.name} 概念图 ${index + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="truncate px-2 py-1 text-[10px] text-white/42">
                          {concept.note || `概念图 ${index + 1}`}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {onGenerateCurrentRegionLocations && (
                <button
                  type="button"
                  onClick={() => onGenerateCurrentRegionLocations(selectedMapRegion)}
                  disabled={isExpandingMapRegion}
                  className="mt-2 inline-flex w-full min-h-8 items-center justify-center gap-1.5 rounded-md border border-border-gold/24 bg-border-gold/10 px-3 py-1.5 text-xs font-semibold text-border-gold transition hover:border-border-gold/45 hover:bg-border-gold/16 disabled:cursor-not-allowed disabled:opacity-45"
                  title="根据这个区域说明和世界卡设定，生成一批可进入的小地点"
                >
                  <Sparkles className={`h-3.5 w-3.5 ${isExpandingMapRegion ? "animate-pulse" : ""}`} />
                  {isExpandingMapRegion ? "展开中..." : "AI 展开此区域地点"}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-2.5 py-2">
            <div className="inline-flex shrink-0 rounded-md border border-white/10 bg-black/28 p-0.5">
              {(["regions", "allLocations", "region"] as const).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => setMapScope(scope)}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold transition ${
                    mapScope === scope
                      ? "bg-border-gold/18 text-border-gold"
                      : "text-white/45 hover:text-white"
                  }`}
                >
              {mapScopeLabels[scope]}
                </button>
              ))}
            </div>
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/34" />
              <input
                type="search"
                value={mapSearchQuery}
                onChange={(event) => setMapSearchQuery(event.target.value)}
                placeholder={activeMapSearchPlaceholder}
                className="w-full rounded-md border border-white/10 bg-[#0a0b0d] py-1.5 pl-8 pr-2 text-xs text-white outline-none transition focus:border-border-gold/45"
              />
            </div>
            <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] text-white/45">
              {normalizedMapSearchQuery
                ? `${activeMapSearchResults.length} 个匹配`
                : activeMapCountLabel}
            </span>
          </div>
          {normalizedMapSearchQuery && activeMapSearchResults.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {mapScope === "regions"
                ? regionSearchResults.slice(0, 12).map((region) => (
                    <button
                      key={region.id}
                      type="button"
                      onClick={() => {
                        setSelectedRegionId(region.id);
                        setMapScope("region");
                      }}
                      className="shrink-0 rounded-full border border-cyan-300/24 bg-cyan-300/10 px-2.5 py-1 text-[10px] text-cyan-100 transition hover:bg-cyan-300/18"
                    >
                      {region.name}
                    </button>
                  ))
                : (mapScope === "region" ? regionLocationSearchResults : mapSearchResults)
                    .slice(0, 12)
                    .map((location) => (
                    <button
                      key={location.id}
                      type="button"
                      onClick={() => {
                        selectLocationAndRegion(location);
                      }}
                      className="shrink-0 rounded-full border border-cyan-300/24 bg-cyan-300/10 px-2.5 py-1 text-[10px] text-cyan-100 transition hover:bg-cyan-300/18"
                    >
                      {location.name}
                    </button>
                  ))}
            </div>
          )}
          <div className="wg-map-surface relative flex h-[340px] overflow-hidden rounded-lg border border-white/10 bg-[radial-gradient(circle_at_center,rgba(197,160,89,0.08),transparent_46%),rgba(255,255,255,0.025)] lg:min-h-[360px]">
            {locations.length === 0 ? (
              <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
                <button
                  type="button"
                  onClick={refreshFromSeeds}
                  disabled={!canRefreshFromSeeds}
                  className="wg-command-button rounded-lg border border-border-gold/25 bg-border-gold/10 px-4 py-3 text-sm font-medium text-border-gold transition hover:bg-border-gold/16 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  从旧版地点数据创建第一版地图
                </button>
              </div>
            ) : (
              <SceneMap3DView
                nodes={activeMapNodes}
                edges={activeMapEdges}
                selectedNodeId={activeMapSelectedNodeId}
                searchMatchedNodeIds={activeMapSearchMatchedNodeIds}
                onSelectNode={(nodeId) => {
                  if (mapScope === "regions") {
                    setSelectedRegionId(nodeId);
                    setMapScope("region");
                    const firstLocation = locationsWithRegions.find(
                      (location) => location.regionId === nodeId,
                    );
                    if (firstLocation) setSelectedLocationId(firstLocation.id);
                    return;
                  }
                  selectLocationIdAndRegion(nodeId);
                }}
                mode="editor"
                showFocusedNodeDetail={false}
                countsLabel={activeMapCountsLabel}
              />
            )}
          </div>
        </div>

        <div className="max-h-[360px] overflow-y-auto rounded-lg border border-white/10 bg-black/20 p-3">
          {selectedLocation ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-border-gold">
                    {selectedLocation.name}
                  </div>
                  <div className="mt-0.5 text-[10px] text-white/34">
                    {selectedLocation.id}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={deleteSelectedLocation}
                  disabled={locations.length <= 1}
                  className="h-8 w-8 shrink-0 rounded-md border border-red-400/15 bg-red-500/8 text-red-300/70 transition hover:border-red-300/35 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-30"
                  title={blueprintOnly ? "删除场景" : "删除地点"}
                >
                  <Trash2 className="m-auto h-4 w-4" />
                </button>
              </div>

              <label className="block">
                <span className="mb-1 block text-[11px] text-white/42">{blueprintOnly ? "场景名称" : "地点名称"}</span>
                <input
                  type="text"
                  value={selectedLocation.name}
                  onChange={(event) => updateSelectedLocation({ name: event.target.value })}
                  className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2.5 py-2 text-sm text-white outline-none focus:border-border-gold/50"
                />
              </label>

              {selectedLocation.role !== "start" && (
                <button
                  type="button"
                  onClick={setSelectedAsStart}
                  className="w-full rounded-md border border-border-gold/25 bg-border-gold/10 px-3 py-2 text-xs font-medium text-border-gold transition hover:bg-border-gold/16"
                >
                    {blueprintOnly ? "设为开局场景" : "设为开局地点"}
                </button>
              )}
              {selectedLocation.role === "start" && (
                <div className="rounded-md border border-border-gold/20 bg-border-gold/10 px-3 py-2 text-xs font-medium text-border-gold">
                    {blueprintOnly ? "当前开局场景" : "当前开局地点"}
                </div>
              )}

              <label className="block">
                <span className="mb-1 block text-[11px] text-white/42">场景说明</span>
                <textarea
                  rows={7}
                  value={composeLocationScenePrompt(selectedLocation)}
                  onChange={(event) =>
                    updateSelectedLocation({
                      description: event.target.value,
                      interactionFocus: "",
                      navigationHint: "",
                    })
                  }
                  className="w-full resize-none rounded border border-white/10 bg-[#0a0b0d] px-2.5 py-2 text-sm leading-relaxed text-white outline-none focus:border-border-gold/50"
                  placeholder={blueprintOnly
                    ? "直接说明这里是什么地方。现在不用写具体画面、物品或故事。"
                    : "用几句话写这个地点是什么样、第一眼有什么感觉、画面里可能自然出现什么。不要写成物品清单。"}
                />
              </label>

              <div>
                <div className="mb-2 text-[11px] text-white/42">连接到</div>
                <div className="max-h-[174px] space-y-1.5 overflow-y-auto pr-1">
                  {locations
                    .filter((location) => location.id !== selectedLocation.id)
                    .map((location) => {
                      const connected =
                        selectedLocation.connections?.includes(location.id) ||
                        location.connections?.includes(selectedLocation.id);
                      return (
                        <button
                          key={location.id}
                          type="button"
                          onClick={() => toggleConnection(location.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition ${
                            connected
                              ? "border-border-gold/24 bg-border-gold/10 text-border-gold"
                              : "border-white/10 bg-white/[0.03] text-white/58 hover:border-white/18 hover:text-white"
                          }`}
                        >
                          <span className="min-w-0 truncate">{location.name}</span>
                          {connected ? (
                            <Unlink className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Link2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                        </button>
                      );
                  })}
                </div>
              </div>

              <div className="rounded-md border border-white/10 bg-white/[0.025]">
                <button
                  type="button"
                  onClick={() => setAdvancedSettingsOpen((current) => !current)}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-xs font-semibold text-white/58 transition hover:text-border-gold"
                  aria-expanded={advancedSettingsOpen}
                >
                  <span>{blueprintOnly ? "位置、层级与所属区域" : "高级设置"}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      advancedSettingsOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {advancedSettingsOpen && (
                  <div className="space-y-3 border-t border-white/8 p-2.5">
                    <label className="block">
                      <span className="mb-1 block text-[10px] text-white/38">{blueprintOnly ? "场景类型" : "地点类型"}</span>
                      <select
                        value={selectedLocation.role || "other"}
                        onChange={(event) => {
                          const role = event.target.value as ScenarioPresetLocationRole;
                          updateSelectedLocation(
                            role === "start"
                              ? {
                                  role,
                                  openingMode:
                                    selectedLocation.openingMode || "natural_panorama",
                                  openingPriority: "core",
                                }
                              : { role },
                          );
                          if (role === "start") setStartingLocation(selectedLocation.name);
                        }}
                        className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                      >
                        {presetLocationRoleOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-[10px] text-white/38">所属区域</span>
                      <select
                        value={selectedLocation.regionId || normalizedRegions[0]?.id || ""}
                        onChange={(event) => {
                          updateSelectedLocation({ regionId: event.target.value });
                          setSelectedRegionId(event.target.value);
                        }}
                        className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                      >
                        {normalizedRegions.map((region) => (
                          <option key={region.id} value={region.id}>
                            {region.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div>
                      <div className="mb-2 text-[10px] font-medium text-white/48">
                        3D 空间位置
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <label className="block">
                          <span className="mb-1 block text-[10px] text-white/38">X</span>
                          <input
                            type="number"
                            step="0.25"
                            value={
                              Number.isFinite(Number(selectedLocation.x))
                                ? selectedLocation.x
                                : 0
                            }
                            onChange={(event) =>
                              updateSelectedLocation({
                                x: updateCoordinateValue(event.target.value),
                              })
                            }
                            className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] text-white/38">Y</span>
                          <input
                            type="number"
                            step="0.25"
                            value={
                              Number.isFinite(Number(selectedLocation.y))
                                ? selectedLocation.y
                                : 0
                            }
                            onChange={(event) =>
                              updateSelectedLocation({
                                y: updateCoordinateValue(event.target.value),
                              })
                            }
                            className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] text-white/38">Z</span>
                          <input
                            type="number"
                            step="0.25"
                            value={getLocationZ(selectedLocation)}
                            onChange={(event) =>
                              updateSelectedLocation({
                                z: updateCoordinateValue(event.target.value),
                              })
                            }
                            className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                          />
                        </label>
                      </div>
                      <label className="mt-2 block">
                        <span className="mb-1 block text-[10px] text-white/38">
                          空间层名
                        </span>
                        <input
                          type="text"
                          value={selectedLocation.floorLabel || ""}
                          onChange={(event) =>
                            updateSelectedLocation({ floorLabel: event.target.value })
                          }
                          className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                          placeholder="例如：外环、地下深处、甲板区"
                        />
                      </label>
                      <p className="mt-1 text-[10px] leading-relaxed text-white/34">
                        Z 只控制地图高度；世界内称呼写在层名里。
                      </p>
                    </div>

                    {!blueprintOnly && <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-medium text-white/48">
                          开局生成策略
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${getPlanBadgeClass(
                            selectedOpeningPlan,
                          )}`}
                        >
                          {selectedOpeningPlan?.shouldPrebuild
                            ? resolvedModeLabels[selectedOpeningPlan.resolvedMode]
                            : "只作种子"}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="mb-1 block text-[10px] text-white/38">
                            生成方式
                          </span>
                          <select
                            value={selectedLocation.openingMode || "auto"}
                            onChange={(event) =>
                              updateSelectedLocation({
                                openingMode:
                                  event.target.value as ScenarioPresetLocationOpeningMode,
                              })
                            }
                            className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                          >
                            {Object.entries(openingModeLabels).map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] text-white/38">
                            优先级
                          </span>
                          <select
                            value={
                              selectedLocation.openingPriority ||
                              selectedOpeningPlan?.openingPriority ||
                              "optional"
                            }
                            onChange={(event) =>
                              updateSelectedLocation({
                                openingPriority:
                                  event.target.value as ScenarioPresetLocationOpeningPriority,
                              })
                            }
                            className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                          >
                            {Object.entries(openingPriorityLabels).map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      {selectedOpeningPlan?.reason && (
                        <p className="mt-2 text-[10px] leading-relaxed text-white/40">
                          {selectedOpeningPlan.reason}
                        </p>
                      )}
                    </div>}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-h-[240px] items-center justify-center text-center text-sm text-white/38">
              还没有地点
            </div>
          )}
        </div>
      </div>

      {!blueprintOnly && <div className="mt-3 rounded-lg border border-white/10 bg-black/18 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => setOpeningWorldPlanOpen((current) => !current)}
              className="flex items-center gap-2 text-left text-sm font-semibold text-white/78 transition hover:text-border-gold"
              aria-expanded={openingWorldPlanOpen}
            >
              <Boxes className="h-4 w-4 text-border-gold" />
              <span>开局世界包计划</span>
              <ChevronDown
                className={`h-4 w-4 text-white/40 transition-transform ${
                  openingWorldPlanOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-white/42">
              建议包会生成核心和开局附近地点；“一键生成全部”会把地图蓝图里的所有地点都实际生成成开局场景。
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px] sm:grid-cols-4">
            <span className="rounded border border-border-gold/20 bg-border-gold/10 px-2 py-1 text-border-gold">
              {openingWorldPlan.summary.plannedLocations} 建议生成
            </span>
            <span className="rounded border border-border-gold/16 bg-white/[0.03] px-2 py-1 text-white/52">
              {openingWorldPlan.summary.naturalPanoramaCount} 轻互动
            </span>
            <span className="rounded border border-sky-300/20 bg-sky-400/10 px-2 py-1 text-sky-200">
              {openingWorldPlan.summary.statePackageCount} 重互动
            </span>
            <span className="rounded border border-white/10 bg-white/[0.03] px-2 py-1 text-white/42">
              {openingWorldPlan.summary.seedOnlyCount} 种子
            </span>
          </div>
          {onGenerateOpeningWorldPackage && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onGenerateOpeningWorldPackage("recommended")}
                disabled={
                  isGeneratingOpeningWorldPackage ||
                  openingWorldPlan.summary.plannedLocations <= 0
                }
                className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-border-gold/28 bg-border-gold/12 px-3 py-1.5 text-xs font-semibold text-border-gold transition hover:border-border-gold/55 hover:bg-border-gold/18 disabled:cursor-not-allowed disabled:opacity-45"
                title="只生成计划里建议预生成的核心和开局附近地点"
              >
                <Sparkles className={`h-3.5 w-3.5 ${isGeneratingOpeningWorldPackage ? "animate-pulse" : ""}`} />
                {isGeneratingOpeningWorldPackage ? "生成中..." : "生成建议开局包"}
              </button>
              <button
                type="button"
                onClick={() => onGenerateOpeningWorldPackage("all")}
                disabled={isGeneratingOpeningWorldPackage || openingWorldPlan.summary.totalLocations <= 0}
                className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-sky-300/22 bg-sky-400/10 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:border-sky-200/44 hover:bg-sky-400/16 disabled:cursor-not-allowed disabled:opacity-45"
                title="一次性把地图蓝图里的全部地点都生成成开局场景，可能等待很久"
              >
                <Sparkles className={`h-3.5 w-3.5 ${isGeneratingOpeningWorldPackage ? "animate-pulse" : ""}`} />
                一键生成全部
              </button>
              {selectedMapRegion && (
                <button
                  type="button"
                  onClick={() => onGenerateOpeningWorldPackage("all", selectedMapRegion.id)}
                  disabled={isGeneratingOpeningWorldPackage || selectedRegionLocationCount <= 0}
                  className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-cyan-300/24 bg-cyan-300/10 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:border-cyan-200/44 hover:bg-cyan-300/16 disabled:cursor-not-allowed disabled:opacity-45"
                  title="只把当前选中的区域生成成可进入场景"
                >
                  <Sparkles className={`h-3.5 w-3.5 ${isGeneratingOpeningWorldPackage ? "animate-pulse" : ""}`} />
                  生成当前区域
                </button>
              )}
            </div>
          )}
        </div>

        {(openingWorldGenerationMessage || openingWorldGenerationError) && (
          <div
            className={`mb-3 rounded-md border px-3 py-2 text-[11px] leading-relaxed ${
              openingWorldGenerationError
                ? "border-red-300/20 bg-red-500/10 text-red-100/82"
                : "border-border-gold/18 bg-border-gold/8 text-border-gold/82"
            }`}
          >
            {openingWorldGenerationError || openingWorldGenerationMessage}
          </div>
        )}

        {openingWorldPlan.warnings.length > 0 && (
          <div className="mb-3 space-y-1 rounded-md border border-amber-300/16 bg-amber-300/8 px-3 py-2">
            {openingWorldPlan.warnings.map((warning) => (
              <div key={warning} className="text-[11px] leading-relaxed text-amber-100/78">
                {warning}
              </div>
            ))}
          </div>
        )}

        {openingWorldPlanOpen && (
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            {openingWorldPlan.locations.map((planItem) => (
              <button
                key={planItem.locationId}
                type="button"
                onClick={() => selectLocationIdAndRegion(planItem.locationId)}
                className={`min-h-[86px] rounded-md border p-2.5 text-left transition ${
                  selectedLocationId === planItem.locationId
                    ? "border-border-gold/55 bg-border-gold/10"
                    : "border-white/10 bg-white/[0.025] hover:border-border-gold/24 hover:bg-white/[0.04]"
                }`}
              >
                <span className="mb-1.5 flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-white/78">
                      {planItem.name}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-white/34">
                      {presetLocationRoleLabels[planItem.role]} /{" "}
                      {openingPriorityLabels[planItem.openingPriority]}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${getPlanBadgeClass(planItem)}`}>
                    {planItem.shouldPrebuild
                      ? resolvedModeLabels[planItem.resolvedMode]
                      : "种子"}
                  </span>
                </span>
                <span className="line-clamp-2 text-[11px] leading-relaxed text-white/44">
                  {planItem.reason}
                </span>
                {planItem.connectionNames.length > 0 && (
                  <span className="mt-1.5 flex items-center gap-1 text-[10px] text-white/32">
                    <Sparkles className="h-3 w-3 text-border-gold/55" />
                    <span className="truncate">
                      连接：{planItem.connectionNames.join("、")}
                    </span>
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>}
    </div>
  );
}
