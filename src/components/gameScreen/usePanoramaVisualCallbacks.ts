import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { PanoramaCameraCue, PanoramaVisualReadyState } from "../PanoramaViewer";
import type { SceneHotspot } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import type { RefObject } from "react";

type Inputs = Pick<GameScreenProps, "currentScene"> & {
  roundVisualKey: string;
  sceneDisplayImageUrl: GameScreenProps["currentImageUrl"];
  isCurrentSceneDisplaySource: boolean;
  setReadySceneVisualKey: Dispatch<SetStateAction<string | null>>;
  currentSceneVisualKey: string;
  setRenderedSceneVisualKey: Dispatch<SetStateAction<string | null>>;
  recordingFocusHotspotId: string;
  sceneHotspots: SceneHotspot[];
  recordingFocusCueRef: RefObject<string | null>;
  cueCameraToHotspot: (hotspot: SceneHotspot | null | undefined, type: PanoramaCameraCue["type"], options?: Partial<Omit<PanoramaCameraCue, "type" | "nonce" | "yaw" | "pitch">>) => void;
};

export function usePanoramaVisualCallbacks({ roundVisualKey, sceneDisplayImageUrl, isCurrentSceneDisplaySource, setReadySceneVisualKey, currentSceneVisualKey, setRenderedSceneVisualKey, recordingFocusHotspotId, sceneHotspots, currentScene, recordingFocusCueRef, cueCameraToHotspot }: Inputs) {
  const handlePanoramaVisualReady = useCallback(
    (state: PanoramaVisualReadyState) => {
      if (state.resetKey !== roundVisualKey) return;
      if (state.src !== sceneDisplayImageUrl) return;
      if (!isCurrentSceneDisplaySource) return;
      setReadySceneVisualKey(currentSceneVisualKey);
      setRenderedSceneVisualKey(currentSceneVisualKey);
      if (recordingFocusHotspotId) {
        const hotspot = sceneHotspots.find((item) => item.id === recordingFocusHotspotId);
        const cueKey = `${currentScene.id}:${recordingFocusHotspotId}`;
        if (hotspot && recordingFocusCueRef.current !== cueKey) {
          recordingFocusCueRef.current = cueKey;
          cueCameraToHotspot(hotspot, "hotspot-focus", { priority: "critical", speed: 320 });
        }
      }
    },
    [
      cueCameraToHotspot,
      currentScene.id,
      currentSceneVisualKey,
      isCurrentSceneDisplaySource,
      recordingFocusHotspotId,
      roundVisualKey,
      sceneHotspots,
      sceneDisplayImageUrl,
    ],
  );

  const handlePanoramaUserInput = useCallback(() => {
    if (!isCurrentSceneDisplaySource) return;
    setReadySceneVisualKey(currentSceneVisualKey);
  }, [currentSceneVisualKey, isCurrentSceneDisplaySource]);

  return { handlePanoramaVisualReady, handlePanoramaUserInput };
}
