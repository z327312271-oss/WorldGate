import type { ScenarioCharacterProfile } from "../../types/game";

export type CharacterVisualGeneration = {
  profileId: string;
  kind: "design" | "portrait-plan" | "portraits-batched" | "portraits-all" | "portrait-library" | "portrait-action-group";
  completed?: number;
  total?: number;
};

export type EditorImagePreview = {
  src: string;
  title: string;
  description?: string;
  comparisonSrc?: string;
  srcLabel?: string;
  comparisonLabel?: string;
};

export type ProfileEditorProps = {
  profile: ScenarioCharacterProfile;
  updateCharacterProfile: (id: string, patch: Partial<ScenarioCharacterProfile>) => void;
  characterVisualGeneration: CharacterVisualGeneration | null;
};
