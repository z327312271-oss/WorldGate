import { useEffect, type Dispatch, type SetStateAction } from "react";
import type { RuntimeEventPerformanceCue } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import type { RefObject } from "react";

type Inputs = Pick<GameScreenProps, "runtimeEventPerformanceCue" | "currentScene" | "consumeRuntimeEventPerformanceCue"> & {
  processedRuntimeEventCueIdsRef: RefObject<Set<string>>;
  startedOpeningPerformanceCueIdsRef: RefObject<Set<string>>;
  setPendingOpeningPerformanceCue: Dispatch<SetStateAction<RuntimeEventPerformanceCue | null>>;
  isCurrentSceneVisualReady: boolean;
  playRuntimeEventPerformanceCue: (cue: RuntimeEventPerformanceCue) => void;
  openingPerformanceStartNonce: number;
};

export function useRuntimeEventCueEffects({ runtimeEventPerformanceCue, processedRuntimeEventCueIdsRef, currentScene, consumeRuntimeEventPerformanceCue, startedOpeningPerformanceCueIdsRef, setPendingOpeningPerformanceCue, isCurrentSceneVisualReady, playRuntimeEventPerformanceCue, openingPerformanceStartNonce }: Inputs) {
  useEffect(() => {
    const cue = runtimeEventPerformanceCue;
    if (!cue) return;
    if (processedRuntimeEventCueIdsRef.current.has(cue.id)) return;

    const cueSceneMatches =
      (!cue.sceneId || cue.sceneId === currentScene.id) &&
      (!cue.locationKey ||
        cue.locationKey.toLowerCase() === currentScene.locationKey.toLowerCase());
    if (!cueSceneMatches) {
      if (Date.now() - cue.createdAt > 15000) {
        consumeRuntimeEventPerformanceCue(cue.id);
      }
      return;
    }

    const waitsForPlayer =
      cue.source === "opening_first_moment" && cue.waitForPlayerStart !== false;
    if (waitsForPlayer && !startedOpeningPerformanceCueIdsRef.current.has(cue.id)) {
      setPendingOpeningPerformanceCue(cue);
      return;
    }
    if (!isCurrentSceneVisualReady) return;

    setPendingOpeningPerformanceCue((current) =>
      current?.id === cue.id ? null : current,
    );
    processedRuntimeEventCueIdsRef.current.add(cue.id);
    const delayMs = Math.max(0, Math.min(5000, Number(cue.delayMs) || 0));
    window.setTimeout(() => playRuntimeEventPerformanceCue(cue), delayMs);
  }, [
    consumeRuntimeEventPerformanceCue,
    currentScene.id,
    currentScene.locationKey,
    isCurrentSceneVisualReady,
    openingPerformanceStartNonce,
    playRuntimeEventPerformanceCue,
    runtimeEventPerformanceCue,
  ]);

  useEffect(() => {
    setPendingOpeningPerformanceCue((current) => {
      if (!current) return current;
      if (!runtimeEventPerformanceCue || runtimeEventPerformanceCue.id !== current.id) {
        return null;
      }
      const cueSceneMatches =
        (!current.sceneId || current.sceneId === currentScene.id) &&
        (!current.locationKey ||
          current.locationKey.toLowerCase() === currentScene.locationKey.toLowerCase());
      return cueSceneMatches ? current : null;
    });
  }, [currentScene.id, currentScene.locationKey, runtimeEventPerformanceCue]);
}
