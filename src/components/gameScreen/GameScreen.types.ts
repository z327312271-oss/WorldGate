import type { InvitationRun } from "../../../shared/characterInvitation";
import type {
  ProactiveGreetingFrequency,
  ProactiveGreetingInterval,
} from "../../../shared/worldStoryteller";
import { type InviteCommand } from "../../lib/characterInvitation";
// Extracted from ../GameScreen.tsx without behavior changes.
import { type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { GameSettings } from "../../config/defaultSettings";
import type { GenerationPhase, PendingQuestOffer, SceneActionResult, SceneMovementNotice } from "../../hooks/useSceneSession";
import { type GameplayRuleSettlement } from "../../lib/gameplayRules";
import { type InventoryItemAction } from "../../lib/gameplayItems";
import type { ActionOption, BackgroundGenerationTask, DailyChronicleChapter, DailyChronicleState, DailyWorldEvent, HistoryEntry, LiveWorldEvent, LiveWorldEventStatus, Scenario, ScenarioCharacterProfile, SceneMapEdge, SceneMapNode, SceneHotspot, SceneSnapshot, SceneEventParticipant, RuntimeEventPerformanceCue, DirectedEventTurnResult, StatusPanelLogEntry, StatusPanelValues, StorytellerTriggerPlan, WorldSaveData, WorldCharacterState, WorldExtensions, WorldState, DialogueHotspotPayload, DialogueTurn, ActiveDirectedEvent, DirectorEventBoard, RegionActionPayload, VisualGenerationMode } from "../../types/game";

export type ReusableCharacterProfileEntry = {
  scenarioId: string;
  scenarioTitle: string;
  profile: ScenarioCharacterProfile;
};

export type WorldSaveStatus = {
  state: "idle" | "saving" | "saved" | "loading" | "error";
  message: string | null;
};

export type LoaderTexts = {
  title: string;
  desc: string;
};

export type GameScreenProps = {
  currentScene: SceneSnapshot;
  currentSegmentIndex: number;
  inputValue: string;
  setInputValue: Dispatch<SetStateAction<string>>;
  isGenerating: boolean;
  generationPhase: GenerationPhase;
  backgroundTasks: BackgroundGenerationTask[];
  addBackgroundTask: (task: BackgroundGenerationTask) => void;
  updateBackgroundTask: (taskId: string | null | undefined, patch: Partial<BackgroundGenerationTask>) => void;
  focusBackgroundTask: (taskId: string) => void;
  dismissBackgroundTask: (taskId: string) => void;
  isImageRefreshing: boolean;
  imageRefreshError: string | null;
  choiceFeedback: string | null;
  setChoiceFeedback: (message: string | null) => void;
  storyLog: HistoryEntry[];
  sceneHistory: SceneSnapshot[];
  scenesById: Record<string, SceneSnapshot>;
  currentSceneId: string | null;
  sceneMapNodes: SceneMapNode[];
  sceneMapEdges: SceneMapEdge[];
  sceneMapOpen: boolean;
  setSceneMapOpen: Dispatch<SetStateAction<boolean>>;
  logOpen: boolean;
  setLogOpen: Dispatch<SetStateAction<boolean>>;
  actionPanelOpen: boolean;
  setActionPanelOpen: Dispatch<SetStateAction<boolean>>;
  currentImageUrl: string;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  settings: GameSettings;
  settingsOpen: boolean;
  setSettings: Dispatch<SetStateAction<GameSettings>>;
  openSettings: (tab?: "interface" | "text" | "image") => void;
  goHome: () => void;
  settingsModal: ReactNode;
  getLoaderTexts: () => LoaderTexts;
  handleAction: (action: string) => void | Promise<SceneActionResult | null | void>;
  createCharacterActivityPlace: (
    characterId: string,
    instruction?: string,
  ) => Promise<(SceneActionResult & { statePackageReady: boolean }) | null>;
  handleOptionAction: (option: ActionOption) => void | Promise<void>;
  handleRegionAction: (regionAction: RegionActionPayload) => void | Promise<void>;
  generateCharacterStatePackage: (options?: { instruction?: string }) => Promise<unknown>;
  placeCreationCharacter: (characterId: string, sceneId: string) => Promise<unknown>;
  addDialogueHotspot: (payload: DialogueHotspotPayload) => SceneHotspot | null;
  sendDialogueHotspotMessage: (
    sceneId: string,
    hotspotId: string,
    playerText: string,
    options?: {
      interactionCg?: boolean;
      selectedCharacterId?: string;
      selectedInventoryItemIds?: string[];
      selectedInventorySelections?: Array<{ id: string; quantity: number }>;
    },
  ) => Promise<DialogueTurn | null>;
  finishDialogueHotspotInteraction: (
    sceneId: string,
    hotspotId: string,
    options?: {
      characterId?: string;
      characterName?: string;
      dialogueHistory?: DialogueTurn[];
    },
  ) => Promise<boolean>;
  requestInteractionCg: (sceneId: string, hotspotId: string, turn: DialogueTurn) => Promise<void>;
  resolveSceneEventTurn: (params: {
    event: ActiveDirectedEvent;
    hotspot: SceneHotspot;
    playerText: string;
    participants?: SceneEventParticipant[];
    candidateParticipants?: SceneEventParticipant[];
    dialogueHistory?: DialogueTurn[];
    selectedParticipantId?: string | null;
    selectedInventoryItemIds?: string[];
    selectedInventorySelections?: Array<{ id: string; quantity: number }>;
    liveWorldEvent?: {
      id: string;
      eventTitle: string;
      hookSummary?: string;
      goalHint?: string;
    } | null;
    justArrivedCharacterIds?: string[];
    followIntent?: "invite" | "dismiss" | "help_work" | "apologize";
    scenePhotos?: [string, string];
    headpatReply?: boolean;
    stageHarnessMode?: "proactive_encounter" | "arrival_continuation" | "player_turn";
    storytellerPlan?: StorytellerTriggerPlan | null;
    arrivalContext?: {
      fromSceneTitle: string;
      routeTitles: string[];
      companionNames: string[];
      newlyMetLocalNames: string[];
    } | null;
    onStreamDelta?: (accumulatedText: string) => void;
    signal?: AbortSignal;
  }) => Promise<DirectedEventTurnResult | null>;
  activateHotspot: (hotspot: SceneHotspot) => void | Promise<void>;
  activateWorldCharacterHotspotState: (
    scene: SceneSnapshot,
    hotspot: SceneHotspot,
  ) => boolean;
  updateHotspot: (sceneId: string, hotspotId: string, patch: Partial<SceneHotspot>) => void;
  deleteHotspot: (sceneId: string, hotspotId: string) => void | Promise<void>;
  pickUpHotspot: (sceneId: string, hotspotId: string, hotspotOverride?: SceneHotspot) => boolean;
  performInventoryItemAction: (itemId: string, action: InventoryItemAction, targetSlotId?: string) => {
    changed: boolean;
    message: string;
  };
  transferSharedStorageItem: (
    itemId: string,
    direction: "deposit" | "withdraw",
    quantity?: number,
  ) => {
    changed: boolean;
    message: string;
  };
  performGameplayRuleAction: (hotspot: SceneHotspot) => GameplayRuleSettlement;
  restAtCurrentScene: () => boolean;
  passWorldTime?: (
    deltaMinutes: number,
    options?: {
      kind?: "rest_short" | "wait_phase" | "sleep_morning" | "custom";
      targetPhaseLabel?: string;
      activeDialogueCharacterIds?: string[];
    },
  ) => {
    previousMinutes: number;
    nextMinutes: number;
    enteredCharacterNames: string[];
    leftCharacterNames: string[];
    feedback: string;
  };
  promoteWorldCharacter: (characterId: string, options?: { reason?: string; sceneId?: string; locationKey?: string }) => boolean;
  updateWorldCharacterDossier: (
    characterId: string,
    updater:
      | Partial<WorldCharacterState>
      | ((current: WorldCharacterState | undefined) => WorldCharacterState | Partial<WorldCharacterState> | null | undefined),
  ) => WorldCharacterState | null;
  setCharacterFollowingPlayer: (
    characterId: string,
    follow: boolean,
    portrait?: WorldCharacterState["followPortrait"],
    options?: { keepCurrentScene?: boolean },
  ) => boolean;
  revisitScene: (
    sceneId: string,
    options?: { closeMap?: boolean; clearFeedback?: boolean },
  ) => void | Promise<void>;
  refreshSceneVersion: (
    mode: VisualGenerationMode,
    options?: { instruction?: string },
  ) => Promise<unknown>;
  setActiveImage: (sceneId: string, imageId: string) => void;
  renameImageVariant: (sceneId: string, imageId: string, versionName: string) => void;
  activeWorldSaveId: string | null;
  activeWorldSaveName: string | null;
  lastWorldSavedAt: string | null;
  worldSaveStatus: WorldSaveStatus;
  saveCurrentWorld: (overrides?: { scenesById?: Record<string, SceneSnapshot> }) => Promise<WorldSaveData | null>;
  activeScenario: Scenario;
  statusValues: StatusPanelValues;
  statusLog: StatusPanelLogEntry[];
  worldCharacters: Record<string, WorldCharacterState>;
  worldState: WorldState;
  commitInvitation: (expected: InvitationRun | undefined, command: InviteCommand | InvitationRun) => void;
  mergeLiveWorldEvents: (events: LiveWorldEvent[]) => void;
  setLiveWorldEventStatus: (
    eventId: string,
    status: LiveWorldEventStatus,
    completedSummary?: string,
  ) => void;
  markOpeningScenePlayed?: (summaryLine?: string, openingCharacterId?: string) => void;
  pendingQuestOffer: PendingQuestOffer | null;
  acceptPendingQuestOffer: () => boolean;
  rejectPendingQuestOffer: () => boolean;
  worldExtensions: WorldExtensions;
  updateWorldExtensions: (
    updater:
      | WorldExtensions
      | ((current: WorldExtensions) => WorldExtensions),
  ) => WorldExtensions;
  eventBoard: DirectorEventBoard;
  activeDirectedEvent: ActiveDirectedEvent | null;
  runtimeEventPerformanceCue: RuntimeEventPerformanceCue | null;
  startRuntimeEventMine: (mineId: string) => boolean;
  consumeRuntimeEventPerformanceCue: (cueId?: string) => void;
  recentSceneMovements?: SceneMovementNotice[];
  dismissSceneMovement?: (id?: string) => void;
  ambientWorldPulse?: string | null;
  dismissAmbientWorldPulse?: () => void;
  evaluateAndCommitStorytellerEncounter?: (options: {
    triggerMode: "room_enter" | "wait_idle" | "explicit_wait";
    greetingActorIds: ReadonlySet<string>;
    justArrivedIds?: string[];
    sceneIdOverride?: string;
    greetingInterval?: ProactiveGreetingInterval;
    greetingFrequency?: ProactiveGreetingFrequency;
  }) => StorytellerTriggerPlan | null;
  pullNearbyWandererForWait?: () => { characterId: string; characterName: string } | null;
  prepareStageMoveCompanions?: (
    companionIds: string[],
    getPortrait?: (c: WorldCharacterState) => WorldCharacterState["followPortrait"],
  ) => void;
  updateDailyChronicleSettings?: (patch: {
    sleepStartHour?: number;
    configured?: boolean;
    narratorPreference?: string;
    eventPreference?: { id: string; text: string };
    focusCharacterIds?: string[];
    pendingAutoSleep?: boolean;
  }) => DailyChronicleState;
  markDailyEventEngaged?: (eventId: string) => DailyWorldEvent | null;
  planDailyChronicleDay?: (options?: {
    force?: boolean;
    mapEventCountOverride?: number;
    signal?: AbortSignal;
  }) => Promise<DailyWorldEvent[]>;
  settleDailyChronicleDay?: (options?: {
    signal?: AbortSignal;
    onStreamDelta?: (accumulatedPreview: string) => void;
  }) => Promise<DailyChronicleChapter>;
  completeDailySleepAndWake?: (params: {
    chapter?: DailyChronicleChapter | null;
    skipNextDayEvents?: boolean;
    nextSleepStartHour: number;
    focusCharacterIds: string[];
    narratorPreference: string;
    signal?: AbortSignal;
  }) => Promise<{
    nextDayNumber: number;
    wakeMinutes: number;
    nextDayEvents: DailyWorldEvent[];
  }>;
  reviewDesk?: import("../../lib/reviewDesk").ReviewDesk;
  writeCharacterDossierToScenario?: (character: WorldCharacterState) => void;
  getReusableCharacterProfiles?: () => ReusableCharacterProfileEntry[];
  onOpenCreatorStudio?: () => void;
  creatorPreviewSession?: boolean;
  onExitCreatorPreview?: () => void;
};
