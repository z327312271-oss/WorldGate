import { useState } from "react";

export function useCharacterDossierDrafts() {
  const [characterComposerTargetId, setCharacterComposerTargetId] = useState<string | null>(null);

  const [characterActivityPlaceTarget, setCharacterActivityPlaceTarget] = useState<{
    characterId: string;
    characterName: string;
  } | null>(null);

  const [characterReferencePromptById, setCharacterReferencePromptById] = useState<Record<string, string>>({});

  const [characterUploadedReferenceById, setCharacterUploadedReferenceById] = useState<
    Record<string, { name: string; dataUrl: string }>
  >({});

  const [characterDossierStatus, setCharacterDossierStatus] = useState<{
    characterId?: string;
    state: "idle" | "generating" | "error" | "done";
    message?: string;
  }>({ state: "idle" });

  const [promotionDraft, setPromotionDraft] = useState<{
    characterId: string;
    characterName: string;
    source: "presence" | "focus" | "world";
    text: string;
  } | null>(null);

  return { characterComposerTargetId, setCharacterComposerTargetId, characterActivityPlaceTarget, setCharacterActivityPlaceTarget, characterReferencePromptById, setCharacterReferencePromptById, characterUploadedReferenceById, setCharacterUploadedReferenceById, characterDossierStatus, setCharacterDossierStatus, promotionDraft, setPromotionDraft };
}
