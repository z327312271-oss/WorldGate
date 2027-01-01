import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { LocateFixed, ZoomIn, ZoomOut } from "lucide-react";
import type { SceneMap3DEdge, SceneMap3DNode } from "./SceneMap3DView";

type SceneMap2DViewProps = {
  nodes: SceneMap3DNode[];
  edges: SceneMap3DEdge[];
  currentNodeId?: string | null;
  selectedNodeId?: string | null;
  highlightedNodeId?: string | null;
  focusNodeIds?: readonly string[];
  searchMatchedNodeIds?: readonly string[];
  disabled?: boolean;
  compact?: boolean;
  viewZoom?: number;
  mode?: "play" | "editor";
  countsLabel?: string;
  showFocusedNodeDetail?: boolean;
  onSelectNode?: (nodeId: string) => void;
  onVisitSceneNode?: (sceneId: string) => void;
  onGeneratePresetNode?: (label: string) => void;
};

type LayoutNode = SceneMap3DNode & {
  radius: number;
  screenX: number;
  screenY: number;
};

type LayoutEdge = SceneMap3DEdge & {
  from: LayoutNode;
  to: LayoutNode;
};

type FocusedConnection = {
  id: string;
  label: string;
  targetLabel: string;
  important: boolean;
};

const MAP_WIDTH = 1000;
const MAP_HEIGHT = 620;
const MAP_PADDING = 86;
const DEFAULT_ZOOM = 1.18;

function toFiniteNumber(value: unknown, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function compactNodeLabel(label: string) {
  const compact = label.replace(/\s+/g, "").trim();
  if (compact.length <= 8) return compact;
  return `${compact.slice(0, 7)}...`;
}

function splitNodeLabel(label: string) {
  const compact = compactNodeLabel(label);
  if (compact.length <= 4) return [compact];
  return [compact.slice(0, 4), compact.slice(4)];
}

function getNodeRadius(node: SceneMap3DNode, nodeCount: number) {
  const base = nodeCount > 34 ? 7 : node.kind === "preset" ? 8 : 9;
  if (node.status === "current") return base + 3;
  if (node.status === "generating" || node.status === "failed") return base + 1;
  return base;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function getViewOrigin(center: number, length: number, size: number) {
  if (length >= size) return (size - length) / 2;
  return clamp(center - length / 2, 0, size - length);
}

function clampViewCenter(center: number, length: number, size: number) {
  if (length >= size) return size / 2;
  return clamp(center, length / 2, size - length / 2);
}

function buildLayout(nodes: SceneMap3DNode[], edges: SceneMap3DEdge[]) {
  const usableNodes = nodes.filter(
    (node) => Number.isFinite(node.x) && Number.isFinite(node.y),
  );

  if (!usableNodes.length) {
    return {
      nodes: [] as LayoutNode[],
      edges: [] as LayoutEdge[],
    };
  }

  const xs = usableNodes.map((node) => toFiniteNumber(node.x));
  const ys = usableNodes.map((node) => toFiniteNumber(node.y));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 0.001);
  const spanY = Math.max(maxY - minY, 0.001);
  const allNodesStacked = spanX < 0.01 && spanY < 0.01;

  const layoutNodes: LayoutNode[] = usableNodes.map((node, index) => {
    let screenX = MAP_WIDTH / 2;
    let screenY = MAP_HEIGHT / 2;
    if (allNodesStacked) {
      const angle = (Math.PI * 2 * index) / Math.max(1, usableNodes.length);
      const radius = Math.min(MAP_WIDTH, MAP_HEIGHT) * 0.28;
      screenX += Math.cos(angle) * radius;
      screenY += Math.sin(angle) * radius;
    } else {
      screenX =
        MAP_PADDING +
        ((toFiniteNumber(node.x) - minX) / spanX) * (MAP_WIDTH - MAP_PADDING * 2);
      screenY =
        MAP_PADDING +
        ((toFiniteNumber(node.y) - minY) / spanY) * (MAP_HEIGHT - MAP_PADDING * 2);
    }

    return {
      ...node,
      radius: getNodeRadius(node, usableNodes.length),
      screenX,
      screenY,
    };
  });

  for (let iteration = 0; iteration < 44; iteration += 1) {
    for (let i = 0; i < layoutNodes.length; i += 1) {
      for (let j = i + 1; j < layoutNodes.length; j += 1) {
        const a = layoutNodes[i];
        const b = layoutNodes[j];
        const dx = b.screenX - a.screenX;
        const dy = b.screenY - a.screenY;
        const distance = Math.max(0.01, Math.hypot(dx, dy));
        const minDistance = a.radius + b.radius + (layoutNodes.length > 36 ? 14 : 22);
        if (distance >= minDistance) continue;

        const fallbackAngle = ((i + j + 1) / Math.max(1, layoutNodes.length)) * Math.PI * 2;
        const ux = distance <= 0.02 ? Math.cos(fallbackAngle) : dx / distance;
        const uy = distance <= 0.02 ? Math.sin(fallbackAngle) : dy / distance;
        const push = (minDistance - distance) * 0.5;
        a.screenX -= ux * push;
        a.screenY -= uy * push;
        b.screenX += ux * push;
        b.screenY += uy * push;
      }
    }

    layoutNodes.forEach((node) => {
      node.screenX = clamp(node.screenX, MAP_PADDING, MAP_WIDTH - MAP_PADDING);
      node.screenY = clamp(node.screenY, MAP_PADDING, MAP_HEIGHT - MAP_PADDING);
    });
  }

  const nodeById = new Map(layoutNodes.map((node) => [node.id, node]));
  const layoutEdges = edges
    .map((edge) => {
      const from = nodeById.get(edge.fromId);
      const to = nodeById.get(edge.toId);
      if (!from || !to) return null;
      return { ...edge, from, to };
    })
    .filter((edge): edge is LayoutEdge => Boolean(edge));

  return {
    nodes: layoutNodes,
    edges: layoutEdges,
  };
}

function createNodesSignature(nodes: SceneMap3DNode[]) {
  return nodes
    .map((node) =>
      [
        node.id,
        node.kind,
        node.label,
        Number(node.x).toFixed(4),
        Number(node.y).toFixed(4),
        Number(node.z || 0).toFixed(4),
        node.floorLabel || "",
        node.sceneId || "",
        node.status || "",
        node.highlighted ? "1" : "0",
        node.visits || 0,
        node.roleLabel || "",
        node.description || "",
      ].join("\u001f"),
    )
    .join("\u001e");
}

function createEdgesSignature(edges: SceneMap3DEdge[]) {
  return edges
    .map((edge) =>
      [
        edge.id,
        edge.fromId,
        edge.toId,
        edge.kind || "",
        edge.label || "",
        edge.relation || "",
        edge.connectionType || "",
        edge.floorLabel || "",
      ].join("\u001f"),
    )
    .join("\u001e");
}

function SceneMap2DViewComponent({
  nodes,
  edges,
  currentNodeId,
  selectedNodeId: controlledSelectedNodeId,
  highlightedNodeId,
  focusNodeIds,
  searchMatchedNodeIds,
  disabled = false,
  compact = false,
  viewZoom = 1,
  mode = "play",
  countsLabel,
  showFocusedNodeDetail,
  onSelectNode,
  onVisitSceneNode,
  onGeneratePresetNode,
}: SceneMap2DViewProps) {
  const rawMapId = useId();
  const mapId = useMemo(() => rawMapId.replace(/[^a-zA-Z0-9_-]/g, ""), [rawMapId]);
  const gridPatternId = `wg-map-2d-grid-${mapId}`;
  const nodeShadowId = `wg-map-2d-node-shadow-${mapId}`;
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [internalSelectedNodeId, setInternalSelectedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [viewCenter, setViewCenter] = useState({ x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 });
  const dragRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const suppressNodeClickRef = useRef(false);
  const shouldShowFocusedNodeDetail = showFocusedNodeDetail ?? mode !== "editor";
  const nodesSignature = useMemo(() => createNodesSignature(nodes), [nodes]);
  const edgesSignature = useMemo(() => createEdgesSignature(edges), [edges]);
  const focusNodeSignature = useMemo(() => (focusNodeIds || []).join("|"), [focusNodeIds]);
  const searchMatchSignature = useMemo(
    () => (searchMatchedNodeIds || []).join("|"),
    [searchMatchedNodeIds],
  );
  const focusNodeIdSet = useMemo(
    () => new Set(focusNodeIds || []),
    [focusNodeSignature],
  );
  const searchMatchedNodeIdSet = useMemo(
    () => new Set(searchMatchedNodeIds || []),
    [searchMatchSignature],
  );
  const activeSelectedNodeId =
    controlledSelectedNodeId === undefined
      ? internalSelectedNodeId
      : controlledSelectedNodeId;
  const layout = useMemo(
    () => buildLayout(nodes, edges),
    [edgesSignature, nodesSignature],
  );
  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodesSignature],
  );
  const focusedNode =
    (activeSelectedNodeId && nodeById.get(activeSelectedNodeId)) ||
    (hoveredNodeId && nodeById.get(hoveredNodeId)) ||
    (highlightedNodeId && nodeById.get(highlightedNodeId)) ||
    null;
  const focusedNodeId = focusedNode?.id || null;
  const focusedConnections = useMemo<FocusedConnection[]>(() => {
    if (!focusedNode) return [];
    const nodeLabels = new Map(nodes.map((node) => [node.id, node.label]));
    return edges
      .filter((edge) => edge.fromId === focusedNode.id || edge.toId === focusedNode.id)
      .map((edge) => {
        const targetId = edge.fromId === focusedNode.id ? edge.toId : edge.fromId;
        const parts = [
          edge.label?.trim(),
          edge.floorLabel?.trim(),
          edge.connectionType && edge.connectionType !== "path" ? edge.connectionType : "",
        ].filter(Boolean);
        const important =
          edge.connectionType === "vertical" ||
          edge.connectionType === "portal" ||
          edge.connectionType === "transit" ||
          edge.relation === "up" ||
          edge.relation === "down" ||
          Boolean(edge.floorLabel);
        return {
          id: edge.id,
          targetLabel: nodeLabels.get(targetId) || "未知地点",
          important,
          label: parts.join(" / ") || "普通连接",
        };
      })
      .sort((a, b) => Number(b.important) - Number(a.important))
      .slice(0, 5);
  }, [edgesSignature, focusedNode, nodesSignature]);

  useEffect(() => {
    if (controlledSelectedNodeId !== undefined) return;
    setInternalSelectedNodeId((current) => (current && nodeById.has(current) ? current : null));
  }, [controlledSelectedNodeId, nodeById]);

  useEffect(() => {
    if (disabled) setHoveredNodeId(null);
  }, [disabled]);

  const resetView = () => {
    setZoom(DEFAULT_ZOOM);
    setViewCenter({ x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 });
  };
  const zoomBy = (scale: number) => {
    setZoom((current) => clamp(Number((current * scale).toFixed(2)), 0.72, 3));
  };
  const normalizedViewZoom = clamp(Number.isFinite(viewZoom) ? viewZoom : 1, 0.72, 2.3);
  const effectiveZoom = compact ? normalizedViewZoom : zoom;
  const viewWidth = MAP_WIDTH / effectiveZoom;
  const viewHeight = MAP_HEIGHT / effectiveZoom;
  const compactFocusNodes = compact
    ? layout.nodes.filter((node) => focusNodeIdSet.has(node.id))
    : [];
  const compactAnchorNodes = compactFocusNodes.length
    ? compactFocusNodes
    : compact
      ? layout.nodes.filter((node) => node.id === currentNodeId || node.id === highlightedNodeId)
      : [];
  const compactViewCenter =
    compact && compactAnchorNodes.length
      ? compactAnchorNodes.reduce(
          (acc, node) => ({
            x: acc.x + node.screenX,
            y: acc.y + node.screenY,
          }),
          { x: 0, y: 0 },
        )
      : { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 };
  const viewCenterX =
    compact && compactAnchorNodes.length
      ? compactViewCenter.x / compactAnchorNodes.length
      : viewCenter.x;
  const viewCenterY =
    compact && compactAnchorNodes.length
      ? compactViewCenter.y / compactAnchorNodes.length
      : viewCenter.y;
  const viewBox = `${getViewOrigin(viewCenterX, viewWidth, MAP_WIDTH)} ${getViewOrigin(
    viewCenterY,
    viewHeight,
    MAP_HEIGHT,
  )} ${viewWidth} ${viewHeight}`;

  const selectNode = (nodeId: string) => {
    if (disabled) return;
    if (controlledSelectedNodeId === undefined) {
      setInternalSelectedNodeId(nodeId);
    }
    onSelectNode?.(nodeId);
  };

  return (
    <div
      className="wg-map-2d-root"
      data-testid={compact ? "scene-map-2d-compact" : "scene-map-2d-view"}
      data-compact={compact ? "true" : undefined}
      data-current-node-id={currentNodeId || undefined}
      data-highlighted-node-id={highlightedNodeId || undefined}
      data-selected-node-id={activeSelectedNodeId || undefined}
      data-hovered-node-id={hoveredNodeId || undefined}
    >
      <svg
        className="wg-map-2d-canvas"
        viewBox={viewBox}
        role={compact ? "presentation" : "img"}
        aria-label={compact ? undefined : "2D 场景地图"}
        onWheel={
          compact
            ? undefined
            : (event) => {
                if (disabled) return;
                event.preventDefault();
                zoomBy(event.deltaY > 0 ? 0.92 : 1.08);
              }
        }
        onPointerDown={
          compact
            ? undefined
            : (event) => {
                if (
                  disabled ||
                  event.button !== 0 ||
                  (event.target instanceof Element && event.target.closest(".wg-map-2d-node"))
                ) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                dragRef.current = {
                  pointerId: event.pointerId,
                  lastX: event.clientX,
                  lastY: event.clientY,
                  moved: false,
                };
                event.currentTarget.dataset.dragging = "true";
              }
        }
        onPointerMove={
          compact
            ? undefined
            : (event) => {
                const drag = dragRef.current;
                if (!drag || drag.pointerId !== event.pointerId) return;
                const bounds = event.currentTarget.getBoundingClientRect();
                const deltaX = ((event.clientX - drag.lastX) * viewWidth) / Math.max(1, bounds.width);
                const deltaY = ((event.clientY - drag.lastY) * viewHeight) / Math.max(1, bounds.height);
                drag.moved = drag.moved || Math.hypot(deltaX, deltaY) > 2;
                drag.lastX = event.clientX;
                drag.lastY = event.clientY;
                if (!drag.moved) return;
                suppressNodeClickRef.current = true;
                setViewCenter((current) => ({
                  x: clampViewCenter(current.x - deltaX, viewWidth, MAP_WIDTH),
                  y: clampViewCenter(current.y - deltaY, viewHeight, MAP_HEIGHT),
                }));
              }
        }
        onPointerUp={
          compact
            ? undefined
            : (event) => {
                if (dragRef.current?.pointerId !== event.pointerId) return;
                dragRef.current = null;
                event.currentTarget.releasePointerCapture(event.pointerId);
                delete event.currentTarget.dataset.dragging;
                window.setTimeout(() => {
                  suppressNodeClickRef.current = false;
                }, 0);
              }
        }
        onPointerCancel={
          compact
            ? undefined
            : (event) => {
                dragRef.current = null;
                delete event.currentTarget.dataset.dragging;
              }
        }
      >
        <defs>
          <pattern id={gridPatternId} width="56" height="56" patternUnits="userSpaceOnUse">
            <path d="M 56 0 L 0 0 0 56" fill="none" />
          </pattern>
          <filter id={nodeShadowId} x="-35%" y="-35%" width="170%" height="170%">
            <feDropShadow dx="0" dy="12" stdDeviation="10" floodColor="#000000" floodOpacity="0.34" />
          </filter>
        </defs>
        <rect
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          className="wg-map-2d-grid"
          style={{ fill: `url(#${gridPatternId})` }}
        />
        <g className="wg-map-2d-edges">
          {layout.edges.map((edge) => {
            const isSearchMatched =
              searchMatchedNodeIdSet.has(edge.fromId) ||
              searchMatchedNodeIdSet.has(edge.toId);
            const isFocused =
              Boolean(focusedNodeId) &&
              (edge.fromId === focusedNodeId || edge.toId === focusedNodeId);
            const isHighlighted =
              isFocused ||
              isSearchMatched ||
              (Boolean(highlightedNodeId) &&
                (edge.fromId === highlightedNodeId || edge.toId === highlightedNodeId));
            const isSpecial =
              edge.connectionType === "vertical" ||
              edge.connectionType === "portal" ||
              edge.connectionType === "transit" ||
              edge.relation === "up" ||
              edge.relation === "down";
            return (
              <line
                key={edge.id}
                className="wg-map-2d-edge"
                data-kind={edge.kind || "scene"}
                data-highlighted={isHighlighted ? "true" : undefined}
                data-search={isSearchMatched ? "true" : undefined}
                data-special={isSpecial ? "true" : undefined}
                x1={edge.from.screenX}
                y1={edge.from.screenY}
                x2={edge.to.screenX}
                y2={edge.to.screenY}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </g>
        <g className="wg-map-2d-nodes">
          {layout.nodes.map((node) => {
            const isCurrent = node.id === currentNodeId || node.status === "current";
            const isSelected = node.id === activeSelectedNodeId;
            const isHovered = node.id === hoveredNodeId;
            const isSearchMatched = searchMatchedNodeIdSet.has(node.id);
            const isHighlighted = node.highlighted || node.id === highlightedNodeId || isSearchMatched;
            const labelLines = splitNodeLabel(node.label);
            const labelWidth = Math.max(58, ...labelLines.map((line) => line.length * 15 + 20));
            const labelTop = node.screenY - node.radius - 30 - (labelLines.length - 1) * 15;
            return (
              <g
                key={node.id}
                className="wg-map-2d-node"
                data-kind={node.kind}
                data-status={isCurrent ? "current" : node.status || (node.kind === "preset" ? "preset" : "visited")}
                data-current={isCurrent ? "true" : undefined}
                data-selected={isSelected ? "true" : undefined}
                data-hovered={isHovered ? "true" : undefined}
                data-highlighted={isHighlighted ? "true" : undefined}
                data-search={isSearchMatched ? "true" : undefined}
                data-testid={compact ? undefined : "scene-map-node"}
                data-map-node-id={compact ? undefined : node.id}
                data-map-scene-id={compact ? undefined : node.sceneId || undefined}
                data-map-node-label={compact ? undefined : node.label}
                role={compact ? undefined : "button"}
                tabIndex={compact || disabled ? -1 : 0}
                aria-label={compact ? undefined : node.label}
                onClick={
                  compact
                    ? undefined
                    : () => {
                        if (suppressNodeClickRef.current) {
                          suppressNodeClickRef.current = false;
                          return;
                        }
                        selectNode(node.id);
                      }
                }
                onKeyDown={
                  compact
                    ? undefined
                    : (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          selectNode(node.id);
                        }
                      }
                }
                onMouseEnter={compact ? undefined : () => setHoveredNodeId(node.id)}
                onMouseLeave={
                  compact
                    ? undefined
                    : () => setHoveredNodeId((current) => (current === node.id ? null : current))
                }
              >
                <rect
                  className="wg-map-2d-node-hitbox"
                  x={node.screenX - labelWidth / 2}
                  y={labelTop}
                  width={labelWidth}
                  height={node.screenY + node.radius + 14 - labelTop}
                  rx="10"
                />
                <circle
                  className="wg-map-2d-node-ring"
                  cx={node.screenX}
                  cy={node.screenY}
                  r={node.radius + 8}
                />
                <circle
                  className="wg-map-2d-node-circle"
                  cx={node.screenX}
                  cy={node.screenY}
                  r={node.radius}
                  filter={`url(#${nodeShadowId})`}
                />
                <text
                  className="wg-map-2d-node-label"
                  x={node.screenX}
                  y={node.screenY - node.radius - 18 - (labelLines.length - 1) * 7}
                  textAnchor="middle"
                  dominantBaseline="middle"

                >
                  {labelLines.map((line, index) => (
                    <tspan key={`${node.id}-${index}`} x={node.screenX} dy={index === 0 ? 0 : 15}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {!compact ? (
        <div className="wg-map-2d-toolbar" aria-label="2D 地图缩放控制">
          <button type="button" onClick={() => zoomBy(1.12)} title="放大地图">
            <ZoomIn className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => zoomBy(0.9)} title="缩小地图">
            <ZoomOut className="h-4 w-4" />
          </button>
          <button type="button" onClick={resetView} title="复位视图">
            <LocateFixed className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {!compact && shouldShowFocusedNodeDetail && focusedNode ? (
        <div className="wg-map-2d-detail">
          <div className="text-[10px] uppercase tracking-[0.2em] text-white/35">
            {focusedNode.id === currentNodeId || focusedNode.status === "current"
              ? "当前位置"
              : focusedNode.kind === "preset"
                ? focusedNode.roleLabel || "已知地点"
                : "已生成地点"}
          </div>
          <div className="mt-1 text-sm font-semibold text-white">
            {focusedNode.label}
          </div>
          <div className="mt-1 text-[11px] text-white/45">
            {focusedNode.floorLabel || `z ${Number.isFinite(focusedNode.z) ? focusedNode.z : 0}`}
            {focusedNode.visits && focusedNode.visits > 1 ? ` · 到访 ${focusedNode.visits} 次` : ""}
          </div>
          {focusedNode.description ? (
            <div className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-white/46">
              {focusedNode.description}
            </div>
          ) : null}
          {focusedConnections.length ? (
            <div className="mt-2 space-y-1 border-t border-white/8 pt-2">
              <div className="text-[10px] text-white/32">连接</div>
              {focusedConnections.map((connection) => (
                <div
                  key={connection.id}
                  className={connection.important ? "text-[10px] text-amber-100/72" : "text-[10px] text-white/42"}
                >
                  {connection.targetLabel} · {connection.label}
                </div>
              ))}
            </div>
          ) : null}
          <div className="mt-3">
            {mode === "editor" ? (
              <button type="button" disabled className="wg-map-2d-action">
                已选中
              </button>
            ) : focusedNode.kind === "scene" ? (
              <button
                type="button"
                disabled={disabled || focusedNode.id === currentNodeId || !focusedNode.sceneId}
                onClick={() => focusedNode.sceneId && onVisitSceneNode?.(focusedNode.sceneId)}
                className="wg-map-2d-action"
                data-testid="scene-map-visit-node"
                data-map-scene-id={focusedNode.sceneId || undefined}
              >
                {focusedNode.id === currentNodeId ? "正在这里" : "回访地点"}
              </button>
            ) : onGeneratePresetNode && focusedNode.status !== "current" ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onGeneratePresetNode(focusedNode.label)}
                className="wg-map-2d-action"
              >
                生成前往
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {!compact ? (
        <div className="wg-map-2d-counts">
          {countsLabel ||
            `${nodes.filter((node) => node.kind === "scene").length} 已生成 / ${nodes.filter((node) => node.kind === "preset").length} 已知 / ${edges.length} 连接`}
        </div>
      ) : null}
    </div>
  );
}

function areSceneMap2DViewPropsEqual(
  prev: SceneMap2DViewProps,
  next: SceneMap2DViewProps,
) {
  return (
    prev.currentNodeId === next.currentNodeId &&
    prev.selectedNodeId === next.selectedNodeId &&
    prev.highlightedNodeId === next.highlightedNodeId &&
    prev.disabled === next.disabled &&
    prev.compact === next.compact &&
    prev.viewZoom === next.viewZoom &&
    prev.mode === next.mode &&
    prev.countsLabel === next.countsLabel &&
    prev.showFocusedNodeDetail === next.showFocusedNodeDetail &&
    prev.onSelectNode === next.onSelectNode &&
    prev.onVisitSceneNode === next.onVisitSceneNode &&
    prev.onGeneratePresetNode === next.onGeneratePresetNode &&
    (prev.searchMatchedNodeIds || []).join("|") ===
      (next.searchMatchedNodeIds || []).join("|") &&
    (prev.focusNodeIds || []).join("|") ===
      (next.focusNodeIds || []).join("|") &&
    createNodesSignature(prev.nodes) === createNodesSignature(next.nodes) &&
    createEdgesSignature(prev.edges) === createEdgesSignature(next.edges)
  );
}

export const SceneMap2DView = memo(SceneMap2DViewComponent, areSceneMap2DViewPropsEqual);
