export type TextContextPackKind =
  | "scene_generation"
  | "region_action"
  | "region_interaction_hotspot"
  | "dialogue"
  | "runtime_event_mine"
  | "director_cards"
  | "directed_event_turn"
  | "character_state_package"
  | "scene_director"
  | "image_generation"
  | "focus_visual_asset"
  | "utility";

export type TextContextReadLayer =
  | "author_bible"
  | "visual_bible"
  | "runtime_ledger"
  | "actor_perspective"
  | "director_board"
  | "current_interaction"
  | "recent_history"
  | "image_evidence";

export interface TextContextPackMeta {
  version: 1;
  kind: TextContextPackKind;
  assembly: "local";
  vectorRecall: false;
  readLayers: TextContextReadLayer[];
}

export function buildTextContextPackMeta(
  kind: TextContextPackKind,
  readLayers: TextContextReadLayer[],
): TextContextPackMeta {
  return {
    version: 1,
    kind,
    assembly: "local",
    vectorRecall: false,
    readLayers: Array.from(new Set(readLayers)),
  };
}
