import { useEffect } from "react";
import type { PanoramaCameraCue, PanoramaPosition, PanoramaViewState } from "../PanoramaViewer";
import type { SceneHotspot } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import { normalizeYaw, clampPitch } from "./panoramaGeometry";
import type { RefObject } from "react";

type Inputs = Pick<GameScreenProps, "settings" | "currentScene"> & {
  sceneDisplayImageUrl: GameScreenProps["currentImageUrl"];
  isCurrentSceneVisualReady: boolean;
  roundVisualKey: string;
  activeImageId: string;
  lastSceneEnterCueRef: RefObject<string | null>;
  backgroundTaskHotspotFocusHoldUntilRef: RefObject<number>;
  sceneHotspots: SceneHotspot[];
  hotspotsById: Map<string, SceneHotspot>;
  readPanoramaPosition: () => PanoramaViewState;
  cueCameraToPosition: (position: PanoramaPosition | null | undefined, type: PanoramaCameraCue["type"], options?: Partial<Omit<PanoramaCameraCue, "type" | "nonce" | "yaw" | "pitch">>) => void;
  suppressed?: boolean;
  isDialogueFocusActiveRef?: RefObject<boolean>;
};

// 普通进场（非主动打招呼/事件寻人时）：只做一次轻柔的「进场环顾」微偏（右偏 ~10°、微低头），
// 不再自动甩头去找出口或无关热点，且仅在真正切换进新场景（currentScene.id 变化）时触发一次。
export function useSceneEntryCamera({
  settings,
  sceneDisplayImageUrl,
  isCurrentSceneVisualReady,
  currentScene,
  lastSceneEnterCueRef,
  backgroundTaskHotspotFocusHoldUntilRef,
  readPanoramaPosition,
  cueCameraToPosition,
  suppressed = false,
  isDialogueFocusActiveRef,
}: Inputs) {
  useEffect(() => {
    if (
      settings.enablePanorama === false ||
      !sceneDisplayImageUrl ||
      !isCurrentSceneVisualReady
    ) {
      return;
    }
    const sceneCueKey = currentScene.id;
    if (lastSceneEnterCueRef.current === sceneCueKey) return;
    if (
      suppressed ||
      isDialogueFocusActiveRef?.current ||
      Date.now() < backgroundTaskHotspotFocusHoldUntilRef.current
    ) {
      lastSceneEnterCueRef.current = sceneCueKey;
      return;
    }
    lastSceneEnterCueRef.current = sceneCueKey;
    const panoramaPosition = readPanoramaPosition();
    const targetPosition = {
      yaw: normalizeYaw(panoramaPosition.yaw + 0.18),
      pitch: clampPitch(panoramaPosition.pitch - 0.015),
    };
    const delay = window.setTimeout(() => {
      if (isDialogueFocusActiveRef?.current) return;
      cueCameraToPosition(targetPosition, "scene-enter", {
        priority: "assist",
        speed: 900,
      });
    }, 180);
    return () => window.clearTimeout(delay);
  }, [
    cueCameraToPosition,
    currentScene.id,
    readPanoramaPosition,
    sceneDisplayImageUrl,
    isCurrentSceneVisualReady,
    settings.enablePanorama,
    suppressed,
  ]);
}
