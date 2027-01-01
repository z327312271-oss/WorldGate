import { useState } from "react";
import { DossierImagePreviewTarget } from "./characterPortraits";

export function useCharacterDossierSelectionState() {
  const [selectedCharacterDossierId, setSelectedCharacterDossierId] = useState<string | null>(null);

  const [dossierImagePreviewTarget, setDossierImagePreviewTarget] =
    useState<DossierImagePreviewTarget>(null);

  return { selectedCharacterDossierId, setSelectedCharacterDossierId, dossierImagePreviewTarget, setDossierImagePreviewTarget };
}
