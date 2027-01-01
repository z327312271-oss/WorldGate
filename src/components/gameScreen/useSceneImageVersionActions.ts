import { type Dispatch, type SetStateAction } from "react";
import type { SceneImageVariant } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import { getSceneImageVersionLabel } from "./regionPresentation";

type Inputs = Pick<GameScreenProps, "currentImageUrl" | "refreshSceneVersion" | "currentScene" | "renameImageVariant"> & {
  isSceneRefreshBusy: boolean;
  sceneRefreshInput: string;
  setSceneRefreshComposerOpen: Dispatch<SetStateAction<boolean>>;
  setSceneRefreshInput: Dispatch<SetStateAction<string>>;
  setEditingImageVersionId: Dispatch<SetStateAction<string | null>>;
  setImageVersionNameInput: Dispatch<SetStateAction<string>>;
  sceneImageVersions: SceneImageVariant[];
  editingImageVersionId: string | null;
  imageVersionNameInput: string;
};

export function useSceneImageVersionActions({ isSceneRefreshBusy, currentImageUrl, sceneRefreshInput, setSceneRefreshComposerOpen, setSceneRefreshInput, refreshSceneVersion, setEditingImageVersionId, setImageVersionNameInput, currentScene, sceneImageVersions, editingImageVersionId, renameImageVariant, imageVersionNameInput }: Inputs) {
  const submitSceneRefresh = () => {
    if (isSceneRefreshBusy || !currentImageUrl) return;
    const instruction = sceneRefreshInput.trim();
    setSceneRefreshComposerOpen(false);
    setSceneRefreshInput("");
    void refreshSceneVersion("natural_panorama", { instruction });
  };

  const startEditingImageVersion = (image: SceneImageVariant, index: number) => {
    setEditingImageVersionId(image.id);
    setImageVersionNameInput(
      getSceneImageVersionLabel(currentScene, image, index, sceneImageVersions.length),
    );
  };

  const submitImageVersionRename = () => {
    if (!editingImageVersionId) return;
    renameImageVariant(currentScene.id, editingImageVersionId, imageVersionNameInput);
    setEditingImageVersionId(null);
    setImageVersionNameInput("");
  };

  return { submitSceneRefresh, startEditingImageVersion, submitImageVersionRename };
}
