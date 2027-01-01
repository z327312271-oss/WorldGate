import { type Dispatch, type PointerEvent, type SetStateAction } from "react";
import type { PanoramaProjection } from "../PanoramaViewer";
import type { SceneHotspot } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import { normalizeYaw, clampPitch, clampHotspotToViewport } from "./panoramaGeometry";
import type { RefObject } from "react";

type Inputs = Pick<GameScreenProps, "updateHotspot" | "currentScene"> & {
  isCreatorMode: boolean;
  editingHotspotId: string | null;
  hotspotDragRef: RefObject<{
    pointerId: number;
    hotspotId: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    originYaw?: number;
    originPitch?: number;
    startedAt: number;
    moved: boolean;
  } | null>;
  setHotspotDragId: Dispatch<SetStateAction<string | null>>;
  setHoveredHotspotId: Dispatch<SetStateAction<string | null>>;
  sceneViewportRef: RefObject<HTMLDivElement | null>;
  panoramaProjection: PanoramaProjection | null;
  activateRenderedHotspot: (hotspot: SceneHotspot) => void;
};

export function useHotspotPointerHandlers({ isCreatorMode, editingHotspotId, hotspotDragRef, setHotspotDragId, setHoveredHotspotId, sceneViewportRef, panoramaProjection, updateHotspot, currentScene, activateRenderedHotspot }: Inputs) {
  const handleHotspotPointerDown = (
    event: PointerEvent<HTMLButtonElement>,
    hotspot: SceneHotspot,
  ) => {
    if (!isCreatorMode) {
      event.stopPropagation();
      return;
    }
    if (event.button !== 0 || editingHotspotId === hotspot.id) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    hotspotDragRef.current = {
      pointerId: event.pointerId,
      hotspotId: hotspot.id,
      startX: event.clientX,
      startY: event.clientY,
      originX: hotspot.x,
      originY: hotspot.y,
      originYaw: hotspot.yaw,
      originPitch: hotspot.pitch,
      startedAt: Date.now(),
      moved: false,
    };
    setHotspotDragId(hotspot.id);
  };

  const handleHotspotPointerMove = (
    event: PointerEvent<HTMLButtonElement>,
    hotspot: SceneHotspot,
  ) => {
    setHoveredHotspotId((current) => (current === hotspot.id ? current : hotspot.id));

    const drag = hotspotDragRef.current;
    const viewport = sceneViewportRef.current;
    if (
      !drag ||
      drag.pointerId !== event.pointerId ||
      drag.hotspotId !== hotspot.id ||
      !viewport
    ) {
      return;
    }

    const bounds = viewport.getBoundingClientRect();
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    event.stopPropagation();
    event.preventDefault();
    if (!drag.moved && Math.hypot(dx, dy) < 10) {
      return;
    }
    drag.moved = true;

    const projectedWorld = panoramaProjection?.screenToWorld({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    });
    const nextScreen = clampHotspotToViewport({
      x: drag.originX + dx / Math.max(1, bounds.width),
      y: drag.originY + dy / Math.max(1, bounds.height),
      yaw:
        projectedWorld?.yaw ??
        (typeof drag.originYaw === "number"
          ? normalizeYaw(drag.originYaw + (dx / Math.max(1, bounds.width)) * Math.PI * 0.62)
          : undefined),
      pitch:
        projectedWorld?.pitch ??
        (typeof drag.originPitch === "number"
          ? clampPitch(drag.originPitch - (dy / Math.max(1, bounds.height)) * Math.PI * 0.36)
          : undefined),
    });
    updateHotspot(currentScene.id, hotspot.id, nextScreen);
  };

  const handleHotspotPointerUp = (
    event: PointerEvent<HTMLButtonElement>,
    hotspot: SceneHotspot,
  ) => {
    const drag = hotspotDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || drag.hotspotId !== hotspot.id) return;
    event.stopPropagation();
    const moved = drag.moved;
    hotspotDragRef.current = null;
    setHotspotDragId(null);
    if (moved) return;
    if (editingHotspotId === hotspot.id) return;
    activateRenderedHotspot(hotspot);
  };

  const handleGameSurfacePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (document.pointerLockElement && event.currentTarget.contains(document.pointerLockElement)) return;
    const target = event.target;
    if (target instanceof Element && target.closest(".wg-hotspot-button")) return;
    setHoveredHotspotId((current) => (current ? null : current));
  };

  return { handleHotspotPointerDown, handleHotspotPointerMove, handleHotspotPointerUp, handleGameSurfacePointerMove };
}
