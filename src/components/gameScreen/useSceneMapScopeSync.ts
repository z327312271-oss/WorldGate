import { useEffect, type Dispatch, type SetStateAction } from "react";
import { SceneMapScope, SceneMapViewMode } from "./viewPreferences";

type Inputs = {
  sceneMapViewMode: SceneMapViewMode;
  sceneMapScope: SceneMapScope;
  setSceneMapScope: Dispatch<SetStateAction<SceneMapScope>>;
};

export function useSceneMapScopeSync({ sceneMapViewMode, sceneMapScope, setSceneMapScope }: Inputs) {
  useEffect(() => {
    if (sceneMapViewMode === "illustrated" && sceneMapScope === "regions") {
      setSceneMapScope("allLocations");
    }
  }, [sceneMapScope, sceneMapViewMode]);
}
