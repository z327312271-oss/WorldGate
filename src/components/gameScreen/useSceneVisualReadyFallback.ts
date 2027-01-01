import { useEffect, type Dispatch, type SetStateAction } from "react";
import type { RefObject } from "react";

type Inputs = {
  setReadySceneVisualKey: Dispatch<SetStateAction<string | null>>;
  visualReadyFallbackTimerRef: RefObject<number | null>;
  isCurrentSceneDisplaySource: boolean;
  currentSceneVisualKey: string;
};

export function useSceneVisualReadyFallback({ setReadySceneVisualKey, visualReadyFallbackTimerRef, isCurrentSceneDisplaySource, currentSceneVisualKey }: Inputs) {
  useEffect(() => {
    setReadySceneVisualKey(null);
    if (visualReadyFallbackTimerRef.current) {
      window.clearTimeout(visualReadyFallbackTimerRef.current);
      visualReadyFallbackTimerRef.current = null;
    }
    if (!isCurrentSceneDisplaySource) return;

    visualReadyFallbackTimerRef.current = window.setTimeout(() => {
      setReadySceneVisualKey(currentSceneVisualKey);
      visualReadyFallbackTimerRef.current = null;
    }, 2500);

    return () => {
      if (visualReadyFallbackTimerRef.current) {
        window.clearTimeout(visualReadyFallbackTimerRef.current);
        visualReadyFallbackTimerRef.current = null;
      }
    };
  }, [currentSceneVisualKey, isCurrentSceneDisplaySource]);
}
