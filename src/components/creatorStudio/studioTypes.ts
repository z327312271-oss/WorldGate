// RULES G25: data the one-screen creator studio shows. Built by
// ScenarioEditorModal from the existing editor state; the studio itself owns
// no world data and calls back for every change.

/** white = name only, text = every scene has its painting brief, drawing = image job running, drawn = every scene has an image. */
export type StudioRegionStatus = "white" | "text" | "drawing" | "drawn";

export type StudioRegion = {
  id: string;
  name: string;
  description: string;
  layerName: string;
  status: StudioRegionStatus;
  sceneIds: string[];
  /** Scenes whose painting brief is written. */
  writtenCount: number;
  /** Scenes with an image, plus connectors that only wait for a neighbor region (RULES S5/G35). */
  drawnCount: number;
  /** Of drawnCount, the connectors still waiting for a neighbor region (no image yet). */
  waitingCount: number;
  /** RULES G27: the player's own words, kept apart from the tidied intro. */
  idea: string;
  /** RULES T22: follow the world time, or keep a fixed light. */
  lightMode: "world" | "fixed";
  fixedLight: string;
  /** Has a real connection to another region; cannot move or be regenerated. */
  linked: boolean;
  /** Text was written for another layer. */
  warning: string;
};

export type StudioScene = {
  id: string;
  regionId: string;
  name: string;
  description: string;
  imagePromptHint: string;
  briefReady: boolean;
  imageUrl?: string;
  /** Text changed after the image was drawn. */
  outdated: boolean;
  neighborIds: string[];
  /** Optional scene-level binary lighting override: undefined inherits region, "world" follows 24h clock, "fixed" stays constant. */
  lightMode?: "world" | "fixed";
  fixedLight?: string;
  /** Connector waiting for these neighbor regions to be drawn first, e.g. "三途川". */
  waitingFor?: string;
};

import type {
  ReusableStudioCharacter,
  StudioBatchScenePlan,
} from "../../lib/studioBatchCharacters";
import type { ScenarioOpeningSceneScript } from "../../types/game";

export type StudioOpeningScriptControls = {
  script?: ScenarioOpeningSceneScript;
  characters: Array<{
    id: string;
    name: string;
    atStartingScene?: boolean;
  }>;
  generating: boolean;
  statusMessage: string;
  errorMessage: string;
  onChange: (script: ScenarioOpeningSceneScript | undefined) => void;
  onGenerate: (options: { characterId?: string; userIdea?: string }) => void;
  onSave: () => void;
};

export type StudioCharacter = {
  id: string;
  name: string;
  role?: string;
  imageUrl?: string;
  locationNames: string[];
  designConfirmed?: boolean;
};

export type StudioCharacterBatchControls = {
  reusableCharacters: ReusableStudioCharacter[];
  scenePlans: StudioBatchScenePlan[];
  roamOnlyDrawnCount: number;
  unconfirmedCharacterNames: string[];
  busy: boolean;
  activeTask: "idle" | "import" | "plan" | "paint";
  progress: { completed: number; total: number } | null;
  statusMessage: string;
  errorMessage: string;
  onImportCharacters: (keys: string[]) => void;
  onPlanLocations: () => void;
  onBatchPaintScenes: (locationIds: string[]) => void;
};

export type StudioStyle = {
  label: string;
  prompt: string;
  image?: string;
  /** Shown when the prompt is empty, e.g. "跟随场景画风". */
  emptyText?: string;
  onOpen: () => void;
};

export type StudioDrawTool = {
  selectedRegionIds: ReadonlySet<string>;
  onSelectionChange: (ids: Set<string>) => void;
  readyRegionIds: ReadonlySet<string>;
  generating: boolean;
  label: string;
  hint?: string;
  onGenerate: () => void;
};

export type StudioSceneDraft = {
  name: string; description: string; imagePromptHint: string;
  lightMode?: "" | "world" | "fixed"; fixedLight?: string;
};
export type StudioRegionDraft = { name: string; description: string; idea: string; lightMode: string; fixedLight: string };

export type StudioRegionActions = {
  generating: boolean;
  /** RULES G49: draw this one region (its scene panoramas and its map tile). */
  onDraw: () => void;
  /** What 「画出来」 will do first (link, write briefs), or "". */
  drawHint: string;
  /** RULES G54: false until a neighbouring region is drawn; blockedHint says which. */
  canDraw: boolean;
  blockedHint: string;
  /** Rewrite this region's briefs with the current rules and redraw every scene and its map tile. */
  onRedrawAll: () => void;
  onRegenerate: (draft: StudioRegionDraft) => void;
  onRelocate: () => void;
  onStow: () => void;
  onUnlink: () => void;
};
