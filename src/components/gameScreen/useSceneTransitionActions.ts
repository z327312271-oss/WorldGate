import { type Dispatch, type SetStateAction } from "react";
import { motion } from "motion/react";
import { SceneTransitionCue, SceneTransitionOrigin, SCENE_TRANSITION_SWITCH_MS, SCENE_MAP_TRANSITION_SWITCH_MS, SCENE_TRANSITION_SAFETY_MS } from "./viewPreferences";
import { GameScreenProps } from "./GameScreen.types";
import type { RefObject } from "react";

type Inputs = Pick<GameScreenProps, "settings" | "currentScene" | "setSceneMapOpen"> & {
  setSceneTransitionCue: Dispatch<SetStateAction<SceneTransitionCue | null>>;
  sceneTransitionTimerRef: RefObject<number | null>;
  gameFrameRef: RefObject<HTMLDivElement | null>;
  sceneMapPanelRef: RefObject<HTMLDivElement | null>;
  navigationActivationTimerRef: RefObject<number | null>;
};

export function useSceneTransitionActions({ settings, setSceneTransitionCue, sceneTransitionTimerRef, gameFrameRef, sceneMapPanelRef, currentScene, setSceneMapOpen, navigationActivationTimerRef }: Inputs) {
  const cueSceneTransition = (
    origin?: SceneTransitionOrigin,
    mode: SceneTransitionCue["mode"] = "push",
    targetSceneId?: string,
  ) => {
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (settings.sceneTransitionMode === "none" || reduceMotion) {
      setSceneTransitionCue(null);
      return false;
    }
    if (sceneTransitionTimerRef.current) {
      window.clearTimeout(sceneTransitionTimerRef.current);
    }
    const startedAt = Date.now();
    const frameBounds = gameFrameRef.current?.getBoundingClientRect();
    const mapPanelBounds = sceneMapPanelRef.current?.getBoundingClientRect();
    setSceneTransitionCue({
      nonce: startedAt,
      startedAt,
      sourceSceneId: currentScene.id,
      mode,
      originX:
        origin && frameBounds
          ? Math.max(0, Math.min(100, ((origin.clientX - frameBounds.left) / frameBounds.width) * 100))
          : 50,
      originY:
        origin && frameBounds
          ? Math.max(0, Math.min(100, ((origin.clientY - frameBounds.top) / frameBounds.height) * 100))
          : 54,
      mapOriginX:
        origin && mapPanelBounds
          ? Math.max(
              0,
              Math.min(100, ((origin.clientX - mapPanelBounds.left) / mapPanelBounds.width) * 100),
            )
          : 50,
      mapOriginY:
        origin && mapPanelBounds
          ? Math.max(
              0,
              Math.min(100, ((origin.clientY - mapPanelBounds.top) / mapPanelBounds.height) * 100),
            )
          : 50,
      targetSceneId,
    });
    sceneTransitionTimerRef.current = window.setTimeout(() => {
      setSceneTransitionCue(null);
      sceneTransitionTimerRef.current = null;
      if (mode === "map-zoom") setSceneMapOpen(false);
    }, SCENE_TRANSITION_SAFETY_MS);
    return true;
  };

  const runSceneTransition = (
    activate: () => void | Promise<void>,
    origin?: SceneTransitionOrigin,
    mode: SceneTransitionCue["mode"] = "push",
    targetSceneId?: string,
  ) => {
    if (navigationActivationTimerRef.current) {
      window.clearTimeout(navigationActivationTimerRef.current);
    }
    if (!cueSceneTransition(origin, mode, targetSceneId)) {
      void Promise.resolve(activate());
      return false;
    }
    navigationActivationTimerRef.current = window.setTimeout(() => {
      navigationActivationTimerRef.current = null;
      void Promise.resolve(activate());
    }, mode === "map-zoom" ? SCENE_MAP_TRANSITION_SWITCH_MS : SCENE_TRANSITION_SWITCH_MS);
    return true;
  };

  return { runSceneTransition };
}
