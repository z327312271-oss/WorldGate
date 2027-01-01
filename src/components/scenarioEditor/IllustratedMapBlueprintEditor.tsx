import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, DoorOpen, Layers3, Link2, List, Map as MapIcon, MapPin, Maximize2, Minimize2, Plus, Settings2, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import React from "react";
import { CreatorRegionEvidence } from "./CreatorRegionEvidence";
import { CreatorToolDialog } from "./CreatorToolDialog";
import { nextCreatorRegionCell } from "../../../shared/creatorManualBlueprint";
import { ROOT_SCENARIO_MAP_SPACE_ID } from "../../lib/illustratedMapBlueprint";
import { LayeredIllustratedMapView } from "../gameScreen/LayeredIllustratedMapView";
import type {
  GameplayRuleRequirement,
  IllustratedRegionMapTile,
  ScenarioCharacterRosterEntry,
  ScenarioItemDefinition,
  ScenarioMapPortalBlueprint,
  ScenarioMapRegion,
  ScenarioMapSpaceBlueprint,
  ScenarioPresetLocation,
  StatusPanelItem,
} from "../../types/game";

type Props = {
  planningReview?: import("../../../shared/creatorRegionPlan").CreatorRegionPlanReview;
  regionPlanningOnly?: boolean;
  tiles?: IllustratedRegionMapTile[];
  onRemoveContent?: (regionIds: Set<string>, locationIds: Set<string>, spaceIds: Set<string>) => void;
  regions: ScenarioMapRegion[];
  setRegions: React.Dispatch<React.SetStateAction<ScenarioMapRegion[]>>;
  locations: ScenarioPresetLocation[];
  setLocations: React.Dispatch<React.SetStateAction<ScenarioPresetLocation[]>>;
  spaces: ScenarioMapSpaceBlueprint[];
  setSpaces: React.Dispatch<React.SetStateAction<ScenarioMapSpaceBlueprint[]>>;
  portals: ScenarioMapPortalBlueprint[];
  setPortals: React.Dispatch<React.SetStateAction<ScenarioMapPortalBlueprint[]>>;
  characterRoster: ScenarioCharacterRosterEntry[];
  setCharacterRoster: React.Dispatch<React.SetStateAction<ScenarioCharacterRosterEntry[]>>;
  itemDefinitions: ScenarioItemDefinition[];
  playerStatusItems: StatusPanelItem[];
};

type EditorKind = "space" | "region" | "location" | null;

const TILE_WIDTH = 290;
const TILE_HEIGHT = 330;
const TILE_GAP = 64;
const REGION_TILE_WIDTH = 250;
const REGION_TILE_HEIGHT = 210;
const REGION_TILE_GAP = 52;
const CANVAS_PADDING = 52;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 1.4;
const ZOOM_STEP = 0.15;

const spaceKindLabels: Record<ScenarioMapSpaceBlueprint["kind"], string> = {
  surface: "地表",
  underground: "地下",
  upper: "上层",
  interior: "室内",
  special: "特殊空间",
};

const portalDirectionLabels: Record<ScenarioMapPortalBlueprint["direction"], string> = {
  down: "向下进入",
  up: "向上进入",
  inward: "进入内部",
  special: "其他方式",
};

const spaceRelationLabels: Partial<Record<NonNullable<ScenarioMapSpaceBlueprint["parentRelation"]>, string>> = {
  above: "位于上方",
  below: "位于下方",
  inside: "位于内部",
  outside: "位于外部",
  special: "通过特殊方式相连",
};

const comparisonLabels = {
  lte: "不高于",
  gte: "不低于",
  eq: "等于",
  neq: "不等于",
} as const;

const regionColors: Partial<Record<ScenarioMapRegion["type"], string>> = {
  industrial: "#6d756f",
  danger: "#765f58",
  underground: "#6c655d",
  market: "#8a794d",
  residential: "#7c744e",
  transit: "#5e7170",
  unknown: "#596d72",
};

const clampZoom = (value: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));

const getSpaceDepth = (spaceId: string, spaces: ScenarioMapSpaceBlueprint[]) => {
  const spaceById = new Map(spaces.map((space) => [space.id, space]));
  const visited = new Set<string>();
  let current = spaceById.get(spaceId);
  let depth = 0;
  while (current?.parentSpaceId && !visited.has(current.parentSpaceId)) {
    visited.add(current.parentSpaceId);
    depth += 1;
    current = spaceById.get(current.parentSpaceId);
  }
  return depth;
};

const getSpaceLevelLabel = (space: ScenarioMapSpaceBlueprint, spaces: ScenarioMapSpaceBlueprint[]) => {
  const depth = getSpaceDepth(space.id, spaces);
  if (space.kind === "surface") return "地表";
  if (space.kind === "underground") return `地下 ${Math.max(1, depth)} 层`;
  if (space.kind === "upper") return `上层 ${Math.max(1, depth)} 层`;
  if (space.kind === "interior") return depth > 1 ? `内部 · 第 ${depth} 层` : "内部";
  return depth > 0 ? `独立空间 · 第 ${depth} 层` : "独立空间";
};

const getRouteEndpoints = (
  from: { left: number; top: number },
  to: { left: number; top: number },
  tileWidth: number,
  tileHeight: number,
) => {
  const fromCenter = { x: from.left + tileWidth / 2, y: from.top + tileHeight / 2 };
  const toCenter = { x: to.left + tileWidth / 2, y: to.top + tileHeight / 2 };
  const dx = toCenter.x - fromCenter.x;
  const dy = toCenter.y - fromCenter.y;
  const distance = Math.hypot(dx, dy) || 1;
  const unitX = dx / distance;
  const unitY = dy / distance;
  const edgeDistance = Math.min(
    Math.abs(unitX) > 0.001 ? tileWidth / 2 / Math.abs(unitX) : Number.POSITIVE_INFINITY,
    Math.abs(unitY) > 0.001 ? tileHeight / 2 / Math.abs(unitY) : Number.POSITIVE_INFINITY,
  );
  return {
    x1: fromCenter.x + unitX * edgeDistance,
    y1: fromCenter.y + unitY * edgeDistance,
    x2: toCenter.x - unitX * edgeDistance,
    y2: toCenter.y - unitY * edgeDistance,
  };
};

export function IllustratedMapBlueprintEditor({
  planningReview,
  regionPlanningOnly = false,
  tiles = [],
  onRemoveContent,
  regions,
  setRegions,
  locations,
  setLocations,
  spaces,
  setSpaces,
  portals,
  setPortals,
  characterRoster,
  setCharacterRoster,
  itemDefinitions,
  playerStatusItems,
}: Props) {
  const [activeSpaceId, setActiveSpaceId] = React.useState(ROOT_SCENARIO_MAP_SPACE_ID);
  const [selectedRegionId, setSelectedRegionId] = React.useState("");
  const [selectedLocationId, setSelectedLocationId] = React.useState("");
  const [portalTargetLocationId, setPortalTargetLocationId] = React.useState("");
  const [editorKind, setEditorKind] = React.useState<EditorKind>(null);
  const [editError, setEditError] = React.useState("");
  const [confirmation, setConfirmation] = React.useState<{ message: string; apply: () => void } | null>(null);
  const [plannedSceneDraft, setPlannedSceneDraft] = React.useState("");
  const plannedSceneInput = React.useRef<HTMLInputElement>(null);
  const [collapseTarget, setCollapseTarget] = React.useState("");
  const [showSpaceNavigator, setShowSpaceNavigator] = React.useState(false);
  const [regionListOpen, setRegionListOpen] = React.useState(false);
  const [mapExpanded, setMapExpanded] = React.useState(false);
  React.useEffect(() => {
    if (!mapExpanded || editorKind || regionListOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); setMapExpanded(false); }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [mapExpanded, editorKind, regionListOpen]);
  const [zoom, setZoom] = React.useState(1);
  const [pan, setPan] = React.useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = React.useState(false);
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const dragRef = React.useRef<{
    pointerId: number;
    x: number;
    y: number;
    panX: number;
    panY: number;
  } | null>(null);

  const updatePortalRequirement = React.useCallback((
    portalId: string,
    kind: "inventory" | "player_status",
    requirement: GameplayRuleRequirement | null,
  ) => {
    setPortals((current) => current.map((portal) => {
      if (portal.id !== portalId) return portal;
      const requirements = [
        ...(portal.gameplayRule?.requirements || []).filter((item) => item.kind !== kind),
        ...(requirement ? [requirement] : []),
      ];
      return {
        ...portal,
        gameplayRule: requirements.length
          ? {
              id: portal.gameplayRule?.id || `${portal.id}_gate`,
              actionLabel: portal.gameplayRule?.actionLabel || portal.label || "通过入口",
              description: portal.gameplayRule?.description || "条件未满足，暂时不能通过这个入口。",
              requirements,
              costs: [],
              effects: [],
              repeat: { mode: "unlimited" },
            }
          : undefined,
      };
    }));
  }, [setPortals]);

  const updatePortalRuleDescription = React.useCallback((portalId: string, description: string) => {
    setPortals((current) => current.map((portal) =>
      portal.id === portalId && portal.gameplayRule
        ? { ...portal, gameplayRule: { ...portal.gameplayRule, description } }
        : portal,
    ));
  }, [setPortals]);

  const activeSpace = spaces.find((space) => space.id === activeSpaceId) || spaces[0];
  const displaySpaceName = (space?: ScenarioMapSpaceBlueprint) => {
    if (!space) return "地图";
    return space.name;
  };
  const visibleRegions = regions.filter(
    (region) => (region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID) === activeSpace?.id,
  );
  const selectedRegion = regions.find((region) => region.id === selectedRegionId);
  const selectedLocation = locations.find((location) => location.id === selectedLocationId);
  const xs = visibleRegions.map((region) => region.gridX || 0);
  const ys = visibleRegions.map((region) => region.gridY || 0);
  const minX = xs.length ? Math.min(...xs) : 0;
  const minY = ys.length ? Math.min(...ys) : 0;
  const maxX = xs.length ? Math.max(...xs) : 0;
  const maxY = ys.length ? Math.max(...ys) : 0;
  const tileWidth = regionPlanningOnly ? REGION_TILE_WIDTH : TILE_WIDTH;
  const tileHeight = regionPlanningOnly ? REGION_TILE_HEIGHT : TILE_HEIGHT;
  const tileGap = regionPlanningOnly ? REGION_TILE_GAP : TILE_GAP;
  const contentWidth = (maxX - minX + 1) * (tileWidth + tileGap) - tileGap;
  const contentHeight = (maxY - minY + 1) * (tileHeight + tileGap) - tileGap;
  const canvasWidth = Math.max(720, contentWidth + CANVAS_PADDING * 2);
  const canvasHeight = Math.max(500, contentHeight + CANVAS_PADDING * 2);
  const semanticDetail = zoom < 0.62 ? "regions" : zoom < 0.8 ? "locations" : "people";
  const regionPlanningCounts = React.useMemo(() => {
    const adjacencyKeys = new Set<string>();
    regions.forEach((region) => {
      (region.connectedRegionIds || []).forEach((targetId) => {
        adjacencyKeys.add([region.id, targetId].sort().join(":"));
      });
    });
    return {
      adjacency: adjacencyKeys.size,
      crossSpace: regions.reduce((count, region) => count + regionParentIds(region).length, 0),
    };
  }, [regions]);

  const regionPosition = (region: ScenarioMapRegion) => ({
    left: (canvasWidth - contentWidth) / 2 + ((region.gridX || 0) - minX) * (tileWidth + tileGap),
    top: (canvasHeight - contentHeight) / 2 + ((region.gridY || 0) - minY) * (tileHeight + tileGap),
  });

  const regionConnections = React.useMemo(() => {
    if (regionPlanningOnly) {
      const byId = new Map(visibleRegions.map((region) => [region.id, region]));
      const explicit = visibleRegions.some((region) => Array.isArray(region.connectedRegionIds));
      const links: Array<[string, { from: ScenarioMapRegion; to: ScenarioMapRegion }]> = [];
      const emitted = new Set<string>();
      visibleRegions.forEach((from) => {
        const targetIds = explicit
          ? (from.connectedRegionIds || [])
          : visibleRegions
              .filter((to) =>
                to.mapSpaceId === from.mapSpaceId
                && Math.abs((from.gridX || 0) - (to.gridX || 0))
                  + Math.abs((from.gridY || 0) - (to.gridY || 0)) === 1,
              )
              .map((to) => to.id);
        targetIds.forEach((targetId) => {
          const to = byId.get(targetId);
          if (!to || to.id === from.id) return;
          const key = [from.id, to.id].sort().join(":");
          if (emitted.has(key)) return;
          emitted.add(key);
          links.push([key, { from, to }]);
        });
      });
      return links;
    }
    const visibleIds = new Set(visibleRegions.map((region) => region.id));
    const locationById = new Map(locations.map((location) => [location.id, location]));
    const lines = new Map<string, { from: ScenarioMapRegion; to: ScenarioMapRegion }>();
    for (const location of locations) {
      if (!location.regionId || !visibleIds.has(location.regionId)) continue;
      for (const targetId of location.connections || []) {
        const target = locationById.get(targetId);
        if (!target?.regionId || target.regionId === location.regionId || !visibleIds.has(target.regionId)) continue;
        const ids = [location.regionId, target.regionId].sort();
        const key = ids.join(":");
        if (lines.has(key)) continue;
        const from = visibleRegions.find((region) => region.id === ids[0]);
        const to = visibleRegions.find((region) => region.id === ids[1]);
        if (from && to) lines.set(key, { from, to });
      }
    }
    return Array.from(lines.entries());
  }, [locations, regionPlanningOnly, visibleRegions]);

  const orderedSpaces = React.useMemo(() => {
    const result: ScenarioMapSpaceBlueprint[] = [];
    const visited = new Set<string>();
    const visit = (space: ScenarioMapSpaceBlueprint) => {
      if (visited.has(space.id)) return;
      visited.add(space.id);
      result.push(space);
      spaces.filter((candidate) => candidate.parentSpaceId === space.id).forEach(visit);
    };
    spaces.filter((space) => !space.parentSpaceId || !spaces.some((candidate) => candidate.id === space.parentSpaceId)).forEach(visit);
    spaces.forEach(visit);
    return result;
  }, [spaces]);

  const portalLinksByLocationId = React.useMemo(() => {
    const links = new Map<string, Array<{ portal: ScenarioMapPortalBlueprint; space: ScenarioMapSpaceBlueprint; returning: boolean }>>();
    for (const portal of portals) {
      const parentSpace = spaces.find((space) => space.id === portal.parentSpaceId);
      const childSpace = spaces.find((space) => space.id === portal.childSpaceId);
      if (childSpace) {
        links.set(portal.sourceLocationId, [
          ...(links.get(portal.sourceLocationId) || []),
          { portal, space: childSpace, returning: false },
        ]);
      }
      if (parentSpace) {
        links.set(portal.targetLocationId, [
          ...(links.get(portal.targetLocationId) || []),
          { portal, space: parentSpace, returning: true },
        ]);
      }
    }
    return links;
  }, [portals, spaces]);

  const fitView = React.useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const fittedZoom = clampZoom(Math.min(
      (viewport.clientWidth - 72) / canvasWidth,
      (viewport.clientHeight - 72) / canvasHeight,
      1,
    ));
    const nextZoom = regionPlanningOnly ? Math.max(MIN_ZOOM, fittedZoom) : fittedZoom;
    setZoom(nextZoom);
    setPan({ x: 0, y: 0 });
  }, [canvasHeight, canvasWidth, regionPlanningOnly]);

  const changeZoom = React.useCallback((nextZoom: number, anchor?: { x: number; y: number }) => {
    const normalized = clampZoom(nextZoom);
    setZoom((current) => {
      if (current === normalized) return current;
      if (anchor) {
        const ratio = normalized / current;
        setPan((currentPan) => ({
          x: anchor.x - (anchor.x - currentPan.x) * ratio,
          y: anchor.y - (anchor.y - currentPan.y) * ratio,
        }));
      }
      return normalized;
    });
  }, []);

  const handleCanvasPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button, input, textarea, select, summary")) return;
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleCanvasPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setPan({
      x: drag.panX + event.clientX - drag.x,
      y: drag.panY + event.clientY - drag.y,
    });
  };

  const handleCanvasPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const handleCanvasWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    changeZoom(zoom + (event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP), {
      x: event.clientX - bounds.left - bounds.width / 2,
      y: event.clientY - bounds.top - bounds.height / 2,
    });
  };

  React.useEffect(() => {
    if (!spaces.some((space) => space.id === activeSpaceId)) {
      setActiveSpaceId(spaces[0]?.id || ROOT_SCENARIO_MAP_SPACE_ID);
    }
  }, [activeSpaceId, spaces]);

  React.useEffect(() => {
    if (regionPlanningOnly) return undefined;
    const frame = window.requestAnimationFrame(fitView);
    return () => window.cancelAnimationFrame(frame);
  }, [activeSpaceId, fitView, regionPlanningOnly, visibleRegions.length]);

  React.useEffect(() => {
    if (regionPlanningOnly) return undefined;
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => fitView());
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [fitView, regionPlanningOnly]);

  React.useEffect(() => {
    if (!editorKind && !showSpaceNavigator) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEditorKind(null);
        setShowSpaceNavigator(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [editorKind, showSpaceNavigator]);

  const openRegionEditor = (regionId: string) => {
    const region = regions.find(item => item.id === regionId);
    if (region) setActiveSpaceId(region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID);
    setSelectedRegionId(regionId);
    setSelectedLocationId("");
    setPlannedSceneDraft("");
    setCollapseTarget("");
    setEditError("");
    setEditorKind("region");
  };

  const openLocationEditor = (regionId: string, locationId: string) => {
    setSelectedRegionId(regionId);
    setSelectedLocationId(locationId);
    setEditorKind("location");
  };

  const getCharacterNames = (locationId: string) => characterRoster
    .filter((entry) => entry.primaryLocationId === locationId || entry.frequentLocationIds?.includes(locationId))
    .map((entry) => entry.name);

  const getFrequentRegionIds = (locationIds: string[]) => Array.from(new Set(
    locations
      .filter((location) => locationIds.includes(location.id))
      .map((location) => location.regionId)
      .filter((value): value is string => Boolean(value)),
  ));

  const getActivityWeight = (entry: ScenarioCharacterRosterEntry, locationId: string) =>
    Math.max(1, Math.min(100, Math.round(
      Number(entry.activityLocationWeights?.[locationId]) ||
        (entry.primaryLocationId === locationId ? 100 : 70),
    )));

  const setActivityWeight = (characterId: string, locationId: string, weight: number) => {
    setCharacterRoster((current) => current.map((entry) => entry.id === characterId
      ? {
          ...entry,
          activityLocationWeights: {
            ...(entry.activityLocationWeights || {}),
            [locationId]: Math.max(1, Math.min(100, Math.round(weight || 1))),
          },
        }
      : entry));
  };

  const setCharacterPrimaryHere = (characterId: string, enabled: boolean) => {
    if (!selectedLocation) return;
    setCharacterRoster((current) => current.map((entry) => {
      if (entry.id !== characterId) return entry;
      const frequentLocationIds = (entry.frequentLocationIds || []).filter((id) => id !== selectedLocation.id);
      const activityLocationWeights = { ...(entry.activityLocationWeights || {}) };
      if (enabled) {
        if (entry.primaryLocationId && entry.primaryLocationId !== selectedLocation.id) {
          delete activityLocationWeights[entry.primaryLocationId];
        }
        activityLocationWeights[selectedLocation.id] = activityLocationWeights[selectedLocation.id] || 100;
      } else {
        delete activityLocationWeights[selectedLocation.id];
      }
      return {
        ...entry,
        primaryLocationId: enabled ? selectedLocation.id : undefined,
        primaryRegionId: enabled ? selectedLocation.regionId : undefined,
        frequentLocationIds,
        frequentRegionIds: getFrequentRegionIds(frequentLocationIds),
        activityLocationWeights,
      };
    }));
  };

  const setCharacterFrequentHere = (characterId: string, enabled: boolean) => {
    if (!selectedLocation) return;
    setCharacterRoster((current) => current.map((entry) => {
      if (entry.id !== characterId || entry.primaryLocationId === selectedLocation.id) return entry;
      const frequentLocationIds = new Set<string>(entry.frequentLocationIds || []);
      const activityLocationWeights = { ...(entry.activityLocationWeights || {}) };
      if (enabled) frequentLocationIds.add(selectedLocation.id);
      else frequentLocationIds.delete(selectedLocation.id);
      if (enabled) activityLocationWeights[selectedLocation.id] = activityLocationWeights[selectedLocation.id] || 70;
      else delete activityLocationWeights[selectedLocation.id];
      const nextIds = Array.from(frequentLocationIds);
      return { ...entry, frequentLocationIds: nextIds, frequentRegionIds: getFrequentRegionIds(nextIds), activityLocationWeights };
    }));
  };

  const moveRegion = (dx: number, dy: number) => {
    if (!selectedRegion) return;
    const gridX = (selectedRegion.gridX || 0) + dx;
    const gridY = (selectedRegion.gridY || 0) + dy;
    const occupied = visibleRegions.some(
      (region) => region.id !== selectedRegion.id && region.gridX === gridX && region.gridY === gridY,
    );
    if (occupied) { setEditError("这个位置已有区域，请选择其他方向。"); return; }
    if (visibleRegions.some(region => selectedRegion.connectedRegionIds?.includes(region.id)
      && Math.abs((region.gridX || 0) - gridX) + Math.abs((region.gridY || 0) - gridY) !== 1)) {
      setEditError("移动后会跨过其他地块连接。请先调整该区域的连接，再移动。");
      return;
    }
    setEditError("");
    setRegions((current) => current.map(
      (region) => region.id === selectedRegion.id ? { ...region, gridX, gridY } : region,
    ));
  };

  const addRegion = () => {
    if (!activeSpace) return;
    const stamp = Date.now();
    const id = `region_${stamp}`;
    setRegions((current) => [...current, {
      id,
      name: "新区域",
      description: "",
      visualGuide: "",
      type: "other",
      mapSpaceId: activeSpace.id,
      ...nextCreatorRegionCell(visibleRegions),
      connectedRegionIds: [],
      order: current.length,
    }]);
    setSelectedRegionId(id);
    setEditorKind("region");
  };

  const addInternalRegion = () => {
    if (!selectedRegion || !activeSpace) return;
    const id = `region_${Date.now()}`, spaceId = `map_space_${Date.now()}`;
    setSpaces(current => [...current, { id: spaceId, name: `${selectedRegion.name}内部`,
      kind: "interior", parentSpaceId: activeSpace.id, parentRelation: "inside" }]);
    setRegions(current => [...current, { id, name: "新内部区域", description: "", visualGuide: "", type: "other",
      mapSpaceId: spaceId, parentRegionId: selectedRegion.id, gridX: 0, gridY: 0,
      connectedRegionIds: [], order: current.length }]);
    setActiveSpaceId(spaceId);
    setSelectedRegionId(id);
    setPlannedSceneDraft("");
  };

  const changeRegionSpace = (spaceId: string) => {
    if (!selectedRegion || spaceId === selectedRegion.mapSpaceId) return;
    if (regions.some(r => regionParentIds(r).includes(selectedRegion.id)) || locations.some(l => l.regionId === selectedRegion.id)) {
      setEditError("这个区域已有内部区域或正式场景。请先调整它们的归属和入口，再移动所属地图。");
      return;
    }
    const cell = nextCreatorRegionCell(regions.filter(r => r.mapSpaceId === spaceId));
    setRegions(current => current.map(r => r.id === selectedRegion.id
      ? { ...r, mapSpaceId: spaceId, ...cell, parentRegionId: undefined, parentRegionIds: undefined, connectedRegionIds: [] }
      : { ...r, connectedRegionIds: r.connectedRegionIds?.filter(id => id !== selectedRegion.id) }));
    setActiveSpaceId(spaceId);
    setEditError("");
  };

  const collapseRegion = () => {
    if (!selectedRegion || !collapseTarget) return;
    if (regions.some(r => regionParentIds(r).includes(selectedRegion.id)) || tiles.some(t => t.regionId === selectedRegion.id)
      || locations.some(l => l.regionId === selectedRegion.id)) {
      setEditError("这个区域已有内部区域、正式场景或地图，不能直接收为名单中的一个场景。");
      return;
    }
    const sourceSpace = spaces.find(s => s.id === selectedRegion.mapSpaceId);
    const removeEmptyInterior = sourceSpace?.kind === "interior"
      && !regions.some(r => r.id !== selectedRegion.id && r.mapSpaceId === sourceSpace.id)
      && !spaces.some(s => s.parentSpaceId === sourceSpace.id)
      && !portals.some(p => p.parentSpaceId === sourceSpace.id || p.childSpaceId === sourceSpace.id);
    setConfirmation({
      message: `将“${selectedRegion.name}”收为一个拟定场景？原区域及其内部拟定名单将移除。${removeEmptyInterior ? "不再有内容的内部地图也将移除。" : ""}`,
      apply: () => {
        setRegions(current => current.filter(r => r.id !== selectedRegion.id).map(r => {
          const names = r.id === collapseTarget ? [...new Set([...(r.plannedSceneNames || []), selectedRegion.name])] : undefined;
          return { ...r, connectedRegionIds: r.connectedRegionIds?.filter(id => id !== selectedRegion.id),
            ...(names ? { plannedSceneNames: names, plannedLocationCount: names.length } : {}) };
        }));
        if (removeEmptyInterior) setSpaces(current => current.filter(s => s.id !== sourceSpace!.id));
        openRegionEditor(collapseTarget);
      },
    });
  };

  const addPlanningSpace = () => {
    if (!activeSpace) return;
    const id = `map_space_${Date.now()}`;
    setSpaces((current) => [...current, {
      id, name: "新空间", kind: "special",
      parentSpaceId: activeSpace.id, parentRelation: "special",
    }]);
    setActiveSpaceId(id);
    setEditorKind("space");
  };

  const toggleRegionConnection = (targetId: string) => {
    if (!selectedRegion) return;
    const connected = selectedRegion.connectedRegionIds?.includes(targetId);
    const target = regions.find(region => region.id === targetId);
    if (!connected && (!target || Math.abs((target.gridX || 0) - (selectedRegion.gridX || 0))
      + Math.abs((target.gridY || 0) - (selectedRegion.gridY || 0)) !== 1)) {
      setEditError("只有同一地图上四向相邻的区域才能直接连接。");
      return;
    }
    const hasDesignedConnection = locations.some((location) => location.regionId === selectedRegion.id
      && location.connections?.some((id) => locations.some((target) => target.id === id && target.regionId === targetId)));
    if (hasDesignedConnection) {
      setEditError("这两个区域已有具体场景通路，请在第三步编辑入口后再调整区域关系。");
      return;
    }
    setEditError("");
    setRegions((current) => current.map((region) => {
      if (region.id !== selectedRegion.id && region.id !== targetId) return region;
      const otherId = region.id === targetId ? selectedRegion.id : targetId;
      const ids = new Set(region.connectedRegionIds || []);
      if (connected) ids.delete(otherId); else ids.add(otherId);
      return { ...region, connectedRegionIds: [...ids] };
    }));
  };

  const changeParentSpace = (parentSpaceId: string) => {
    if (!activeSpace) return;
    if (portals.some((portal) => portal.childSpaceId === activeSpace.id)) {
      setEditError("这个空间已有具体入口，请先在第三步调整入口。");
      return;
    }
    setEditError("");
    setSpaces((current) => current.map((space) => space.id === activeSpace.id
      ? { ...space, parentSpaceId, parentLocationId: undefined } : space));
    setRegions((current) => current.map((region) => region.mapSpaceId === activeSpace.id
      ? { ...region, parentRegionId: undefined, parentRegionIds: undefined } : region));
  };

  const canBeParentSpace = (space: ScenarioMapSpaceBlueprint) => {
    const visited = new Set<string>();
    let candidate: ScenarioMapSpaceBlueprint | undefined = space;
    while (candidate && !visited.has(candidate.id)) {
      if (candidate.id === activeSpace?.id) return false;
      visited.add(candidate.id);
      candidate = spaces.find((item) => item.id === candidate?.parentSpaceId);
    }
    return true;
  };

  const addLocation = () => {
    if (!selectedRegion) return;
    const id = `location_${Date.now()}`;
    setLocations((current) => [...current, {
      id,
      name: "新场景",
      description: "",
      role: "other",
      regionId: selectedRegion.id,
      x: 0,
      y: 0,
      z: 0,
      markerX: 0.5,
      markerY: 0.5,
      connections: [],
      openingMode: "auto",
      openingPriority: "optional",
    }]);
    setSelectedLocationId(id);
    setEditorKind("location");
  };

  const addPlannedScene = () => {
    if (!selectedRegion || !plannedSceneDraft.trim()) return;
    const name = plannedSceneDraft.trim();
    setRegions((current) => current.map((region) => {
      if (region.id !== selectedRegion.id) return region;
      const names = [...new Set([...(region.plannedSceneNames || []), name])];
      return { ...region, plannedSceneNames: names, plannedLocationCount: names.length };
    }));
    setPlannedSceneDraft("");
  };

  const removePlannedScene = (name: string) => {
    if (!selectedRegion?.plannedSceneNames) return;
    const names = selectedRegion.plannedSceneNames.filter((item) => item !== name);
    setRegions((current) => current.map((region) => region.id === selectedRegion.id
      ? names.length > 0
        ? { ...region, plannedSceneNames: names, plannedLocationCount: names.length }
        : (() => {
          const { plannedSceneNames: _plannedSceneNames, plannedLocationCount: _plannedLocationCount, ...rest } = region;
          return rest;
        })()
      : region));
  };

  const addSpaceFromLocation = () => {
    if (!activeSpace || !selectedLocation) return;
    const stamp = Date.now();
    const id = `map_space_${stamp}`;
    const regionId = `region_${stamp}`;
    const targetLocationId = `location_${stamp}`;
    setSpaces((current) => [...current, {
      id,
      name: "新地图",
      kind: "interior",
      parentSpaceId: activeSpace.id,
      parentLocationId: selectedLocation.id,
    }]);
    setRegions((current) => [...current, {
      id: regionId,
      name: "新区域",
      description: "",
      type: "other",
      mapSpaceId: id,
      gridX: 0,
      gridY: 0,
      plannedLocationCount: 5,
      order: current.length,
    }]);
    setLocations((current) => [...current, {
      id: targetLocationId,
      name: "入口",
      description: "",
      role: "transit",
      regionId,
      x: 0,
      y: 0,
      z: 0,
      markerX: 0.5,
      markerY: 0.5,
      connections: [],
      openingMode: "auto",
      openingPriority: "optional",
    }]);
    setPortals((current) => [...current, {
      id: `map_portal_${stamp}`,
      parentSpaceId: activeSpace.id,
      childSpaceId: id,
      sourceLocationId: selectedLocation.id,
      targetLocationId,
      direction: "inward",
      label: "入口",
      visibleFeature: "门",
    }]);
    setActiveSpaceId(id);
    setSelectedRegionId(regionId);
    setSelectedLocationId(targetLocationId);
    setEditorKind(null);
  };

  const connectToExistingMap = () => {
    if (!activeSpace || !selectedLocation || !portalTargetLocationId) return;
    const targetLocation = locations.find((location) => location.id === portalTargetLocationId);
    const targetRegion = regions.find((region) => region.id === targetLocation?.regionId);
    const targetSpace = spaces.find(
      (space) => space.id === (targetRegion?.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID),
    );
    if (!targetLocation || !targetSpace || targetSpace.id === activeSpace.id) return;
    const stamp = Date.now();
    setSpaces((current) => current.map((space) =>
      space.id === targetSpace.id
        ? { ...space, parentSpaceId: activeSpace.id, parentLocationId: selectedLocation.id }
        : space,
    ));
    setPortals((current) => [...current, {
      id: `map_portal_${stamp}`,
      parentSpaceId: activeSpace.id,
      childSpaceId: targetSpace.id,
      sourceLocationId: selectedLocation.id,
      targetLocationId: targetLocation.id,
      direction: targetSpace.kind === "underground"
        ? "down"
        : targetSpace.kind === "upper"
          ? "up"
          : targetSpace.kind === "interior"
            ? "inward"
            : "special",
      label: "入口",
      visibleFeature: "入口",
    }]);
    setPortalTargetLocationId("");
  };

  const toggleConnection = (targetId: string) => {
    if (!selectedLocation) return;
    const connected = selectedLocation.connections?.includes(targetId) || false;
    setLocations((current) => current.map((location) => {
      if (location.id !== selectedLocation.id && location.id !== targetId) return location;
      const otherId = location.id === selectedLocation.id ? targetId : selectedLocation.id;
      const next = new Set(location.connections || []);
      if (connected) next.delete(otherId);
      else next.add(otherId);
      return { ...location, connections: Array.from(next) };
    }));
  };

  const removeMapContent = (directRegionIds: Set<string>, directLocationIds: Set<string>, rootSpaceIds = new Set<string>()) => {
    const removedSpaceIds = new Set(rootSpaceIds);
    let changed = true;
    while (changed) {
      changed = false;
      for (const portal of portals) {
        if (directLocationIds.has(portal.sourceLocationId) || directLocationIds.has(portal.targetLocationId)) {
          if (!removedSpaceIds.has(portal.childSpaceId)) {
            removedSpaceIds.add(portal.childSpaceId);
            changed = true;
          }
        }
      }
      for (const space of spaces) {
        if (space.parentSpaceId && removedSpaceIds.has(space.parentSpaceId) && !removedSpaceIds.has(space.id)) {
          removedSpaceIds.add(space.id);
          changed = true;
        }
        if (space.parentLocationId && directLocationIds.has(space.parentLocationId) && !removedSpaceIds.has(space.id)) {
          removedSpaceIds.add(space.id);
          changed = true;
        }
      }
      for (const region of regions) {
        if (regionParentIds(region).length && regionParentIds(region).every(id => directRegionIds.has(id))
          && !directRegionIds.has(region.id)) {
          directRegionIds.add(region.id);
          changed = true;
        }
        if (removedSpaceIds.has(region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID) && !directRegionIds.has(region.id)) {
          directRegionIds.add(region.id);
          changed = true;
        }
      }
      for (const location of locations) {
        if (directRegionIds.has(location.regionId || "") && !directLocationIds.has(location.id)) {
          directLocationIds.add(location.id);
          changed = true;
        }
      }
    }
    const imageCount = tiles.filter((tile) => directRegionIds.has(tile.regionId)).length;
    setConfirmation({
      message: `删除 ${directRegionIds.size} 个区域、${directLocationIds.size} 个场景和 ${removedSpaceIds.size} 个空间？${imageCount ? `涉及 ${imageCount} 张已有地图。` : ""}关联入口和人物地点分配也会移除。`,
      apply: () => {
        setEditorKind(null);
        if (removedSpaceIds.has(activeSpaceId)) setActiveSpaceId(ROOT_SCENARIO_MAP_SPACE_ID);
        if (onRemoveContent) {
          onRemoveContent(directRegionIds, directLocationIds, removedSpaceIds);
          return;
        }
        setSpaces((current) => current.filter((space) => !removedSpaceIds.has(space.id)));
        setRegions((current) => current.filter((region) => !directRegionIds.has(region.id)).map((region) => setRegionParentIds({
          ...region,
          connectedRegionIds: region.connectedRegionIds?.filter((id) => !directRegionIds.has(id)),
        }, regionParentIds(region).filter(id => !directRegionIds.has(id)))));
        setLocations((current) => current
          .filter((location) => !directLocationIds.has(location.id))
          .map((location) => ({
            ...location,
            connections: (location.connections || []).filter((id) => !directLocationIds.has(id)),
          })));
        setPortals((current) => current.filter((portal) =>
          !removedSpaceIds.has(portal.parentSpaceId)
          && !removedSpaceIds.has(portal.childSpaceId)
          && !directLocationIds.has(portal.sourceLocationId)
          && !directLocationIds.has(portal.targetLocationId)));
        setCharacterRoster((current) => current.map((entry) => {
          const frequentLocationIds = (entry.frequentLocationIds || []).filter((id) => !directLocationIds.has(id));
          const primaryRemoved = Boolean(entry.primaryLocationId && directLocationIds.has(entry.primaryLocationId));
          const activityLocationWeights = Object.fromEntries(
            Object.entries(entry.activityLocationWeights || {}).filter(([locationId]) => !directLocationIds.has(locationId)),
          );
          return {
            ...entry,
            primaryLocationId: primaryRemoved ? undefined : entry.primaryLocationId,
            primaryRegionId: primaryRemoved || directRegionIds.has(entry.primaryRegionId || "") ? undefined : entry.primaryRegionId,
            frequentLocationIds,
            frequentRegionIds: getFrequentRegionIds(frequentLocationIds),
            activityLocationWeights,
          };
        }));
      },
    });
  };

  const deleteSelectedRegion = () => {
    if (!selectedRegion) return;
    const removedLocationIds = new Set(
      locations.filter((location) => location.regionId === selectedRegion.id).map((location) => location.id),
    );
    removeMapContent(new Set([selectedRegion.id]), removedLocationIds);
  };

  const deleteSelectedLocation = () => {
    if (!selectedLocation) return;
    removeMapContent(new Set(), new Set([selectedLocation.id]));
  };

  const deleteActiveSpace = () => {
    if (!activeSpace || activeSpace.id === ROOT_SCENARIO_MAP_SPACE_ID) return;
    removeMapContent(new Set(), new Set(), new Set([activeSpace.id]));
  };

  return (
    <div className={`${mapExpanded ? "fixed inset-0 z-[70]" : "relative"} bg-[#11120f] ${regionPlanningOnly ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "overflow-hidden rounded border border-white/10"}`}>
      <div className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-1 border-b border-white/10 px-2 py-1">
          <button
            type="button"
            onClick={() => setShowSpaceNavigator((current) => !current)}
            className="flex min-w-0 max-w-full items-center gap-2 px-1 py-1 text-left text-white/72 hover:text-white"
            aria-expanded={showSpaceNavigator}
            title="查看地图层级"
          >
            <Layers3 className="h-4 w-4 shrink-0 text-border-gold/70" />
            <span className="min-w-0 max-w-48 truncate text-xs font-semibold">{displaySpaceName(activeSpace)}</span>
            {activeSpace && activeSpace.id !== ROOT_SCENARIO_MAP_SPACE_ID && <span className="shrink-0 border border-white/10 px-2 py-0.5 text-[10px] font-normal text-white/38">{getSpaceLevelLabel(activeSpace, spaces)}</span>}
          </button>
        <div className="flex items-center gap-1">
          {regionPlanningOnly && <button type="button" onClick={() => setMapExpanded(current => !current)}
            title={mapExpanded ? "收起地图" : "展开地图"} aria-label={mapExpanded ? "收起地图" : "展开地图"}
            className="inline-flex h-8 w-8 items-center justify-center text-white/58 hover:bg-white/[0.05] hover:text-white">
            {mapExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>}
          <button type="button" onClick={() => { setEditError(""); setEditorKind("space"); }} title="编辑当前地图" className="inline-flex h-8 w-8 items-center justify-center text-white/42 hover:bg-white/[0.05] hover:text-white"><Settings2 className="h-4 w-4" /></button>
          {regionPlanningOnly && <button type="button" onClick={addPlanningSpace} className="inline-flex h-8 items-center gap-1 px-2 text-xs text-white/58 hover:text-white"><Plus className="h-3.5 w-3.5" />新增空间</button>}
          <button type="button" onClick={addRegion} className="inline-flex h-8 items-center gap-1 border border-white/12 px-2.5 text-xs text-white/58 hover:bg-white/[0.05] hover:text-white"><Plus className="h-3.5 w-3.5" />增加区域</button>
        </div>
      </div>

      {showSpaceNavigator && (
        <div className="absolute left-3 top-[58px] z-40 w-[min(320px,calc(100%-24px))] border border-white/14 bg-[#171813] p-2 shadow-2xl">
          <div className="px-2 pb-2 pt-1 text-[10px] font-semibold text-white/32">地图层级</div>
          <div className="max-h-72 overflow-y-auto">
            {orderedSpaces.map((space) => {
              const depth = getSpaceDepth(space.id, spaces);
              const sourceLocation = locations.find((location) => location.id === space.parentLocationId);
              return (
                <button
                  key={space.id}
                  type="button"
                  onClick={() => {
                    setActiveSpaceId(space.id);
                    setShowSpaceNavigator(false);
                    setEditorKind(null);
                  }}
                  className={`flex w-full items-center gap-2 border-l-2 py-2 pr-2 text-left transition ${space.id === activeSpace?.id ? "border-border-gold bg-border-gold/10 text-white" : "border-transparent text-white/55 hover:bg-white/[0.04] hover:text-white/82"}`}
                  style={{ paddingLeft: 10 + depth * 16 }}
                >
                  <MapIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{displaySpaceName(space)}</span>
                    {regionPlanningOnly && space.parentRelation && (
                      <span className="mt-0.5 block truncate text-[10px] text-white/30">
                        {spaceRelationLabels[space.parentRelation] || "与上一层相连"}
                      </span>
                    )}
                    {!regionPlanningOnly && sourceLocation && <span className="mt-0.5 block truncate text-[10px] text-white/30">从“{sourceLocation.name}”进入</span>}
                  </span>
                  {space.id !== ROOT_SCENARIO_MAP_SPACE_ID && <span className="shrink-0 text-[10px] text-white/34">{getSpaceLevelLabel(space, spaces)}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {regionPlanningOnly ? (
        <div
          className="relative flex min-h-0 flex-1 overflow-hidden bg-[#080b0f]"
          data-testid="creator-region-spatial-map"
        >
          <LayeredIllustratedMapView
            planningMode
            mapSpaces={spaces}
            tiles={tiles}
            planningRegions={regions}
            activeMapSpaceId={activeSpace?.id}
            onSelectMapSpace={(mapSpaceId) => {
              if (spaces.some((space) => space.id === mapSpaceId)) setActiveSpaceId(mapSpaceId);
            }}
            onSelectRegion={(regionId) => {
              const region = regions.find((candidate) => candidate.id === regionId);
              if (!region) return;
              setSelectedRegionId(region.id);
              setActiveSpaceId(region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID);
            }}
            onEditRegion={openRegionEditor}
          />
        </div>
      ) : (
      <div
        ref={viewportRef}
        className={`relative h-[clamp(500px,64vh,720px)] overflow-hidden bg-[#cec09a] ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
        data-testid="illustrated-blueprint-canvas"
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerEnd}
        onPointerCancel={handleCanvasPointerEnd}
        onWheel={handleCanvasWheel}
        style={{ touchAction: "none" }}
      >
        <div className="absolute right-3 top-3 z-30 flex items-center border border-[#4f432e]/25 bg-[#f5ebcf]/95 p-1 text-[#4a3c29] shadow-[0_5px_16px_rgba(61,46,25,.2)]">
          <button type="button" onClick={() => changeZoom(zoom - ZOOM_STEP)} title="缩小地图" aria-label="缩小地图" className="inline-flex h-8 w-8 items-center justify-center hover:bg-[#dbcaa1]"><ZoomOut className="h-4 w-4" /></button>
          <span className="w-12 text-center text-[10px] font-semibold tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => changeZoom(zoom + ZOOM_STEP)} title="放大地图" aria-label="放大地图" className="inline-flex h-8 w-8 items-center justify-center hover:bg-[#dbcaa1]"><ZoomIn className="h-4 w-4" /></button>
          <button type="button" onClick={fitView} title="适应窗口" aria-label="让地图适应窗口" className="ml-1 inline-flex h-8 w-8 items-center justify-center border-l border-[#4f432e]/16 hover:bg-[#dbcaa1]"><Maximize2 className="h-4 w-4" /></button>
        </div>

        <div
          className="absolute left-1/2 top-1/2"
          style={{
            width: canvasWidth,
            height: canvasHeight,
            transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "center",
            backgroundImage: "linear-gradient(rgba(91,70,39,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(91,70,39,.08) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        >
          <svg className="pointer-events-none absolute inset-0 z-0" width={canvasWidth} height={canvasHeight} aria-hidden="true">
            {regionConnections.map(([key, connection]) => {
              const from = regionPosition(connection.from);
              const to = regionPosition(connection.to);
              const route = getRouteEndpoints(from, to, tileWidth, tileHeight);
              return (
                <g key={key}>
                  <line {...route} stroke="#f7eccb" strokeWidth="10" strokeLinecap="round" opacity="0.96" />
                  <line {...route} stroke="#4e3218" strokeWidth="5" strokeLinecap="round" opacity="0.94" />
                  <circle cx={route.x1} cy={route.y1} r="7" fill="#4e3218" />
                  <circle cx={route.x2} cy={route.y2} r="7" fill="#4e3218" />
                </g>
              );
            })}
          </svg>

          {visibleRegions.map((region) => {
            const position = regionPosition(region);
            const regionLocations = locations.filter((location) => location.regionId === region.id);
            const backgroundColor = regionColors[region.type] || "#667657";
            const visibleLocationCount = semanticDetail === "people" ? 5 : 7;
            const visibleLocations = regionLocations.slice(0, visibleLocationCount);
            const showRegionOverview = regionPlanningOnly && semanticDetail === "regions";
            const parentRegions = regions.filter(candidate => regionParentIds(region).includes(candidate.id));
            const childRegionLinks = regions
              .filter((childRegion) => regionParentIds(childRegion).includes(region.id))
              .map((childRegion) => ({
                region: childRegion,
                space: spaces.find((space) => space.id === childRegion.mapSpaceId),
              }))
              .filter((link) => link.space);
            return (
              <section
                key={region.id}
                className={`absolute z-10 flex overflow-hidden border bg-[#f1e7c9] shadow-[0_10px_24px_rgba(61,46,25,.22)] ${selectedRegionId === region.id ? "border-[#7e442e] ring-4 ring-[#7e442e]/16" : "border-[#4f432e]/55"}`}
                style={{ left: position.left, top: position.top, width: tileWidth, height: tileHeight }}
              >
                <div className="w-2 shrink-0" style={{ backgroundColor }} />
                <div className="flex min-w-0 flex-1 flex-col">
                  {showRegionOverview ? (
                    <button
                      type="button"
                      onClick={() => openRegionEditor(region.id)}
                      className="flex h-full min-h-0 flex-col items-center justify-center px-5 text-center text-[26px] font-semibold leading-tight text-[#30291d] hover:bg-[#e7d8b4]"
                    >
                      {region.name}
                      {parentRegions.length > 0 && (
                        <span className="mt-2 max-w-full text-[10px] font-normal leading-4 text-[#776344]">
                          可通往 {parentRegions.map(parent => parent.name).join("、")} · 具体入口第三步确定
                        </span>
                      )}
                      {childRegionLinks.length > 0 && (
                        <span className="mt-2 max-w-full text-[10px] font-normal leading-4 text-[#776344]">
                          可通往 {childRegionLinks.map((link) => link.region.name).join("、")} · 具体入口第三步确定
                        </span>
                      )}
                    </button>
                  ) : (
                    <button type="button" onClick={() => openRegionEditor(region.id)} className="flex min-h-12 items-center justify-between border-b border-[#66583d]/20 px-3 text-left hover:bg-[#e7d8b4]">
                      <span className="min-w-0 truncate text-sm font-semibold text-[#30291d]">{region.name}</span>
                      <span className="ml-2 shrink-0 text-[10px] text-[#695d48]/65">{regionPlanningOnly ? "区域" : `${regionLocations.length} 个场景`}</span>
                    </button>
                  )}
                  {regionPlanningOnly && !showRegionOverview && parentRegions.length > 0 && (
                    <div className="flex items-center gap-1 border-b border-[#66583d]/14 px-3 py-1.5 text-[10px] leading-4 text-[#776344]">
                      <Layers3 className="h-3 w-3 shrink-0" />
                      <span className="truncate">可通往 {parentRegions.map(parent => parent.name).join("、")} · 具体入口第三步确定</span>
                    </div>
                  )}
                  {!showRegionOverview && regionPlanningOnly ? (
                    <>
                      <button type="button" onClick={() => openRegionEditor(region.id)} className="min-h-0 flex-1 px-3 py-3 text-left text-[#4f4636] hover:bg-[#e7d8b4]">
                        <span className="block text-[10px] font-semibold text-[#6b5b43]/58">区域作用</span>
                        <span className="mt-1.5 line-clamp-6 block text-xs leading-5">
                          {region.description || "点击补充这个区域承担什么作用。"}
                        </span>
                        {(region.plannedSceneNames || region.sceneFunctions || []).length > 0 && (
                          <span className="mt-3 line-clamp-2 block border-t border-[#66583d]/14 pt-2 text-[10px] leading-4 text-[#6b5b43]/68">
                            {region.plannedSceneNames ? "拟定场景：" : ""}{(region.plannedSceneNames || region.sceneFunctions)!.join(" · ")}
                          </span>
                        )}
                      </button>
                      {childRegionLinks.length > 0 && (
                        <div className="flex flex-wrap gap-1 border-t border-[#66583d]/16 px-2 py-2">
                          {childRegionLinks.slice(0, 3).map((link) => (
                            <button
                              key={link.region.id}
                              type="button"
                              onClick={() => {
                                setActiveSpaceId(link.space!.id);
                                setEditorKind(null);
                              }}
                              className="inline-flex min-w-0 items-center gap-1 border border-[#795f36]/24 bg-[#eadbb7] px-2 py-1 text-[9px] font-semibold text-[#6a4b30] hover:bg-[#dfcda5]"
                              title={`打开${displaySpaceName(link.space)}`}
                            >
                              <DoorOpen className="h-3 w-3 shrink-0" />
                              <span className="max-w-28 truncate">通往 {link.region.name}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : !showRegionOverview && semanticDetail === "regions" ? (
                    <button type="button" onClick={() => openRegionEditor(region.id)} className="flex flex-1 flex-col items-center justify-center px-6 text-center text-[#675d4c]/60 hover:bg-[#e7d8b4]">
                      <MapPin className="mb-3 h-7 w-7" />
                      <span className="text-xs">{regionLocations.length ? `${regionLocations.length} 个场景` : "还没有场景"}</span>
                    </button>
                  ) : !showRegionOverview ? (
                    <div className="min-h-0 flex-1 overflow-hidden">
                    {visibleLocations.map((location) => {
                      const names = getCharacterNames(location.id);
                      const portalLinks = portalLinksByLocationId.get(location.id) || [];
                      const portalLink = portalLinks[0];
                      return (
                        <div key={location.id} className={`flex border-b border-[#66583d]/14 ${semanticDetail === "people" ? "min-h-[49px]" : "min-h-[35px]"}`}>
                          <button type="button" onClick={() => openLocationEditor(region.id, location.id)} className="min-w-0 flex-1 px-3 py-2 text-left hover:bg-[#e7d8b4]">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#3f3424]">{portalLink && <DoorOpen className="h-3 w-3 shrink-0" />}<span className="truncate">{location.name}</span></span>
                            {semanticDetail === "people" && <span className={`mt-1 block truncate text-[10px] ${names.length ? "text-[#67533b]" : "text-[#776d5d]/55"}`}>{names.length ? names.join("、") : "暂无人物"}</span>}
                          </button>
                          {portalLink && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSpaceId(portalLink.space.id);
                                setEditorKind(null);
                              }}
                              className="flex w-[74px] shrink-0 items-center justify-center border-l border-[#66583d]/12 px-1 text-[9px] font-semibold leading-4 text-[#6a4b30] hover:bg-[#dfcda5]"
                              title={`${portalLink.portal.label} · ${portalLink.returning ? "返回" : "前往"}${portalLink.space.name}`}
                            >
                              {portalLink.returning ? "返回 " : ""}{getSpaceLevelLabel(portalLink.space, spaces)}
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {!regionLocations.length && <button type="button" onClick={() => { setSelectedRegionId(region.id); setEditorKind("region"); }} className="flex h-full min-h-32 w-full items-center justify-center text-xs text-[#675d4c]/55">这个区域还没有场景</button>}
                    {regionLocations.length > visibleLocations.length && (
                      <button type="button" onClick={() => openRegionEditor(region.id)} className="flex min-h-8 w-full items-center justify-center border-t border-[#66583d]/12 text-[10px] font-semibold text-[#6a5940]/70 hover:bg-[#e7d8b4]">
                        还有 {regionLocations.length - visibleLocations.length} 个场景
                      </button>
                    )}
                    </div>
                  ) : null}
                </div>
              </section>
            );
          })}

          {!visibleRegions.length && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-[#514733]/65">
              <MapPin className="mb-2 h-6 w-6" />
              <span className="text-sm">这张地图还没有区域</span>
              <button type="button" onClick={addRegion} className="mt-3 text-xs font-semibold text-[#6f482c] underline underline-offset-4">增加第一个区域</button>
            </div>
          )}
        </div>
      </div>
      )}

      {regionPlanningOnly && (
        <>
          {selectedRegion && selectedRegion.mapSpaceId === activeSpace?.id
            && locations.some(location => location.regionId === selectedRegion.id) && (
            <section className="shrink-0 border-t border-white/10 px-3 py-2" aria-label={`${selectedRegion.name}的场景`} data-testid="creator-planned-scenes">
              <div className="mb-1 flex items-center gap-2 text-xs text-white/75">
                <span className="font-semibold">{selectedRegion.name}</span>
                <span className="text-white/40">{locations.filter(location => location.regionId === selectedRegion.id).length} 场景</span>
              </div>
              <ul className="grid max-h-24 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4">
                {locations.filter(location => location.regionId === selectedRegion.id).map(location => (
                  <li key={location.id} title={location.description} className="flex min-w-0 items-start gap-1.5 py-1 text-xs text-white/65">
                    <MapPin size={13} className="mt-0.5 shrink-0 text-emerald-200/55" />
                    <span className="break-words">{location.name}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/10 px-3 py-1 text-[10px] text-white/45">
            <span>{regions.length} 区域 · {spaces.length} 空间{locations.length ? ` · ${locations.length} 场景` : ""}</span>
            <span className="hidden sm:inline">{regionPlanningCounts.adjacency} 区域互通 · {regionPlanningCounts.crossSpace} 跨空间连接</span>
            <button type="button" onClick={() => setRegionListOpen(true)}
              className="ml-auto inline-flex min-h-7 items-center gap-1.5 rounded px-2 text-xs text-white/65 hover:bg-white/8">
              <List size={14} />区域列表与依据
              {planningReview?.status === "needs_review" && <span className="text-amber-200">· 待核实</span>}
            </button>
          </div>
          {regionListOpen && <CreatorToolDialog title="区域列表与依据" onClose={() => setRegionListOpen(false)}>
          {planningReview && <CreatorRegionEvidence review={planningReview} regions={regions} />}
          <div data-testid="creator-region-list">
          {regions.map((region) => (
            <button key={region.id} type="button" onClick={() => { setRegionListOpen(false); setEditError(""); openRegionEditor(region.id); }}
              aria-label={`编辑区域：${region.name}`} className="flex w-full items-start gap-3 border-t border-white/8 px-4 py-3 text-left hover:bg-white/5">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-cyan-100/55" />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold text-white/85">{region.name}</span>
                <span className="mt-1 block break-words text-xs leading-5 text-white/50">{spaces.find(s => s.id === region.mapSpaceId)?.name} · {regionPlanningOnly ? `${region.plannedSceneNames?.length || 0} 个拟定场景` : `${locations.filter(l => l.regionId === region.id).length} 个场景`}</span>
              </span>
              <Settings2 className="mt-1 h-4 w-4 shrink-0 text-white/35" />
            </button>
          ))}
          {!visibleRegions.length && <div className="px-4 py-6 text-sm text-white/45">当前空间尚无区域</div>}
          </div>
          </CreatorToolDialog>}
        </>
      )}

      {confirmation && <CreatorToolDialog title="确认修改" onClose={() => setConfirmation(null)}>
        <p className="text-sm leading-6 text-white/75">{confirmation.message}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" autoFocus onClick={() => setConfirmation(null)}
            className="min-h-9 border border-white/15 px-3 text-xs text-white/65">取消</button>
          <button type="button" onClick={() => { setConfirmation(null); confirmation.apply(); }}
            className="inline-flex min-h-9 items-center gap-1.5 border border-red-300/25 px-3 text-xs text-red-200"><Check size={14} />确认修改</button>
        </div>
      </CreatorToolDialog>}
      {editorKind && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/62 p-3" onMouseDown={(event) => { if (event.currentTarget === event.target) setEditorKind(null); }}>
          <section role="dialog" aria-label={editorKind === "region" ? "编辑区域" : editorKind === "space" ? "编辑地图" : "编辑场景"} aria-modal="true" className="max-h-[85dvh] w-full max-w-xl overflow-y-auto border border-white/14 bg-[#151614] shadow-2xl">
            <header className="sticky top-0 z-10 flex min-h-12 items-center justify-between border-b border-white/10 bg-[#151614] px-4">
              <h5 className="text-sm font-semibold text-white">
                {editorKind === "space" ? `编辑地图 · ${displaySpaceName(activeSpace)}` : editorKind === "region" ? `编辑区域 · ${selectedRegion?.name || ""}` : `编辑场景 · ${selectedLocation?.name || ""}`}
              </h5>
              <button type="button" onClick={() => setEditorKind(null)} title="关闭" className="inline-flex h-8 w-8 items-center justify-center text-white/45 hover:text-white"><X className="h-4 w-4" /></button>
            </header>

            {editorKind === "space" && activeSpace && (
              <div className="space-y-4 p-4">
                <label className="block text-xs text-white/52">地图名称<input value={activeSpace.name} onChange={(event) => setSpaces((current) => current.map((space) => space.id === activeSpace.id ? { ...space, name: event.target.value } : space))} className="mt-1 h-10 w-full border border-white/12 bg-black/25 px-3 text-sm text-white outline-none focus:border-border-gold/60" /></label>
                <label className="block text-xs text-white/52">地图类型<select disabled={activeSpace.id === ROOT_SCENARIO_MAP_SPACE_ID} value={activeSpace.kind} onChange={(event) => setSpaces((current) => current.map((space) => space.id === activeSpace.id ? { ...space, kind: event.target.value as ScenarioMapSpaceBlueprint["kind"] } : space))} className="mt-1 h-10 w-full border border-white/12 bg-black/25 px-3 text-sm text-white outline-none">{Object.entries(spaceKindLabels).filter(([value]) => value !== "surface" || activeSpace.id === ROOT_SCENARIO_MAP_SPACE_ID).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                {regionPlanningOnly && activeSpace.id !== ROOT_SCENARIO_MAP_SPACE_ID && <>
                  <label className="block text-xs text-white/52">所属父空间<select value={activeSpace.parentSpaceId || ROOT_SCENARIO_MAP_SPACE_ID} onChange={(event) => changeParentSpace(event.target.value)} className="mt-1 h-10 w-full border border-white/12 bg-black/25 px-3 text-sm text-white">{spaces.filter(canBeParentSpace).map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label>
                  <label className="block text-xs text-white/52">空间关系<select value={activeSpace.parentRelation || "special"} onChange={(event) => setSpaces((current) => current.map((space) => space.id === activeSpace.id ? { ...space, parentRelation: event.target.value as ScenarioMapSpaceBlueprint["parentRelation"] } : space))} className="mt-1 h-10 w-full border border-white/12 bg-black/25 px-3 text-sm text-white">{Object.entries(spaceRelationLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                </>}
                {activeSpace.id !== ROOT_SCENARIO_MAP_SPACE_ID && <button type="button" onClick={deleteActiveSpace} className="inline-flex h-9 items-center gap-1.5 text-xs text-red-200/65 hover:text-red-200"><Trash2 className="h-3.5 w-3.5" />删除这张地图</button>}
              </div>
            )}

            {editorKind === "region" && selectedRegion && (
              <div className="space-y-4 p-4">
                <label className="block text-xs text-white/52">区域名称<input value={selectedRegion.name} onChange={(event) => setRegions((current) => current.map((region) => region.id === selectedRegion.id ? { ...region, name: event.target.value } : region))} className="mt-1 h-10 w-full border border-white/12 bg-black/25 px-3 text-sm text-white outline-none focus:border-border-gold/60" /></label>
                <label className="block text-xs text-white/52">区域概况<textarea aria-label="区域概况" rows={2} value={selectedRegion.description || ""} onChange={(event) => setRegions((current) => current.map((region) => region.id === selectedRegion.id ? { ...region, description: event.target.value } : region))} className="mt-1 w-full resize-y border border-white/12 bg-black/25 p-3 text-sm leading-6 text-white outline-none focus:border-border-gold/60" /></label>
                <label className="block text-xs text-white/52">场景风貌<textarea aria-label="场景风貌" rows={3} value={selectedRegion.visualGuide || ""} onChange={(event) => setRegions((current) => current.map((region) => region.id === selectedRegion.id ? { ...region, visualGuide: event.target.value } : region))} className="mt-1 w-full resize-y border border-white/12 bg-black/25 p-3 text-sm leading-6 text-white outline-none focus:border-border-gold/60" /></label>
                {regionPlanningOnly && !selectedRegion.plannedSceneNames && (
                  <label className="block text-xs text-white/52">
                    {selectedRegion.plannedSceneNames ? "拟定场景名单" : "区域内需要包含的内容"}
                    <textarea
                      aria-label={selectedRegion.plannedSceneNames ? "拟定场景名单" : "区域内需要包含的内容"}
                      rows={3}
                      value={(selectedRegion.plannedSceneNames || selectedRegion.sceneFunctions || []).join("、")}
                      onChange={(event) => {
                        const names = [...new Set(event.target.value.split(/[、，,\n]/).map(item => item.trim()).filter(Boolean))];
                        setRegions(current => current.map(region => region.id === selectedRegion.id
                          ? { ...region, ...(region.plannedSceneNames
                            ? { plannedSceneNames: names, plannedLocationCount: names.length }
                            : { sceneFunctions: names }) } : region));
                      }}
                      className="mt-1 w-full resize-y border border-white/12 bg-black/25 p-3 text-sm leading-6 text-white outline-none focus:border-border-gold/60"
                      placeholder={selectedRegion.plannedSceneNames ? "场景名称" : "例如：居住、交易、交通"}
                    />
                  </label>
                )}
                {regionPlanningOnly && (
                  <div className="border-t border-white/10 pt-3" data-testid="creator-planned-scene-editor">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-white/62">拟定场景 · {selectedRegion.plannedSceneNames?.length || 0}</span>
                    </div>
                    <div className="space-y-1.5">
                      {(selectedRegion.plannedSceneNames || []).map((name, index) => (
                        <div key={`${selectedRegion.id}_${index}`} className="flex items-center gap-2 border border-white/8 bg-black/15 px-2 py-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-200/55" />
                          <input aria-label={`拟定场景 ${index + 1}`} value={name} maxLength={80}
                            onChange={event => setRegions(current => current.map(r => r.id === selectedRegion.id
                              ? { ...r, plannedSceneNames: r.plannedSceneNames?.map((n, i) => i === index ? event.target.value : n) } : r))}
                            className="h-8 min-w-0 flex-1 bg-transparent px-1 text-xs text-white/80" />
                          <button
                            type="button"
                            onClick={() => removePlannedScene(name)}
                            aria-label={`删除拟定场景：${name}`}
                            title="删除这个拟定场景"
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-white/35 hover:bg-red-400/10 hover:text-red-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 flex gap-2">
                      <input
                        ref={plannedSceneInput}
                        maxLength={80}
                        value={plannedSceneDraft}
                        onChange={(event) => setPlannedSceneDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            addPlannedScene();
                          }
                        }}
                        aria-label="新增拟定场景名称"
                        placeholder="输入要增加的场景名称"
                        className="h-9 min-w-0 flex-1 border border-white/12 bg-black/25 px-3 text-xs text-white outline-none focus:border-border-gold/60"
                      />
                      <button
                        type="button"
                        onClick={addPlannedScene}
                        disabled={!plannedSceneDraft.trim()}
                        className="inline-flex h-9 shrink-0 items-center gap-1 border border-border-gold/30 bg-border-gold/10 px-3 text-xs text-border-gold disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />添加
                      </button>
                    </div>
                  </div>
                )}
                {regionPlanningOnly && <label className="block text-xs text-white/52">所属地图
                  <select value={selectedRegion.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID} onChange={e => changeRegionSpace(e.target.value)}
                    className="mt-1 h-10 w-full border border-white/12 bg-black/25 px-3 text-sm text-white">
                    {spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>}
                {regionPlanningOnly && <details open className="border-t border-white/10 pt-3">
                  <summary className="cursor-pointer text-xs text-white/65">区域互通与空间入口</summary>
                  <div className="mt-3 max-h-48 overflow-y-auto">
                    {visibleRegions.filter((region) => region.id !== selectedRegion.id && (selectedRegion.connectedRegionIds?.includes(region.id)
                      || Math.abs((region.gridX || 0) - (selectedRegion.gridX || 0)) + Math.abs((region.gridY || 0) - (selectedRegion.gridY || 0)) === 1)).map((region) => <label key={region.id} className="flex items-center gap-2 py-2 text-xs text-white/65">
                      <input type="checkbox" checked={selectedRegion.connectedRegionIds?.includes(region.id) || false} onChange={() => toggleRegionConnection(region.id)} />
                      {region.name}
                    </label>)}
                  </div>
                  {activeSpace?.parentSpaceId && <fieldset className="mt-3 text-xs text-white/52">
                    <legend>父空间入口</legend>
                    {regions.filter((region) => (region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID) === activeSpace.parentSpaceId).map(parent => <label key={parent.id} className="flex items-center gap-2 py-2">
                      <input type="checkbox" checked={regionParentIds(selectedRegion).includes(parent.id)} onChange={() => {
                        if (portals.some((portal) => portal.childSpaceId === activeSpace.id)) { setEditError("这个空间已有具体入口，请先在第三步调整入口。"); return; }
                        const ids = regionParentIds(selectedRegion);
                        const next = ids.includes(parent.id) ? ids.filter(id => id !== parent.id) : [...ids, parent.id];
                        setRegions(current => current.map(region => region.id === selectedRegion.id
                          ? setRegionParentIds({ ...region }, next) : region));
                        setEditError("");
                      }} />
                      {parent.name}
                    </label>)}
                  </fieldset>}
                </details>}
                {regionPlanningOnly && <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                  <button type="button" onClick={addInternalRegion} className="inline-flex min-h-9 items-center gap-1 px-2 text-xs text-sky-200"><Plus size={14} />添加内部区域</button>
                  <select aria-label="收为场景的目标区域" value={collapseTarget} onChange={e => setCollapseTarget(e.target.value)}
                    className="h-9 min-w-0 max-w-full border border-white/12 bg-black/25 px-2 text-xs text-white">
                    <option value="">选择接收区域</option>
                    {regions.filter(r => r.id !== selectedRegion.id && !regionParentIds(r).includes(selectedRegion.id)).map(r =>
                      <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                  <button type="button" disabled={!collapseTarget} onClick={collapseRegion}
                    className="min-h-9 px-2 text-xs text-white/65 disabled:opacity-40">收为一个场景</button>
                </div>}
                {!regionPlanningOnly && <div className="border-t border-white/10 pt-4">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-white/62">
                    <span>区域场景</span>
                    <span className="font-normal text-white/30">点击场景继续编辑</span>
                  </div>
                  <div className="divide-y divide-white/8 border-y border-white/8">
                    {locations.filter((location) => location.regionId === selectedRegion.id).map((location) => {
                      const names = getCharacterNames(location.id);
                      return (
                        <button key={location.id} type="button" onClick={() => openLocationEditor(selectedRegion.id, location.id)} className="flex w-full items-center gap-3 px-2 py-2.5 text-left hover:bg-white/[0.04]">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-border-gold/55" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-white/72">{location.name}</span>
                            <span className="mt-0.5 block truncate text-[10px] text-white/32">{names.length ? names.join("、") : "暂无人物"}</span>
                          </span>
                          {portalLinksByLocationId.has(location.id) && <DoorOpen className="h-3.5 w-3.5 shrink-0 text-cyan-100/50" />}
                        </button>
                      );
                    })}
                    {!locations.some((location) => location.regionId === selectedRegion.id) && <div className="px-3 py-5 text-center text-xs text-white/28">这个区域还没有场景</div>}
                  </div>
                </div>}
                <div><div className="text-xs text-white/52">调整区域位置</div><div className="mt-2 grid w-32 grid-cols-3 gap-1"><span /><button type="button" title="向上移动" onClick={() => moveRegion(0, -1)} className="map-move-button"><ArrowUp /></button><span /><button type="button" title="向左移动" onClick={() => moveRegion(-1, 0)} className="map-move-button"><ArrowLeft /></button><button type="button" title="向下移动" onClick={() => moveRegion(0, 1)} className="map-move-button"><ArrowDown /></button><button type="button" title="向右移动" onClick={() => moveRegion(1, 0)} className="map-move-button"><ArrowRight /></button></div></div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4"><button type="button" onClick={deleteSelectedRegion} className="inline-flex h-9 items-center gap-1.5 text-xs text-red-200/65 hover:text-red-200"><Trash2 className="h-3.5 w-3.5" />删除区域</button>{regionPlanningOnly ? <button type="button" onClick={() => plannedSceneInput.current?.focus()} className="inline-flex h-9 items-center gap-1.5 border border-border-gold/30 bg-border-gold/10 px-3 text-xs text-border-gold"><Plus className="h-3.5 w-3.5" />增加拟定场景</button> : <button type="button" onClick={addLocation} className="inline-flex h-9 items-center gap-1.5 border border-border-gold/30 bg-border-gold/10 px-3 text-xs text-border-gold"><Plus className="h-3.5 w-3.5" />增加场景</button>}</div>
              </div>
            )}
            {editError && <p role="alert" className="px-4 pb-4 text-sm text-red-200">{editError}</p>}

            {!regionPlanningOnly && editorKind === "location" && selectedLocation && (
              <div className="space-y-4 p-4">
                <label className="block text-xs text-white/52">场景名称<input value={selectedLocation.name} onChange={(event) => setLocations((current) => current.map((location) => location.id === selectedLocation.id ? { ...location, name: event.target.value } : location))} className="mt-1 h-10 w-full border border-white/12 bg-black/25 px-3 text-sm text-white outline-none focus:border-border-gold/60" /></label>
                <label className="block text-xs text-white/52">这是哪里<textarea rows={3} value={selectedLocation.description || ""} onChange={(event) => setLocations((current) => current.map((location) => location.id === selectedLocation.id ? { ...location, description: event.target.value } : location))} className="mt-1 w-full resize-y border border-white/12 bg-black/25 p-3 text-sm leading-6 text-white outline-none focus:border-border-gold/60" /></label>
                <label className="block text-xs text-white/52">
                  给画师看的画面说明
                  <textarea
                    rows={5}
                    value={selectedLocation.imagePromptHint || ""}
                    onChange={(event) => setLocations((current) => current.map((location) => location.id === selectedLocation.id ? { ...location, imagePromptHint: event.target.value } : location))}
                    className="mt-1 w-full resize-y border border-white/12 bg-black/25 p-3 text-sm leading-6 text-white outline-none focus:border-border-gold/60"
                    placeholder="画一张……内部的360度室内全景图。……"
                  />
                </label>

                <div className="border-t border-white/10 pt-4">
                  <div className="mb-2 text-xs font-semibold text-white/72">会出现在这里的人物</div>
                  <div className="grid grid-cols-[minmax(0,1fr)_58px_58px_64px] gap-1 px-2 text-[10px] text-white/34"><span>人物</span><span className="text-center">主要</span><span className="text-center">会来</span><span className="text-center">偏好</span></div>
                  <div className="mt-1 max-h-56 divide-y divide-white/8 overflow-y-auto border-y border-white/8">
                    {characterRoster.map((entry) => {
                      const primaryHere = entry.primaryLocationId === selectedLocation.id;
                      const frequentHere = entry.frequentLocationIds?.includes(selectedLocation.id) || false;
                      const assignedHere = primaryHere || frequentHere;
                      return <div key={entry.id} className="grid grid-cols-[minmax(0,1fr)_58px_58px_64px] items-center gap-1 px-2 py-2"><span className="min-w-0 truncate text-xs text-white/68" title={entry.role ? `${entry.name} · ${entry.role}` : entry.name}>{entry.name}</span><label className="flex justify-center"><input type="checkbox" checked={primaryHere} onChange={(event) => setCharacterPrimaryHere(entry.id, event.target.checked)} className="accent-[#c44734]" /></label><label className="flex justify-center"><input type="checkbox" checked={frequentHere} disabled={primaryHere} onChange={(event) => setCharacterFrequentHere(entry.id, event.target.checked)} className="accent-[#c44734] disabled:opacity-25" /></label><input type="number" min={1} max={100} value={assignedHere ? getActivityWeight(entry, selectedLocation.id) : ""} disabled={!assignedHere} onChange={(event) => setActivityWeight(entry.id, selectedLocation.id, Number(event.target.value))} className="h-7 w-full border border-white/10 bg-black/24 px-1 text-center text-[10px] text-white outline-none disabled:opacity-20" aria-label={`${entry.name}在${selectedLocation.name}的自由活动偏好`} /></div>;
                    })}
                    {!characterRoster.length && <div className="px-3 py-6 text-center text-xs text-white/32">人物名单还没有生成</div>}
                  </div>
                </div>

                <details className="border-t border-white/10 pt-4">
                  <summary className="cursor-pointer text-xs font-semibold text-white/55">路线与入口</summary>
                  <div className="mt-4 space-y-4">
                    <div><div className="mb-2 flex items-center gap-1 text-xs text-white/52"><Link2 className="h-3.5 w-3.5" />从这里可以直接走到</div><div className="max-h-40 divide-y divide-white/8 overflow-y-auto border-y border-white/8">{locations.filter((location) => location.id !== selectedLocation.id && (regions.find((region) => region.id === location.regionId)?.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID) === activeSpace?.id).map((location) => <label key={location.id} className="flex cursor-pointer items-center gap-2 px-2 py-2 text-xs text-white/58 hover:bg-white/[0.03]"><input type="checkbox" checked={selectedLocation.connections?.includes(location.id) || false} onChange={() => toggleConnection(location.id)} className="accent-[#c44734]" /><span className="min-w-0 truncate">{location.name}</span><span className="ml-auto shrink-0 text-[10px] text-white/28">{regions.find((region) => region.id === location.regionId)?.name}</span></label>)}</div></div>
                    {portals
                      .filter((portal) => portal.sourceLocationId === selectedLocation.id || portal.targetLocationId === selectedLocation.id)
                      .map((portal) => {
                        const inventoryRequirement = portal.gameplayRule?.requirements.find((item) => item.kind === "inventory");
                        const statusRequirement = portal.gameplayRule?.requirements.find((item) => item.kind === "player_status");
                        const isSourceSide = portal.sourceLocationId === selectedLocation.id;
                        return (
                          <div key={portal.id} className="space-y-3 border-t border-white/8 pt-3">
                            <div className="flex items-center gap-1 text-xs font-semibold text-cyan-100/65"><DoorOpen className="h-3.5 w-3.5" />跨地图入口</div>
                            <label className="block text-[10px] text-white/42">入口名称<input value={portal.label} onChange={(event) => setPortals((current) => current.map((item) => item.id === portal.id ? { ...item, label: event.target.value } : item))} className="mt-1 h-9 w-full border border-white/12 bg-black/25 px-2 text-xs text-white" /></label>
                            <label className="block text-[10px] text-white/42">进入方式<select value={portal.direction} onChange={(event) => setPortals((current) => current.map((item) => item.id === portal.id ? { ...item, direction: event.target.value as ScenarioMapPortalBlueprint["direction"] } : item))} className="mt-1 h-9 w-full border border-white/12 bg-black/25 px-2 text-xs text-white">{Object.entries(portalDirectionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                            <label className="block text-[10px] text-white/42">画面中能看到什么<input value={portal.visibleFeature} onChange={(event) => setPortals((current) => current.map((item) => item.id === portal.id ? { ...item, visibleFeature: event.target.value } : item))} className="mt-1 h-9 w-full border border-white/12 bg-black/25 px-2 text-xs text-white" /></label>
                            {isSourceSide ? (
                              <div className="space-y-2 border-t border-white/8 pt-3">
                                <div className="text-[11px] font-semibold text-white/62">进入条件</div>
                                <label className="block text-[10px] text-white/42">
                                  需要持有
                                  <select
                                    value={inventoryRequirement?.itemId || ""}
                                    onChange={(event) => {
                                      const definition = itemDefinitions.find((item) => item.id === event.target.value);
                                      updatePortalRequirement(portal.id, "inventory", definition
                                        ? { kind: "inventory", itemId: definition.id, itemName: definition.name, quantity: 1 }
                                        : null);
                                    }}
                                    className="mt-1 h-9 w-full border border-white/12 bg-black/25 px-2 text-xs text-white"
                                  >
                                    <option value="">不检查物品</option>
                                    {itemDefinitions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                                  </select>
                                </label>
                                <div className="grid grid-cols-[minmax(0,1fr)_96px_84px] gap-2">
                                  <label className="block text-[10px] text-white/42">
                                    检查状态
                                    <select
                                      value={statusRequirement?.statusId || ""}
                                      onChange={(event) => {
                                        const status = playerStatusItems.find((item) => item.id === event.target.value);
                                        updatePortalRequirement(portal.id, "player_status", status
                                          ? { kind: "player_status", statusId: status.id, operator: "lte", value: status.max ?? 100 }
                                          : null);
                                      }}
                                      className="mt-1 h-9 w-full border border-white/12 bg-black/25 px-2 text-xs text-white"
                                    >
                                      <option value="">不检查状态</option>
                                      {playerStatusItems.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                                    </select>
                                  </label>
                                  <label className="block text-[10px] text-white/42">
                                    条件
                                    <select
                                      value={statusRequirement?.operator || "lte"}
                                      disabled={!statusRequirement}
                                      onChange={(event) => updatePortalRequirement(portal.id, "player_status", statusRequirement
                                        ? { ...statusRequirement, operator: event.target.value as GameplayRuleRequirement["operator"] }
                                        : null)}
                                      className="mt-1 h-9 w-full border border-white/12 bg-black/25 px-2 text-xs text-white disabled:opacity-35"
                                    >
                                      {Object.entries(comparisonLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                    </select>
                                  </label>
                                  <label className="block text-[10px] text-white/42">
                                    数值
                                    <input
                                      type="number"
                                      value={typeof statusRequirement?.value === "number" ? statusRequirement.value : 0}
                                      disabled={!statusRequirement}
                                      onChange={(event) => updatePortalRequirement(portal.id, "player_status", statusRequirement
                                        ? { ...statusRequirement, value: Number(event.target.value) || 0 }
                                        : null)}
                                      className="mt-1 h-9 w-full border border-white/12 bg-black/25 px-2 text-xs text-white disabled:opacity-35"
                                    />
                                  </label>
                                </div>
                                {portal.gameplayRule && (
                                  <label className="block text-[10px] text-white/42">
                                    无法进入时显示
                                    <input
                                      value={portal.gameplayRule.description || ""}
                                      onChange={(event) => updatePortalRuleDescription(portal.id, event.target.value)}
                                      className="mt-1 h-9 w-full border border-white/12 bg-black/25 px-2 text-xs text-white"
                                    />
                                  </label>
                                )}
                              </div>
                            ) : (
                              <div className="text-[10px] leading-5 text-white/36">这是入口的返回端；进入条件在另一端设置，返回不受限制。</div>
                            )}
                          </div>
                        );
                      })}
                    {!portals.some((portal) => portal.sourceLocationId === selectedLocation.id || portal.targetLocationId === selectedLocation.id) && (
                      <div className="space-y-3 border-t border-white/8 pt-3">
                        <label className="block text-[10px] text-white/42">
                          连接已有地图中的地点
                          <select
                            value={portalTargetLocationId}
                            onChange={(event) => setPortalTargetLocationId(event.target.value)}
                            className="mt-1 h-9 w-full border border-white/12 bg-black/25 px-2 text-xs text-white"
                          >
                            <option value="">选择目标地点</option>
                            {spaces
                              .filter((space) => space.id !== activeSpace?.id)
                              .flatMap((space) => regions
                                .filter((region) => (region.mapSpaceId || ROOT_SCENARIO_MAP_SPACE_ID) === space.id)
                                .flatMap((region) => locations
                                  .filter((location) => location.regionId === region.id)
                                  .map((location) => (
                                    <option key={location.id} value={location.id}>{space.name} / {region.name} / {location.name}</option>
                                  ))))}
                          </select>
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={connectToExistingMap} disabled={!portalTargetLocationId} className="inline-flex h-9 items-center gap-1.5 border border-cyan-200/20 bg-cyan-200/[0.05] px-3 text-xs text-cyan-100/65 hover:bg-cyan-200/[0.08] disabled:cursor-not-allowed disabled:opacity-30"><Link2 className="h-3.5 w-3.5" />连接已有地图</button>
                          <button type="button" onClick={addSpaceFromLocation} className="inline-flex h-9 items-center gap-1.5 border border-white/12 px-3 text-xs text-white/58 hover:bg-white/[0.04]"><DoorOpen className="h-3.5 w-3.5" />新建一张地图</button>
                        </div>
                      </div>
                    )}
                  </div>
                </details>

                <div className="flex items-center justify-between border-t border-white/10 pt-4"><button type="button" onClick={deleteSelectedLocation} className="inline-flex h-9 items-center gap-1.5 text-xs text-red-200/65 hover:text-red-200"><Trash2 className="h-3.5 w-3.5" />删除场景</button><button type="button" onClick={() => setEditorKind(null)} className="h-9 border border-white/14 bg-white/[0.04] px-4 text-xs text-white/72">完成</button></div>
              </div>
            )}
          </section>
        </div>
      )}

      <style>{`.map-move-button{display:flex;height:36px;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.035);color:rgba(255,255,255,.62)}.map-move-button:hover{background:rgba(217,170,80,.12);color:#f1d793}.map-move-button svg{width:14px;height:14px}`}</style>
    </div>
  );
}
import { regionParentIds, setRegionParentIds } from "../../../shared/regionEntrances";
