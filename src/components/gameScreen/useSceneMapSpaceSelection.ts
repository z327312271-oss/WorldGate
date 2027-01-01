import { useEffect, type Dispatch, type SetStateAction } from "react";
import { GameScreenProps } from "./GameScreen.types";

type Inputs = Pick<GameScreenProps, "sceneMapOpen"> & {
  setActiveMapSpaceId: Dispatch<SetStateAction<string>>;
  currentSceneMapSpaceId: string;
};

export function useSceneMapSpaceSelection({ sceneMapOpen, setActiveMapSpaceId, currentSceneMapSpaceId }: Inputs) {
  useEffect(() => {
    if (!sceneMapOpen) return;
    setActiveMapSpaceId(currentSceneMapSpaceId);
  }, [currentSceneMapSpaceId, sceneMapOpen]);
}
