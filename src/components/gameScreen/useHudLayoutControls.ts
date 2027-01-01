import { useEffect, useCallback, useMemo, type Dispatch, type SetStateAction } from "react";
import { playUiSound } from "../../lib/uiFeedback";
import { HudPanelId, HudPanelLayout, HudLayoutState, saveStoredHudLayout, getHudFrameBounds, clampHudLayout, getDefaultHudLayout, layoutIsSame } from "./hudLayout";
import { GameScreenProps } from "./GameScreen.types";
import type { RefObject } from "react";

type Inputs = Pick<GameScreenProps, "logOpen" | "sceneMapOpen"> & {
  setHudFrameSize: Dispatch<SetStateAction<{ width: number; height: number }>>;
  gameFrameRef: RefObject<HTMLDivElement | null>;
  hudLayout: HudLayoutState;
  hudFrameSize: { width: number; height: number };
  streamSide: "right";
  layoutEditMode: boolean;
  focusHotspotId: string | null;
  worldPanelOpen: "inventory" | "quests" | "clues" | "characters" | null;
  setHudLayout: Dispatch<SetStateAction<HudLayoutState>>;
};

export function useHudLayoutControls({ setHudFrameSize, gameFrameRef, hudLayout, hudFrameSize, streamSide, layoutEditMode, focusHotspotId, logOpen, sceneMapOpen, worldPanelOpen, setHudLayout }: Inputs) {
  useEffect(() => {
    const updateHudFrameSize = () => {
      setHudFrameSize(getHudFrameBounds(gameFrameRef.current));
    };
    updateHudFrameSize();
    const element = gameFrameRef.current;
    if (element && typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateHudFrameSize);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateHudFrameSize);
    window.addEventListener("orientationchange", updateHudFrameSize);
    return () => {
      window.removeEventListener("resize", updateHudFrameSize);
      window.removeEventListener("orientationchange", updateHudFrameSize);
    };
  }, []);

  const mapDockLayout = useMemo(
    () =>
      clampHudLayout(
        "mapDock",
        hudLayout.mapDock || getDefaultHudLayout("mapDock", hudFrameSize, streamSide),
        hudFrameSize,
      ),
    [hudFrameSize, hudLayout.mapDock, streamSide],
  );

  const streamPanelLayout = useMemo(
    () =>
      clampHudLayout(
        "streamPanel",
        hudLayout.streamPanel || getDefaultHudLayout("streamPanel", hudFrameSize, streamSide),
        hudFrameSize,
      ),
    [hudFrameSize, hudLayout.streamPanel, streamSide],
  );

  const canEditHudLayout =
    layoutEditMode && !focusHotspotId && !logOpen && !sceneMapOpen && !worldPanelOpen;

  const updateHudPanelLayout = useCallback((id: HudPanelId, layout: HudPanelLayout) => {
    setHudLayout((prev) => {
      const clamped = clampHudLayout(id, layout, getHudFrameBounds(gameFrameRef.current));
      if (layoutIsSame(prev[id], clamped)) return prev;
      const next = { ...prev, [id]: clamped };
      saveStoredHudLayout(next);
      return next;
    });
  }, []);

  const resetHudLayout = useCallback(() => {
    playUiSound("close");
    setHudLayout({});
    saveStoredHudLayout({});
  }, []);

  return { mapDockLayout, streamPanelLayout, canEditHudLayout, updateHudPanelLayout, resetHudLayout };
}
