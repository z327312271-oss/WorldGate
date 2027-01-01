import { useEffect, type Dispatch, type SetStateAction } from "react";
import { SceneMapViewMode, saveSceneMapViewModePreference } from "./viewPreferences";
import { GameScreenProps } from "./GameScreen.types";

type Inputs = Pick<GameScreenProps, "worldExtensions" | "activeWorldSaveId"> & {
  sceneMapViewMode: SceneMapViewMode;
  setSceneMapViewMode: Dispatch<SetStateAction<SceneMapViewMode>>;
};

export function useSceneMapPreferences({ sceneMapViewMode, setSceneMapViewMode, worldExtensions, activeWorldSaveId }: Inputs) {
  useEffect(() => {
    saveSceneMapViewModePreference(sceneMapViewMode);
  }, [sceneMapViewMode]);

  useEffect(() => {
    setSceneMapViewMode((current) =>
      worldExtensions.illustratedRegionMaps?.length
        ? current
        : "layered",
    );
  }, [activeWorldSaveId, worldExtensions.illustratedRegionMaps?.length]);
}
