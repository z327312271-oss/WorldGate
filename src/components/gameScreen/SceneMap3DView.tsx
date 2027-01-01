import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  ChevronDown,
  Layers3,
  LocateFixed,
  MousePointer2,
  Rotate3D,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export type SceneMap3DNode = {
  id: string;
  kind: "scene" | "preset";
  label: string;
  x: number;
  y: number;
  z?: number;
  floorLabel?: string;
  description?: string;
  roleLabel?: string;
  sceneId?: string;
  visits?: number;
  status?: "current" | "visited" | "unvisited" | "generating" | "failed" | "preset";
  highlighted?: boolean;
};

export type SceneMap3DEdge = {
  id: string;
  fromId: string;
  toId: string;
  kind?: "scene" | "preset";
  label?: string;
  relation?: string;
  connectionType?: string;
  floorLabel?: string;
};

export type SceneMap3DSurface = {
  id: string;
  label: string;
  x: number;
  y: number;
  z?: number;
  width: number;
  depth: number;
  color?: number;
};

type RenderNode = SceneMap3DNode & {
  position: THREE.Vector3;
  level: number;
  floorLabel: string;
};

type RenderEdge = SceneMap3DEdge & {
  from: RenderNode;
  to: RenderNode;
};

type RenderSurface = SceneMap3DSurface & {
  position: THREE.Vector3;
  level: number;
  renderWidth: number;
  renderDepth: number;
};

type FocusedConnection = {
  id: string;
  label: string;
  targetLabel: string;
  important: boolean;
};

type SceneMap3DViewProps = {
  nodes: SceneMap3DNode[];
  edges: SceneMap3DEdge[];
  surfaces?: SceneMap3DSurface[];
  currentNodeId?: string | null;
  selectedNodeId?: string | null;
  highlightedNodeId?: string | null;
  focusNodeIds?: readonly string[];
  searchMatchedNodeIds?: readonly string[];
  disabled?: boolean;
  compact?: boolean;
  centerOnCurrent?: boolean;
  viewZoom?: number;
  mode?: "play" | "editor";
  countsLabel?: string;
  showFocusedNodeDetail?: boolean;
  presentation?: "default" | "planning";
  onSelectNode?: (nodeId: string) => void;
  onVisitSceneNode?: (sceneId: string) => void;
  onGeneratePresetNode?: (label: string) => void;
};

type OrbitState = {
  theta: number;
  phi: number;
  radius: number;
  target: THREE.Vector3;
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
  mode: "orbit" | "pan";
};

const INITIAL_THETA = 0.78;
const INITIAL_PHI = 0.46;
const MIN_ORBIT_RADIUS = 2.2;
const MAX_ORBIT_RADIUS = 64;

function getNarrowViewportFitScale(aspect: number) {
  const safeAspect = Math.max(0.5, aspect);
  const widthShortfall = Math.max(0, 1 / safeAspect - 1);
  return Math.min(3.5, 1 + widthShortfall * 2.8);
}

function getDefaultOrbitRadius(
  graphRadius: number,
  viewZoom: number,
  compact: boolean,
  cameraAspect = 1,
) {
  const baseRadius = Math.max(
    compact ? 2.4 : MIN_ORBIT_RADIUS,
    Math.min(compact ? 18 : 28, graphRadius / viewZoom),
  );
  return Math.min(
    MAX_ORBIT_RADIUS,
    baseRadius * getNarrowViewportFitScale(cameraAspect),
  );
}

function disposeObject3D(object: THREE.Object3D) {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) {
      material.forEach(disposeMaterial);
    } else if (material) {
      disposeMaterial(material);
    }
  });
}

function disposeMaterial(material: THREE.Material) {
  const mappedMaterial = material as THREE.Material & { map?: THREE.Texture | null };
  mappedMaterial.map?.dispose();
  material.dispose();
}

function toFiniteNumber(value: unknown, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function compactMapLabel(label: string) {
  const compact = label.replace(/\s+/g, "").trim();
  if (compact.length <= 6) return compact;
  return `${compact.slice(0, 5)}…`;
}

function splitLabelLines(label: string) {
  const compact = compactMapLabel(label);
  if (compact.length <= 3) return [compact];
  return [compact.slice(0, 3), compact.slice(3)];
}

function createNodeLabelTexture(
  node: Pick<RenderNode, "label" | "kind">,
  options: { active: boolean },
) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 192;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.clearRect(0, 0, canvas.width, canvas.height);
  const lines = splitLabelLines(node.label);
  const fillColor =
    node.kind === "preset"
      ? "rgba(232, 238, 238, 0.88)"
      : options.active
        ? "rgba(30, 25, 15, 0.96)"
        : "rgba(32, 36, 38, 0.92)";
  const strokeColor =
    node.kind === "preset"
      ? "rgba(20, 23, 25, 0.42)"
      : "rgba(255, 252, 232, 0.6)";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `${options.active ? 740 : 680} ${options.active ? 34 : 29}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  context.lineWidth = options.active ? 5 : 4;
  context.strokeStyle = strokeColor;
  context.fillStyle = fillColor;
  context.shadowColor = "rgba(0, 0, 0, 0.22)";
  context.shadowBlur = 3;
  context.shadowOffsetY = 1;

  const lineHeight = options.active ? 38 : 33;
  const startY = canvas.height / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, index) => {
    const y = startY + index * lineHeight;
    context.strokeText(line, canvas.width / 2, y);
    context.fillText(line, canvas.width / 2, y);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function buildRenderGraph(
  nodes: SceneMap3DNode[],
  edges: SceneMap3DEdge[],
  currentNodeId?: string | null,
  options: {
    centerOnCurrent?: boolean;
    compact?: boolean;
    focusNodeIds?: readonly string[];
    surfaces?: SceneMap3DSurface[];
    presentation?: "default" | "planning";
  } = {},
) {
  const usableNodes = nodes.filter(
    (node) => Number.isFinite(node.x) && Number.isFinite(node.y),
  );
  if (!usableNodes.length) {
    return {
      nodes: [] as RenderNode[],
      edges: [] as RenderEdge[],
      surfaces: [] as RenderSurface[],
      radius: 6,
      currentPosition: new THREE.Vector3(),
      floorLevels: [] as { z: number; label: string }[],
    };
  }

  const xs = usableNodes.map((node) => node.x);
  const ys = usableNodes.map((node) => node.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const denseGraph = usableNodes.length > 16 || edges.length > 34;
  const horizontalScale = Math.max(
    denseGraph ? 1.24 : 1.5,
    Math.min(denseGraph ? 2.7 : 3.35, (denseGraph ? 7.2 : 8.4) / span),
  );
  const verticalScale = 1.34;

  const renderNodes = usableNodes.map((node) => {
    const level = Number(toFiniteNumber(node.z, 0).toFixed(2));
    return {
      ...node,
      level,
      floorLabel:
        node.floorLabel ||
        (level === 0 ? "" : `高度 ${level > 0 ? "+" : ""}${level}`),
      position: new THREE.Vector3(
        (node.x - centerX) * horizontalScale,
        level * verticalScale,
        (node.y - centerY) * horizontalScale,
      ),
    };
  });

  for (let iteration = 0; iteration < 28; iteration += 1) {
    for (let i = 0; i < renderNodes.length; i += 1) {
      for (let j = i + 1; j < renderNodes.length; j += 1) {
        const a = renderNodes[i];
        const b = renderNodes[j];
        if (Math.abs(a.level - b.level) > 0.25) continue;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const distance = Math.max(0.001, Math.sqrt(dx * dx + dz * dz));
        const minDistance =
          a.id === currentNodeId || b.id === currentNodeId
            ? 0.88
            : a.kind === "preset" && b.kind === "preset"
              ? 0.58
              : 0.72;
        if (distance >= minDistance) continue;
        const push = (minDistance - distance) * 0.5;
        const ux = dx / distance;
        const uz = dz / distance;
        a.position.x -= ux * push;
        a.position.z -= uz * push;
        b.position.x += ux * push;
        b.position.z += uz * push;
      }
    }
  }

  const nodeById = new Map(renderNodes.map((node) => [node.id, node]));
  const renderEdges = edges
    .map((edge) => {
      const from = nodeById.get(edge.fromId);
      const to = nodeById.get(edge.toId);
      if (!from || !to) return null;
      return { ...edge, from, to };
    })
    .filter((edge): edge is RenderEdge => Boolean(edge));
  const renderSurfaces = (options.surfaces || []).map((surface) => {
    const level = Number(toFiniteNumber(surface.z, 0).toFixed(2));
    return {
      ...surface,
      level,
      position: new THREE.Vector3(
        (surface.x - centerX) * horizontalScale,
        level * verticalScale,
        (surface.y - centerY) * horizontalScale,
      ),
      renderWidth: Math.max(1.4, surface.width * horizontalScale),
      renderDepth: Math.max(1.4, surface.depth * horizontalScale),
    } satisfies RenderSurface;
  });

  const positionXs = renderNodes.map((node) => node.position.x);
  const positionYs = renderNodes.map((node) => node.position.y);
  const positionZs = renderNodes.map((node) => node.position.z);
  const viewCenter = new THREE.Vector3(
    (Math.min(...positionXs) + Math.max(...positionXs)) / 2,
    (Math.min(...positionYs) + Math.max(...positionYs)) / 2,
    (Math.min(...positionZs) + Math.max(...positionZs)) / 2,
  );
  const currentRenderNode = currentNodeId
    ? renderNodes.find((node) => node.id === currentNodeId)
    : null;
  const cameraCenter =
    options.centerOnCurrent && currentRenderNode
      ? currentRenderNode.position.clone()
      : viewCenter;
  const focusNodeIdSet = new Set(options.focusNodeIds || []);
  const focusNodes =
    options.compact && focusNodeIdSet.size
      ? renderNodes.filter((node) => focusNodeIdSet.has(node.id))
      : [];
  const radiusNodes = focusNodes.length ? focusNodes : renderNodes;
  const maxDistance = Math.max(
    2.2,
    ...radiusNodes.map((node) => node.position.distanceTo(cameraCenter)),
  );
  const floorLevels = Array.from(
    new Map(
      renderNodes.map((node) => [
        node.level,
        { z: node.level, label: node.floorLabel || (node.level === 0 ? "z 0" : `z ${node.level}`) },
      ]),
    ).values(),
  ).sort((a, b) => b.z - a.z);

  return {
    nodes: renderNodes,
    edges: renderEdges,
    surfaces: renderSurfaces,
    radius: options.compact
      ? Math.max(4.2, maxDistance * 1.7 + 1.55)
      : options.presentation === "planning"
        ? Math.max(6.4, maxDistance * 1.68 + 2.4)
        : Math.max(7.4, maxDistance * 2.35 + 3.1),
    currentPosition: cameraCenter,
    floorLevels,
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

function createSurfacesSignature(surfaces: SceneMap3DSurface[]) {
  return surfaces
    .map((surface) =>
      [
        surface.id,
        surface.label,
        Number(surface.x).toFixed(4),
        Number(surface.y).toFixed(4),
        Number(surface.z || 0).toFixed(4),
        Number(surface.width).toFixed(4),
        Number(surface.depth).toFixed(4),
        surface.color || 0,
      ].join("\u001f"),
    )
    .join("\u001e");
}

function SceneMap3DViewComponent({
  nodes,
  edges,
  surfaces = [],
  currentNodeId,
  selectedNodeId: controlledSelectedNodeId,
  highlightedNodeId,
  focusNodeIds,
  searchMatchedNodeIds,
  disabled = false,
  compact = false,
  centerOnCurrent = false,
  viewZoom = 1,
  mode = "play",
  countsLabel,
  showFocusedNodeDetail,
  presentation = "default",
  onSelectNode,
  onVisitSceneNode,
  onGeneratePresetNode,
}: SceneMap3DViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const graphGroupRef = useRef<THREE.Group | null>(null);
  const nodeMeshesRef = useRef<THREE.Mesh[]>([]);
  const labelSpritesRef = useRef<THREE.Sprite[]>([]);
  const renderSceneRef = useRef<() => void>(() => {});
  const raycasterRef = useRef(new THREE.Raycaster());
  const pointerRef = useRef(new THREE.Vector2());
  const dragRef = useRef<DragState | null>(null);
  const normalizedViewZoom = Math.max(
    0.55,
    Math.min(2.4, Number.isFinite(viewZoom) ? viewZoom : 1),
  );
  const shouldShowFocusedNodeDetail = showFocusedNodeDetail ?? mode !== "editor";
  const nodesSignature = useMemo(() => createNodesSignature(nodes), [nodes]);
  const edgesSignature = useMemo(() => createEdgesSignature(edges), [edges]);
  const surfacesSignature = useMemo(
    () => createSurfacesSignature(surfaces),
    [surfaces],
  );
  const focusNodeSignature = useMemo(() => (focusNodeIds || []).join("|"), [focusNodeIds]);
  const focusNodeIdSet = useMemo(
    () => new Set(focusNodeIds || []),
    [focusNodeSignature],
  );
  const searchMatchSignature = useMemo(
    () => (searchMatchedNodeIds || []).join("|"),
    [searchMatchedNodeIds],
  );
  const searchMatchedNodeIdSet = useMemo(
    () => new Set(searchMatchedNodeIds || []),
    [searchMatchSignature],
  );
  const graphRef = useRef(
    buildRenderGraph(nodes, edges, currentNodeId, {
      centerOnCurrent,
      compact,
      focusNodeIds,
      surfaces,
      presentation,
    }),
  );
  const orbitRef = useRef<OrbitState>({
    theta: INITIAL_THETA,
    phi: presentation === "planning" ? 0.6 : INITIAL_PHI,
    radius: getDefaultOrbitRadius(
      graphRef.current.radius,
      normalizedViewZoom,
      compact,
    ),
    target: graphRef.current.currentPosition.clone(),
  });
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [internalSelectedNodeId, setInternalSelectedNodeId] = useState<string | null>(null);
  const [levelMenuOpen, setLevelMenuOpen] = useState(presentation === "planning");
  const activeSelectedNodeId =
    controlledSelectedNodeId === undefined
      ? internalSelectedNodeId
      : controlledSelectedNodeId;

  const graph = useMemo(
    () =>
      buildRenderGraph(nodes, edges, currentNodeId, {
        centerOnCurrent,
        compact,
        focusNodeIds,
        surfaces,
        presentation,
      }),
    [
      centerOnCurrent,
      compact,
      currentNodeId,
      edgesSignature,
      focusNodeSignature,
      nodesSignature,
      presentation,
      surfacesSignature,
    ],
  );
  graphRef.current = graph;

  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodesSignature],
  );
  const focusedNode =
    (activeSelectedNodeId && nodeById.get(activeSelectedNodeId)) ||
    (highlightedNodeId && nodeById.get(highlightedNodeId)) ||
    (hoveredNodeId && nodeById.get(hoveredNodeId)) ||
    null;
  const focusedConnections = useMemo<FocusedConnection[]>(() => {
    if (!focusedNode) return [];
    const nodeLabels = new Map(nodes.map((node) => [node.id, node.label]));
    return edges
      .filter((edge) => edge.fromId === focusedNode.id || edge.toId === focusedNode.id)
      .map((edge) => {
        const targetId = edge.fromId === focusedNode.id ? edge.toId : edge.fromId;
        const targetLabel = nodeLabels.get(targetId) || "未知地点";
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
          targetLabel,
          important,
          label: parts.join(" / ") || "普通连接",
        };
      })
      .sort((a, b) => Number(b.important) - Number(a.important))
      .slice(0, 4);
  }, [edgesSignature, focusedNode, nodesSignature]);

  const updateCamera = () => {
    const camera = cameraRef.current;
    if (!camera) return;
    const orbit = orbitRef.current;
    const horizontalRadius = Math.cos(orbit.phi) * orbit.radius;
    camera.position.set(
      orbit.target.x + Math.sin(orbit.theta) * horizontalRadius,
      orbit.target.y + Math.sin(orbit.phi) * orbit.radius,
      orbit.target.z + Math.cos(orbit.theta) * horizontalRadius,
    );
    camera.lookAt(orbit.target);
    renderSceneRef.current();
  };

  const resetView = () => {
    orbitRef.current.theta = INITIAL_THETA;
    orbitRef.current.phi = presentation === "planning" ? 0.6 : INITIAL_PHI;
    orbitRef.current.radius = getDefaultOrbitRadius(
      graphRef.current.radius,
      normalizedViewZoom,
      compact,
      cameraRef.current?.aspect,
    );
    orbitRef.current.target.copy(graphRef.current.currentPosition);
    updateCamera();
  };

  const zoomBy = (scale: number) => {
    const orbit = orbitRef.current;
    orbit.radius = Math.max(
      MIN_ORBIT_RADIUS,
      Math.min(MAX_ORBIT_RADIUS, orbit.radius * scale),
    );
    updateCamera();
  };

  useEffect(() => {
    if (controlledSelectedNodeId !== undefined) return;
    setInternalSelectedNodeId((current) => (current && nodeById.has(current) ? current : null));
  }, [controlledSelectedNodeId, nodeById]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.className = "wg-map-3d-canvas";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, 1, 0.05, 120);
    const group = new THREE.Group();
    scene.add(group);

    const ambient = new THREE.AmbientLight(0xffffff, 1.5);
    const keyLight = new THREE.DirectionalLight(0xf7d899, 1.25);
    keyLight.position.set(3.4, 5.2, 4.8);
    scene.add(ambient, keyLight);

    const grid = new THREE.GridHelper(13, 13, 0x6f8494, 0x27303a);
    const gridMaterial = grid.material as THREE.Material;
    gridMaterial.transparent = true;
    gridMaterial.opacity = presentation === "planning" ? 0.1 : 0.16;
    scene.add(grid);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    graphGroupRef.current = group;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      const previousFitScale = getNarrowViewportFitScale(camera.aspect);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      const nextFitScale = getNarrowViewportFitScale(camera.aspect);
      orbitRef.current.radius = Math.max(
        MIN_ORBIT_RADIUS,
        Math.min(
          MAX_ORBIT_RADIUS,
          orbitRef.current.radius * (nextFitScale / previousFitScale),
        ),
      );
      updateCamera();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    resetView();

    let animationFrame = 0;
    const labelDirection = new THREE.Vector3();
    renderSceneRef.current = () => {
      for (const label of labelSpritesRef.current) {
        const basePosition = label.userData.basePosition as THREE.Vector3 | undefined;
        const radius = Number(label.userData.radius || 0);
        if (!basePosition || !Number.isFinite(radius)) continue;
        labelDirection.subVectors(camera.position, basePosition).normalize();
        label.position.copy(basePosition).addScaledVector(labelDirection, radius);
      }
      renderer.render(scene, camera);
    };
    if (compact) {
      renderSceneRef.current();
    } else {
      const render = () => {
        renderSceneRef.current();
        animationFrame = window.requestAnimationFrame(render);
      };
      render();
    }

    return () => {
      window.cancelAnimationFrame(animationFrame);
      observer.disconnect();
      disposeObject3D(group);
      renderer.dispose();
      renderer.domElement.remove();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      graphGroupRef.current = null;
      nodeMeshesRef.current = [];
      labelSpritesRef.current = [];
      renderSceneRef.current = () => {};
    };
    // The setup runs once; data changes are handled by the graph effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const group = graphGroupRef.current;
    if (!group) return;
    while (group.children.length) {
      const child = group.children.pop();
      if (child) disposeObject3D(child);
    }

    const nodeMeshes: THREE.Mesh[] = [];
    const labelSprites: THREE.Sprite[] = [];
    const selectedId = activeSelectedNodeId;
    const hoverId = hoveredNodeId;
    const isCrowdedGraph = graph.nodes.length > 16 || graph.edges.length > 34;

    for (const surface of graph.surfaces) {
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(surface.renderWidth, surface.renderDepth),
        new THREE.MeshBasicMaterial({
          color: surface.color || 0x6f8494,
          transparent: true,
          opacity: 0.075,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      plane.rotation.x = -Math.PI / 2;
      plane.position.copy(surface.position);
      plane.position.y -= 0.055;
      plane.renderOrder = -2;
      group.add(plane);

      const halfWidth = surface.renderWidth / 2;
      const halfDepth = surface.renderDepth / 2;
      const border = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-halfWidth, 0, -halfDepth),
          new THREE.Vector3(halfWidth, 0, -halfDepth),
          new THREE.Vector3(halfWidth, 0, halfDepth),
          new THREE.Vector3(-halfWidth, 0, halfDepth),
        ]),
        new THREE.LineBasicMaterial({
          color: surface.color || 0x91a8b2,
          transparent: true,
          opacity: 0.3,
        }),
      );
      border.position.copy(surface.position);
      border.position.y -= 0.045;
      border.renderOrder = -1;
      group.add(border);
    }

    for (const edge of graph.edges) {
      const isSearchMatchedEdge =
        searchMatchedNodeIdSet.has(edge.fromId) ||
        searchMatchedNodeIdSet.has(edge.toId);
      const isHighlightedEdge =
        (Boolean(highlightedNodeId) &&
          (edge.fromId === highlightedNodeId || edge.toId === highlightedNodeId)) ||
        isSearchMatchedEdge;
      const isVertical =
        edge.connectionType === "vertical" ||
        edge.relation === "up" ||
        edge.relation === "down" ||
        edge.from.level !== edge.to.level;
      const isSpaceRelation = edge.connectionType === "space-relation";
      const isPlanningAdjacency =
        presentation === "planning" && edge.connectionType === "region-adjacency";
      const material = isSpaceRelation
        ? new THREE.LineDashedMaterial({
            color: isHighlightedEdge ? 0xffdf8a : 0x78d2e6,
            dashSize: 0.18,
            gapSize: 0.11,
            transparent: true,
            opacity: isHighlightedEdge ? 0.86 : 0.72,
          })
        : new THREE.LineBasicMaterial({
            color: isSearchMatchedEdge
              ? 0x4fd8ff
              : isHighlightedEdge
                ? 0xffdf8a
                : isPlanningAdjacency
                  ? 0xe8ca79
                : isVertical
                  ? 0x8fd3ff
                  : edge.kind === "preset"
                    ? 0x7b8490
                    : 0xd7b96a,
            transparent: true,
            opacity: isHighlightedEdge
              ? 0.78
              : isPlanningAdjacency
                ? 0.7
              : isVertical
                ? 0.58
                : edge.kind === "preset"
                  ? presentation === "planning" ? 0.4 : 0.26
                  : 0.46,
          });
      const geometry = new THREE.BufferGeometry().setFromPoints([
        edge.from.position,
        edge.to.position,
      ]);
      const line = new THREE.Line(geometry, material);
      if (isSpaceRelation) line.computeLineDistances();
      group.add(line);
    }

    const sphereGeometry = new THREE.SphereGeometry(1, 32, 18);
    for (const node of graph.nodes) {
      const isCurrent = node.id === currentNodeId;
      const isSelected = node.id === selectedId;
      const isHovered = node.id === hoverId;
      const isSearchMatched = searchMatchedNodeIdSet.has(node.id);
      const isDirectHighlighted = node.highlighted || node.id === highlightedNodeId;
      const isHighlighted =
        isDirectHighlighted || isSearchMatched;
      const isFocusNode = focusNodeIdSet.has(node.id);
      const nodeStatus = isCurrent
        ? "current"
        : node.status || (node.kind === "preset" ? "preset" : "visited");
      const isUnvisited = nodeStatus === "unvisited";
      const isGenerating = nodeStatus === "generating";
      const isFailed = nodeStatus === "failed";
      const isActive = isCurrent || isSelected || isHovered || isHighlighted;
      const isPlanningSpaceNode =
        presentation === "planning" && node.roleLabel === "地图空间";
      const radius = isCurrent
        ? 0.31
        : isHighlighted
          ? 0.28
            : node.kind === "scene"
              ? isUnvisited || isGenerating
                ? 0.25
                : 0.22
            : isPlanningSpaceNode
              ? 0.09
              : presentation === "planning"
                ? 0.25
                : 0.15;
      const color = isCurrent
        ? 0xf0c66e
        : isSearchMatched
          ? 0x4fd8ff
        : isSelected || isDirectHighlighted
          ? 0xe3b35e
          : isGenerating
            ? 0x7d858b
            : isFailed
              ? 0xd87878
              : isUnvisited
                ? 0xf4efe0
                : isPlanningSpaceNode
                  ? 0x69a9b7
                  : presentation === "planning"
                    ? 0xd8c080
                  : node.kind === "scene"
                    ? 0xb9c2c9
                    : 0x596169;
      const material = new THREE.MeshPhysicalMaterial({
        color,
        emissive: isSearchMatched
          ? 0x123c48
          : isActive || isGenerating || isFailed
            ? 0x5d4218
            : 0x050608,
        emissiveIntensity: isCurrent
          ? 0.55
          : isSearchMatched
            ? 0.42
          : isSelected || isHovered || isDirectHighlighted
            ? 0.36
            : isGenerating
              ? 0.18
              : isFailed
                ? 0.2
                : node.kind === "preset"
                  ? 0.03
                  : 0.08,
        roughness: node.kind === "preset" ? 0.52 : 0.28,
        metalness: node.kind === "preset" ? 0.18 : 0.12,
        clearcoat: node.kind === "preset" ? 0.32 : 0.9,
        clearcoatRoughness: 0.18,
        transparent: (node.kind === "preset" && !isActive) || isGenerating,
        opacity: isGenerating ? 0.62 : node.kind === "preset" && !isActive ? 0.62 : 1,
      });
      const mesh = new THREE.Mesh(sphereGeometry, material);
      mesh.position.copy(node.position);
      mesh.scale.setScalar(radius);
      mesh.userData = { nodeId: node.id };
      group.add(mesh);
      nodeMeshes.push(mesh);

      if (isCurrent || isSelected || isHovered || isHighlighted || isUnvisited || isGenerating || isFailed) {
        const aura = new THREE.Mesh(
          new THREE.SphereGeometry(radius * (isCurrent ? 1.28 : isHighlighted ? 1.34 : 1.18), 32, 18),
          new THREE.MeshBasicMaterial({
            color: isFailed
              ? 0xd87878
              : isGenerating
                ? 0x9aa3aa
                : isSearchMatched
                  ? 0x4fd8ff
                : isUnvisited && !isActive
                  ? 0xf4efe0
                  : isCurrent
                    ? 0xf0c66e
                    : 0xe3b35e,
            transparent: true,
            opacity: isCurrent
              ? 0.16
              : isHighlighted
                ? 0.18
                : isGenerating
                  ? 0.1
                  : isUnvisited
                    ? 0.08
                    : 0.1,
            depthWrite: false,
            depthTest: false,
          }),
        );
        aura.position.copy(node.position);
        aura.renderOrder = 2;
        group.add(aura);
      }

      const showLabel =
        compact && focusNodeIdSet.size
          ? isFocusNode || isCurrent || isSelected || isHovered || isHighlighted || isGenerating || isFailed
          : isCurrent ||
            isSelected ||
            isHovered ||
            isHighlighted ||
            node.kind === "scene" ||
            presentation === "planning" ||
            !isCrowdedGraph;
      const labelTexture = showLabel
        ? createNodeLabelTexture(node, { active: isCurrent || isSelected || isHovered || isHighlighted })
        : null;
      if (labelTexture) {
        const labelOpacity = isCurrent || isSelected || isHovered || isHighlighted
          ? 0.96
          : node.kind === "preset"
            ? presentation === "planning" ? (isPlanningSpaceNode ? 0.52 : 0.94) : 0.28
            : compact
              ? 0.56
              : 0.7;
        const label = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: labelTexture,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            opacity: labelOpacity,
          }),
        );
        const labelWidth = Math.max(
          radius * (isCurrent ? 2.55 : node.kind === "scene" ? 2.35 : presentation === "planning" ? 2.6 : 1.9),
          isCurrent ? 0.86 : node.kind === "scene" ? 0.66 : isPlanningSpaceNode ? 0.88 : presentation === "planning" ? 1.16 : 0.46,
        );
        label.scale.set(labelWidth, labelWidth * 0.5, 1);
        label.position.copy(node.position);
        label.renderOrder = isCurrent || isSelected || isHovered || isHighlighted ? 22 : 18;
        label.userData = {
          basePosition: node.position.clone(),
          radius: radius * 1.26,
        };
        group.add(label);
        labelSprites.push(label);
      }
    }
    nodeMeshesRef.current = nodeMeshes;
    labelSpritesRef.current = labelSprites;
    renderSceneRef.current();
  }, [
    activeSelectedNodeId,
    compact,
    currentNodeId,
    focusNodeIdSet,
    graph,
    highlightedNodeId,
    hoveredNodeId,
    presentation,
    searchMatchedNodeIdSet,
  ]);

  useEffect(() => {
    resetView();
    // Reset only when the graph identity changes meaningfully.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentNodeId, focusNodeSignature, nodes.length, normalizedViewZoom]);

  useEffect(() => {
    if (disabled) setHoveredNodeId(null);
  }, [disabled]);

  useEffect(() => {
    if (compact || graph.floorLevels.length <= 1) {
      setLevelMenuOpen(false);
    }
  }, [compact, graph.floorLevels.length]);

  useEffect(() => {
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    if (!renderer || !camera) return;
    const canvas = renderer.domElement;

    const pickNode = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerRef.current.x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerRef.current.y = -(((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      raycasterRef.current.setFromCamera(pointerRef.current, camera);
      const hit = raycasterRef.current.intersectObjects(nodeMeshesRef.current, false)[0];
      return String(hit?.object.userData?.nodeId || "") || null;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (disabled) return;
      canvas.setPointerCapture(event.pointerId);
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: false,
        mode: event.button === 2 || event.shiftKey ? "pan" : "orbit",
      };
      canvas.style.cursor = "grabbing";
    };

    const onPointerMove = (event: PointerEvent) => {
      if (disabled) {
        canvas.style.cursor = "default";
        return;
      }

      const drag = dragRef.current;
      if (drag && drag.pointerId === event.pointerId) {
        const dx = event.clientX - drag.lastX;
        const dy = event.clientY - drag.lastY;
        const totalDx = event.clientX - drag.startX;
        const totalDy = event.clientY - drag.startY;
        drag.moved = drag.moved || Math.hypot(totalDx, totalDy) > 3;
        drag.lastX = event.clientX;
        drag.lastY = event.clientY;

        const orbit = orbitRef.current;
        if (drag.mode === "pan") {
          const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
          const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
          const factor = orbit.radius / Math.max(260, canvas.clientHeight) * 1.4;
          orbit.target.addScaledVector(right, -dx * factor);
          orbit.target.addScaledVector(up, dy * factor);
        } else {
          orbit.theta -= dx * 0.008;
          orbit.phi = Math.max(-1.05, Math.min(1.08, orbit.phi + dy * 0.006));
        }
        updateCamera();
        return;
      }

      const hitNodeId = pickNode(event);
      setHoveredNodeId((current) => (current === hitNodeId ? current : hitNodeId));
      canvas.style.cursor = hitNodeId ? "pointer" : "grab";
    };

    const onPointerUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (drag?.pointerId === event.pointerId) {
        dragRef.current = null;
        canvas.releasePointerCapture(event.pointerId);
        canvas.style.cursor = "grab";
        if (!drag.moved) {
          const hitNodeId = pickNode(event);
          if (hitNodeId) {
            if (controlledSelectedNodeId === undefined) {
              setInternalSelectedNodeId(hitNodeId);
            }
            onSelectNode?.(hitNodeId);
          }
        }
      }
    };

    const onPointerLeave = () => {
      setHoveredNodeId(null);
      if (!dragRef.current) canvas.style.cursor = "grab";
    };

    const onWheel = (event: WheelEvent) => {
      if (disabled) return;
      event.preventDefault();
      zoomBy(event.deltaY > 0 ? 1.09 : 0.92);
    };

    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContextMenu);
    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
    };
  }, [controlledSelectedNodeId, disabled, onSelectNode]);

  return (
    <div
      className="wg-map-3d-root"
      data-compact={compact ? "true" : undefined}
      data-presentation={presentation}
      data-current-node-id={currentNodeId || undefined}
      data-highlighted-node-id={highlightedNodeId || undefined}
      data-selected-node-id={activeSelectedNodeId || undefined}
      data-hovered-node-id={hoveredNodeId || undefined}
    >
      <div ref={containerRef} className="wg-map-3d-stage" />
      {!compact && (

      <div className="wg-map-3d-toolbar" aria-label="地图视角控制">
        <button type="button" onClick={() => zoomBy(0.88)} title="放大地图">
          <ZoomIn className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => zoomBy(1.12)} title="缩小地图">
          <ZoomOut className="h-4 w-4" />
        </button>
        <button type="button" onClick={resetView} title="复位视角">
          <LocateFixed className="h-4 w-4" />
        </button>
      </div>
      )}

      {!compact && graph.floorLevels.length > 1 ? (
        <div className="wg-map-3d-levels-menu">
          <button
            type="button"
            className="wg-map-3d-levels-toggle"
            onClick={() => setLevelMenuOpen((current) => !current)}
            aria-expanded={levelMenuOpen}
            title={levelMenuOpen ? "收起地图层级" : "展开地图层级"}
          >
            <Layers3 className="h-3.5 w-3.5" />
            <span>{graph.floorLevels.length} 层级</span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${levelMenuOpen ? "rotate-180" : ""}`} />
          </button>
          {levelMenuOpen && (
            <div className="wg-map-3d-levels-panel">
              {graph.floorLevels.map((level) => (
                <span
                  key={level.z}
                  className={level.z === 0 ? "wg-map-3d-level-current" : ""}
                >
                  {level.z > 0 ? `+${level.z}` : level.z} · {level.label}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {!compact && (
      <div className="wg-map-3d-help">
        <span>
          <Rotate3D className="h-3.5 w-3.5" />
          拖动旋转
        </span>
        <span>
          <MousePointer2 className="h-3.5 w-3.5" />
          点击节点
        </span>
        <span>Shift / 右键拖动平移</span>
      </div>
      )}

      {!compact && shouldShowFocusedNodeDetail && focusedNode ? (
        <div className="wg-map-3d-detail">
          <>
            <div className="text-[10px] uppercase tracking-[0.2em] text-white/35">
              {focusedNode.id === currentNodeId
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
                <button
                  type="button"
                  disabled
                  className="wg-map-3d-action"
                >
                  已选中
                </button>
              ) : focusedNode.kind === "scene" ? (
                <button
                  type="button"
                  disabled={disabled || focusedNode.id === currentNodeId || !focusedNode.sceneId}
                  onClick={() => focusedNode.sceneId && onVisitSceneNode?.(focusedNode.sceneId)}
                  className="wg-map-3d-action"
                >
                  {focusedNode.id === currentNodeId ? "正在这里" : "回访地点"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onGeneratePresetNode?.(focusedNode.label)}
                  className="wg-map-3d-action"
                >
                  生成前往
                </button>
              )}
            </div>
          </>
        </div>
      ) : null}

      {!compact && (
      <div className="wg-map-3d-counts">
        {countsLabel ||
          `${nodes.filter((node) => node.kind === "scene").length} 已生成 / ${nodes.filter((node) => node.kind === "preset").length} 已知 / ${edges.length} 连接`}
      </div>
      )}
    </div>
  );
}

function areSceneMap3DViewPropsEqual(
  prev: SceneMap3DViewProps,
  next: SceneMap3DViewProps,
) {
  return (
    prev.currentNodeId === next.currentNodeId &&
    prev.selectedNodeId === next.selectedNodeId &&
    prev.highlightedNodeId === next.highlightedNodeId &&
    prev.disabled === next.disabled &&
    prev.compact === next.compact &&
    prev.centerOnCurrent === next.centerOnCurrent &&
    prev.viewZoom === next.viewZoom &&
    prev.mode === next.mode &&
    prev.presentation === next.presentation &&
    prev.countsLabel === next.countsLabel &&
    prev.showFocusedNodeDetail === next.showFocusedNodeDetail &&
    prev.onSelectNode === next.onSelectNode &&
    prev.onVisitSceneNode === next.onVisitSceneNode &&
    prev.onGeneratePresetNode === next.onGeneratePresetNode &&
    (prev.focusNodeIds || []).join("|") === (next.focusNodeIds || []).join("|") &&
    (prev.searchMatchedNodeIds || []).join("|") ===
      (next.searchMatchedNodeIds || []).join("|") &&
    createNodesSignature(prev.nodes) === createNodesSignature(next.nodes) &&
    createEdgesSignature(prev.edges) === createEdgesSignature(next.edges) &&
    createSurfacesSignature(prev.surfaces || []) ===
      createSurfacesSignature(next.surfaces || [])
  );
}

export const SceneMap3DView = memo(SceneMap3DViewComponent, areSceneMap3DViewPropsEqual);
