import { useState } from "react";
import { SceneViewMode } from "./viewPreferences";
import { GameScreenProps } from "./GameScreen.types";

type Inputs = Pick<GameScreenProps, "creatorPreviewSession">;

export function useSceneViewModeState({ creatorPreviewSession }: Inputs) {
  const [sceneViewMode, setSceneViewMode] = useState<SceneViewMode>(() => {
    if (creatorPreviewSession) return "creator";
    return "player";
  });

  const isCreatorMode = sceneViewMode === "creator";

  const [creatorCharacterPatchesVisible, setCreatorCharacterPatchesVisible] = useState(true);

  const [creatorPreviewPatchId, setCreatorPreviewPatchId] = useState<string | null>(null);

  return { setSceneViewMode, isCreatorMode, creatorCharacterPatchesVisible, setCreatorCharacterPatchesVisible, creatorPreviewPatchId, setCreatorPreviewPatchId };
}
