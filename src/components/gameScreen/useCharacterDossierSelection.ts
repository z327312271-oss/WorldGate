import { useEffect, useMemo, type Dispatch, type SetStateAction } from "react";
import { getSelectedCharacterArtReference, normalizeCharacterArtProfile } from "../../lib/characterDossiers";
import type { WorldCharacterState } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";

type Inputs = Pick<GameScreenProps, "worldCharacters"> & {
  selectedCharacterDossierId: string | null;
  worldCharacterEntries: WorldCharacterState[];
  worldPanelOpen: "inventory" | "quests" | "clues" | "characters" | null;
  setSelectedCharacterDossierId: Dispatch<SetStateAction<string | null>>;
};

export function useCharacterDossierSelection({ selectedCharacterDossierId, worldCharacters, worldCharacterEntries, worldPanelOpen, setSelectedCharacterDossierId }: Inputs) {
  const selectedCharacterDossier = useMemo(() => {
    if (selectedCharacterDossierId && worldCharacters[selectedCharacterDossierId]) {
      return worldCharacters[selectedCharacterDossierId];
    }
    return worldCharacterEntries[0] || null;
  }, [selectedCharacterDossierId, worldCharacterEntries, worldCharacters]);

  const selectedCharacterDossierArtProfile = useMemo(
    () => normalizeCharacterArtProfile(selectedCharacterDossier?.artProfile),
    [selectedCharacterDossier?.artProfile],
  );

  const selectedCharacterDossierReference = useMemo(
    () => getSelectedCharacterArtReference(selectedCharacterDossier),
    [selectedCharacterDossier],
  );

  useEffect(() => {
    if (!worldPanelOpen || worldPanelOpen !== "characters") return;
    if (selectedCharacterDossierId && worldCharacters[selectedCharacterDossierId]) return;
    const first = worldCharacterEntries[0];
    if (first) {
      setSelectedCharacterDossierId(first.id);
    }
  }, [selectedCharacterDossierId, worldCharacterEntries, worldCharacters, worldPanelOpen]);

  return { selectedCharacterDossier, selectedCharacterDossierArtProfile, selectedCharacterDossierReference };
}
