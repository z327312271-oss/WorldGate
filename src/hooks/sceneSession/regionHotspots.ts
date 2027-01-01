import type {
  ActionResolution,
  BackgroundGenerationTaskKind,
  CharacterStateCandidate,
  CharacterStatePackageResult,
  DialogueHotspotPayload,
  ProviderRequestTrace,
  RegionActionPayload,
  SceneHotspot,
  SceneSnapshot,
  VisualGenerationMode,
} from "../../types/game";
import { getProviderRequestTrace } from "../../lib/api";
import { getOwnedImageVariants, getUsableImageVariants } from "./imageVariants";
import { clampUnit, getRegionCenter } from "./mapCoordinates";

export function getHotspotLabel(regionAction: RegionActionPayload) {
  const text = regionAction.actionText.trim();
  if ((regionAction.actionType === "observe" || regionAction.actionType === "inspect") && /^(观察|查看细节)$/.test(text)) {
    return "互动";
  }
  if (regionAction.actionType === "alter" && /^(改变此处|改变)$/.test(text)) return "改变";
  if (regionAction.actionType === "enter" && /^(进入|前往这里)$/.test(text)) return "前往";
  if (text) return text;
  if (regionAction.actionType === "enter") return "前往";
  if (regionAction.actionType === "alter") return "改变";
  return "互动";
}

export function createNavigationHotspotLabel(scene?: Pick<SceneSnapshot, "title" | "subtitle" | "locationKey"> | null) {
  const rawName = scene?.title?.trim() || scene?.subtitle?.trim() || scene?.locationKey?.trim() || "新地点";
  const name = rawName.replace(/^前往\s*/, "").slice(0, 30) || "新地点";
  return `前往 ${name}`;
}

export function createHotspotId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createBackgroundTaskId(prefix: string) {
  return `task_${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function mergeProviderRequestTraces(
  current: ProviderRequestTrace[],
  ...results: unknown[]
): ProviderRequestTrace[] {
  const traces = new Map(current.map((trace) => [trace.id, trace]));
  for (const result of results) {
    for (const trace of getProviderRequestTrace(result)) traces.set(trace.id, trace);
  }
  return [...traces.values()].sort((a, b) => a.queueStartedAt - b.queueStartedAt);
}

export function getRegionBackgroundTaskKind(
  actionType: RegionActionPayload["actionType"],
): BackgroundGenerationTaskKind {
  if (actionType === "enter") return "enter_scene";
  if (actionType === "alter") return "visual_patch";
  return "region_note";
}

export function getRegionBackgroundTaskLabel(regionAction: RegionActionPayload) {
  const label = getHotspotLabel(regionAction).replace(/^前往\s*/, "").trim();
  if (label) return label.slice(0, 30);
  if (regionAction.actionType === "enter") return "新地点";
  if (regionAction.actionType === "alter") return "局部变化";
  return "互动记录";
}

export function getRegionEntrySceneMode(regionAction: RegionActionPayload): VisualGenerationMode {
  if (regionAction.actionType === "enter") return "natural_panorama";
  return regionAction.entrySceneMode === "state_package" ? "state_package" : "natural_panorama";
}

export function getSceneGenerationModeLabel(mode: VisualGenerationMode) {
  return mode === "state_package" ? "互动内容" : "新画面";
}

export function getNextSceneVersionName(scene: SceneSnapshot) {
  const baseTitle = scene.title?.trim() || scene.state?.location?.trim() || "场景";
  const ownedVersions = getOwnedImageVariants(scene).filter(
    (image) => !image.sourceImageId && !image.patchOfHotspotId,
  );
  const nextIndex = Math.max(1, ownedVersions.length + 1);
  return `${baseTitle} ${nextIndex}`;
}

export function createSelectionFromTextureRect(
  rect: CharacterStateCandidate["rect"],
  baseWidth: number,
  baseHeight: number,
): DialogueHotspotPayload["selection"] {
  const width = Math.max(0.035, Math.min(0.3, rect.width / Math.max(1, baseWidth)));
  const height = Math.max(0.055, Math.min(0.42, rect.height / Math.max(1, baseHeight)));
  return {
    x: Math.max(0, Math.min(1 - width, rect.x / Math.max(1, baseWidth))),
    y: Math.max(0, Math.min(1 - height, rect.y / Math.max(1, baseHeight))),
    width,
    height,
    viewportWidth: baseWidth,
    viewportHeight: baseHeight,
  };
}

export function applyReturnHotspotPlacement(
  hotspot: SceneHotspot,
  placement: NonNullable<CharacterStatePackageResult["returnHotspotPlacement"]>,
): SceneHotspot {
  const nextX = clampUnit(Number(placement.x));
  const nextY = clampUnit(Number(placement.y));
  const nextWidth =
    typeof placement.width === "number" && Number.isFinite(placement.width)
      ? clampUnit(placement.width)
      : hotspot.width;
  const nextHeight =
    typeof placement.height === "number" && Number.isFinite(placement.height)
      ? clampUnit(placement.height)
      : hotspot.height;
  return {
    ...hotspot,
    x: nextX,
    y: nextY,
    yaw:
      typeof placement.yaw === "number" && Number.isFinite(placement.yaw)
        ? placement.yaw
        : hotspot.yaw,
    pitch:
      typeof placement.pitch === "number" && Number.isFinite(placement.pitch)
        ? placement.pitch
        : hotspot.pitch,
    width: nextWidth,
    height: nextHeight,
    bounds: placement.bounds || hotspot.bounds,
  };
}

export function shouldApplyReturnHotspotPlacement(
  hotspot: SceneHotspot,
  placement?: CharacterStatePackageResult["returnHotspotPlacement"],
) {
  if (!placement || hotspot.type !== "return") return false;
  if (!placement.targetSceneId) return true;
  return hotspot.targetSceneId === placement.targetSceneId;
}

export function textureRectToWorldPosition(
  rect: CharacterStateCandidate["rect"],
  baseWidth: number,
  baseHeight: number,
) {
  const centerX = ((rect.x + rect.width / 2) % baseWidth + baseWidth) % baseWidth;
  const centerY = Math.max(0, Math.min(baseHeight, rect.y + rect.height / 2));
  return {
    yaw: ((centerX / Math.max(1, baseWidth)) - 0.5) * Math.PI * 2,
    pitch: Math.PI / 2 - (centerY / Math.max(1, baseHeight)) * Math.PI,
  };
}

export function textureRectToWorldBounds(
  rect: CharacterStateCandidate["rect"],
  baseWidth: number,
  baseHeight: number,
) {
  const minX = ((rect.x % baseWidth) + baseWidth) % baseWidth;
  const maxX = ((rect.x + rect.width) % baseWidth + baseWidth) % baseWidth;
  const topY = Math.max(0, Math.min(baseHeight, rect.y));
  const bottomY = Math.max(0, Math.min(baseHeight, rect.y + rect.height));
  return {
    minYaw: (minX / Math.max(1, baseWidth) - 0.5) * Math.PI * 2,
    maxYaw: (maxX / Math.max(1, baseWidth) - 0.5) * Math.PI * 2,
    minPitch: Math.PI / 2 - (bottomY / Math.max(1, baseHeight)) * Math.PI,
    maxPitch: Math.PI / 2 - (topY / Math.max(1, baseHeight)) * Math.PI,
  };
}

export function getBaseSceneImage(scene: SceneSnapshot, preferredImageId?: string | null) {
  const variants = getUsableImageVariants(scene);
  const preferred = preferredImageId
    ? variants.find((image) => image.id === preferredImageId)
    : null;
  return preferred || variants[variants.length - 1] || null;
}

export function createRegionHotspot({
  sceneId,
  regionAction,
  resolution,
  targetScene,
}: {
  sceneId: string;
  regionAction: RegionActionPayload;
  resolution: ActionResolution;
  targetScene?: SceneSnapshot | null;
}): SceneHotspot {
  const center = getRegionCenter(regionAction.selection);
  const type: SceneHotspot["type"] =
    resolution.interactionType === "visual_patch"
      ? "visual_patch"
      : resolution.needsNewImage
        ? "entrance"
        : "note";

  return {
    id: createHotspotId(
      type === "entrance" ? "entrance" : type === "visual_patch" ? "patch" : "note",
    ),
    type,
    label:
      type === "entrance"
        ? createNavigationHotspotLabel(targetScene || resolution.nextScene)
        : getHotspotLabel(regionAction),
    x: center.x,
    y: center.y,
    yaw: regionAction.worldPosition?.yaw,
    pitch: regionAction.worldPosition?.pitch,
    width: center.width,
    height: center.height,
    bounds: {
      minX: clampUnit(regionAction.selection.x),
      maxX: clampUnit(regionAction.selection.x + regionAction.selection.width),
      minY: clampUnit(regionAction.selection.y),
      maxY: clampUnit(regionAction.selection.y + regionAction.selection.height),
      ...(regionAction.worldBounds || {}),
    },
    content: resolution.nextScene.narrativeText || resolution.resultText,
    targetSceneId: type === "entrance" ? targetScene?.id || resolution.nextScene.id : undefined,
    targetLocationKey: type === "entrance" ? targetScene?.locationKey || resolution.nextScene.locationKey : undefined,
    sourceSceneId: sceneId,
    createdByAction: regionAction.actionText,
    createdAt: Date.now(),
    focusReferenceImageUrl: regionAction.regionImage || undefined,
    focusReferenceImageSize: regionAction.regionImageSize || undefined,
    focusVisualKind: type === "entrance" ? undefined : "object",
    focusDisplayMode: type === "entrance" ? undefined : "inspect-object",
    expandedByDefault: type === "note",
  };
}

export function createPendingRegionHotspot({
  sceneId,
  regionAction,
  type,
  message,
}: {
  sceneId: string;
  regionAction: RegionActionPayload;
  type: SceneHotspot["type"];
  message: string;
}): SceneHotspot {
  const center = getRegionCenter(regionAction.selection);
  const label = getRegionBackgroundTaskLabel(regionAction);
  return {
    id: createHotspotId(type === "entrance" ? "entrance" : type === "visual_patch" ? "patch" : "note"),
    type,
    label: type === "entrance" ? `前往 ${label || "新地点"}` : label,
    x: center.x,
    y: center.y,
    yaw: regionAction.worldPosition?.yaw,
    pitch: regionAction.worldPosition?.pitch,
    width: center.width,
    height: center.height,
    bounds: {
      minX: clampUnit(regionAction.selection.x),
      maxX: clampUnit(regionAction.selection.x + regionAction.selection.width),
      minY: clampUnit(regionAction.selection.y),
      maxY: clampUnit(regionAction.selection.y + regionAction.selection.height),
      ...(regionAction.worldBounds || {}),
    },
    content: message,
    sourceSceneId: sceneId,
    createdByAction: regionAction.actionText,
    createdAt: Date.now(),
    generationStatus: "generating",
    generationMessage: message,
    retryRuntimeRegionOptions: regionAction.runtimeRegionOptions,
    expandedByDefault: false,
    baseImageId: regionAction.activeImageId || undefined,
    patchVisible: type === "visual_patch" ? false : undefined,
    focusReferenceImageUrl: regionAction.regionImage || undefined,
    focusReferenceImageSize: regionAction.regionImageSize || undefined,
    focusVisualKind: "object",
    focusDisplayMode: "inspect-object",
  };
}

export function mergeHotspotsById(scene: SceneSnapshot, hotspotsToMerge: SceneHotspot[]) {
  if (!hotspotsToMerge.length) return scene;
  const existingIds = new Set((scene.hotspots || []).map((hotspot) => hotspot.id));
  const missingHotspots = hotspotsToMerge.filter((hotspot) => !existingIds.has(hotspot.id));
  if (!missingHotspots.length) return scene;
  return {
    ...scene,
    hotspots: [...(scene.hotspots || []), ...missingHotspots],
  };
}

export function upsertHotspotById(scene: SceneSnapshot, hotspotToUpsert: SceneHotspot) {
  const hotspots = scene.hotspots || [];
  if (!hotspots.some((hotspot) => hotspot.id === hotspotToUpsert.id)) {
    return {
      ...scene,
      hotspots: [...hotspots, hotspotToUpsert],
    };
  }
  return {
    ...scene,
    hotspots: hotspots.map((hotspot) =>
      hotspot.id === hotspotToUpsert.id ? hotspotToUpsert : hotspot,
    ),
  };
}

export function patchHotspotById(
  scene: SceneSnapshot,
  hotspotId: string,
  patch: Partial<SceneHotspot>,
) {
  return {
    ...scene,
    hotspots: (scene.hotspots || []).map((hotspot) =>
      hotspot.id === hotspotId ? { ...hotspot, ...patch } : hotspot,
    ),
  };
}

export function normalizeHotspotPickupPatchForSceneWriteback(
  patch: Partial<SceneHotspot> | null | undefined,
  fallback?: Pick<
    SceneHotspot,
    | "objectClass"
    | "pickupMode"
    | "pickupItemId"
    | "pickupItemName"
    | "pickupRemoveHotspot"
  > | null,
): Partial<SceneHotspot> {
  if (!patch) return {};
  const next: Partial<SceneHotspot> = { ...patch };
  const pickupMode = next.pickupMode ?? fallback?.pickupMode;
  const pickupItemId = next.pickupItemId ?? fallback?.pickupItemId;
  const pickupItemName = next.pickupItemName ?? fallback?.pickupItemName;
  const pickupRemoveHotspot = next.pickupRemoveHotspot ?? fallback?.pickupRemoveHotspot;
  if (
    pickupMode === "allowed" &&
    (pickupItemId || pickupItemName) &&
    pickupRemoveHotspot !== false
  ) {
    next.objectClass = "independent";
  }
  return next;
}

export function createReturnHotspot({
  sourceScene,
  targetScene,
  actionText,
  pairedHotspotId,
}: {
  sourceScene: SceneSnapshot;
  targetScene: SceneSnapshot;
  actionText: string;
  pairedHotspotId: string;
}): SceneHotspot {
  const sourceTitle = sourceScene.title?.trim() || "来处";

  return {
    id: createHotspotId("return"),
    type: "return",
    label: createNavigationHotspotLabel(sourceScene),
    x: 0.18,
    y: 0.52,
    yaw: 0,
    pitch: 0,
    content: `前往${sourceTitle}。`,
    targetSceneId: sourceScene.id,
    targetLocationKey: sourceScene.locationKey,
    sourceSceneId: targetScene.id,
    pairedHotspotId,
    createdByAction: actionText,
    createdAt: Date.now(),
  };
}
