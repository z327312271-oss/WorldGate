import { dialoguePanorama } from "../../lib/dialogueActions";
import { useRef } from "react";
import { lassoInterior, outlineBounds, sampleOutline } from "../../lib/regionLasso";
import { type Dispatch, type PointerEvent, type SetStateAction } from "react";
import type { PanoramaProjection, PanoramaViewState } from "../PanoramaViewer";
import { isRuntimeRegionBoundaryScene } from "../../lib/runtimeRegionPlan";
import { playUiSound } from "../../lib/uiFeedback";
import type { RegionSelection } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import { RegionCornerWorld, deriveWorldBounds, deriveWorldBoundsFromPoints, screenPointToWorld } from "./panoramaGeometry";
import { SelectionRect, RegionDraft, normalizeRect, captureRegionImages, captureRegionFromViewport } from "./regionCapture";
import { RegionIntentMode } from "./regionPresentation";
import type { RefObject } from "react";
import type { IllustratedRegionMapTile } from "../../types/game";

type Inputs = Pick<GameScreenProps, "currentScene" | "isGenerating" | "currentImageUrl"> & {
  photo?: { src: string; attach: (images: [string, string]) => void };
  tool: "rect" | "lasso";
  setRegionSelectMode: Dispatch<SetStateAction<boolean>>;
  setRegionDragRect: Dispatch<SetStateAction<SelectionRect | null>>;
  setSelectedRegionIntent: Dispatch<SetStateAction<RegionIntentMode | null>>;
  setRegionIntentPulse: Dispatch<SetStateAction<RegionIntentMode | null>>;
  setRuntimeRegionTargetGrid: Dispatch<SetStateAction<{
    gridX: number;
    gridY: number;
  } | null>>;
  regionDragRef: RefObject<{
    pointerId: number;
    startX: number;
    startY: number;
    points?: { x: number; y: number }[];
  } | null>;
  setRegionDraft: Dispatch<SetStateAction<RegionDraft | null>>;
  setRegionInput: Dispatch<SetStateAction<string>>;
  setRegionCaptureError: Dispatch<SetStateAction<string | null>>;
  setStreamCollapsed: Dispatch<SetStateAction<boolean>>;
  setRuntimeRegionExpansionMode: Dispatch<SetStateAction<"normal" | "adjacent" | "child">>;
  currentSceneMapTile: IllustratedRegionMapTile | null;
  regionWorldRef: RefObject<RegionCornerWorld>;
  sceneViewportRef: RefObject<HTMLDivElement | null>;
  panoramaProjection: PanoramaProjection | null;
  readPanoramaPosition: () => PanoramaViewState;
};

export function useRegionSelectionActions({ photo, tool, setRegionSelectMode, setRegionDragRect, setSelectedRegionIntent, setRegionIntentPulse, setRuntimeRegionTargetGrid, regionDragRef, setRegionDraft, setRegionInput, setRegionCaptureError, setStreamCollapsed, setRuntimeRegionExpansionMode, currentScene, currentSceneMapTile, regionWorldRef, sceneViewportRef, isGenerating, panoramaProjection, readPanoramaPosition, currentImageUrl }: Inputs) {
  const revision = useRef(0);
  const clearDrawing = () => {
    revision.current++;
    regionDragRef.current = null;
    setRegionDragRect(null);
    setRegionDraft(null);
    setRegionCaptureError(null);
  };
  const stopRegionSelection = () => {
    revision.current++;
    setRegionSelectMode(false);
    setRegionDragRect(null);
    setSelectedRegionIntent(null);
    setRegionIntentPulse(null);
    setRuntimeRegionTargetGrid(null);
    regionDragRef.current = null;
  };

  const cancelRegionSelection = () => {
    stopRegionSelection();
    setRegionDraft(null);
    setRegionInput("");
    setRegionCaptureError(null);
    setStreamCollapsed(false);
  };

  const startRegionSelection = () => {
    setRegionDraft(null);
    setRegionInput("");
    setSelectedRegionIntent(null);
    setRegionCaptureError(null);
    setRegionIntentPulse(null);
    setRuntimeRegionExpansionMode(
      isRuntimeRegionBoundaryScene(currentScene) && currentSceneMapTile ? "adjacent" : "normal",
    );
    setRuntimeRegionTargetGrid(null);
    setRegionSelectMode(true);
    setStreamCollapsed(true);
    regionWorldRef.current = {};
  };

  const handleRegionPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const element = sceneViewportRef.current;
    if (!element || isGenerating || event.button !== 0 || !event.isPrimary || regionDragRef.current) return;
    revision.current++;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const bounds = element.getBoundingClientRect();
    const startX = event.clientX - bounds.left;
    const startY = event.clientY - bounds.top;
    regionDragRef.current = { pointerId: event.pointerId, startX, startY,
      points: tool === "lasso" ? [{ x: startX, y: startY }] : undefined };
    regionWorldRef.current = {
      start:
        panoramaProjection?.screenToWorld({ x: startX, y: startY }) ||
        screenPointToWorld(startX, startY, bounds.width, bounds.height, readPanoramaPosition()),
    };
    setRegionDraft(null);
    setRegionCaptureError(null);
    setRegionDragRect({ x: startX, y: startY, width: 0, height: 0 });
  };

  const handleRegionPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = regionDragRef.current;
    const element = sceneViewportRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !element) return;
    event.stopPropagation();
    event.preventDefault();
    const bounds = element.getBoundingClientRect();
    const endX = Math.min(bounds.width, Math.max(0, event.clientX - bounds.left));
    const endY = Math.min(bounds.height, Math.max(0, event.clientY - bounds.top));
    if (drag.points) {
      const last = drag.points[drag.points.length - 1];
      if (Math.hypot(last.x - endX, last.y - endY) < 2) return;
      drag.points.push({ x: endX, y: endY });
      setRegionDragRect(outlineBounds(drag.points.slice()));
    } else setRegionDragRect(normalizeRect(drag.startX, drag.startY, endX, endY));
  };

  const handleRegionPointerEnd = async (event: PointerEvent<HTMLDivElement>) => {
    const drag = regionDragRef.current;
    const element = sceneViewportRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !element) return;
    event.stopPropagation();
    event.preventDefault();
    regionDragRef.current = null;
    const bounds = element.getBoundingClientRect();
    const endX = Math.min(bounds.width, Math.max(0, event.clientX - bounds.left));
    const endY = Math.min(bounds.height, Math.max(0, event.clientY - bounds.top));
    const request = revision.current;
    drag.points?.push({ x: endX, y: endY });
    const rect = drag.points ? outlineBounds(drag.points) : normalizeRect(drag.startX, drag.startY, endX, endY);
    const endWorld =
      panoramaProjection?.screenToWorld({ x: endX, y: endY }) ||
      screenPointToWorld(endX, endY, bounds.width, bounds.height, readPanoramaPosition());
    regionWorldRef.current = {
      ...regionWorldRef.current,
      end: endWorld,
    };

    const minRegionSize = Math.max(16, Math.min(28, Math.min(bounds.width, bounds.height) * 0.06));
    const anchor = rect.outline ? lassoInterior(rect.outline, rect, minRegionSize ** 2 / 4)
      : { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    if (!anchor || rect.width < minRegionSize || rect.height < minRegionSize) {
      playUiSound("error");
      setRegionDragRect(null);
      setRegionCaptureError(rect.outline ? "请沿目标轮廓圈出一块区域。" : "框选区域太小，请重新拖拽。");
      return;
    }

    setRegionDragRect(rect);
    const selection: RegionSelection = {
      x: Number((rect.x / bounds.width).toFixed(4)),
      y: Number((rect.y / bounds.height).toFixed(4)),
      width: Number((rect.width / bounds.width).toFixed(4)),
      height: Number((rect.height / bounds.height).toFixed(4)),
      viewportWidth: Math.round(bounds.width),
      viewportHeight: Math.round(bounds.height),
    };
    const toWorld = (point: { x: number; y: number }) =>
      panoramaProjection?.screenToWorld(point) ||
      screenPointToWorld(point.x, point.y, bounds.width, bounds.height, readPanoramaPosition());
    const worldOutline = rect.outline ? sampleOutline(rect.outline).map(toWorld) : undefined;
    const regionWorldPoints = worldOutline || [
      toWorld({ x: rect.x, y: rect.y }),
      toWorld({ x: rect.x + rect.width, y: rect.y }),
      toWorld({ x: rect.x, y: rect.y + rect.height }),
      toWorld({ x: rect.x + rect.width, y: rect.y + rect.height }),
    ];
    const worldBounds =
      deriveWorldBoundsFromPoints(regionWorldPoints) ||
      deriveWorldBounds(regionWorldRef.current.start, regionWorldRef.current.end);
    const worldPosition = toWorld(anchor);
    try {
      const capture = () => request === revision.current ? captureRegionFromViewport(element, rect, !!photo) : null;
      const projected = panoramaProjection?.afterDraw && element.querySelector('canvas.psv-canvas');
      const frame = projected ? await panoramaProjection!.afterDraw!(capture) : capture();
      if (request !== revision.current) return;
      if (photo) {
        // A fallback crop from equirectangular pixels would show the wrong direction.
        if (!frame?.regionImage || frame.regionImage.length > 3_000_000) throw new Error("画面尚未就绪，请重新框选。");
        const panorama = await dialoguePanorama(photo.src);
        if (request !== revision.current) return;
        clearDrawing();
        photo.attach([frame.regionImage, panorama]);
        playUiSound("select");
        return;
      }
      if (!frame && projected && rect.outline) throw new Error("全景尚未就绪，请重新圈选。");
      const captured = frame || await captureRegionImages(currentImageUrl, rect, bounds);
      if (request !== revision.current) return;
      if (!captured.regionImage && rect.outline) throw new Error("未能截取选区，请重新圈选。");
      setRegionDraft({
        selection,
        rect,
        worldOutline,
        regionImage: captured.regionImage,
        fullImage: captured.fullImage,
        markedImage: captured.markedImage,
        regionImageSize: captured.regionImageSize,
        worldPosition,
        worldBounds,
      });
      setSelectedRegionIntent(null);
      setRegionCaptureError(null);
      playUiSound("select");
    } catch (error) {
      if (request !== revision.current) return;
      if (photo || rect.outline) {
        clearDrawing();
        setRegionCaptureError("未能截取当前画面，请重新圈选。");
        return;
      }
      setRegionDraft({
        selection,
        rect,
        regionImage: null,
        fullImage: currentImageUrl || null,
        markedImage: null,
        regionImageSize: null,
        worldPosition,
        worldBounds,
      });
      setSelectedRegionIntent(null);
      setRegionCaptureError(
        (error as Error).message || "当前画面无法裁剪，将发送框选坐标给模型。",
      );
      playUiSound("error");
    }
  };

  const cancelDrawing = (event: PointerEvent<HTMLDivElement>) => {
    if (regionDragRef.current?.pointerId === event.pointerId) clearDrawing();
  };
  return { clearDrawing, cancelDrawing, stopRegionSelection, cancelRegionSelection, startRegionSelection, handleRegionPointerDown, handleRegionPointerMove, handleRegionPointerEnd };
}
