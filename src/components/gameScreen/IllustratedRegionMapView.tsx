import { Compass, Grip, LocateFixed, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
} from "react";
import type { IllustratedRegionMapTile, MapPortal, SceneMapEdge } from "../../types/game";
import {
  CROPPED_ILLUSTRATED_MAP_STITCH_VERSION,
  ILLUSTRATED_MAP_OVERLAP_RATIO,
  LEGACY_ILLUSTRATED_MAP_OVERLAP_RATIO,
} from "../../lib/worldExtensions";

const TILE_SIZE = 680;

type IllustratedMapBlendInsets = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export function getIllustratedMapBlendMasks(insets: IllustratedMapBlendInsets) {
  const cosineMask = (direction: string, size: number) => {
    const stops = Array.from({ length: 9 }, (_, index) => {
      const ratio = index / 8;
      const alpha = (1 - Math.cos(Math.PI * ratio)) / 2;
      const position = Number((size * ratio).toFixed(3));
      return `rgba(0,0,0,${Number(alpha.toFixed(4))}) ${position}px`;
    });
    return `linear-gradient(${direction}, ${stops.join(", ")}, black 100%)`;
  };
  return [
    insets.top > 0
      ? cosineMask("to bottom", insets.top)
      : "",
    insets.right > 0
      ? cosineMask("to left", insets.right)
      : "",
    insets.bottom > 0
      ? cosineMask("to top", insets.bottom)
      : "",
    insets.left > 0
      ? cosineMask("to right", insets.left)
      : "",
  ].filter(Boolean);
}

type IllustratedRegionMapViewProps = {
  tiles: IllustratedRegionMapTile[];
  mapEdges?: SceneMapEdge[];
  currentSceneId?: string;
  visitedSceneIds?: ReadonlySet<string>;
  compact?: boolean;
  disabled?: boolean;
  sourceTileId?: string;
  selectableGridCells?: Array<{ gridX: number; gridY: number; label: string; creatorLayout?: IllustratedRegionMapTile["creatorLayout"] }>;
  selectedGridCell?: { gridX: number; gridY: number } | null;
  portals?: MapPortal[];
  portalBadgeLabels?: Record<string, string>;
  onSelectGridCell?: (gridX: number, gridY: number) => void;
  onSelectTile?: (tileId: string) => void;
  onMoveTile?: (tileId: string, x: number, y: number) => void;
  onDropCharacter?: (characterId: string, tileId: string) => void;
  onOpenMapSpace?: (mapSpaceId: string) => void;
  onVisitScene?: (
    sceneId: string,
    origin: { clientX: number; clientY: number },
  ) => void;
};

type PositionedIllustratedEdge = {
  edge: SceneMapEdge;
  from: { x: number; y: number };
  to: { x: number; y: number };
};

export function filterIllustratedMapEdgesForScene(
  edges: PositionedIllustratedEdge[],
  sceneId?: string,
) {
  if (!sceneId) return [];
  return edges.filter(
    ({ edge }) => edge.fromSceneId === sceneId || edge.toSceneId === sceneId,
  );
}

export function getIllustratedMapOverlapRatio(
  tiles: Array<Pick<IllustratedRegionMapTile, "displayOverlap" | "overlapRatio" | "stitchVersion">>,
) {
  return Math.max(
    0,
    ...tiles.map((tile) =>
      tile.displayOverlap ??
      tile.overlapRatio ??
      (tile.stitchVersion && tile.stitchVersion < CROPPED_ILLUSTRATED_MAP_STITCH_VERSION
        ? LEGACY_ILLUSTRATED_MAP_OVERLAP_RATIO
        : 0),
    ),
  );
}

function clampZoom(value: number) {
  return Math.max(0.04, Math.min(1.6, value));
}

export function getIllustratedMapFitZoom(params: {
  mapWidth: number;
  mapHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  padding: number;
}) {
  const availableWidth = Math.max(1, params.viewportWidth - params.padding * 2);
  const availableHeight = Math.max(1, params.viewportHeight - params.padding * 2);
  return clampZoom(Math.min(
    availableWidth / Math.max(1, params.mapWidth),
    availableHeight / Math.max(1, params.mapHeight),
  ));
}

export function IllustratedRegionMapView({
  tiles,
  mapEdges = [],
  currentSceneId,
  visitedSceneIds,
  compact = false,
  disabled = false,
  sourceTileId,
  selectableGridCells = [],
  selectedGridCell,
  portals = [],
  portalBadgeLabels = {},
  onSelectGridCell,
  onSelectTile,
  onMoveTile,
  onDropCharacter,
  onOpenMapSpace,
  onVisitScene,
}: IllustratedRegionMapViewProps) {
  const visibleTiles = useMemo(() => tiles.filter((tile) => !tile.hidden), [tiles]);
  const overlapRatio = getIllustratedMapOverlapRatio(visibleTiles);
  const tileStep = TILE_SIZE * (1 - overlapRatio);
  const tileOverlap = TILE_SIZE - tileStep;
  const tileOrder = useMemo(
    () => new Map(visibleTiles.map((tile, index) => [`${tile.gridX}:${tile.gridY}`, index])),
    [visibleTiles],
  );
  const bounds = useMemo(() => {
    const xs = [
      ...visibleTiles.map((tile) => tile.gridX + (tile.creatorLayout?.offsetX || 0)),
      ...selectableGridCells.map((cell) => cell.gridX + (cell.creatorLayout?.offsetX || 0)),
    ];
    const ys = [
      ...visibleTiles.map((tile) => tile.gridY + (tile.creatorLayout?.offsetY || 0)),
      ...selectableGridCells.map((cell) => cell.gridY + (cell.creatorLayout?.offsetY || 0)),
    ];
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return {
      minX,
      minY,
      width: Math.max(...xs) - minX + 1,
      height: Math.max(...ys) - minY + 1,
    };
  }, [selectableGridCells, visibleTiles]);
  const mapSize = {
    width: (bounds.width - 1) * tileStep + TILE_SIZE,
    height: (bounds.height - 1) * tileStep + TILE_SIZE,
  };
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const illustratedEdges = useMemo(() => {
    const markerPositions = new Map<string, { x: number; y: number }>();
    visibleTiles.forEach((tile) => {
      const tileLeft = (tile.gridX + (tile.creatorLayout?.offsetX || 0) - bounds.minX) * tileStep;
      const tileTop = (tile.gridY + (tile.creatorLayout?.offsetY || 0) - bounds.minY) * tileStep;
      tile.markers.forEach((marker) => {
        if (!marker.sceneId) return;
        markerPositions.set(marker.sceneId, {
          x: tileLeft + marker.x * TILE_SIZE,
          y: tileTop + marker.y * TILE_SIZE,
        });
      });
    });
    return mapEdges
      .map((edge) => {
        const from = markerPositions.get(edge.fromSceneId);
        const to = markerPositions.get(edge.toSceneId);
        return from && to ? { edge, from, to } : null;
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [bounds.minX, bounds.minY, mapEdges, tileStep, visibleTiles]);
  const fallbackZoom = selectableGridCells.length
    ? 0.18
    : Math.max(0.12, Math.min(0.62, 0.66 / Math.max(bounds.width, bounds.height)));
  const defaultZoom = viewportSize.width > 0 && viewportSize.height > 0
    ? getIllustratedMapFitZoom({
        mapWidth: mapSize.width,
        mapHeight: mapSize.height,
        viewportWidth: viewportSize.width,
        viewportHeight: viewportSize.height,
        padding: compact ? 8 : 40,
      })
    : fallbackZoom;
  const [zoom, setZoom] = useState(() => defaultZoom);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredSceneId, setHoveredSceneId] = useState<string | undefined>();
  const [focusedSceneId, setFocusedSceneId] = useState<string | undefined>();
  const markerCount = visibleTiles.reduce((total, tile) => total + tile.markers.length, 0);
  const useCondensedMarkers =
    selectableGridCells.length === 0 &&
    (visibleTiles.length > 1 || (viewportSize.width > 0 && viewportSize.width < 520 && markerCount > 4));
  const activeEdgeSceneId = hoveredSceneId || focusedSceneId;
  const displayedEdges = useMemo(
    () => filterIllustratedMapEdgesForScene(illustratedEdges, activeEdgeSceneId),
    [activeEdgeSceneId, illustratedEdges],
  );
  const visibleTileLayoutKey = visibleTiles.map((tile) => tile.id).join("|");
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const updateSize = () => {
      const next = {
        width: Math.max(1, Math.round(viewport.clientWidth)),
        height: Math.max(1, Math.round(viewport.clientHeight)),
      };
      setViewportSize((current) =>
        current.width === next.width && current.height === next.height ? current : next,
      );
    };
    updateSize();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(updateSize);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    setZoom(defaultZoom);
    setPan({ x: 0, y: 0 });
  }, [defaultZoom, visibleTileLayoutKey]);
  const dragRef = useRef<{ pointerId: number; x: number; y: number; panX: number; panY: number } | null>(
    null,
  );
  const tileDragRef = useRef<{ id: string; x: number; y: number; startX: number; startY: number } | null>(null);
  const [tileDrag, setTileDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const viewZoom = zoom;

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (compact || disabled || (event.target as HTMLElement).closest("button")) return;
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setPan({
      x: drag.panX + event.clientX - drag.x,
      y: drag.panY + event.clientY - drag.y,
    });
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (compact || disabled) return;
    event.preventDefault();
    setZoom((current) => clampZoom(current - event.deltaY * 0.001));
  };

  if (!visibleTiles.length) return null;

  return (
    <div
      ref={viewportRef}
      className={`relative min-h-0 flex-1 overflow-hidden ${compact ? "h-full w-full" : onSelectTile ? "bg-[#111c1b]" : "rounded-xl border border-[#d9b87a]/30 bg-[#16120d]"}`}
      data-testid={compact ? "illustrated-map-compact" : "illustrated-map-view"}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onWheel={handleWheel}
      style={{ touchAction: compact ? "auto" : "none" }}
    >
      <div
        className="absolute inset-0 opacity-50"
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(circle at 50% 44%, rgba(190,148,82,.18), transparent 54%), repeating-linear-gradient(118deg, rgba(255,255,255,.018) 0 1px, transparent 1px 7px)",
        }}
      />
      <div
        className="absolute left-1/2 top-1/2 shadow-[0_28px_70px_rgba(0,0,0,.6)]"
        style={{
          width: mapSize.width,
          height: mapSize.height,
          transform: `translate(-50%, -50%) translate(${compact ? 0 : pan.x}px, ${compact ? 0 : pan.y}px) scale(${viewZoom})`,
          transformOrigin: "center",
        }}
      >
        {visibleTiles.map((tile, tileIndex) => {
          const left = ((tileDrag?.id === tile.id ? tileDrag.x : tile.gridX + (tile.creatorLayout?.offsetX || 0)) - bounds.minX) * tileStep;
          const top = ((tileDrag?.id === tile.id ? tileDrag.y : tile.gridY + (tile.creatorLayout?.offsetY || 0)) - bounds.minY) * tileStep;
          const hasOlderTile = (x: number, y: number) => {
            const neighborIndex = tileOrder.get(`${x}:${y}`);
            if (neighborIndex === undefined || neighborIndex >= tileIndex) return false;
            const neighbor = visibleTiles[neighborIndex];
            return !tileDrag
              && Math.abs((neighbor.creatorLayout?.offsetX || 0) - (tile.creatorLayout?.offsetX || 0)) < 0.001
              && Math.abs((neighbor.creatorLayout?.offsetY || 0) - (tile.creatorLayout?.offsetY || 0)) < 0.001
              && Math.abs((neighbor.creatorLayout?.elevation || 0) - (tile.creatorLayout?.elevation || 0)) < 0.001;
          };
          const blendInsets = {
            top: hasOlderTile(tile.gridX, tile.gridY - 1) ? tileOverlap : 0,
            right: hasOlderTile(tile.gridX + 1, tile.gridY) ? tileOverlap : 0,
            bottom: hasOlderTile(tile.gridX, tile.gridY + 1) ? tileOverlap : 0,
            left: hasOlderTile(tile.gridX - 1, tile.gridY) ? tileOverlap : 0,
          };
          const blendMasks = getIllustratedMapBlendMasks(blendInsets);
          const imageStyle = {
            inset: -1,
            width: "calc(100% + 2px)",
            height: "calc(100% + 2px)",
          };
          return (
            <div
              key={tile.id}
              className={`absolute ${tile.id === sourceTileId ? "ring-[10px] ring-inset ring-cyan-200/75" : ""}`}
              style={{
                left,
                top,
                width: TILE_SIZE,
                height: TILE_SIZE,
              }}
              data-region-map-tile={tile.regionId}
              data-map-source-tile={tile.id === sourceTileId ? "true" : undefined}
              onDragOver={onDropCharacter ? event => event.preventDefault() : undefined}
              onDrop={onDropCharacter ? event => {
                event.preventDefault();
                const id = event.dataTransfer.getData("application/world-character");
                if (id && !disabled) onDropCharacter(id, tile.id);
              } : undefined}
            >
              <img
                src={tile.displayImageUrl || tile.imageUrl}
                alt={`${tile.name}区域绘卷地图`}
                className="absolute z-0 select-none object-cover"
                style={{
                  ...imageStyle,
                  ...(blendMasks.length
                    ? {
                        maskImage: blendMasks.join(", "),
                        maskComposite: "intersect",
                        WebkitMaskImage: blendMasks.join(", "),
                        WebkitMaskComposite: "source-in",
                      }
                    : {}),
                }}
                draggable={false}
              />
              {tile.id === sourceTileId && (
                <div
                  className="pointer-events-none absolute inset-2 z-[18] rounded-[26px] border-[10px] border-cyan-100/76 shadow-[inset_0_0_42px_rgba(103,232,249,.3),0_0_34px_rgba(103,232,249,.32)]"
                  aria-hidden="true"
                />
              )}
              {onSelectTile && (
                <button type="button" aria-label={`选择区域${tile.name}`}
                  className="absolute left-1/2 top-0 z-20 flex h-6 items-center justify-center gap-1 rounded bg-black/80 px-1 text-[10px] text-white touch-none"
                  style={{ width: Math.max(58, TILE_SIZE * zoom - 4), transform: `translate(-50%, -100%) scale(${1 / zoom})`, transformOrigin: "bottom center" }}
                  disabled={disabled}
                  onPointerDown={event => {
                    event.stopPropagation();
                    if (disabled) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    tileDragRef.current = { id: tile.id, startX: event.clientX, startY: event.clientY,
                      x: tile.gridX + (tile.creatorLayout?.offsetX || 0), y: tile.gridY + (tile.creatorLayout?.offsetY || 0) };
                  }}
                  onPointerMove={event => {
                    const drag = tileDragRef.current;
                    if (!drag || drag.id !== tile.id) return;
                    setTileDrag({ id: drag.id, x: drag.x + (event.clientX - drag.startX) / zoom / tileStep,
                      y: drag.y + (event.clientY - drag.startY) / zoom / tileStep });
                  }}
                  onPointerUp={event => {
                    const drag = tileDragRef.current;
                    tileDragRef.current = null; setTileDrag(null);
                    if (!drag || disabled) return;
                    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4) {
                      onMoveTile?.(drag.id, drag.x + (event.clientX - drag.startX) / zoom / tileStep,
                        drag.y + (event.clientY - drag.startY) / zoom / tileStep);
                    }
                  }}
                  onPointerCancel={() => { tileDragRef.current = null; setTileDrag(null); }}
                  onClick={() => onSelectTile(tile.id)}
                  title="选择或拖动区域">
                  <Grip size={12} className="shrink-0" /><span className="truncate">{tile.name}</span>
                  {tile.creatorLayout?.elevation ? <span>{tile.creatorLayout.elevation > 0 ? "+" : ""}{tile.creatorLayout.elevation}</span> : null}
                </button>
              )}
              {tile.markers.map((marker) => {
                const markerKey = marker.sceneId || marker.id || marker.label;
                const isCurrent = marker.sceneId === currentSceneId;
                const isVisited = isCurrent || Boolean(marker.sceneId && visitedSceneIds?.has(marker.sceneId));
                const canVisit = Boolean(marker.sceneId && onVisitScene && !disabled);
                const isExpanded =
                  !useCondensedMarkers ||
                  marker.sceneId === hoveredSceneId ||
                  marker.sceneId === focusedSceneId;
                const markerStyle = {
                  left: marker.x * TILE_SIZE,
                  top: marker.y * TILE_SIZE,
                };
                if (compact) {
                  return (
                    <span
                      key={markerKey}
                      className={`absolute z-10 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] shadow-[0_1px_5px_rgba(44,19,9,.75)] ${
                        isCurrent
                          ? "border-[#fff1b0] bg-[#d8492f]"
                          : isVisited
                            ? "border-[#f6dca4] bg-[#9f2f26]"
                            : "border-[#dfc89d] bg-[#5b4a39]"
                      }`}
                      style={{
                        ...markerStyle,
                      }}
                      title={marker.label}
                    />
                  );
                }
                if (useCondensedMarkers) {
                  return (
                    <button
                      key={markerKey}
                      type="button"
                      className="group absolute z-10 -translate-x-1/2 -translate-y-1/2 focus:outline-none"
                      style={markerStyle}
                      disabled={!canVisit}
                      onPointerEnter={() => setHoveredSceneId(marker.sceneId)}
                      onPointerLeave={() => setHoveredSceneId(undefined)}
                      onFocus={() => setFocusedSceneId(marker.sceneId)}
                      onBlur={() => setFocusedSceneId(undefined)}
                      onClick={(event) => {
                        if (!marker.sceneId) return;
                        event.stopPropagation();
                        onVisitScene?.(marker.sceneId, {
                          clientX: event.clientX,
                          clientY: event.clientY,
                        });
                      }}
                      data-current={isCurrent ? "true" : undefined}
                      data-expanded={isExpanded ? "true" : undefined}
                      data-testid={marker.sceneId ? `illustrated-map-marker-${marker.sceneId}` : undefined}
                      data-planned={marker.sceneId ? undefined : "true"}
                      aria-label={`前往${marker.label}`}
                      title={marker.label}
                    >
                      {isExpanded && (
                        <span
                          className={`wg-illustrated-map-marker-label pointer-events-none absolute bottom-full left-1/2 mb-2 block -translate-x-1/2 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-semibold shadow-[0_4px_14px_rgba(41,20,10,.55)] ${
                            isCurrent
                              ? "border-[#fff1b0] bg-[#b83f2c] text-white"
                              : isVisited
                                ? "border-[#e7c77f] bg-[#7d2a22]/95 text-[#fff2cf]"
                                : "border-[#d7c29a] bg-[#4a4034]/95 text-[#eadfc8]"
                          }`}
                        >
                          {marker.label}
                        </span>
                      )}
                      <span
                        className={`block h-3.5 w-3.5 rounded-full border-2 shadow-[0_2px_8px_rgba(44,19,9,.9)] transition-transform group-hover:scale-125 group-focus-visible:ring-2 group-focus-visible:ring-[#fff1b0] ${
                          isCurrent
                            ? "animate-pulse border-[#fff1b0] bg-[#e65a37]"
                            : isVisited
                              ? "border-[#f6dca4] bg-[#a8372b]"
                              : "border-[#dfc89d] bg-[#5b4a39]"
                        }`}
                      />
                    </button>
                  );
                }
                return (
                  <button
                    key={markerKey}
                    type="button"
                    className="group absolute z-10 -translate-x-1/2 -translate-y-full focus:outline-none"
                    style={markerStyle}
                    disabled={!canVisit}
                    onPointerEnter={() => setHoveredSceneId(marker.sceneId)}
                    onPointerLeave={() => setHoveredSceneId(undefined)}
                    onFocus={() => setFocusedSceneId(marker.sceneId)}
                    onBlur={() => setFocusedSceneId(undefined)}
                    onClick={(event) => {
                      if (!marker.sceneId) return;
                      event.stopPropagation();
                      onVisitScene?.(marker.sceneId, {
                        clientX: event.clientX,
                        clientY: event.clientY,
                      });
                    }}
                    data-current={isCurrent ? "true" : undefined}
                    data-testid={marker.sceneId ? `illustrated-map-marker-${marker.sceneId}` : undefined}
                    data-planned={marker.sceneId ? undefined : "true"}
                    aria-label={`前往${marker.label}`}
                  >
                    <span
                      className={`wg-illustrated-map-marker-label block rounded-md border px-2.5 py-1 text-xs font-semibold tracking-wide shadow-[0_4px_14px_rgba(41,20,10,.45)] transition group-hover:-translate-y-0.5 group-focus-visible:ring-2 group-focus-visible:ring-[#fff1b0] ${
                        isCurrent
                          ? "border-[#fff1b0] bg-[#b83f2c] text-white"
                          : isVisited
                            ? "border-[#e7c77f] bg-[#7d2a22]/95 text-[#fff2cf]"
                            : "border-[#d7c29a] bg-[#4a4034]/90 text-[#eadfc8]"
                      }`}
                    >
                      {marker.label}
                    </span>
                    <span
                      className={`mx-auto block h-4 w-4 -translate-y-0.5 rotate-45 border-b border-r ${
                        isCurrent
                          ? "border-[#fff1b0] bg-[#b83f2c]"
                          : isVisited
                            ? "border-[#e7c77f] bg-[#7d2a22]"
                            : "border-[#d7c29a] bg-[#4a4034]"
                      }`}
                    />
                    <span
                      className={`mx-auto -mt-1 block h-2.5 w-2.5 rounded-full border-2 border-[#f7e8ba] ${
                        isCurrent ? "animate-pulse bg-[#e65a37]" : isVisited ? "bg-[#a8372b]" : "bg-[#605546]"
                      }`}
                    />
                  </button>
                );
              })}
              {!compact && portals.flatMap((portal) => {
                const marker = tile.markers.find((candidate) => candidate.sceneId === portal.sourceSceneId);
                if (!marker) return [];
                const directionIcon = portal.direction === "down"
                  ? "↓"
                  : portal.direction === "up"
                    ? "↑"
                    : portal.direction === "inward"
                      ? "↳"
                      : "◇";
                return [
                  <button
                    key={portal.id}
                    type="button"
                    className="absolute z-20 -translate-x-1/2 rounded-full border border-cyan-100/55 bg-[#10262a]/94 px-2.5 py-1 text-[11px] font-semibold text-cyan-50 shadow-[0_5px_18px_rgba(0,0,0,.55)] transition hover:-translate-y-0.5 hover:bg-[#17383d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-100"
                    style={{
                      left:
                        marker.x * TILE_SIZE +
                        (marker.x < 0.56 ? 96 / zoom : -96 / zoom),
                      top: marker.y * TILE_SIZE + 18 / zoom,
                      transform: `translate(-50%, 0) scale(${Math.min(2.4, 1 / zoom)})`,
                      transformOrigin: "top center",
                    }}
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenMapSpace?.(portal.childSpaceId);
                    }}
                    data-testid={`map-portal-${portal.id}`}
                    aria-label={`打开${portal.label}`}
                  >
                    {directionIcon} {portalBadgeLabels[portal.id] || portal.label}
                  </button>,
                ];
              })}
            </div>
          );
        })}
        {!compact && selectableGridCells.map((cell) => {
          const left = (cell.gridX + (cell.creatorLayout?.offsetX || 0) - bounds.minX) * tileStep;
          const top = (cell.gridY + (cell.creatorLayout?.offsetY || 0) - bounds.minY) * tileStep;
          const selected = selectedGridCell?.gridX === cell.gridX && selectedGridCell?.gridY === cell.gridY;
          return (
            <button
              key={`select_${cell.gridX}_${cell.gridY}`}
              type="button"
              disabled={disabled || !onSelectGridCell}
              onClick={(event) => {
                event.stopPropagation();
                onSelectGridCell?.(cell.gridX, cell.gridY);
              }}
              className={`absolute z-30 m-[74px] flex items-center justify-center rounded-[34px] border-2 border-dashed transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-100/40 ${
                selected
                  ? "border-cyan-100 bg-cyan-300/24 text-cyan-50 shadow-[0_0_42px_rgba(103,232,249,.32)]"
                  : "border-cyan-100/45 bg-cyan-950/24 text-cyan-50/76 hover:border-cyan-100 hover:bg-cyan-300/18"
              }`}
              style={{
                left,
                top,
                width: TILE_SIZE - 148,
                height: TILE_SIZE - 148,
              }}
              data-testid={`map-grid-choice-${cell.gridX}-${cell.gridY}`}
              data-selected={selected ? "true" : undefined}
              aria-label={`添加${cell.label}侧区域`}
            >
              <Plus size={22} style={{ transform: `scale(${1 / zoom})` }} />
            </button>
          );
        })}
        {displayedEdges.length > 0 && (
          <svg
            className="pointer-events-none absolute inset-0 z-[5] overflow-visible"
            width={mapSize.width}
            height={mapSize.height}
            viewBox={`0 0 ${mapSize.width} ${mapSize.height}`}
            aria-hidden="true"
          >
            {displayedEdges.map(({ edge, from, to }) => (
              <g key={edge.id}>
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke="rgba(255,235,199,.96)"
                  strokeWidth={10}
                  strokeLinecap="round"
                  strokeDasharray={edge.connectionType === "portal" ? "18 12" : undefined}
                  opacity={0.72}
                />
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke="rgba(194,55,45,.98)"
                  strokeWidth={5}
                  strokeLinecap="round"
                  strokeDasharray={edge.connectionType === "portal" ? "18 12" : undefined}
                />
              </g>
            ))}
          </svg>
        )}
      </div>

      {!compact && (
        <>
          {!onSelectTile && <div className="pointer-events-none absolute left-4 top-4 z-40 flex items-center gap-2 rounded-full border border-[#e4c98d]/22 bg-black/42 px-3 py-1.5 text-[11px] text-[#f3dfb6] backdrop-blur-md">
            <Compass className="h-3.5 w-3.5" />
            {selectableGridCells.length
              ? "来源区域已高亮 · 请选择东南西北的空地图格"
              : "拖动地图 · 滚轮缩放 · 悬停地点查看连接 · 点击进入"}
          </div>}
          <div className="absolute bottom-4 right-4 z-40 flex items-center gap-1 rounded-lg border border-[#e4c98d]/22 bg-black/48 p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setZoom((current) => clampZoom(current - 0.12))}
              className="rounded-md p-2 text-[#f3dfb6]/70 transition hover:bg-white/10 hover:text-[#f3dfb6]"
              aria-label="缩小绘卷地图"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPan({ x: 0, y: 0 });
                setZoom(defaultZoom);
              }}
              className="rounded-md p-2 text-[#f3dfb6]/70 transition hover:bg-white/10 hover:text-[#f3dfb6]"
              aria-label="重置绘卷地图"
            >
              <LocateFixed className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((current) => clampZoom(current + 0.12))}
              className="rounded-md p-2 text-[#f3dfb6]/70 transition hover:bg-white/10 hover:text-[#f3dfb6]"
              aria-label="放大绘卷地图"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
