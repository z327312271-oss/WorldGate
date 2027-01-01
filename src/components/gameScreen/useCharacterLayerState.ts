import { useState } from "react";
import { CharacterLayerDraft, CharacterSceneLighting, defaultCharacterLayerDraft, defaultCharacterSceneLighting } from "./characterLayer";

export function useCharacterLayerState() {
  const [characterLayer, setCharacterLayer] = useState<CharacterLayerDraft>(
    defaultCharacterLayerDraft,
  );

  const [characterLayerPanelOpen, setCharacterLayerPanelOpen] = useState(false);

  const [characterSceneLighting, setCharacterSceneLighting] = useState<CharacterSceneLighting>(
    defaultCharacterSceneLighting,
  );

  return { characterLayer, setCharacterLayer, characterLayerPanelOpen, setCharacterLayerPanelOpen, characterSceneLighting, setCharacterSceneLighting };
}
