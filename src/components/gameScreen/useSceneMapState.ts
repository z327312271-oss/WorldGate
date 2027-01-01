import { useState } from "react";
import { ROOT_MAP_SPACE_ID } from "../../lib/worldExtensions";
import { SceneMapScope, SceneMapViewMode, loadSceneMapViewModePreference } from "./viewPreferences";

export function useSceneMapState() {
  const [sceneMapSearchQuery, setSceneMapSearchQuery] = useState("");

  const [sceneMapScope, setSceneMapScope] = useState<SceneMapScope>("region");

  const [sceneMapViewMode, setSceneMapViewMode] = useState<SceneMapViewMode>(
    loadSceneMapViewModePreference,
  );

  const [sceneMapRegionId, setSceneMapRegionId] = useState<string | null>(null);

  const [activeMapSpaceId, setActiveMapSpaceId] = useState(ROOT_MAP_SPACE_ID);

  const [selectedSceneMapNodeId, setSelectedSceneMapNodeId] = useState<string | null>(null);

  return { sceneMapSearchQuery, setSceneMapSearchQuery, sceneMapScope, setSceneMapScope, sceneMapViewMode, setSceneMapViewMode, sceneMapRegionId, setSceneMapRegionId, activeMapSpaceId, setActiveMapSpaceId, selectedSceneMapNodeId, setSelectedSceneMapNodeId };
}
