// Extracted from ../GameScreen.tsx without behavior changes.
import * as THREE from "three";
import type { PanoramaPosition, PanoramaViewState } from "../PanoramaViewer";
import { getRuntimeRegionFallbackWorldPosition } from "../../lib/runtimeRegionPlan";
import {
  getHotspotBoundsWorldPosition,
  isCharacterSceneHotspot,
} from "../../lib/hotspotAnchors";
import type { SceneHotspot } from "../../types/game";

/** 人物开对话/聚焦时，在人物包围盒 [minPitch, maxPitch] 上从底向上的默认视点比例（对准脸部/视线高度，避免盯向裙摆与地面）。 */
export const CHARACTER_DIALOGUE_FACE_PITCH_RATIO = 0.74;

export type RegionCornerWorld = {
  start?: PanoramaPosition;
  end?: PanoramaPosition;
};

export function getHotspotWorldPosition(
  hotspot: SceneHotspot,
  hotspotsById?: ReadonlyMap<string, SceneHotspot>,
): PanoramaPosition | null {
  const directPosition = getHotspotDirectWorldPosition(hotspot);
  if (directPosition) return directPosition;

  if (hotspot.linkedPatchHotspotId && hotspotsById) {
    const linkedHotspot = hotspotsById.get(hotspot.linkedPatchHotspotId);
    if (linkedHotspot && linkedHotspot.id !== hotspot.id) {
      return getHotspotDirectWorldPosition(linkedHotspot);
    }
  }

  return null;
}

function resolveHotspotPitchBounds(
  hotspot: SceneHotspot,
  hotspotsById?: ReadonlyMap<string, SceneHotspot>,
): { minPitch: number; maxPitch: number } | null {
  const readBounds = (candidate: SceneHotspot | undefined) => {
    const bounds = candidate?.bounds;
    if (
      bounds &&
      typeof bounds.minPitch === "number" &&
      Number.isFinite(bounds.minPitch) &&
      typeof bounds.maxPitch === "number" &&
      Number.isFinite(bounds.maxPitch)
    ) {
      return {
        minPitch: Math.min(bounds.minPitch, bounds.maxPitch),
        maxPitch: Math.max(bounds.minPitch, bounds.maxPitch),
      };
    }
    return null;
  };
  const direct = readBounds(hotspot);
  if (direct) return direct;
  if (hotspot.linkedPatchHotspotId && hotspotsById) {
    const linkedHotspot = hotspotsById.get(hotspot.linkedPatchHotspotId);
    if (linkedHotspot && linkedHotspot.id !== hotspot.id) {
      return readBounds(linkedHotspot);
    }
  }
  return null;
}

/**
 * 镜头自动转向人物（点击人物、主动打招呼、开场/事件聚焦）时的目标视角：
 * - 非人物热点（出口、物品等）原样沿用 `getHotspotWorldPosition`；
 * - 人物热点将仰俯角从整身几何中点上抬至脸部/上身视线高度（包围盒自底向上约 74%）。
 */
export function getHotspotDialogueFocusPosition(
  hotspot: SceneHotspot,
  hotspotsById?: ReadonlyMap<string, SceneHotspot>,
): PanoramaPosition | null {
  const base = getHotspotWorldPosition(hotspot, hotspotsById);
  if (!base) return null;
  if (!isCharacterSceneHotspot(hotspot)) return base;

  const pitchBounds = resolveHotspotPitchBounds(hotspot, hotspotsById);
  if (pitchBounds) {
    const span = pitchBounds.maxPitch - pitchBounds.minPitch;
    if (span > 0.08) {
      return {
        yaw: base.yaw,
        pitch: clampPitch(
          pitchBounds.minPitch + span * CHARACTER_DIALOGUE_FACE_PITCH_RATIO,
        ),
      };
    }
  }

  const rawHeight = Number(hotspot.height);
  if (Number.isFinite(rawHeight) && rawHeight > 0.04 && rawHeight < 0.9) {
    const liftRad = Math.min(
      0.45,
      rawHeight * Math.PI * (CHARACTER_DIALOGUE_FACE_PITCH_RATIO - 0.5),
    );
    return {
      yaw: base.yaw,
      pitch: clampPitch(base.pitch + liftRad),
    };
  }

  return base;
}

export function clampUnit(value: number) {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(0.96, Math.max(0.04, value));
}

export function normalizeYaw(yaw: number) {
  const full = Math.PI * 2;
  return ((yaw % full) + full) % full;
}

export function degreesToRadians(value: number) {
  return (value * Math.PI) / 180;
}

export function radiansToDegrees(value: number) {
  return (value * 180) / Math.PI;
}

export function roundTo(value: number, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function shortestYawDelta(from: number, to: number) {
  let delta = normalizeYaw(to) - normalizeYaw(from);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function clampPitch(pitch: number) {
  return Math.min(Math.PI / 2 - 0.04, Math.max(-Math.PI / 2 + 0.04, pitch));
}

export function deriveWorldBounds(start?: PanoramaPosition, end?: PanoramaPosition) {
  if (!start || !end) return null;
  const centerYaw = normalizeYaw(start.yaw + shortestYawDelta(start.yaw, end.yaw) / 2);
  const halfYaw = Math.max(0.04, Math.abs(shortestYawDelta(centerYaw, start.yaw)));
  return {
    minYaw: centerYaw - halfYaw,
    maxYaw: centerYaw + halfYaw,
    minPitch: Math.min(start.pitch, end.pitch),
    maxPitch: Math.max(start.pitch, end.pitch),
  };
}

export function deriveWorldBoundsFromPoints(points: PanoramaPosition[]) {
  const validPoints = points.filter(
    (point) => Number.isFinite(point.yaw) && Number.isFinite(point.pitch),
  );
  if (validPoints.length < 2) return null;

  const anchorYaw = validPoints[0].yaw;
  const yawOffsets = validPoints.map((point) => shortestYawDelta(anchorYaw, point.yaw));
  const minOffset = Math.min(...yawOffsets);
  const maxOffset = Math.max(...yawOffsets);
  const centerYaw = normalizeYaw(anchorYaw + (minOffset + maxOffset) / 2);
  const halfYaw = Math.max(0.018, (maxOffset - minOffset) / 2);
  const pitches = validPoints.map((point) => point.pitch);
  return {
    minYaw: centerYaw - halfYaw,
    maxYaw: centerYaw + halfYaw,
    minPitch: Math.min(...pitches),
    maxPitch: Math.max(...pitches),
  };
}

export function getHotspotDirectWorldPosition(hotspot: SceneHotspot): PanoramaPosition | null {
  const boundsPosition = getHotspotBoundsWorldPosition(hotspot);
  if ((hotspot.type === "entrance" || hotspot.type === "return") && boundsPosition) {
    return boundsPosition;
  }

  if (typeof hotspot.yaw === "number" && typeof hotspot.pitch === "number") {
    return {
      yaw: normalizeYaw(hotspot.yaw),
      pitch: clampPitch(hotspot.pitch),
    };
  }

  if (boundsPosition) return boundsPosition;

  const runtimeRegionFallback = getRuntimeRegionFallbackWorldPosition(hotspot);
  if (runtimeRegionFallback) return runtimeRegionFallback;

  if (hotspot.type === "entrance" || hotspot.type === "return") {
    const x = Number(hotspot.x);
    const y = Number(hotspot.y);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const isPromotedHomeEntrance =
        hotspot.type === "entrance" &&
        (hotspot.id.startsWith("promoted_home_entry_") ||
          hotspot.createdByAction === "人物升格");
      return {
        yaw: isPromotedHomeEntrance
          ? 0
          : normalizeYaw((Math.min(0.96, Math.max(0.04, x)) - 0.5) * Math.PI * 2),
        pitch: clampPitch(Math.PI / 2 - Math.min(0.96, Math.max(0.04, y)) * Math.PI),
      };
    }
  }

  return null;
}

export function clampHotspotToViewport(next: {
  x: number;
  y: number;
  yaw?: number;
  pitch?: number;
}) {
  const nextX = clampUnit(Math.min(0.96, Math.max(0.04, next.x)));
  const nextY = clampUnit(Math.min(0.96, Math.max(0.04, next.y)));
  const patch: Partial<SceneHotspot> = { x: nextX, y: nextY };

  if (typeof next.yaw === "number" && typeof next.pitch === "number") {
    patch.yaw = normalizeYaw(next.yaw);
    patch.pitch = clampPitch(next.pitch);
  }

  return patch;
}

export function projectHotspotScreenPosition(
  hotspot: SceneHotspot,
  viewportWidth: number,
  viewportHeight: number,
) {
  return {
    visible: true,
    x: hotspot.x * viewportWidth,
    y: hotspot.y * viewportHeight,
  };
}

export function getHotspotScreenPlacement(
  projected: { x: number; y: number },
  viewportWidth: number,
  viewportHeight: number,
) {
  void viewportWidth;
  void viewportHeight;
  return {
    left: projected.x,
    top: projected.y,
    anchorOffsetX: 0,
    anchorOffsetY: 0,
    anchorLength: 25,
    anchorAngle: "-28deg",
    anchorEndAngle: "28deg",
    isShifted: false,
  };
}

export function screenPointToWorld(
  pointX: number,
  pointY: number,
  viewportWidth: number,
  viewportHeight: number,
  viewPosition: PanoramaViewState,
) {
  const horizontalFov = viewPosition.horizontalFov || Math.PI * 0.62;
  const verticalFov =
    viewPosition.verticalFov ||
    horizontalFov * (viewportHeight / Math.max(1, viewportWidth));
  return {
    yaw: normalizeYaw(
      viewPosition.yaw + ((pointX - viewportWidth / 2) / viewportWidth) * horizontalFov,
    ),
    pitch: clampPitch(
      viewPosition.pitch - ((pointY - viewportHeight / 2) / viewportHeight) * verticalFov,
    ),
  };
}

export function projectPanoramaPosition(
  position: PanoramaPosition,
  viewPosition: PanoramaViewState,
  viewportWidth: number,
  viewportHeight: number,
) {
  const horizontalFov = viewPosition.horizontalFov || Math.PI * 0.62;
  const verticalFov =
    viewPosition.verticalFov ||
    horizontalFov * (viewportHeight / Math.max(1, viewportWidth));
  const deltaYaw = shortestYawDelta(viewPosition.yaw, position.yaw);
  const deltaPitch = position.pitch - viewPosition.pitch;
  const visible =
    Math.abs(deltaYaw) <= horizontalFov / 2 &&
    Math.abs(deltaPitch) <= verticalFov / 2;

  return {
    visible,
    x: viewportWidth / 2 + (deltaYaw / horizontalFov) * viewportWidth,
    y: viewportHeight / 2 - (deltaPitch / verticalFov) * viewportHeight,
  };
}

export function sphericalToWorldVector(yaw: number, pitch: number, distance: number) {
  const cosPitch = Math.cos(pitch);
  return new THREE.Vector3(
    Math.sin(yaw) * cosPitch * distance,
    Math.sin(pitch) * distance,
    -Math.cos(yaw) * cosPitch * distance,
  );
}
