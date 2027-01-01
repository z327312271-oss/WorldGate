import { useState } from "react";

export function usePortraitLibraryDrafts() {
  const [portraitLibraryDraftTextByCharacter, setPortraitLibraryDraftTextByCharacter] =
    useState<Record<string, string>>({});

  const [portraitLibraryCountByCharacter, setPortraitLibraryCountByCharacter] =
    useState<Record<string, number>>({});

  return { portraitLibraryDraftTextByCharacter, setPortraitLibraryDraftTextByCharacter, portraitLibraryCountByCharacter, setPortraitLibraryCountByCharacter };
}
