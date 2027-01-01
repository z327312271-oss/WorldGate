import { useEffect, type Dispatch, type SetStateAction } from "react";
import type { SceneHotspot } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";

type Inputs = Pick<GameScreenProps, "updateHotspot" | "currentScene"> & {
  sceneHotspots: SceneHotspot[];
  setExpandedHotspotIds: Dispatch<SetStateAction<string[]>>;
};

export function useDefaultHotspotExpansion({ sceneHotspots, setExpandedHotspotIds, updateHotspot, currentScene }: Inputs) {
  useEffect(() => {
    const defaultExpandedHotspots = sceneHotspots.filter(
      (hotspot) => hotspot.type === "note" && hotspot.expandedByDefault,
    );
    if (!defaultExpandedHotspots.length) return;
    setExpandedHotspotIds((prev) => {
      const next = new Set(prev);
      const beforeSize = next.size;
      defaultExpandedHotspots.forEach((hotspot) => next.add(hotspot.id));
      if (next.size === beforeSize) return prev;
      return [...next];
    });
    defaultExpandedHotspots.forEach((hotspot) => {
      updateHotspot(currentScene.id, hotspot.id, { expandedByDefault: false });
    });
  }, [currentScene.id, sceneHotspots, updateHotspot]);
}
