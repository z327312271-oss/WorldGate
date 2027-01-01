import { type Dispatch, type SetStateAction } from "react";
import { REGION_SPACE_NODE_PREFIX } from "../../lib/mapRegionGraph";
import { playUiSound } from "../../lib/uiFeedback";
import { type MapGraphNode } from "./mapHelpers";
import { SceneMapScope, SceneMapViewMode } from "./viewPreferences";
import { GameScreenProps } from "./GameScreen.types";

type Inputs = Pick<GameScreenProps, "setSceneMapOpen"> & {
  setSceneMapRegionId: Dispatch<SetStateAction<string | null>>;
  setSceneMapScope: Dispatch<SetStateAction<SceneMapScope>>;
  setSelectedSceneMapNodeId: Dispatch<SetStateAction<string | null>>;
  graphMapNodes: MapGraphNode[];
  setSceneMapViewMode: Dispatch<SetStateAction<SceneMapViewMode>>;
};

export function useSceneMapControls({ setSceneMapRegionId, setSceneMapScope, setSelectedSceneMapNodeId, graphMapNodes, setSceneMapViewMode, setSceneMapOpen }: Inputs) {
  const selectSceneMapRegion = (regionId: string) => {
    if (regionId.startsWith(REGION_SPACE_NODE_PREFIX)) return;
    setSceneMapRegionId(regionId);
    setSceneMapScope("region");
    setSelectedSceneMapNodeId(
      graphMapNodes.find((node) => node.regionId === regionId)?.id || null,
    );
  };

  const openSceneMapFromDock = () => {
    playUiSound("open");
    setSelectedSceneMapNodeId(null);
    setSceneMapViewMode("layered");
    setSceneMapOpen(true);
  };

  return { selectSceneMapRegion, openSceneMapFromDock };
}
