import type { PreloadEntrySuggestion } from "../../lib/api";
import type {
  ActionResolution,
  RegionActionPayload,
  SceneMapEdge,
  SceneMapNode,
  SceneMapPlacement,
} from "../../types/game";

export function visitSceneNodes(nodes: SceneMapNode[], sceneId: string): SceneMapNode[] {
  if (!nodes.some(node => node.sceneId === sceneId && node.visitState !== "visited")) return nodes;
  return nodes.map(node => node.sceneId === sceneId && node.visitState !== "visited"
    ? { ...node, visitState: "visited", visits: Math.max(1, node.visits || 0) }
    : node);
}

export function normalizeMapZ(node?: Pick<SceneMapNode, "z"> | null) {
  const z = Number(node?.z);
  return Number.isFinite(z) ? Number(z.toFixed(2)) : 0;
}

export function createMapFloorLabel(z: number, preferred?: string | null) {
  const label = String(preferred || "").trim().slice(0, 18);
  if (label) return label;
  if (z === 0) return "";
  return "层级 " + (z > 0 ? "+" : "") + z;
}

export const AUTO_PRELOAD_ACTION_TEXT = "继续深入";

export function clampUnit(value: number) {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(0.96, Math.max(0.04, value));
}

export function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function clampPitch(pitch: number) {
  return Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch));
}

export function getRegionCenter(selection: RegionActionPayload["selection"]) {
  return {
    x: clampUnit((selection?.x || 0) + (selection?.width || 0) / 2),
    y: clampUnit((selection?.y || 0) + (selection?.height || 0) / 2),
    width: selection?.width,
    height: selection?.height,
  };
}

export function normalizeYaw(yaw: number) {
  const full = Math.PI * 2;
  return ((yaw % full) + full) % full;
}

export function normalizePreloadSelection(selection: PreloadEntrySuggestion["selection"]) {
  const width = Math.min(0.28, Math.max(0.04, Number(selection?.width) || 0.1));
  const height = Math.min(0.3, Math.max(0.05, Number(selection?.height) || 0.12));
  const x = Math.min(1 - width, Math.max(0, Number(selection?.x) || 0));
  const y = Math.min(1 - height, Math.max(0.02, Number(selection?.y) || 0.35));
  return {
    x,
    y,
    width,
    height,
    viewportWidth: 1,
    viewportHeight: 1,
  };
}

export function preloadSelectionToWorld(selection: RegionActionPayload["selection"]) {
  const minX = clamp01(selection.x);
  const maxX = clamp01(selection.x + selection.width);
  const minY = clamp01(selection.y);
  const maxY = clamp01(selection.y + selection.height);
  const centerX = clamp01(selection.x + selection.width / 2);
  const centerY = clamp01(selection.y + selection.height / 2);
  return {
    position: {
      yaw: normalizeYaw((centerX - 0.5) * Math.PI * 2),
      pitch: clampPitch(Math.PI / 2 - centerY * Math.PI),
    },
    bounds: {
      minYaw: (minX - 0.5) * Math.PI * 2,
      maxYaw: (maxX - 0.5) * Math.PI * 2,
      minPitch: Math.PI / 2 - maxY * Math.PI,
      maxPitch: Math.PI / 2 - minY * Math.PI,
    },
  };
}

export function clampMapDelta(value: unknown) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Number(Math.max(-999, Math.min(999, numeric)).toFixed(2));
}

export function normalizeMapPlacement(
  placement?: SceneMapPlacement | null,
): SceneMapPlacement | undefined {
  if (!placement) return undefined;
  let verticalDelta = clampMapDelta(placement.verticalDelta);
  const relation = placement.relation;
  if (verticalDelta === 0 && relation === "up") verticalDelta = 1;
  if (verticalDelta === 0 && relation === "down") verticalDelta = -1;
  return {
    relation:
      relation ||
      (verticalDelta > 0 ? "up" : verticalDelta < 0 ? "down" : "adjacent"),
    verticalDelta,
    distance: placement.distance || "medium",
    connectionType:
      placement.connectionType ||
      (verticalDelta !== 0 ? "vertical" : "path"),
    floorLabel: String(placement.floorLabel || "").trim().slice(0, 18) || undefined,
    reason: String(placement.reason || "").trim().slice(0, 160) || undefined,
    confidence: Number.isFinite(Number(placement.confidence))
      ? Math.max(0, Math.min(1, Number(placement.confidence)))
      : undefined,
  };
}

export function inferMapPlacementFromAction(
  regionAction?: RegionActionPayload | null,
): SceneMapPlacement | undefined {
  if (!regionAction) return undefined;
  const action = String(regionAction.actionText || "").toLowerCase();
  const center = getRegionCenter(regionAction.selection);
  const placement: SceneMapPlacement = {
    relation: "forward",
    verticalDelta: 0,
    distance: "medium",
    connectionType: "path",
    confidence: 0.35,
  };

  if (/(上|升|爬|登|高处|上层|楼上|顶|up|higher|above|ascend|climb)/i.test(action)) {
    placement.relation = "up";
    placement.verticalDelta = 1;
    placement.connectionType = "vertical";
  } else if (/(下|降|落|地下|下层|楼下|深处|向下|down|lower|below|descend|deeper)/i.test(action)) {
    placement.relation = "down";
    placement.verticalDelta = -1;
    placement.connectionType = "vertical";
  } else if (/(进入|里面|内部|深入|穿过|走进|进到|inward|inside|enter)/i.test(action)) {
    placement.relation = "inward";
    placement.connectionType = "threshold";
  } else if (/(出去|外面|外侧|离开|出来|outward|outside|exit)/i.test(action)) {
    placement.relation = "outward";
    placement.connectionType = "threshold";
  } else if (center.x < 0.38) {
    placement.relation = "left";
  } else if (center.x > 0.62) {
    placement.relation = "right";
  }

  if (/(远处|尽头|深处|far|distant|end of)/i.test(action)) {
    placement.distance = "far";
  } else if (/(附近|旁边|靠近|near|nearby|beside)/i.test(action)) {
    placement.distance = "near";
  }

  if (/(门|门口|入口|出口|gate|door|threshold)/i.test(action)) {
    placement.connectionType = "threshold";
  } else if (/(桥|连桥|bridge)/i.test(action)) {
    placement.connectionType = "bridge";
  } else if (/(传送|裂隙|portal|rift)/i.test(action)) {
    placement.connectionType = "portal";
  } else if (/(通道|走廊|廊|passage|corridor)/i.test(action)) {
    placement.connectionType = "passage";
  }

  return normalizeMapPlacement(placement);
}

export function hasUsablePreloadSelection(
  suggestion: PreloadEntrySuggestion | null | undefined,
): suggestion is PreloadEntrySuggestion {
  const selection = suggestion?.selection;
  return Boolean(
    selection &&
      Number.isFinite(selection.x) &&
      Number.isFinite(selection.y) &&
      Number.isFinite(selection.width) &&
      Number.isFinite(selection.height) &&
      selection.width > 0 &&
      selection.height > 0,
  );
}

export function createAutoPreloadRegionAction(
  imageUrl: string,
  activeImageId: string | null | undefined,
  suggestion: PreloadEntrySuggestion,
): RegionActionPayload {
  const selection = normalizePreloadSelection(suggestion.selection);
  const world = preloadSelectionToWorld(selection);
  const label = suggestion.label?.trim() || "可进入处";
  const actionText =
    suggestion.actionText?.trim() ||
    (label ? `前往${label}` : AUTO_PRELOAD_ACTION_TEXT);
  return {
    actionType: "enter",
    actionText,
    entrySceneMode: "natural_panorama",
    activeImageUrl: imageUrl,
    visibleImageUrl: imageUrl,
    activeImageId: activeImageId || null,
    selection,
    worldPosition: world.position,
    worldBounds: world.bounds,
    viewState: null,
  };
}

export function applyPreloadSuggestionToResolution(
  resolution: ActionResolution,
  suggestion: PreloadEntrySuggestion,
): ActionResolution {
  const additions = [
    suggestion.targetDescription
      ? `Preload target description: ${suggestion.targetDescription}`
      : "",
    suggestion.imagePromptHint
      ? `Visible target continuity hint: ${suggestion.imagePromptHint}`
      : "",
    suggestion.reason ? `Preload target reason: ${suggestion.reason}` : "",
  ].filter(Boolean);
  if (!additions.length) return resolution;

  const imagePrompt = [resolution.imagePrompt || resolution.nextScene.imagePrompt, ...additions]
    .filter(Boolean)
    .join("\n");
  return {
    ...resolution,
    imagePrompt,
    recognizedTarget: suggestion.label || resolution.recognizedTarget,
    nextScene: {
      ...resolution.nextScene,
      imagePrompt,
      imagePrompts: [imagePrompt],
      objects: [
        ...(resolution.nextScene.objects || []),
        {
          id: "auto_preload_target",
          name: suggestion.label || "新地点入口",
          description:
            suggestion.targetDescription ||
            suggestion.reason ||
            "系统提前识别到的可进入位置。",
          state: {
            autoPreload: true,
            confidence: suggestion.confidence,
          },
        },
      ],
    },
  };
}

export function findGraphPosition(
  origin: Pick<SceneMapNode, "x" | "y" | "z" | "floorLabel"> | undefined,
  nodes: SceneMapNode[],
  originConnectionCount = 0,
  placement?: SceneMapPlacement | null,
) {
  const normalizedPlacement = normalizeMapPlacement(placement);
  const start = origin || { x: 0, y: 0, z: 0 };
  const startZ = normalizeMapZ(start);
  const targetZ = startZ + clampMapDelta(normalizedPlacement?.verticalDelta);
  const relation = normalizedPlacement?.relation || "forward";
  const relationAngle: Record<NonNullable<SceneMapPlacement["relation"]>, number> = {
    forward: -Math.PI / 2,
    back: Math.PI / 2,
    left: Math.PI,
    right: 0,
    up: -Math.PI / 2,
    down: Math.PI / 2,
    inward: -Math.PI / 4,
    outward: (Math.PI * 3) / 4,
    adjacent: -Math.PI / 2,
    remote: -Math.PI / 2,
  };
  const distanceRadius =
    normalizedPlacement?.distance === "near"
      ? 1.05
      : normalizedPlacement?.distance === "far"
        ? 2.1
        : 1.45;
  const baseAngle =
    (relationAngle[relation] ?? -Math.PI / 2) +
    (originConnectionCount % 4) * 0.16;
  const baseRadius = distanceRadius + Math.floor(originConnectionCount / 6) * 0.55;

  for (let attempt = 0; attempt < 36; attempt += 1) {
    const angle = baseAngle + attempt * 0.42 * (attempt % 2 === 0 ? 1 : -1);
    const radius = baseRadius + Math.floor(attempt / 9) * 0.55;
    const candidate = {
      x: Number((start.x + Math.cos(angle) * radius).toFixed(2)),
      y: Number((start.y + Math.sin(angle) * radius).toFixed(2)),
      z: targetZ,
      floorLabel: createMapFloorLabel(targetZ, normalizedPlacement?.floorLabel),
    };
    const overlaps = nodes.some((node) => {
      if (normalizeMapZ(node) !== targetZ) return false;
      const dx = node.x - candidate.x;
      const dy = node.y - candidate.y;
      return Math.sqrt(dx * dx + dy * dy) < 0.72;
    });
    if (!overlaps) return candidate;
  }

  return {
    x: Number((start.x + nodes.length * 0.82 + 1).toFixed(2)),
    y: Number((start.y + (nodes.length % 5) * 0.58).toFixed(2)),
    z: targetZ,
    floorLabel: createMapFloorLabel(targetZ, normalizedPlacement?.floorLabel),
  };
}

export function createMapEdge({
  fromSceneId,
  toSceneId,
  label,
  mapPlacement,
  sourceHotspotId,
  targetHotspotId,
}: {
  fromSceneId: string;
  toSceneId: string;
  label?: string;
  mapPlacement?: SceneMapPlacement | null;
  sourceHotspotId?: string;
  targetHotspotId?: string;
}): SceneMapEdge {
  const placement = normalizeMapPlacement(mapPlacement);
  return {
    id: `edge_${fromSceneId}_${toSceneId}_${sourceHotspotId || "scene"}`,
    fromSceneId,
    toSceneId,
    label,
    relation: placement?.relation,
    verticalDelta: placement?.verticalDelta,
    connectionType: placement?.connectionType,
    floorLabel: placement?.floorLabel,
    sourceHotspotId,
    targetHotspotId,
    createdAt: Date.now(),
  };
}
