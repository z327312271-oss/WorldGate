import type { SceneHotspot } from "../types/game";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeYaw(value: number) {
  let normalized = value;
  while (normalized > Math.PI) normalized -= Math.PI * 2;
  while (normalized < -Math.PI) normalized += Math.PI * 2;
  return normalized;
}

function clampPitch(value: number) {
  return Math.max(-Math.PI / 2, Math.min(Math.PI / 2, value));
}

export function getHotspotBoundsWorldPosition(hotspot: SceneHotspot) {
  const bounds = hotspot.bounds;
  if (
    !bounds ||
    !isFiniteNumber(bounds.minYaw) ||
    !isFiniteNumber(bounds.maxYaw) ||
    !isFiniteNumber(bounds.minPitch) ||
    !isFiniteNumber(bounds.maxPitch)
  ) {
    return null;
  }

  let yawDelta = normalizeYaw(bounds.maxYaw) - normalizeYaw(bounds.minYaw);
  if (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  return {
    yaw: normalizeYaw(bounds.minYaw + yawDelta / 2),
    pitch: clampPitch((bounds.minPitch + bounds.maxPitch) / 2),
  };
}

function focalLengthRatio(referenceFov: number, currentFov: number) {
  if (!isFiniteNumber(referenceFov) || !isFiniteNumber(currentFov)) return 1;
  if (referenceFov <= 0 || currentFov <= 0) return 1;
  return Math.tan(referenceFov / 2) / Math.tan(currentFov / 2);
}

export const PANORAMA_MIN_FOV_DEGREES = 38;
export const PANORAMA_MAX_FOV_DEGREES = 96;
export const PANORAMA_DEFAULT_ZOOM_LEVEL = 22;

const panoramaDefaultVerticalFovDegrees =
  PANORAMA_MAX_FOV_DEGREES +
  (PANORAMA_DEFAULT_ZOOM_LEVEL / 100) *
    (PANORAMA_MIN_FOV_DEGREES - PANORAMA_MAX_FOV_DEGREES);

export const PANORAMA_DEFAULT_VERTICAL_FOV =
  (panoramaDefaultVerticalFovDegrees * Math.PI) / 180;

export const PANORAMA_CHARACTER_REFERENCE_FOOTPRINT_HEIGHT = 0.24;
export const PANORAMA_CHARACTER_REFERENCE_VIEWPORT_HEIGHT_RATIO = 0.4;

export function getPanoramaCharacterReferenceHeightPx(viewportHeight: number) {
  const safeViewportHeight = Number.isFinite(viewportHeight) ? viewportHeight : 0;
  return Math.max(
    220,
    Math.min(420, safeViewportHeight * PANORAMA_CHARACTER_REFERENCE_VIEWPORT_HEIGHT_RATIO),
  );
}

export function getPanoramaCharacterFootprintScale(
  hotspot: Pick<SceneHotspot, "height"> | null | undefined,
) {
  const footprintHeight = Number(hotspot?.height);
  if (!Number.isFinite(footprintHeight) || footprintHeight <= 0) return 1;
  return Math.max(
    0.5,
    Math.min(1.12, footprintHeight / PANORAMA_CHARACTER_REFERENCE_FOOTPRINT_HEIGHT),
  );
}

export function getPanoramaOverlayBillboardScale(options: {
  deltaYaw: number;
  deltaPitch?: number;
  verticalFov: number;
}) {
  const angleScale =
    1 /
    Math.max(
      0.25,
      Math.cos(options.deltaYaw) * Math.cos(options.deltaPitch || 0),
    );
  const zoomScale = focalLengthRatio(
    PANORAMA_DEFAULT_VERTICAL_FOV,
    options.verticalFov,
  );
  return angleScale * zoomScale;
}

export function hasHotspotDirectWorldAnchor(hotspot: SceneHotspot) {
  if (isFiniteNumber(hotspot.yaw) && isFiniteNumber(hotspot.pitch)) return true;
  const bounds = hotspot.bounds;
  return Boolean(
    bounds &&
      isFiniteNumber(bounds.minYaw) &&
      isFiniteNumber(bounds.maxYaw) &&
      isFiniteNumber(bounds.minPitch) &&
      isFiniteNumber(bounds.maxPitch),
  );
}

export function hasHotspotSceneWorldAnchor(
  hotspot: SceneHotspot,
  hotspotsById?: ReadonlyMap<string, SceneHotspot>,
  visited = new Set<string>(),
): boolean {
  if (hasHotspotDirectWorldAnchor(hotspot)) return true;
  const linkedId = hotspot.linkedPatchHotspotId;
  if (!linkedId || !hotspotsById || visited.has(linkedId)) return false;
  const linkedHotspot = hotspotsById.get(linkedId);
  if (!linkedHotspot || linkedHotspot.id === hotspot.id) return false;
  visited.add(linkedId);
  return hasHotspotSceneWorldAnchor(linkedHotspot, hotspotsById, visited);
}

export function isCharacterSceneHotspot(hotspot: SceneHotspot) {
  if (hotspot.type === "entrance" || hotspot.type === "return") return false;
  if (hotspot.entityKind && hotspot.entityKind !== "character") return false;
  return (
    hotspot.entityKind === "character" ||
    Boolean(hotspot.characterId || hotspot.characterName) ||
    (hotspot.type === "dialogue" &&
      (hotspot.focusVisualKind === "character" ||
        hotspot.focusDisplayMode === "dialogue-portrait" ||
        hotspot.focusDisplayMode === "dialogue-bust"))
  );
}

export function isAnchoredCharacterSceneHotspot(
  hotspot: SceneHotspot,
  hotspotsById?: ReadonlyMap<string, SceneHotspot>,
) {
  return isCharacterSceneHotspot(hotspot) && hasHotspotSceneWorldAnchor(hotspot, hotspotsById);
}
