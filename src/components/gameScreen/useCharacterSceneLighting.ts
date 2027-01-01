import { useEffect, type Dispatch, type SetStateAction } from "react";
import { GameScreenProps } from "./GameScreen.types";
import { CharacterSceneLighting, defaultCharacterSceneLighting, deriveCharacterSceneLighting } from "./characterLayer";

type Inputs = Pick<GameScreenProps, "currentImageUrl"> & {
  enabled: boolean;
  sceneDisplayImageUrl: GameScreenProps["currentImageUrl"];
  setCharacterSceneLighting: Dispatch<SetStateAction<CharacterSceneLighting>>;
};

export function useCharacterSceneLighting({ enabled, sceneDisplayImageUrl, currentImageUrl, setCharacterSceneLighting }: Inputs) {
  const imageForLighting = enabled ? sceneDisplayImageUrl || currentImageUrl : "";
  useEffect(() => {
    let cancelled = false;
    if (!imageForLighting) {
      setCharacterSceneLighting(defaultCharacterSceneLighting);
      return;
    }

    void deriveCharacterSceneLighting(imageForLighting)
      .then((lighting) => {
        if (cancelled) return;
        setCharacterSceneLighting(lighting || defaultCharacterSceneLighting);
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn("Character scene lighting sample failed:", error);
        setCharacterSceneLighting(defaultCharacterSceneLighting);
      });

    return () => {
      cancelled = true;
    };
  }, [imageForLighting, setCharacterSceneLighting]);
}
