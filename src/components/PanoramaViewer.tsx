import { displayedPanorama } from "../lib/panoramaDisplay";
import React, { useCallback, useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import { PanoramaSurface } from "./PanoramaSurface";
import type { Viewer } from "@photo-sphere-viewer/core";
import { InlinePanoramaAdapter } from "../lib/InlinePanoramaAdapter";
import {
  buildPanoramaCharacterMaskTexture,
  loadPanoramaLightingTextureBundle,
  type PanoramaCharacterPatchMaskInput,
  type PanoramaLightingRuntimeStatus,
  type PanoramaLightingTextureBundle,
} from "../lib/panoramaDayNightLighting";
import {
  PANORAMA_DEFAULT_ZOOM_LEVEL,
  PANORAMA_MAX_FOV_DEGREES,
  PANORAMA_MIN_FOV_DEGREES,
} from "../lib/hotspotAnchors";

export type PanoramaPosition = {
  yaw: number;
  pitch: number;
};

export type PanoramaViewState = PanoramaPosition & {
  horizontalFov?: number;
  verticalFov?: number;
};

export type PanoramaClickData = PanoramaPosition & {
  viewerX: number;
  viewerY: number;
  clientX: number;
  clientY: number;
};

export type PanoramaVisualReadyState = {
  resetKey: string;
  src: string;
};

export type PanoramaProjection = {
  project: (position: PanoramaPosition) => {
    visible: boolean;
    x: number;
    y: number;
  } | null;
  screenToWorld: (point: { x: number; y: number }) => PanoramaPosition | null;
  /** Like project, but keeps points slightly off screen; null only for points behind the camera. */
  projectFront?: (position: PanoramaPosition, look?: PanoramaPosition) => { x: number; y: number } | null;
  /** Current look direction and vertical field of view (degrees). */
  view?: () => { yaw: number; pitch: number; vFov: number };
  /** Extra three.js objects drawn with the panorama (character rim light). */
  addObject?: (object: unknown) => void;
  removeObject?: (object: unknown) => void;
  needsUpdate?: () => void;
  afterDraw?: <T>(capture: () => T) => Promise<T>;
};

export type PanoramaCameraCueType =
  | "scene-enter"
  | "hotspot-focus"
  | "dialogue-focus"
  | "event-focus"
  | "pending-hotspot"
  | "travel-focus";

export type PanoramaCameraCue = {
  type: PanoramaCameraCueType;
  yaw?: number;
  pitch?: number;
  speed?: number;
  priority?: "assist" | "critical";
  /** 必须对准目标人物后才结束的锁定镜头转向（开对话前使用，防止误触/换贴片中途打断）。 */
  lockUntilSettled?: boolean;
  /** 跳过补间直接对齐目标角度（关闭镜头动效、减少动态偏好或最终校准兜底时使用）。 */
  instant?: boolean;
  nonce: number;
};

export type PanoramaMotionIntensity = "off" | "subtle" | "standard";

type ViewerProjectionRuntime = Viewer & {
  isPointVisible?: (position: PanoramaPosition) => boolean;
  sphericalCoordsToViewerCoords?: (position: PanoramaPosition) => { x: number; y: number };
  viewerCoordsToSphericalCoords?: (point: { x: number; y: number }) => PanoramaPosition;
  dataHelper?: {
    isPointVisible?: (position: PanoramaPosition) => boolean;
    sphericalCoordsToViewerCoords?: (position: PanoramaPosition) => { x: number; y: number };
    viewerCoordsToSphericalCoords?: (point: { x: number; y: number }) => PanoramaPosition;
  };
};

type ProcessedPanoramaSource = {
  processedSrc: string;
  isFallback: boolean;
};

export type PanoramaDayNightLightingConfig = {
  enabled: boolean;
  totalMinutes: number;
  /** Base /generated-images/... URL of the scene panorama (used even when `src` is a composited blob: URL). */
  sourceImageUrl?: string;
  /** Visible scene-island character patches composited onto `src`, used to keep character normals smooth across background horizons. */
  characterPatches?: PanoramaCharacterPatchMaskInput[];
  /** True for legacy sunny panoramas with baked directional shadows; false for neutral diffuse bases. */
  softenBakedShadows?: boolean;
  onStatusChange?: (status: PanoramaLightingRuntimeStatus) => void;
};

interface PanoramaViewerProps {
  src: string;
  resetKey?: string;
  initialPosition?: PanoramaPosition | null;
  cameraCue?: PanoramaCameraCue | null;
  motionIntensity?: PanoramaMotionIntensity;
  dayNightLighting?: PanoramaDayNightLightingConfig;
  onClick?: () => void;
  onWorldClick?: (data: PanoramaClickData) => void;
  onPositionChange?: (position: PanoramaViewState) => void;
  onProjectionChange?: (projection: PanoramaProjection | null) => void;
  onVisualReady?: (state: PanoramaVisualReadyState) => void;
  onUserInput?: () => void;
  onCameraCueSettled?: (nonce: number, completed: boolean, position?: PanoramaViewState) => void;
  lookMode?: "drag" | "first_person";
  pointerLockBlocked?: boolean;
  resumeNonce?: number;
  activateReticleRef?: React.RefObject<(() => boolean) | null>;
}

type ViewerWithState = Viewer & {
  state?: {
    hFov?: number;
    vFov?: number;
  };
};

type CameraAnimation = {
  cancel: () => void;
  then: (onFulfilled: (complete: boolean) => unknown) => Promise<unknown>;
};

type ActiveCameraAnimation = {
  animation: CameraAnimation;
  cue: PanoramaCameraCue;
  resumingAfterSwap?: boolean;
};

const POSITION_EMIT_INTERVAL_MS = 16;
const RECENT_USER_INPUT_MS = 700;

function normalizeYaw(value: number) {
  const full = Math.PI * 2;
  return ((value % full) + full) % full;
}

function shortestYawDelta(from: number, to: number) {
  let delta = normalizeYaw(to) - normalizeYaw(from);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function clampPitch(value: number) {
  return Math.min(Math.PI / 2 - 0.04, Math.max(-Math.PI / 2 + 0.04, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function readReducedMotionPreference() {
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function degreesToRadians(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value)
    ? (value * Math.PI) / 180
    : undefined;
}

function readViewState(viewer: Viewer): PanoramaViewState {
  const position = viewer.getPosition();
  const viewerState = (viewer as ViewerWithState).state;
  return {
    yaw: position.yaw,
    pitch: position.pitch,
    horizontalFov: degreesToRadians(viewerState?.hFov),
    verticalFov: degreesToRadians(viewerState?.vFov),
  };
}

function readZoomLevel(viewer: Viewer) {
  try {
    return viewer.getZoomLevel();
  } catch {
    return null;
  }
}

function createPanoramaProjection(viewer: Viewer): PanoramaProjection {
  const runtimeViewer = viewer as ViewerProjectionRuntime;
  const helper = runtimeViewer.dataHelper || runtimeViewer;
  return {
    project: (position) => {
      try {
        if (!helper.isPointVisible || !helper.sphericalCoordsToViewerCoords) return null;
        if (!helper.isPointVisible(position)) {
          return {
            visible: false,
            x: 0,
            y: 0,
          };
        }
        const point = helper.sphericalCoordsToViewerCoords(position);
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
          return null;
        }
        return {
          visible: true,
          x: point.x,
          y: point.y,
        };
      } catch (error) {
        console.warn("Panorama projection failed:", error);
        return null;
      }
    },
    projectFront: (position, currentLook) => {
      try {
        if (!helper.sphericalCoordsToViewerCoords) return null;
        const look = currentLook ?? viewer.getPosition();
        const facing = Math.cos(position.pitch) * Math.cos(look.pitch) * Math.cos(position.yaw - look.yaw)
          + Math.sin(position.pitch) * Math.sin(look.pitch);
        if (facing <= 0.17) return null;
        const point = helper.sphericalCoordsToViewerCoords(position);
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
        return point;
      } catch {
        return null;
      }
    },
    view: () => {
      const look = viewer.getPosition();
      return { yaw: look.yaw, pitch: look.pitch, vFov: (viewer as ViewerWithState).state?.vFov || 60 };
    },
    addObject: (object) => (viewer.renderer as unknown as { addObject: (o: unknown) => void }).addObject(object),
    removeObject: (object) => (viewer.renderer as unknown as { removeObject: (o: unknown) => void }).removeObject(object),
    needsUpdate: () => viewer.needsUpdate(),
    // WebGL discards the frame after presentation. Copy it inside the render event.
    afterDraw: <T,>(capture: () => T) => new Promise<T>((resolve, reject) => {
      const events = new AbortController();
      const timeout = window.setTimeout(() => {
        events.abort();
        reject(new Error("全景还没准备好，请稍后再圈选。"));
      }, 1800);
      viewer.addEventListener("render", () => {
        clearTimeout(timeout);
        try { resolve(capture()); } catch (error) { reject(error); }
      }, { once: true, signal: events.signal });
      viewer.needsUpdate();
    }),
    screenToWorld: (point) => {
      try {
        if (!helper.viewerCoordsToSphericalCoords) return null;
        const position = helper.viewerCoordsToSphericalCoords(point);
        return {
          yaw: position.yaw,
          pitch: position.pitch,
        };
      } catch (error) {
        console.warn("Panorama coordinate conversion failed:", error);
        return null;
      }
    },
  };
}

function InitialPanoramaWaiting() {
  return (
    <div
      className="absolute inset-0 bg-neutral-950"
      aria-hidden="true"
    >
    </div>
  );
}

function processPanoramaSource(src: string): Promise<{
  processedSrc: string;
  isFallback: boolean;
}> {
  const maxSize = 4096;
  const png = displayedPanorama(src);
  if (png && png.width <= maxSize && png.height <= maxSize) {
    return Promise.resolve({ processedSrc: src, isFallback: false });
  }
  const isFallback = src.includes("image/svg+xml") || src.includes("fallback");
  if (isFallback) {
    return Promise.resolve({ processedSrc: src, isFallback: true });
  }

  // File URLs are already consumable by Photo Sphere Viewer. Loading them here
  // first would decode a large panorama once for this check, then decode it
  // again inside the renderer. Keep the safeguard for ephemeral image data.
  if (!src.startsWith("data:") && !src.startsWith("blob:")) {
    return Promise.resolve({ processedSrc: src, isFallback: false });
  }

  return new Promise((resolve) => {
    const img = new Image();

    img.onload = () => {
      try {
        if (img.width <= maxSize && img.height <= maxSize) {
          resolve({ processedSrc: src, isFallback: false });
          return;
        }

        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxSize / img.width, maxSize / img.height);
        const targetWidth = Math.max(1, Math.round(img.width * scale));
        const targetHeight = Math.max(1, Math.round(img.height * scale));

        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({ processedSrc: src, isFallback: false });
          return;
        }

        ctx.drawImage(
          img,
          0,
          0,
          img.width,
          img.height,
          0,
          0,
          targetWidth,
          targetHeight,
        );

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve({ processedSrc: src, isFallback: false });
              return;
            }
            resolve({
              processedSrc: URL.createObjectURL(blob),
              isFallback: false,
            });
          },
          "image/jpeg",
          0.9,
        );
      } catch (error) {
        console.error("Canvas processing error:", error);
        resolve({ processedSrc: src, isFallback: false });
      }
    };

    img.onerror = () => {
      resolve({ processedSrc: src, isFallback: false });
    };

    img.src = src;
  });
}

export const PanoramaViewer: React.FC<PanoramaViewerProps> = ({
  src,
  resetKey = "",
  initialPosition = null,
  cameraCue = null,
  motionIntensity = "standard",
  dayNightLighting,
  onClick,
  onWorldClick,
  onPositionChange,
  onProjectionChange,
  onVisualReady,
  onUserInput,
  onCameraCueSettled,
  lookMode = "drag",
  pointerLockBlocked = false,
  activateReticleRef,
  resumeNonce = 0,
}) => {
  const [processedSrc, setProcessedSrc] = useState("");
  const [viewerInitialSrc, setViewerInitialSrc] = useState("");
  const [viewerEpoch, setViewerEpoch] = useState(0);
  const [viewError] = useState(false);
  const [isFallbackView, setIsFallbackView] = useState(false);
  const previousBlobUrlRef = useRef<string | null>(null);
  const panoramaProcessingCacheRef = useRef(new Map<string, Promise<ProcessedPanoramaSource>>());
  const viewerInitialSrcRef = useRef("");
  const viewerRef = useRef<Viewer | null>(null);
  const resumeViewRef = useRef<{ position: PanoramaViewState; zoom: number | null } | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const pendingPositionRef = useRef<PanoramaViewState | null>(null);
  const positionFrameRef = useRef<number | null>(null);
  const positionTimeoutRef = useRef<number | null>(null);
  const lastPositionEmitTimeRef = useRef(0);
  const lastCameraCueNonceRef = useRef<number | null>(null);
  const cameraAnimationRef = useRef<ActiveCameraAnimation | null>(null);
  const pendingCameraCueRef = useRef<PanoramaCameraCue | null>(null);
  const lastUserInputTimeRef = useRef(0);
  const lastAppliedResetKeyRef = useRef<string | null>(null);
  const lastVisualReadyKeyRef = useRef("");
  const cancelVisualReadyRef = useRef<(() => void) | null>(null);
  const reducedMotionRef = useRef(readReducedMotionPreference());
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [pointerLockSupported, setPointerLockSupported] = useState(true);
  const playerReleasedPointerRef = useRef(false);
  const programmaticUnlockRef = useRef(false);
  const firstPersonMotionRef = useRef({ yaw: 0, pitch: 0, frame: 0 });
  const userInputRef = useRef(onUserInput);
  userInputRef.current = onUserInput;
  const cameraCueSettledRef = useRef(onCameraCueSettled);
  cameraCueSettledRef.current = onCameraCueSettled;
  const [lightingBundle, setLightingBundle] = useState<PanoramaLightingTextureBundle | null>(null);
  const [characterMask, setCharacterMask] = useState<{ key: string; texture: THREE.Texture } | null>(null);
  const lightingBlendRef = useRef(0);
  const lightingBlendRafRef = useRef<number | null>(null);
  const lastLightingBundleUrlRef = useRef("");
  const lightingStatusCallbackRef = useRef(dayNightLighting?.onStatusChange);
  lightingStatusCallbackRef.current = dayNightLighting?.onStatusChange;

  const lightingEnabled = Boolean(dayNightLighting?.enabled);
  const lightingMinutes = Number.isFinite(dayNightLighting?.totalMinutes)
    ? Number(dayNightLighting!.totalMinutes)
    : 10 * 60;
  const lightingSourceUrl = String(dayNightLighting?.sourceImageUrl || src || "").trim();
  const lightingSoftenBaked = dayNightLighting?.softenBakedShadows !== false;
  const lightingCharacterPatches = dayNightLighting?.characterPatches;
  const maskKey = lightingEnabled && lightingSourceUrl && lightingCharacterPatches?.length
    ? JSON.stringify([lightingSourceUrl, lightingCharacterPatches.map((patch) => {
        const { x, y, width, height, wraps } = patch.patchTextureRect;
        return [patch.id, patch.patchImageUrl, patch.patchSilhouetteUrl, x, y, width, height, !!wraps];
      })])
    : "";
  const charMaskTex = characterMask?.key === maskKey ? characterMask.texture : null;

  const pushLightingToViewer = useCallback(
    (viewer: Viewer | null, blendOverride?: number) => {
      if (!viewer) return;
      const adapter = (viewer as unknown as { adapter?: InlinePanoramaAdapter }).adapter;
      if (!adapter || typeof adapter.applyLightingState !== "function") return;
      const activeBundle =
        lightingEnabled &&
        lightingBundle &&
        lightingBundle.sourceImageUrl === lightingSourceUrl
          ? lightingBundle
          : null;
      const blend = blendOverride ?? (activeBundle ? lightingBlendRef.current : 0);
      adapter.applyLightingState({
        enabled: Boolean(activeBundle),
        totalMinutes: lightingMinutes,
        blend,
        softenBakedShadows: lightingSoftenBaked,
        bundle: activeBundle,
        charMaskTex,
      });
      viewer.needsUpdate();
    },
    [charMaskTex, lightingBundle, lightingEnabled, lightingMinutes, lightingSoftenBaked, lightingSourceUrl],
  );

  // A scene can finish decoding after its lighting or character patches changed.
  const currentLighting = useRef(pushLightingToViewer);
  currentLighting.current = pushLightingToViewer;

  // Build compact character silhouette mask texture when scene-island character patches are visible.
  useEffect(() => {
    setCharacterMask(null);
    if (!maskKey || !lightingCharacterPatches) return;
    const controller = new AbortController();
    let texture: THREE.Texture | null = null;
    void buildPanoramaCharacterMaskTexture(lightingSourceUrl, lightingCharacterPatches, controller.signal)
      .then((tex) => {
        if (!tex) return;
        if (controller.signal.aborted) return tex.dispose();
        texture = tex;
        setCharacterMask({ key: maskKey, texture: tex });
      })
      .catch((error) => {
        if (!controller.signal.aborted) console.warn("全景人物光照遮罩不可用", error);
      });
    return () => {
      controller.abort();
      texture?.dispose();
    };
  }, [maskKey]);

  // Fetch & cache local pure-CPU 3D normal/sky/depth bundle only when dynamic lighting is enabled.
  useEffect(() => {
    if (!lightingEnabled) {
      lightingStatusCallbackRef.current?.({ phase: "off" });
      return;
    }
    if (!lightingSourceUrl.startsWith("/generated-images/")) {
      setLightingBundle(null);
      lightingStatusCallbackRef.current?.({ phase: "unavailable" });
      return;
    }
    let cancelled = false;
    lightingStatusCallbackRef.current?.({ phase: "loading" });
    const adapter = viewerRef.current?.adapter as InlinePanoramaAdapter | undefined;
    const prepared = adapter?.prepareLighting?.();
    void loadPanoramaLightingTextureBundle(lightingSourceUrl).then(async (bundle) => {
      if (cancelled) return;
      if (!bundle) {
        setLightingBundle(null);
        lightingStatusCallbackRef.current?.({ phase: "unavailable" });
        return;
      }
      await (prepared ?? (viewerRef.current?.adapter as InlinePanoramaAdapter | undefined)?.prepareLighting?.());
      if (cancelled) return;
      setLightingBundle(bundle);
      lightingStatusCallbackRef.current?.({
        phase: "ready",
        underRoof: bundle.underRoof,
        skyRatio: bundle.skyRatio,
        cached: bundle.cached,
        seconds: bundle.seconds,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [lightingEnabled, lightingSourceUrl]);

  // Smoothly ramp lighting blend 0 -> 1 when a new 3D map bundle becomes active; update immediately on time scrub.
  useEffect(() => {
    if (lightingBlendRafRef.current !== null) {
      window.cancelAnimationFrame(lightingBlendRafRef.current);
      lightingBlendRafRef.current = null;
    }
    const viewer = viewerRef.current;
    const activeBundle =
      lightingEnabled &&
      lightingBundle &&
      lightingBundle.sourceImageUrl === lightingSourceUrl
        ? lightingBundle
        : null;

    if (!activeBundle) {
      lightingBlendRef.current = 0;
      lastLightingBundleUrlRef.current = "";
      pushLightingToViewer(viewer, 0);
      return;
    }

    const isFreshBundle = lastLightingBundleUrlRef.current !== activeBundle.sourceImageUrl;
    lastLightingBundleUrlRef.current = activeBundle.sourceImageUrl;

    if (!isFreshBundle || lightingBlendRef.current >= 0.99 || reducedMotionRef.current) {
      lightingBlendRef.current = 1;
      pushLightingToViewer(viewer, 1);
      return;
    }

    const start = window.performance.now();
    const durationMs = 280;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = t * t * (3 - 2 * t);
      lightingBlendRef.current = eased;
      pushLightingToViewer(viewerRef.current, eased);
      if (t < 1) {
        lightingBlendRafRef.current = window.requestAnimationFrame(step);
      } else {
        lightingBlendRafRef.current = null;
      }
    };
    lightingBlendRafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (lightingBlendRafRef.current !== null) {
        window.cancelAnimationFrame(lightingBlendRafRef.current);
        lightingBlendRafRef.current = null;
      }
    };
  }, [lightingBundle, lightingEnabled, lightingMinutes, lightingSoftenBaked, lightingSourceUrl, pushLightingToViewer]);

  useEffect(() => {
    const surface = surfaceRef.current;
    setPointerLockSupported(Boolean(surface && typeof surface.requestPointerLock === "function"));
  }, [lookMode]);

  const requestFirstPersonLock = useCallback(() => {
    if (lookMode !== "first_person" || pointerLockBlocked) return;
    const surface = surfaceRef.current;
    if (!surface || document.pointerLockElement === surface) return;
    playerReleasedPointerRef.current = false;
    try {
      const request = surface.requestPointerLock?.();
      if (request && "catch" in request) void request.catch(() => undefined);
    } catch {
      // Pointer Lock requires a browser-approved user gesture.
    }
  }, [lookMode, pointerLockBlocked]);

  useEffect(() => {
    const handlePointerLockChange = () => {
      const locked = document.pointerLockElement === surfaceRef.current;
      setPointerLocked(locked);
      if (!locked && !programmaticUnlockRef.current && lookMode === "first_person") {
        playerReleasedPointerRef.current = true;
      }
      programmaticUnlockRef.current = false;
    };
    document.addEventListener("pointerlockchange", handlePointerLockChange);
    return () => document.removeEventListener("pointerlockchange", handlePointerLockChange);
  }, [lookMode]);

  useEffect(() => {
    const surface = surfaceRef.current;
    if (lookMode !== "first_person" || pointerLockBlocked) {
      if (document.pointerLockElement === surface) {
        programmaticUnlockRef.current = true;
        document.exitPointerLock?.();
      }
      if (lookMode !== "first_person") playerReleasedPointerRef.current = false;
      return;
    }
    if (!playerReleasedPointerRef.current) requestFirstPersonLock();
  }, [lookMode, pointerLockBlocked, requestFirstPersonLock]);

  useEffect(() => {
    if (!pointerLocked) return;
    const motion = firstPersonMotionRef.current;
    const renderMotion = () => {
      motion.frame = 0;
      const viewer = viewerRef.current;
      if (!viewer) return;
      const yawStep = Math.max(-0.24, Math.min(0.24, motion.yaw));
      const pitchStep = Math.max(-0.18, Math.min(0.18, motion.pitch));
      motion.yaw -= yawStep;
      motion.pitch -= pitchStep;
      const current = viewer.getPosition();
      viewer.rotate({
        yaw: current.yaw + yawStep,
        pitch: Math.max(-Math.PI / 2, Math.min(Math.PI / 2, current.pitch - pitchStep)),
      });
      if (Math.abs(motion.yaw) > 0.0001 || Math.abs(motion.pitch) > 0.0001) {
        motion.frame = window.requestAnimationFrame(renderMotion);
      }
    };
    const handleMouseMove = (event: MouseEvent) => {
      if (
        cameraAnimationRef.current?.cue.lockUntilSettled ||
        pendingCameraCueRef.current?.lockUntilSettled
      ) {
        return;
      }
      markUserInput();
      const movementX = Math.max(-120, Math.min(120, event.movementX));
      const movementY = Math.max(-100, Math.min(100, event.movementY));
      motion.yaw += movementX * 0.0022;
      motion.pitch += movementY * 0.0018;
      if (!motion.frame) motion.frame = window.requestAnimationFrame(renderMotion);
    };
    document.addEventListener("mousemove", handleMouseMove);
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      if (motion.frame) window.cancelAnimationFrame(motion.frame);
      motion.yaw = 0;
      motion.pitch = 0;
      motion.frame = 0;
    };
  }, [pointerLocked]);
  const cancelPendingVisualReady = useCallback(() => {
    cancelVisualReadyRef.current?.();
    cancelVisualReadyRef.current = null;
  }, []);

  const scheduleVisualReady = useCallback((readySrc = src) => {
    const readyKey = `${resetKey}::${readySrc}`;
    if (lastVisualReadyKeyRef.current === readyKey) return;

    cancelPendingVisualReady();
    let firstFrame = 0;
    let secondFrame = 0;
    let cancelled = false;

    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        if (cancelled) return;
        lastVisualReadyKeyRef.current = readyKey;
        cancelVisualReadyRef.current = null;
        onVisualReady?.({ resetKey, src: readySrc });
      });
    });

    cancelVisualReadyRef.current = () => {
      cancelled = true;
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [cancelPendingVisualReady, onVisualReady, resetKey, src]);

  const scheduleVisualReadyAfterRender = useCallback((viewer: Viewer, readySrc = src) => {
    cancelPendingVisualReady();
    let cancelled = false;
    const handleRender = () => {
      if (cancelled) return;
      viewer.removeEventListener("render", handleRender);
      scheduleVisualReady(readySrc);
    };
    viewer.addEventListener("render", handleRender, { once: true });
    viewer.needsUpdate();
    cancelVisualReadyRef.current = () => {
      cancelled = true;
      viewer.removeEventListener("render", handleRender);
    };
  }, [cancelPendingVisualReady, scheduleVisualReady, src]);

  const restoreZoomLevel = (viewer: Viewer, zoom: number | undefined) => {
    if (!isFiniteNumber(zoom)) return false;
    viewer.zoom(Math.max(0, Math.min(100, zoom)));
    emitPosition(readViewState(viewer), true);
    onProjectionChange?.(createPanoramaProjection(viewer));
    return true;
  };

  const cancelCameraAnimation = (options?: {
    onlyIfUnlocked?: boolean;
    preserveLockedForSwap?: boolean;
  }) => {
    const currentAnimation = cameraAnimationRef.current;
    if (currentAnimation) {
      if (options?.onlyIfUnlocked && currentAnimation.cue.lockUntilSettled) {
        return;
      }
      if (options?.preserveLockedForSwap && currentAnimation.cue.lockUntilSettled) {
        currentAnimation.resumingAfterSwap = true;
        pendingCameraCueRef.current = currentAnimation.cue;
      }
      currentAnimation.animation.cancel();
      cameraAnimationRef.current = null;
    }
    if (!options?.onlyIfUnlocked && !options?.preserveLockedForSwap && pendingCameraCueRef.current) {
      const stale = pendingCameraCueRef.current;
      pendingCameraCueRef.current = null;
      const activeViewer = viewerRef.current;
      cameraCueSettledRef.current?.(
        stale.nonce,
        false,
        activeViewer ? readViewState(activeViewer) : undefined,
      );
    }
  };

  const markUserInput = (options?: { allowCancelLocked?: boolean }) => {
    lastUserInputTimeRef.current = window.performance.now();
    userInputRef.current?.();
    cancelCameraAnimation({ onlyIfUnlocked: !options?.allowCancelLocked });
  };

  const animateCamera = (cue: PanoramaCameraCue) => {
    const hasPosition = isFiniteNumber(cue.yaw) || isFiniteNumber(cue.pitch);
    if (!hasPosition) {
      cameraCueSettledRef.current?.(cue.nonce, false);
      return false;
    }
    const viewer = viewerRef.current;
    if (!viewer) {
      if (cue.lockUntilSettled) {
        if (pendingCameraCueRef.current && pendingCameraCueRef.current.nonce !== cue.nonce) {
          cameraCueSettledRef.current?.(pendingCameraCueRef.current.nonce, false);
        }
        pendingCameraCueRef.current = cue;
        return true;
      }
      cameraCueSettledRef.current?.(cue.nonce, false);
      return false;
    }
    if (pendingCameraCueRef.current?.nonce === cue.nonce) {
      pendingCameraCueRef.current = null;
    }
    const isLockedCue = Boolean(cue.lockUntilSettled);
    const isCriticalCue = cue.priority === "critical" || isLockedCue;

    const currentBefore = viewer.getPosition();
    const fullTargetYaw = isFiniteNumber(cue.yaw) ? normalizeYaw(cue.yaw) : currentBefore.yaw;
    const fullTargetPitch = isFiniteNumber(cue.pitch) ? clampPitch(cue.pitch) : currentBefore.pitch;

    if (motionIntensity === "off" || reducedMotionRef.current || cue.instant) {
      const shouldSnap =
        isLockedCue ||
        Boolean(cue.instant) ||
        (reducedMotionRef.current && isCriticalCue);
      if (!shouldSnap) {
        cameraCueSettledRef.current?.(cue.nonce, false, readViewState(viewer));
        return false;
      }
      cancelCameraAnimation();
      viewer.rotate({
        yaw: fullTargetYaw,
        pitch: fullTargetPitch,
      });
      viewer.needsUpdate();
      const snappedPos = readViewState(viewer);
      emitPosition(snappedPos, true);
      onProjectionChange?.(createPanoramaProjection(viewer));
      cameraCueSettledRef.current?.(cue.nonce, true, snappedPos);
      return true;
    }

    const now = window.performance.now();
    if (
      !isCriticalCue &&
      now - lastUserInputTimeRef.current < RECENT_USER_INPUT_MS
    ) {
      cameraCueSettledRef.current?.(cue.nonce, false, readViewState(viewer));
      return false;
    }

    cancelCameraAnimation();
    const current = viewer.getPosition();
    const assistFactor = isCriticalCue ? 1 : motionIntensity === "subtle" ? 0.68 : 1;
    const deltaYaw = isFiniteNumber(cue.yaw)
      ? shortestYawDelta(current.yaw, cue.yaw) * assistFactor
      : 0;
    const deltaPitch = isFiniteNumber(cue.pitch)
      ? (cue.pitch - current.pitch) * assistFactor
      : 0;
    const targetYaw = normalizeYaw(current.yaw + deltaYaw);
    const targetPitch = clampPitch(current.pitch + deltaPitch);
    if (Math.abs(deltaYaw) < 0.025 && Math.abs(deltaPitch) < 0.025) {
      if (isLockedCue) {
        viewer.rotate({ yaw: targetYaw, pitch: targetPitch });
        viewer.needsUpdate();
      }
      const alignedPos = readViewState(viewer);
      emitPosition(alignedPos, true);
      onProjectionChange?.(createPanoramaProjection(viewer));
      cameraCueSettledRef.current?.(cue.nonce, true, alignedPos);
      return true;
    }
    const speed = cue.speed ??
      (cue.type === "travel-focus"
        ? 300
        : cue.type === "scene-enter"
          ? 760
          : cue.type === "hotspot-focus"
            ? 420
            : 540);
    const animation = viewer.animate({
      yaw: targetYaw,
      pitch: targetPitch,
      speed,
      easing: "inOutSine",
    });
    if (!animation) {
      cameraCueSettledRef.current?.(cue.nonce, false, readViewState(viewer));
      return false;
    }
    const activeAnimation: ActiveCameraAnimation = { animation, cue };
    cameraAnimationRef.current = activeAnimation;
    activeAnimation.animation.then((complete) => {
      if (cameraAnimationRef.current === activeAnimation) {
        cameraAnimationRef.current = null;
      }
      if (activeAnimation.resumingAfterSwap) {
        return;
      }
      const activeViewer = viewerRef.current;
      const finalPos = activeViewer ? readViewState(activeViewer) : undefined;
      if (activeViewer && finalPos) {
        emitPosition(finalPos, true);
        onProjectionChange?.(createPanoramaProjection(activeViewer));
      }
      cameraCueSettledRef.current?.(cue.nonce, Boolean(complete), finalPos);
    });
    return true;
  };

  const emitProjection = (viewer: Viewer | null) => {
    viewerRef.current = viewer;
    onProjectionChange?.(viewer ? createPanoramaProjection(viewer) : null);
  };

  const flushPosition = () => {
    if (positionFrameRef.current !== null) return;
    positionFrameRef.current = window.requestAnimationFrame(() => {
      positionFrameRef.current = null;
      const nextPosition = pendingPositionRef.current;
      pendingPositionRef.current = null;
      if (nextPosition) {
        lastPositionEmitTimeRef.current = window.performance.now();
        onPositionChange?.(nextPosition);
      }
    });
  };

  const emitPosition = (position: PanoramaViewState, immediate = false) => {
    pendingPositionRef.current = position;
    const now = window.performance.now();
    const elapsed = now - lastPositionEmitTimeRef.current;

    if (immediate || elapsed >= POSITION_EMIT_INTERVAL_MS) {
      if (positionTimeoutRef.current !== null) {
        window.clearTimeout(positionTimeoutRef.current);
        positionTimeoutRef.current = null;
      }
      flushPosition();
      return;
    }

    if (positionTimeoutRef.current !== null) return;
    positionTimeoutRef.current = window.setTimeout(() => {
      positionTimeoutRef.current = null;
      flushPosition();
    }, Math.max(8, POSITION_EMIT_INTERVAL_MS - elapsed));
  };

  const remountViewerAfterResume = useCallback(() => {
    if (!processedSrc || isFallbackView) return;
    const viewer = viewerRef.current;
    try {
      resumeViewRef.current = viewer
        ? { position: readViewState(viewer), zoom: readZoomLevel(viewer) }
        : null;
    } catch {
      resumeViewRef.current = null;
    }
    cancelCameraAnimation();
    viewerInitialSrcRef.current = processedSrc;
    setViewerInitialSrc(processedSrc);
    setViewerEpoch((value) => value + 1);
  }, [isFallbackView, processedSrc]);

  useEffect(() => {
    setIsFallbackView(false);
    cancelCameraAnimation();
    lastVisualReadyKeyRef.current = "";
    cancelPendingVisualReady();
    if (!processedSrc) emitProjection(null);
  }, [resetKey]);

  useEffect(() => {
    reducedMotionRef.current = readReducedMotionPreference();
    if (motionIntensity === "off" || reducedMotionRef.current) {
      cancelCameraAnimation({ onlyIfUnlocked: true });
    }
  }, [motionIntensity]);

  useEffect(() => {
    if (!cameraCue || lastCameraCueNonceRef.current === cameraCue.nonce) return;
    lastCameraCueNonceRef.current = cameraCue.nonce;
    void animateCamera(cameraCue);
  }, [cameraCue]);

  useEffect(() => {
    if (!src) {
      return;
    }

    let cancelled = false;

    let processing = panoramaProcessingCacheRef.current.get(src);
    if (!processing) {
      processing = processPanoramaSource(src);
      // Keep only the current in-flight conversion. A composite can be a
      // multi-megabyte data URL and a previous object URL may be revoked.
      panoramaProcessingCacheRef.current.clear();
      panoramaProcessingCacheRef.current.set(src, processing);
    }

    processing.then((result) => {
      if (cancelled) {
        if (panoramaProcessingCacheRef.current.get(src) !== processing &&
            result.processedSrc !== src && result.processedSrc.startsWith("blob:")) {
          URL.revokeObjectURL(result.processedSrc);
        }
        return;
      }
      const previousBlobUrl = previousBlobUrlRef.current;

      // Only an oversized image converted in this viewer belongs to us.
      // In particular, remounting a viewer must not revoke the scene's PNG.
      previousBlobUrlRef.current = result.processedSrc !== src ? result.processedSrc : null;
      if (previousBlobUrl && previousBlobUrl !== result.processedSrc) {
        window.setTimeout(() => URL.revokeObjectURL(previousBlobUrl), 8000);
      }
      const applyProcessedSource = async () => {
        if (result.isFallback || !viewerInitialSrcRef.current || !viewerRef.current) {
          if (!result.isFallback && viewerInitialSrcRef.current !== result.processedSrc) {
            // A second scene can finish before the first viewer reaches onReady.
            // Never mount or keep waiting on the now retired initial object URL.
            if (viewerInitialSrcRef.current) setViewerEpoch(epoch => epoch + 1);
            viewerInitialSrcRef.current = result.processedSrc;
            setViewerInitialSrc(result.processedSrc);
          }
          setProcessedSrc(result.processedSrc);
          setIsFallbackView(result.isFallback);
          if (result.isFallback) {
            scheduleVisualReady(src);
          }
          return;
        }

        setIsFallbackView(false);
        const viewer = viewerRef.current;
        const preservedPosition = viewer ? readViewState(viewer) : null;
        const preservedZoom = viewer ? readZoomLevel(viewer) : null;
        // 同场景内仅更新人物场景岛贴片（如对话上台隐藏 / 结束对话回归）时，使用 WebGL 柔和叠化而非单帧硬切。
        const sameSceneCrossfade = Boolean(
          resetKey &&
            lastAppliedResetKeyRef.current === resetKey &&
            !reducedMotionRef.current,
        );
        if (sameSceneCrossfade && cameraAnimationRef.current?.cue.lockUntilSettled) {
          cancelCameraAnimation({ preserveLockedForSwap: true });
        }
        try {
          await viewer?.setPanorama(result.processedSrc, {
            showLoader: false,
            transition: sameSceneCrossfade
              ? { effect: "fade", speed: 360, rotation: false }
              : false,
          });
        } catch (error) {
          console.warn("Panorama transition failed, keeping previous frame:", error);
        }
        if (cancelled || viewerRef.current !== viewer) return;
        lastAppliedResetKeyRef.current = resetKey;
        const resumedLockedCue =
          sameSceneCrossfade && pendingCameraCueRef.current?.lockUntilSettled
            ? pendingCameraCueRef.current
            : null;
        if (resumedLockedCue) {
          pendingCameraCueRef.current = null;
        }
        if (!sameSceneCrossfade) {
          if (viewerRef.current && preservedZoom !== null) {
            restoreZoomLevel(viewerRef.current, preservedZoom);
          }
          const restoredPosition = initialPosition || preservedPosition;
          if (viewerRef.current && restoredPosition) {
            viewerRef.current.rotate({
              yaw: restoredPosition.yaw,
              pitch: restoredPosition.pitch,
            });
            viewerRef.current.needsUpdate();
            emitPosition(readViewState(viewerRef.current), true);
          }
        } else if (
          viewerRef.current &&
          initialPosition &&
          !resumedLockedCue &&
          !cameraAnimationRef.current
        ) {
          viewerRef.current.rotate({
            yaw: initialPosition.yaw,
            pitch: initialPosition.pitch,
          });
          viewerRef.current.needsUpdate();
          emitPosition(readViewState(viewerRef.current), true);
        }
        setProcessedSrc(result.processedSrc);
        emitProjection(viewerRef.current);
        currentLighting.current(viewerRef.current);
        if (resumedLockedCue && viewerRef.current) {
          void animateCamera(resumedLockedCue);
        }
        if (viewerRef.current) scheduleVisualReadyAfterRender(viewerRef.current, src);
      };

      void applyProcessedSource();
    });

    return () => {
      cancelled = true;
    };
  }, [src]);

  const resumeViewer = useCallback(() => {
    if (!processedSrc || isFallbackView) return;
    const viewer = viewerRef.current;
    const canvas = surfaceRef.current?.querySelector("canvas.psv-canvas");
    if (viewer && canvas instanceof HTMLCanvasElement && canvas.width && canvas.height) {
      try {
        const gl = canvas.getContext("webgl2");
        if (gl && !gl.isContextLost()) {
          currentLighting.current(viewer);
          viewer.needsUpdate();
          return;
        }
      } catch {
        // A detached or unusable renderer still needs the full recovery path.
      }
    }
    remountViewerAfterResume();
  }, [isFallbackView, processedSrc, remountViewerAfterResume]);

  useEffect(() => {
    if (!processedSrc || isFallbackView) return;
    const scheduleResume = () => {
      if (document.visibilityState === "hidden") return;
      if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = window.setTimeout(() => {
        resumeTimerRef.current = null;
        if (!document.hidden) resumeViewer();
      }, 120);
    };
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      scheduleResume();
    };
    const surface = surfaceRef.current;
    window.addEventListener("pageshow", scheduleResume);
    document.addEventListener("visibilitychange", scheduleResume);
    surface?.addEventListener("webglcontextlost", handleContextLost, true);
    return () => {
      window.removeEventListener("pageshow", scheduleResume);
      document.removeEventListener("visibilitychange", scheduleResume);
      surface?.removeEventListener("webglcontextlost", handleContextLost, true);
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
    };
  }, [isFallbackView, processedSrc, resumeViewer]);

  const lastResumeNonceRef = useRef(resumeNonce);
  useEffect(() => {
    if (resumeNonce === lastResumeNonceRef.current) return;
    lastResumeNonceRef.current = resumeNonce;
    resumeViewer();
  }, [resumeViewer, resumeNonce]);

  useEffect(() => {
    return () => {
      if (positionFrameRef.current !== null) {
        window.cancelAnimationFrame(positionFrameRef.current);
        positionFrameRef.current = null;
      }
      if (positionTimeoutRef.current !== null) {
        window.clearTimeout(positionTimeoutRef.current);
        positionTimeoutRef.current = null;
      }
      cancelCameraAnimation();
      cancelPendingVisualReady();
      panoramaProcessingCacheRef.current.clear();
      if (previousBlobUrlRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(previousBlobUrlRef.current);
      }
    };
  }, []);

  return (
    <div
      ref={surfaceRef}
      className="wg-scene-surface absolute inset-0 select-none bg-neutral-950 flex items-center justify-center overflow-hidden"
      onPointerDownCapture={(event) => {
        markUserInput();
        if (lookMode !== "first_person" || pointerLockBlocked) return;

        if (document.pointerLockElement === event.currentTarget) {
          // Locked events target this wrapper, not the figure or doorway under the reticle.
          event.preventDefault();
          event.stopPropagation();
          if (event.button === 0 && !activateReticleRef?.current?.()) document.exitPointerLock?.();
          return;
        }
        if (event.button !== 0) return;

        const target = event.target as HTMLElement;
        if (!target.closest("button, input, textarea, select, [role='button'], [data-testid='scene-hotspot-button']")) {
          requestFirstPersonLock();
        }
      }}
      onWheel={() => markUserInput()}
      onTouchStart={() => markUserInput()}
    >
      {lookMode === "first_person" && pointerLocked && <span className="wg-first-person-reticle" aria-hidden="true" />}
      {lookMode === "first_person" && !pointerLockSupported && (
        <div className="wg-first-person-unsupported" role="status">
          当前浏览器不支持第一人称鼠标锁定，请使用 Chrome 或 Edge 体验。
        </div>
      )}
      {!processedSrc ? (
        <InitialPanoramaWaiting />
      ) : isFallbackView || viewError ? (
        <div
          className="wg-scene-visual-stage w-full h-full flex flex-col items-center justify-center p-4 bg-black/80"
          onClick={onClick}
        >
          <img
            key={processedSrc}
            src={processedSrc}
            alt="Fallback/Error"
            className="max-w-full max-h-full object-contain cursor-pointer opacity-70 hover:opacity-100 transition-opacity animate-in fade-in duration-700"
            draggable={false}
          />
          <div
            className="wg-play-cue absolute bottom-10 z-50 text-[11px] text-white/50 cursor-pointer"
            onClick={onClick}
          >
            点击继续
          </div>
        </div>
      ) : (
        <div
          key={viewerEpoch}
          className="absolute inset-0 opacity-100 transition-opacity duration-300"
        >
          <PanoramaSurface
            src={viewerInitialSrc || processedSrc}
            minFov={PANORAMA_MIN_FOV_DEGREES}
            maxFov={PANORAMA_MAX_FOV_DEGREES}
            defaultYaw={initialPosition?.yaw}
            defaultPitch={initialPosition?.pitch}
            defaultZoomLvl={PANORAMA_DEFAULT_ZOOM_LEVEL}
            onDispose={(viewer) => {
              if (viewerRef.current === viewer) viewerRef.current = null;
            }}
            onClick={(data) => {
              onWorldClick?.({
                yaw: data.yaw,
                pitch: data.pitch,
                viewerX: data.viewerX,
                viewerY: data.viewerY,
                clientX: data.clientX,
                clientY: data.clientY,
              });
              onClick?.();
            }}
            onPositionChange={(pitch: number, yaw: number) => {
              const viewerState = viewerRef.current
                ? readViewState(viewerRef.current)
                : { yaw, pitch };
              emitPosition(viewerState);
            }}
            onZoomChange={() => {
              if (viewerRef.current) {
                emitPosition(readViewState(viewerRef.current), true);
                // The projection reads the live camera. FOV changes already
                // notify the layers subscribed to the panorama view.
              }
            }}
            onReady={(viewer: Viewer) => {
              lastAppliedResetKeyRef.current = resetKey;
              emitProjection(viewer);
              pushLightingToViewer(viewer);
              const resumeView = resumeViewRef.current;
              resumeViewRef.current = null;
              const flushPendingCue = () => {
                if (viewerRef.current !== viewer) return;
                const queued = pendingCameraCueRef.current;
                if (!queued) return;
                pendingCameraCueRef.current = null;
                void animateCamera(queued);
              };
              if (initialPosition) {
                window.requestAnimationFrame(() => {
                  window.requestAnimationFrame(() => {
                    if (viewerRef.current !== viewer) return;
                    viewer.rotate({
                      yaw: normalizeYaw(initialPosition.yaw),
                      pitch: clampPitch(initialPosition.pitch),
                    });
                    viewer.needsUpdate();
                    emitPosition(readViewState(viewer), true);
                    flushPendingCue();
                  });
                });
              } else if (resumeView) {
                viewer.rotate({
                  yaw: resumeView.position.yaw,
                  pitch: resumeView.position.pitch,
                });
                if (resumeView.zoom !== null) {
                  restoreZoomLevel(viewer, resumeView.zoom);
                } else {
                  emitPosition(readViewState(viewer), true);
                }
                viewer.needsUpdate();
                flushPendingCue();
              } else {
                emitPosition(readViewState(viewer), true);
                flushPendingCue();
              }
              scheduleVisualReadyAfterRender(viewer, src);
              console.log("Panorama ready");
            }}
          />
        </div>
      )}
    </div>
  );
};
