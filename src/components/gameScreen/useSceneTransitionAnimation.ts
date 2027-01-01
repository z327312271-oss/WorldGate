import { useEffect, type Dispatch, type SetStateAction } from "react";
import { SceneTransitionCue } from "./viewPreferences";
import { GameScreenProps } from "./GameScreen.types";
import type { RefObject } from "react";

type Inputs = Pick<GameScreenProps, "setSceneMapOpen"> & {
  sceneTransitionStageRef: RefObject<HTMLDivElement | null>;
  sceneTransitionCoverRef: RefObject<HTMLDivElement | null>;
  sceneTransitionFrameRef: RefObject<number | null>;
  sceneTransitionCue: SceneTransitionCue | null;
  sceneMapPanelRef: RefObject<HTMLDivElement | null>;
  sceneTransitionNonceRef: RefObject<number | null>;
  sceneTransitionProgressRef: RefObject<number>;
  sceneTransitionFinishStartedAtRef: RefObject<number | null>;
  sceneTransitionTimerRef: RefObject<number | null>;
  setSceneTransitionCue: Dispatch<SetStateAction<SceneTransitionCue | null>>;
  isTransitionVisualReady: boolean;
};

export function useSceneTransitionAnimation({ sceneTransitionStageRef, sceneTransitionCoverRef, sceneTransitionFrameRef, sceneTransitionCue, sceneMapPanelRef, sceneTransitionNonceRef, sceneTransitionProgressRef, sceneTransitionFinishStartedAtRef, sceneTransitionTimerRef, setSceneMapOpen, setSceneTransitionCue, isTransitionVisualReady }: Inputs) {
  useEffect(() => {
    const stage = sceneTransitionStageRef.current;
    const cover = sceneTransitionCoverRef.current;
    if (sceneTransitionFrameRef.current) {
      window.cancelAnimationFrame(sceneTransitionFrameRef.current);
      sceneTransitionFrameRef.current = null;
    }

    if (!sceneTransitionCue || !stage) {
      if (stage) {
        stage.style.removeProperty("transform");
        stage.style.removeProperty("opacity");
        stage.style.removeProperty("filter");
      }
      if (sceneMapPanelRef.current) {
        sceneMapPanelRef.current.style.removeProperty("transform");
        sceneMapPanelRef.current.style.removeProperty("opacity");
        sceneMapPanelRef.current.style.removeProperty("filter");
        sceneMapPanelRef.current.style.removeProperty("animation");
      }
      if (cover) cover.style.removeProperty("opacity");
      sceneTransitionNonceRef.current = null;
      sceneTransitionProgressRef.current = 0;
      sceneTransitionFinishStartedAtRef.current = null;
      return;
    }

    if (sceneTransitionNonceRef.current !== sceneTransitionCue.nonce) {
      sceneTransitionNonceRef.current = sceneTransitionCue.nonce;
      sceneTransitionProgressRef.current = 0;
      sceneTransitionFinishStartedAtRef.current = null;
    }

    const initialDuration = sceneTransitionCue.mode === "map-zoom" ? 460 : 300;
    const finishDuration = sceneTransitionCue.mode === "map-zoom" ? 280 : 220;
    const startedAt = sceneTransitionCue.startedAt;
    const mode = sceneTransitionCue.mode;

    const finishTransition = () => {
      if (sceneTransitionTimerRef.current) {
        window.clearTimeout(sceneTransitionTimerRef.current);
        sceneTransitionTimerRef.current = null;
      }
      if (mode === "map-zoom") setSceneMapOpen(false);
      setSceneTransitionCue(null);
    };

    const renderFrame = () => {
      const now = Date.now();
      let progress = sceneTransitionProgressRef.current;
      if (isTransitionVisualReady) {
        if (sceneTransitionFinishStartedAtRef.current === null) {
          sceneTransitionFinishStartedAtRef.current = now;
        }
        const finishProgress = Math.min(
          1,
          (now - sceneTransitionFinishStartedAtRef.current) / finishDuration,
        );
        progress = Math.max(progress, 0.7 + finishProgress * 0.3);
      } else {
        progress = Math.min(0.7, Math.max(progress, ((now - startedAt) / initialDuration) * 0.7));
      }
      sceneTransitionProgressRef.current = progress;

      const entryProgress = Math.min(1, progress / 0.7);
      const settleProgress = Math.max(0, Math.min(1, (progress - 0.7) / 0.3));
      const scale =
        mode === "map-zoom"
          ? 1 + (isTransitionVisualReady ? 0.14 * (1 - settleProgress) : 0.14 * entryProgress)
          : 1 + (isTransitionVisualReady ? 0.18 * (1 - settleProgress) : 0.18 * entryProgress);
      const opacity = isTransitionVisualReady
        ? 0.82 + settleProgress * 0.18
        : 1 - entryProgress * 0.16;
      const blur = isTransitionVisualReady
        ? (1 - settleProgress) * 1.8
        : entryProgress * 1.4;
      const brightness = isTransitionVisualReady
        ? 0.76 + settleProgress * 0.24
        : 1 - entryProgress * 0.24;
      const saturation = isTransitionVisualReady
        ? 0.92 + settleProgress * 0.08
        : 1 - entryProgress * 0.08;
      stage.style.transform = `scale(${scale.toFixed(4)})`;
      stage.style.opacity = opacity.toFixed(4);
      stage.style.filter = `blur(${blur.toFixed(3)}px) brightness(${brightness.toFixed(4)}) saturate(${saturation.toFixed(4)})`;
      const mapPanel = sceneMapPanelRef.current;
      if (mapPanel && mode === "map-zoom") {
        mapPanel.style.animation = "none";
        mapPanel.style.transform = `scale(${(1 + 1.6 * progress).toFixed(4)})`;
        mapPanel.style.opacity = (1 - 0.92 * progress).toFixed(4);
        mapPanel.style.filter = `blur(${(5 * progress).toFixed(3)}px) brightness(${(1 - 0.7 * progress).toFixed(4)})`;
      }
      if (cover) {
        cover.style.opacity = (isTransitionVisualReady ? 0.2 * (1 - settleProgress) : 0.2 * entryProgress).toFixed(4);
      }

      if (isTransitionVisualReady && progress >= 1) {
        finishTransition();
        return;
      }
      sceneTransitionFrameRef.current = window.requestAnimationFrame(renderFrame);
    };

    sceneTransitionFrameRef.current = window.requestAnimationFrame(renderFrame);
    return () => {
      if (sceneTransitionFrameRef.current) {
        window.cancelAnimationFrame(sceneTransitionFrameRef.current);
        sceneTransitionFrameRef.current = null;
      }
    };
  }, [isTransitionVisualReady, sceneTransitionCue, setSceneMapOpen]);
}
