import type { CharacterStatePackageResult, CharacterRoutineGravityRule } from "../types/game";
import { createReviewDesk, reviewDesign, type ReviewTicket } from "../lib/reviewDesk";
import { residentAction, type ProductionChoice } from "../lib/residentPlan";
import { prepareResidents, makeResidents, drawResident, selectedArt, animateResident } from "../lib/residentProduction";
import type { WorldCharacterArtReference } from "../types/game";
import { storyWorldBrief } from "../../shared/publicWorldBackground";
import { trimDialogueHistoryByRounds } from "../../shared/dialogueHistory";
import { configured } from "../lib/modelConnection";
import { eventPool, type Journey } from "../../shared/journey";
import { prepareOpeningPresence } from "./sceneSession/openingPresence";
import { stageRegionCommit } from "./sceneSession/regionCommit";
import { createSessionWork, restoredBackgroundTasks } from "./sceneSession/sessionWork";
import { panoramaRequestUrl } from "../lib/panoramaDisplay";
import type {
  ActionOption,
  ActionResolution,
  ActiveDirectedEvent,
  BackgroundGenerationTask,
  BackgroundGenerationTaskKind,
  CharacterStateCandidatePlan,
  DialogueHotspotPayload,
  DialogueTurn,
  DirectedEventTurnResult,
  DirectorCard,
  DirectorEventBoard,
  HistoryEntry,
  LightSceneDirectorPlan,
  LightSceneHotspotPlacement,
  LightSceneRegistryPlan,
  LiveWorldEvent,
  LiveWorldEventStatus,
  ProviderRequestTrace,
  RegionActionPayload,
  RuntimeEventPerformanceCue,
  RuntimeRegionGenerationTiming,
  Scenario,
  SceneEventParticipant,
  SceneHotspot,
  SceneImageVariant,
  SceneMapEdge,
  SceneMapNode,
  SceneMapPlacement,
  SceneSnapshot,
  StatusPanelLogEntry,
  StatusPanelValues,
  VisualGenerationMode,
  WorldCharacterState,
  WorldExtensions,
  WorldSaveData,
  WorldSaveSession,
  WorldState,
  WorldStateUpdate,
} from "../types/game";
import { writeLocalAutosave, type SaveReceipt } from "../lib/localWorldSaves";
import type { GameSettings } from "../config/defaultSettings";
import {
  deleteGeneratedImage,
  generateBreachVisualOverride,
  generateCharacterDesignImage,
  generateCharacterStatePackage,
  generateDialogueLine,
  generateInteractionCgImage,
  generateRegionPatch,
  getProviderRequestTrace,
  persistClientImage,
  placeLightSceneHotspots,
  placeOpeningHotspots,
  planDirectorCards,
  planEntryTransition,
  planLightSceneBlueprint,
  planLightSceneDirectorEvent,
  planLightSceneRegistry,
  planRuntimeEventMines,
  planRuntimeRegion,
  planResident,
  checkResidentPlanner,
  requestDailyChroniclePlanDay,
  requestDailyChronicleSettleDay,
  resolveDirectedEventTurn,
  resolveRegionAction,
  suggestLightInteractionHotspots,
  suggestPreloadEntry,
  type EntryTransitionPlan,
  type SceneTransitionReferenceImage,
  writeWorldSave,
} from "../lib/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SESSION_STORAGE_VERSION,
  WORLD_SAVE_SESSION_VERSION,
  cleanSceneCollectionImageOwnership,
  clearStoredSceneSession,
  createStoredScenes,
  createWorldSaveSignature,
  sameWorldSaveSignature,
  deriveWorldCharactersFromScenes,
  isValidWorldSession,
  loadInitialStoredSceneSession,
  loadStoredSceneSession,
  matchesImmediateSave,
  persistStoredSceneSession,
  type StoredSceneSession,
} from "./sceneSession/sessionPersistence";
import {
  appendWorldRumor,
  applyWorldCharacterUpdates,
  applyWorldUpdates,
  createInitialWorldState,
  isNewQuestOffer,
  mergeLiveWorldEventsInState,
  normalizeWorldState,
  setLiveWorldEventStatusInState,
  transferSharedStorageItem as transferSharedStorageWorldItem,
  type SharedStorageTransferDirection,
} from "../lib/worldState";
import {
  addRuntimeEventMines,
  advanceActiveDirectedEventTurn,
  appendStatusLogRecentEvents,
  appendWorldUpdateRecentEvents,
  beginDirectorDeckRefresh,
  calculateEventMineBudget,
  compactEventBoardForContextBudget,
  createEmptyEventBoard,
  drawDirectorCard,
  expireDirectorCard,
  finishDirectorDeckRefresh,
  getDirectorDeckRefreshNeed,
  markDirectorCardUsed,
  markDirectorDeckDirty,
  normalizeEventBoard,
  triggerRuntimeEventMineById,
} from "../lib/eventBoard";
import {
  ROOT_MAP_SPACE_ID,
  createWorldExtensionsFromScenario,
  normalizeWorldExtensions,
} from "../lib/worldExtensions";
import { prepareScenarioForPlayOrSave } from "../lib/scenarioDefaults";
import {
  buildFallbackScenarioFromSession,
  didEventBoardMemoryChange,
  mergeStatusValuesForCharacterPrompt,
  pickCharacterStatusValues,
  stripStatusUpdateTargetFields,
} from "./sceneSession/sessionContext";
import {
  applyStatusUpdates,
  createInitialStatusValues,
  mergeStatusValues,
  normalizeStatusPanel,
} from "../lib/statusPanel";
import {
  getActiveImage,
  getSegmentImageIndex,
  getUsableImageVariants,
  hasExplicitOwnedImage,
  imageBelongsToScene,
} from "./sceneSession/imageVariants";
import {
  getMissingImageIndexes,
  hasImageForIndex,
  recoverCompletedGeneratedScene,
  recoverGeneratedEntranceHotspots,
  recoverGeneratedSceneCollection,
  sceneHasPendingEntryGeneration,
  shouldAutoPreloadNextScene,
  shouldRefreshImageForVisualAction,
} from "./sceneSession/sceneRecovery";
import {
  findLatestCompatibleCreatorMapScenario,
  findLatestCreatorMapScenarioForWorldExtensions,
  mergeCompleteCreatorIllustratedMapsIntoWorldExtensions,
  mergeWorldExtensionsForCreatorOpenings,
} from "../lib/openingWorld/maps";
import {
  DEFAULT_INTERACTION_MINUTES,
  WORLD_ENERGY_ENABLED,
  describeWorldTimePhase,
  formatWorldDuration,
  normalizeWorldRuntime,
  registerWorldRestAnchor,
  restAtWorldAnchor,
  settleWorldRuntimeAction,
  type WorldRuntimeAction,
} from "../lib/worldRuntime";
import {
  applyMechanicalScenePresence,
  normalizeSceneObjectsForWorldRules,
  normalizeSceneWithPresenceLedger,
} from "../lib/scenePresence";
import {
  createLightSceneHotspots,
  createLightSceneObjectRecords,
  ensureLightSceneObjectHotspots,
  ensureLightScenePlacementCoverage,
  isNonNullable,
  lightScenePickupHotspotNeedsVisual,
} from "./sceneSession/lightPlacement";
import { PLAY_EXTRAS_ENABLED } from "../lib/playFeatures";
import {
  bindSceneResourceEcology,
  createSceneResourceEcology,
  getCurrentResourcePickupItems,
  markResourceHotspotCollected,
  refreshRenewableResourcesInScenes,
} from "../lib/resourceEcology";
import {
  hasFormalCharacterSchedule,
  mergeRegionCharacters,
  projectCharacterPresenceToScenes,
  settleCharacterSchedules,
} from "../lib/characterSchedules";
import {
  applyInventoryItemAction,
  getEffectivePlayerStatusValues,
  hydrateWorldStateGameplay,
  type InventoryItemAction,
} from "../lib/gameplayItems";
import {
  WITNESS_MEMORY_MARK,
  appendWitnessMemory,
  createWorldCharacterId,
  findWorldCharacterEntryForHotspot,
  isFollowingPlayer,
  isNavigationCharacterName,
  isNavigationHotspot,
  registerScenarioCharacterProfiles,
} from "../lib/worldCharacters";
import {
  composeCharacterSettingText,
  createSceneActivityLocation,
  migrateCharacterDossierFromRuntimeSources,
  normalizeActivityLocations,
} from "../lib/characterDossiers";
import { getWorldEntityRegistrySignature, syncWorldEntityRegistryInState } from "../lib/worldEntities";
import {
  createOpeningEventMineDraftForScene,
  ensureSceneOpeningAnchorHotspot,
  getRuntimeEventMineCandidateScenes,
  isCurrentRuntimeEventMineScene,
  isSceneAvailableForRuntimeEventMine,
} from "./sceneSession/sceneEvents";
import { deriveTextContextBudget, estimateTextTokens } from "../lib/contextBudget";
import { repairWorldSaveSession } from "../lib/worldSaveRepair";
import {
  applyPreloadSuggestionToResolution,
  clamp01,
  clampUnit,
  createAutoPreloadRegionAction,
  createMapEdge,
  createMapFloorLabel,
  findGraphPosition,
  hasUsablePreloadSelection,
  inferMapPlacementFromAction,
  normalizeMapPlacement,
  visitSceneNodes,
} from "./sceneSession/mapCoordinates";
import {
  applyReturnHotspotPlacement,
  createBackgroundTaskId,
  createHotspotId,
  createNavigationHotspotLabel,
  createPendingRegionHotspot,
  createRegionHotspot,
  createReturnHotspot,
  createSelectionFromTextureRect,
  getBaseSceneImage,
  getHotspotLabel,
  getNextSceneVersionName,
  getRegionBackgroundTaskKind,
  getRegionBackgroundTaskLabel,
  getRegionEntrySceneMode,
  getSceneGenerationModeLabel,
  mergeHotspotsById,
  mergeProviderRequestTraces,
  normalizeHotspotPickupPatchForSceneWriteback,
  patchHotspotById,
  shouldApplyReturnHotspotPlacement,
  textureRectToWorldBounds,
  textureRectToWorldPosition,
  upsertHotspotById,
} from "./sceneSession/regionHotspots";
import {
  getHotspotCharacterStateLabel,
  getVisibleStatePackageCharacterIds,
  isRuntimeRegionCharacterScene,
  registerSceneHotspotCharacters,
} from "./sceneSession/hotspotCharacters";
import {
  enrichDirectorDiscoveryHotspot,
  findDirectedEventTargetHotspot,
  getDirectorCardSceneCard,
} from "./sceneSession/directorCards";
import {
  applyEntryTransitionPlanToScene,
  createFallbackEntryTransitionPlan,
  getEntryTransitionPlanTitle,
  waitForEntryTransitionPlan,
} from "./sceneSession/entryTransition";
import {
  createLocalPatchFromTextureRect,
  createLocalPatchImageUrl,
  createMarkedPanoramaImageUrl,
  cropPanoramaPlacementReference,
  getHotspotWorldPosition,
  loadCanvasImage,
  loadImageAsDataUrl,
} from "./sceneSession/panoramaPatch";
import {
  createDialogueHotspot,
  createLightInteractionHotspot,
  getEntityInteractionContent,
  getEntityInteractionLabel,
  isHotspotCharacterLike,
  normalizeInteractionMode,
  normalizeInteractiveEntityKind,
  normalizeSelectedInventoryItemIds,
} from "./sceneSession/interactionTargets";
import { getNextPanoramaReferenceLineage, getPanoramaReferenceDepth } from "../lib/panoramaLineage";
import { generateSceneImage, openSceneStream, readSceneStream } from "../services/sceneActionService";
import {
  appendTurnPerformanceToScene,
  applySceneDirectorPlanToScene,
  createLightSceneDirectorMineDraft,
  findLightSceneDirectorAnchorHotspot,
  getDirectorEntityForCandidate,
  sceneHasLightSceneDirectorEvent,
  skipTurnPerformanceForScene,
} from "./sceneSession/sceneDirection";
import { createPickupWorldUpdate, getHotspotPickupAvailability } from "../lib/pickup";
import {
  advanceCharactersForTime,
  findSceneRoute,
  getCharacterActiveRoutineStatus,
  getCharacterScheduleDialogueGuidance,
  isPrivateBedroomScene,
  pickWalkOffDestinationSceneId,
  describeDialogueMovement,
  previewDialogueTurnClockTransition,
  summarizeSceneMovementEventsForScene,
  syncFollowingCharactersToScene,
} from "../lib/characterMovement";
import {
  applyStoryPreferences,
  eventForSpeakers,
  createInitialDailyChronicleState,
  storyPreference,
  computeNextAutoSleepMinutes,
  computeSleepSettlementAdvance,
  formatAwakeWindowLabel,
  normalizeDailyChronicleState,
  type DailyChronicleChapter,
  type DailyChronicleState,
  normalizeDailyMapEventCount,
  type DailyWorldEvent,
} from "../../shared/dailyChronicle";
import {
  advanceDoorstepChase,
  applyDailyEvolutionsToCharacters,
  buildNightlyStoryContext,
  computeAllCharacterAwakeOverlaps,
  ensureMapEventActorsPresent,
  findDailyEventForScene,
  nightlyReplyText,
  noteImmediateStatus,
  recordDailyDialogueTurn,
  stampPlannedDailyEventTimings,
} from "../lib/dailyChronicleRuntime";
import { settleGameplayRuleAction } from "../lib/gameplayRules";
import {
  appendObjectInteractionTurn,
  interactionCgErrorMessage,
  shouldAutoDrawInteractionCg,
} from "../../shared/interactionCg";
import {
  characterProfileMatchKey,
  findScenarioCharacterProfile,
  findWorldCharacterRecordId,
} from "./sceneSession/characterLookup";
import { evaluateDialogueGameplayAction, findDialogueGameplayActor } from "../lib/dialogueGameplay";
import {
  deriveCharacterFamiliarityLabel,
  resolveEffectiveCharacterMood,
  type DialogueActionIntent,
  type DialogueEraActionContext,
  type DialogueEraConsequences,
  type DialogueMoodChange,
  type DialogueSceneLeave,
  type DialogueWorkDecision,
} from "../../shared/eraConsequences";
import {
  fieldNotesForActor,
  appendStageFieldNote,
  appendStorytellerRipple,
  buildAmbientWorldPulse,
  commitStorytellerEventFired,
  evaluateStorytellerTrigger,
  normalizeProactiveGreetingFrequency,
  normalizeProactiveGreetingInterval,
  normalizeStorytellerState,
  pickNearbyWandererForGentleArrival,
  recordQuietExplorationStep,
  type ProactiveGreetingFrequency,
  type ProactiveGreetingInterval,
  type StorytellerTriggerPlan,
} from "../../shared/worldStoryteller";
import {
  resolveSceneEventParticipantHotspot,
  resolveSceneEventStatusUpdateTargets,
} from "./sceneSession/eventParticipants";
import { buildMultiCharacterScheduleGuidance } from "../lib/multiCharacterDialogue";
import { contactNote, rememberContact, spokenCharacterIds } from "../lib/characterContact";
import {
  buildStageWorldFactAnchor,
  buildStorytellerActorBriefs,
  collectStorytellerReachablePlaces,
  getAdjacentPlayableScenes,
  hasPlayableSceneVisual,
} from "../lib/storytellerRuntime";
import { validateStageDepartCommands, validateStageMoveCommand } from "../../shared/stageDirectorHarness";
import { resolveCharacterDesignKey } from "../../shared/characterPatchFreshness";
import { creationCharacterPlacement } from "../lib/worldCreation";
import {
  buildDeferredCharacterStateCandidates,
  selectDeferredCharacterPackageBatch,
} from "../lib/deferredCharacterPackages";
import {
  createFastEntryResolution,
  findReusableLocationScene,
  shouldUseNaturalPanoramaBranch,
  withNaturalEntryImageGuidance,
} from "./sceneSession/entryDesign";
import {
  applyLightSceneBlueprintToScene,
  createLightSceneBlueprintFallback,
  ensurePlayableLightSceneRegistry,
  isWeakLightSceneFixedObject,
  lightSceneBlueprintToEntryTransitionPlan,
} from "./sceneSession/lightBlueprint";
import {
  applyLightSceneRegistryPresence,
  buildScenarioProfileFromLightSceneCharacter,
  characterNeedsInitialArt,
  mergeGeneratedReferenceIntoCharacter,
  upsertLightSceneCharacterRecords,
} from "./sceneSession/lightCharacters";
import { evaluateNavigationGate, evaluateSceneNavigationGate } from "../lib/navigationGate";
import type { InvitationRun } from "../../shared/characterInvitation";
import { invitationStep, type InviteCommand } from "../lib/characterInvitation";
import {
  cloneOpeningSceneSnapshots,
  composeGeneratedRegionOpeningScene,
  createOpeningMapEdges,
  createOpeningMapNodes,
} from "./sceneSession/openingSession";
import { createOpeningFirstMomentCue } from "./sceneSession/openingCue";
import {
  appendWithOverlap,
  createProvisionalScene,
  normalizeStreamText,
  sceneWithNarrativeText,
} from "./sceneSession/provisionalScene";
import { creationDraft } from "../lib/creationDraftStorage";
import { layerNumber, worldLayers } from "../../shared/worldLayers";
import { formatOpeningPremiseSummaryForPrompt } from "../../shared/worldOpening";

type GameState = "home" | "generating_intro" | "playing";

export type GenerationPhase =
  | "scene"
  | "region"
  | "region_submit"
  | "dialogue"
  | "character_package"
  | null;

export type ResolutionUpdateContext = {
  sceneId?: string | null;
  locationKey?: string | null;
  source?: "action" | "dialogue" | "region" | "system";
  sourceLabel?: string;
  characterId?: string | null;
  characterName?: string | null;
};

type UseSceneSessionArgs = {
  scenarios: Scenario[];
  selectedScenarioId: string;
  settings: GameSettings;
  setSelectedScenarioId?: (scenarioId: string) => void;
};

type CommitSceneOptions = {
  isInitial?: boolean;
  forceImage?: boolean;
  skipImageGeneration?: boolean;
  forceNewMapNode?: boolean;
  autoCharacterStatePackage?: boolean;
  transitionVisualScene?: SceneSnapshot | null;
  transitionReferenceImage?: SceneTransitionReferenceImage;
};

export type PendingQuestOffer = {
  update: WorldStateUpdate;
  context?: ResolutionUpdateContext;
};

export type SceneActionResult = {
  scene: SceneSnapshot;
  resolution?: ActionResolution;
};

const BACKGROUND_TASK_CANCEL_REMOVES_HOTSPOT_KINDS = new Set<BackgroundGenerationTaskKind>([
  "enter_scene",
  "region_note",
  "visual_patch",
  "dialogue_hotspot",
]);

type WorldSaveMode = "manual" | "auto" | "recovery";

type WorldSaveOverrides = Partial<WorldSaveSession>;

function perfNow() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function logPerf(label: string, startedAt: number, extra?: Record<string, unknown>) {
  const durationMs = Math.round(perfNow() - startedAt);
  console.log(`[perf:${label}] ${durationMs}ms`, extra || {});
}

export type SceneMovementNotice = {
  id: string;
  characterId: string;
  characterName: string;
  direction: "arrived" | "departed";
  sceneId: string;
  targetSceneName?: string;
  destinationName?: string;
  reason: "free" | "schedule" | "gravity" | "visit" | "approach" | "sleep";
  createdAt: number;
};

export function useSceneSession({
  scenarios,
  selectedScenarioId,
  settings,
  setSelectedScenarioId,
}: UseSceneSessionArgs) {
  const [restoredSession, setRestoredSession] = useState<StoredSceneSession | null>(
    () => loadInitialStoredSceneSession(selectedScenarioId),
  );
  const [gameState, setGameState] = useState<GameState>(
    () => restoredSession?.gameState || "home",
  );
  const [scenesById, setScenesById] = useState<Record<string, SceneSnapshot>>(
    () => restoredSession?.scenesById || {},
  );
  const [sceneOrder, setSceneOrder] = useState<string[]>(
    () => restoredSession?.sceneOrder || [],
  );
  const [sceneMapNodes, setSceneMapNodes] = useState<SceneMapNode[]>(
    () => restoredSession?.sceneMapNodes || [],
  );
  const [sceneMapEdges, setSceneMapEdges] = useState<SceneMapEdge[]>(
    () => restoredSession?.sceneMapEdges || [],
  );
  const [currentSceneId, setCurrentSceneId] = useState<string | null>(
    () => restoredSession?.currentSceneId || null,
  );
  const [currentSegmentIndex, setCurrentSegmentIndex] = useState(
    () => restoredSession?.currentSegmentIndex || 0,
  );
  const [currentPageIndex, setCurrentPageIndex] = useState(
    () => restoredSession?.currentPageIndex || 0,
  );
  const [inputValue, setInputValue] = useState(() => restoredSession?.inputValue || "");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationPhase, setGenerationPhase] = useState<GenerationPhase>(null);
  const [backgroundTasks, setBackgroundTasks] = useState<BackgroundGenerationTask[]>(
    () => restoredBackgroundTasks(restoredSession?.backgroundTasks),
  );
  const cancelledBackgroundTaskIdsRef = useRef(new Set<string>());
  const [refreshingImageSceneIds, setRefreshingImageSceneIds] = useState<string[]>([]);
  const [sceneGenerationError, setSceneGenerationError] = useState<string | null>(null);
  const [lastInitialAction, setLastInitialAction] = useState<{
    action: string;
    scenario: Scenario;
  } | null>(null);
  const [imageRefreshError, setImageRefreshError] = useState<{
    sceneId: string;
    message: string;
  } | null>(null);
  const [choiceFeedback, setChoiceFeedback] = useState<string | null>(
    () => restoredSession?.choiceFeedback || null,
  );
  const [pendingQuestOffer, setPendingQuestOffer] = useState<PendingQuestOffer | null>(null);
  const [currentGameSeed, setCurrentGameSeed] = useState(
    () => restoredSession?.currentGameSeed || 0,
  );
  const [storyLog, setStoryLog] = useState<HistoryEntry[]>(
    () => restoredSession?.storyLog || [],
  );
  const [statusValues, setStatusValues] = useState<StatusPanelValues>(
    () => restoredSession?.statusValues || {},
  );
  const [statusLog, setStatusLog] = useState<StatusPanelLogEntry[]>(
    () => restoredSession?.statusLog || [],
  );
  const [worldCharacters, setWorldCharacters] = useState<Record<string, WorldCharacterState>>(
    () => restoredSession?.worldCharacters || {},
  );
  const [worldState, setWorldState] = useState<WorldState>(
    () => normalizeWorldState(restoredSession?.worldState),
  );
  const [eventBoard, setEventBoard] = useState<DirectorEventBoard>(
    () => normalizeEventBoard(restoredSession?.eventBoard),
  );
  const [worldExtensions, setWorldExtensions] = useState<WorldExtensions>(
    () => normalizeWorldExtensions(restoredSession?.worldExtensions),
  );
  const [runtimeEventPerformanceCue, setRuntimeEventPerformanceCue] =
    useState<RuntimeEventPerformanceCue | null>(null);
  const [recentSceneMovements, setRecentSceneMovements] = useState<SceneMovementNotice[]>([]);
  const dismissSceneMovement = useCallback((id?: string) => {
    setRecentSceneMovements((current) => (id ? current.filter((item) => item.id !== id) : []));
  }, []);
  const [ambientWorldPulse, setAmbientWorldPulse] = useState<string | null>(null);
  const dismissAmbientWorldPulse = useCallback(() => setAmbientWorldPulse(null), []);
  const recentVisitedEmptyScenesRef = useRef<string[]>([]);
  const recentLocalMovementsRef = useRef<string[]>([]);
  const [activeWorldSaveId, setActiveWorldSaveId] = useState<string | null>(
    () => restoredSession?.activeWorldSaveId || null,
  );
  const [activeWorldSaveName, setActiveWorldSaveName] = useState<string | null>(
    () => restoredSession?.activeWorldSaveName || null,
  );
  const [lastWorldSavedAt, setLastWorldSavedAt] = useState<string | null>(
    () => restoredSession?.lastWorldSavedAt || null,
  );
  const [snapshotFailed, setSnapshotFailed] = useState(false);
  const [worldSaveStatus, setWorldSaveStatus] = useState<{
    state: "idle" | "saving" | "saved" | "loading" | "error";
    message: string | null;
  }>({ state: "idle", message: null });
  useEffect(() => {
    if (worldSaveStatus.state !== "saved") return;
    const timer = window.setTimeout(() => {
      setWorldSaveStatus((current) =>
        current.state === "saved" ? { state: "idle", message: null } : current,
      );
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [worldSaveStatus.state, worldSaveStatus.message]);
  const [sessionScenarioId, setSessionScenarioId] = useState(
    () => restoredSession?.selectedScenarioId || selectedScenarioId,
  );
  const [logOpen, setLogOpen] = useState(false);
  const [sceneMapOpen, setSceneMapOpen] = useState(false);
  const [actionPanelOpen, setActionPanelOpen] = useState(false);
  const inFlightLightInteractionKeysRef = useRef(new Set<string>());
  const inFlightRuntimeDirectorKeyRef = useRef<string | null>(null);
  const inFlightDirectorDeckRefreshRef = useRef<{
    discovery: string | null;
    revisit: string | null;
  }>({ discovery: null, revisit: null });
  const deferredCharacterPackageSceneIdsRef = useRef(new Set<string>());
  const deferredCharacterPackageRetryAtRef = useRef(new Map<string, number>());
  const [deferredCharacterPackageQueueVersion, setDeferredCharacterPackageQueueVersion] = useState(0);
  const autoPreloadSceneIdsRef = useRef(new Set<string>());
  const pendingEntryHotspotsBySceneRef = useRef(new globalThis.Map<string, SceneHotspot[]>());
  const latestSessionRef = useRef<StoredSceneSession | null>(null);
  const immediateSaveRef = useRef<StoredSceneSession | null>(null);
  const [sessionWork] = useState(createSessionWork);
  const [reviewDesk] = useState(createReviewDesk);
  const saveQueue = sessionWork.saves;
  const lastSavedSignatureRef = useRef<readonly string[] | null>(null);
  const suppressNextAutoSaveRef = useRef(false);
  const activeWorldSaveIdRef = useRef(activeWorldSaveId);
  const activeWorldSaveNameRef = useRef(activeWorldSaveName);
  const lastWorldSavedAtRef = useRef(lastWorldSavedAt);
  const sessionScenarioIdRef = useRef(sessionScenarioId);
  const gameStateRef = useRef(gameState);
  const storyLogRef = useRef(storyLog);
  const statusValuesRef = useRef(statusValues);
  const worldCharactersRef = useRef(worldCharacters);
  const worldStateRef = useRef(worldState);
  const eventBoardRef = useRef(eventBoard);
  const worldExtensionsRef = useRef(worldExtensions);

  useEffect(() => {
    activeWorldSaveIdRef.current = activeWorldSaveId;
  }, [activeWorldSaveId]);

  useEffect(() => {
    activeWorldSaveNameRef.current = activeWorldSaveName;
  }, [activeWorldSaveName]);

  useEffect(() => {
    lastWorldSavedAtRef.current = lastWorldSavedAt;
  }, [lastWorldSavedAt]);

  useEffect(() => {
    sessionScenarioIdRef.current = sessionScenarioId;
  }, [sessionScenarioId]);

  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  useEffect(() => {
    storyLogRef.current = storyLog;
  }, [storyLog]);

  useEffect(() => {
    statusValuesRef.current = statusValues;
  }, [statusValues]);

  useEffect(() => {
    worldCharactersRef.current = worldCharacters;
  }, [worldCharacters]);

  useEffect(() => {
    worldStateRef.current = worldState;
  }, [worldState]);

  useEffect(() => {
    setPendingQuestOffer((current) =>
      current?.context?.sceneId && current.context.sceneId !== currentSceneId ? null : current,
    );
  }, [currentSceneId]);

  useEffect(() => {
    eventBoardRef.current = eventBoard;
  }, [eventBoard]);

  useEffect(() => {
    worldExtensionsRef.current = worldExtensions;
  }, [worldExtensions]);

  // Only the fallback uses a save name. Assigning the first slot must not
  // rebuild a real world card and trigger status and scene initialization.
  const sourceScenario = useMemo(() =>
    scenarios.find(item => item.id === sessionScenarioId) ??
    scenarios.find(item => item.id === selectedScenarioId),
    [scenarios, selectedScenarioId, sessionScenarioId],
  );
  const preparedScenario = useMemo(() =>
    sourceScenario ? prepareScenarioForPlayOrSave(sourceScenario) : null,
    [sourceScenario],
  );
  const baseScenario = useMemo(() =>
    preparedScenario ?? buildFallbackScenarioFromSession(restoredSession, activeWorldSaveName || "当前存档世界"),
    [preparedScenario, restoredSession, activeWorldSaveName],
  );

  const journey = worldState.journey;
  const activeScenario = useMemo(() => journey && baseScenario ? {
    ...baseScenario, playerIdentity: journey.identity, startingLocation: journey.location,
    openingSceneScript: journey.script,
  } : baseScenario, [baseScenario, journey]);

  const applyResolutionStatusUpdates = useCallback(
    (
      scenario: Scenario | null | undefined,
      updates: ActionResolution["statusUpdates"] | null | undefined,
      context?: ResolutionUpdateContext,
    ) => {
      if (!updates?.length || !scenario) return;

      const itemsById = new Map(
        normalizeStatusPanel(scenario).items.map((item) => [item.id, item]),
      );
      const globalUpdates: ActionResolution["statusUpdates"] = [];
      const characterUpdatesByTarget = new Map<
        string,
        {
          updates: ActionResolution["statusUpdates"];
          context: ResolutionUpdateContext;
        }
      >();
      for (const update of updates) {
        const item = itemsById.get(String(update.itemId || ""));
        if (!item) continue;
        if ((item.group || "player") === "character") {
          const requestedId = String(update.targetCharacterId || context?.characterId || "").trim();
          const requestedName = String(update.targetCharacterName || context?.characterName || "").trim().toLowerCase();
          const knownCharacters: Record<string, WorldCharacterState> = worldCharactersRef.current || {};
          const targetEntry = Object.entries(knownCharacters).find(([id, character]) =>
            Boolean(requestedId && (id === requestedId || character.profileId === requestedId)) ||
            Boolean(requestedName && character.name.trim().toLowerCase() === requestedName),
          );
          if (!targetEntry) continue;
          const [targetCharacterId, targetCharacter] = targetEntry;
          const targetKey = String(targetCharacterId);
          const existing = characterUpdatesByTarget.get(targetKey);
          const targetContext: ResolutionUpdateContext = {
            ...context,
            characterId: targetCharacterId,
            characterName: targetCharacter.name,
            sourceLabel:
              targetCharacter.name ||
              context?.sourceLabel ||
              context?.characterName ||
              targetKey,
          };
          const cleanUpdate = stripStatusUpdateTargetFields(update);
          if (existing) {
            existing.updates.push(cleanUpdate);
          } else {
            characterUpdatesByTarget.set(targetKey, {
              updates: [cleanUpdate],
              context: targetContext,
            });
          }
          continue;
        }
        globalUpdates.push(update);
      }

      if (globalUpdates.length) {
        const result = applyStatusUpdates(scenario, statusValuesRef.current, globalUpdates);
        statusValuesRef.current = result.values;
        setStatusValues(result.values);
        if (result.logs.length) {
          setStatusLog((prev) => [...prev, ...result.logs].slice(-80));
          const nextEventBoard = appendStatusLogRecentEvents(
            eventBoardRef.current,
            result.logs,
            context,
          );
          eventBoardRef.current = nextEventBoard;
          setEventBoard(nextEventBoard);
        }
      }

      for (const { updates: characterUpdates, context: targetContext } of characterUpdatesByTarget.values()) {
        if (!characterUpdates.length || !targetContext.characterId) continue;
        const now = Date.now();
        const characterId = targetContext.characterId;
        const previousCharacters = worldCharactersRef.current || {};
        const existing = previousCharacters[characterId];
        if (!existing) continue;
        const result = applyStatusUpdates(
          scenario,
          pickCharacterStatusValues(scenario, existing?.statusValues),
          characterUpdates,
        );
        const characterLogs = result.logs;
        const nextCharacter: WorldCharacterState = {
          ...existing,
          id: characterId,
          name: targetContext.characterName || existing.name || characterId,
          currentSceneId: existing.currentSceneId ?? targetContext.sceneId ?? null,
          currentLocationKey: existing.currentLocationKey ?? targetContext.locationKey ?? null,
          statusValues: pickCharacterStatusValues(scenario, result.values),
          ...(characterLogs.length ? { immediateStatus: noteImmediateStatus(existing,
            worldStateRef.current.dailyChronicle?.dayNumber ?? 1, characterLogs.map(log => log.itemId)) } : {}),
          mobilityMode: existing.mobilityMode || "fixed",
          importance: existing.importance || "temporary",
          autoMove: existing.autoMove ?? false,
          source: existing.source || "manual",
          updatedAt: now,
          lastSeenAt: now,
        };
        const nextCharacters = {
          ...previousCharacters,
          [characterId]: nextCharacter,
        };
        worldCharactersRef.current = nextCharacters;
        setWorldCharacters((previous) => {
          const currentExisting = previous[characterId];
          return {
            ...previous,
            [characterId]: {
              ...(currentExisting || {}),
              ...nextCharacter,
            },
          };
        });

        if (characterLogs.length) {
          setStatusLog((prev) => [...prev, ...characterLogs].slice(-80));
          const nextEventBoard = appendStatusLogRecentEvents(
            eventBoardRef.current,
            characterLogs,
            {
              ...targetContext,
              sourceLabel: targetContext.sourceLabel || targetContext.characterName || characterId,
            },
          );
          eventBoardRef.current = nextEventBoard;
          setEventBoard(nextEventBoard);
        }
      }
    },
    [],
  );

  useEffect(() => {
    // The temporary fallback card has no status schema. Merging it during
    // library loading would erase the restored save's flags before the real
    // world card arrives.
    if (!activeScenario || !scenarios.some((scenario) => scenario.id === activeScenario.id)) return;
    setStatusValues((current) => {
      const nextValues = mergeStatusValues(activeScenario, current);
      if (JSON.stringify(current) === JSON.stringify(nextValues)) return current;
      statusValuesRef.current = nextValues;
      return nextValues;
    });
    setWorldState((current) => {
      const normalized = normalizeWorldState(current, activeScenario);
      // Loading a world card must not rewind a running save with an empty backpack.
      if (gameStateRef.current !== "home" && sessionScenarioIdRef.current === activeScenario.id) {
        // Reopening the same card can recreate the schema without changing any saved values.
        return JSON.stringify(current) === JSON.stringify(normalized) ? current : normalized;
      }
      const initial = createInitialWorldState(activeScenario);
      if (
        normalized.inventory.length ||
        normalized.quests.length ||
        normalized.clues.length
      ) {
        return normalized;
      }
      return initial;
    });
  }, [activeScenario, scenarios]);

  useEffect(() => {
    const directSession = loadStoredSceneSession(selectedScenarioId);
    const nextSession =
      directSession ||
      (gameStateRef.current !== "home"
        ? loadInitialStoredSceneSession(selectedScenarioId)
        : null);
    setRestoredSession(nextSession);
    setPendingQuestOffer(null);
    if (!nextSession) {
      if (
        sessionScenarioIdRef.current === selectedScenarioId &&
        gameStateRef.current !== "home"
      ) {
        return;
      }
      setGameState("home");
      setSessionScenarioId(selectedScenarioId);
      setScenesById({});
      setSceneOrder([]);
      setSceneMapNodes([]);
      setSceneMapEdges([]);
      setCurrentSceneId(null);
      setCurrentSegmentIndex(0);
      setCurrentPageIndex(0);
      setInputValue("");
      setCurrentGameSeed(0);
      setStoryLog([]);
      statusValuesRef.current = {};
      setStatusValues({});
      setStatusLog([]);
      setWorldCharacters({});
      setWorldState(normalizeWorldState(null));
      setEventBoard(createEmptyEventBoard());
      worldExtensionsRef.current = normalizeWorldExtensions(null);
      setWorldExtensions(worldExtensionsRef.current);
      setActiveWorldSaveId(null);
      setActiveWorldSaveName(null);
      setLastWorldSavedAt(null);
      activeWorldSaveIdRef.current = null;
      activeWorldSaveNameRef.current = null;
      lastWorldSavedAtRef.current = null;
      setWorldSaveStatus({ state: "idle", message: null });
      setChoiceFeedback(null);
      setSceneGenerationError(null);
      setImageRefreshError(null);
      setActionPanelOpen(false);
      setSceneMapOpen(false);
      setGenerationPhase(null);
      setRecentSceneMovements([]);
    setAmbientWorldPulse(null);
    recentVisitedEmptyScenesRef.current = [];
    recentLocalMovementsRef.current = [];
    setBackgroundTasks([]);
      setRefreshingImageSceneIds([]);
      inFlightLightInteractionKeysRef.current.clear();
      inFlightRuntimeDirectorKeyRef.current = null;
      pendingEntryHotspotsBySceneRef.current.clear();
      lastSavedSignatureRef.current = null;
      suppressNextAutoSaveRef.current = false;
      sessionWork.reset();
      setIsGenerating(false);
      return;
    }
    sessionWork.reset();
    setIsGenerating(false);
    if (!directSession && nextSession.selectedScenarioId !== selectedScenarioId) {
      setSelectedScenarioId?.(nextSession.selectedScenarioId);
    }
    setGameState(nextSession.gameState);
    setScenesById(nextSession.scenesById);
    setSceneOrder(nextSession.sceneOrder);
    setSceneMapNodes(nextSession.sceneMapNodes);
    setSceneMapEdges(nextSession.sceneMapEdges);
    setCurrentSceneId(nextSession.currentSceneId);
    setCurrentSegmentIndex(nextSession.currentSegmentIndex);
    setCurrentPageIndex(nextSession.currentPageIndex);
    setInputValue(nextSession.inputValue);
    setCurrentGameSeed(nextSession.currentGameSeed);
    setStoryLog(nextSession.storyLog);
    statusValuesRef.current = nextSession.statusValues || {};
    setStatusValues(nextSession.statusValues || {});
    setStatusLog(nextSession.statusLog || []);
    worldCharactersRef.current = nextSession.worldCharacters || {};
    setWorldCharacters(nextSession.worldCharacters || {});
    worldStateRef.current = normalizeWorldState(nextSession.worldState);
    setWorldState(worldStateRef.current);
    eventBoardRef.current = normalizeEventBoard(nextSession.eventBoard);
    setEventBoard(eventBoardRef.current);
    worldExtensionsRef.current = normalizeWorldExtensions(nextSession.worldExtensions);
    setWorldExtensions(worldExtensionsRef.current);
    setActiveWorldSaveId(nextSession.activeWorldSaveId || null);
    setActiveWorldSaveName(nextSession.activeWorldSaveName || null);
    setLastWorldSavedAt(nextSession.lastWorldSavedAt || null);
    activeWorldSaveIdRef.current = nextSession.activeWorldSaveId || null;
    activeWorldSaveNameRef.current = nextSession.activeWorldSaveName || null;
    lastWorldSavedAtRef.current = nextSession.lastWorldSavedAt || null;
    setWorldSaveStatus({ state: "idle", message: null });
    setSessionScenarioId(nextSession.selectedScenarioId);
    setChoiceFeedback(nextSession.choiceFeedback);
    setSceneGenerationError(null);
    setImageRefreshError(null);
    setActionPanelOpen(false);
    setSceneMapOpen(false);
    setGenerationPhase(null);
    setBackgroundTasks(restoredBackgroundTasks(nextSession.backgroundTasks));
    setRefreshingImageSceneIds([]);
    inFlightLightInteractionKeysRef.current.clear();
    pendingEntryHotspotsBySceneRef.current.clear();
    lastSavedSignatureRef.current = createWorldSaveSignature({
      ...nextSession,
      version: WORLD_SAVE_SESSION_VERSION,
      gameState: "playing",
    });
    suppressNextAutoSaveRef.current = true;
  }, [selectedScenarioId, sessionWork]);

  const sceneHistory = useMemo(
    () => sceneOrder.map((id) => scenesById[id]).filter(Boolean),
    [sceneOrder, scenesById],
  );

  const currentScene = currentSceneId ? scenesById[currentSceneId] || null : null;
  const activeImage = getActiveImage(currentScene, currentSegmentIndex);
  const currentImageUrl = activeImage?.url || "";
  const isImageRefreshing = currentSceneId
    ? refreshingImageSceneIds.includes(currentSceneId)
    : false;
  const sessionProgress = useMemo<StoredSceneSession | null>(() => currentSceneId
    ? {
        version: SESSION_STORAGE_VERSION,
        selectedScenarioId: sessionScenarioId,
        gameState,
        scenesById,
        sceneOrder,
        sceneMapNodes,
        sceneMapEdges,
        currentSceneId,
        currentSegmentIndex,
        currentPageIndex,
        inputValue,
        currentGameSeed,
        storyLog,
        choiceFeedback,
        statusValues,
        statusLog,
        worldCharacters,
        worldState,
        eventBoard,
        worldExtensions,
        backgroundTasks,
      }
    : null, [
    backgroundTasks,
    choiceFeedback,
    currentGameSeed,
    currentPageIndex,
    currentSceneId,
    currentSegmentIndex,
    eventBoard,
    gameState,
    inputValue,
    sceneMapEdges,
    sceneMapNodes,
    sceneOrder,
    scenesById,
    sessionScenarioId,
    statusLog,
    statusValues,
    storyLog,
    worldCharacters,
    worldExtensions,
    worldState,
  ]);
  latestSessionRef.current = sessionProgress
    ? {
        ...sessionProgress,
        activeWorldSaveId: activeWorldSaveIdRef.current,
        activeWorldSaveName: activeWorldSaveNameRef.current,
        activeWorldSaveStorage: "local",
        lastWorldSavedAt: lastWorldSavedAtRef.current,
      }
    : null;

  const persistCurrentSession = useCallback(
    (overrides: Partial<StoredSceneSession> = {}, compareNextCommit = false) => {
      immediateSaveRef.current = null;
      const current = latestSessionRef.current;
      if (!current || current.gameState === "home" || !current.currentSceneId) return;
      const saved = persistStoredSceneSession({
        ...current,
        ...overrides,
        version: SESSION_STORAGE_VERSION,
        scenesById: createStoredScenes(
          recoverGeneratedSceneCollection(
            (overrides.scenesById as Record<string, SceneSnapshot> | undefined) ||
              current.scenesById,
          ),
        ),
        worldCharacters:
          (overrides.worldCharacters as Record<string, WorldCharacterState> | undefined) ||
          current.worldCharacters ||
          {},
        worldState: normalizeWorldState(
          (overrides.worldState as WorldState | undefined) || current.worldState,
        ),
        eventBoard: normalizeEventBoard(overrides.eventBoard || current.eventBoard),
        worldExtensions: normalizeWorldExtensions(overrides.worldExtensions || current.worldExtensions),
      });
      setSnapshotFailed(!saved);
      if (saved && compareNextCommit && (current.backgroundTasks?.length ?? 0) <= 12) {
        immediateSaveRef.current = { ...current, ...overrides };
      }
    },
    [],
  );

  useEffect(() => {
    if (gameState !== "playing" || !currentSceneId) return;
    const currentExtensions = normalizeWorldExtensions(worldExtensionsRef.current);
    const sessionScenario =
      scenarios.find((scenario) => scenario.id === sessionScenarioId) ||
      scenarios.find((scenario) => scenario.id === selectedScenarioId);
    const creatorMapScenario = sessionScenario
      ? findLatestCompatibleCreatorMapScenario(scenarios, sessionScenario)
      : findLatestCreatorMapScenarioForWorldExtensions(scenarios, currentExtensions);
    if (!creatorMapScenario) return;
    const mergedExtensions = mergeCompleteCreatorIllustratedMapsIntoWorldExtensions({
      scenario: prepareScenarioForPlayOrSave(creatorMapScenario),
      extensions: currentExtensions,
      scenesById,
    });
    const currentMapSnapshot = JSON.stringify({
      mapSpaces: currentExtensions.mapSpaces || [],
      illustratedRegionMaps: currentExtensions.illustratedRegionMaps || [],
    });
    const mergedMapSnapshot = JSON.stringify({
      mapSpaces: mergedExtensions.mapSpaces || [],
      illustratedRegionMaps: mergedExtensions.illustratedRegionMaps || [],
    });
    if (currentMapSnapshot === mergedMapSnapshot) return;

    worldExtensionsRef.current = mergedExtensions;
    setWorldExtensions(mergedExtensions);
    persistCurrentSession({ worldExtensions: mergedExtensions });
  }, [
    currentSceneId,
    gameState,
    persistCurrentSession,
    scenarios,
    scenesById,
    selectedScenarioId,
    sessionScenarioId,
  ]);

  useEffect(() => {
    if (!currentSceneId || !currentScene) return;
    const runtime = normalizeWorldRuntime(worldStateRef.current.runtime);
    const regionId = resolveSceneRuntimeRegionId(
      currentSceneId,
      sceneMapNodes,
      scenesById,
      activeScenario,
    );
    const hasRestObject = (currentScene.hotspots || []).some(
      (hotspot) => hotspot.gameplayFunction === "rest" && hotspot.visible !== false,
    ) || (currentScene.objects || []).some(
      (object) => object.state?.gameplayFunction === "rest",
    );
    const currentAnchor = runtime.restAnchors[regionId];
    if (currentAnchor && (!hasRestObject || currentAnchor.sceneId === currentScene.id)) return;
    const next = registerWorldRestAnchor(worldStateRef.current, {
      regionId,
      sceneId: currentScene.id,
      locationKey: currentScene.locationKey,
      title: currentScene.title || "休息点",
    });
    worldStateRef.current = next;
    setWorldState(next);
  }, [
    activeScenario,
    currentScene,
    currentSceneId,
    sceneMapNodes,
    scenesById,
  ]);

  const normalizeSceneForWorldClosure = useCallback(
    (
      scene: SceneSnapshot,
      options: {
        worldCharacters?: Record<string, WorldCharacterState> | null;
        worldState?: WorldState | null;
        eventBoard?: DirectorEventBoard | null;
        mechanicalPresence?: boolean;
      } = {},
    ) => {
      const recoverySource =
        latestSessionRef.current?.scenesById || scenesById || {};
      const recoveredScene = recoverGeneratedEntranceHotspots(
        recoverCompletedGeneratedScene(scene),
        recoverySource,
      );
      const cleanedScene = normalizeSceneObjectsForWorldRules(
        ensureLightSceneObjectHotspots(recoveredScene),
      );
      const characters = options.worldCharacters || worldCharactersRef.current || {};
      const state = normalizeWorldState(options.worldState || worldStateRef.current);
      const board = options.eventBoard || eventBoardRef.current;
      if (options.mechanicalPresence) {
        return applyMechanicalScenePresence({
          scene: cleanedScene,
          worldCharacters: characters,
          worldState: state,
          eventBoard: board,
        }).scene;
      }
      return normalizeSceneWithPresenceLedger({
        scene: cleanedScene,
        worldCharacters: characters,
        worldState: state,
        eventBoard: board,
      });
    },
    [scenesById],
  );

  useEffect(() => {
    const totalMinutes = normalizeWorldRuntime(worldState.runtime).totalMinutes;
    setScenesById((previous) => {
      const refreshed = PLAY_EXTRAS_ENABLED
        ? refreshRenewableResourcesInScenes(previous, totalMinutes)
        : { changed: false, scenes: previous };
      const resourceScenes = refreshed.changed
        ? Object.fromEntries(
            Object.entries(refreshed.scenes).map(([sceneId, scene]) => [
              sceneId,
              scene === previous[sceneId] ? scene : normalizeSceneForWorldClosure(scene),
            ]),
          )
        : previous;
      const projected = projectCharacterPresenceToScenes({
        worldCharacters: worldCharactersRef.current,
        scenesById: resourceScenes,
        totalMinutes,
      });
      if (projected.worldCharacters !== worldCharactersRef.current) {
        worldCharactersRef.current = projected.worldCharacters;
        setWorldCharacters(projected.worldCharacters);
      }
      if (!refreshed.changed && !projected.changed) return previous;
      return projected.scenesById;
    });
  }, [normalizeSceneForWorldClosure, worldState.runtime]);

  const refreshSceneWorldClosure = useCallback(
    (
      sceneId: string,
      options: {
        mechanicalPresence?: boolean;
        forcePresentCharacterIds?: string[];
      } = {},
    ) => {
      const latestScene = latestSessionRef.current?.scenesById?.[sceneId];
      if (!latestScene) return latestScene || null;
      const recoverableScene = normalizeSceneObjectsForWorldRules(
        ensureLightSceneObjectHotspots(latestScene),
      );
      const normalized = options.mechanicalPresence
        ? applyMechanicalScenePresence({
          scene: recoverableScene,
          worldCharacters: worldCharactersRef.current,
          worldState: worldStateRef.current,
          eventBoard: eventBoardRef.current,
          forcePresentCharacterIds: options.forcePresentCharacterIds,
        })
        : {
            scene: normalizeSceneForWorldClosure(recoverableScene),
            worldCharacters: worldCharactersRef.current,
            changed: true,
          };
      worldCharactersRef.current = normalized.worldCharacters;
      setWorldCharacters(normalized.worldCharacters);
      setScenesById((previous) => {
        const existing = previous[sceneId];
        if (!existing) return previous;
        // The committed session effect persists this update. A replay of this
        // updater must not write an intermediate scene with stale visit data.
        return { ...previous, [sceneId]: normalized.scene };
      });
      return normalized.scene;
    },
    [normalizeSceneForWorldClosure],
  );

  const applyResolutionWorldUpdates = useCallback(
    (
      updates: ActionResolution["worldUpdates"] | null | undefined,
      context?: ResolutionUpdateContext,
      options: { refreshScene?: boolean } = {},
    ) => {
      if (!updates?.length) return;
      const next = hydrateWorldStateGameplay(
        applyWorldUpdates(worldStateRef.current, updates, context),
        activeScenario,
      );
      worldStateRef.current = next;
      setWorldState(next);
      const hasCharacterUpdates = updates.some((update) => update.kind === "character");
      const shouldRefreshSceneClosure = updates.some((update) =>
        update.kind === "character" ||
        update.kind === "inventory" ||
        update.kind === "money" ||
        update.kind === "quest" ||
        update.kind === "clue" ||
        Boolean(update.sourceSceneId || update.sourceLocationKey || update.sourceHotspotId),
      );
      if (hasCharacterUpdates) {
        setWorldCharacters((current) => {
          const next = applyWorldCharacterUpdates(current, updates, {
            ...context,
            scenario: activeScenario,
          });
          worldCharactersRef.current = next;
          return next;
        });
      }
      if (options.refreshScene !== false && context?.sceneId && shouldRefreshSceneClosure) {
        window.setTimeout(() => {
          refreshSceneWorldClosure(context.sceneId!, {
            mechanicalPresence: hasCharacterUpdates,
          });
        }, 0);
      }
      const nextEventBoard = appendWorldUpdateRecentEvents(
        eventBoardRef.current,
        updates,
        context,
      );
      eventBoardRef.current = nextEventBoard;
      setEventBoard(nextEventBoard);
    },
    [activeScenario, refreshSceneWorldClosure],
  );

  const recordWorldRumor = useCallback(
    (locationName: string | null | undefined, summary: string | null | undefined) => {
      const cleaned = String(summary || "").trim();
      if (!cleaned) return;
      const next = appendWorldRumor(worldStateRef.current, {
        locationName: locationName || "某处",
        summary: cleaned,
      });
      if (next === worldStateRef.current) return;
      worldStateRef.current = next;
      setWorldState(next);
      persistCurrentSession({ worldState: next });
    },
    [persistCurrentSession],
  );

  const collectPinnedLiveEventCharacterIds = useCallback(
    (
      state: WorldState | null | undefined,
      characters: Record<string, WorldCharacterState>,
    ): Set<string> => {
      const pinned = new Set<string>();
      const visit = state?.characterInvitation;
      if (visit && visit.phase !== 'done') {
        pinned.add(visit.guide);
        if (visit.host) pinned.add(visit.host);
      }
      for (const ev of state?.liveWorldEvents || []) {
        if (ev.status !== "active" && ev.status !== "seen") continue;
        const candidateIds = new Set<string>();
        if (ev.primaryCharacterId) candidateIds.add(ev.primaryCharacterId);
        for (const beat of ev.openingBeats || []) {
          if (beat.speakerId) candidateIds.add(beat.speakerId);
        }
        for (const rawId of candidateIds) {
          const ch =
            characters[rawId] ||
            Object.values(characters).find(
              (c) => c.id === rawId || c.profileId === rawId,
            );
          if (!ch || isFollowingPlayer(ch)) continue;
          pinned.add(ch.id);
        }
        if (ev.primaryCharacterName) {
          const byName = Object.values(characters).find(
            (c) => c.name === ev.primaryCharacterName && !isFollowingPlayer(c),
          );
          if (byName) pinned.add(byName.id);
        }
      }
      return pinned;
    },
    [],
  );

  const mergeLiveWorldEvents = useCallback(
    (incoming: LiveWorldEvent[]) => {
      if (!incoming?.length) return;
      const next = mergeLiveWorldEventsInState(worldStateRef.current, incoming);
      worldStateRef.current = next;
      setWorldState(next);

      // 将新预生成事件的非同行角色原地锚定到各自事件场景，确保大地图头像与进场在场人数与事件严格一致。
      const baseScenes = (latestSessionRef.current?.scenesById || scenesById) as Record<
        string,
        SceneSnapshot
      >;
      let nextCharacters: Record<string, WorldCharacterState> = worldCharactersRef.current;
      let charactersAnchored = false;
      const now = Date.now();
      for (const ev of incoming) {
        if (ev.status === "completed") continue;
        const targetScene = baseScenes[ev.sceneId];
        if (!targetScene) continue;
        const candidateIds = new Set<string>();
        if (ev.primaryCharacterId) candidateIds.add(ev.primaryCharacterId);
        for (const beat of ev.openingBeats || []) {
          if (beat.speakerId) candidateIds.add(beat.speakerId);
        }
        const matchedKeys = new Set<string>();
        const charEntries = Object.entries(nextCharacters) as Array<[string, WorldCharacterState]>;
        for (const rawId of candidateIds) {
          if (nextCharacters[rawId]) {
            matchedKeys.add(rawId);
          } else {
            const found = charEntries.find(
              ([, ch]) => ch.id === rawId || ch.profileId === rawId,
            );
            if (found) matchedKeys.add(found[0]);
          }
        }
        if (matchedKeys.size === 0 && ev.primaryCharacterName) {
          const found = charEntries.find(
            ([, ch]) => ch.name === ev.primaryCharacterName,
          );
          if (found) matchedKeys.add(found[0]);
        }
        for (const key of matchedKeys) {
          const ch = nextCharacters[key];
          if (!ch || isFollowingPlayer(ch)) continue;
          const needsAnchor =
            ch.currentSceneId !== targetScene.id ||
            ch.presence !== "present" ||
            Boolean(ch.movement);
          if (!needsAnchor) continue;
          if (!charactersAnchored) {
            nextCharacters = { ...nextCharacters };
            charactersAnchored = true;
          }
          nextCharacters[key] = {
            ...ch,
            currentSceneId: targetScene.id,
            currentLocationKey: targetScene.locationKey || ch.currentLocationKey,
            presence: "present",
            movement: null,
            updatedAt: now,
          };
        }
      }

      if (charactersAnchored) {
        const totalMinutes = normalizeWorldRuntime(next.runtime).totalMinutes;
        const projected = projectCharacterPresenceToScenes({
          scenesById: baseScenes,
          worldCharacters: nextCharacters,
          totalMinutes,
        });
        worldCharactersRef.current = projected.worldCharacters;
        setWorldCharacters(projected.worldCharacters);
        if (projected.scenesById !== baseScenes) {
          setScenesById(projected.scenesById);
        }
        persistCurrentSession({
          worldState: next,
          worldCharacters: projected.worldCharacters,
          scenesById: projected.scenesById,
        });
        return;
      }

      persistCurrentSession({ worldState: next });
    },
    [persistCurrentSession, scenesById],
  );

  const setLiveWorldEventStatus = useCallback(
    (eventId: string, status: LiveWorldEventStatus, completedSummary?: string) => {
      if (!eventId) return;
      const next = setLiveWorldEventStatusInState(
        worldStateRef.current,
        eventId,
        status,
        completedSummary,
      );
      if (next === worldStateRef.current) return;
      worldStateRef.current = next;
      setWorldState(next);
      persistCurrentSession({ worldState: next });
    },
    [persistCurrentSession],
  );

  const markOpeningScenePlayed = useCallback(
    (summaryLine?: string, openingCharacterId?: string) => {
      if (worldStateRef.current.openingScenePlayed) return;
      const nextWorldState: WorldState = {
        ...worldStateRef.current,
        openingScenePlayed: true,
      };
      worldStateRef.current = nextWorldState;
      setWorldState(nextWorldState);

      let nextWorldCharacters = worldCharactersRef.current;
      let nextScenesById: Record<string, SceneSnapshot> | undefined;
      const currentSceneSnapshot = currentSceneId ? scenesById[currentSceneId] : undefined;
      if (openingCharacterId && currentSceneSnapshot) {
        const targetChar = nextWorldCharacters[openingCharacterId];
        if (targetChar && (targetChar.currentSceneId !== currentSceneSnapshot.id || targetChar.presence !== "present")) {
          const placedCharacters: Record<string, WorldCharacterState> = {
            ...nextWorldCharacters,
            [openingCharacterId]: {
              ...targetChar,
              currentSceneId: currentSceneSnapshot.id,
              currentLocationKey: currentSceneSnapshot.locationKey,
              presence: "present",
              movement: null,
              updatedAt: Date.now(),
            },
          };
          const projected = projectCharacterPresenceToScenes({
            scenesById: (latestSessionRef.current?.scenesById || scenesById) as Record<
              string,
              SceneSnapshot
            >,
            worldCharacters: placedCharacters,
            totalMinutes: normalizeWorldRuntime(nextWorldState.runtime).totalMinutes,
          });
          nextWorldCharacters = projected.worldCharacters;
          worldCharactersRef.current = nextWorldCharacters;
          setWorldCharacters(nextWorldCharacters);
          nextScenesById = {
            ...projected.scenesById,
            [currentSceneSnapshot.id]: normalizeSceneWithPresenceLedger({
              scene: projected.scenesById[currentSceneSnapshot.id] || currentSceneSnapshot,
              worldCharacters: nextWorldCharacters,
              worldState: nextWorldState,
              eventBoard: eventBoardRef.current,
            }),
          };
          setScenesById(nextScenesById);
        }
      }

      const cleanedSummary = String(summaryLine || "").trim();
      if (cleanedSummary) {
        const nextLog = [
          ...(storyLogRef.current || []),
          { role: "system" as const, content: cleanedSummary },
        ].slice(-120);
        storyLogRef.current = nextLog;
        setStoryLog(nextLog);
        persistCurrentSession({
          worldState: nextWorldState,
          storyLog: nextLog,
          ...(nextScenesById ? { worldCharacters: nextWorldCharacters, scenesById: nextScenesById } : {}),
        });
      } else {
        persistCurrentSession({
          worldState: nextWorldState,
          ...(nextScenesById ? { worldCharacters: nextWorldCharacters, scenesById: nextScenesById } : {}),
        });
      }
    },
    [currentSceneId, persistCurrentSession, scenesById],
  );

  const buildAmbientOtherWorldActivities = useCallback(
    (currentSceneId: string, excludedCharacterIds: Set<string>) => {
      const candidates: Array<{ name: string; locationName: string; activity: string }> = [];
      const seenNames = new Set<string>();
      for (const ch of Object.values(worldCharactersRef.current || {}) as WorldCharacterState[]) {
        if (!ch || !ch.name) continue;
        if (excludedCharacterIds.has(ch.id)) continue;
        if (ch.companion || ch.mobilityMode === "following") continue;
        const targetSceneId = ch.currentSceneId || "";
        if (!targetSceneId || targetSceneId === currentSceneId) continue;
        if (ch.presence === "away" || ch.presence === "unknown") continue;
        const targetScene = scenesById[targetSceneId];
        const locationName = String(targetScene?.title || ch.currentLocationKey || "").trim();
        if (!locationName) continue;
        const rawActivity = String(ch.currentStateLabel || "").trim();
        const activity = rawActivity
          ? rawActivity.replace(new RegExp(`^${ch.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s:：,，·—-]+`), "").trim()
          : "";
        if (!activity || activity === ch.name || activity === "在场") continue;
        if (seenNames.has(ch.name)) continue;
        seenNames.add(ch.name);
        candidates.push({
          name: ch.name,
          locationName: locationName.slice(0, 40),
          activity: activity.slice(0, 48),
        });
      }
      if (candidates.length <= 2) return candidates;
      // Deterministically pick 2 based on currentSceneId + world time bucket so it feels fresh without jittering every millisecond.
      const timeBucket = Math.floor((worldStateRef.current?.runtime?.totalMinutes || 0) / 30);
      let hash = timeBucket;
      for (let i = 0; i < currentSceneId.length; i += 1) {
        hash = (hash * 31 + currentSceneId.charCodeAt(i)) >>> 0;
      }
      const firstIdx = hash % candidates.length;
      const secondIdx = (firstIdx + 1 + (hash % Math.max(1, candidates.length - 1))) % candidates.length;
      return firstIdx === secondIdx ? [candidates[firstIdx]] : [candidates[firstIdx], candidates[secondIdx]];
    },
    [scenesById],
  );

  const applyDialogueWorldUpdates = useCallback(
    (
      updates: ActionResolution["worldUpdates"] | null | undefined,
      context?: ResolutionUpdateContext,
    ) => {
      if (!updates?.length) return;
      const immediateUpdates: WorldStateUpdate[] = [];
      let nextOffer: PendingQuestOffer | null = null;
      for (const update of updates) {
        if (isNewQuestOffer(update, worldStateRef.current)) {
          nextOffer ||= { update, context };
          continue;
        }
        immediateUpdates.push(update);
      }
      applyResolutionWorldUpdates(immediateUpdates, context);
      if (nextOffer) {
        setPendingQuestOffer((current) => current || nextOffer);
      }
    },
    [applyResolutionWorldUpdates],
  );

  const acceptPendingQuestOffer = useCallback(() => {
    if (!pendingQuestOffer) return false;
    applyResolutionWorldUpdates([pendingQuestOffer.update], pendingQuestOffer.context);
    persistCurrentSession({
      worldState: worldStateRef.current,
      eventBoard: eventBoardRef.current,
    });
    setPendingQuestOffer(null);
    setChoiceFeedback(`已接受任务：${pendingQuestOffer.update.title || pendingQuestOffer.update.name || "新任务"}`);
    return true;
  }, [applyResolutionWorldUpdates, pendingQuestOffer, persistCurrentSession]);

  const rejectPendingQuestOffer = useCallback(() => {
    if (!pendingQuestOffer) return false;
    setPendingQuestOffer(null);
    setChoiceFeedback(`已拒绝任务：${pendingQuestOffer.update.title || pendingQuestOffer.update.name || "新任务"}`);
    return true;
  }, [pendingQuestOffer]);

  const updateWorldCharacterDossier = useCallback(
    (
      characterId: string,
      updater:
        | Partial<WorldCharacterState>
        | ((current: WorldCharacterState | undefined) => WorldCharacterState | Partial<WorldCharacterState> | null | undefined),
    ) => {
      const id = String(characterId || "").trim();
      if (!id) return null;
      const now = Date.now();
      const current = worldCharactersRef.current[id];
      const patch = typeof updater === "function" ? updater(current) : updater;
      if (!patch) return current || null;
      const nextCharacter: WorldCharacterState = {
        ...(current || {
          id,
          name: id,
          source: "manual" as const,
          updatedAt: now,
        }),
        ...patch,
        id,
        name: String(patch.name || current?.name || id).trim() || id,
        updatedAt: now,
      };
      const nextCharacters = {
        ...worldCharactersRef.current,
        [id]: nextCharacter,
      };
      worldCharactersRef.current = nextCharacters;
      setWorldCharacters(nextCharacters);
      const shouldForcePresentHere = Boolean(
        currentSceneId &&
        nextCharacter.presence === "present" &&
        nextCharacter.currentSceneId === currentSceneId,
      );
      const refreshedScene =
        currentSceneId
          ? refreshSceneWorldClosure(currentSceneId, {
              mechanicalPresence: true,
              forcePresentCharacterIds: shouldForcePresentHere ? [id] : undefined,
            })
          : null;
      const latestCharacters = worldCharactersRef.current;
      const latestScenes = latestSessionRef.current?.scenesById || scenesById;
      const nextScenes =
        currentSceneId && refreshedScene
          ? {
              ...latestScenes,
              [currentSceneId]: refreshedScene,
            }
          : latestScenes;
      persistCurrentSession({
        worldCharacters: latestCharacters,
        scenesById: nextScenes,
      });
      return nextCharacter;
    },
    [currentSceneId, persistCurrentSession, refreshSceneWorldClosure, scenesById],
  );

  // companion-follow（2026-11-26）：跟我走 / 不跟了。跟随期间她只在玩家身边，作息和全景贴片让位。
  const setCharacterFollowingPlayer = useCallback(
    (
      characterId: string,
      follow: boolean,
      portrait?: WorldCharacterState["followPortrait"],
      options?: { keepCurrentScene?: boolean },
    ) => {
      const id = String(characterId || "").trim();
      const current = id ? worldCharactersRef.current[id] : undefined;
      if (!current) return false;
      const now = Date.now();
      const totalMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
      const wasFollowing = current.mobilityMode === "following" || current.companion === true;
      let nextCharacter: WorldCharacterState;
      if (follow) {
        nextCharacter = {
          ...current,
          mobilityMode: "following",
          companion: true,
          autoMove: false,
          presence: "present",
          currentSceneId: currentSceneId || current.currentSceneId,
          currentLocationKey: currentScene?.locationKey || current.currentLocationKey,
          movement: null,
          followPortrait: portrait || current.followPortrait || null,
          followRestore: wasFollowing ? current.followRestore : {
            mobilityMode: current.mobilityMode,
            autoMove: current.autoMove,
            presence: current.presence,
            currentSceneId: current.currentSceneId,
            currentLocationKey: current.currentLocationKey,
            currentStateId: current.currentStateId,
            currentStateLabel: current.currentStateLabel,
            followedAt: now,
          },
          updatedAt: now,
        };
      } else {
        const restore = current.followRestore || {};
        const restoredMode = restore.mobilityMode && restore.mobilityMode !== "following"
          ? restore.mobilityMode
          : "mobile";
        const keepHere = Boolean(options?.keepCurrentScene && currentSceneId);
        nextCharacter = {
          ...current,
          mobilityMode: restoredMode,
          companion: false,
          autoMove: restore.autoMove ?? restoredMode === "mobile",
          presence: keepHere ? "present" : (restore.presence || current.presence),
          currentSceneId: keepHere ? currentSceneId : (restore.currentSceneId ?? current.currentSceneId),
          currentLocationKey: keepHere
            ? (currentScene?.locationKey || current.currentLocationKey)
            : (restore.currentLocationKey ?? current.currentLocationKey),
          currentStateId: restore.currentStateId ?? current.currentStateId,
          currentStateLabel: restore.currentStateLabel ?? current.currentStateLabel,
          followPortrait: null,
          followRestore: null,
          updatedAt: now,
        };
      }
      let nextCharacters: Record<string, WorldCharacterState> = {
        ...worldCharactersRef.current,
        [id]: nextCharacter,
      };
      const baseScenes = (latestSessionRef.current?.scenesById || scenesById) as Record<string, SceneSnapshot>;
      if (!follow && !options?.keepCurrentScene && hasFormalCharacterSchedule(nextCharacter)) {
        // 停止跟随：按当前时间重新落到她的作息地点。
        const settled = settleCharacterSchedules({
          worldCharacters: { [id]: nextCharacter },
          scenesById: baseScenes,
          totalMinutes,
          now,
          force: true,
        });
        nextCharacters = { ...nextCharacters, ...settled.worldCharacters };
      }
      const projected = projectCharacterPresenceToScenes({
        scenesById: baseScenes,
        worldCharacters: nextCharacters,
        totalMinutes,
      });
      worldCharactersRef.current = projected.worldCharacters;
      setWorldCharacters(projected.worldCharacters);
      let nextScenes = projected.scenesById;
      if (currentSceneId && nextScenes[currentSceneId]) {
        nextScenes = {
          ...nextScenes,
          [currentSceneId]: normalizeSceneWithPresenceLedger({
            scene: nextScenes[currentSceneId],
            worldCharacters: projected.worldCharacters,
            worldState: worldStateRef.current,
            eventBoard: eventBoardRef.current,
          }),
        };
      }
      if (nextScenes !== baseScenes) setScenesById(nextScenes);
      const followLogText =
        follow && !wasFollowing
          ? `${current.name}开始与你同行。`
          : !follow && wasFollowing
            ? `${current.name}结束了同行。`
            : "";
      const existingLog = storyLogRef.current || [];
      const nextFollowStoryLog =
        followLogText && existingLog.at(-1)?.content !== followLogText
          ? [...existingLog, { role: "system" as const, content: followLogText }].slice(-80)
          : existingLog;
      if (nextFollowStoryLog !== existingLog) {
        storyLogRef.current = nextFollowStoryLog;
        setStoryLog(nextFollowStoryLog);
      }
      persistCurrentSession({
        worldCharacters: projected.worldCharacters,
        scenesById: nextScenes,
        ...(nextFollowStoryLog !== existingLog ? { storyLog: nextFollowStoryLog } : {}),
      });
      setChoiceFeedback(follow ? `${current.name}跟着你走。` : `${current.name}不再跟着你，回去做自己的事了。`);
      return true;
    },
    [currentScene?.locationKey, currentSceneId, persistCurrentSession, scenesById],
  );

  const promoteWorldCharacter = useCallback(
    (
      characterId: string,
      options: { reason?: string; sceneId?: string; locationKey?: string } = {},
    ) => {
      const id = String(characterId || "").trim();
      if (!id) return false;
      const existing = worldCharactersRef.current[id];
      if (!existing) {
        setChoiceFeedback("没有找到这个人物，暂时不能升格。");
        return false;
      }
      if (existing.promoted || existing.importance === "promoted" || existing.importance === "key") {
        setChoiceFeedback(`${existing.name}已经是长期人物。`);
        return true;
      }

      const sourceScene =
        (options.sceneId ? scenesById[options.sceneId] : null) ||
        (existing.currentSceneId ? scenesById[existing.currentSceneId] : null) ||
        currentScene;
      if (!sourceScene) {
        setChoiceFeedback("当前没有可绑定的场景，暂时不能升格。");
        return false;
      }

      const sceneId = options.sceneId ?? existing.currentSceneId ?? sourceScene.id;
      const locationKey =
        options.locationKey ??
        existing.currentLocationKey ??
        sourceScene.locationKey ??
        null;
      const now = Date.now();
      const promotionLocation = createSceneActivityLocation(sourceScene, "promotion");
      const sourceHotspot = (sourceScene.hotspots || []).find((hotspot) => {
        const hotspotCharacterName = hotspot.characterName || hotspot.entityName || "";
        const hotspotCharacterId =
          hotspot.characterId ||
          (hotspotCharacterName ? createWorldCharacterId(hotspotCharacterName) : "");
        return hotspotCharacterId === id || hotspotCharacterName === existing.name;
      });
      const promotedDraft: WorldCharacterState = {
        ...existing,
        id,
        name: existing.name,
        currentSceneId: existing.currentSceneId ?? sceneId,
        currentLocationKey: existing.currentLocationKey ?? locationKey,
        presence: existing.presence || "present",
        activityLocations: normalizeActivityLocations(existing.activityLocations, promotionLocation ? [promotionLocation] : []),
        mobilityMode: "mobile",
        autoMove: true,
        activityTags: Array.from(
          new Set([
            ...(existing.activityTags || []),
            "interactive",
            sourceScene.locationKey,
          ].filter(Boolean)),
        ).slice(0, 10),
        appearanceFrequency: existing.appearanceFrequency || "occasional",
        importance: "promoted",
        promoted: true,
        role: existing.role || "玩家升格的长期人物。",
        memory:
          [
            existing.memory ||
              `${existing.name}被玩家升格为长期人物，后续可以拥有更完整档案、立绘库和个人重互动地点。`,
            options.reason ? `玩家设想：${options.reason}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        notes: [
          ...(existing.notes || []).slice(0, 8),
          ...(options.reason ? [`玩家升格说明：${options.reason}`] : []),
          "已登记为长期人物。活动场所需要通过人物档案里的“生成活动场所”单独创建。",
          "后续可继续补完整档案、专属全景、场景人物分层和更明显的立绘差分。",
        ],
        updatedAt: now,
        lastSeenAt: now,
      };
      const migratedPromotedCharacter = migrateCharacterDossierFromRuntimeSources({
        character: {
          ...promotedDraft,
          artProfile:
            promotedDraft.artProfile ||
            {
              visualPrompt:
                promotedDraft.visualPrompt ||
                promotedDraft.appearance ||
                options.reason ||
                `${promotedDraft.name}的人物设定参考。`,
              references: [],
              updatedAt: now,
            },
        },
        scenario: activeScenario,
        hotspot: sourceHotspot || null,
        worldExtensions: worldExtensionsRef.current,
      });
      const nextWorldCharactersDraft = {
        ...worldCharactersRef.current,
        [id]: migratedPromotedCharacter,
      };
      const updates: ActionResolution["worldUpdates"] = [
        {
          kind: "character",
          operation: "update",
          id,
          characterId: id,
          characterName: existing.name,
          name: existing.name,
          currentSceneId: migratedPromotedCharacter.currentSceneId,
          currentLocationKey: migratedPromotedCharacter.currentLocationKey,
          presence: migratedPromotedCharacter.presence,
          homeSceneId: migratedPromotedCharacter.homeSceneId,
          homeLocationKey: migratedPromotedCharacter.homeLocationKey,
          activityTags: migratedPromotedCharacter.activityTags,
          activityLocations: migratedPromotedCharacter.activityLocations,
          mobilityMode: migratedPromotedCharacter.mobilityMode,
          appearanceFrequency: migratedPromotedCharacter.appearanceFrequency,
          importance: "promoted",
          promoted: true,
          relationship: existing.relationship,
          role: migratedPromotedCharacter.role,
          memory: migratedPromotedCharacter.memory,
          notes: migratedPromotedCharacter.notes,
          age: migratedPromotedCharacter.age,
          gender: migratedPromotedCharacter.gender,
          identity: migratedPromotedCharacter.identity,
          personality: migratedPromotedCharacter.personality,
          speakingStyle: migratedPromotedCharacter.speakingStyle,
          speechExamples: migratedPromotedCharacter.speechExamples,
          appearance: migratedPromotedCharacter.appearance,
          visualPrompt: migratedPromotedCharacter.visualPrompt,
          dossierNotes: migratedPromotedCharacter.dossierNotes,
          artProfile: migratedPromotedCharacter.artProfile,
          reason: options.reason || "玩家主动把临时人物升格为长期人物。",
        },
      ];
      const nextWorldState = applyWorldUpdates(worldStateRef.current, updates, {
        sceneId,
        locationKey,
      });
      const nextEventBoard = appendWorldUpdateRecentEvents(
        eventBoardRef.current,
        updates,
        {
          sceneId,
          locationKey,
          source: "system",
          sourceLabel: "人物升格",
        },
      );
      const refreshed = applyMechanicalScenePresence({
        scene: sourceScene,
        worldCharacters: nextWorldCharactersDraft,
        worldState: nextWorldState,
        eventBoard: nextEventBoard,
        now,
      });
      const nextWorldCharacters = refreshed.worldCharacters;
      const nextScenes = {
        ...scenesById,
        [sourceScene.id]: refreshed.scene,
      };

      worldCharactersRef.current = nextWorldCharacters;
      worldStateRef.current = nextWorldState;
      eventBoardRef.current = nextEventBoard;
      setWorldCharacters(nextWorldCharacters);
      setWorldState(nextWorldState);
      setEventBoard(nextEventBoard);
      setScenesById(nextScenes);
      persistCurrentSession({
        scenesById: nextScenes,
        sceneOrder,
        sceneMapNodes,
        sceneMapEdges,
        worldCharacters: nextWorldCharacters,
        worldState: nextWorldState,
        eventBoard: nextEventBoard,
      });
      setStoryLog((previous) => [
        ...previous,
        {
          role: "system",
          content: `人物升格：${existing.name}。已登记为长期人物档案；活动场所需要从人物档案单独生成。`,
        },
      ]);
      setBackgroundTasks((previous) => [
        {
          id: `character_promotion_${id}_${now}`,
          kind: "character_promotion",
          status: "ready",
          label: `${existing.name}已升格`,
          sourceSceneId: sceneId || currentSceneId || "unknown",
          sourceSceneTitle: sourceScene.title || "当前场景",
          createdAt: now,
          updatedAt: now,
          message: "已登记为长期人物档案。可在人物档案中生成活动场所和立绘差分。",
        },
        ...previous,
      ].slice(0, 12));
      setChoiceFeedback(`已升格：${existing.name}。现在是长期人物，可在人物档案里补设定、立绘和活动场所。`);
      return true;
    },
    [
      activeScenario,
      currentScene,
      currentSceneId,
      persistCurrentSession,
      sceneMapEdges,
      sceneMapNodes,
      sceneOrder,
      scenesById,
    ],
  );

  useEffect(() => {
    if (gameState === "home" || !activeScenario) return;
    const knownScenes = Object.values(scenesById).filter(Boolean) as SceneSnapshot[];
    if (!knownScenes.length) return;
    setWorldState((current) => {
      const normalized = normalizeWorldState(current);
      const synced = syncWorldEntityRegistryInState(normalized, {
        scenario: activeScenario,
        scenes: knownScenes,
        worldCharacters,
      });
      if (
        getWorldEntityRegistrySignature(normalized.entities) ===
        getWorldEntityRegistrySignature(synced.entities)
      ) {
        return current;
      }
      // Persist only committed state in the session effect below. React can
      // replay this updater or discard its result while rendering.
      return synced;
    });
  }, [activeScenario, gameState, scenesById, worldCharacters]);

  const commitEventBoard = useCallback(
    (nextBoard: DirectorEventBoard) => {
      const normalized = normalizeEventBoard(nextBoard);
      eventBoardRef.current = normalized;
      setEventBoard(normalized);
      persistCurrentSession({ eventBoard: normalized });
      return normalized;
    },
    [persistCurrentSession],
  );

  const ensureOpeningEventForScene = useCallback(
    (
      scene: SceneSnapshot,
      sourceLabel: string,
      options: { persistScene?: boolean } = {},
    ) => {
      if (!isSceneAvailableForRuntimeEventMine(scene)) return scene;
      const sceneWithAnchor = ensureSceneOpeningAnchorHotspot(scene, sourceLabel);
      const draft = createOpeningEventMineDraftForScene(sceneWithAnchor, sourceLabel);
      if (!draft) {
        if (options.persistScene && sceneWithAnchor !== scene) {
          setScenesById((previous) => {
            const existing = previous[scene.id];
            if (!existing) return previous;
            const nextScenes = { ...previous, [scene.id]: normalizeSceneForWorldClosure(sceneWithAnchor) };
            persistCurrentSession({ scenesById: nextScenes });
            return nextScenes;
          });
        }
        return sceneWithAnchor;
      }
      const beforeBoard = eventBoardRef.current;
      const nextBoard = addRuntimeEventMines(beforeBoard, [draft], { maxNewMines: 1 });
      const boardChanged = nextBoard !== beforeBoard;
      let normalizedScene = sceneWithAnchor;
      if (boardChanged || sceneWithAnchor !== scene) {
        normalizedScene = normalizeSceneForWorldClosure(sceneWithAnchor, {
          eventBoard: boardChanged ? nextBoard : beforeBoard,
        });
      }
      if (boardChanged) {
        eventBoardRef.current = nextBoard;
        setEventBoard(nextBoard);
      }
      if (options.persistScene && (sceneWithAnchor !== scene || boardChanged)) {
        setScenesById((previous) => {
          const existing = previous[scene.id];
          if (!existing) return previous;
          const nextScenes = { ...previous, [scene.id]: normalizedScene };
          persistCurrentSession({
            scenesById: nextScenes,
            eventBoard: boardChanged ? nextBoard : beforeBoard,
          });
          return nextScenes;
        });
      }
      return normalizedScene;
    },
    [normalizeSceneForWorldClosure, persistCurrentSession],
  );

  const ensureTextContextBudget = useCallback(
    (extraPayload?: unknown) => {
      const currentBoard = eventBoardRef.current;
      const compactedBoard = compactEventBoardForContextBudget(currentBoard, {
        settings,
        extraTokenEstimate: estimateTextTokens(extraPayload),
      });
      if (didEventBoardMemoryChange(currentBoard, compactedBoard)) {
        return commitEventBoard(compactedBoard);
      }
      return currentBoard;
    },
    [commitEventBoard, settings],
  );

  const updateWorldExtensions = useCallback(
    (
      updater:
        | WorldExtensions
        | ((current: WorldExtensions) => WorldExtensions),
    ) => {
      const current = normalizeWorldExtensions(worldExtensionsRef.current);
      const next = normalizeWorldExtensions(
        typeof updater === "function" ? updater(current) : updater,
      );
      const stamped = {
        ...next,
        updatedAt: Date.now(),
      };
      worldExtensionsRef.current = stamped;
      setWorldExtensions(stamped);
      persistCurrentSession({ worldExtensions: stamped });
      return stamped;
    },
    [persistCurrentSession],
  );

  const buildWorldSaveSession = useCallback(
    (overrides: Partial<WorldSaveSession> = {}): WorldSaveSession | null => {
      const current = latestSessionRef.current;
      if (!current || current.gameState === "home" || !current.currentSceneId) {
        return null;
      }
      const scenes = (overrides.scenesById as Record<string, SceneSnapshot> | undefined) ||
        current.scenesById;
      return {
        ...current,
        ...overrides,
        version: WORLD_SAVE_SESSION_VERSION,
        gameState: "playing",
        scenesById: createStoredScenes(scenes),
        worldState: normalizeWorldState(
          (overrides.worldState as WorldState | undefined) || current.worldState,
        ),
        eventBoard: normalizeEventBoard(overrides.eventBoard || current.eventBoard),
        worldExtensions: normalizeWorldExtensions(overrides.worldExtensions || current.worldExtensions),
      };
    },
    [],
  );

  const applyWorldSave = useCallback(
    (save: WorldSaveData) => {
      const repairedSession = repairWorldSaveSession(save.session).data;
      if (!isValidWorldSession(repairedSession)) {
        throw new Error("这个本地存档不完整，无法读取。");
      }
      const savedScenesRaw = cleanSceneCollectionImageOwnership(repairedSession.scenesById || {});
      const savedScenes = recoverGeneratedSceneCollection(savedScenesRaw);
      const scenarioForSave =
        scenarios.find((scenario) => scenario.id === save.scenarioId) ||
        scenarios.find((scenario) => scenario.title === save.scenarioTitle);
      const creatorMapScenarioForSave = scenarioForSave
        ? findLatestCompatibleCreatorMapScenario(scenarios, scenarioForSave)
        : null;
      const savedWorldExtensions = scenarioForSave
        ? mergeCompleteCreatorIllustratedMapsIntoWorldExtensions({
            scenario: prepareScenarioForPlayOrSave(creatorMapScenarioForSave || scenarioForSave),
            extensions: normalizeWorldExtensions(repairedSession.worldExtensions),
            scenesById: savedScenes,
          })
        : normalizeWorldExtensions(repairedSession.worldExtensions);
      const savedWorldCharacters =
        repairedSession.worldCharacters && Object.keys(repairedSession.worldCharacters).length > 0
          ? deriveWorldCharactersFromScenes(
              savedScenes,
              repairedSession.worldCharacters,
              savedWorldExtensions,
            )
          : deriveWorldCharactersFromScenes(savedScenes, {}, savedWorldExtensions);
      const savedWorldState = normalizeWorldState(repairedSession.worldState);
      const savedEventBoard = normalizeEventBoard(repairedSession.eventBoard);
      const savedCurrentScene = repairedSession.currentSceneId
        ? savedScenes[repairedSession.currentSceneId]
        : null;
      const loadedPresence = savedCurrentScene
        ? applyMechanicalScenePresence({
            scene: normalizeSceneObjectsForWorldRules(savedCurrentScene),
            worldCharacters: savedWorldCharacters,
            worldState: savedWorldState,
            eventBoard: savedEventBoard,
          })
        : null;
      const loadedScenes = loadedPresence
        ? {
            ...savedScenes,
            [loadedPresence.scene.id]: loadedPresence.scene,
          }
        : savedScenes;
      const loadedWorldCharacters = loadedPresence?.worldCharacters || savedWorldCharacters;
      const nextSession: StoredSceneSession = {
        ...repairedSession,
        version: SESSION_STORAGE_VERSION,
        gameState: "playing",
        scenesById: loadedScenes,
        currentSegmentIndex: repairedSession.currentSegmentIndex || 0,
        currentPageIndex: Math.min(
          Math.max(0, repairedSession.currentPageIndex || 0),
          Math.max(0, (repairedSession.sceneOrder || []).length - 1),
        ),
        inputValue: repairedSession.inputValue || "",
        currentGameSeed: repairedSession.currentGameSeed || 0,
        storyLog: repairedSession.storyLog || [],
        choiceFeedback: repairedSession.choiceFeedback || null,
        statusValues: repairedSession.statusValues || {},
        statusLog: repairedSession.statusLog || [],
        worldCharacters: loadedWorldCharacters,
        worldState: savedWorldState,
        eventBoard: normalizeEventBoard(repairedSession.eventBoard),
        worldExtensions: savedWorldExtensions,
        activeWorldSaveId: save.id,
        activeWorldSaveName: save.name,
        activeWorldSaveStorage: "local",
        lastWorldSavedAt: save.updatedAt,
      };

      sessionWork.reset();
      setIsGenerating(false);
      immediateSaveRef.current = null;
      setSnapshotFailed(!persistStoredSceneSession(nextSession));
      setSelectedScenarioId?.(nextSession.selectedScenarioId);
      setRestoredSession(nextSession);
      setPendingQuestOffer(null);
      setGameState("playing");
      setScenesById(nextSession.scenesById);
      setSceneOrder(nextSession.sceneOrder);
      setSceneMapNodes(nextSession.sceneMapNodes || []);
      setSceneMapEdges(nextSession.sceneMapEdges || []);
      setCurrentSceneId(nextSession.currentSceneId);
      setCurrentSegmentIndex(nextSession.currentSegmentIndex);
      setCurrentPageIndex(nextSession.currentPageIndex);
      setInputValue(nextSession.inputValue);
      setCurrentGameSeed(nextSession.currentGameSeed);
      setStoryLog(nextSession.storyLog);
      setChoiceFeedback(nextSession.choiceFeedback);
      statusValuesRef.current = nextSession.statusValues || {};
      setStatusValues(nextSession.statusValues || {});
      setStatusLog(nextSession.statusLog || []);
      worldCharactersRef.current = nextSession.worldCharacters || {};
      setWorldCharacters(nextSession.worldCharacters || {});
      worldStateRef.current = savedWorldState;
      setWorldState(savedWorldState);
      eventBoardRef.current = normalizeEventBoard(nextSession.eventBoard);
      setEventBoard(eventBoardRef.current);
      worldExtensionsRef.current = normalizeWorldExtensions(nextSession.worldExtensions);
      setWorldExtensions(worldExtensionsRef.current);
      setSessionScenarioId(nextSession.selectedScenarioId);
      setActiveWorldSaveId(save.id);
      setActiveWorldSaveName(save.name);
      setLastWorldSavedAt(save.updatedAt);
      activeWorldSaveIdRef.current = save.id;
      activeWorldSaveNameRef.current = save.name;
      lastWorldSavedAtRef.current = save.updatedAt;
      setSceneGenerationError(null);
      setImageRefreshError(null);
      setActionPanelOpen(false);
      setSceneMapOpen(false);
      setLogOpen(false);
      setGenerationPhase(null);
      setBackgroundTasks(restoredBackgroundTasks(nextSession.backgroundTasks));
      setRefreshingImageSceneIds([]);
      inFlightLightInteractionKeysRef.current.clear();
      inFlightRuntimeDirectorKeyRef.current = null;
      autoPreloadSceneIdsRef.current.clear();
      pendingEntryHotspotsBySceneRef.current.clear();
      lastSavedSignatureRef.current = createWorldSaveSignature({
        ...nextSession,
        version: WORLD_SAVE_SESSION_VERSION,
        gameState: "playing",
      });
      suppressNextAutoSaveRef.current = true;
      setWorldSaveStatus({
        state: "saved",
        message: `已读取本地存档：${save.name}`,
      });
    },
    [scenarios, setSelectedScenarioId, sessionWork],
  );

  const loadWorldSave = useCallback(
    async (save: WorldSaveData) => {
      setWorldSaveStatus({ state: "loading", message: "正在读取本地存档..." });
      try {
        applyWorldSave(save);
      } catch (error) {
        const message = (error as Error).message || "读取本地存档失败。";
        setWorldSaveStatus({ state: "error", message });
        throw error;
      }
    },
    [applyWorldSave],
  );

  const writeCurrentWorldSave = useCallback(
    async (
      name?: string,
      mode: WorldSaveMode = "manual",
      overrides: WorldSaveOverrides = {},
    ) => {
      if (mode === "auto" && activeScenario?.creativeBrief?.creatorDraft === true) {
        return null;
      }
      const session = buildWorldSaveSession(overrides);
      if (!session || !session.currentSceneId) {
        const message = "当前还没有可保存的世界。";
        if (mode === "manual") {
          setWorldSaveStatus({ state: "error", message });
        }
        throw new Error(message);
      }

      const signature = createWorldSaveSignature(session);
      const scenario =
        scenarios.find((item) => item.id === session.selectedScenarioId) ||
        activeScenario;
      const current = session.scenesById[session.currentSceneId];
      // Capture progress at the click, but resolve the slot only after any
      // earlier first save has assigned its id.
      return saveQueue.enqueue<SaveReceipt | WorldSaveData>(async () => {
        if (mode === "auto" && sameWorldSaveSignature(lastSavedSignatureRef.current, signature)) return null;
        const saveName =
          name?.trim() ||
          activeWorldSaveNameRef.current ||
          `${scenario?.title || "世界"} - ${current?.title || "场景"}`;
        const thumbnailUrl = getActiveImage(current, session.currentSegmentIndex)?.url;

        setWorldSaveStatus({
          state: "saving",
          message:
            mode === "manual"
              ? "正在保存本地世界..."
              : mode === "recovery"
                ? "正在保存可恢复进度..."
                : "正在自动保存...",
        });
        const params = {
          id: activeWorldSaveIdRef.current,
          name: saveName,
          scenarioId: session.selectedScenarioId,
          scenarioTitle: scenario?.title || "未知剧本",
          session: { ...session, lastWorldSavedAt: lastWorldSavedAtRef.current },
          thumbnailUrl,
        };
        return mode === "auto" ? writeLocalAutosave(params) : writeWorldSave({ ...params, storage: "local" });
      }, (save) => {
        setActiveWorldSaveId(save.id);
        setActiveWorldSaveName(save.name);
        setLastWorldSavedAt(save.updatedAt);
        activeWorldSaveIdRef.current = save.id;
        activeWorldSaveNameRef.current = save.name;
        lastWorldSavedAtRef.current = save.updatedAt;
        persistCurrentSession({
          activeWorldSaveId: save.id,
          activeWorldSaveName: save.name,
          activeWorldSaveStorage: "local",
          lastWorldSavedAt: save.updatedAt,
        });
        lastSavedSignatureRef.current = signature;
        setWorldSaveStatus({
          state: "saved",
          message:
            mode === "manual"
              ? `已保存：${save.name}`
              : mode === "recovery"
                ? `已保存恢复点：${save.name}`
                : `已自动保存：${save.name}`,
        });
      }, (error) => {
        const message = error instanceof Error ? error.message : "保存本地世界失败。";
        setWorldSaveStatus({ state: "error", message });
      });
    },
    [
      saveQueue,
      activeScenario,
      buildWorldSaveSession,
      persistCurrentSession,
      scenarios,
    ],
  );

  const saveCurrentWorld = useCallback(
    async (overrides?: WorldSaveOverrides) => {
      const save = await writeCurrentWorldSave(undefined, "manual", overrides);
      return save && "session" in save ? save : null;
    },
    [writeCurrentWorldSave],
  );

  const runAutoSave = useCallback(async () => {
    const session = latestSessionRef.current;
    if (
      !session ||
      session.gameState !== "playing" ||
      !session.currentSceneId ||
      isGenerating ||
      generationPhase ||
      refreshingImageSceneIds.length > 0
    ) {
      return;
    }

    try {
      await writeCurrentWorldSave(undefined, "auto");
    } catch (error) {
      console.warn("[world-save:auto]", error);
    }
  }, [
    generationPhase,
    isGenerating,
    refreshingImageSceneIds.length,
    writeCurrentWorldSave,
  ]);

  const scheduleAutoSave = useCallback(
    (delayMs = 1600) => {
      if (gameStateRef.current !== "playing" || !latestSessionRef.current?.currentSceneId ||
          isGenerating || generationPhase || refreshingImageSceneIds.length) {
        saveQueue.cancelTimer();
        return;
      }
      if (suppressNextAutoSaveRef.current) {
        suppressNextAutoSaveRef.current = false;
        return;
      }
      saveQueue.schedule(delayMs, runAutoSave);
    },
    [generationPhase, isGenerating, refreshingImageSceneIds.length, runAutoSave, saveQueue],
  );

  useEffect(() => sessionWork.reset, [sessionWork]);

  useEffect(() => {
    if (
      gameState === "playing" &&
      currentSceneId &&
      !isGenerating &&
      !generationPhase &&
      refreshingImageSceneIds.length === 0
    ) {
      scheduleAutoSave(900);
    }
  }, [
    currentSceneId,
    gameState,
    generationPhase,
    isGenerating,
    refreshingImageSceneIds.length,
    scheduleAutoSave,
  ]);

  useEffect(() => {
    if (!sessionProgress || sessionProgress.gameState === "home") return;
    // An earlier effect may already have saved a newer map and scheduled its
    // state update. Never write the pre-merge map over that snapshot. The next
    // commit includes the new extensions and all other changes from this turn.
    const immediate = immediateSaveRef.current;
    immediateSaveRef.current = null;
    if (sessionProgress.worldExtensions !== worldExtensionsRef.current) return;
    const payload: StoredSceneSession = {
      ...sessionProgress,
      activeWorldSaveId: activeWorldSaveIdRef.current,
      activeWorldSaveName: activeWorldSaveNameRef.current,
      activeWorldSaveStorage: "local",
      lastWorldSavedAt: lastWorldSavedAtRef.current,
    };
    if (immediate && matchesImmediateSave(immediate, payload)) return;
    const saved = persistStoredSceneSession({
      ...payload, scenesById: createStoredScenes(payload.scenesById), backgroundTasks: payload.backgroundTasks?.slice(-12),
    });
    setSnapshotFailed(!saved);
  }, [sessionProgress]);

  // A change in generation status can re-arm or cancel the timer even when
  // no saved data changed. It must not synchronously serialize the world.
  useEffect(() => {
    if (!sessionProgress || sessionProgress.gameState === "home" || sessionProgress.worldExtensions !== worldExtensionsRef.current) return;
    scheduleAutoSave();
  }, [sessionProgress, scheduleAutoSave]);

  const updateLocationMap = useCallback(
    (
      scene: SceneSnapshot,
      options: {
        originSceneId?: string;
        forceNewNode?: boolean;
        mapPlacement?: SceneMapPlacement | null;
        markVisited?: boolean;
      } = {},
    ) => {
      const markVisited = options.markVisited !== false;
      setSceneMapNodes((prev) => {
        const exactSceneNode = prev.find((node) => node.sceneId === scene.id);
        const sameLocationNode = options.forceNewNode
          ? undefined
          : prev.find((node) => node.locationKey === scene.locationKey);
        const existing = exactSceneNode || sameLocationNode;
        if (existing) {
          return prev.map((node) =>
            node === existing
              ? {
                  ...node,
                  sceneId: scene.id,
                  visits: markVisited ? node.visits + 1 : node.visits,
                  visitState: markVisited ? "visited" : node.visitState || "unvisited",
                }
              : node,
          );
        }

        const origin =
          prev.find((node) => node.sceneId === options.originSceneId) ||
          prev.find((node) => node.sceneId === currentSceneId) ||
          prev[prev.length - 1];
        const originConnectionCount = origin
          ? sceneMapEdges.filter(
              (edge) =>
                edge.fromSceneId === origin.sceneId ||
                edge.toSceneId === origin.sceneId,
            ).length
          : 0;
        const position = prev.length === 0
          ? { x: 0, y: 0, z: 0, floorLabel: "" }
          : findGraphPosition(origin, prev, originConnectionCount, options.mapPlacement);

        return [
          ...prev,
          {
            locationKey: scene.locationKey,
            sceneId: scene.id,
            visits: markVisited ? 1 : 0,
            visitState: markVisited ? "visited" : "unvisited",
            z: position.z,
            floorLabel: position.floorLabel,
            ...position,
          },
        ];
      });
    },
    [currentSceneId, sceneMapEdges],
  );

  const markSceneMapNodeVisited = useCallback((sceneId: string) => {
    setSceneMapNodes(previous => visitSceneNodes(previous, sceneId));
  }, []);

  useEffect(() => {
    if (!currentSceneId || gameState === "home") return;
    markSceneMapNodeVisited(currentSceneId);
  }, [currentSceneId, gameState, markSceneMapNodeVisited]);

  const startRuntimeEventMine = useCallback(
    (mineId: string) => {
      if (!currentScene || gameState !== "playing") return false;
      const result = triggerRuntimeEventMineById(eventBoardRef.current, mineId, {
        sceneId: currentScene.id,
        locationKey: currentScene.locationKey,
      });
      if (!result.triggeredMine) {
        setChoiceFeedback("这个事件已经处理过，或者已经不在当前场景。");
        return false;
      }
      const committedBoard = commitEventBoard(result.board);
      const refreshedScene = applyMechanicalScenePresence({
        scene: normalizeSceneObjectsForWorldRules(currentScene),
        worldCharacters: worldCharactersRef.current,
        worldState: worldStateRef.current,
        eventBoard: committedBoard,
      });
      worldCharactersRef.current = refreshedScene.worldCharacters;
      setWorldCharacters(refreshedScene.worldCharacters);
      setScenesById((previous) => {
        const existing = previous[currentScene.id];
        if (!existing) return previous;
        const nextScenes = {
          ...previous,
          [currentScene.id]: refreshedScene.scene,
        };
        persistCurrentSession({
          scenesById: nextScenes,
          worldCharacters: refreshedScene.worldCharacters,
          eventBoard: committedBoard,
        });
        return nextScenes;
      });
      const line =
        result.logText ||
        result.triggeredMine.openingLine ||
        result.triggeredMine.summary ||
        result.triggeredMine.title;
      setRuntimeEventPerformanceCue({
        id: createHotspotId("runtime_event_performance"),
        mineId: result.triggeredMine.id,
        sceneId: result.triggeredMine.sceneId || currentScene.id,
        locationKey: result.triggeredMine.locationKey || currentScene.locationKey,
        hotspotId: result.triggeredMine.hotspotId,
        anchorType: result.triggeredMine.anchorType,
        anchorName: result.triggeredMine.anchorName,
        title: result.triggeredMine.title,
        line,
        lines: result.triggeredMine.lines,
        summary: result.triggeredMine.summary,
        presentation: "event_prompt",
        source: "runtime_event_mine",
        delayMs: result.triggeredMine.delayMs,
        createdAt: Date.now(),
      });
      if (result.logText) {
        setStoryLog((prev) => {
          if (prev.at(-1)?.content === result.logText) return prev;
          return [...prev, { role: "system", content: result.logText }];
        });
      }
      setChoiceFeedback("事件开始演出。");
      return true;
    },
    [commitEventBoard, currentScene, gameState, persistCurrentSession],
  );

  const consumeRuntimeEventPerformanceCue = useCallback((cueId?: string) => {
    setRuntimeEventPerformanceCue((current) =>
      !cueId || current?.id === cueId ? null : current,
    );
  }, []);

  useEffect(() => {
    if (!currentScene || !activeScenario) return;
    if (gameState !== "playing") return;
    if (isGenerating || generationPhase) return;
    if (refreshingImageSceneIds.length > 0) return;
    if (backgroundTasks.some((task) => task.status === "generating")) return;

    const candidateScenes = getRuntimeEventMineCandidateScenes(scenesById, sceneOrder);
    if (activeScenario.dialogueGameplay || !PLAY_EXTRAS_ENABLED) return;
    const targetScenes = candidateScenes.filter(
      (scene) => !isCurrentRuntimeEventMineScene(scene, currentScene),
    );
    const budget = calculateEventMineBudget(eventBoard, {
      availableScenes: candidateScenes.map((scene) => ({
        sceneId: scene.id,
        locationKey: scene.locationKey,
      })),
    });
    if (budget.maxNewMines <= 0) return;
    if (!targetScenes.length) return;

    const latestRecentEventId = eventBoard.recentEvents.at(-1)?.id || "none";
    const directorKey = [
      sessionScenarioId,
      currentScene.id,
      candidateScenes.length,
      targetScenes.length,
      budget.armedMineCount,
      budget.targetArmedMines,
      latestRecentEventId,
    ].join("|");
    if (inFlightRuntimeDirectorKeyRef.current === directorKey) return;
    inFlightRuntimeDirectorKeyRef.current = directorKey;

    const timeoutId = window.setTimeout(() => {
      void (async () => {
        let revisitCard: DirectorCard | null = null;
        try {
          const drawResult = drawDirectorCard(eventBoardRef.current, {
            kind: "revisit",
            sceneId: currentScene.id,
            locationKey: currentScene.locationKey,
          });
          revisitCard = drawResult.card;
          let eventBoardForRequest = eventBoardRef.current;
          if (revisitCard) {
            const dirtyBoard = markDirectorDeckDirty(drawResult.board, "revisit");
            eventBoardForRequest = commitEventBoard(dirtyBoard);
          }
          const result = await planRuntimeEventMines({
            currentScene,
            sceneHistory,
            scenes: targetScenes,
            sceneMapNodes: sceneMapNodes.map((node) => ({
              sceneId: node.sceneId,
              locationKey: node.locationKey,
              visitState: node.visitState,
            })),
            settings,
            activeScenario,
            statusValues,
            worldState,
            worldCharacters,
            eventBoard: eventBoardForRequest,
            budget: {
              availableSceneCount: budget.availableSceneCount,
              targetArmedMines: budget.targetArmedMines,
              armedMineCount: budget.armedMineCount,
              maxNewMines: budget.maxNewMines,
              occupiedSceneIds: budget.occupiedSceneIds,
              occupiedLocationKeys: budget.occupiedLocationKeys,
            },
            directorCard: revisitCard,
          });
          if (!result.mines.length) {
            if (revisitCard) {
              const expiredBoard = expireDirectorCard(eventBoardRef.current, revisitCard.id, {
                kind: "revisit",
              });
              commitEventBoard(expiredBoard);
            }
            return;
          }

          const currentBoard = eventBoardRef.current;
          const normalizedCurrentBoard = normalizeEventBoard(currentBoard);
          const latestBudget = calculateEventMineBudget(currentBoard, {
            availableScenes: candidateScenes.map((scene) => ({
              sceneId: scene.id,
              locationKey: scene.locationKey,
            })),
          });
          if (latestBudget.maxNewMines <= 0) return;
          const nextBoard = addRuntimeEventMines(currentBoard, result.mines, {
            maxNewMines: latestBudget.maxNewMines,
          });
          const existingMineIds = new Set(
            normalizedCurrentBoard.eventMines.map((mine) => mine.id),
          );
          const hasNewMine = nextBoard.eventMines.some(
            (mine) => !existingMineIds.has(mine.id),
          );
          if (!hasNewMine) {
            if (revisitCard) {
              const expiredBoard = expireDirectorCard(eventBoardRef.current, revisitCard.id, {
                kind: "revisit",
              });
              commitEventBoard(expiredBoard);
            }
            return;
          }
          const finalBoard = revisitCard
            ? markDirectorCardUsed(nextBoard, revisitCard.id, { kind: "revisit" })
            : nextBoard;
          commitEventBoard(finalBoard);
        } catch (error) {
          console.warn("[runtime-event-mine-director]", error);
          if (revisitCard) {
            const expiredBoard = expireDirectorCard(eventBoardRef.current, revisitCard.id, {
              kind: "revisit",
            });
            commitEventBoard(expiredBoard);
          }
        } finally {
          if (inFlightRuntimeDirectorKeyRef.current === directorKey) {
            inFlightRuntimeDirectorKeyRef.current = null;
          }
        }
      })();
    }, 2200);

    return () => {
      window.clearTimeout(timeoutId);
      if (inFlightRuntimeDirectorKeyRef.current === directorKey) {
        inFlightRuntimeDirectorKeyRef.current = null;
      }
    };
  }, [
    activeScenario,
    backgroundTasks,
    currentScene,
    eventBoard,
    gameState,
    generationPhase,
    isGenerating,
    persistCurrentSession,
    refreshingImageSceneIds.length,
    sceneHistory,
    sceneMapNodes,
    sceneOrder,
    scenesById,
    sessionScenarioId,
    settings,
    statusValues,
    worldCharacters,
    worldState,
  ]);

  const refreshDirectorDeck = useCallback(
    (kind: "discovery" | "revisit") => {
      if (!activeScenario || activeScenario.dialogueGameplay || !PLAY_EXTRAS_ENABLED) return;
      const currentBoard = eventBoardRef.current;
      const need = getDirectorDeckRefreshNeed(currentBoard, kind);
      if (!need.shouldRefresh) return;
      if (inFlightDirectorDeckRefreshRef.current[kind]) return;
      const begin = beginDirectorDeckRefresh(currentBoard, kind);
      inFlightDirectorDeckRefreshRef.current[kind] = begin.requestId;
      commitEventBoard(begin.board);

      void (async () => {
        try {
          const result = await planDirectorCards({
            kind,
            targetCount: need.targetCount,
            readyCount: need.readyCount,
            currentScene,
            sceneHistory,
            sceneMapNodes: sceneMapNodes.map((node) => ({
              sceneId: node.sceneId,
              locationKey: node.locationKey,
              visitState: node.visitState,
            })),
            settings,
            activeScenario,
            statusValues: getEffectivePlayerStatusValues(
              activeScenario,
              normalizeWorldState(worldState, activeScenario),
              mergeStatusValues(activeScenario, statusValues),
            ).values,
            worldState: normalizeWorldState(worldState, activeScenario),
            worldCharacters,
            eventBoard: begin.board,
          });
          const latestBoard = eventBoardRef.current;
          const nextBoard = finishDirectorDeckRefresh(
            latestBoard,
            kind,
            begin.requestId,
            {
              cards: result.cards,
              error: result.skipped ? result.reason : null,
            },
          );
          commitEventBoard(nextBoard);
        } catch (error) {
          console.warn("[director-deck:refresh]", kind, error);
          const nextBoard = finishDirectorDeckRefresh(
            eventBoardRef.current,
            kind,
            begin.requestId,
            { error: (error as Error).message || "director deck refresh failed" },
          );
          commitEventBoard(nextBoard);
        } finally {
          if (inFlightDirectorDeckRefreshRef.current[kind] === begin.requestId) {
            inFlightDirectorDeckRefreshRef.current[kind] = null;
          }
        }
      })();
    },
    [
      activeScenario,
      currentScene,
      persistCurrentSession,
      sceneHistory,
      sceneMapNodes,
      settings,
      statusValues,
      worldCharacters,
      worldState,
    ],
  );

  useEffect(() => {
    if (!activeScenario || !currentScene) return;
    if (gameState !== "playing") return;
    if (isGenerating || generationPhase) return;
    if (refreshingImageSceneIds.length > 0) return;
    if (backgroundTasks.some((task) => task.status === "generating")) return;

    const timeoutId = window.setTimeout(() => {
      refreshDirectorDeck("discovery");
      refreshDirectorDeck("revisit");
    }, 1200);
    return () => window.clearTimeout(timeoutId);
  }, [
    activeScenario,
    backgroundTasks,
    currentScene,
    eventBoard,
    gameState,
    generationPhase,
    isGenerating,
    refreshDirectorDeck,
    refreshingImageSceneIds.length,
  ]);

  const addSceneMapEdge = useCallback((edge: SceneMapEdge) => {
    setSceneMapEdges((prev) => {
      const hasDuplicate = prev.some(
        (existing) =>
          existing.id === edge.id ||
          (existing.fromSceneId === edge.fromSceneId &&
            existing.toSceneId === edge.toSceneId),
      );
      return hasDuplicate ? prev : [...prev, edge];
    });
  }, []);

  const upsertScene = useCallback((scene: SceneSnapshot, options: { mechanicalPresence?: boolean } = {}) => {
    const registeredCharacters = registerSceneHotspotCharacters(
      scene,
      worldCharactersRef.current,
      { forcePresent: true },
    );
    if (registeredCharacters !== worldCharactersRef.current) {
      worldCharactersRef.current = registeredCharacters;
      setWorldCharacters(registeredCharacters);
    }
    let normalizedScene = normalizeSceneForWorldClosure(scene, {
      worldCharacters: registeredCharacters,
    });
    if (options.mechanicalPresence) {
      const presence = applyMechanicalScenePresence({
        scene: normalizeSceneObjectsForWorldRules(scene),
        worldCharacters: registeredCharacters,
        worldState: worldStateRef.current,
        eventBoard: eventBoardRef.current,
      });
      normalizedScene = presence.scene;
      worldCharactersRef.current = presence.worldCharacters;
      setWorldCharacters(presence.worldCharacters);
    }
    setScenesById((prev) => ({ ...prev, [normalizedScene.id]: normalizedScene }));
    setSceneOrder((prev) => {
      if (prev.includes(normalizedScene.id)) return prev;
      const next = [...prev, normalizedScene.id];
      setCurrentPageIndex(next.length - 1);
      return next;
    });
    setCurrentSceneId(normalizedScene.id);
    setCurrentSegmentIndex(0);
  }, [normalizeSceneForWorldClosure]);

  const addSceneWithoutActivating = useCallback((scene: SceneSnapshot) => {
    const registeredCharacters = registerSceneHotspotCharacters(
      scene,
      worldCharactersRef.current,
    );
    if (registeredCharacters !== worldCharactersRef.current) {
      worldCharactersRef.current = registeredCharacters;
      setWorldCharacters(registeredCharacters);
    }
    const normalizedScene = normalizeSceneForWorldClosure(scene, {
      worldCharacters: registeredCharacters,
    });
    setScenesById((prev) => {
      const nextScenes = { ...prev, [normalizedScene.id]: normalizedScene };
      persistCurrentSession({
        scenesById: nextScenes,
        worldCharacters: registeredCharacters,
      });
      return nextScenes;
    });
    setSceneOrder((prev) => (prev.includes(normalizedScene.id) ? prev : [...prev, normalizedScene.id]));
  }, [normalizeSceneForWorldClosure, persistCurrentSession]);

  const updateScene = useCallback((sceneId: string, updater: (scene: SceneSnapshot) => SceneSnapshot) => {
    setScenesById((prev) => {
      const scene = prev[sceneId];
      if (!scene) return prev;
      const nextScenes = {
        ...prev,
        [sceneId]: normalizeSceneForWorldClosure(updater(scene)),
      };
      persistCurrentSession({ scenesById: nextScenes });
      return nextScenes;
    });
  }, [normalizeSceneForWorldClosure, persistCurrentSession]);

  const applyDirectorDiscoveryForScene = useCallback(
    (scene: SceneSnapshot, card: DirectorCard, targetHotspot: SceneHotspot) => {
      const discoveryHotspot = enrichDirectorDiscoveryHotspot(scene, targetHotspot, card);
      const now = Date.now();
      const sceneWithDiscoveryHotspot = upsertHotspotById(scene, discoveryHotspot);
      updateScene(scene.id, (storedScene) => {
        const merged = mergeHotspotsById(storedScene, sceneWithDiscoveryHotspot.hotspots || []);
        return {
          ...merged,
          objects: [
            ...(merged.objects || []).filter((object) => object.id !== "director_discovery_card"),
          ],
        };
      });
      const nextBoard = markDirectorCardUsed(eventBoardRef.current, card.id, {
        kind: "discovery",
        now,
      });
      commitEventBoard(nextBoard);
      setChoiceFeedback("新地点里出现了一个可调查对象。");
    },
    [commitEventBoard, updateScene],
  );

  const addBackgroundTask = useCallback((task: BackgroundGenerationTask) => {
    setBackgroundTasks((prev) => {
      if (cancelledBackgroundTaskIdsRef.current.has(task.id)) return prev;
      if (prev.some((item) => item.id === task.id)) return prev;
      return [...prev, task].slice(-12);
    });
  }, []);

  const isBackgroundTaskCancelled = useCallback(
    (taskId: string | null | undefined) =>
      Boolean(taskId && cancelledBackgroundTaskIdsRef.current.has(taskId)),
    [],
  );

  const updateBackgroundTask = useCallback(
    (taskId: string | null | undefined, patch: Partial<BackgroundGenerationTask>) => {
      if (!taskId) return;
      if (cancelledBackgroundTaskIdsRef.current.has(taskId)) return;
      setBackgroundTasks((prev) =>
        prev.map((task) =>
          task.id === taskId
            && task.status !== "generating"
            && patch.status === undefined
            ? task
            : task.id === taskId
            ? {
                ...task,
                ...patch,
                updatedAt: Date.now(),
              }
            : task,
        ),
      );
    },
    [],
  );

  const dismissBackgroundTask = useCallback((taskId: string) => {
    const task = backgroundTasks.find((item) => item.id === taskId);
    if (task?.status === "generating") {
      reviewDesk.cancel(taskId);
      reviewDesk.dismiss(taskId);
      cancelledBackgroundTaskIdsRef.current.add(taskId);
      if (
        task.hotspotId &&
        BACKGROUND_TASK_CANCEL_REMOVES_HOTSPOT_KINDS.has(task.kind)
      ) {
        updateScene(task.sourceSceneId, (scene) => ({
          ...scene,
          hotspots: (scene.hotspots || []).filter((hotspot) => hotspot.id !== task.hotspotId),
          objects: (scene.objects || []).filter((object) => object.id !== task.hotspotId),
        }));
        const pendingEntries = pendingEntryHotspotsBySceneRef.current.get(task.sourceSceneId);
        if (pendingEntries?.length) {
          const remainingEntries = pendingEntries.filter((hotspot) => hotspot.id !== task.hotspotId);
          if (remainingEntries.length) {
            pendingEntryHotspotsBySceneRef.current.set(task.sourceSceneId, remainingEntries);
          } else {
            pendingEntryHotspotsBySceneRef.current.delete(task.sourceSceneId);
          }
        }
      }
      const targetSceneId = task.kind === "enter_scene" ? task.targetSceneId : null;
      if (targetSceneId) {
        setScenesById((prev) => {
          if (!prev[targetSceneId]) return prev;
          const next = { ...prev };
          delete next[targetSceneId];
          return next;
        });
        setSceneOrder((prev) => prev.filter((sceneId) => sceneId !== targetSceneId));
        setSceneMapNodes((prev) => prev.filter((node) => node.sceneId !== targetSceneId));
        setSceneMapEdges((prev) =>
          prev.filter(
            (edge) =>
              edge.fromSceneId !== targetSceneId &&
              edge.toSceneId !== targetSceneId,
          ),
        );
        setCurrentSceneId((current) =>
          current === targetSceneId ? task.sourceSceneId : current,
        );
      }
      setChoiceFeedback(`已取消“${task.label}”的后台生成。`);
    }
    setBackgroundTasks((prev) => prev.filter((task) => task.id !== taskId));
  }, [backgroundTasks, updateScene, reviewDesk]);

  const focusBackgroundTask = useCallback(
    (taskId: string) => {
      const task = backgroundTasks.find((item) => item.id === taskId);
      if (!task) return;
      const sourceScene = scenesById[task.sourceSceneId];
      if (!sourceScene) {
        setChoiceFeedback("这个后台任务的来源场景已经不存在。");
        return;
      }
      setSceneMapOpen(false);
      setActionPanelOpen(false);
      const refreshedSourceScene =
        refreshSceneWorldClosure(sourceScene.id, { mechanicalPresence: true }) || sourceScene;
      setCurrentSceneId(refreshedSourceScene.id);
      setCurrentPageIndex(Math.max(0, sceneOrder.indexOf(refreshedSourceScene.id)));
      setCurrentSegmentIndex(0);
      setChoiceFeedback(
        task.status === "ready"
          ? `“${task.label}”已完成，已回到来源场景${task.hotspotId ? "，正在看向对应位置。" : "。"}`
          : task.status === "failed"
            ? `“${task.label}”生成失败，已回到来源场景，可重新框选。`
            : `“${task.label}”还在生成中，已回到来源场景${task.hotspotId ? "，正在看向对应位置。" : "。"}`,
      );
    },
    [backgroundTasks, refreshSceneWorldClosure, sceneOrder, scenesById],
  );

  const applyEntryTransitionPlan = useCallback(
    ({
      targetSceneId,
      sourceSceneId,
      entranceHotspotId,
      plan,
    }: {
      targetSceneId: string;
      sourceSceneId: string;
      entranceHotspotId: string;
      plan: EntryTransitionPlan | null | undefined;
    }) => {
      const title = getEntryTransitionPlanTitle(plan);
      if (!title || !plan) return "";
      const navigationLabel = createNavigationHotspotLabel({ title, subtitle: "", locationKey: "" });
      const mapPlacement = normalizeMapPlacement(plan.mapPlacement);

      const pendingEntries = pendingEntryHotspotsBySceneRef.current.get(sourceSceneId);
      if (pendingEntries?.length) {
        pendingEntryHotspotsBySceneRef.current.set(
          sourceSceneId,
          pendingEntries.map((hotspot) =>
            hotspot.id === entranceHotspotId
              ? {
                  ...hotspot,
                  label: navigationLabel,
                  content: plan.targetDescription || hotspot.content,
                  generationMessage:
                    hotspot.generationStatus === "generating"
                      ? `“${title}”正在后台生成，完成后可进入。`
                      : hotspot.generationMessage,
                }
              : hotspot,
          ),
        );
      }

      updateScene(targetSceneId, (scene) => applyEntryTransitionPlanToScene(scene, plan));
      if (mapPlacement) {
        setSceneMapNodes((prev) => {
          const sourceNode = prev.find((node) => node.sceneId === sourceSceneId);
          const targetNode = prev.find((node) => node.sceneId === targetSceneId);
          if (!sourceNode || !targetNode) return prev;
          const baseEdges = latestSessionRef.current?.sceneMapEdges || sceneMapEdges;
          const sourceConnectionCount = baseEdges.filter(
            (edge) =>
              edge.fromSceneId === sourceSceneId ||
              edge.toSceneId === sourceSceneId,
          ).length;
          const position = findGraphPosition(
            sourceNode,
            prev.filter((node) => node.sceneId !== targetSceneId),
            sourceConnectionCount,
            mapPlacement,
          );
          const next = prev.map((node) =>
            node.sceneId === targetSceneId
              ? {
                  ...node,
                  x: position.x,
                  y: position.y,
                  z: position.z,
                  floorLabel: createMapFloorLabel(position.z, mapPlacement.floorLabel || position.floorLabel),
                }
              : node,
          );
          persistCurrentSession({ sceneMapNodes: next });
          return next;
        });
      }
      updateScene(sourceSceneId, (scene) => ({
        ...scene,
        hotspots: (scene.hotspots || []).map((hotspot) =>
          hotspot.id === entranceHotspotId
            ? {
                ...hotspot,
                label: navigationLabel,
                content: plan.targetDescription || hotspot.content,
                generationMessage:
                  hotspot.generationStatus === "generating"
                    ? `“${title}”正在后台生成，完成后可进入。`
                    : hotspot.generationMessage,
              }
            : hotspot,
        ),
      }));
      setSceneMapEdges((prev) => {
        const next = prev.map((edge) =>
          edge.sourceHotspotId === entranceHotspotId
            ? {
                ...edge,
                label: navigationLabel,
                relation: mapPlacement?.relation || edge.relation,
                verticalDelta: mapPlacement?.verticalDelta ?? edge.verticalDelta,
                connectionType: mapPlacement?.connectionType || edge.connectionType,
                floorLabel: mapPlacement?.floorLabel || edge.floorLabel,
              }
            : edge,
        );
        persistCurrentSession({ sceneMapEdges: next });
        return next;
      });
      return title;
    },
    [persistCurrentSession, sceneMapEdges, updateScene],
  );

  const attachImage = useCallback(
    (sceneId: string, image: SceneImageVariant) => {
      updateScene(sceneId, (scene) => ({
        ...scene,
        imageVariants: [
          ...(scene.imageVariants || []),
          {
            ...image,
            ownerSceneId: image.ownerSceneId || scene.id,
            ownerLocationKey: image.ownerLocationKey || scene.locationKey,
          },
        ],
        activeImageId: image.id,
      }));
      setImageRefreshError((prev) => (prev?.sceneId === sceneId ? null : prev));
    },
    [updateScene],
  );

  const previewScene = useCallback((scene: SceneSnapshot, transitionVisualScene?: SceneSnapshot | null) => {
    const sceneImages = getUsableImageVariants(scene);
    const transitionImages = getUsableImageVariants(transitionVisualScene);
      const preview = sceneImages.length || !transitionImages.length
        ? scene
        : {
          ...scene,
          imageVariants: transitionImages.map((image) => ({
            ...image,
            transient: true,
          })),
          activeImageId:
            scene.activeImageId ||
            transitionVisualScene?.activeImageId ||
            transitionImages[transitionImages.length - 1]?.id,
        };

    setScenesById((prev) => ({ ...prev, [preview.id]: preview }));
    setSceneOrder((prev) => {
      const existingIndex = prev.indexOf(preview.id);
      if (existingIndex >= 0) {
        setCurrentPageIndex(existingIndex);
        return prev;
      }
      const next = [...prev, preview.id];
      setCurrentPageIndex(next.length - 1);
      return next;
    });
    setCurrentSceneId(preview.id);
    setCurrentSegmentIndex(0);
    setActionPanelOpen(false);
    setGameState("playing");
  }, []);

  const runLightInteractionHotspotSuggestion = useCallback(
    async (scene: SceneSnapshot, image: SceneImageVariant | null | undefined) => {
      if (!activeScenario || !image?.url) return;
      if (scene.explorationPlan?.visualGenerationMode === "state_package") return;
      const key = `${scene.id}:${image.id || image.url}`;
      if (inFlightLightInteractionKeysRef.current.has(key)) return;
      inFlightLightInteractionKeysRef.current.add(key);
      const directorCard = getDirectorCardSceneCard(scene);
      const expireSceneDirectorCard = () => {
        if (!directorCard) return;
        const nextBoard = expireDirectorCard(eventBoardRef.current, directorCard.id, {
          kind: "discovery",
        });
        commitEventBoard(nextBoard);
      };
      try {
        const imageDataUrl = await loadImageAsDataUrl(image.url);
        const suggestions = await suggestLightInteractionHotspots({
          currentScene: scene,
          sceneHistory,
          settings,
          activeScenario,
          imageDataUrl,
        });
        if (!suggestions.length) {
          expireSceneDirectorCard();
          return;
        }
        const hotspots = suggestions
          .map((suggestion) => createLightInteractionHotspot(scene.id, suggestion, image.id))
          .filter((hotspot): hotspot is SceneHotspot => Boolean(hotspot));
        if (!hotspots.length) {
          expireSceneDirectorCard();
          return;
        }
        let sceneForDirectedEvent = mergeHotspotsById(scene, hotspots);
        updateScene(scene.id, (storedScene) => {
          const currentActiveImageId = storedScene.activeImageId || getBaseSceneImage(storedScene)?.id;
          if (image.id && currentActiveImageId && currentActiveImageId !== image.id) return storedScene;
          const existing = storedScene.hotspots || [];
          const freshHotspots = hotspots.filter((hotspot) => {
            const labelKey = hotspot.label.trim().toLowerCase();
            return !existing.some((item) => {
              if (item.type !== hotspot.type) return false;
              const sameLabel = item.label.trim().toLowerCase() === labelKey;
              const sameEntity =
                item.entityName &&
                hotspot.entityName &&
                item.entityName.trim().toLowerCase() === hotspot.entityName.trim().toLowerCase();
              const dx = Math.abs((item.x || 0) - (hotspot.x || 0));
              const dy = Math.abs((item.y || 0) - (hotspot.y || 0));
              return (sameLabel || sameEntity) && dx < 0.06 && dy < 0.08;
            });
          });
          if (!freshHotspots.length) return storedScene;
          sceneForDirectedEvent = mergeHotspotsById(storedScene, freshHotspots);
          return mergeHotspotsById(storedScene, freshHotspots);
        });
        if (directorCard) {
          const hasActiveDirectedEvent =
            eventBoardRef.current.activeDirectedEvent?.status === "active";
          const targetHotspot = hasActiveDirectedEvent
            ? null
            : findDirectedEventTargetHotspot(sceneForDirectedEvent, directorCard);
          if (targetHotspot) {
            applyDirectorDiscoveryForScene(sceneForDirectedEvent, directorCard, targetHotspot);
          } else {
            expireSceneDirectorCard();
          }
        }
      } catch (error) {
        console.warn("[light-interaction-hotspots]", error);
        expireSceneDirectorCard();
      } finally {
        inFlightLightInteractionKeysRef.current.delete(key);
      }
    },
    [
      activeScenario,
      persistCurrentSession,
      sceneHistory,
      settings,
      applyDirectorDiscoveryForScene,
      updateScene,
    ],
  );

  const refreshSceneImage = useCallback(
    async (
      scene: SceneSnapshot | null = currentScene,
      reason: "initial" | "needed" | "manual" = "manual",
      options: {
        force?: boolean;
        instruction?: string;
        transitionReferenceImage?: CommitSceneOptions["transitionReferenceImage"];
        attachToScene?: boolean;
        versionName?: string;
        visualGenerationMode?: VisualGenerationMode;
        skipLightInteractionSuggestion?: boolean;
      } = {},
    ) => {
      if (!scene || !activeScenario) return null;
      const refreshInstruction = options.instruction?.trim();
      const segmentIndexForScene =
        scene.id === currentScene?.id ? currentSegmentIndex : 0;
      const currentImageIndex = getSegmentImageIndex(scene, segmentIndexForScene);
      const missingIndexes = getMissingImageIndexes(scene, false);
      const indexesToGenerate =
        options.force || reason === "manual"
          ? [currentImageIndex]
          : missingIndexes.includes(currentImageIndex)
            ? [currentImageIndex]
            : [];
      const scope = sessionWork.capture();
      const availableIndexes = indexesToGenerate.filter(
        (imageIndex) => !scope.images.has(`${scene.id}:${imageIndex}`),
      );
      let lastImage: SceneImageVariant | null = null;
      if (availableIndexes.length === 0) return null;
      if (reason === "manual") {
        for (const imageIndex of availableIndexes) {
          scope.failedImages.delete(`${scene.id}:${imageIndex}`);
        }
      }

      setRefreshingImageSceneIds((prev) =>
        prev.includes(scene.id) ? prev : [...prev, scene.id],
      );
      setImageRefreshError((prev) => (prev?.sceneId === scene.id ? null : prev));
      try {
        for (const imageIndex of availableIndexes) {
          scope.images.add(`${scene.id}:${imageIndex}`);
          const transitionSource = options.transitionReferenceImage
            ? {
                id: options.transitionReferenceImage.sourceImageId,
                panoramaReferenceDepth: options.transitionReferenceImage.sourceImageDepth,
              }
            : null;
          const panoramaLineage = getNextPanoramaReferenceLineage(transitionSource);
          const transitionReferenceImage = options.transitionReferenceImage
            ? {
                ...options.transitionReferenceImage,
                referenceMode:
                  panoramaLineage.mode === "text_reset" ? "text_reset" as const : "image" as const,
              }
            : undefined;
          const imagePromptInstruction = refreshInstruction
            ? `请把当前场景改成：${refreshInstruction}`
            : "";
          const sceneForImage: SceneSnapshot = refreshInstruction
            ? {
                ...scene,
                imagePrompt: [scene.imagePrompt, imagePromptInstruction]
                  .filter(Boolean)
                  .join("\n"),
                imagePrompts:
                  scene.imagePrompts && scene.imagePrompts.length > 0
                    ? scene.imagePrompts.map((prompt, index) =>
                        index === imageIndex
                          ? [prompt, imagePromptInstruction].filter(Boolean).join("\n")
                          : prompt,
                      )
                    : [[scene.imagePrompt, imagePromptInstruction].filter(Boolean).join("\n")],
              }
            : scene;
          const imageStartedAt = perfNow();
          console.log("[perf:image] scene image request started", {
            sceneId: scene.id,
            title: scene.title,
            reason,
            imageIndex,
            refreshInstruction: refreshInstruction || undefined,
            transitionReferenceKind: transitionReferenceImage?.kind,
            panoramaReferenceMode: panoramaLineage.mode,
            panoramaReferenceDepth: panoramaLineage.depth,
            model: settings.imageModel,
            size: settings.imageSize,
          });
          const image = await generateSceneImage({
            scene: sceneForImage,
            settings,
            activeScenario,
            sceneHistory,
            gameSeed: currentGameSeed || Date.now(),
            reason,
            imageIndex,
            transitionReferenceImage,
            panoramaReferenceMode: panoramaLineage.mode,
            panoramaReferenceDepth: panoramaLineage.depth,
            panoramaParentImageId: panoramaLineage.parentImageId,
          });
          if (!scope.isCurrent()) return null;
          image.panoramaReferenceMode = panoramaLineage.mode;
          image.panoramaReferenceDepth = panoramaLineage.depth;
          image.panoramaParentImageId = panoramaLineage.parentImageId;
          if (refreshInstruction) {
            image.refreshInstruction = refreshInstruction;
          }
          if (options.versionName) {
            image.versionName = options.versionName;
          }
          if (options.visualGenerationMode) {
            image.visualGenerationMode = options.visualGenerationMode;
          }
          image.ownerSceneId = scene.id;
          image.ownerLocationKey = scene.locationKey;
          image.generatedReason = reason;
          logPerf("image", imageStartedAt, {
            sceneId: scene.id,
            imageIndex,
            returnedSize: image.size,
            imageId: image.id,
          });
          if (options.attachToScene !== false) {
            attachImage(scene.id, image);
          }
          if (
            options.attachToScene !== false &&
            !options.skipLightInteractionSuggestion &&
            (options.visualGenerationMode === "natural_panorama" ||
              scene.explorationPlan?.visualGenerationMode === "natural_panorama")
          ) {
            void runLightInteractionHotspotSuggestion(scene, image);
          }
          lastImage = image;
        }
        return lastImage;
      } catch (error) {
        if (!scope.isCurrent()) return null;
        const message = (error as Error).message || "Image generation failed";
        if (reason !== "manual") {
          for (const imageIndex of availableIndexes) {
            scope.failedImages.add(`${scene.id}:${imageIndex}`);
          }
        }
        setImageRefreshError({ sceneId: scene.id, message });
        return lastImage;
      } finally {
        for (const imageIndex of availableIndexes) {
          scope.images.delete(`${scene.id}:${imageIndex}`);
        }
        if (scope.isCurrent()) setRefreshingImageSceneIds((prev) => prev.filter((sceneId) => sceneId !== scene.id));
      }
    },
    [
      activeScenario,
      attachImage,
      sessionWork,
      currentGameSeed,
      currentScene,
      currentSegmentIndex,
      runLightInteractionHotspotSuggestion,
      sceneHistory,
      settings,
    ],
  );

  const setActiveImage = useCallback(
    (sceneId: string, imageId: string) => {
      updateScene(sceneId, (scene) => {
        const targetImage = getUsableImageVariants(scene).find((image) => image.id === imageId);
        if (!targetImage || !imageBelongsToScene(targetImage, scene)) {
          console.warn("[scene-image-version:invalid]", {
            sceneId,
            imageId,
            ownerSceneId: targetImage?.ownerSceneId,
            ownerLocationKey: targetImage?.ownerLocationKey,
            transient: targetImage?.transient,
          });
          return scene;
        }
        return { ...scene, activeImageId: imageId };
      });
    },
    [updateScene],
  );

  const renameImageVariant = useCallback(
    (sceneId: string, imageId: string, versionName: string) => {
      const cleanName = versionName.trim().slice(0, 36);
      updateScene(sceneId, (scene) => ({
        ...scene,
        imageVariants: (scene.imageVariants || []).map((image) =>
          image.id === imageId
            ? {
                ...image,
                versionName: cleanName || undefined,
              }
            : image,
        ),
      }));
    },
    [updateScene],
  );

  const updateHotspot = useCallback(
    (sceneId: string, hotspotId: string, patch: Partial<SceneHotspot>) => {
      updateScene(sceneId, (scene) => ({
        ...scene,
        hotspots: (scene.hotspots || []).map((hotspot) =>
          hotspot.id === hotspotId ? { ...hotspot, ...patch } : hotspot,
        ),
      }));
    },
    [updateScene],
  );

  const playSceneTurnPerformance = useCallback(
    (sceneId: string, mode: "play" | "skip" = "play") => {
      const scene = scenesById[sceneId];
      const narration = String(scene?.turnPerformance?.narration || "").trim();
      if (!scene?.turnPerformance) return;
      updateScene(sceneId, (storedScene) =>
        mode === "skip"
          ? skipTurnPerformanceForScene(storedScene)
          : appendTurnPerformanceToScene(storedScene),
      );
      if (mode === "play" && narration) {
        setStoryLog((prev) => [
          ...prev,
          { role: "system" as const, content: narration },
        ]);
      }
    },
    [scenesById, updateScene],
  );

  const deleteHotspot = useCallback(
    async (sceneId: string, hotspotId: string) => {
      const deletedHotspot =
        (scenesById[sceneId]?.hotspots || []).find((hotspot) => hotspot.id === hotspotId) ||
        null;
      if (!deletedHotspot) return;

      updateScene(sceneId, (scene) => {
        const removeIds = new Set([hotspotId]);
        if (deletedHotspot.type === "visual_patch") {
          for (const hotspot of scene.hotspots || []) {
            if (hotspot.linkedPatchHotspotId === hotspotId) {
              removeIds.add(hotspot.id);
            }
          }
        }
        return {
          ...scene,
          hotspots: (scene.hotspots || []).filter((hotspot) => !removeIds.has(hotspot.id)),
          objects: (scene.objects || []).filter((object) => !removeIds.has(object.id)),
        };
      });

      const imageUrls = Array.from(
        new Set(
          [
            deletedHotspot.patchImageUrl,
            deletedHotspot.compositeImageUrl,
            deletedHotspot.focusImageUrl,
            deletedHotspot.focusCutoutImageUrl,
          ].filter((url): url is string => Boolean(url?.startsWith("/generated-images/"))),
        ),
      );
      for (const url of imageUrls) {
        try {
          await deleteGeneratedImage(url);
        } catch (error) {
          console.warn("[hotspot:delete-image]", error);
        }
      }
    },
    [scenesById, updateScene],
  );

  const pickUpHotspot = useCallback(
    (sceneId: string, hotspotId: string, hotspotOverride?: SceneHotspot) => {
      const scene = scenesById[sceneId];
      const storedHotspot = (scene?.hotspots || []).find((item) => item.id === hotspotId) || null;
      const hotspot =
        hotspotOverride && hotspotOverride.id === hotspotId
          ? { ...(storedHotspot || {}), ...hotspotOverride }
          : storedHotspot;
      if (!scene || !hotspot) {
        setChoiceFeedback("这个对象已经不在当前场景里。");
        return false;
      }

      const pickup = getHotspotPickupAvailability(hotspot);
      if (!pickup.canPickup) {
        setChoiceFeedback(pickup.blockedReason || "这个对象不能直接拾取。");
        return false;
      }

      const worldUpdate = createPickupWorldUpdate(scene, hotspot, activeScenario);
      if (!worldUpdate) {
        setChoiceFeedback("这个对象暂时不能放入背包。");
        return false;
      }

      const updateContext = {
        sceneId: scene.id,
        locationKey: scene.locationKey,
        source: "system",
        sourceLabel: `拾取 ${pickup.itemName}`,
      } as const;
      const nextWorldState = hydrateWorldStateGameplay(
        applyWorldUpdates(worldStateRef.current, [worldUpdate], updateContext),
        activeScenario,
      );
      worldStateRef.current = nextWorldState;
      setWorldState(nextWorldState);
      const nextEventBoard = appendWorldUpdateRecentEvents(
        eventBoardRef.current,
        [worldUpdate],
        updateContext,
      );
      eventBoardRef.current = nextEventBoard;
      setEventBoard(nextEventBoard);

      setScenesById((previous) => {
        const storedScene = previous[scene.id];
        if (!storedScene) return previous;
        const sceneWithCollection = markResourceHotspotCollected(
          storedScene,
          hotspot,
          normalizeWorldRuntime(nextWorldState.runtime).totalMinutes,
        );
        const removeIds = new Set([hotspot.id]);
        if (hotspot.type === "visual_patch") {
          for (const item of sceneWithCollection.hotspots || []) {
            if (item.linkedPatchHotspotId === hotspot.id) removeIds.add(item.id);
          }
        }
        if (hotspot.linkedPatchHotspotId) removeIds.add(hotspot.linkedPatchHotspotId);

        const shouldRemove = hotspot.pickupRemoveHotspot !== false;
        const nextScene = normalizeSceneForWorldClosure({
          ...sceneWithCollection,
          hotspots: shouldRemove
            ? (sceneWithCollection.hotspots || []).filter((item) => !removeIds.has(item.id))
            : (sceneWithCollection.hotspots || []).map((item) =>
                item.id === hotspot.id
                  ? {
                      ...item,
                      visible: false,
                      pickedUpAt: Date.now(),
                      pickedUpItemId: String(worldUpdate.id || ""),
                    }
                  : item,
              ),
          objects: (sceneWithCollection.objects || []).filter((object) => !removeIds.has(object.id)),
        }, {
          worldCharacters: worldCharactersRef.current,
          worldState: nextWorldState,
        });
        const nextScenes = {
          ...previous,
          [scene.id]: nextScene,
        };
        persistCurrentSession({
          scenesById: nextScenes,
          worldState: nextWorldState,
          eventBoard: nextEventBoard,
        });
        return nextScenes;
      });

      setStoryLog((prev) => [
        ...prev,
        {
          role: "system" as const,
          content: `获得物品：${pickup.itemName}`,
        },
      ]);
      setChoiceFeedback(`已拾取：${pickup.itemName}`);
      return true;
    },
    [activeScenario, normalizeSceneForWorldClosure, persistCurrentSession, scenesById],
  );

  const advanceCharactersAfterClockChange = useCallback(
    (
      fromTotalMinutes: number,
      toTotalMinutes: number,
      activeDialogueCharacterIds: string[] = [],
      sceneOverride?: Record<string, SceneSnapshot>,
      focusSceneId?: string | null,
      // Overnight planning must not publish positions, impressions or movement notices yet.
      previewCharacters?: Record<string, WorldCharacterState>,
    ) => {
      const baseScenes = sceneOverride || latestSessionRef.current?.scenesById || scenesById;
      const activeSceneId = focusSceneId || currentSceneId || undefined;
      const sourceCharacters = previewCharacters ?? worldCharactersRef.current;
      const pinnedCharacterIds = collectPinnedLiveEventCharacterIds(
        worldStateRef.current,
        sourceCharacters,
      );
      const movement = advanceCharactersForTime({
        worldCharacters: sourceCharacters,
        scenesById: baseScenes,
        sceneMapEdges,
        fromTotalMinutes,
        toTotalMinutes,
        playerSceneId: activeSceneId,
        activeDialogueCharacterIds,
        pinnedCharacterIds,
      });
      const projected = projectCharacterPresenceToScenes({
        scenesById: baseScenes,
        worldCharacters: movement.worldCharacters,
        totalMinutes: toTotalMinutes,
        activeDialogueCharacterIds,
      });
      if (previewCharacters) return { ...projected, events: movement.events };
      if (projected.worldCharacters !== worldCharactersRef.current) {
        worldCharactersRef.current = projected.worldCharacters;
        setWorldCharacters(projected.worldCharacters);
      }
      if (projected.scenesById !== baseScenes) setScenesById(projected.scenesById);

      if (activeSceneId && movement.events.length > 0) {
        const now = Date.now();
        const noticesByChar = new Map<string, SceneMovementNotice>();
        for (const ev of movement.events) {
          if (ev.kind !== "moved" && ev.kind !== "arrived") continue;
          if (ev.toSceneId === activeSceneId) {
            const destId = ev.destinationSceneId && ev.destinationSceneId !== activeSceneId ? ev.destinationSceneId : null;
            noticesByChar.set(ev.characterId, {
              id: `move_${ev.characterId}_${ev.atTotalMinutes}_in_${now}`,
              characterId: ev.characterId,
              characterName: ev.characterName,
              direction: "arrived",
              sceneId: activeSceneId,
              destinationName: destId ? baseScenes[destId]?.title || undefined : undefined,
              reason: ev.reason,
              createdAt: now,
            });
          } else if (ev.fromSceneId === activeSceneId && ev.toSceneId) {
            const destId = ev.destinationSceneId && ev.destinationSceneId !== ev.toSceneId ? ev.destinationSceneId : null;
            noticesByChar.set(ev.characterId, {
              id: `move_${ev.characterId}_${ev.atTotalMinutes}_out_${now}`,
              characterId: ev.characterId,
              characterName: ev.characterName,
              direction: "departed",
              sceneId: activeSceneId,
              targetSceneName: baseScenes[ev.toSceneId]?.title || undefined,
              destinationName: destId ? baseScenes[destId]?.title || undefined : undefined,
              reason: ev.reason,
              createdAt: now,
            });
          }
        }
        if (noticesByChar.size > 0) {
          const list = Array.from(noticesByChar.values()).slice(0, 3);
          setRecentSceneMovements(list);
          const localLines = list.map((item) =>
            item.direction === "arrived"
              ? `${item.characterName}刚来到「${baseScenes[activeSceneId]?.title || "这里"}」`
              : `${item.characterName}动身离开了「${baseScenes[activeSceneId]?.title || "这里"}」${item.targetSceneName ? `，往「${item.targetSceneName}」方向走` : ""}`,
          );
          recentLocalMovementsRef.current = [
            ...localLines,
            ...recentLocalMovementsRef.current,
          ].slice(0, 4);
        }
      }

      return {
        worldCharacters: projected.worldCharacters,
        scenesById: projected.scenesById,
        events: movement.events,
      };
    },
    [collectPinnedLiveEventCharacterIds, currentSceneId, sceneMapEdges, scenesById],
  );

  const syncDailyChronicleAfterClockChange = useCallback(
    (params: {
      baseWorldState: WorldState;
      baseCharacters: Record<string, WorldCharacterState>;
      baseScenes: Record<string, SceneSnapshot>;
      nextTotalMinutes: number;
      activeSceneId: string | null | undefined;
      activeDialogueCharacterIds?: string[];
      skipAutoSleepCheck?: boolean;
    }) => {
      const normalized = normalizeDailyChronicleState(
        params.baseWorldState.dailyChronicle,
        params.nextTotalMinutes,
      );
      let nextChronicle: DailyChronicleState = normalized;
      let nextChars = params.baseCharacters;
      let nextScenes = params.baseScenes;
      let caughtEvent: DailyWorldEvent | null = null;
      let chaserMovedNotice: string | undefined;

      if (!params.skipAutoSleepCheck) {
        const chase = advanceDoorstepChase({
          dailyChronicle: nextChronicle,
          worldCharacters: nextChars,
          scenesById: nextScenes,
          sceneMapEdges,
          playerSceneId: params.activeSceneId,
          currentTotalMinutes: params.nextTotalMinutes,
          activeDialogueCharacterIds: params.activeDialogueCharacterIds,
        });
        nextChronicle = chase.dailyChronicle;
        caughtEvent = chase.caughtEvent;
        chaserMovedNotice = chase.chaserMovedNotice;
        if (chase.worldCharacters !== nextChars) {
          const projected = projectCharacterPresenceToScenes({
            scenesById: nextScenes,
            worldCharacters: chase.worldCharacters,
            totalMinutes: params.nextTotalMinutes,
            activeDialogueCharacterIds: params.activeDialogueCharacterIds || [],
          });
          nextChars = projected.worldCharacters;
          nextScenes = projected.scenesById;
          worldCharactersRef.current = nextChars;
          setWorldCharacters(nextChars);
          setScenesById(nextScenes);
        }
        if (params.nextTotalMinutes >= nextChronicle.nextAutoSleepAtMinutes) {
          nextChronicle = { ...nextChronicle, pendingAutoSleep: true };
        }
      }

      const nextWorldState: WorldState = {
        ...params.baseWorldState,
        dailyChronicle: nextChronicle,
      };
      return {
        worldState: nextWorldState,
        worldCharacters: nextChars,
        scenesById: nextScenes,
        caughtEvent,
        chaserMovedNotice,
      };
    },
    [sceneMapEdges],
  );

  const commitRuntimeAction = useCallback(
    (action: WorldRuntimeAction, options?: { activeDialogueCharacterIds?: string[] }) => {
      const previousMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
      const result = settleWorldRuntimeAction(worldStateRef.current, action);
      const nextMinutes = normalizeWorldRuntime(result.worldState.runtime).totalMinutes;
      const characterSettlement = advanceCharactersAfterClockChange(
        previousMinutes,
        nextMinutes,
        options?.activeDialogueCharacterIds,
      );
      const dailySync = syncDailyChronicleAfterClockChange({
        baseWorldState: result.worldState,
        baseCharacters: characterSettlement.worldCharacters,
        baseScenes: characterSettlement.scenesById,
        nextTotalMinutes: nextMinutes,
        activeSceneId: currentSceneId,
        activeDialogueCharacterIds: options?.activeDialogueCharacterIds,
      });
      worldStateRef.current = dailySync.worldState;
      setWorldState(dailySync.worldState);

      const expiredTitles = result.expiredQuestIds
        .map((questId) => dailySync.worldState.quests.find((quest) => quest.id === questId)?.title)
        .filter(Boolean) as string[];
      const anchorScene = result.forcedRestAnchor
        ? latestSessionRef.current?.scenesById?.[result.forcedRestAnchor.sceneId] ||
          scenesById[result.forcedRestAnchor.sceneId]
        : null;
      if (anchorScene && result.forcedRestAnchor) {
        const targetPageIndex = Math.max(0, sceneOrder.indexOf(anchorScene.id));
        setCurrentSceneId(anchorScene.id);
        setCurrentPageIndex(targetPageIndex);
        setCurrentSegmentIndex(0);
        setSceneMapOpen(false);
        setChoiceFeedback(`精力耗尽，你在“${result.forcedRestAnchor.title}”醒来。`);
        persistCurrentSession({
          worldState: dailySync.worldState,
          worldCharacters: dailySync.worldCharacters,
          scenesById: dailySync.scenesById,
          currentSceneId: anchorScene.id,
          currentPageIndex: targetPageIndex,
          currentSegmentIndex: 0,
          choiceFeedback: `精力耗尽，你在“${result.forcedRestAnchor.title}”醒来。`,
        });
      } else {
        if (expiredTitles.length) {
          setChoiceFeedback(`支线任务“${expiredTitles.join("、")}”已超过期限。`);
        } else if (dailySync.chaserMovedNotice) {
          setChoiceFeedback(dailySync.chaserMovedNotice);
        }
        persistCurrentSession({
          worldState: dailySync.worldState,
          worldCharacters: dailySync.worldCharacters,
          scenesById: dailySync.scenesById,
        });
      }
      return { ...result, worldState: dailySync.worldState, previousMinutes, nextMinutes,
        movement: { worldCharacters: dailySync.worldCharacters, events: characterSettlement.events } };
    },
    [
      advanceCharactersAfterClockChange,
      currentSceneId,
      persistCurrentSession,
      sceneOrder,
      scenesById,
      syncDailyChronicleAfterClockChange,
    ],
  );

  const restAtCurrentScene = useCallback(() => {
    if (!currentSceneId) return false;
    const runtime = normalizeWorldRuntime(worldStateRef.current.runtime);
    const anchor = Object.values(runtime.restAnchors).find(
      (candidate) => candidate.sceneId === currentSceneId,
    );
    if (!anchor) {
      setChoiceFeedback("这里不是已激活的休息点。");
      return false;
    }
    const previousMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
    const result = restAtWorldAnchor(worldStateRef.current, anchor, "manual");
    const nextMinutes = normalizeWorldRuntime(result.worldState.runtime).totalMinutes;
    const characterSettlement = advanceCharactersAfterClockChange(previousMinutes, nextMinutes);
    worldStateRef.current = result.worldState;
    setWorldState(result.worldState);
    const expiredTitles = result.expiredQuestIds
      .map((questId) => result.worldState.quests.find((quest) => quest.id === questId)?.title)
      .filter(Boolean) as string[];
    const feedback = expiredTitles.length
      ? `${WORLD_ENERGY_ENABLED ? "休息后精力已恢复；" : "休息完成；"}支线任务“${expiredTitles.join("、")}”已超过期限。`
      : WORLD_ENERGY_ENABLED ? "休息后精力已完全恢复。" : "休息完成，时间推进了 6 小时。";
    setChoiceFeedback(feedback);
    persistCurrentSession({
      worldState: result.worldState,
      worldCharacters: characterSettlement.worldCharacters,
      scenesById: characterSettlement.scenesById,
      choiceFeedback: feedback,
    });
    return true;
  }, [advanceCharactersAfterClockChange, currentSceneId, persistCurrentSession]);

  const passWorldTime = useCallback(
    (
      deltaMinutes: number,
      options?: {
        kind?: "rest_short" | "wait_phase" | "sleep_morning" | "custom";
        targetPhaseLabel?: string;
        activeDialogueCharacterIds?: string[];
      },
    ) => {
      const safeDelta = Math.max(1, Math.min(2880, Math.round(Number(deltaMinutes) || 0)));
      const previousMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
      const result = settleWorldRuntimeAction(worldStateRef.current, {
        kind: "interaction",
        minutes: safeDelta,
        energyCost: 0,
      });
      const nextMinutes = normalizeWorldRuntime(result.worldState.runtime).totalMinutes;
      const characterSettlement = advanceCharactersAfterClockChange(
        previousMinutes,
        nextMinutes,
        options?.activeDialogueCharacterIds,
      );
      const dailySync = syncDailyChronicleAfterClockChange({
        baseWorldState: result.worldState,
        baseCharacters: characterSettlement.worldCharacters,
        baseScenes: characterSettlement.scenesById,
        nextTotalMinutes: nextMinutes,
        activeSceneId: currentSceneId,
        activeDialogueCharacterIds: options?.activeDialogueCharacterIds,
        skipAutoSleepCheck: options?.kind === "sleep_morning",
      });
      worldStateRef.current = dailySync.worldState;
      setWorldState(dailySync.worldState);

      const clockAfter = describeWorldTimePhase(nextMinutes);
      const sceneTitle = currentSceneId ? scenesById[currentSceneId]?.title || "" : "";
      const { enteredNames, leftNames } = summarizeSceneMovementEventsForScene(
        characterSettlement.events,
        currentSceneId,
      );
      const movementNote = dailySync.chaserMovedNotice
        ? ` · ${dailySync.chaserMovedNotice}`
        : enteredNames.length
          ? ` · ${enteredNames.slice(0, 2).join("、")} 来到这里`
          : leftNames.length
            ? ` · ${leftNames.slice(0, 2).join("、")} 离开了这里`
            : "";
      const baseText =
        options?.kind === "sleep_morning"
          ? `一觉睡到清晨，现在是 第 ${clockAfter.day} 天 ${clockAfter.timeText}。`
          : options?.kind === "wait_phase"
            ? `你静静等到${options.targetPhaseLabel || clockAfter.phaseLabel}，现在是 第 ${clockAfter.day} 天 ${clockAfter.timeText}。`
            : `${sceneTitle ? `在「${sceneTitle}」` : ""}歇了一会儿（+${formatWorldDuration(safeDelta)}），现在是 第 ${clockAfter.day} 天 ${clockAfter.timeText}（${clockAfter.phaseLabel}）。`;
      const expiredTitles = result.expiredQuestIds
        .map((questId) => dailySync.worldState.quests.find((quest) => quest.id === questId)?.title)
        .filter(Boolean) as string[];
      const feedback = `${baseText}${movementNote}${expiredTitles.length ? ` 支线「${expiredTitles.join("、")}」已超期。` : ""}`;
      setChoiceFeedback(feedback);
      persistCurrentSession({
        worldState: dailySync.worldState,
        worldCharacters: dailySync.worldCharacters,
        scenesById: dailySync.scenesById,
        choiceFeedback: feedback,
      });
      return {
        previousMinutes,
        nextMinutes,
        enteredCharacterNames: enteredNames,
        leftCharacterNames: leftNames,
        feedback,
      };
    },
    [
      advanceCharactersAfterClockChange,
      currentSceneId,
      persistCurrentSession,
      scenesById,
      syncDailyChronicleAfterClockChange,
    ],
  );

  const performInventoryItemAction = useCallback(
    (itemId: string, action: InventoryItemAction, targetSlotId?: string) => {
      const result = applyInventoryItemAction(
        activeScenario,
        worldStateRef.current,
        statusValuesRef.current,
        itemId,
        action,
        targetSlotId,
      );
      if (!result.changed) {
        setChoiceFeedback(result.message);
        return result;
      }
      worldStateRef.current = result.worldState;
      statusValuesRef.current = result.statusValues;
      setWorldState(result.worldState);
      setStatusValues(result.statusValues);
      if (result.statusLogs.length) {
        setStatusLog((current) => [...result.statusLogs, ...current].slice(0, 120));
      }
      setChoiceFeedback(result.message);
      setStoryLog((current) => [
        ...current,
        { role: "system" as const, content: result.message },
      ]);
      persistCurrentSession({
        worldState: result.worldState,
        statusValues: result.statusValues,
        statusLog: result.statusLogs.length
          ? [...result.statusLogs, ...(latestSessionRef.current?.statusLog || [])].slice(0, 120)
          : latestSessionRef.current?.statusLog || [],
      });
      return result;
    },
    [activeScenario, persistCurrentSession],
  );

  const transferSharedStorageItem = useCallback(
    (itemId: string, direction: SharedStorageTransferDirection, quantity = 1) => {
      const result = transferSharedStorageWorldItem(
        worldStateRef.current,
        itemId,
        direction,
        quantity,
      );
      const nextWorldState = hydrateWorldStateGameplay(result.worldState, activeScenario);
      const nextResult = { ...result, worldState: nextWorldState };
      setChoiceFeedback(result.message);
      if (!result.changed) return nextResult;
      worldStateRef.current = nextWorldState;
      setWorldState(nextWorldState);
      setStoryLog((current) => [
        ...current,
        { role: "system" as const, content: result.message },
      ]);
      persistCurrentSession({
        worldState: nextWorldState,
        choiceFeedback: result.message,
      });
      return nextResult;
    },
    [activeScenario, persistCurrentSession],
  );

  const performGameplayRuleAction = useCallback(
    (hotspot: SceneHotspot) => {
      if (!currentScene || !currentSceneId) {
        const result = settleGameplayRuleAction({
          rule: hotspot.gameplayRule,
          fallbackId: hotspot.id,
          scenario: activeScenario,
          worldState: worldStateRef.current,
          statusValues: statusValuesRef.current,
          worldCharacters: worldCharactersRef.current,
        });
        return {
          ...result,
          changed: false,
          message: "当前没有可结算的场景。",
          worldState: worldStateRef.current,
          statusValues: statusValuesRef.current,
          worldCharacters: worldCharactersRef.current,
          statusLogs: [],
          expiredQuestIds: [],
          forcedRestAnchor: null,
        };
      }
      const preferredRegionId = resolveSceneRuntimeRegionId(
        currentSceneId,
        sceneMapNodes,
        scenesById,
        activeScenario,
      );
      const result = settleGameplayRuleAction({
        rule: hotspot.gameplayRule,
        fallbackId: hotspot.id,
        scenario: activeScenario,
        worldState: worldStateRef.current,
        statusValues: statusValuesRef.current,
        worldCharacters: worldCharactersRef.current,
        characterId: hotspot.characterId,
        characterName: hotspot.characterName || hotspot.entityName,
        preferredRegionId,
        sceneId: currentScene.id,
        locationKey: currentScene.locationKey,
      });
      setChoiceFeedback(result.message);
      if (!result.changed) return result;

      worldStateRef.current = result.worldState;
      statusValuesRef.current = result.statusValues;
      worldCharactersRef.current = result.worldCharacters;
      setWorldState(result.worldState);
      setStatusValues(result.statusValues);
      setWorldCharacters(result.worldCharacters);
      const nextStatusLog = result.statusLogs.length
        ? [...result.statusLogs, ...(latestSessionRef.current?.statusLog || [])].slice(0, 120)
        : latestSessionRef.current?.statusLog || [];
      if (result.statusLogs.length) setStatusLog(nextStatusLog);
      setStoryLog((current) => [
        ...current,
        { role: "system" as const, content: result.message },
      ]);

      let currentScenePatch: Partial<StoredSceneSession> = {};
      const anchorScene = result.forcedRestAnchor
        ? latestSessionRef.current?.scenesById?.[result.forcedRestAnchor.sceneId] ||
          scenesById[result.forcedRestAnchor.sceneId]
        : null;
      if (anchorScene && result.forcedRestAnchor) {
        const targetPageIndex = Math.max(0, sceneOrder.indexOf(anchorScene.id));
        setCurrentSceneId(anchorScene.id);
        setCurrentPageIndex(targetPageIndex);
        setCurrentSegmentIndex(0);
        setSceneMapOpen(false);
        currentScenePatch = {
          currentSceneId: anchorScene.id,
          currentPageIndex: targetPageIndex,
          currentSegmentIndex: 0,
        };
      }
      persistCurrentSession({
        ...currentScenePatch,
        worldState: result.worldState,
        statusValues: result.statusValues,
        statusLog: nextStatusLog,
        worldCharacters: result.worldCharacters,
        choiceFeedback: result.message,
      });
      return result;
    },
    [
      activeScenario,
      currentScene,
      currentSceneId,
      persistCurrentSession,
      sceneMapNodes,
      sceneOrder,
      scenesById,
    ],
  );

  const addDialogueHotspot = useCallback(
    (payload: DialogueHotspotPayload) => {
      if (!currentScene) return null;
      const hotspot = createDialogueHotspot({
        sceneId: currentScene.id,
        payload,
      });
      const isCharacterHotspot =
        hotspot.entityKind === "character" ||
        Boolean(hotspot.characterId || hotspot.characterName);
      updateScene(currentScene.id, (scene) => ({
        ...scene,
        hotspots: [...(scene.hotspots || []), hotspot],
        objects: [
          ...(scene.objects || []),
          {
            id: hotspot.id,
            name: hotspot.label,
            description: `可与${hotspot.entityName || hotspot.characterName || "互动对象"}进行互动。`,
            state: {
              hotspotType: hotspot.type,
              entityKind: hotspot.entityKind,
              entityName: hotspot.entityName,
              interactionMode: hotspot.interactionMode,
              characterName: hotspot.characterName,
              characterId: hotspot.characterId,
              focusImageUrl: isCharacterHotspot ? undefined : hotspot.focusImageUrl,
              focusCutoutImageUrl: isCharacterHotspot ? undefined : hotspot.focusCutoutImageUrl,
              activePortraitVariantId: hotspot.activePortraitVariantId,
              activePortraitMood: hotspot.activePortraitMood,
              objectClass: hotspot.objectClass,
              pickupMode: hotspot.pickupMode,
              pickupDisabledReason: hotspot.pickupDisabledReason,
              pickupItemName: hotspot.pickupItemName,
              pickupItemType: hotspot.pickupItemType,
              pickupQuantity: hotspot.pickupQuantity,
            },
          },
        ],
      }));
      return hotspot;
    },
    [currentScene, updateScene],
  );

  const interactionCgRequests = useRef(new Set<string>());
  const requestInteractionCg = useCallback(async (sceneId: string, hotspotId: string, turn: DialogueTurn) => {
    const moment = turn.interactionCg;
    if (!moment || moment.imageUrl || settings.interactionCgMode === "off") return;
    const origin = latestSessionRef.current;
    const key = `${origin?.activeWorldSaveId}:${sceneId}:${hotspotId}:${turn.id}`;
    if (interactionCgRequests.current.has(key)) return;
    interactionCgRequests.current.add(key);
    const sameSession = () => {
      const current = latestSessionRef.current;
      return current?.selectedScenarioId === origin?.selectedScenarioId &&
        current?.currentGameSeed === origin?.currentGameSeed && current?.activeWorldSaveId === origin?.activeWorldSaveId;
    };
    const patch = (values: Partial<NonNullable<DialogueTurn["interactionCg"]>>) => {
      if (!sameSession()) return;
      updateScene(sceneId, scene => ({ ...scene, hotspots: (scene.hotspots || []).map(h => h.id !== hotspotId ? h : {
        ...h, dialogueHistory: (h.dialogueHistory || []).map(t => t.id !== turn.id || !t.interactionCg ? t : {
          ...t, interactionCg: { ...t.interactionCg, ...values },
        }),
      }) }));
    };
    patch({ status: "generating", error: undefined });
    const startedAt = perfNow();
    try { patch({ status: "ready", imageUrl: await generateInteractionCgImage(moment, settings) }); }
    catch (error) { patch({ status: "failed", error: interactionCgErrorMessage(error) }); }
    finally {
      logPerf("interaction:cg-response", startedAt, { model: settings.interactionCgModel || settings.imageModel });
      interactionCgRequests.current.delete(key);
    }
  }, [settings, updateScene]);

  const sendDialogueHotspotMessage = useCallback(
    async (
      sceneId: string,
      hotspotId: string,
      playerText: string,
      options?: {
        signal?: AbortSignal;
        interactionCg?: boolean;
        selectedCharacterId?: string;
        selectedInventoryItemIds?: string[];
        selectedInventorySelections?: Array<{ id: string; quantity: number }>;
      },
    ) => {
      if (!activeScenario) return null;
      const directScene = scenesById[sceneId] || null;
      const directHotspot =
        (directScene?.hotspots || []).find((item) => item.id === hotspotId) || null;
      const fallbackEntry: SceneSnapshot | null =
        directHotspot
          ? null
          : sceneOrder
              .map((id) => scenesById[id])
              .find((candidate): candidate is SceneSnapshot =>
                Boolean(
                  candidate &&
                    (candidate.hotspots || []).some((item) => item.id === hotspotId),
                ),
              ) || null;
      const scene = directHotspot ? directScene : fallbackEntry;
      const resolvedSceneId = scene?.id || sceneId;
      const hotspot =
        directHotspot ||
        (scene?.hotspots || []).find((item) => item.id === hotspotId) ||
        null;
      if (!scene || !hotspot || hotspot.type !== "dialogue") {
        console.warn("[dialogue-hotspot:missing]", { sceneId, hotspotId });
        return null;
      }
      const { dialogue } = sessionWork.capture();
      if (dialogue.current || options?.signal?.aborted) return null;

      const entityKind = normalizeInteractiveEntityKind(hotspot.entityKind);
      const objectInteraction = options?.interactionCg === true && ["item", "mechanism"].includes(entityKind);
      const entityName =
        hotspot.entityName ||
        hotspot.characterName ||
        hotspot.label.replace(/^(对话|互动|查看|操作|应对)\s*/, "") ||
        "对方";
      const interactionMode = normalizeInteractionMode(hotspot.interactionMode, entityKind);
      const characterName = entityKind === "character" ? entityName : "";
      const responseTurnRole = entityKind === "character" ? ("character" as const) : ("narration" as const);
      const characterProfile =
        entityKind === "character" ? findScenarioCharacterProfile(activeScenario, hotspot) : undefined;
      const characterEntry = entityKind === "character"
        ? findWorldCharacterEntryForHotspot(hotspot, worldCharactersRef.current)
        : null;
      const targetCharacterId =
        entityKind === "character"
          ? characterEntry?.[0] ||
            hotspot.characterId ||
            characterProfile?.id ||
            createWorldCharacterId(characterName)
          : null;
      const targetCharacterState = targetCharacterId
        ? characterEntry?.[1] || worldCharactersRef.current[targetCharacterId]
        : undefined;
      const scheduleGuidance = getCharacterScheduleDialogueGuidance({
        character: targetCharacterState,
        totalMinutes: normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes,
        sceneMapEdges,
      });
      const requestWorldState = normalizeWorldState(worldStateRef.current, activeScenario);
      const interactionSession = latestSessionRef.current;
      const mergedRequestStatusValues = targetCharacterId
        ? mergeStatusValuesForCharacterPrompt(
            activeScenario,
            statusValuesRef.current,
            targetCharacterState?.statusValues,
          )
        : mergeStatusValues(activeScenario, statusValuesRef.current);
      const requestStatusValues = getEffectivePlayerStatusValues(
        activeScenario,
        requestWorldState,
        mergedRequestStatusValues,
      ).values;
      const trimmedPlayerText = playerText.trim();
      const playerTurn =
        trimmedPlayerText
          ? {
              id: createHotspotId("dialogue_player"),
              role: "player" as const,
              text: trimmedPlayerText,
              createdAt: Date.now(),
            }
          : null;
      const nextHistoryForPrompt = playerTurn
        ? [...(hotspot.dialogueHistory || []), playerTurn]
        : hotspot.dialogueHistory || [];
      const selectedInventoryItemIds = normalizeSelectedInventoryItemIds(
        options?.selectedInventoryItemIds,
        worldState,
      );
      const selectedInventorySelections = Array.isArray(options?.selectedInventorySelections)
        ? options.selectedInventorySelections
            .map((selection) => ({
              id: String(selection?.id || "").trim(),
              quantity: Math.max(1, Math.floor(Number(selection?.quantity) || 1)),
            }))
            .filter((selection) => selection.id && selectedInventoryItemIds.includes(selection.id))
            .slice(0, 8)
        : [];
      const activeDirectedEvent = eventBoardRef.current.activeDirectedEvent;
      const isDirectedEventTurn =
        !findDialogueGameplayActor(activeScenario.dialogueGameplay, targetCharacterId || "") &&
        Boolean(activeDirectedEvent) &&
        activeDirectedEvent.status === "active" &&
        (
          activeDirectedEvent.id === hotspot.directedEventId ||
          activeDirectedEvent.hotspotId === hotspot.id
        );
      const requestEventBoard = ensureTextContextBudget({
        source: "dialogue",
        scene: {
          id: scene.id,
          title: scene.title,
          locationKey: scene.locationKey,
          narrativeText: scene.narrativeText,
        },
        sceneHistory: sceneHistory.slice(-5).map((item) => ({
          id: item.id,
          title: item.title,
          locationKey: item.locationKey,
          narrativeText: item.narrativeText,
        })),
        entityKind,
        entityName,
        interactionMode,
        playerText: trimmedPlayerText,
        dialogueHistory: nextHistoryForPrompt.slice(-8),
      });

      const request = dialogue.start(hotspotId, options?.signal, () => {
        setIsGenerating(false);
        setGenerationPhase(null);
      });
      if (!request) return null;
      setIsGenerating(true);
      setGenerationPhase("dialogue");
      setSceneGenerationError(null);
      const interactionStartedAt = perfNow();
      try {
        if (!objectInteraction && isDirectedEventTurn && activeDirectedEvent) {
          const result = await resolveDirectedEventTurn({
            currentScene: scene,
            sceneHistory,
            settings,
            activeScenario,
            statusValues: requestStatusValues,
            worldState: requestWorldState,
            worldCharacters,
            eventBoard: requestEventBoard,
            event: activeDirectedEvent,
            hotspot,
            playerText: trimmedPlayerText,
            dialogueHistory: nextHistoryForPrompt,
            signal: request.signal,
          });
          if (!request.isCurrent()) return null;
          logPerf("interaction:model-response", interactionStartedAt, {
            mode: "directed_event",
            sceneId: scene.id,
            hotspotId: hotspot.id,
            entityKind,
            interactionMode,
          });
          const updateContext = {
            sceneId: scene.id,
            locationKey: scene.locationKey,
            source: "dialogue",
            sourceLabel: activeDirectedEvent.title || characterName || entityName,
            characterId: targetCharacterId,
            characterName: characterName || undefined,
          } as const;
          applyResolutionStatusUpdates(activeScenario, result.statusUpdates, updateContext);
          applyDialogueWorldUpdates(result.worldUpdates, updateContext);
          if (result.worldRumor) recordWorldRumor(scene.title, result.worldRumor);
          const nextBoard = advanceActiveDirectedEventTurn(eventBoardRef.current, {
            eventId: activeDirectedEvent.id,
            outcome: result.outcome,
            settled: result.settled,
          });
          commitEventBoard(nextBoard);
          const settled = nextBoard.activeDirectedEvent?.status !== "active";
          const characterTurn = {
            id: createHotspotId("directed_event_character"),
            role: responseTurnRole,
            text: result.text,
            portraitVariantId: result.portraitVariantId,
            portraitMood: result.portraitMood,
            createdAt: Date.now(),
          };
          const nextHistory = [
            ...nextHistoryForPrompt,
            characterTurn,
          ].slice(-40);
          updateScene(resolvedSceneId, (targetScene) => ({
            ...targetScene,
            hotspots: (targetScene.hotspots || []).map((item) =>
              item.id === hotspotId
                ? {
                    ...item,
                    dialogueHistory: nextHistory,
                    content: result.text,
                    characterId:
                      entityKind === "character"
                        ? characterProfile?.id || item.characterId
                        : item.characterId,
                    characterName:
                      entityKind === "character"
                        ? characterProfile?.name || item.characterName
                        : item.characterName,
                    activePortraitVariantId:
                      entityKind === "character"
                        ? result.portraitVariantId || item.activePortraitVariantId
                        : item.activePortraitVariantId,
                    activePortraitMood:
                      entityKind === "character"
                        ? result.portraitMood || item.activePortraitMood
                        : item.activePortraitMood,
                    directedEventId: item.directedEventId || activeDirectedEvent.id,
                    directorCardId: item.directorCardId || activeDirectedEvent.cardId,
                    directedEventLocked: false,
                  }
                : item,
            ),
            objects: (targetScene.objects || []).map((object) =>
              object.id === hotspotId
                ? {
                    ...object,
                    description: result.text,
                    state: {
                      ...(object.state || {}),
                      directedEventId: activeDirectedEvent.id,
                      directedEventOutcome: result.outcome,
                      directedEventSettled: settled,
                      dialogueTurnCount: nextHistory.length,
                    },
                  }
                : object,
            ),
          }));
          setChoiceFeedback(
            settled
              ? result.outcome === "reward"
                ? "这次事件有了正向结果。"
                : result.outcome === "penalty"
                  ? "这次事件产生了代价。"
                  : "这次事件暂时告一段落。"
              : "这个对象还有后续反应，你也可以先关掉继续探索。",
          );
          commitRuntimeAction({
            kind: "interaction",
            preferredRegionId: resolveSceneRuntimeRegionId(
              scene.id,
              sceneMapNodes,
              scenesById,
              activeScenario,
            ),
          });
          return characterTurn;
        }

        const result = await generateDialogueLine({
          interactionCg: objectInteraction,
          selectedCharacterId: objectInteraction ? options?.selectedCharacterId : undefined,
          currentScene: scene,
          sceneHistory,
          settings,
          activeScenario,
          statusValues: requestStatusValues,
          worldState: requestWorldState,
          worldCharacters,
          eventBoard: requestEventBoard,
          characterName,
          entityKind,
          entityName,
          interactionMode,
          hotspot,
          playerText: trimmedPlayerText,
          dialogueHistory: nextHistoryForPrompt,
          characterProfile,
          selectedInventoryItemIds,
          selectedInventorySelections,
          scheduleGuidance,
        });
        if (!request.isCurrent()) return null;
        if (objectInteraction) {
          const latest = latestSessionRef.current;
          if (!latest || latest.selectedScenarioId !== interactionSession?.selectedScenarioId ||
              latest.currentGameSeed !== interactionSession?.currentGameSeed ||
              latest.activeWorldSaveId !== interactionSession?.activeWorldSaveId) return null;
        }
        const gameplayActor = objectInteraction ? undefined : findDialogueGameplayActor(activeScenario.dialogueGameplay, targetCharacterId || "");
        let gameplaySettled = false;
        if (gameplayActor) {
          const latest = latestSessionRef.current;
          if (!latest || latest.selectedScenarioId !== interactionSession?.selectedScenarioId ||
              latest.currentGameSeed !== interactionSession?.currentGameSeed || latest.currentSceneId !== resolvedSceneId ||
              latest.activeWorldSaveId !== interactionSession?.activeWorldSaveId) return null;
          // The language model cannot bypass this authored contract with raw ledger patches.
          result.statusUpdates = [];
          result.worldUpdates = [];
          result.hotspotUpdates = {};
          if (result.gameplayActionId) {
            const selected = evaluateDialogueGameplayAction({
              scenario: activeScenario, worldState: worldStateRef.current,
              statusValues: statusValuesRef.current, worldCharacters: worldCharactersRef.current,
              characterId: targetCharacterId || "",
            }, result.gameplayActionId);
            const settlement = selected?.evaluation.available ? performGameplayRuleAction({
              ...hotspot, id: selected.action.rule.id, gameplayRule: selected.action.rule,
            }) : null;
            gameplaySettled = Boolean(settlement?.changed);
            if (!settlement?.changed) result.text = `这件事还没有发生：${settlement?.message || selected?.evaluation.availabilityMessage || "当前条件已变化，请重新确认。"}`;
          }
        }
        logPerf("interaction:model-response", interactionStartedAt, {
          mode: "ordinary",
          sceneId: scene.id,
          hotspotId: hotspot.id,
          entityKind,
          interactionMode,
        });
        const updateContext = {
          sceneId: scene.id,
          locationKey: scene.locationKey,
          source: "dialogue",
          sourceLabel: characterName || entityName,
          characterId: targetCharacterId,
          characterName: characterName || undefined,
        } as const;
        const characterStatusIds = new Set(
          normalizeStatusPanel(activeScenario).items
            .filter((item) => (item.group || "player") === "character")
            .map((item) => item.id),
        );
        const immediateStatusUpdates = entityKind === "character"
          ? result.statusUpdates.filter((update) => !characterStatusIds.has(update.itemId))
          : result.statusUpdates;
        const immediateWorldUpdates = entityKind === "character"
          ? result.worldUpdates.filter((update) => update.kind !== "character")
          : result.worldUpdates;
        applyResolutionStatusUpdates(activeScenario, immediateStatusUpdates, updateContext);
        if (objectInteraction) {
          // A witnessed memory does not move anyone. The legacy deferred presence refresh
          // can otherwise overwrite this turn with its pre-response scene snapshot.
          applyResolutionWorldUpdates(immediateWorldUpdates, updateContext, { refreshScene: false });
        } else applyDialogueWorldUpdates(immediateWorldUpdates, updateContext);
        if (result.worldRumor) recordWorldRumor(scene.title, result.worldRumor);
        const characterTurn: DialogueTurn = {
          id: createHotspotId("dialogue_character"),
          role: responseTurnRole,
          text: result.text,
          portraitVariantId: result.portraitVariantId,
          portraitMood: result.portraitMood,
          createdAt: Date.now(),
          ...(objectInteraction ? { speakerId: options?.selectedCharacterId,
            speakerName: options?.selectedCharacterId ? worldCharacters[options.selectedCharacterId]?.name : undefined,
            interactionCg: result.cgMoment ? { ...result.cgMoment, characterId: options?.selectedCharacterId,
              characterReferenceImage: result.characterReferenceImage,
              objectReferenceImage: hotspot.focusReferenceImageUrl || "", worldStyle: activeScenario.imagePrompt || "",
              status: "idle" as const } : undefined } : {}),
        };
        const nextHistory = [...nextHistoryForPrompt, characterTurn];
        const hotspotUpdates = normalizeHotspotPickupPatchForSceneWriteback(
          result.hotspotUpdates || {},
          hotspot,
        );
        updateScene(resolvedSceneId, (targetScene) => ({
          ...targetScene,
          hotspots: (targetScene.hotspots || []).map((item) =>
                item.id === hotspotId
                  ? {
                      ...item,
                      ...hotspotUpdates,
                  dialogueHistory: objectInteraction
                    ? appendObjectInteractionTurn(item.dialogueHistory, playerTurn, characterTurn)
                    : nextHistory.slice(-40),
                  content: result.text,
                  characterId:
                    entityKind === "character"
                      ? characterProfile?.id || item.characterId
                      : item.characterId,
                  characterName:
                    entityKind === "character"
                      ? characterProfile?.name || item.characterName
                      : item.characterName,
                  activePortraitVariantId:
                    entityKind === "character"
                      ? result.portraitVariantId || item.activePortraitVariantId
                      : item.activePortraitVariantId,
                  activePortraitMood:
                    entityKind === "character"
                      ? result.portraitMood || item.activePortraitMood
                      : item.activePortraitMood,
                }
              : item,
          ),
          objects: (targetScene.objects || []).map((object) =>
            object.id === hotspotId
              ? {
                  ...object,
                  description: result.text,
              state: {
                    ...(object.state || {}),
                    objectClass: hotspotUpdates.objectClass ?? object.state?.objectClass,
                    pickupMode: hotspotUpdates.pickupMode ?? object.state?.pickupMode,
                    pickupDisabledReason:
                      hotspotUpdates.pickupDisabledReason ?? object.state?.pickupDisabledReason,
                    pickupItemId: hotspotUpdates.pickupItemId ?? object.state?.pickupItemId,
                    pickupItemName: hotspotUpdates.pickupItemName ?? object.state?.pickupItemName,
                    pickupItemType: hotspotUpdates.pickupItemType ?? object.state?.pickupItemType,
                    pickupQuantity: hotspotUpdates.pickupQuantity ?? object.state?.pickupQuantity,
                    pickupDescription:
                      hotspotUpdates.pickupDescription ?? object.state?.pickupDescription,
                    pickupUsable: hotspotUpdates.pickupUsable ?? object.state?.pickupUsable,
                    pickupRemoveHotspot:
                      hotspotUpdates.pickupRemoveHotspot ?? object.state?.pickupRemoveHotspot,
                    dialogueTurnCount: nextHistory.length,
                  },
                }
              : object,
          ),
        }));
        if (objectInteraction && shouldAutoDrawInteractionCg(settings.interactionCgMode, characterTurn.interactionCg)) {
          void requestInteractionCg(resolvedSceneId, hotspotId, characterTurn);
        }
        if (!objectInteraction) commitRuntimeAction({
          kind: "interaction",
          ...(gameplayActor ? { minutes: gameplaySettled ? 0 : 2, energyCost: 0 } : {}),
          preferredRegionId: resolveSceneRuntimeRegionId(
            scene.id,
            sceneMapNodes,
            scenesById,
            activeScenario,
          ),
        }, {
          activeDialogueCharacterIds: targetCharacterId ? [targetCharacterId] : [],
        });
        // Direct character hotspots bypass the stage ledger. Authored actions already settle per turn.
        if (!objectInteraction && !gameplayActor && targetCharacterId && trimmedPlayerText && result.text) {
          const minutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
          const dailyChronicle = recordDailyDialogueTurn({
            dailyChronicle: normalizeDailyChronicleState(worldStateRef.current.dailyChronicle, minutes),
            currentTotalMinutes: minutes, sceneId: scene.id, sceneTitle: scene.title,
            characterIds: [targetCharacterId], characterNames: [characterName], speakerIds: [targetCharacterId],
            playerText: trimmedPlayerText, aiText: result.text,
          });
          const next = { ...worldStateRef.current, dailyChronicle };
          worldStateRef.current = next;
          setWorldState(next);
          persistCurrentSession({ worldState: next });
        }
        return characterTurn;
      } catch (error) {
        if (!request.isCurrent()) return null;
        console.error("Failed to generate dialogue hotspot line", error);
        setSceneGenerationError((error as Error).message || "互动生成失败");
        return null;
      } finally {
        request.finish();
      }
    },
    [
      activeScenario,
      sessionWork,
      applyResolutionStatusUpdates,
      applyDialogueWorldUpdates,
      requestInteractionCg,
      applyResolutionWorldUpdates,
      commitRuntimeAction,
      commitEventBoard,
      ensureTextContextBudget,
      persistCurrentSession,
      performGameplayRuleAction,
      sceneHistory,
      sceneMapNodes,
      scenesById,
      settings,
      statusValues,
      worldCharacters,
      worldState,
      updateScene,
    ],
  );

  // Turns are recorded when the reply succeeds. Closing is local, even for a group.
  const finishDialogueHotspotInteraction = useCallback(
    async (_sceneId: string, hotspotId: string, _speaker?: {
      characterId?: string; characterName?: string; dialogueHistory?: DialogueTurn[];
    }) => {
      if (sessionWork.capture().dialogue.current?.hotspotId !== hotspotId) return true;
      setChoiceFeedback("这一轮互动还在生成，等对方说完后再关闭。");
      return false;
    },
    [sessionWork],
  );

  const resolveSceneEventTurnForCurrentScene = useCallback(
    async ({
      event,
      hotspot,
      playerText,
      participants,
      candidateParticipants,
      dialogueHistory,
      selectedParticipantId,
      selectedInventoryItemIds,
      selectedInventorySelections,
      liveWorldEvent,
      justArrivedCharacterIds,
      followIntent,
      headpatReply,
      stageHarnessMode,
      scenePhotos,
      storytellerPlan,
      arrivalContext,
      onStreamDelta,
      signal,
    }: {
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
      followIntent?: DialogueActionIntent;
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
    }): Promise<DirectedEventTurnResult | null> => {
      const scene = scenesById[event.sceneId] || currentScene;
      if (!scene || !activeScenario) return null;
      const targetHotspot =
        (scene.hotspots || []).find((item) => item.id === hotspot.id) || hotspot;
      const trimmedPlayerText = playerText.trim();
      const isAutonomousStageCue =
        stageHarnessMode === "proactive_encounter" ||
        stageHarnessMode === "arrival_continuation";
      if (!trimmedPlayerText && !isAutonomousStageCue) return null;
      const { dialogue } = sessionWork.capture();
      if (dialogue.current || signal?.aborted) return null;

      const selectedStageParticipant = selectedParticipantId
        ? (participants || []).find((participant) => participant.id === selectedParticipantId) || null
        : null;
      const selectedParticipantHotspot = resolveSceneEventParticipantHotspot(
        scene,
        selectedStageParticipant,
      );
      const statusTargetHotspot = selectedParticipantHotspot || targetHotspot;
      const statusTargetIsCharacter = selectedStageParticipant
        ? selectedStageParticipant.kind === "character"
        : isHotspotCharacterLike(statusTargetHotspot);
      const anchorCharacterProfile = findScenarioCharacterProfile(activeScenario, targetHotspot);
      const targetCharacterProfile = statusTargetIsCharacter
        ? findScenarioCharacterProfile(activeScenario, statusTargetHotspot)
        : undefined;
      const characterName =
        (statusTargetIsCharacter ? selectedStageParticipant?.name : "") ||
        statusTargetHotspot.characterName ||
        statusTargetHotspot.entityName ||
        targetCharacterProfile?.name ||
        statusTargetHotspot.label ||
        "对方";
      const characterEntry = statusTargetIsCharacter
        ? findWorldCharacterEntryForHotspot(statusTargetHotspot, worldCharactersRef.current)
        : null;
      const targetCharacterId =
        statusTargetIsCharacter
          ? characterEntry?.[0] ||
            selectedStageParticipant?.characterId ||
            statusTargetHotspot.characterId ||
            targetCharacterProfile?.id ||
            createWorldCharacterId(characterName)
          : null;
      const targetCharacterState = targetCharacterId
        ? characterEntry?.[1] || worldCharactersRef.current[targetCharacterId]
        : undefined;
      const requestWorldState = normalizeWorldState(worldStateRef.current, activeScenario);
      // The current UI enters through the shared performance stage. Route authored
      // actors through the same validated dialogue settlement as direct hotspots.
      if (findDialogueGameplayActor(activeScenario.dialogueGameplay, targetCharacterId || "")) {
        const dialogueHotspot = (scene.hotspots || []).find((candidate) =>
          candidate.type === "dialogue" && candidate.characterId === targetCharacterId);
        if (!dialogueHotspot) return null;
        const turn = await sendDialogueHotspotMessage(scene.id, dialogueHotspot.id, trimmedPlayerText, {
          selectedInventoryItemIds, selectedInventorySelections, signal,
        });
        return turn ? { outcome: "continue", text: turn.text, settled: false,
          portraitVariantId: turn.portraitVariantId, portraitMood: turn.portraitMood } : null;
      }
      const mergedRequestStatusValues = targetCharacterId
        ? mergeStatusValuesForCharacterPrompt(
            activeScenario,
            statusValuesRef.current,
            targetCharacterState?.statusValues,
          )
        : mergeStatusValues(activeScenario, statusValuesRef.current);
      const requestStatusValues = getEffectivePlayerStatusValues(
        activeScenario,
        requestWorldState,
        mergedRequestStatusValues,
      ).values;
      const priorHistoryForPrompt = trimDialogueHistoryByRounds(dialogueHistory || []);
      const nextHistoryForPrompt = trimmedPlayerText
        ? trimDialogueHistoryByRounds([
            ...priorHistoryForPrompt,
            {
              id: createHotspotId("scene_event_player"),
              role: "player" as const,
              text: trimmedPlayerText,
              createdAt: Date.now(),
            },
          ])
        : priorHistoryForPrompt;
      const contextEntityKind = statusTargetIsCharacter
        ? "character"
        : normalizeInteractiveEntityKind(statusTargetHotspot.entityKind);
      const contextEntityName =
        selectedStageParticipant?.name ||
        statusTargetHotspot.entityName ||
        statusTargetHotspot.characterName ||
        statusTargetHotspot.label;
      const eventBoardForRequest = ensureTextContextBudget({
        source: "scene_event",
        scene: {
          id: scene.id,
          title: scene.title,
          locationKey: scene.locationKey,
          narrativeText: scene.narrativeText,
        },
        entityKind: contextEntityKind,
        entityName: contextEntityName,
        playerText: trimmedPlayerText,
        dialogueHistory: priorHistoryForPrompt.slice(-8),
      });
      const requestEventBoard = normalizeEventBoard({
        ...eventBoardForRequest,
        activeDirectedEvent: event,
      });

      const excludedAmbientIds = new Set<string>(
        [
          ...(participants || []).map((p) => p.characterId || ""),
          ...(candidateParticipants || []).map((p) => p.characterId || ""),
        ].filter(Boolean),
      );
      const otherWorldActivities = buildAmbientOtherWorldActivities(scene.id, excludedAmbientIds);

      const runtimeTotalMinutes = normalizeWorldRuntime(requestWorldState.runtime).totalMinutes;
      // 仅将当前对话舞台参与者标记为交谈中（避免聊天时随机乱晃），同屋旁听/路过角色照常按 era 作息自由移动；
      // 舞台角色若撞上真正的就寝点（SLEEP）或固定事务岗位（job/schedule），则在本地预演中确定离场，单次流式生成前后两段转折道别。
      const stageDialogueCharacterIds = new Set<string>();
      const currentCharEntriesForTurn = Object.entries(worldCharactersRef.current) as Array<
        [string, WorldCharacterState]
      >;
      if (targetCharacterId && worldCharactersRef.current[targetCharacterId]) {
        stageDialogueCharacterIds.add(targetCharacterId);
      }
      for (const p of participants || []) {
        if (p.characterId && worldCharactersRef.current[p.characterId]) {
          stageDialogueCharacterIds.add(p.characterId);
        }
        const matched = currentCharEntriesForTurn.find(
          ([key, ch]) =>
            key === p.characterId ||
            ch.id === p.characterId ||
            ch.profileId === p.characterId ||
            (p.name && ch.name === p.name),
        );
        if (matched) stageDialogueCharacterIds.add(matched[0]);
      }
      const turnMinutes = headpatReply ? 0 : DEFAULT_INTERACTION_MINUTES;
      const pinnedForTurnClock = collectPinnedLiveEventCharacterIds(
        requestWorldState,
        worldCharactersRef.current,
      );
      const clockTransitionPreview = previewDialogueTurnClockTransition({
        worldCharacters: worldCharactersRef.current,
        scenesById,
        sceneMapEdges,
        fromTotalMinutes: runtimeTotalMinutes,
        deltaMinutes: turnMinutes,
        playerSceneId: scene.id,
        stageParticipantCharacterIds: stageDialogueCharacterIds,
        pinnedCharacterIds: pinnedForTurnClock,
      });

      const eventScheduleGuidance =
        (participants?.length
          ? buildMultiCharacterScheduleGuidance({
              participants,
              primaryCharacterId: targetCharacterId,
              worldCharacters: worldCharactersRef.current,
              totalMinutes: runtimeTotalMinutes,
              sceneMapEdges,
              scenesById,
              justArrivedCharacterIds,
            })
          : "") ||
        getCharacterScheduleDialogueGuidance({
          character: targetCharacterState,
          totalMinutes: runtimeTotalMinutes,
          sceneMapEdges,
          scenesById,
        });

      const currentFollowingCount = (
        Object.values(worldCharactersRef.current) as WorldCharacterState[]
      ).filter((ch) => isFollowingPlayer(ch)).length;
      const followStageActors = Array.from(stageDialogueCharacterIds)
        .map((charId) => worldCharactersRef.current[charId])
        .filter((ch): ch is WorldCharacterState => Boolean(ch))
        .slice(0, 3)
        .map((ch) => {
          const routineNow = getCharacterActiveRoutineStatus(ch, runtimeTotalMinutes, scenesById);
          const routineSoon = getCharacterActiveRoutineStatus(
            ch,
            runtimeTotalMinutes + 40,
            scenesById,
          );
          const busyJobLabel =
            routineNow.activeJob?.atWorkplace && routineNow.activeJob.activity
              ? `${routineNow.activeJob.activity}${
                  typeof routineNow.activeJob.endMinute === "number"
                    ? `（预计 ${String(Math.floor(routineNow.activeJob.endMinute / 60) % 24).padStart(2, "0")}:${String(routineNow.activeJob.endMinute % 60).padStart(2, "0")} 结束）`
                    : ""
                }`
              : null;
          const effectiveMood = resolveEffectiveCharacterMood({
            moodState: ch.moodState,
            moodReason: ch.moodReason,
            moodUpdatedAtMinutes: ch.moodUpdatedAtMinutes,
            currentTotalMinutes: runtimeTotalMinutes,
          });
          return {
            characterId: ch.id,
            characterName: ch.name,
            isFollowing: isFollowingPlayer(ch),
            familiarityLabel: deriveCharacterFamiliarityLabel({
              relationship: ch.relationship,
              relationshipValue: ch.relationshipValue,
            }) + "。" + contactNote(ch,scenesById),
            busyJobLabel,
            jobCompletedToday: Boolean(routineNow.jobCompletedToday),
            moodState: effectiveMood.mood,
            moodReason: effectiveMood.reason,
            inTransitLabel:
              !busyJobLabel && routineNow.isInTransit && routineNow.destinationName
                ? routineNow.destinationName
                : null,
            nearSleep: Boolean(routineNow.isSleepingTime || routineSoon.isSleepingTime),
          };
        });
      const followContext: DialogueEraActionContext | undefined = followStageActors.length
        ? {
            explicitIntent: followIntent,
            targetCharacterId: targetCharacterId || followStageActors[0]?.characterId,
            targetCharacterName:
              targetCharacterState?.name ||
              selectedStageParticipant?.name ||
              followStageActors[0]?.characterName,
            currentFollowingCount,
            maxFollowingCount: 3,
            actors: followStageActors,
          }
        : undefined;

      const interactionKind = event.id.startsWith("dialogue_event_") ? "dialogue" : "event";
      const storytellerForPrompt = normalizeStorytellerState(
        requestWorldState.storyteller,
        runtimeTotalMinutes,
      );
      const stageHarnessReachablePlaces =
        interactionKind === "dialogue"
          ? collectStorytellerReachablePlaces({
              currentSceneId: scene.id,
              scenesById,
              mapEdges: sceneMapEdges,
              worldCharacters: worldCharactersRef.current,
            })
          : [];
      const stageActorNamesForAnchor = Array.from(stageDialogueCharacterIds)
        .map((id) => worldCharactersRef.current[id]?.name)
        .filter((name): name is string => Boolean(name));
      const stageHarnessPayload =
        interactionKind === "dialogue"
          ? {
              headpatReply,
              mode: stageHarnessMode || ("player_turn" as const),
              reachablePlaces: stageHarnessReachablePlaces,
              recentFieldNotes: fieldNotesForActor(storytellerForPrompt.recentFieldNotes, targetCharacterId || undefined, characterName),
              storytellerPlan: storytellerPlan || null,
              worldFactAnchor: buildStageWorldFactAnchor({
                currentSceneId: scene.id,
                stageActorNames:
                  stageActorNamesForAnchor.length > 0
                    ? stageActorNamesForAnchor
                    : [characterName],
                worldCharacters: worldCharactersRef.current,
                scenesById,
                totalMinutes: runtimeTotalMinutes,
                recentVisitedEmptyScenes: recentVisitedEmptyScenesRef.current,
                recentLocalMovements: recentLocalMovementsRef.current,
              }),
              arrivalContext: arrivalContext || null,
              allowMoveTool: !headpatReply && stageHarnessMode !== "proactive_encounter",
              allowQuickChoices: settings.autoOptions !== false,
            }
          : undefined;

      const request = dialogue.start(targetHotspot.id, signal, () => {
        setIsGenerating(false);
        setGenerationPhase(null);
      });
      if (!request) return null;
      setIsGenerating(true);
      setGenerationPhase("dialogue");
      setSceneGenerationError(null);
      const interactionStartedAt = perfNow();
      try {
        const result = await resolveDirectedEventTurn({
          currentScene: scene,
          sceneHistory,
          settings,
          activeScenario,
          statusValues: requestStatusValues,
          worldState: requestWorldState,
          worldCharacters: worldCharactersRef.current,
          eventBoard: requestEventBoard,
          event,
          hotspot: targetHotspot,
          playerText: trimmedPlayerText,
          participants,
          // An automatic greeting has a closed cast. Keep the wider pool for player turns.
          candidateParticipants: stageHarnessMode === "proactive_encounter" ? [] : candidateParticipants,
          dialogueHistory: priorHistoryForPrompt,
          selectedParticipantId,
          selectedInventoryItemIds,
          selectedInventorySelections,
          interactionKind,
          scheduleGuidance: eventScheduleGuidance || undefined,
          timeTransition:
            !headpatReply && !isAutonomousStageCue && clockTransitionPreview.departures.length > 0
              ? {
                  deltaMinutes: clockTransitionPreview.deltaMinutes,
                  fromClockLabel: clockTransitionPreview.fromClockLabel,
                  toClockLabel: clockTransitionPreview.toClockLabel,
                  departures: clockTransitionPreview.departures,
                }
              : undefined,
          otherWorldActivities,
          followContext,
          liveWorldEvent: liveWorldEvent || undefined,
          activeDailyEvent:
            findDailyEventForScene(requestWorldState.dailyChronicle, scene.id) || undefined,
          stageHarness: stageHarnessPayload,
          scenePhotos,
          onStreamDelta: onStreamDelta && ((text) => { if (request.isCurrent()) onStreamDelta(text); }),
          signal: request.signal,
        });
        if (!request.isCurrent()) return null;
        logPerf("interaction:model-response", interactionStartedAt, {
          mode: "scene_event",
          sceneId: scene.id,
          hotspotId: targetHotspot.id,
          participantCount: participants?.length || 0,
        });
        const updateContext = {
          sceneId: scene.id,
          locationKey: scene.locationKey,
          source: "scene_event",
          sourceLabel: event.title || characterName,
          characterId: targetCharacterId,
          characterName,
        } as const;
        const targetedStatusUpdates = resolveSceneEventStatusUpdateTargets({
          scene,
          scenario: activeScenario,
          participants,
          updates: result.statusUpdates,
          worldCharacters: worldCharactersRef.current,
          fallback: {
            participantId: selectedStageParticipant?.id,
            characterId: targetCharacterId,
            characterName,
          },
        });
        const safeStatusUpdates = targetedStatusUpdates.filter((update) => {
          const itemId = String(update.itemId || "");
          const item = normalizeStatusPanel(activeScenario).items.find((entry) => entry.id === itemId);
          if ((item?.group || "player") !== "character") return true;
          return Boolean(update.targetCharacterId || update.targetCharacterName || targetCharacterId);
        });
        applyResolutionStatusUpdates(activeScenario, safeStatusUpdates, updateContext);
        applyDialogueWorldUpdates(result.worldUpdates, updateContext);
        if (result.eventResolved && liveWorldEvent?.id) {
          setLiveWorldEventStatus(
            liveWorldEvent.id,
            "completed",
            result.eventOutcomeSummary || undefined,
          );
          const rumorText =
            result.worldRumor ||
            result.eventOutcomeSummary ||
            (liveWorldEvent.eventTitle ? `在${scene.title}的「${liveWorldEvent.eventTitle}」有了结果` : null);
          if (rumorText) recordWorldRumor(scene.title, rumorText);
        } else if (result.worldRumor) {
          recordWorldRumor(scene.title, result.worldRumor);
        }
        const hotspotUpdates = normalizeHotspotPickupPatchForSceneWriteback(
          result.hotspotUpdates || {},
          targetHotspot,
        );
        const targetHotspotIsCharacter = isHotspotCharacterLike(targetHotspot);

        const nextBoard = advanceActiveDirectedEventTurn(requestEventBoard, {
          eventId: event.id,
          outcome: result.outcome,
          settled: result.settled,
        });
        commitEventBoard(nextBoard);

        const speakers = spokenCharacterIds(result.beats,
          [...(participants || []), ...(result.participants || []), ...(candidateParticipants || [])], worldCharactersRef.current);
        if (!result.beats?.length && targetCharacterId && result.text) speakers.add(targetCharacterId);
        const soleSpeaker = speakers.size === 1 ? Array.from(speakers)[0] : undefined;
        const characterTurn: DialogueTurn = {
          id: createHotspotId("scene_event_ai"),
          role: "character",
          speakerId: soleSpeaker,
          speakerName: soleSpeaker ? worldCharactersRef.current[soleSpeaker]?.name : undefined,
          text: result.text,
          portraitVariantId: result.portraitVariantId,
          portraitMood: result.portraitMood,
          createdAt: Date.now(),
        };
        const nextHistory = [...nextHistoryForPrompt, characterTurn].slice(-40);
        const nextHotspotPatch = {
          ...targetHotspot,
          ...hotspotUpdates,
          dialogueHistory: nextHistory,
          content: result.text,
          directedEventId: targetHotspot.directedEventId || event.id,
          directorCardId: targetHotspot.directorCardId || event.cardId,
          directedEventLocked: false,
          ...(targetHotspotIsCharacter
            ? {
                characterId: anchorCharacterProfile?.id || targetHotspot.characterId,
                characterName: anchorCharacterProfile?.name || targetHotspot.characterName,
                activePortraitVariantId:
                  result.portraitVariantId || targetHotspot.activePortraitVariantId,
                activePortraitMood: result.portraitMood || targetHotspot.activePortraitMood,
              }
            : {}),
        };
        updateScene(scene.id, (storedScene) => ({
          ...storedScene,
          hotspots: (storedScene.hotspots || []).map((item) =>
            item.id === targetHotspot.id ? { ...item, ...nextHotspotPatch } : item,
          ),
          objects: (storedScene.objects || []).map((object) =>
            object.id === targetHotspot.id
              ? {
                  ...object,
                  description: result.text,
                state: {
                    ...(object.state || {}),
                    objectClass: hotspotUpdates.objectClass ?? object.state?.objectClass,
                    pickupMode: hotspotUpdates.pickupMode ?? object.state?.pickupMode,
                    pickupDisabledReason:
                      hotspotUpdates.pickupDisabledReason ?? object.state?.pickupDisabledReason,
                    pickupItemId: hotspotUpdates.pickupItemId ?? object.state?.pickupItemId,
                    pickupItemName: hotspotUpdates.pickupItemName ?? object.state?.pickupItemName,
                    pickupItemType: hotspotUpdates.pickupItemType ?? object.state?.pickupItemType,
                    pickupQuantity: hotspotUpdates.pickupQuantity ?? object.state?.pickupQuantity,
                    pickupDescription:
                      hotspotUpdates.pickupDescription ?? object.state?.pickupDescription,
                    pickupUsable: hotspotUpdates.pickupUsable ?? object.state?.pickupUsable,
                    pickupRemoveHotspot:
                      hotspotUpdates.pickupRemoveHotspot ?? object.state?.pickupRemoveHotspot,
                    directedEventId: event.id,
                    directedEventOutcome: result.outcome,
                    directedEventSettled: Boolean(result.settled),
                    dialogueTurnCount: nextHistory.length,
                  },
                }
              : object,
          ),
        }));

        setChoiceFeedback(
          result.settled || result.outcome !== "continue"
            ? result.outcome === "reward"
              ? "这次事件有了正向结果。"
              : result.outcome === "penalty"
                ? "这次事件产生了代价。"
                : "这次事件暂时告一段落。"
            : "事件还在继续，你可以继续回应。",
        );
        // 应用本轮 era 真实后果（帮忙提前收工 +30分、持续情绪变化、拂袖离场）
        const rawEra = result.eraConsequences;
        const appliedWorkDecisions: DialogueWorkDecision[] = [];
        const appliedMoodChanges: DialogueMoodChange[] = [];
        const appliedSceneLeaves: DialogueSceneLeave[] = [];
        let effectiveTurnMinutes = turnMinutes;
        const currentDayForTurn = Math.floor(Math.max(0, runtimeTotalMinutes) / 1440) + 1;
        const extraStoryLogLines: string[] = [];
        const resolveWorldCharEntry = (charId?: string, charName?: string): [string, WorldCharacterState] | null => {
          if (charId && worldCharactersRef.current[charId]) {
            return [charId, worldCharactersRef.current[charId]];
          }
          const entries = Object.entries(worldCharactersRef.current) as Array<[string, WorldCharacterState]>;
          const matched = entries.find(
            ([key, ch]) =>
              (charId && (key === charId || ch.id === charId || ch.profileId === charId)) ||
              (charName && ch.name === charName),
          );
          return matched || null;
        };

        let mutatedCharsBeforeClock = false;
        let workingCharacters = { ...worldCharactersRef.current };

        for (const id of speakers) {
          const c = workingCharacters[id];
          if (c && c.currentSceneId === scene.id) {
            workingCharacters[id] = rememberContact(c, scene.id, runtimeTotalMinutes, "conversation");
            mutatedCharsBeforeClock = true;
          }
        }
        if (rawEra?.workDecisions?.length) {
          for (const wd of rawEra.workDecisions) {
            const entry = resolveWorldCharEntry(wd.characterId, wd.characterName);
            if (!entry) continue;
            const [cid, ch] = entry;
            const liveCh = workingCharacters[cid] || ch;
            const statusNow = getCharacterActiveRoutineStatus(liveCh, runtimeTotalMinutes, scenesById);
            if (wd.action === "help") {
              if (!statusNow.activeJob?.atWorkplace || statusNow.jobCompletedToday) continue;
              const helpMins = Math.max(15, Math.min(60, wd.durationMinutes || 30));
              effectiveTurnMinutes = Math.max(effectiveTurnMinutes, helpMins);
              const prevEffMood = resolveEffectiveCharacterMood({
                moodState: liveCh.moodState,
                moodReason: liveCh.moodReason,
                moodUpdatedAtMinutes: liveCh.moodUpdatedAtMinutes,
                currentTotalMinutes: runtimeTotalMinutes,
              });
              const nextMoodAfterWork =
                prevEffMood.mood === "annoyed"
                  ? "calm"
                  : prevEffMood.mood === "calm"
                    ? "cheerful"
                    : prevEffMood.mood;
              const jobLabel = statusNow.activeJob.activity || "岗位事务";
              const workMemoryNote = `第${currentDayForTurn}天在「${scene.title}」对方主动搭手帮忙完成了「${jobLabel}」。`;
              const existingMem = String(liveCh.memory || "").trim();
              workingCharacters[cid] = {
                ...liveCh,
                workCompletedDay: currentDayForTurn,
                moodState: nextMoodAfterWork,
                moodReason: nextMoodAfterWork === "cheerful" ? "有人帮忙理完了活" : liveCh.moodReason,
                moodUpdatedAtMinutes: runtimeTotalMinutes + effectiveTurnMinutes,
                memory: existingMem ? `${existingMem}\n${workMemoryNote}`.slice(-1200) : workMemoryNote,
                updatedAt: Date.now(),
              };
              mutatedCharsBeforeClock = true;
              appliedWorkDecisions.push({
                ...wd,
                characterId: cid,
                characterName: liveCh.name,
                durationMinutes: helpMins,
                jobLabel,
              });
              extraStoryLogLines.push(`你帮${liveCh.name}理完了「${jobLabel}」。`);
              recordWorldRumor(scene.title, `有人帮${liveCh.name}一起理完了「${jobLabel}」`);
            } else if (wd.action === "refuse") {
              if (!statusNow.activeJob?.atWorkplace || statusNow.jobCompletedToday) continue;
              appliedWorkDecisions.push({
                ...wd,
                characterId: cid,
                characterName: liveCh.name,
                jobLabel: statusNow.activeJob.activity,
              });
            }
          }
        }

        if (rawEra?.moodChanges?.length) {
          for (const mc of rawEra.moodChanges) {
            const entry = resolveWorldCharEntry(mc.characterId, mc.characterName);
            if (!entry) continue;
            const [cid, ch] = entry;
            const liveCh = workingCharacters[cid] || ch;
            const prevEff = resolveEffectiveCharacterMood({
              moodState: liveCh.moodState,
              moodReason: liveCh.moodReason,
              moodUpdatedAtMinutes: liveCh.moodUpdatedAtMinutes,
              currentTotalMinutes: runtimeTotalMinutes,
            });
            // Ignore noisy "calm" when never annoyed/angry
            if (mc.mood === "calm" && prevEff.mood !== "annoyed" && prevEff.mood !== "angry") {
              continue;
            }
            const nextReason = mc.mood === "calm" ? undefined : mc.reason || liveCh.moodReason;
            const disbandBecauseAngry = mc.mood === "angry" && isFollowingPlayer(liveCh);
            const nextPortraitMoodForMoodChange =
              mc.mood === "angry" || mc.mood === "annoyed"
                ? "生气"
                : mc.mood === "cheerful"
                  ? "开心"
                  : mc.mood === "calm"
                    ? "平静"
                    : undefined;
            workingCharacters[cid] = {
              ...liveCh,
              moodState: mc.mood,
              moodReason: nextReason,
              moodUpdatedAtMinutes: runtimeTotalMinutes + effectiveTurnMinutes,
              ...(nextPortraitMoodForMoodChange
                ? {
                    activePortraitMood: nextPortraitMoodForMoodChange,
                    activePortraitVariantId: undefined,
                  }
                : {}),
              ...(disbandBecauseAngry
                ? {
                    mobilityMode: "mobile",
                    companion: false,
                    autoMove: true,
                    followPortrait: null,
                    followRestore: null,
                  }
                : {}),
              updatedAt: Date.now(),
            };
            mutatedCharsBeforeClock = true;
            if (mc.mood !== prevEff.mood) {
              appliedMoodChanges.push({
                ...mc,
                characterId: cid,
                characterName: liveCh.name,
                previousMood: prevEff.mood,
              });
              if (mc.mood === "angry") {
                extraStoryLogLines.push(`${liveCh.name}动了真气。`);
                recordWorldRumor(
                  scene.title,
                  `${liveCh.name}被人惹得动了真气${mc.reason ? `（${mc.reason}）` : ""}`,
                );
              } else if (mc.mood === "calm" && (prevEff.mood === "angry" || prevEff.mood === "annoyed")) {
                extraStoryLogLines.push(`${liveCh.name}接受了道歉，脸色缓和下来。`);
                if (prevEff.mood === "angry") {
                  recordWorldRumor(scene.title, `有人向${liveCh.name}认真道了歉，两人脸色缓和下来`);
                }
              }
            }
          }
        }

        if (mutatedCharsBeforeClock) {
          worldCharactersRef.current = workingCharacters;
          setWorldCharacters(workingCharacters);
        }

        const playableSceneListForValidation = (
          Object.values(scenesById) as SceneSnapshot[]
        )
          .filter((s) => Boolean(s && hasPlayableSceneVisual(s)))
          .map((s) => ({
            id: s.id,
            title: s.title,
            isPrivateBedroom: isPrivateBedroomScene(s),
          }));
        const allActorsForValidation = (
          Object.values(worldCharactersRef.current) as WorldCharacterState[]
        ).map((c) => ({
          id: c.id,
          name: c.name,
          currentSceneId: c.currentSceneId,
        }));
        const validatedStageMove =
          !headpatReply && stageHarnessMode !== "proactive_encounter" && result.stageMove
            ? validateStageMoveCommand({
                moveCommand: result.stageMove,
                currentSceneId: scene.id,
                scenes: playableSceneListForValidation,
                findRoute: (fromId, toId) => findSceneRoute(fromId, toId, sceneMapEdges),
                knownActors: allActorsForValidation,
              })
            : null;
        const validatedStageDepartures =
          Array.isArray(result.stageDepartures) && result.stageDepartures.length > 0
            ? validateStageDepartCommands({
                departCommands: result.stageDepartures,
                currentSceneId: scene.id,
                scenes: playableSceneListForValidation,
                findRoute: (fromId, toId) => findSceneRoute(fromId, toId, sceneMapEdges),
                knownActors: allActorsForValidation,
              }).filter(
                (dep) =>
                  !validatedStageMove?.companionIds.includes(dep.characterId),
              )
            : [];

        const walkOffCharIds = new Set<string>();
        if (rawEra?.sceneLeaves?.length) {
          for (const sl of rawEra.sceneLeaves) {
            const entry = resolveWorldCharEntry(sl.characterId, sl.characterName);
            if (entry) walkOffCharIds.add(entry[0]);
          }
        }
        for (const dep of validatedStageDepartures) {
          walkOffCharIds.add(dep.characterId);
        }
        const dialogueIdsForClock = Array.from(stageDialogueCharacterIds).filter(
          (id) => !walkOffCharIds.has(id),
        );

        // 若本轮触发真实换场（[[MOVE]]）且未发生帮忙干活，则不在此处额外推进对话时钟，交由后续逐步走图推进，避免双重计时；
        // 普通对话轮正常 +10 分（帮忙干活轮 +30 分），主动开场/落地接演仅消耗轻时钟（+0 分，以免刚进场景立刻多跳 10 分钟）。
        const shouldAdvanceDialogueClock =
          appliedWorkDecisions.some((wd) => wd.action === "help") ||
          (!validatedStageMove && !isAutonomousStageCue);
        if (!shouldAdvanceDialogueClock) {
          effectiveTurnMinutes = 0;
        }
        let effectiveTimeTransition: ReturnType<typeof describeDialogueMovement> | undefined;
        if (effectiveTurnMinutes > 0) {
          const beforeMovement = worldCharactersRef.current;
          const settled = commitRuntimeAction(
            {
              kind: "interaction",
              minutes: effectiveTurnMinutes,
              preferredRegionId: resolveSceneRuntimeRegionId(
                scene.id,
                sceneMapNodes,
                scenesById,
                activeScenario,
              ),
            },
            {
              activeDialogueCharacterIds: dialogueIdsForClock,
            },
          );
          effectiveTimeTransition = describeDialogueMovement({
            worldCharacters: beforeMovement, scenesById, playerSceneId: scene.id,
            fromTotalMinutes: settled.previousMinutes, toTotalMinutes: settled.nextMinutes,
            stageParticipantCharacterIds: stageDialogueCharacterIds, simulation: settled.movement,
            separatelyHandled: walkOffCharIds,
          });
        }

        // 落地普通退场 [[DEPART:角色|地点|原因]]（非拂袖离场，不强行改 angry 情绪）
        if (validatedStageDepartures.length > 0) {
          let postDepartChars = { ...worldCharactersRef.current };
          let didDepartAny = false;
          for (const dep of validatedStageDepartures) {
            const liveCh = postDepartChars[dep.characterId];
            const destScene = scenesById[dep.destinationSceneId];
            if (!liveCh || !destScene) continue;
            postDepartChars[dep.characterId] = {
              ...liveCh,
              currentSceneId: destScene.id,
              currentLocationKey: destScene.locationKey || liveCh.currentLocationKey,
              presence: "away",
              mobilityMode: "mobile",
              companion: false,
              autoMove: true,
              movement: null,
              followPortrait: null,
              followRestore: null,
              updatedAt: Date.now(),
            };
            didDepartAny = true;
            extraStoryLogLines.push(
              `${liveCh.name}动身前往「${destScene.title}」${dep.reason ? `（${dep.reason}）` : ""}。`,
            );
            recentLocalMovementsRef.current = [
              `${liveCh.name}刚离开「${scene.title}」往「${destScene.title}」去了`,
              ...recentLocalMovementsRef.current,
            ].slice(0, 4);
          }
          if (didDepartAny) {
            const baseScenes = (latestSessionRef.current?.scenesById || scenesById) as Record<
              string,
              SceneSnapshot
            >;
            const projected = projectCharacterPresenceToScenes({
              scenesById: baseScenes,
              worldCharacters: postDepartChars,
              totalMinutes: runtimeTotalMinutes + effectiveTurnMinutes,
            });
            worldCharactersRef.current = projected.worldCharacters;
            setWorldCharacters(projected.worldCharacters);
            let nextScenesAfterDepart = projected.scenesById;
            if (currentSceneId && nextScenesAfterDepart[currentSceneId]) {
              nextScenesAfterDepart = {
                ...nextScenesAfterDepart,
                [currentSceneId]: normalizeSceneWithPresenceLedger({
                  scene: nextScenesAfterDepart[currentSceneId],
                  worldCharacters: projected.worldCharacters,
                  worldState: worldStateRef.current,
                  eventBoard: eventBoardRef.current,
                }),
              };
            }
            setScenesById(nextScenesAfterDepart);
            persistCurrentSession({
              worldCharacters: projected.worldCharacters,
              scenesById: nextScenesAfterDepart,
            });
          }
        }

        // 写回本轮舞台高密度场记（<summary>）与因果余波（[[RIPPLE:...]]）到 worldState.storyteller
        const postTurnMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
        if (result.fieldNote || (Array.isArray(result.ripples) && result.ripples.length > 0)) {
          let nextSt = normalizeStorytellerState(
            worldStateRef.current.storyteller,
            postTurnMinutes,
          );
          const stageActorNamesList = Array.from(stageDialogueCharacterIds)
            .map((id) => worldCharactersRef.current[id]?.name)
            .filter((name): name is string => Boolean(name));
          if (result.fieldNote) {
            const clockStr = describeWorldTimePhase(postTurnMinutes);
            nextSt = appendStageFieldNote(nextSt, {
              ...result.fieldNote,
              turnId: `turn_${postTurnMinutes}_${Date.now()}`,
              sceneId: scene.id,
              sceneTitle: scene.title,
              clockLabel: `第${clockStr.day}天 ${clockStr.timeText}`,
              presentIds: Array.from(stageDialogueCharacterIds),
              presentNames:
                stageActorNamesList.length > 0 ? stageActorNamesList : [characterName],
              totalMinutes: postTurnMinutes,
            });
          }
          if (Array.isArray(result.ripples)) {
            for (const rp of result.ripples) {
              // A name mentioned by the model is not proof of participation.
              const involved = stageActorNamesList.filter(name => rp.actorNames.includes(name));
              nextSt = appendStorytellerRipple(nextSt, {
                summary: rp.summary,
                actorNames: involved.length ? involved : [characterName],
                kind: rp.kind,
                currentMinutes: postTurnMinutes,
                originSceneId: scene.id,
              });
            }
          }
          const updatedWorldStateWithSt: WorldState = {
            ...worldStateRef.current,
            storyteller: nextSt,
          };
          worldStateRef.current = updatedWorldStateWithSt;
          setWorldState(updatedWorldStateWithSt);
          persistCurrentSession({ worldState: updatedWorldStateWithSt });
        }

        // 记录今日互动（无论参与事件还是纯闲聊，均留痕供今晚故事书结算与跨场景叫人续演）
        if (trimmedPlayerText || result.text) {
          const dcBase = normalizeDailyChronicleState(
            worldStateRef.current.dailyChronicle,
            postTurnMinutes,
          );
          const turnCharIds = [...new Set([...stageDialogueCharacterIds, ...speakers])];
          const turnCharNames = turnCharIds
            .map((id) => worldCharactersRef.current[id]?.name)
            .filter((n): n is string => Boolean(n));
          const matchedDailyEv = eventForSpeakers(findDailyEventForScene(dcBase, scene.id),
            participants?.length ? participants : [{ id: targetHotspot.id, characterId: targetCharacterId, name: characterName }],
            selectedParticipantId);
          const nextDc = recordDailyDialogueTurn({
            dailyChronicle: dcBase,
            currentTotalMinutes: postTurnMinutes,
            sceneId: scene.id,
            sceneTitle: scene.title,
            characterIds: turnCharIds.length ? turnCharIds : targetCharacterId ? [targetCharacterId] : [],
            characterNames: turnCharNames.length ? turnCharNames : [characterName],
            playerText: trimmedPlayerText,
            aiText: nightlyReplyText(result, [...(participants || []), ...(candidateParticipants || [])]),
            activeDailyEventId: matchedDailyEv?.id || null,
            speakerIds: isAutonomousStageCue ? [] : [...speakers].filter(id =>
              !findDialogueGameplayActor(activeScenario.dialogueGameplay, id)),
          });
          if (nextDc !== dcBase) {
            const wsWithDc: WorldState = {
              ...worldStateRef.current,
              dailyChronicle: nextDc,
            };
            worldStateRef.current = wsWithDc;
            setWorldState(wsWithDc);
            persistCurrentSession({ worldState: wsWithDc });
          }
        }

        // 在时钟推进之后再落地「拂袖离场」，确保她立刻离开当前场景前往邻近地点且不会被同拍作息拉回原地
        if (rawEra?.sceneLeaves?.length) {
          let postLeaveChars = { ...worldCharactersRef.current };
          let didMoveAny = false;
          for (const sl of rawEra.sceneLeaves) {
            const entry = resolveWorldCharEntry(sl.characterId, sl.characterName);
            if (!entry) continue;
            const [cid, ch] = entry;
            const liveCh = postLeaveChars[cid] || ch;
            const destSceneId = pickWalkOffDestinationSceneId(
              liveCh,
              scene.id,
              scenesById,
              sceneMapEdges,
            );
            const destScene = destSceneId ? scenesById[destSceneId] : null;
            const currEffMood = resolveEffectiveCharacterMood({
              moodState: liveCh.moodState,
              moodReason: liveCh.moodReason,
              moodUpdatedAtMinutes: liveCh.moodUpdatedAtMinutes,
              currentTotalMinutes: runtimeTotalMinutes + effectiveTurnMinutes,
            });
            postLeaveChars[cid] = {
              ...liveCh,
              currentSceneId: destSceneId || liveCh.currentSceneId,
              currentLocationKey: destScene?.locationKey || liveCh.currentLocationKey,
              presence: destSceneId ? "away" : liveCh.presence,
              mobilityMode: "mobile",
              companion: false,
              autoMove: true,
              movement: null,
              followPortrait: null,
              followRestore: null,
              moodState:
                currEffMood.mood === "angry" || currEffMood.mood === "annoyed"
                  ? currEffMood.mood
                  : "angry",
              moodReason: sl.reason || liveCh.moodReason || "拂袖离去",
              moodUpdatedAtMinutes: runtimeTotalMinutes + effectiveTurnMinutes,
              updatedAt: Date.now(),
            };
            didMoveAny = true;
            appliedSceneLeaves.push({
              ...sl,
              characterId: cid,
              characterName: liveCh.name,
              destinationSceneId: destSceneId || undefined,
              destinationName: destScene?.title || undefined,
            });
            extraStoryLogLines.push(
              `${liveCh.name}拂袖离开了「${scene.title}」${destScene?.title ? `，前往「${destScene.title}」` : ""}。`,
            );
            recordWorldRumor(
              scene.title,
              `${liveCh.name}当场闹翻拂袖离开${destScene?.title ? `，去了${destScene.title}` : ""}`,
            );
          }
          if (didMoveAny) {
            const baseScenes = (latestSessionRef.current?.scenesById || scenesById) as Record<
              string,
              SceneSnapshot
            >;
            const projected = projectCharacterPresenceToScenes({
              scenesById: baseScenes,
              worldCharacters: postLeaveChars,
              totalMinutes: runtimeTotalMinutes + effectiveTurnMinutes,
            });
            worldCharactersRef.current = projected.worldCharacters;
            setWorldCharacters(projected.worldCharacters);
            let nextScenesAfterLeave = projected.scenesById;
            if (currentSceneId && nextScenesAfterLeave[currentSceneId]) {
              nextScenesAfterLeave = {
                ...nextScenesAfterLeave,
                [currentSceneId]: normalizeSceneWithPresenceLedger({
                  scene: nextScenesAfterLeave[currentSceneId],
                  worldCharacters: projected.worldCharacters,
                  worldState: worldStateRef.current,
                  eventBoard: eventBoardRef.current,
                }),
              };
            }
            setScenesById(nextScenesAfterLeave);
            persistCurrentSession({
              worldCharacters: projected.worldCharacters,
              scenesById: nextScenesAfterLeave,
            });
          }
        }

        if (extraStoryLogLines.length > 0) {
          const existingStory = storyLogRef.current || [];
          const nextStory = [
            ...existingStory,
            ...extraStoryLogLines.map((content) => ({ role: "system" as const, content })),
          ].slice(-80);
          storyLogRef.current = nextStory;
          setStoryLog(nextStory);
          persistCurrentSession({ storyLog: nextStory });
        }

        const appliedEraConsequences: DialogueEraConsequences | undefined =
          appliedWorkDecisions.length || appliedMoodChanges.length || appliedSceneLeaves.length
            ? {
                ...(appliedWorkDecisions.length ? { workDecisions: appliedWorkDecisions } : {}),
                ...(appliedMoodChanges.length ? { moodChanges: appliedMoodChanges } : {}),
                ...(appliedSceneLeaves.length ? { sceneLeaves: appliedSceneLeaves } : {}),
              }
            : undefined;

        return {
          ...result,
          eraConsequences: appliedEraConsequences,
          timeTransition: effectiveTimeTransition,
          ...(validatedStageMove ? { validatedStageMove } : {}),
          ...(validatedStageDepartures.length ? { validatedStageDepartures } : {}),
        };
      } catch (error) {
        if (!request.isCurrent() || (error as Error)?.name === "AbortError") {
          return null;
        }
        console.error("Failed to resolve scene event turn", error);
        setSceneGenerationError((error as Error).message || "事件推进失败");
        return null;
      } finally {
        request.finish();
      }
    },
    [
      activeScenario,
      sessionWork,
      applyResolutionStatusUpdates,
      applyDialogueWorldUpdates,
      commitRuntimeAction,
      commitEventBoard,
      currentScene,
      currentSceneId,
      ensureTextContextBudget,
      persistCurrentSession,
      recordWorldRumor,
      sceneHistory,
      sceneMapEdges,
      sceneMapNodes,
      scenesById,
      setLiveWorldEventStatus,
      settings,
      sendDialogueHotspotMessage,
      updateScene,
      worldState,
    ],
  );

  const writeResident = useCallback((id: string, patch: Partial<WorldCharacterState>) => {
    const session = latestSessionRef.current;
    if (!session || session.gameState === "home") throw new Error("存档已关闭。");
    const people = worldCharactersRef.current;
    const next = { ...people, [id]: { ...people[id], ...patch, updatedAt: Date.now() } };
    worldCharactersRef.current = next;
    latestSessionRef.current = { ...session, worldCharacters: next };
    setWorldCharacters(next);
    persistCurrentSession({worldCharacters: next});
  }, [persistCurrentSession]);

  const generateCharacterStatePackageForScene = useCallback(
    async ({
      scene,
      baseImageUrl,
      baseImageId,
      transitionReferenceImage,
      source = "manual",
      refreshInstruction,
      background = false,
      updateWorldCharacters = true,
      targetCharacterId,
      requiredCharacterStates,
      appendToExistingPackage = false,
      versionName,
      characterSnapshot,
      residentStaging = false,
      prepareOnly = false,
      preparedPackage,
    }: {
      scene: SceneSnapshot;
      baseImageUrl?: string;
      baseImageId?: string | null;
      transitionReferenceImage?: CommitSceneOptions["transitionReferenceImage"];
      source?: "manual" | "auto";
      refreshInstruction?: string;
      background?: boolean;
      updateWorldCharacters?: boolean;
      targetCharacterId?: string;
      requiredCharacterStates?: CharacterStateCandidatePlan[];
      appendToExistingPackage?: boolean;
      versionName?: string;
      characterSnapshot?: Record<string, WorldCharacterState>;
      residentStaging?: boolean;
      prepareOnly?: boolean;
      preparedPackage?: CharacterStatePackageResult;
    }) => {
      if (!activeScenario) return null;
      const scope = sessionWork.capture();
      const packageRefreshInstruction = refreshInstruction?.trim();
      const packageCharacters = characterSnapshot || worldCharactersRef.current;
      if (!background) {
        setIsGenerating(true);
        setGenerationPhase("character_package");
        setSceneGenerationError(null);
      }
      try {
        const packageStartedAt = perfNow();
        console.log("[perf:character-package:client] submit started", {
          sceneId: scene.id,
          source,
          background,
          baseImageId: baseImageId || scene.activeImageId,
          directTransitionReference: Boolean(transitionReferenceImage?.dataUrl && !baseImageUrl),
          refreshInstruction: packageRefreshInstruction || undefined,
        });
        const result = preparedPackage ?? await generateCharacterStatePackage({
          currentScene: scene,
          sceneHistory,
          settings,
          activeScenario,
          statusValues: getEffectivePlayerStatusValues(
            activeScenario,
            normalizeWorldState(worldState, activeScenario),
            mergeStatusValues(activeScenario, statusValues),
          ).values,
          baseImageUrl,
          transitionReferenceImage,
          freshSceneFromTransition: Boolean(
            source === "auto" &&
            transitionReferenceImage?.dataUrl &&
            transitionReferenceImage.purpose !== "refresh"
          ),
          worldCharacters: packageCharacters,
          creatorOwnedSceneIslandCrop: residentStaging,
          targetCharacterId,
          requiredCharacterStates,
          gameSeed: currentGameSeed || Date.now(),
          directorEventType:
            source === "auto" && transitionReferenceImage?.dataUrl
              ? "first_enter_scene"
              : undefined,
        });
        if (!scope.isCurrent()) return null;
        if (prepareOnly) return result;
        const patchReferenceImageUrl =
          baseImageUrl ||
          result.cleanBackgroundImage?.url ||
          result.materialImage.url;
        const baseImageElement = await loadCanvasImage(patchReferenceImageUrl);
        if (!scope.isCurrent()) return null;
        const baseWidth = baseImageElement.naturalWidth || baseImageElement.width;
        const baseHeight = baseImageElement.naturalHeight || baseImageElement.height;
        const packageId = result.materialImage.id;
        // The package API re-issues an id even for a reused base. Keep the original
        // id so other independent islands and exits stay anchored to this panorama.
        const cleanBackgroundImage = residentStaging ? undefined : result.cleanBackgroundImage;
        const panoramaLineageSource = getBaseSceneImage(
          scene,
          baseImageId || scene.activeImageId,
        );
        const inheritedPanoramaDepth = transitionReferenceImage?.dataUrl
          ? Math.max(0, Math.floor(Number(transitionReferenceImage.sourceImageDepth) || 0))
          : getPanoramaReferenceDepth(panoramaLineageSource);
        const inheritedPanoramaMode = transitionReferenceImage?.dataUrl
          ? "image" as const
          : panoramaLineageSource?.panoramaReferenceMode || "text";
        const inheritedPanoramaParentImageId = transitionReferenceImage?.dataUrl
          ? transitionReferenceImage.sourceImageId
          : panoramaLineageSource?.panoramaParentImageId;
        const patchBaseImageId = cleanBackgroundImage?.id || baseImageId || scene.activeImageId;
        const generatedReason = source === "auto" ? "needed" : "manual";
        const createdByAction =
          source === "auto"
            ? "自动完成场景人物分层"
            : packageRefreshInstruction
              ? "刷新并重做场景人物分层"
              : "创作者重做场景人物分层";
        const candidates = result.candidates.map((candidate) => {
          const entityKind = normalizeInteractiveEntityKind(candidate.entityKind);
          const entityName =
            String(candidate.entityName || candidate.characterName || "互动对象").trim().slice(0, 30) ||
            "互动对象";
          const requestedCharacterId =
            entityKind === "character"
              ? candidate.characterId?.trim() || createWorldCharacterId(entityName)
              : undefined;
          const characterId =
            entityKind === "character"
              ? findWorldCharacterRecordId(packageCharacters, requestedCharacterId, entityName) ||
                requestedCharacterId
              : undefined;
          return {
            ...candidate,
            entityKind,
            entityName,
            interactionMode: normalizeInteractionMode(candidate.interactionMode, entityKind),
            characterName: entityKind === "character" ? entityName : entityName,
            characterId,
            profileId:
              entityKind === "character"
                ? packageCharacters[characterId || ""]?.profileId || candidate.characterId?.trim() || undefined
                : undefined,
          };
        });
        if (characterSnapshot) {
          for (let index = candidates.length - 1; index >= 0; index--) {
            if (candidates[index].characterId !== targetCharacterId) candidates.splice(index, 1);
          }
        }
        const directorPlan = residentStaging ? null : result.directorPlan || null;
        const directorHasEntities = Boolean(directorPlan?.entities?.length);
        const getCandidateEntityKey = (candidate: typeof candidates[number]) =>
          candidate.entityKind === "character" && candidate.characterId
            ? `character:${candidate.characterId}`
            : `entity:${candidate.id}`;
        const candidatesByEntity = new globalThis.Map<string, typeof candidates>();
        for (const candidate of candidates) {
          const key = getCandidateEntityKey(candidate);
          const group = candidatesByEntity.get(key) || [];
          group.push(candidate);
          candidatesByEntity.set(key, group);
        }
        const selectedCandidateByEntity = new globalThis.Map<string, typeof candidates[number]>();
        for (const [entityKey, group] of candidatesByEntity) {
          const characterId = group[0]?.entityKind === "character" ? group[0]?.characterId : undefined;
          const existing = characterId ? packageCharacters[characterId] : undefined;
          const directorVisibleState = directorPlan
            ? group.find((candidate) => getDirectorEntityForCandidate(directorPlan, candidate)?.visibility === "visible")
            : undefined;
          const existingState = existing?.currentStateId
            ? group.find((candidate) => candidate.id === existing.currentStateId)
            : undefined;
          const selected =
            directorVisibleState ||
            existingState ||
            group.find((candidate) => candidate.initiallyActive && candidate.quality === "good") ||
            group.find((candidate) => candidate.quality === "good") ||
            group[0];
          if (selected) selectedCandidateByEntity.set(entityKey, selected);
        }
        const visibleCandidateIds = new Set(
          [...selectedCandidateByEntity.values()]
            .filter((candidate) => {
              if (!directorHasEntities) return true;
              return getDirectorEntityForCandidate(directorPlan, candidate)?.visibility === "visible";
            })
            .map((candidate) => candidate.id),
        );
        const nextHotspots: SceneHotspot[] = [];
        const nextObjects = [];

        for (const candidate of candidates) {
          const entityKind = normalizeInteractiveEntityKind(candidate.entityKind);
          const entityName = candidate.entityName || candidate.characterName || "互动对象";
          const interactionMode = normalizeInteractionMode(candidate.interactionMode, entityKind);
          const isCharacterEntity = entityKind === "character";
          const material = result.materialImages?.find(image => image.id === candidate.materialImageId) || result.materialImage;
          const localPatch =
            candidate.patchImageUrl && candidate.patchTextureRect && candidate.patchImageSize
              ? {
                  url: candidate.patchImageUrl,
                  cropMeta: candidate.patchCropMeta || {
                    kind: "character_state_patch_crop",
                    serverCropped: true,
                  },
                  textureRect: candidate.patchTextureRect,
                  imageSize: candidate.patchImageSize,
                }
              : await createLocalPatchFromTextureRect({
                  baseImageUrl: patchReferenceImageUrl,
                  materialImageUrl: material.url,
                  textureRect: candidate.rect,
                  blockPatch: true,
                  expandBlockPatch: false,
                });
          if (!scope.isCurrent()) return null;
          const patchHotspotId = createHotspotId("char_patch");
          const dialogueHotspotId = createHotspotId("char_dialogue");
          const hotspotRect = localPatch.textureRect;
          const selection = createSelectionFromTextureRect(hotspotRect, baseWidth, baseHeight);
          const worldPosition = textureRectToWorldPosition(hotspotRect, baseWidth, baseHeight);
          const worldBounds = textureRectToWorldBounds(hotspotRect, baseWidth, baseHeight);
          const persistedPatchUrl = localPatch.url.startsWith("/generated-images/")
            ? localPatch.url
            : await persistClientImage(
                localPatch.url,
                "character_state_patch",
                {
                  ...localPatch.cropMeta,
                  sceneId: scene.id,
                  packageId,
                  stateId: candidate.id,
                  entityKind,
                  entityName,
                  interactionMode,
                  characterName: candidate.characterName,
                  stateLabel: candidate.stateLabel,
                  characterId: candidate.characterId,
                  profileId: candidate.profileId,
                  materialImageId: material.id,
                },
              );
          if (!scope.isCurrent()) return null;
          const directorEntity = getDirectorEntityForCandidate(directorPlan, candidate);
          const patchVisible = visibleCandidateIds.has(candidate.id);
          const patchHotspot: SceneHotspot = {
            id: patchHotspotId,
            type: "visual_patch",
            label: `${entityName}：${candidate.stateLabel}`,
            x: selection.x,
            y: selection.y,
            yaw: worldPosition.yaw,
            pitch: worldPosition.pitch,
            width: selection.width,
            height: selection.height,
            bounds: {
              minX: clampUnit(hotspotRect.x / Math.max(1, baseWidth)),
              maxX: clampUnit((hotspotRect.x + hotspotRect.width) / Math.max(1, baseWidth)),
              minY: clampUnit(hotspotRect.y / Math.max(1, baseHeight)),
              maxY: clampUnit((hotspotRect.y + hotspotRect.height) / Math.max(1, baseHeight)),
              ...worldBounds,
            },
            content:
              candidate.description ||
              `${entityName}处于“${candidate.stateLabel}”状态。`,
            sourceSceneId: scene.id,
            createdByAction,
            createdAt: Date.now(),
            expandedByDefault: false,
            patchImageId: material.id,
            patchSilhouetteUrl: candidate.patchSilhouetteUrl,
            patchImageUrl: persistedPatchUrl,
            patchImageSize: localPatch.imageSize,
            patchTextureRect: localPatch.textureRect,
            baseImageId: patchBaseImageId,
            patchVisible,
            entityKind,
            entityName,
            interactionMode,
            characterName: candidate.characterName,
            characterId: isCharacterEntity ? candidate.characterId : undefined,
            characterStatePackageId: packageId,
            characterStateId: candidate.id,
            sourceDesignKey: isCharacterEntity
              ? resolveCharacterDesignKey({
                  characterId: candidate.characterId,
                  characterName: candidate.characterName,
                  profiles: activeScenario?.characterProfiles,
                  worldCharacters: packageCharacters,
                }) || undefined
              : undefined,
            conflictingStateIds: candidate.conflictingStateIds,
            directorPlanId: directorPlan?.id,
            directorEntityId: directorEntity?.entityId,
            directorEventType: directorPlan?.eventType,
            directorInteractionGoal: directorEntity?.interactionGoal,
          };
          const dialogueHotspot = createDialogueHotspot({
            sceneId: scene.id,
            payload: {
              characterName: candidate.characterName,
              entityKind,
              entityName,
              interactionMode,
              selection,
              baseImageId: patchBaseImageId,
              worldPosition,
              worldBounds,
              objectClass: isCharacterEntity ? undefined : "scene",
            },
          });
          const initialInteractionText = String(
            directorEntity?.initialInteractionText ||
              candidate.initialInteractionText ||
              candidate.interactionContext ||
              candidate.dialogueContext ||
              (isCharacterEntity
                ? candidate.stateLabel
                : `${entityName}处于“${candidate.stateLabel}”状态，可以进一步${interactionMode === "use" ? "操作" : "查看"}。`),
          ).trim();
          const initialInteractionTurn = initialInteractionText
            ? {
                id: createHotspotId("dialogue_character"),
                role: isCharacterEntity ? ("character" as const) : ("narration" as const),
                text: initialInteractionText,
                createdAt: Date.now(),
              }
            : null;
          const dialogueWithState: SceneHotspot = {
            ...dialogueHotspot,
            id: dialogueHotspotId,
            label: getEntityInteractionLabel(entityKind, entityName, interactionMode),
            content:
              initialInteractionText ||
              `${getEntityInteractionContent(entityKind, entityName, interactionMode)}当前状态：${candidate.stateLabel}。`,
            visible: patchVisible,
            dialogueHistory: initialInteractionTurn ? [initialInteractionTurn] : [],
            linkedPatchHotspotId: patchHotspotId,
            characterStatePackageId: packageId,
            characterStateId: candidate.id,
            entityKind,
            entityName,
            interactionMode,
            characterName: candidate.characterName,
            characterId: isCharacterEntity ? candidate.characterId : undefined,
            directorPlanId: directorPlan?.id,
            directorEntityId: directorEntity?.entityId,
            directorEventType: directorPlan?.eventType,
            directorInteractionGoal: directorEntity?.interactionGoal,
            createdByAction:
              source === "auto"
                ? `自动场景人物分层互动：${entityName} / ${candidate.stateLabel}`
                : `创作者场景人物分层互动：${entityName} / ${candidate.stateLabel}`,
          };
          nextHotspots.push(patchHotspot, dialogueWithState);
          nextObjects.push(
            {
              id: patchHotspot.id,
              name: patchHotspot.label,
              description: patchHotspot.content || "",
              state: {
                hotspotType: patchHotspot.type,
                entityKind,
                entityName,
                interactionMode,
                characterName: candidate.characterName,
                characterId: isCharacterEntity ? candidate.characterId : undefined,
                profileId: candidate.profileId,
                stateLabel: candidate.stateLabel,
                packageId,
                stateId: candidate.id,
                quality: candidate.quality,
                visible: patchVisible,
                directorPlanId: directorPlan?.id,
                directorEntityId: directorEntity?.entityId,
                directorVisibility: directorEntity?.visibility,
              },
            },
            {
              id: dialogueWithState.id,
              name: dialogueWithState.label,
              description: dialogueWithState.content || "",
              state: {
                hotspotType: dialogueWithState.type,
                entityKind,
                entityName,
                interactionMode,
                characterName: candidate.characterName,
                characterId: isCharacterEntity ? candidate.characterId : undefined,
                profileId: candidate.profileId,
                stateLabel: candidate.stateLabel,
                packageId,
                stateId: candidate.id,
                linkedPatchHotspotId: patchHotspot.id,
                visible: patchVisible,
                directorPlanId: directorPlan?.id,
                directorEntityId: directorEntity?.entityId,
                directorVisibility: directorEntity?.visibility,
                directorInteractionGoal: directorEntity?.interactionGoal,
              },
            },
          );
        }

        const returnHotspotPlacement = result.returnHotspotPlacement || null;
        if (characterSnapshot) {
          const latestScene = latestSessionRef.current?.scenesById[scene.id];
          if (!latestScene || latestScene.activeImageId !== scene.activeImageId) {
            throw new Error("场景图片在放置期间改变，请在新画面上重新放置。");
          }
          if (!worldCharactersRef.current[targetCharacterId!]) throw new Error("人物已被移除，本次放置未应用。");
          const selected = [...selectedCandidateByEntity.values()].find(candidate => candidate.characterId === targetCharacterId);
          if (!selected || !visibleCandidateIds.has(selected.id)) throw new Error("人物未出现在场景中，原位置已保留。");
          result.candidates = [selected];
          if (residentStaging) {
            const live = worldCharactersRef.current[targetCharacterId!];
            const before = characterSnapshot[targetCharacterId!];
            if (live.name !== before.name || selectedArt(live)?.id !== selectedArt(before)?.id ||
                selectedArt(live)?.image !== selectedArt(before)?.image ||
                !live.routineProfile?.rules?.some(rule => rule.sceneId === scene.id && rule.activity === requiredCharacterStates?.[0]?.stateLabel)) {
              throw new Error("人物、立绘或作息已改变，未应用旧的入景图。");
            }
            // Select a pose only if already here. Remote islands never move the actor.
            if (live.currentSceneId === scene.id && !live.movement && !isFollowingPlayer(live)) {
              writeResident(live.id, {currentStateId: selected.id, currentStateLabel: selected.stateLabel});
            }
          } else updateWorldCharacterDossier(
            targetCharacterId!,
            creationCharacterPlacement(
              scene,
              { id: selected.id, label: selected.stateLabel },
              worldCharactersRef.current[targetCharacterId!],
            ),
          );
        }
        updateScene(scene.id, (storedScene) => {
          const previousCharacterPackageIds = new Set(
            (storedScene.hotspots || [])
              .map((hotspot) => hotspot.characterStatePackageId)
              .filter((id): id is string => Boolean(id)),
          );
          const keptHotspots = (storedScene.hotspots || []).map((hotspot) => {
            const placedHotspot = shouldApplyReturnHotspotPlacement(hotspot, returnHotspotPlacement)
              ? applyReturnHotspotPlacement(hotspot, returnHotspotPlacement)
              : hotspot;
            if (appendToExistingPackage) return placedHotspot;
            if (placedHotspot.baseImageId) {
              return placedHotspot;
            }
            if (
              !placedHotspot.characterStatePackageId ||
              !previousCharacterPackageIds.has(placedHotspot.characterStatePackageId)
            ) {
              return placedHotspot;
            }
            if (placedHotspot.type === "visual_patch") {
              return { ...placedHotspot, patchVisible: false };
            }
            return { ...placedHotspot, visible: false };
          });
          const keptObjects = (storedScene.objects || []).map((object) => {
            if (appendToExistingPackage) return object;
            const objectPackageId =
              typeof object.state?.packageId === "string" ? object.state.packageId : undefined;
            if (!objectPackageId || !previousCharacterPackageIds.has(objectPackageId)) {
              return object;
            }
            return {
              ...object,
              state: {
                ...object.state,
                visible: false,
                hiddenByNewCharacterPackage: packageId,
              },
            };
          });

          const nextScene: SceneSnapshot = {
            ...storedScene,
            imageVariants: [
              ...(storedScene.imageVariants || []),
              ...(cleanBackgroundImage
                ? [
                    {
                      ...cleanBackgroundImage,
                      sourceImageId: undefined,
                      ownerSceneId: storedScene.id,
                      ownerLocationKey: storedScene.locationKey,
                      generatedReason,
                      refreshInstruction: packageRefreshInstruction || cleanBackgroundImage.refreshInstruction,
                      versionName,
                      visualGenerationMode: "state_package",
                      panoramaReferenceDepth: inheritedPanoramaDepth,
                      panoramaReferenceMode: inheritedPanoramaMode,
                      panoramaParentImageId: inheritedPanoramaParentImageId,
                    },
                  ]
                : []),
              ...(result.materialImages || [result.materialImage]).map(image => ({
                ...image,
                sourceImageId: cleanBackgroundImage?.id || baseImageId || storedScene.activeImageId,
                ownerSceneId: storedScene.id,
                ownerLocationKey: storedScene.locationKey,
                generatedReason,
                refreshInstruction: packageRefreshInstruction || image.refreshInstruction,
                versionName,
                visualGenerationMode: "state_package" as const,
                transient: true,
              })),
            ],
            activeImageId: cleanBackgroundImage?.id || storedScene.activeImageId,
            pendingTransitionReferenceImage: undefined,
            hotspots: [...keptHotspots, ...nextHotspots],
            objects: [...keptObjects, ...nextObjects],
          };
          let characters = worldCharactersRef.current;
          if (updateWorldCharacters) {
            const previous = characters;
            const next = { ...previous };
            const now = Date.now();
            for (const selected of selectedCandidateByEntity.values()) {
              if (selected.entityKind !== "character" || !selected.characterId) continue;
              const characterId = selected.characterId;
              if (!visibleCandidateIds.has(selected.id)) continue;
              const existing = previous[characterId];
              const activityLocation = createSceneActivityLocation(scene, "home");
              next[characterId] = {
                ...(existing || {}),
                id: characterId,
                name: selected.characterName,
                profileId: selected.profileId || existing?.profileId || null,
                currentSceneId: scene.id,
                currentLocationKey: scene.locationKey,
                presence: "present",
                currentStateId: selected.id,
                currentStateLabel: selected.stateLabel,
                homeSceneId: existing?.homeSceneId ?? scene.id,
                homeLocationKey: existing?.homeLocationKey ?? scene.locationKey,
                activityLocations: existing?.activityLocations?.length
                  ? existing.activityLocations
                  : activityLocation
                    ? [activityLocation]
                    : [],
                mobilityMode: existing?.mobilityMode || "fixed",
                importance: existing?.importance || "temporary",
                autoMove: existing?.autoMove ?? false,
                source: "character_state_package",
                updatedAt: now,
                lastSeenAt: now,
              };
            }
            characters = next;
          }
          const projected = projectCharacterPresenceToScenes({
            scenesById: { [scene.id]: applySceneDirectorPlanToScene(nextScene, directorPlan) },
            worldCharacters: characters,
            totalMinutes: normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes,
          });
          if (projected.worldCharacters !== worldCharactersRef.current) {
            worldCharactersRef.current = projected.worldCharacters;
            setWorldCharacters(projected.worldCharacters);
          }
          return projected.scenesById[scene.id];
        });
        logPerf("character-package:client-total", packageStartedAt, {
          sceneId: scene.id,
          packageId,
          source,
          background,
          candidates: result.candidates.length,
          hotspots: nextHotspots.length,
          characters: [...selectedCandidateByEntity.values()].filter(
            (candidate) => candidate.entityKind === "character" && candidate.characterId,
          ).length,
          entities: selectedCandidateByEntity.size,
          directorPlanId: directorPlan?.id,
          directorEntities: directorPlan?.entities.length || 0,
          visibleCandidateIds: [...visibleCandidateIds],
        });
        return result;
      } catch (error) {
        if (!scope.isCurrent()) return null;
        console.error("Failed to generate character state package", error);
        const message = (error as Error).message || "";
        const friendlyMessage =
          message.includes("fetch failed") ||
          message.includes("network error") ||
          message.includes("互动对象状态包的素材图生成暂时连接失败") ||
          message.includes("角色状态包的素材图生成暂时连接失败")
            ? "场景人物分层的素材图生成暂时连接失败。请稍后重试；底层网络错误已记录在本地日志。"
            : message || "场景人物分层生成失败";
        if (!background) {
          setSceneGenerationError(
            source === "auto"
              ? `${friendlyMessage} 新场景已保留，可在创作模式手动重试。`
              : friendlyMessage,
          );
        }
        if (characterSnapshot) throw new Error(friendlyMessage);
        return null;
      } finally {
        if (!background && scope.isCurrent()) {
          setIsGenerating(false);
          setGenerationPhase(null);
        }
      }
    },
    [
      activeScenario,
      sessionWork,
      currentGameSeed,
      sceneHistory,
      settings,
      statusValues,
      updateScene,
      worldCharacters,
      updateWorldCharacterDossier,
      writeResident,
    ],
  );

  useEffect(() => {
    if (gameState !== "playing" || !activeScenario) return;
    const now = Date.now();
    for (const scene of Object.values(scenesById) as SceneSnapshot[]) {
      if (
        deferredCharacterPackageSceneIdsRef.current.has(scene.id) ||
        (deferredCharacterPackageRetryAtRef.current.get(scene.id) || 0) > now
      ) {
        continue;
      }
      const batch = selectDeferredCharacterPackageBatch(scene, worldCharacters);
      if (!batch.length) continue;
      const baseImage = getBaseSceneImage(scene, scene.activeImageId);
      if (!baseImage?.url) continue;

      const characterIds = batch.map(({ characterId }) => characterId);
      deferredCharacterPackageSceneIdsRef.current.add(scene.id);
      void generateCharacterStatePackageForScene({
        scene,
        baseImageUrl: baseImage.url,
        baseImageId: baseImage.id,
        source: "auto",
        background: true,
        requiredCharacterStates: buildDeferredCharacterStateCandidates(batch),
        appendToExistingPackage: true,
      })
        .then((result) => {
          if (!result) {
            deferredCharacterPackageRetryAtRef.current.set(scene.id, Date.now() + 60_000);
            window.setTimeout(
              () => setDeferredCharacterPackageQueueVersion((version) => version + 1),
              60_000,
            );
            return;
          }
          deferredCharacterPackageRetryAtRef.current.delete(scene.id);
          updateScene(scene.id, (storedScene) => ({
            ...storedScene,
            state: {
              ...storedScene.state,
              flags: {
                ...storedScene.state?.flags,
                runtimeRegionDeferredCharacterPackage: true,
                runtimeRegionDeferredCharacterPackageLastBatchAt: Date.now(),
                runtimeRegionDeferredCharacterPackageLastCharacterIds: characterIds,
              },
            },
          }));
        })
        .finally(() => {
          deferredCharacterPackageSceneIdsRef.current.delete(scene.id);
          // A character may arrive while the current 3–4 person batch is in flight.
          // Re-scan immediately after it settles so that the next threshold is not
          // left waiting for an unrelated player action or clock tick.
          setDeferredCharacterPackageQueueVersion((version) => version + 1);
        });
    }
  }, [
    activeScenario,
    deferredCharacterPackageQueueVersion,
    gameState,
    generateCharacterStatePackageForScene,
    scenesById,
    updateScene,
    worldCharacters,
  ]);

  const startBackgroundEntrySceneGeneration = useCallback(
    ({
      scene,
      sourceSceneId,
      entranceHotspotId,
      backgroundTaskId,
      initialProviderTrace,
      transitionReferenceImage,
      regionAction,
    }: {
      scene: SceneSnapshot;
      sourceSceneId: string;
      entranceHotspotId: string;
      backgroundTaskId?: string;
      initialProviderTrace?: ProviderRequestTrace[];
      transitionReferenceImage?: CommitSceneOptions["transitionReferenceImage"];
      regionAction?: RegionActionPayload;
    }) => {
      const scope = sessionWork.capture();
      const cancelled = () => !scope.isCurrent() || isBackgroundTaskCancelled(backgroundTaskId);
      void (async () => {
        const startedAt = perfNow();
        let providerTrace: ProviderRequestTrace[] = initialProviderTrace || [];
        const captureProviderTrace = <T,>(result: T): T => {
          if (cancelled()) return result;
          providerTrace = mergeProviderRequestTraces(providerTrace, result);
          if (providerTrace.length) updateBackgroundTask(backgroundTaskId, { providerTrace });
          return result;
        };
        console.log("[perf:background-entry] started", {
          sourceSceneId,
          targetSceneId: scene.id,
          entranceHotspotId,
          explorationPlan: scene.explorationPlan,
        });
        if (cancelled()) return;
        const useNaturalPanorama = shouldUseNaturalPanoramaBranch(scene);
        const sourceSceneForPlan = scenesById[sourceSceneId];
        const fallbackSourceScene = sourceSceneForPlan || scene;
        const entryPlanPromise =
          !useNaturalPanorama &&
          activeScenario &&
          regionAction &&
          transitionReferenceImage?.dataUrl
            ? planEntryTransition({
                currentScene: scene,
                sourceScene: sourceSceneForPlan,
                sceneHistory,
                settings,
                activeScenario,
                regionAction,
                imageDataUrl: transitionReferenceImage.dataUrl,
                transitionReferenceImage,
              }).then(captureProviderTrace).catch((error) => {
                console.warn("[entry-transition:plan]", error);
                return null;
              })
            : Promise.resolve(null);
        let ok = false;
        let displayTitle = scene.title || "新地点";
        let sourceEntranceFinalized = false;
        let finalizedTargetScene: SceneSnapshot | null = null;
        const syncEntityRegistryForScenes = (
          nextScenes: Record<string, SceneSnapshot>,
          nextCharacters: Record<string, WorldCharacterState> = worldCharactersRef.current,
        ) => {
          if (!activeScenario) return worldStateRef.current;
          const synced = syncWorldEntityRegistryInState(worldStateRef.current, {
            scenario: activeScenario,
            scenes: Object.values(nextScenes).filter(Boolean) as SceneSnapshot[],
            worldCharacters: nextCharacters,
          });
          worldStateRef.current = synced;
          setWorldState(synced);
          return synced;
        };
        const patchSourceEntranceHotspot = (
          sourceScene: SceneSnapshot,
          success: boolean,
          message?: string,
          finalCharacters: Record<string, WorldCharacterState> = worldCharactersRef.current,
          finalBoard: DirectorEventBoard = eventBoardRef.current,
        ) => {
          const defaultReadyMessage = useNaturalPanorama
            ? "新地点已生成，点击进入后可通过人物或物品热点互动。"
            : "新地点已生成，点击进入后开始本回合。";
          return normalizeSceneForWorldClosure(
            {
              ...sourceScene,
              hotspots: (sourceScene.hotspots || []).map((hotspot) =>
                hotspot.id === entranceHotspotId
                  ? {
                      ...hotspot,
                      generationStatus: success ? "ready" : "failed",
                      generationMessage: success
                        ? message || defaultReadyMessage
                        : "新地点后台生成失败，请重新框选或稍后重试。",
                    }
                  : hotspot,
              ),
            },
            {
              worldCharacters: finalCharacters,
              worldState: worldStateRef.current,
              eventBoard: finalBoard,
            },
          );
        };
        const finalizeSourceEntrance = (
          success: boolean,
          overrides: {
            worldCharacters?: Record<string, WorldCharacterState>;
            eventBoard?: DirectorEventBoard;
            targetScene?: SceneSnapshot;
            message?: string;
          } = {},
        ) => {
          if (overrides.targetScene) {
            finalizedTargetScene = overrides.targetScene;
          }
          const finalCharacters = overrides.worldCharacters || worldCharactersRef.current;
          const finalBoard = overrides.eventBoard || eventBoardRef.current;
          setScenesById((previous) => {
            if (cancelled()) return previous;
            const sourceScene = previous[sourceSceneId];
            if (!sourceScene && !overrides.targetScene) return previous;
            const nextScenes: Record<string, SceneSnapshot> = { ...previous };
            if (sourceScene) {
              nextScenes[sourceSceneId] = patchSourceEntranceHotspot(
                sourceScene,
                success,
                overrides.message,
                finalCharacters,
                finalBoard,
              );
            }
            if (overrides.targetScene) {
              nextScenes[overrides.targetScene.id] = overrides.targetScene;
              finalizedTargetScene = overrides.targetScene;
            }
            const finalWorldState = syncEntityRegistryForScenes(nextScenes, finalCharacters);
            if (latestSessionRef.current) {
              latestSessionRef.current = {
                ...latestSessionRef.current,
                scenesById: nextScenes,
                worldCharacters: finalCharacters,
                eventBoard: finalBoard,
                worldState: finalWorldState,
              };
            }
            persistCurrentSession({
              scenesById: nextScenes,
              worldCharacters: finalCharacters,
              eventBoard: finalBoard,
              worldState: finalWorldState,
            });
            return nextScenes;
          });
          sourceEntranceFinalized = true;
        };
        const persistTargetSceneSnapshot = (
          targetScene: SceneSnapshot,
          finalCharacters: Record<string, WorldCharacterState>,
          finalBoard: DirectorEventBoard,
        ) => {
          finalizedTargetScene = targetScene;
          setScenesById((previous) => {
            if (cancelled()) return previous;
            const nextScenes: Record<string, SceneSnapshot> = {
              ...previous,
              [targetScene.id]: targetScene,
            };
            const sourceScene = nextScenes[sourceSceneId];
            if (sourceScene) {
              nextScenes[sourceSceneId] = patchSourceEntranceHotspot(
                sourceScene,
                true,
                "新地点核心内容已生成，可点击入口进入。",
                finalCharacters,
                finalBoard,
              );
            }
            const finalWorldState = syncEntityRegistryForScenes(nextScenes, finalCharacters);
            if (latestSessionRef.current) {
              latestSessionRef.current = {
                ...latestSessionRef.current,
                scenesById: nextScenes,
                worldCharacters: finalCharacters,
                eventBoard: finalBoard,
                worldState: finalWorldState,
              };
            }
            persistCurrentSession({
              scenesById: nextScenes,
              worldCharacters: finalCharacters,
              eventBoard: finalBoard,
              worldState: finalWorldState,
            });
            return nextScenes;
          });
        };
        const entryPlanWithEarlyUiUpdate = entryPlanPromise.then((plan) => {
          if (cancelled()) return plan;
          const plannedTitle = applyEntryTransitionPlan({
            targetSceneId: scene.id,
            sourceSceneId,
            entranceHotspotId,
            plan,
          });
          if (plannedTitle) {
            displayTitle = plannedTitle;
            updateBackgroundTask(backgroundTaskId, {
              label: plannedTitle,
              message: useNaturalPanorama
                ? `“${plannedTitle}”正在后台生成画面。`
                : `“${plannedTitle}”正在后台准备互动内容。`,
            });
            setChoiceFeedback(
              useNaturalPanorama
                ? `“${plannedTitle}”正在生成新地点画面。你可以先继续探索当前地点。`
                : `“${plannedTitle}”正在准备互动内容。你可以先继续探索当前地点。`,
            );
          }
          return plan;
        });
        try {
        if (useNaturalPanorama) {
          if (!activeScenario) {
            ok = false;
          } else {
            updateBackgroundTask(backgroundTaskId, {
              message: `“${displayTitle}”正在规划新地点、人物、物品和开场事件。`,
            });
            const blueprintPromise =
              regionAction
                ? planLightSceneBlueprint({
                    sourceScene: fallbackSourceScene,
                    sceneHistory,
                    settings,
                    activeScenario,
                    statusValues: statusValuesRef.current,
                    worldState: worldStateRef.current,
                    worldCharacters: worldCharactersRef.current,
                    eventBoard: eventBoardRef.current,
                    regionAction,
                    imageDataUrl: transitionReferenceImage?.dataUrl,
                    transitionReferenceImage,
                  }).then(captureProviderTrace).catch((error) => {
                    console.warn("[light-scene:blueprint]", error);
                    return null;
                  })
                : Promise.resolve(null);
            const blueprintResult = await blueprintPromise;
            if (cancelled()) return;
            const fallbackEntryPlan =
              createFallbackEntryTransitionPlan({
                scene,
                sourceScene: fallbackSourceScene,
                regionAction,
              });
            const blueprint =
              blueprintResult ||
              createLightSceneBlueprintFallback(scene, fallbackSourceScene, regionAction, fallbackEntryPlan);
            const blueprintWasModelPlanned = Boolean(blueprintResult);
            const blueprintEntryPlan = lightSceneBlueprintToEntryTransitionPlan(blueprint, regionAction);
            const plannedTitle = applyEntryTransitionPlan({
              targetSceneId: scene.id,
              sourceSceneId,
              entranceHotspotId,
              plan: blueprintEntryPlan,
            });
            displayTitle = plannedTitle || blueprint.title || displayTitle;
            updateBackgroundTask(backgroundTaskId, {
              label: displayTitle,
              message: `“${displayTitle}”正在生成全景，并登记可能出现的人物、物品和事件。`,
            });
            const blueprintScene = applyEntryTransitionPlanToScene(
              applyLightSceneBlueprintToScene(withNaturalEntryImageGuidance(scene), blueprint),
              blueprintEntryPlan,
            );
            updateScene(scene.id, (storedScene) => ({
              ...storedScene,
              title: blueprintScene.title,
              subtitle: blueprintScene.subtitle,
              locationKey: blueprintScene.locationKey,
              narrativeText: blueprintScene.narrativeText,
              segments: blueprintScene.segments,
              imagePrompt: blueprintScene.imagePrompt,
              imagePrompts: blueprintScene.imagePrompts,
              explorationPlan: blueprintScene.explorationPlan,
              sceneTags: blueprintScene.sceneTags,
              state: blueprintScene.state,
              objects: blueprintScene.objects,
            }));

            const imagePromise = refreshSceneImage(blueprintScene, "needed", {
              transitionReferenceImage,
              attachToScene: false,
              visualGenerationMode: "natural_panorama",
              skipLightInteractionSuggestion: true,
            }).then(captureProviderTrace);
            const fixedObjectsForVisual = (blueprint.fixedObjects || [])
              .filter((object) => !isWeakLightSceneFixedObject(object))
              .slice(0, 2);
            const fixedObjectVisualsPromise = Promise.all(
              fixedObjectsForVisual.map((fixedObject) =>
                generateBreachVisualOverride({
                  settings,
                  activeScenario,
                  currentScene: blueprintScene,
                  targetKind: "object",
                  targetName: fixedObject.name,
                  request: [
                    `画一个完整的${fixedObject.name}。`,
                    fixedObject.description || "",
                    "只画物品本身，不画场景。",
                  ].filter(Boolean).join("\n"),
                  worldState: worldStateRef.current,
                  worldCharacters: worldCharactersRef.current,
                  eventBoard: eventBoardRef.current,
                })
                  .then((visual) => {
                    captureProviderTrace(visual);
                    return ({
                    targetId: fixedObject.id,
                    targetName: fixedObject.name,
                    visual,
                    warning: "",
                    });
                  })
                  .catch((error) => {
                    console.warn("[light-scene:fixed-object-visual]", {
                      targetId: fixedObject.id,
                      targetName: fixedObject.name,
                      error,
                    });
                    return {
                      targetId: fixedObject.id,
                      targetName: fixedObject.name,
                      visual: null,
                      warning: `固定物品图生成失败：${fixedObject.name}`,
                    };
                  }),
              ),
            );
            const registryPromise = planLightSceneRegistry({
              targetScene: blueprintScene,
              sourceScene: fallbackSourceScene,
              sceneHistory,
              settings,
              activeScenario,
              statusValues: statusValuesRef.current,
              worldState: worldStateRef.current,
              worldCharacters: worldCharactersRef.current,
              blueprint,
            }).then(captureProviderTrace).catch((error) => {
              console.warn("[light-scene:registry]", error);
              return {
                characters: [],
                pickupItems: [],
                activityUpdates: [],
                presentCharacterIds: [],
                nearbyCharacterIds: [],
                notes: ["登记规划失败，已使用空登记兜底。"],
              } satisfies LightSceneRegistryPlan;
            }).then((registry) => ensurePlayableLightSceneRegistry(blueprintScene, registry));
            const resourcePlanPromise = registryPromise.then((fullRegistry) => {
              const resourceEcology = createSceneResourceEcology({
                scene: blueprintScene,
                pickupItems: fullRegistry.pickupItems || [],
                scenes: latestSessionRef.current?.scenesById || scenesById,
                totalMinutes: normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes,
                playerStatusIds: normalizeStatusPanel(activeScenario).items
                  .filter((item) => item.type === "number" && (item.group || "player") === "player")
                  .map((item) => item.id),
              });
              return {
                fullRegistry,
                resourceEcology,
                registry: resourceEcology
                  ? {
                      ...fullRegistry,
                      pickupItems: getCurrentResourcePickupItems(resourceEcology),
                    }
                  : fullRegistry,
              };
            });
            const directorPromise = resourcePlanPromise.then(({ registry }) =>
              planLightSceneDirectorEvent({
                targetScene: blueprintScene,
                sourceScene: fallbackSourceScene,
                sceneHistory,
                settings,
                activeScenario,
                statusValues: statusValuesRef.current,
                worldState: worldStateRef.current,
                worldCharacters: worldCharactersRef.current,
                eventBoard: eventBoardRef.current,
                blueprint,
                registry,
              }).then(captureProviderTrace).catch((error) => {
                console.warn("[light-scene:director-event]", error);
                return null;
              }),
            );
            const [initialImage, resourcePlan, directorResult, fixedObjectVisualResults] = await Promise.all([
              imagePromise,
              resourcePlanPromise,
              directorPromise,
              fixedObjectVisualsPromise,
            ]);
            const { fullRegistry, registry, resourceEcology } = resourcePlan;
            if (cancelled()) return;
            ok = Boolean(initialImage);
            if (ok && initialImage) {
              let image = initialImage;
              const seedDirectorEvent: LightSceneDirectorPlan | null = blueprint.eventSeed
                ? {
                    title: blueprint.eventSeed.title || `${blueprint.title}的开场`,
                    summary:
                      blueprint.eventSeed.summary ||
                      `玩家刚进入${blueprint.title}，这里出现了值得记住的第一幕。`,
                    targetKind: blueprint.eventSeed.targetKind,
                    targetName: blueprint.eventSeed.targetName,
                    openingLine: blueprint.eventSeed.openingLine,
                    playerPrompt: blueprint.eventSeed.playerPrompt,
                    scriptLines: [
                      blueprint.eventSeed.openingLine || "",
                      blueprint.eventSeed.playerPrompt || "",
                    ].filter(Boolean),
                  }
                : null;
              const rawDirectorEvent = directorResult || seedDirectorEvent;
              const directorEvent: LightSceneDirectorPlan | null = rawDirectorEvent;
              let generatedPanoramaDataUrl = "";
              const placeGeneratedSceneHotspots = async (targetImage: SceneImageVariant) => {
                const imageDataUrl = await loadImageAsDataUrl(targetImage.url);
                if (cancelled()) return [];
                generatedPanoramaDataUrl = imageDataUrl;
                const placements = await placeLightSceneHotspots({
                  targetScene: blueprintScene,
                  sourceScene: fallbackSourceScene,
                  settings,
                  activeScenario,
                  worldCharacters: worldCharactersRef.current,
                  imageDataUrl,
                  transitionReferenceImage,
                  blueprint,
                  registry,
                  directorEvent,
                });
                return captureProviderTrace(placements);
              };
              let placements: LightSceneHotspotPlacement[] = [];
              try {
                placements = await placeGeneratedSceneHotspots(image);
              } catch (error) {
                console.warn("[light-scene:hotspot-placement]", error);
              }
              if (cancelled()) return;
              const requiresVerifiedReturn = Boolean(
                transitionReferenceImage?.dataUrl &&
                  (blueprintScene.hotspots || []).some((hotspot) => hotspot.type === "return"),
              );
              if (
                requiresVerifiedReturn &&
                !placements.some((placement) => placement.targetKind === "return")
              ) {
                console.warn("[light-scene:return-route-retry]", {
                  sceneId: blueprintScene.id,
                  sourceSceneId,
                });
                const retryImage = await refreshSceneImage(blueprintScene, "needed", {
                  transitionReferenceImage,
                  attachToScene: false,
                  instruction:
                    "画面里有一个清楚可辨的返回入口。",
                  visualGenerationMode: "natural_panorama",
                  skipLightInteractionSuggestion: true,
                });
                if (!retryImage) {
                  throw new Error("新场景来路结构验证失败，重试图片也未能生成。");
                }
                captureProviderTrace(retryImage);
                image = retryImage;
                placements = await placeGeneratedSceneHotspots(image);
                if (cancelled()) return;
              }
              if (
                requiresVerifiedReturn &&
                !placements.some((placement) => placement.targetKind === "return")
              ) {
                throw new Error("新场景没有可验证的来路结构，已重试一次仍无法放置返回热点。");
              }
              const coveredPlacements = ensureLightScenePlacementCoverage({
                placements,
                scene: blueprintScene,
                blueprint,
                registry,
                worldCharacters: worldCharactersRef.current,
                directorEvent,
              });
              const placementsWithFixedObjectVisual = coveredPlacements.map((placement) => {
                    if (placement.targetKind !== "fixed_object") return placement;
                    const fixedObjectVisualResult = fixedObjectVisualResults.find((result) =>
                      Boolean(
                        result.visual && (
                          (result.targetId && placement.targetId === result.targetId) ||
                          characterProfileMatchKey(placement.targetName) ===
                            characterProfileMatchKey(result.targetName)
                        )
                      ),
                    );
                    if (!fixedObjectVisualResult?.visual) return placement;
                    return {
                      ...placement,
                      focusImageUrl: fixedObjectVisualResult.visual.image,
                      focusCutoutImageUrl: fixedObjectVisualResult.visual.cutoutImage,
                      focusCutoutMeta: {
                        ...(fixedObjectVisualResult.visual.cutoutMeta || {}),
                        prompt: fixedObjectVisualResult.visual.prompt,
                        promptDebug: fixedObjectVisualResult.visual.promptDebug,
                        timings:
                          fixedObjectVisualResult.visual.timings ||
                          fixedObjectVisualResult.visual.cutoutMeta?.timings,
                        generationSource: "light_scene_fixed_object_parallel",
                        generatedAt: fixedObjectVisualResult.visual.createdAt || Date.now(),
                      },
                      focusVisualStatus: "ready" as const,
                      focusVisualMessage: "固定物品聚焦图已生成。",
                      focusVisualKind: placement.focusVisualKind || "object",
                      focusDisplayMode: placement.focusDisplayMode || "inspect-object",
                    };
                  });
              const returnPlacement = placementsWithFixedObjectVisual.find(
                (placement) => placement.targetKind === "return",
              );
              const returnHotspots = (blueprintScene.hotspots || [])
                .filter((hotspot) => hotspot.type === "return")
                .map((hotspot) =>
                  returnPlacement
                    ? applyReturnHotspotPlacement(hotspot, {
                        x: returnPlacement.x,
                        y: returnPlacement.y,
                        yaw: returnPlacement.yaw,
                        pitch: returnPlacement.pitch,
                        width: returnPlacement.width,
                        height: returnPlacement.height,
                        bounds: returnPlacement.bounds,
                        targetSceneId: hotspot.targetSceneId,
                      })
                    : hotspot,
                );
              const generatedHotspots = createLightSceneHotspots({
                scene: blueprintScene,
                placements: placementsWithFixedObjectVisual,
                baseImageId: image.id,
                registry,
              });
              const latestTargetScene =
                latestSessionRef.current?.scenesById?.[scene.id] ||
                scenesById[scene.id] ||
                blueprintScene;
              const hasImageVariant = (latestTargetScene.imageVariants || []).some(
                (variant) => variant.id === image.id,
              );
              const blueprintObjectsWithVisual = (blueprintScene.objects || []).map((object) => {
                const fixedObjectVisualResult = fixedObjectVisualResults.find((result) =>
                  Boolean(
                    result.visual && (
                      (result.targetId && object.id === result.targetId) ||
                      characterProfileMatchKey(object.name) === characterProfileMatchKey(result.targetName)
                    )
                  ),
                );
                if (!fixedObjectVisualResult?.visual) return object;
                return {
                  ...object,
                  state: {
                    ...(object.state || {}),
                    imageUrl: fixedObjectVisualResult.visual.image,
                    cutoutImageUrl: fixedObjectVisualResult.visual.cutoutImage,
                    focusImageUrl: fixedObjectVisualResult.visual.image,
                    focusCutoutImageUrl: fixedObjectVisualResult.visual.cutoutImage,
                    focusCutoutMeta: {
                      ...(fixedObjectVisualResult.visual.cutoutMeta || {}),
                      prompt: fixedObjectVisualResult.visual.prompt,
                      promptDebug: fixedObjectVisualResult.visual.promptDebug,
                      generationSource: "light_scene_fixed_object_parallel",
                    },
                    focusVisualStatus: "ready",
                    focusVisualMessage: "固定物品聚焦图已生成。",
                    focusVisualKind: "object",
                    focusDisplayMode: "inspect-object",
                  },
                };
              });
              const sceneWithHotspotsBase = normalizeSceneObjectsForWorldRules({
                ...blueprintScene,
                needsNewImage: false,
                pendingTransitionReferenceImage: undefined,
                imageVariants: hasImageVariant
                  ? latestTargetScene.imageVariants
                  : [
                      ...(latestTargetScene.imageVariants || blueprintScene.imageVariants || []),
                      {
                        ...image,
                        ownerSceneId: blueprintScene.id,
                        ownerLocationKey: blueprintScene.locationKey,
                        visualGenerationMode: "natural_panorama",
                        generatedReason: "needed",
                      },
                    ],
                activeImageId: image.id,
                hotspots: [...returnHotspots, ...generatedHotspots],
                objects: [
                  ...blueprintObjectsWithVisual,
                  ...createLightSceneObjectRecords(blueprintScene, generatedHotspots),
                ].slice(-60),
                state: {
                  ...blueprintScene.state,
                  world: {
                    ...(blueprintScene.state?.world || {}),
                    lightSceneRegistry: {
                      blueprintSource: blueprintWasModelPlanned ? "model" : "local_fallback",
                      characterCount: registry.characters?.length || 0,
                      pickupCount: registry.pickupItems?.length || 0,
                      resourcePoolCount: fullRegistry.pickupItems?.length || 0,
                      activityUpdateCount: registry.activityUpdates?.length || 0,
                      fixedCharacterCount: blueprint.fixedCharacters?.length || 0,
                      fixedObjectCount: blueprint.fixedObjects?.length || 0,
                      characters: registry.characters || [],
                      pickupItems: registry.pickupItems || [],
                      activityUpdates: registry.activityUpdates || [],
                      presentCharacterIds: registry.presentCharacterIds || [],
                      nearbyCharacterIds: registry.nearbyCharacterIds || [],
                      notes: registry.notes || [],
                    },
                    lightSceneDirectorEvent: directorEvent
                      ? {
                          title: directorEvent.title,
                          summary: directorEvent.summary,
                          targetKind: directorEvent.targetKind,
                          targetName: directorEvent.targetName,
                          openingLine: directorEvent.openingLine,
                          playerPrompt: directorEvent.playerPrompt,
                          scriptLines: directorEvent.scriptLines || [],
                        }
                      : null,
                  },
                },
              });
              const sceneWithHotspots = resourceEcology
                ? normalizeSceneObjectsForWorldRules(
                    bindSceneResourceEcology(sceneWithHotspotsBase, resourceEcology),
                  )
                : sceneWithHotspotsBase;
              const charactersFromRegistry = upsertLightSceneCharacterRecords({
                scene: sceneWithHotspots,
                currentCharacters: worldCharactersRef.current,
                blueprint,
                registry,
              });
              const charactersWithRegistryPresence = applyLightSceneRegistryPresence({
                scene: sceneWithHotspots,
                characters: charactersFromRegistry,
                registry,
              });
              const registryForcedPresentIds = Object.entries(charactersWithRegistryPresence)
                .filter(
                  ([, character]) =>
                    character.presence === "present" &&
                    character.currentSceneId === sceneWithHotspots.id,
                )
                .map(([id]) => id);
              const registryForcedNearbyIds = Object.entries(charactersWithRegistryPresence)
                .filter(
                  ([, character]) =>
                    character.presence === "nearby" &&
                    !character.currentSceneId &&
                    character.currentLocationKey === sceneWithHotspots.locationKey,
                )
                .map(([id]) => id);
              const presence = applyMechanicalScenePresence({
                scene: sceneWithHotspots,
                worldCharacters: charactersWithRegistryPresence,
                worldState: worldStateRef.current,
                eventBoard: eventBoardRef.current,
                forcePresentCharacterIds: registryForcedPresentIds,
                forceNearbyCharacterIds: registryForcedNearbyIds,
              });
              let nextCharacters = presence.worldCharacters;
              let nextBoard = eventBoardRef.current;
              let finalScene = normalizeSceneForWorldClosure(presence.scene, {
                worldCharacters: nextCharacters,
                worldState: worldStateRef.current,
                eventBoard: nextBoard,
              });
              const anchorHotspot = findLightSceneDirectorAnchorHotspot(finalScene, directorEvent);
              const directorDraft = createLightSceneDirectorMineDraft(finalScene, directorEvent, anchorHotspot);
              if (directorDraft) {
                nextBoard = addRuntimeEventMines(nextBoard, [directorDraft], { maxNewMines: 1 });
                finalScene = normalizeSceneForWorldClosure(finalScene, {
                  worldCharacters: nextCharacters,
                  worldState: worldStateRef.current,
                  eventBoard: nextBoard,
                });
              }
              const artWarnings: string[] = fixedObjectVisualResults
                .map((result) => result.warning)
                .filter(Boolean);
              const fixedCharacterArtJobs = placementsWithFixedObjectVisual
                .filter((placement) => placement.targetKind === "fixed_character")
                .map((placement) => {
                  const targetNameKey = characterProfileMatchKey(placement.targetName);
                  const hotspot = (finalScene.hotspots || []).find((candidate) => {
                    if (candidate.entityKind !== "character") return false;
                    if (placement.targetId && candidate.characterId === placement.targetId) return true;
                    return (
                      characterProfileMatchKey(candidate.characterName || candidate.entityName) ===
                      targetNameKey
                    );
                  });
                  const characterId =
                    (hotspot?.characterId && nextCharacters[hotspot.characterId]
                      ? hotspot.characterId
                      : "") ||
                    (placement.targetId && nextCharacters[placement.targetId]
                      ? placement.targetId
                      : "") ||
                    Object.entries(nextCharacters).find(
                      ([, character]) =>
                        characterProfileMatchKey(character.name) === targetNameKey,
                    )?.[0] ||
                    "";
                  const character = characterId ? nextCharacters[characterId] : null;
                  if (!hotspot || !character || !characterNeedsInitialArt(character)) return null;
                  return {
                    characterId,
                    hotspotId: hotspot.id,
                    placement,
                    character,
                  };
                })
                .filter(isNonNullable);
              if (fixedCharacterArtJobs.length) {
                const generatingHotspotIds = new Set(
                  fixedCharacterArtJobs.map((job) => job.hotspotId),
                );
                finalScene = normalizeSceneForWorldClosure(
                  {
                    ...finalScene,
                    hotspots: (finalScene.hotspots || []).map((hotspot) =>
                      generatingHotspotIds.has(hotspot.id)
                        ? {
                            ...hotspot,
                            focusVisualStatus: "generating",
                            focusVisualMessage: "人物外观正在生成中……",
                            focusVisualKind: "character",
                            focusDisplayMode: "dialogue-bust",
                          }
                        : hotspot,
                    ),
                  },
                  {
                    worldCharacters: nextCharacters,
                    worldState: worldStateRef.current,
                    eventBoard: nextBoard,
                  },
                );
              }
              worldCharactersRef.current = nextCharacters;
              eventBoardRef.current = nextBoard;
              setWorldCharacters(nextCharacters);
              setEventBoard(nextBoard);
              finalizeSourceEntrance(true, {
                worldCharacters: nextCharacters,
                eventBoard: nextBoard,
                targetScene: finalScene,
                message: directorDraft
                  ? "新地点、登记和互动内容已生成，点击进入后可通过人物或物品热点互动；人物/物品补图会继续在后台完成。"
                  : "新地点和登记已生成，点击进入后继续探索；人物/物品补图会继续在后台完成。",
              });
              updateBackgroundTask(backgroundTaskId, {
                status: "ready",
                label: displayTitle,
                message: `“${displayTitle}”核心内容已完成，可点击进入；补图会继续在后台完成。`,
              });
              const pickupVisualHotspots = (finalScene.hotspots || [])
                .filter(lightScenePickupHotspotNeedsVisual)
                .slice(0, 4);
              if (fixedCharacterArtJobs.length || pickupVisualHotspots.length) {
                const artKinds = [
                  fixedCharacterArtJobs.length ? "人物外观" : "",
                  pickupVisualHotspots.length ? "可拾取物图" : "",
                ].filter(Boolean).join("和");
                updateBackgroundTask(backgroundTaskId, {
                  label: displayTitle,
                  message: `“${displayTitle}”正在并发生成${artKinds}。`,
                });
              }
              const pickupVisualsPromise = Promise.all(
                pickupVisualHotspots.map(async (hotspot) => {
                  const targetName = hotspot.pickupItemName || hotspot.entityName || hotspot.label;
                  try {
                    const visual = captureProviderTrace(await generateBreachVisualOverride({
                      settings,
                      activeScenario,
                      currentScene: finalScene,
                      targetKind: "object",
                      targetName,
                      request: [
                        `为新场景里的独立可拾取物“${targetName}”生成完整物品图。`,
                        hotspot.content || "",
                        "只生成这个独立物品本体，不要生成全景背景；需要透明抠图可用于聚焦互动和背包。",
                      ].filter(Boolean).join("\n"),
                      hotspot,
                      worldState: worldStateRef.current,
                      worldCharacters: nextCharacters,
                      eventBoard: nextBoard,
                    }));
                    return {
                      hotspotId: hotspot.id,
                      image: visual.image,
                      cutoutImage: visual.cutoutImage,
                      cutoutMeta: {
                        ...(visual.cutoutMeta || {}),
                        prompt: visual.prompt,
                        promptDebug: visual.promptDebug,
                        timings: visual.timings || visual.cutoutMeta?.timings,
                        generationSource: "light_scene_pickup_visual",
                        generatedAt: visual.createdAt || Date.now(),
                      },
                    };
                  } catch (error) {
                    console.warn("[light-scene:pickup-visual]", {
                      hotspotId: hotspot.id,
                      targetName,
                      error,
                    });
                    artWarnings.push(`物品图生成失败：${targetName}`);
                    return null;
                  }
                }),
              );
              if (fixedCharacterArtJobs.length) {
                const generatedCharacters = await Promise.all(
                  fixedCharacterArtJobs.map(async (job) => {
                      try {
                        const panoramaCrop = await cropPanoramaPlacementReference(
                          generatedPanoramaDataUrl || image.url,
                          job.placement,
                        );
                        const baseProfile = buildScenarioProfileFromLightSceneCharacter(job.character);
                        const design = captureProviderTrace(await generateCharacterDesignImage({
                          settings,
                          activeScenario,
                          characterProfile: {
                            ...baseProfile,
                            referenceImages: [
                              {
                                id: `scene_crop_${job.characterId}_${Date.now()}`,
                                image: panoramaCrop,
                                usage: "identity" as const,
                                note: "当前全景中该固定人物的外观裁切，仅用于保持身份、服装与画风一致；裁图里的家具和环境不属于人物。",
                                createdAt: Date.now(),
                              },
                              ...(baseProfile.referenceImages || []),
                            ].slice(0, 8),
                          },
                        }));
                        return {
                          ...job,
                          referenceImage: design.referenceImage,
                          error: "",
                        };
                      } catch (error) {
                        console.warn("[light-scene:character-art]", {
                          characterId: job.characterId,
                          error,
                        });
                        artWarnings.push(`人物参考图生成失败：${job.character.name}`);
                        return {
                          ...job,
                          referenceImage: null,
                          error: error instanceof Error ? error.message : String(error),
                        };
                      }
                    }),
                );
                if (cancelled()) return;
                nextCharacters = { ...worldCharactersRef.current };
                const characterVisualStatusByHotspotId = new Map<
                  string,
                  { status: "ready" | "failed"; message: string }
                >();
                for (const result of generatedCharacters) {
                  if (result.referenceImage) {
                    const latestCharacter = nextCharacters[result.characterId] || result.character;
                    nextCharacters[result.characterId] = mergeGeneratedReferenceIntoCharacter(
                      latestCharacter,
                      result.referenceImage,
                    );
                    characterVisualStatusByHotspotId.set(result.hotspotId, {
                      status: "ready",
                      message: "人物外观已生成。",
                    });
                  } else {
                    characterVisualStatusByHotspotId.set(result.hotspotId, {
                      status: "failed",
                      message: result.error || "人物外观生成失败，可稍后在人物档案中重试。",
                    });
                  }
                }
                const latestGeneratedScene =
                  latestSessionRef.current?.scenesById?.[finalScene.id] || finalScene;
                finalScene = normalizeSceneForWorldClosure(
                  {
                    ...latestGeneratedScene,
                    hotspots: (latestGeneratedScene.hotspots || []).map((hotspot) => {
                      const visualStatus = characterVisualStatusByHotspotId.get(hotspot.id);
                      return visualStatus
                        ? {
                            ...hotspot,
                            focusVisualStatus: visualStatus.status,
                            focusVisualMessage: visualStatus.message,
                            focusVisualKind: "character",
                            focusDisplayMode: "dialogue-bust",
                          }
                        : hotspot;
                    }),
                  },
                  {
                    worldCharacters: nextCharacters,
                    worldState: worldStateRef.current,
                    eventBoard: nextBoard,
                  },
                );

                worldCharactersRef.current = nextCharacters;
                setWorldCharacters(nextCharacters);
                persistTargetSceneSnapshot(finalScene, nextCharacters, nextBoard);
              }

              if (pickupVisualHotspots.length) {
                const pickupVisuals = await pickupVisualsPromise;
                if (cancelled()) return;
                const visualEntries = pickupVisuals.filter(isNonNullable);
                if (visualEntries.length) {
                  const visualByHotspotId = new Map<string, { image?: string; cutoutImage?: string; cutoutMeta?: Record<string, unknown> }>(
                    visualEntries.map((entry) => [entry.hotspotId, entry]),
                  );
                  finalScene = normalizeSceneForWorldClosure(
                    {
                      ...finalScene,
                      hotspots: (finalScene.hotspots || []).map((hotspot) => {
                        const visual = visualByHotspotId.get(hotspot.id);
                        return visual
                          ? {
                              ...hotspot,
                              focusImageUrl: visual.image,
                              focusCutoutImageUrl: visual.cutoutImage,
                              focusCutoutMeta: visual.cutoutMeta,
                              focusVisualStatus: "ready",
                              focusVisualMessage: "聚焦素材已生成。",
                              focusVisualKind: hotspot.focusVisualKind || "object",
                              focusDisplayMode: hotspot.focusDisplayMode || "inspect-object",
                            }
                          : hotspot;
                      }),
                      objects: (finalScene.objects || []).map((object) => {
                        const state = object.state || {};
                        const visual = visualByHotspotId.get(String(state.hotspotId || object.id || ""));
                        if (!visual) return object;
                        return {
                          ...object,
                          state: {
                            ...state,
                            imageUrl: state.imageUrl || visual.image,
                            cutoutImageUrl: state.cutoutImageUrl || visual.cutoutImage,
                            focusImageUrl: visual.image,
                            focusCutoutImageUrl: visual.cutoutImage,
                            focusCutoutMeta: visual.cutoutMeta,
                            focusVisualStatus: "ready",
                            focusVisualMessage: "聚焦素材已生成。",
                            focusVisualKind: state.focusVisualKind || "object",
                            focusDisplayMode: state.focusDisplayMode || "inspect-object",
                          },
                        };
                      }),
                    },
                    {
                      worldCharacters: nextCharacters,
                      worldState: worldStateRef.current,
                      eventBoard: nextBoard,
                    },
                  );
                }
              }

              console.log("[light-scene:completed]", {
                sceneId: finalScene.id,
                title: finalScene.title,
                blueprintSource: blueprintWasModelPlanned ? "model" : "local_fallback",
                fixedCharacters: blueprint.fixedCharacters?.length || 0,
                fixedObjects: blueprint.fixedObjects?.length || 0,
                registryCharacters: registry.characters?.length || 0,
                pickupItems: registry.pickupItems?.length || 0,
                activityUpdates: registry.activityUpdates?.length || 0,
                hotspots: finalScene.hotspots?.length || 0,
                directorMine: Boolean(directorDraft),
                generatedCharacterArt: fixedCharacterArtJobs.length,
                generatedPickupVisuals: pickupVisualHotspots.length,
                artWarnings,
              });
              worldCharactersRef.current = nextCharacters;
              eventBoardRef.current = nextBoard;
              setWorldCharacters(nextCharacters);
              setEventBoard(nextBoard);
              if (sourceEntranceFinalized) {
                persistTargetSceneSnapshot(finalScene, nextCharacters, nextBoard);
              } else {
                finalizeSourceEntrance(true, {
                  worldCharacters: nextCharacters,
                  eventBoard: nextBoard,
                  targetScene: finalScene,
                  message: artWarnings.length
                    ? `新地点、人物/物品登记和互动内容已生成；${artWarnings.slice(0, 2).join("；")}，可在档案或物品里重试补图。`
                    : directorDraft
                      ? "新地点、人物/物品图、登记和互动内容已生成，点击进入后可通过人物或物品热点互动。"
                      : "新地点、人物/物品图和登记已生成，点击进入后继续探索。",
                });
              }
            }
          }
        } else {
          const [result, entryPlanResult] = await Promise.all([
            generateCharacterStatePackageForScene({
              scene,
              transitionReferenceImage,
              source: "auto",
              background: true,
              updateWorldCharacters: false,
            }),
            waitForEntryTransitionPlan(entryPlanWithEarlyUiUpdate),
          ]);
          captureProviderTrace(result);
          if (cancelled()) return;
          const entryPlan =
            entryPlanResult.plan ||
            createFallbackEntryTransitionPlan({
              scene,
              sourceScene: sourceSceneForPlan,
              regionAction,
            });
          const plannedTitle = applyEntryTransitionPlan({
            targetSceneId: scene.id,
            sourceSceneId,
            entranceHotspotId,
            plan: entryPlan,
          });
          if (plannedTitle) {
            displayTitle = plannedTitle;
            updateBackgroundTask(backgroundTaskId, {
              label: plannedTitle,
              message: `“${plannedTitle}”正在后台准备互动内容。`,
            });
          }
          if (entryPlanResult.timedOut) {
            void entryPlanWithEarlyUiUpdate.then((latePlan) => {
              if (cancelled()) return;
              const lateTitle = applyEntryTransitionPlan({
                targetSceneId: scene.id,
                sourceSceneId,
                entranceHotspotId,
                plan: latePlan,
              });
              if (lateTitle) {
                updateBackgroundTask(backgroundTaskId, {
                  label: lateTitle,
                  message: `“${lateTitle}”已生成完成，回到来源场景后可点击入口。`,
                });
                setChoiceFeedback(`“${lateTitle}”已生成完成，可以点击入口进入。`);
              }
            });
          }
          ok = Boolean(result);
        }
        if (cancelled()) {
          logPerf("background-entry", startedAt, {
            ok: false,
            cancelled: true,
            sourceSceneId,
            targetSceneId: scene.id,
            entranceHotspotId,
          });
          return;
        }
        if (ok) {
          const latestTargetScene =
            finalizedTargetScene ||
            latestSessionRef.current?.scenesById?.[scene.id] ||
            scenesById[scene.id] ||
            scene;
          if (!sceneHasLightSceneDirectorEvent(latestTargetScene)) {
            ensureOpeningEventForScene(
              {
                ...latestTargetScene,
                needsNewImage: false,
                pendingTransitionReferenceImage: undefined,
              },
              regionAction?.actionText || scene.createdByAction || "进入新地点",
              { persistScene: true },
            );
          }
        }
        if (!sourceEntranceFinalized) {
          finalizeSourceEntrance(ok);
        }
        setChoiceFeedback(
          ok
            ? `“${displayTitle}”已生成完成，可以点击入口进入。`
            : `“${displayTitle}”后台生成失败，请重新框选或稍后重试。`,
        );
        updateBackgroundTask(backgroundTaskId, {
          status: ok ? "ready" : "failed",
          label: displayTitle,
          message: ok
            ? `“${displayTitle}”已生成完成。点击这里回到来源场景。`
            : `“${displayTitle}”后台生成失败，可回到来源场景重新框选。`,
        });
        const sourcePendingEntries = pendingEntryHotspotsBySceneRef.current.get(sourceSceneId);
        if (sourcePendingEntries?.length) {
          const remainingEntries = sourcePendingEntries.filter(
            (hotspot) => hotspot.id !== entranceHotspotId,
          );
          if (remainingEntries.length) {
            pendingEntryHotspotsBySceneRef.current.set(sourceSceneId, remainingEntries);
          } else {
            pendingEntryHotspotsBySceneRef.current.delete(sourceSceneId);
          }
        }
        logPerf("background-entry", startedAt, {
          ok,
          mode: useNaturalPanorama ? "natural_panorama" : "state_package",
          sourceSceneId,
          targetSceneId: scene.id,
          entranceHotspotId,
        });
        } catch (error) {
          console.error("[background-entry:failed]", {
            sourceSceneId,
            targetSceneId: scene.id,
            entranceHotspotId,
            error,
          });
          if (!cancelled()) {
            if (!sourceEntranceFinalized) {
              finalizeSourceEntrance(false);
            }
            setChoiceFeedback(`“${displayTitle}”后台生成失败，请重新框选或稍后重试。`);
            updateBackgroundTask(backgroundTaskId, {
              status: "failed",
              label: displayTitle,
              message: `“${displayTitle}”后台生成失败，可回到来源场景重新框选。`,
            });
            const sourcePendingEntries = pendingEntryHotspotsBySceneRef.current.get(sourceSceneId);
            if (sourcePendingEntries?.length) {
              const remainingEntries = sourcePendingEntries.filter(
                (hotspot) => hotspot.id !== entranceHotspotId,
              );
              if (remainingEntries.length) {
                pendingEntryHotspotsBySceneRef.current.set(sourceSceneId, remainingEntries);
              } else {
                pendingEntryHotspotsBySceneRef.current.delete(sourceSceneId);
              }
            }
          }
          logPerf("background-entry", startedAt, {
            ok: false,
            mode: useNaturalPanorama ? "natural_panorama" : "state_package",
            sourceSceneId,
            targetSceneId: scene.id,
            entranceHotspotId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      })();
    },
    [
      activeScenario,
      applyEntryTransitionPlan,
      ensureOpeningEventForScene,
      generateCharacterStatePackageForScene,
      isBackgroundTaskCancelled,
      sessionWork,
      normalizeSceneForWorldClosure,
      persistCurrentSession,
      refreshSceneImage,
      sceneHistory,
      scenesById,
      settings,
      updateBackgroundTask,
      updateScene,
    ],
  );

  const advanceCharacterStatesForScene = useCallback(
    (scene: SceneSnapshot | null | undefined) => {
      if (!scene?.hotspots?.length) return;
      const candidatesByCharacter = new globalThis.Map<string, SceneHotspot[]>();
      for (const hotspot of scene.hotspots) {
        if (
          isNavigationHotspot(hotspot) ||
          isNavigationCharacterName(hotspot.characterName || hotspot.entityName || hotspot.label) ||
          hotspot.type !== "visual_patch" ||
          normalizeInteractiveEntityKind(hotspot.entityKind) !== "character" ||
          !hotspot.characterStatePackageId ||
          !hotspot.characterStateId ||
          !hotspot.characterName ||
          (hotspot.baseImageId && scene.activeImageId && hotspot.baseImageId !== scene.activeImageId)
        ) {
          continue;
        }
        const characterId = hotspot.characterId || createWorldCharacterId(hotspot.characterName);
        const group = candidatesByCharacter.get(characterId) || [];
        group.push(hotspot);
        candidatesByCharacter.set(characterId, group);
      }
      if (!candidatesByCharacter.size) return;

      setWorldCharacters((previous) => {
        let changed = false;
        const next = { ...previous };
        const now = Date.now();
        for (const [characterId, candidates] of candidatesByCharacter) {
          const character = previous[characterId];
          if (!character) continue;
          if (hasFormalCharacterSchedule(character) || isFollowingPlayer(character)) continue;
          if (character.currentSceneId && character.currentSceneId !== scene.id) continue;
          if (!character.currentSceneId && character.currentLocationKey && character.currentLocationKey !== scene.locationKey) {
            continue;
          }
          if (candidates.length <= 1) continue;
          const currentIndex = Math.max(
            0,
            candidates.findIndex((hotspot) => hotspot.characterStateId === character.currentStateId),
          );
          const nextCandidate = candidates[(currentIndex + 1) % candidates.length];
          if (!nextCandidate?.characterStateId || nextCandidate.characterStateId === character.currentStateId) continue;
          next[characterId] = {
            ...character,
            currentSceneId: scene.id,
            currentLocationKey: scene.locationKey,
            presence: "present",
            currentStateId: nextCandidate.characterStateId,
            currentStateLabel:
              nextCandidate.label.split("：").slice(1).join("：") ||
              character.currentStateLabel ||
              nextCandidate.label,
            updatedAt: now,
            lastSeenAt: now,
          };
          changed = true;
        }
        return changed ? next : previous;
      });
    },
    [],
  );

  const activateVisibleWorldCharactersForScene = useCallback(
    (scene: SceneSnapshot | null | undefined) => {
      if (!scene?.hotspots?.length) return;
      const visualStates = scene.hotspots.filter(
        (hotspot) =>
          hotspot.type === "visual_patch" &&
          normalizeInteractiveEntityKind(hotspot.entityKind) === "character" &&
          hotspot.characterStatePackageId &&
          hotspot.characterStateId &&
          hotspot.characterName &&
          hotspot.visible !== false &&
          hotspot.patchVisible !== false &&
          (!hotspot.baseImageId || !scene.activeImageId || hotspot.baseImageId === scene.activeImageId),
      );
      if (!visualStates.length) return;

      const latestPackage = visualStates.reduce(
        (latest, hotspot) => {
          const createdAt = Number(hotspot.createdAt || 0);
          return !latest.id || createdAt >= latest.createdAt
            ? { id: hotspot.characterStatePackageId || "", createdAt }
            : latest;
        },
        { id: "", createdAt: -1 },
      ).id;
      const activeStates = latestPackage
        ? visualStates.filter((hotspot) => hotspot.characterStatePackageId === latestPackage)
        : visualStates;
      if (!activeStates.length) return;

      setWorldCharacters((previous) => {
        const next = { ...previous };
        const now = Date.now();
        for (const hotspot of activeStates) {
          const characterName = hotspot.characterName || "角色";
          if (isNavigationCharacterName(characterName)) continue;
          const characterId =
            findWorldCharacterRecordId(previous, hotspot.characterId, characterName) ||
            hotspot.characterId ||
            createWorldCharacterId(characterName);
          const stateLabel = getHotspotCharacterStateLabel(
            hotspot,
            hotspot.content || previous[characterId]?.currentStateLabel || "",
          );
          const existing = previous[characterId];
          if (hasFormalCharacterSchedule(existing) || isFollowingPlayer(existing)) continue;
          const activityLocation = createSceneActivityLocation(scene, "home");
          next[characterId] = {
            ...(existing || {}),
            id: characterId,
            name: characterName,
            profileId: existing?.profileId || hotspot.characterId || null,
            currentSceneId: scene.id,
            currentLocationKey: scene.locationKey,
            presence: "present",
            currentStateId: hotspot.characterStateId,
            currentStateLabel: stateLabel,
            homeSceneId: existing?.homeSceneId ?? scene.id,
            homeLocationKey: existing?.homeLocationKey ?? scene.locationKey,
            activityLocations: existing?.activityLocations?.length
              ? existing.activityLocations
              : activityLocation
                ? [activityLocation]
                : [],
            mobilityMode: existing?.mobilityMode || "fixed",
            importance: existing?.importance || "temporary",
            autoMove: existing?.autoMove ?? false,
            source: "character_state_package",
            updatedAt: now,
            lastSeenAt: now,
          };
        }
        return next;
      });
    },
    [],
  );

  const enterExistingScene = useCallback(
    (
      sceneId: string,
      options: {
        closeMap?: boolean;
        clearFeedback?: boolean;
      } = {},
    ) => {
      let target = scenesById[sceneId];
      if (!target) {
        if (options.closeMap !== false) setSceneMapOpen(false);
        return false;
      }
      if (sceneHasPendingEntryGeneration(target)) {
        setChoiceFeedback(`“${target.title}”还在后台生成，完成后再进入。`);
        if (options.closeMap !== false) setSceneMapOpen(false);
        return false;
      }

      if (activeScenario?.dialogueGameplay) {
        const blocked = evaluateSceneNavigationGate({
          scenes: scenesById, fromSceneId: currentSceneId, toSceneId: target.id,
          scenario: activeScenario, worldState: worldStateRef.current,
          statusValues: statusValuesRef.current, worldCharacters: worldCharactersRef.current,
        });
        if (blocked) {
          setChoiceFeedback(blocked.hotspot.gameplayRule?.description || blocked.evaluation?.availabilityMessage || "尚未获得进入许可。");
          if (options.closeMap !== false) setSceneMapOpen(false);
          return false;
        }
      }

      let nextWorldState = worldStateRef.current;
      const previousTotalMinutes = normalizeWorldRuntime(nextWorldState.runtime).totalMinutes;
      let runtimeFeedback: string | null = null;
      if (currentSceneId && currentSceneId !== target.id) {
        const sourceRegionId = resolveSceneRuntimeRegionId(
          currentSceneId,
          sceneMapNodes,
          scenesById,
          activeScenario,
        );
        const settlement = settleWorldRuntimeAction(nextWorldState, {
          kind: "move",
          preferredRegionId: sourceRegionId,
        });
        nextWorldState = settlement.worldState;
        if (settlement.forcedRestAnchor) {
          const forcedTarget = scenesById[settlement.forcedRestAnchor.sceneId];
          if (forcedTarget) {
            target = forcedTarget;
            runtimeFeedback = `精力耗尽，你在“${settlement.forcedRestAnchor.title}”醒来。`;
          }
        } else if (settlement.expiredQuestIds.length) {
          const expiredTitles = settlement.expiredQuestIds
            .map((questId) => nextWorldState.quests.find((quest) => quest.id === questId)?.title)
            .filter(Boolean);
          if (expiredTitles.length) {
            runtimeFeedback = `支线任务“${expiredTitles.join("、")}”已超过期限。`;
          }
        }
      }
      const targetRegionId = resolveSceneRuntimeRegionId(
        target.id,
        sceneMapNodes,
        scenesById,
        activeScenario,
        currentSceneId,
      );
      if (!normalizeWorldRuntime(nextWorldState.runtime).restAnchors[targetRegionId]) {
        nextWorldState = registerWorldRestAnchor(nextWorldState, {
          regionId: targetRegionId,
          sceneId: target.id,
          locationKey: target.locationKey,
          title: target.title || "休息点",
        });
      }
      if (currentSceneId && currentSceneId !== target.id) {
        const nextRuntimeMins = normalizeWorldRuntime(nextWorldState.runtime).totalMinutes;
        nextWorldState = {
          ...nextWorldState,
          storyteller: recordQuietExplorationStep(
            normalizeStorytellerState(nextWorldState.storyteller, nextRuntimeMins),
          ),
        };
      }
      worldStateRef.current = nextWorldState;
      setWorldState(nextWorldState);
      const syncedFollowers = syncFollowingCharactersToScene(worldCharactersRef.current, target);
      if (syncedFollowers !== worldCharactersRef.current) {
        worldCharactersRef.current = syncedFollowers;
        setWorldCharacters(syncedFollowers);
      }
      const characterSettlement = advanceCharactersAfterClockChange(
        previousTotalMinutes,
        normalizeWorldRuntime(nextWorldState.runtime).totalMinutes,
        [],
        undefined,
        target.id,
      );
      const afterEnterMinutes = normalizeWorldRuntime(nextWorldState.runtime).totalMinutes;
      const dailySyncOnEnter = syncDailyChronicleAfterClockChange({
        baseWorldState: nextWorldState,
        baseCharacters: characterSettlement.worldCharacters,
        baseScenes: characterSettlement.scenesById,
        nextTotalMinutes: afterEnterMinutes,
        activeSceneId: target.id,
      });
      nextWorldState = dailySyncOnEnter.worldState;
      worldStateRef.current = nextWorldState;
      setWorldState(nextWorldState);
      if (dailySyncOnEnter.chaserMovedNotice && !runtimeFeedback) {
        runtimeFeedback = dailySyncOnEnter.chaserMovedNotice;
      }
      // If entering a scene with an active map event, ensure its awake actors are on scene
      const activeMapEvAtTarget = findDailyEventForScene(nextWorldState.dailyChronicle, target.id);
      if (activeMapEvAtTarget && activeMapEvAtTarget.delivery === "map") {
        const placed = ensureMapEventActorsPresent({
          event: activeMapEvAtTarget,
          worldCharacters: worldCharactersRef.current,
          scenesById: dailySyncOnEnter.scenesById,
          currentTotalMinutes: afterEnterMinutes,
        });
        if (placed !== worldCharactersRef.current) {
          const projectedPlaced = projectCharacterPresenceToScenes({
            scenesById: dailySyncOnEnter.scenesById,
            worldCharacters: placed,
            totalMinutes: afterEnterMinutes,
          });
          worldCharactersRef.current = projectedPlaced.worldCharacters;
          setWorldCharacters(projectedPlaced.worldCharacters);
          setScenesById(projectedPlaced.scenesById);
        }
      }

      const visibleStatePackageCharacterIds = getVisibleStatePackageCharacterIds(target);
      const forceVisibleStatePackageCharacters = visibleStatePackageCharacterIds.length > 0;
      const registeredCharacters = registerSceneHotspotCharacters(
        target,
        worldCharactersRef.current,
        {
          forcePresent:
            isRuntimeRegionCharacterScene(target) || forceVisibleStatePackageCharacters,
        },
      );
      if (registeredCharacters !== worldCharactersRef.current) {
        worldCharactersRef.current = registeredCharacters;
        setWorldCharacters(registeredCharacters);
      }

      if (target.turnPerformance?.status === "pending") {
        activateVisibleWorldCharactersForScene(target);
      } else {
        advanceCharacterStatesForScene(target);
      }
      target = refreshSceneWorldClosure(target.id, {
        mechanicalPresence: true,
        forcePresentCharacterIds: visibleStatePackageCharacterIds,
      }) || target;
      const afterMoveMinutes = normalizeWorldRuntime(nextWorldState.runtime).totalMinutes;
      const nonFollowersHere = (
        Object.values(worldCharactersRef.current) as WorldCharacterState[]
      ).filter((c) => c.currentSceneId === target.id && !isFollowingPlayer(c));
      if (nonFollowersHere.length === 0) {
        recentVisitedEmptyScenesRef.current = [
          target.title,
          ...recentVisitedEmptyScenesRef.current.filter((t) => t !== target.title),
        ].slice(0, 4);
        const adjacentScenes = getAdjacentPlayableScenes(
          target.id,
          scenesById,
          sceneMapEdges,
        ).map((s) => ({ id: s.id, title: s.title }));
        const pulse = buildAmbientWorldPulse({
          currentSceneId: target.id,
          adjacentScenes,
          allActors: buildStorytellerActorBriefs({
            worldCharacters: worldCharactersRef.current,
            scenesById,
            totalMinutes: afterMoveMinutes,
          }),
        });
        setAmbientWorldPulse(pulse);
      } else {
        recentVisitedEmptyScenesRef.current = recentVisitedEmptyScenesRef.current.filter(
          (t) => t !== target.title,
        );
        setAmbientWorldPulse(null);
      }
      const targetPageIndex = Math.max(0, sceneOrder.indexOf(target.id));
      const travelLogText =
        currentSceneId && currentSceneId !== target.id && target.title
          ? `你来到了「${target.title}」。`
          : "";
      const existingStoryLog = storyLogRef.current || [];
      const nextStoryLog =
        travelLogText && existingStoryLog.at(-1)?.content !== travelLogText
          ? [...existingStoryLog, { role: "system" as const, content: travelLogText }].slice(-80)
          : existingStoryLog;
      const navigationSessionPatch: Partial<StoredSceneSession> = {
        currentSceneId: target.id,
        sceneMapNodes: visitSceneNodes(latestSessionRef.current?.sceneMapNodes ?? sceneMapNodes, target.id),
        currentPageIndex: targetPageIndex,
        currentSegmentIndex: 0,
        choiceFeedback:
          runtimeFeedback || (options.clearFeedback === false ? choiceFeedback : null),
        scenesById: {
          ...dailySyncOnEnter.scenesById,
          [target.id]: target,
        },
        worldCharacters: worldCharactersRef.current,
        worldState: nextWorldState,
        ...(nextStoryLog !== existingStoryLog ? { storyLog: nextStoryLog } : {}),
      };
      if (nextStoryLog !== existingStoryLog) {
        storyLogRef.current = nextStoryLog;
        setStoryLog(nextStoryLog);
      }
      if (currentSceneId && currentSceneId !== target.id) {
        setWorldSaveStatus((current) =>
          current.state === "saved" ? { state: "idle", message: null } : current,
        );
      }
      if (options.closeMap !== false) setSceneMapOpen(false);
      setCurrentSceneId(target.id);
      setCurrentPageIndex(targetPageIndex);
      setCurrentSegmentIndex(0);
      markSceneMapNodeVisited(target.id);
      persistCurrentSession(navigationSessionPatch, true);
      if (runtimeFeedback) {
        setChoiceFeedback(runtimeFeedback);
      } else if (options.clearFeedback !== false) {
        setChoiceFeedback(null);
      }
      return true;
    },
    [
      activateVisibleWorldCharactersForScene,
      activeScenario,
      advanceCharactersAfterClockChange,
      syncDailyChronicleAfterClockChange,
      advanceCharacterStatesForScene,
      choiceFeedback,
      currentSceneId,
      markSceneMapNodeVisited,
      persistCurrentSession,
      refreshSceneWorldClosure,
      sceneOrder,
      sceneMapEdges,
      sceneMapNodes,
      scenesById,
    ],
  );

  // Keep scene, actor and the script cursor together, including during map travel.
  const commitInvitation = (expected: InvitationRun | undefined, command: InviteCommand | InvitationRun) => {
    const current = worldStateRef.current.characterInvitation;
    if (!currentSceneId || !activeScenario || current?.id !== expected?.id || current?.phase !== expected?.phase || current?.index !== expected?.index || current?.offset !== expected?.offset) return;
    const before = worldStateRef.current;
    const chars = worldCharactersRef.current;
    const input = { scenes:scenesById, edges:sceneMapEdges, here:currentSceneId, worldCharacters:chars, worldState:before, scenario:activeScenario, statusValues:statusValuesRef.current };
    let step: ReturnType<typeof invitationStep>;
    if (typeof command !== 'string') {
      if (current || command.phase !== 'opening' || command.route[0] !== currentSceneId || chars[command.guide]?.currentSceneId !== currentSceneId || (command.visitor && chars[command.visitor]?.currentSceneId!==currentSceneId) || (command.host && chars[command.host]?.currentSceneId!==command.route.at(-1))) throw Error('人物或地点已变化，请重新安排。');
      step={result:command,character:undefined,goTo:undefined};
    } else {
      if (!current) return;
      step=invitationStep(input,current,command);
    }
    let nextState:WorldState={...before,characterInvitation:step.result};
    if (step.result?.phase==='invite') {
      const cue=`${chars[step.result.guide].name}：${step.result.script.invite}`.slice(0,160);
      nextState.recentInvitations=[...(before.recentInvitations || []),cue].slice(-5);
    }
    const updated={...chars};
    if(step.character) updated[step.character.id]=step.character;
    const shown=step.result;
    if(shown && (shown.phase==='opening'||shown.phase==='scene'||shown.phase==='invite')){
      const actor=shown.phase==='opening'?shown.script.opening?.[shown.index]?.actor:shown.phase==='scene'?shown.script.accept.scene[shown.index]?.actor:'guide';
      const id=actor && shown[actor];
      if(id && updated[id]){
        const c=updated[id];
        const initiated=actor!=='host';
        updated[id]=rememberContact(initiated ? {...c,outing:undefined,movement:null}:c,shown.phase==='scene'?shown.route.at(-1)!:shown.route[0],before.runtime.totalMinutes,'guest',initiated);
      }
    }
    if(current && (step.result?.phase==='done' || step.result?.phase==='reply')) {
      const {script,guide,host}=current;
      const accepted=step.result.phase==='reply';
      const summary=accepted ? `${chars[guide].name}带玩家到${scenesById[current.route.at(-1)!].title}。${script.accept.scene.map(b=>`${chars[b.actor==='host'?host!:guide].name}：${b.text}`).join(' ')} ${script.accept.reply.text}` : script.decline.outcome;
      if(!accepted) nextState=appendWorldRumor(nextState,{locationName:scenesById[updated[guide].currentSceneId!]?.title,summary});
      for(const id of [guide, ...(host && (accepted || script.decline.action==='go') ? [host] : [])]) {
        const c=updated[id];
        updated[id]={...c,memory:appendWitnessMemory(c.memory,`${WITNESS_MEMORY_MARK}${summary}`),updatedAt:Date.now()};
      }
    }
    worldStateRef.current=nextState;
    worldCharactersRef.current=updated;
    if(step.goTo) {
      setWorldCharacters(updated);
      if (!enterExistingScene(step.goTo)) {
        worldStateRef.current=before;
        worldCharactersRef.current=chars;
        setWorldCharacters(chars);
        throw Error('暂时无法通过这个入口，已停下。');
      }
      return;
    }
    setWorldState(nextState);
    setWorldSaveStatus((status) => status.state === 'saved' ? { state: 'idle', message: null } : status);
    const projection=projectCharacterPresenceToScenes({scenesById,worldCharacters:updated,totalMinutes:nextState.runtime.totalMinutes,
      activeDialogueCharacterIds: step.result ? [step.result.guide,...(step.result.host?[step.result.host]:[])] : []});
    worldCharactersRef.current=projection.worldCharacters;
    setWorldCharacters(projection.worldCharacters);
    if (projection.scenesById!==scenesById) setScenesById(projection.scenesById);
    persistCurrentSession({worldState:nextState,worldCharacters:projection.worldCharacters,scenesById:projection.scenesById});
  };

  const activateWorldCharacterHotspotState = useCallback(
    (scene: SceneSnapshot, hotspot: SceneHotspot) => {
      const targetHotspot =
        hotspot.type === "dialogue" && hotspot.linkedPatchHotspotId
          ? (scene.hotspots || []).find((item) => item.id === hotspot.linkedPatchHotspotId) ||
            hotspot
          : hotspot;
      if (
        isNavigationHotspot(targetHotspot) ||
        isNavigationCharacterName(targetHotspot.characterName || targetHotspot.entityName || targetHotspot.label) ||
        targetHotspot.type !== "visual_patch" ||
        normalizeInteractiveEntityKind(targetHotspot.entityKind) !== "character" ||
        !targetHotspot.characterName ||
        !targetHotspot.characterStateId
      ) {
        return false;
      }

      const characterId =
        findWorldCharacterRecordId(
          worldCharacters,
          targetHotspot.characterId,
          targetHotspot.characterName,
        ) ||
        targetHotspot.characterId ||
        createWorldCharacterId(targetHotspot.characterName);
      const existingCharacter = worldCharacters[characterId];
      if (hasFormalCharacterSchedule(existingCharacter) || isFollowingPlayer(existingCharacter)) return false;
      const targetIsCurrentState =
        !existingCharacter?.currentStateId ||
        !targetHotspot.characterStateId ||
        existingCharacter.currentStateId === targetHotspot.characterStateId;
      const shouldHideTargetPatch =
        hotspot.type === "visual_patch" &&
        targetHotspot.patchVisible !== false &&
        targetIsCurrentState;
      const stateLabel = getHotspotCharacterStateLabel(
        targetHotspot,
        targetHotspot.content || existingCharacter?.currentStateLabel || "",
      );
      const now = Date.now();

      setWorldCharacters((previous) => {
        const existing = previous[characterId];
        const activityLocation = createSceneActivityLocation(scene, "home");
        const nextCharacter: WorldCharacterState = {
          ...(existing || {}),
          id: characterId,
          name: targetHotspot.characterName || existing?.name || "角色",
          currentSceneId: scene.id,
          currentLocationKey: scene.locationKey,
          presence: "present",
          currentStateId: targetHotspot.characterStateId,
          currentStateLabel: stateLabel,
          homeSceneId: existing?.homeSceneId ?? scene.id,
          homeLocationKey: existing?.homeLocationKey ?? scene.locationKey,
          activityLocations: existing?.activityLocations?.length
            ? existing.activityLocations
            : activityLocation
              ? [activityLocation]
              : [],
          mobilityMode: existing?.mobilityMode || "fixed",
          importance: existing?.importance || "temporary",
          autoMove: existing?.autoMove ?? false,
          source: existing?.source || "manual",
          updatedAt: now,
          lastSeenAt: now,
        };
        return {
          ...previous,
          [characterId]: nextCharacter,
        };
      });

      updateScene(scene.id, (storedScene) => ({
        ...storedScene,
        hotspots: (storedScene.hotspots || []).map((item) =>
          item.type === "visual_patch" &&
          normalizeInteractiveEntityKind(item.entityKind) === "character" &&
          (item.characterId || createWorldCharacterId(item.characterName || "")) ===
            characterId
            ? {
                ...item,
                patchVisible: shouldHideTargetPatch
                  ? item.id === targetHotspot.id
                    ? false
                    : item.patchVisible
                  : item.characterStateId === targetHotspot.characterStateId,
              }
            : item,
        ),
      }));

      return true;
    },
    [updateScene, worldCharacters],
  );

  const creationPlacementBusyRef = useRef(false);
  const placeCreationCharacter = useCallback(async (characterId: string, sceneId: string) => {
    if (creationPlacementBusyRef.current) throw new Error("请等待人物放置完成。");
    const character = worldCharactersRef.current[characterId];
    const scene = (latestSessionRef.current?.scenesById || scenesById)[sceneId];
    const image = scene && getBaseSceneImage(scene, scene.activeImageId);
    if (!character || !scene || !image?.url) throw new Error("人物或场景图片尚未准备好。");
    if (!character.artProfile?.references?.length) throw new Error("请先为人物生成人物外观，再放置。");
    creationPlacementBusyRef.current = true;
    const placed: WorldCharacterState = {
      ...character, ...creationCharacterPlacement(scene, undefined, character),
      updatedAt: Date.now(),
    };
    try {
      const result = await generateCharacterStatePackageForScene({
        scene, baseImageUrl: image.url, baseImageId: image.id,
        targetCharacterId: characterId, appendToExistingPackage: true,
        background: true, updateWorldCharacters: false,
        characterSnapshot: { ...worldCharactersRef.current, [characterId]: placed },
      });
      if (!result || !result.candidates.some(candidate => candidate.characterId === characterId || candidate.characterName === character.name)) {
        throw new Error("人物画面未生成成功，原位置已保留。可以再次放置。");
      }
      // G67: 不再把其他场景里同一角色已画好的 visual_patch 永久标成 patchVisible:false；
      // worldCharacterAllowsHotspot 已按 currentSceneId 自动只显示她当前所在场景的贴片，
      // 这样角色可以在多个常去场景各自拥有真实画进全景的动作并按作息来回切换。
      return result;
    } finally { creationPlacementBusyRef.current = false; }
  }, [generateCharacterStatePackageForScene, scenesById, updateScene, updateWorldCharacterDossier]);

  const generateCharacterStatePackageForCurrentScene = useCallback(
    async (options: { instruction?: string } = {}) => {
      if (!currentScene) return null;
      const baseImage = getBaseSceneImage(currentScene, currentScene.activeImageId);
      const baseImageUrl = baseImage?.url || currentImageUrl;
      if (!baseImageUrl) {
        setSceneGenerationError("当前没有可用于重做场景人物分层的场景图片。");
        return null;
      }
      const refreshInstruction = options.instruction?.trim();
      const sceneForPackage: SceneSnapshot = refreshInstruction
        ? {
            ...currentScene,
            imagePrompt: [
              currentScene.imagePrompt,
              "",
              "Same-location scene refresh instruction from the creator:",
              refreshInstruction,
            ]
              .filter(Boolean)
              .join("\n"),
            imagePrompts:
              currentScene.imagePrompts && currentScene.imagePrompts.length > 0
                ? currentScene.imagePrompts.map((prompt) =>
                    [
                      prompt,
                      "",
                      "Same-location scene refresh instruction from the creator:",
                      refreshInstruction,
                    ]
                      .filter(Boolean)
                      .join("\n"),
                  )
                : currentScene.imagePrompts,
            narrativeText: [
              currentScene.narrativeText,
              "",
              `同地点刷新说明：${refreshInstruction}`,
            ]
              .filter(Boolean)
              .join("\n"),
          }
        : currentScene;

      if (currentScene.pendingTransitionReferenceImage?.url) {
        const { url, ...referenceMeta } = currentScene.pendingTransitionReferenceImage;
        return generateCharacterStatePackageForScene({
          scene: sceneForPackage,
          transitionReferenceImage: {
            ...referenceMeta,
            dataUrl: await loadImageAsDataUrl(url),
          },
          source: "manual",
          refreshInstruction,
        });
      }

      return generateCharacterStatePackageForScene({
        scene: sceneForPackage,
        baseImageUrl,
        baseImageId: baseImage?.id || currentScene.activeImageId,
        source: "manual",
        refreshInstruction,
      });
    },
    [
      currentImageUrl,
      currentScene,
      generateCharacterStatePackageForScene,
    ],
  );

  const refreshSceneVersion = useCallback(
    async (mode: VisualGenerationMode, options: { instruction?: string } = {}) => {
      if (!currentScene || !activeScenario) return null;
      const sourceScene = currentScene;
      const refreshInstruction = options.instruction?.trim();
      const versionName = getNextSceneVersionName(sourceScene);
      const modeLabel = getSceneGenerationModeLabel(mode);
      const taskId = createBackgroundTaskId(`refresh_${sourceScene.id}`);
      const now = Date.now();
      addBackgroundTask({
        id: taskId,
        kind: "scene_refresh",
        status: "generating",
        label: versionName,
        sourceSceneId: sourceScene.id,
        sourceSceneTitle: sourceScene.title || "当前位置",
        createdAt: now,
        updatedAt: now,
        message: `正在后台刷新为${modeLabel}。`,
      });
      setSceneGenerationError(null);
      setImageRefreshError(null);
      setChoiceFeedback(`“${versionName}”已加入后台刷新，你可以继续操作。`);

      void (async () => {
        let ok = false;
        let providerTrace: ProviderRequestTrace[] = [];
        const captureProviderTrace = <T,>(result: T): T => {
          providerTrace = mergeProviderRequestTraces(providerTrace, result);
          if (providerTrace.length) updateBackgroundTask(taskId, { providerTrace });
          return result;
        };
        try {
          if (mode === "state_package") {
            const baseImage = getBaseSceneImage(sourceScene, sourceScene.activeImageId);
            const baseImageUrl = baseImage?.url || currentImageUrl;
            if (!baseImageUrl) {
              throw new Error("当前没有可用于生成重互动的场景图片。");
            }
            const sceneForPackage: SceneSnapshot = refreshInstruction
              ? {
                  ...sourceScene,
                  imagePrompt: [
                    sourceScene.imagePrompt,
                    "",
                    "Same-location scene refresh instruction from the player:",
                    refreshInstruction,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                  imagePrompts:
                    sourceScene.imagePrompts && sourceScene.imagePrompts.length > 0
                      ? sourceScene.imagePrompts.map((prompt) =>
                          [
                            prompt,
                            "",
                            "Same-location scene refresh instruction from the player:",
                            refreshInstruction,
                          ]
                            .filter(Boolean)
                            .join("\n"),
                        )
                      : sourceScene.imagePrompts,
                  narrativeText: [
                    sourceScene.narrativeText,
                    "",
                    `同地点刷新说明：${refreshInstruction}`,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                }
              : sourceScene;
            const result = await generateCharacterStatePackageForScene({
              scene: sceneForPackage,
              baseImageUrl,
              baseImageId: baseImage?.id || sourceScene.activeImageId,
              source: "manual",
              refreshInstruction,
              background: true,
              versionName,
            });
            captureProviderTrace(result);
            ok = Boolean(result);
          } else {
            const sourceImage = getBaseSceneImage(sourceScene, sourceScene.activeImageId);
            if (!sourceImage?.url) {
              throw new Error("当前没有可用于刷新场景的全景图。");
            }
            const transitionReferenceImage: SceneTransitionReferenceImage = {
              dataUrl: await loadImageAsDataUrl(sourceImage.url),
              kind: "context_image",
              purpose: "refresh",
              actionText: refreshInstruction || "刷新当前场景画面",
              sourceSceneId: sourceScene.id,
              sourceSceneTitle: sourceScene.title,
              sourceImageId: sourceImage.id,
              sourceImageDepth: getPanoramaReferenceDepth(sourceImage),
              recognizedTarget: sourceScene.title,
            };
            const image = await refreshSceneImage(sourceScene, "manual", {
              force: true,
              instruction: refreshInstruction,
              transitionReferenceImage,
              versionName,
              visualGenerationMode: "natural_panorama",
            });
            captureProviderTrace(image);
            ok = Boolean(image);
          }

          updateBackgroundTask(taskId, {
            status: ok ? "ready" : "failed",
            label: versionName,
            message: ok
              ? `“${versionName}”已刷新完成。点击这里回到这个地点。`
              : `“${versionName}”刷新失败，可以回到这个地点重试。`,
          });
          setChoiceFeedback(
            ok
              ? `“${versionName}”已刷新完成，可以在场景版本里切换。`
              : `“${versionName}”刷新失败，请稍后重试。`,
          );
        } catch (error) {
          const message = (error as Error).message || "场景刷新失败";
          console.error("[scene-refresh:background]", error);
          updateBackgroundTask(taskId, {
            status: "failed",
            label: versionName,
            message,
          });
          setChoiceFeedback(message);
        }
      })();

      return null;
    },
    [
      activeScenario,
      addBackgroundTask,
      currentImageUrl,
      currentScene,
      generateCharacterStatePackageForScene,
      refreshSceneImage,
      updateBackgroundTask,
    ],
  );

  const commitScene = useCallback(
    async (
      scene: SceneSnapshot,
      action: string,
      options: CommitSceneOptions = {},
    ) => {
      const reusableLocationScene = options.isInitial
        ? undefined
        : findReusableLocationScene(scene, scenesById);
      const reusableImages = getUsableImageVariants(reusableLocationScene);
      const currentImages = getUsableImageVariants(scene);
      const durableImages = currentImages.length
        ? currentImages
        : reusableImages.length
          ? reusableImages
          : [];
      const transitionImages = options.isInitial
        ? []
        : getUsableImageVariants(options.transitionVisualScene);
      const imageVariants = durableImages.length
        ? durableImages
        : transitionImages.length
          ? transitionImages.map((image) => ({
              ...image,
              transient: true,
            }))
          : [];
      const activeImageId =
        scene.activeImageId ||
        imageVariants[imageVariants.length - 1]?.id ||
        reusableLocationScene?.activeImageId ||
        (options.isInitial ? undefined : options.transitionVisualScene?.activeImageId);
      let normalizedScene = {
        ...scene,
        imageVariants,
        activeImageId,
      };
      normalizedScene = ensureOpeningEventForScene(
        normalizedScene,
        options.isInitial ? "开局" : action,
      );

      upsertScene(normalizedScene, { mechanicalPresence: true });
      updateLocationMap(normalizedScene, {
        forceNewNode: Boolean(options.forceNewMapNode),
        originSceneId: options.transitionVisualScene?.id,
      });
      setInputValue("");
      setGameState("playing");
      setActionPanelOpen(false);
      setStoryLog((prev) => {
        const next = options.isInitial
          ? []
          : [...prev, { role: "user" as const, content: action }];
        return [
          ...next,
          { role: "system" as const, content: normalizedScene.narrativeText },
        ];
      });

      const shouldGenerateImage =
        options.forceImage ||
        !hasImageForIndex(
          { ...normalizedScene, imageVariants: durableImages },
          getSegmentImageIndex(normalizedScene, 0),
          false,
        ) ||
        Boolean((normalizedScene as SceneSnapshot & { needsNewImage?: boolean }).needsNewImage);

      if (shouldGenerateImage && !options.skipImageGeneration) {
        if (options.autoCharacterStatePackage) {
          // Region-enter auto flow must finish before the action is treated as complete,
          // otherwise auto-save can persist a temporary scene that still uses the old image.
          let transitionReferenceImage = options.transitionReferenceImage;
          if (!transitionReferenceImage?.dataUrl && normalizedScene.pendingTransitionReferenceImage?.url) {
            const scope = sessionWork.capture();
            const { url, ...referenceMeta } = normalizedScene.pendingTransitionReferenceImage;
            transitionReferenceImage = {
              ...referenceMeta,
              dataUrl: await loadImageAsDataUrl(url),
            };
            if (!scope.isCurrent()) return;
          }
          if (!transitionReferenceImage?.dataUrl) {
            setSceneGenerationError("缺少旧场景入口参考图，无法直接生成新场景全状态图。");
            return;
          }
          await generateCharacterStatePackageForScene({
            scene: normalizedScene,
            transitionReferenceImage,
            source: "auto",
          });
          return;
        }

        void refreshSceneImage(
          normalizedScene,
          options.isInitial ? "initial" : "needed",
          {
            force: Boolean(options.forceImage),
            transitionReferenceImage: options.transitionReferenceImage,
          },
        );
      }
    },
    [
      generateCharacterStatePackageForScene,
      ensureOpeningEventForScene,
      refreshSceneImage,
      scenesById,
      sessionWork,
      updateLocationMap,
      upsertScene,
    ],
  );

  const startOpeningScene = useCallback(
    (
      forceScenario: Scenario,
      openingSceneId: string,
      options?: { preferStartingLocation?: boolean; journey?: Journey; narratorPreference?: string },
    ) => {
      const scenario = forceScenario
        ? prepareScenarioForPlayOrSave(forceScenario)
        : activeScenario;
      const selectedOpeningScene = scenario?.openingScenes?.find(
        (item) => item.id === openingSceneId,
      );
      if (!scenario || !selectedOpeningScene) {
        setSceneGenerationError("这个世界卡还没有可用的预设开局。");
        return;
      }
      const openingScene = composeGeneratedRegionOpeningScene(scenario, selectedOpeningScene);

      const seed = Math.floor(Math.random() * 2000000000) + 1;
      const now = Date.now();
      const rawOpeningScenes = cloneOpeningSceneSnapshots(openingScene, now);
      const preferredStartName = options?.preferStartingLocation
        ? String(
            scenario.startingLocation ||
              scenario.openingSceneBlueprint?.locationName ||
              "",
          ).trim()
        : "";
      const preferredStartIndex = options?.journey
        ? rawOpeningScenes.findIndex(item => item.id === options.journey?.sceneId)
        : preferredStartName
        ? rawOpeningScenes.findIndex(
            (item) =>
              String(item.title || "").trim() === preferredStartName ||
              String(item.locationKey || "").trim() === preferredStartName,
          )
        : -1;
      const openingScenes =
        preferredStartIndex > 0
          ? [
              rawOpeningScenes[preferredStartIndex],
              ...rawOpeningScenes.slice(0, preferredStartIndex),
              ...rawOpeningScenes.slice(preferredStartIndex + 1),
            ]
          : rawOpeningScenes;
      let nextWorldState = normalizeWorldState(
        openingScene.worldState || createInitialWorldState(scenario),
      );
      nextWorldState = { ...nextWorldState, journey: options?.journey, journeySeed: seed,
        openingScenePlayed: false, dailyChronicle: {
          ...createInitialDailyChronicleState(normalizeWorldRuntime(nextWorldState.runtime).totalMinutes),
          narratorPreference: storyPreference(options?.narratorPreference),
        } };
      const nextEventBoard = createEmptyEventBoard(now);
      eventBoardRef.current = nextEventBoard;
      worldStateRef.current = nextWorldState;
      const registeredCharacters = registerScenarioCharacterProfiles({
        scenario,
        currentCharacters: openingScene.worldCharacters || {},
        sceneId: openingScenes[0]?.id || null,
        locationKey: openingScenes[0]?.locationKey || openingScene.scene.locationKey || null,
        presentProfileIds: options?.journey ? [] : scenario.openingSceneBlueprint?.presentCharacters
          ?.filter((character) => character.role !== "nearby")
          .map((character) => character.profileId || character.id)
          .filter(Boolean) as string[] | undefined,
        fixedProfileIds: options?.journey ? [] : scenario.openingSceneBlueprint?.presentCharacters
          ?.filter((character) => character.role === "fixed")
          .map((character) => character.profileId || character.id)
          .filter(Boolean) as string[] | undefined,
        now,
      });
      const { scenes: normalizedOpeningScenes, worldCharacters: nextWorldCharacters } = prepareOpeningPresence(
        openingScenes, registeredCharacters, nextWorldState, nextEventBoard, now,
      );
      worldCharactersRef.current = nextWorldCharacters;
      const scene = normalizedOpeningScenes[0];
      const nextScenesById: Record<string, SceneSnapshot> = Object.fromEntries(
        normalizedOpeningScenes.map((item) => [item.id, item]),
      );
      const nextSceneOrder = normalizedOpeningScenes.map((item) => item.id);
      const nextSceneMapNodes = createOpeningMapNodes(openingScene, normalizedOpeningScenes);
      const nextSceneMapEdges = createOpeningMapEdges(openingScene, now);
      const openingRegionId = resolveSceneRuntimeRegionId(
        scene.id,
        nextSceneMapNodes,
        nextScenesById,
        scenario,
      );
      nextWorldState = registerWorldRestAnchor(nextWorldState, {
        regionId: openingRegionId,
        sceneId: scene.id,
        locationKey: scene.locationKey,
        title: scene.title || "休息点",
      });
      // Include existing occupants and items in the first recoverable snapshot.
      // The registry effect still checks subsequent changes to scenes and people.
      nextWorldState = syncWorldEntityRegistryInState(normalizeWorldState(nextWorldState), {
        scenario, scenes: Object.values(nextScenesById), worldCharacters: nextWorldCharacters,
      });
      worldStateRef.current = nextWorldState;
      const nextStatusValues = mergeStatusValues(
        scenario,
        openingScene.statusValues || createInitialStatusValues(scenario),
      );
      // Opening snapshots contain the actual playable scene IDs. Resolve markers
      // against them before the first write, as we already do when loading a save.
      const initialWorldExtensions = mergeCompleteCreatorIllustratedMapsIntoWorldExtensions({
        scenario,
        extensions: mergeWorldExtensionsForCreatorOpenings(scenario),
        scenesById: nextScenesById,
      });
      const nextStoryLog: HistoryEntry[] = [
        { role: "system", content: options?.journey?.script.narration || scene.narrativeText },
      ];
      const openingFirstMomentCue = options?.journey ? null : createOpeningFirstMomentCue({
        scenario,
        scene,
        now,
      });
      const nextSession = {
        version: SESSION_STORAGE_VERSION,
        selectedScenarioId: scenario.id,
        gameState: "playing",
        scenesById: createStoredScenes(nextScenesById),
        sceneOrder: nextSceneOrder,
        sceneMapNodes: nextSceneMapNodes,
        sceneMapEdges: nextSceneMapEdges,
        currentSceneId: scene.id,
        currentSegmentIndex: 0,
        currentPageIndex: 0,
        inputValue: "",
        currentGameSeed: seed,
        storyLog: nextStoryLog,
        choiceFeedback: null,
        statusValues: nextStatusValues,
        statusLog: [],
        backgroundTasks: [],
        worldCharacters: nextWorldCharacters,
        worldState: nextWorldState,
        eventBoard: nextEventBoard,
        worldExtensions: initialWorldExtensions,
        activeWorldSaveId: null,
        activeWorldSaveName: null,
        activeWorldSaveStorage: "local",
        lastWorldSavedAt: null,
      } satisfies StoredSceneSession;

      clearStoredSceneSession(scenario.id);
      const saved = persistStoredSceneSession(nextSession);
      setSnapshotFailed(!saved);
      immediateSaveRef.current = saved ? { ...nextSession, scenesById: nextScenesById } : null;
      setSelectedScenarioId?.(scenario.id);
      setRestoredSession(nextSession);
      setPendingQuestOffer(null);
      setSessionScenarioId(scenario.id);
      setGameState("playing");
      setScenesById(nextScenesById);
      setSceneOrder(nextSceneOrder);
      setSceneMapNodes(nextSceneMapNodes);
      setSceneMapEdges(nextSceneMapEdges);
      setCurrentSceneId(scene.id);
      setCurrentSegmentIndex(0);
      setCurrentPageIndex(0);
      setInputValue("");
      setCurrentGameSeed(seed);
      setStoryLog(nextStoryLog);
      setChoiceFeedback(null);
      statusValuesRef.current = nextStatusValues;
      setStatusValues(nextStatusValues);
      setStatusLog(nextSession.statusLog);
      setWorldCharacters(nextSession.worldCharacters || {});
      setWorldState(nextWorldState);
      setEventBoard(nextEventBoard);
      worldExtensionsRef.current = initialWorldExtensions;
      setWorldExtensions(worldExtensionsRef.current);
      setRuntimeEventPerformanceCue(openingFirstMomentCue);
      setActiveWorldSaveId(null);
      setActiveWorldSaveName(null);
      setLastWorldSavedAt(null);
      setRecentSceneMovements([]);
      setAmbientWorldPulse(null);
      recentVisitedEmptyScenesRef.current = [];
      recentLocalMovementsRef.current = [];
      setBackgroundTasks(nextSession.backgroundTasks);
      activeWorldSaveIdRef.current = null;
      activeWorldSaveNameRef.current = null;
      lastWorldSavedAtRef.current = null;
      lastSavedSignatureRef.current = null;
      suppressNextAutoSaveRef.current = false;
      sessionWork.reset();
      setWorldSaveStatus({ state: "idle", message: null });
      setLastInitialAction(null);
      setIsGenerating(false);
      setGenerationPhase(null);
      setSceneGenerationError(null);
      setImageRefreshError(null);
      setRefreshingImageSceneIds([]);
      setActionPanelOpen(false);
      setSceneMapOpen(false);
      setLogOpen(false);
      inFlightLightInteractionKeysRef.current.clear();
      autoPreloadSceneIdsRef.current.clear();
      pendingEntryHotspotsBySceneRef.current.clear();
    },
    [activeScenario, setSelectedScenarioId, sessionWork],
  );

  const handleAction = useCallback(
    async (
      action: string,
      isInitial = false,
      forceScenario?: Scenario,
      baseScene?: SceneSnapshot | null,
      runOptions: { skipImageGeneration?: boolean } = {},
    ) => {
      const scenario = forceScenario
        ? prepareScenarioForPlayOrSave(forceScenario)
        : activeScenario;
      if (!scenario) return;

      const seed = isInitial
        ? Math.floor(Math.random() * 2000000000) + 1
        : currentGameSeed || Math.floor(Math.random() * 2000000000) + 1;
      if (isInitial) setCurrentGameSeed(seed);
      const baseRequestStatusValues = isInitial
        ? createInitialStatusValues(scenario)
        : mergeStatusValues(scenario, statusValues);
      const requestWorldState = isInitial
        ? createInitialWorldState(scenario)
        : normalizeWorldState(worldState, scenario);
      const requestStatusValues = getEffectivePlayerStatusValues(
        scenario,
        requestWorldState,
        baseRequestStatusValues,
      ).values;
      const initialWorldCharacters = isInitial
        ? registerScenarioCharacterProfiles({
            scenario,
            currentCharacters: {},
            now: Date.now(),
          })
        : worldCharacters;
      const initialWorldExtensions = isInitial
        ? createWorldExtensionsFromScenario(scenario)
        : worldExtensionsRef.current;

      setIsGenerating(true);
      setGenerationPhase("scene");
      setSceneGenerationError(null);
      setImageRefreshError(null);
      setActionPanelOpen(false);
      if (isInitial) {
        sessionWork.reset();
        clearStoredSceneSession(scenario.id);
        setRestoredSession(null);
        setPendingQuestOffer(null);
        setSessionScenarioId(scenario.id);
        setRefreshingImageSceneIds([]);
        setLastInitialAction({ action, scenario });
        setGameState("generating_intro");
        setStoryLog([]);
        statusValuesRef.current = requestStatusValues;
        setStatusValues(requestStatusValues);
        setStatusLog([]);
        worldCharactersRef.current = initialWorldCharacters;
        setWorldCharacters(initialWorldCharacters);
        worldStateRef.current = requestWorldState;
        setWorldState(requestWorldState);
        worldExtensionsRef.current = initialWorldExtensions;
        setWorldExtensions(initialWorldExtensions);
        const initialEventBoard = createEmptyEventBoard();
        eventBoardRef.current = initialEventBoard;
        setEventBoard(initialEventBoard);
        setActiveWorldSaveId(null);
        setActiveWorldSaveName(null);
        setLastWorldSavedAt(null);
        activeWorldSaveIdRef.current = null;
        activeWorldSaveNameRef.current = null;
        lastWorldSavedAtRef.current = null;
        lastSavedSignatureRef.current = null;
        suppressNextAutoSaveRef.current = false;
        setWorldSaveStatus({ state: "idle", message: null });
        setChoiceFeedback(null);
        setRecentSceneMovements([]);
    setAmbientWorldPulse(null);
    recentVisitedEmptyScenesRef.current = [];
    recentLocalMovementsRef.current = [];
    setBackgroundTasks([]);
        setScenesById({});
        setSceneOrder([]);
        setCurrentPageIndex(0);
        setSceneMapNodes([]);
        setSceneMapEdges([]);
        setCurrentSceneId(null);
      } else {
        setInputValue(action);
        setChoiceFeedback(null);
      }

      const scope = sessionWork.capture();
      const streamAbortController = new AbortController();
      const stopStream = () => streamAbortController.abort();
      scope.lifetime.signal.addEventListener("abort", stopStream, { once: true });
      try {
        let finalScene: SceneSnapshot | null = null;
        let finalResolution: ActionResolution | undefined;
        let latestPartialScene: SceneSnapshot | null = null;
        const transitionVisualScene = isInitial ? null : baseScene || currentScene;
        const streamPreviewId = `scene_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        let streamDraftText = "";
        let lastDraftChangeAt = Date.now();
        const requestEventBoard = isInitial
          ? eventBoardRef.current
          : ensureTextContextBudget({
              source: "scene_action",
              action,
              currentScene: transitionVisualScene
                ? {
                    id: transitionVisualScene.id,
                    title: transitionVisualScene.title,
                    locationKey: transitionVisualScene.locationKey,
                    narrativeText: transitionVisualScene.narrativeText,
                  }
                : null,
              sceneHistory: sceneHistory.slice(-8).map((item) => ({
                id: item.id,
                title: item.title,
                locationKey: item.locationKey,
                narrativeText: item.narrativeText,
              })),
            });
        const reader = await openSceneStream({
          action,
          currentScene: transitionVisualScene,
          sceneHistory: isInitial ? [] : sceneHistory,
          settings,
          activeScenario: scenario,
          statusValues: requestStatusValues,
          worldState: requestWorldState,
          worldCharacters: initialWorldCharacters,
          eventBoard: requestEventBoard,
          gameSeed: seed,
          forceInitial: isInitial,
          streamPreviewId,
          signal: streamAbortController.signal,
        });

        const readPromise = readSceneStream(reader, (event) => {
          if (!scope.isCurrent()) return;
          if (event.type === "segment" || event.type === "segment-delta") {
            const eventText =
              event.type === "segment"
                ? event.segment?.text || event.partialScene.narrativeText
                : event.text || event.partialScene.narrativeText;
            const partialText = normalizeStreamText(event.partialScene.narrativeText);
            const nextDraft = appendWithOverlap(
              streamDraftText,
              partialText || eventText,
            );
            if (nextDraft && nextDraft !== streamDraftText) {
              streamDraftText = nextDraft;
              lastDraftChangeAt = Date.now();
            }
            latestPartialScene = sceneWithNarrativeText(
              { ...event.partialScene, id: streamPreviewId },
              streamDraftText || partialText,
            );
            previewScene(latestPartialScene, transitionVisualScene);
            return;
          }
          if (event.type === "scene") {
            const finalText = normalizeStreamText(event.scene.narrativeText);
            streamDraftText = finalText.length >= streamDraftText.length
              ? finalText
              : appendWithOverlap(streamDraftText, finalText);
            finalScene = {
              ...event.scene,
              narrativeText: streamDraftText || finalText,
              segments:
                event.scene.segments?.length > 0
                  ? event.scene.segments
                  : [{ text: streamDraftText || finalText, imageIndex: 0 }],
            };
            finalResolution = event.resolution;
            return;
          }
          if (event.type === "error") {
            throw new Error(event.message);
          }
        });

        while (!finalScene) {
          const result = await Promise.race([
            readPromise.then(() => "done" as const),
            new Promise<"tick">((resolve) => setTimeout(() => resolve("tick"), 1000)),
          ]);
          if (result === "done") break;
          const stableForMs = Date.now() - lastDraftChangeAt;
          if (streamDraftText.length >= 180 && stableForMs >= 12000) {
            finalScene = createProvisionalScene({
              action,
              fallbackScene: latestPartialScene,
              narrativeText: streamDraftText,
              scenario,
              streamPreviewId,
              transitionVisualScene,
            });
            finalResolution = {
              actionType: "custom",
              outcome: "partial",
              resultText: streamDraftText.slice(0, 240),
              statePatch: {},
              nextScene: finalScene,
              needsNewImage: false,
              imagePrompt: finalScene.imagePrompt,
            };
            streamAbortController.abort();
            try {
              await reader.cancel();
            } catch {
              // The fetch abort already closes most streams; cancel is a best-effort cleanup.
            }
            break;
          }
        }

        try {
          await readPromise;
        } catch (streamError) {
          if (!finalScene) throw streamError;
        }

        if (!scope.isCurrent()) return null;
        if (!finalScene) {
          throw new Error("Scene stream returned no final scene");
        }

        setIsGenerating(false);
        setGenerationPhase(null);

        const shouldRefreshVisualImage = shouldRefreshImageForVisualAction(
          action,
          finalScene,
          transitionVisualScene,
        );

        if (shouldRefreshVisualImage) {
          console.log("[scene:auto-image-refresh]", {
            sceneId: streamPreviewId,
            action,
          });
        }

        const committedScene = { ...finalScene, id: streamPreviewId };
        await commitScene(committedScene, action, {
          isInitial,
          skipImageGeneration: runOptions.skipImageGeneration,
          forceImage:
            isInitial ||
            Boolean(finalResolution?.needsNewImage) ||
            shouldRefreshVisualImage,
          transitionVisualScene,
        });
        if (!scope.isCurrent()) return null;
        const updateContext = {
          sceneId: streamPreviewId,
          locationKey: finalScene.locationKey,
          source: isInitial ? "system" : "action",
          sourceLabel: isInitial ? "开局" : action,
        } as const;
        applyResolutionStatusUpdates(scenario, finalResolution?.statusUpdates, updateContext);
        applyResolutionWorldUpdates(finalResolution?.worldUpdates, updateContext);
        if (!isInitial) {
          commitRuntimeAction({
            kind: "interaction",
            preferredRegionId: resolveSceneRuntimeRegionId(
              transitionVisualScene?.id,
              sceneMapNodes,
              scenesById,
              scenario,
            ),
          });
        }
        return {
          scene: committedScene,
          resolution: finalResolution,
        };
      } catch (error) {
        if (!scope.isCurrent()) return null;
        console.error("Failed to generate scene", error);
        setSceneGenerationError((error as Error).message || "Scene generation failed");
        if (isInitial) setGameState("generating_intro");
        return null;
      } finally {
        scope.lifetime.signal.removeEventListener("abort", stopStream);
        if (scope.isCurrent()) {
          setIsGenerating(false);
          setGenerationPhase(null);
        }
      }
    },
    [
      activeScenario,
      applyResolutionStatusUpdates,
      applyResolutionWorldUpdates,
      commitRuntimeAction,
      commitScene,
      sessionWork,
      currentGameSeed,
      currentScene,
      ensureTextContextBudget,
      sceneHistory,
      sceneMapNodes,
      scenesById,
      settings,
      statusValues,
      worldCharacters,
      worldState,
    ],
  );

  const createCharacterActivityPlace = useCallback(
    async (characterId: string, instruction = "") => {
      const id = String(characterId || "").trim();
      const character = worldCharactersRef.current[id];
      const sourceScene = currentScene;
      if (!id || !character || !sourceScene) {
        setChoiceFeedback("没有找到这个人物或当前场景，暂时不能生成专属地点。");
        return null;
      }

      const playerInstruction = String(instruction || "").trim().slice(0, 1200);
      const action = [
        `为长期人物“${character.name}”创建一个新的主要活动地点。`,
        "这个地点必须符合人物身份、性格、经历和已有视觉设定，并作为地图上的独立新地点。",
        "先只安排这个目标人物，不新增其他人物；不要把当前地点改名后重复使用。",
        playerInstruction ? `玩家补充：${playerInstruction}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const scope = sessionWork.capture();
      const result = await handleAction(
        action,
        false,
        undefined,
        sourceScene,
        { skipImageGeneration: true },
      );
      if (!scope.isCurrent() || !result?.scene) return null;

      const activityScene: SceneSnapshot = {
        ...result.scene,
        narrativeText: [
          result.scene.narrativeText,
          `这是${character.name}的主要活动地点。当前场景人物分层只安排这个人物。`,
        ]
          .filter(Boolean)
          .join("\n"),
        imagePrompt: [
          result.scene.imagePrompt,
          `Design a distinct primary activity place for the target character. The character-state package must contain only the target character and no additional people.`,
        ]
          .filter(Boolean)
          .join("\n"),
        explorationPlan: {
          ...(result.scene.explorationPlan || {}),
          visualGenerationMode: "state_package",
          interactionDensity: "full",
        },
      };
      updateScene(activityScene.id, (storedScene) => ({
        ...storedScene,
        narrativeText: activityScene.narrativeText,
        imagePrompt: activityScene.imagePrompt,
        explorationPlan: activityScene.explorationPlan,
      }));

      const baseImage = await refreshSceneImage(activityScene, "needed", {
        force: true,
        instruction: `生成为${character.name}量身设计的独立活动地点；只生成环境，不把人物画进底图。`,
        visualGenerationMode: "natural_panorama",
        skipLightInteractionSuggestion: true,
      });
      if (!scope.isCurrent()) return null;
      const packageResult = baseImage?.url
        ? await generateCharacterStatePackageForScene({
            scene: activityScene,
            baseImageUrl: baseImage.url,
            baseImageId: baseImage.id,
            source: "manual",
            targetCharacterId: id,
          })
        : null;

      if (!scope.isCurrent()) return null;
      const activityLocation = createSceneActivityLocation(activityScene, "home");
      const latestCharacter = worldCharactersRef.current[id] || character;
      updateWorldCharacterDossier(id, {
        currentSceneId: activityScene.id,
        currentLocationKey: activityScene.locationKey,
        presence: "present",
        homeSceneId: latestCharacter.homeSceneId || activityScene.id,
        homeLocationKey: latestCharacter.homeLocationKey || activityScene.locationKey,
        activityLocations: normalizeActivityLocations(
          activityLocation ? [activityLocation] : [],
          latestCharacter.activityLocations,
        ),
        dossierNotes: [
          latestCharacter.dossierNotes || "",
          `专属活动地点：${activityScene.title || activityScene.locationKey}`,
        ]
          .filter(Boolean)
          .join("\n"),
      });

      return {
        ...result,
        scene: activityScene,
        statePackageReady: Boolean(packageResult),
      };
    },
    [
      currentScene,
      generateCharacterStatePackageForScene,
      handleAction,
      sessionWork,
      refreshSceneImage,
      updateScene,
      updateWorldCharacterDossier,
    ],
  );

  const handleOptionAction = useCallback(
    async (option: ActionOption) => {
      await handleAction(option.label);
    },
    [handleAction],
  );

  const residentIsland = useCallback(async (
    c: WorldCharacterState, rule: CharacterRoutineGravityRule, scene: SceneSnapshot,
    prepareOnly: boolean, preparedPackage?: CharacterStatePackageResult,
  ) => {
    const image = scene && getBaseSceneImage(scene, scene.activeImageId);
    if (!image?.url) throw new Error("地点还没有空景。");
    const result = await generateCharacterStatePackageForScene({
      prepareOnly, preparedPackage, scene, baseImageUrl: image.url, baseImageId: image.id,
      targetCharacterId: c.id, appendToExistingPackage: true, background: true,
      updateWorldCharacters: false, residentStaging: true,
      requiredCharacterStates: [residentAction(c.id, c.name, rule)],
      characterSnapshot: { ...worldCharactersRef.current, [c.id]: {
        ...c, currentSceneId: scene.id, currentLocationKey: scene.locationKey, presence: "present",
      } },
    });
    if (!result?.candidates.length) throw new Error("未得到可用的入景图。");
    return result;
  }, [generateCharacterStatePackageForScene]);

  const finishResidents = useCallback((job: ReviewTicket, choice: ProductionChoice, slots: string[], prepared?: ReturnType<typeof prepareResidents>) => {
    const scenes = () => latestSessionRef.current?.scenesById || {};
    return makeResidents({
      job, choice, slots, scenes, people: () => worldCharactersRef.current, write: writeResident,
      currentMinutes: slots.length ? undefined : () => normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes,
      draw: (p, id) => drawResident(p, id, settings, activeScenario!),
      animate: (c, check) => animateResident(c, settings, job.signal, check),
      place: async (c, rule, preparedPackage) => {
        await residentIsland(c, rule, scenes()[rule.sceneId!], false, preparedPackage);
      },
    }, prepared);
  }, [activeScenario, settings, writeResident, residentIsland]);

  const startResidentDesign = useCallback((wish: string, reference?: WorldCharacterArtReference) => {
    if (!activeScenario || !currentScene || !wish.trim()) return;
    const signal = sessionWork.capture().lifetime.signal;
    const index = {
      scenes: Object.values(latestSessionRef.current?.scenesById || scenesById).map(({id,title}) => ({id,title})),
      people: [...Object.values(worldCharactersRef.current), ...(activeScenario.characterProfiles || [])].map(({id,name}) => ({id,name})),
    };
    const id = `design_${crypto.randomUUID()}`;
    const job = reviewDesk.begin(id, "捏人 · " + wish.slice(0, 22), signal, Object.fromEntries(index.scenes.map(s => [s.id,s.title])));
    const design = async () => {
      job.set("正在检查本地服务…");
      await checkResidentPlanner(signal);
      if (signal.aborted) return;
      const approved = await reviewDesign(job, async revision => ({
        residents: await planResident({activeScenario, settings, index, wish, at: currentScene.title, revision, signal}),
        reference: revision ? undefined : reference,
      }), p => drawResident(p, id, settings, activeScenario));
      if (approved && !signal.aborted) await finishResidents(job, approved.choice, []);
    };
    const start = () => void design().catch(error => job.set(error.message || "人物设计未完成", {done: true, retry: start}));
    start();
  }, [activeScenario, currentScene, scenesById, sessionWork, reviewDesk, settings, finishResidents]);

  const handleRegionAction = useCallback(
    async (regionAction: RegionActionPayload) => {
      const fromMap = regionAction.runtimeRegionOptions?.source === "map";
      if (!activeScenario || !currentScene) {
        if (fromMap) throw new Error("当前世界尚未就绪。");
        return;
      }
      const sourceScene = fromMap && regionAction.runtimeRegionOptions?.sourceSceneId
        ? (latestSessionRef.current?.scenesById || scenesById)[regionAction.runtimeRegionOptions.sourceSceneId]
        : currentScene;
      if (!sourceScene) {
        if (fromMap) throw new Error("来源场景已经不存在，请重新选择。");
        setChoiceFeedback("来源场景已经不存在，请重新选择。");
        return;
      }
      const scope = sessionWork.capture();
      if (fromMap && scope.regionActions.size) {
        throw new Error("请等待当前区域生成完成，再添加新区。");
      }
      const seed = currentGameSeed || Math.floor(Math.random() * 2000000000) + 1;
      if (!currentGameSeed) setCurrentGameSeed(seed);
      const requestWorldState = normalizeWorldState(worldStateRef.current, activeScenario);
      const requestStatusValues = getEffectivePlayerStatusValues(
        activeScenario,
        requestWorldState,
        mergeStatusValues(activeScenario, statusValues),
      ).values;
      const effectiveActionType: RegionActionPayload["actionType"] =
        regionAction.actionType === "alter" ? "alter" : "enter";
      const actionText =
        regionAction.actionText.trim() ||
        (effectiveActionType === "alter" ? "改变此处" : "前往这里");
      const submittedRegionAction: RegionActionPayload = {
        ...regionAction,
        actionType: effectiveActionType,
        actionText,
        entrySceneMode:
          effectiveActionType === "enter"
            ? getRegionEntrySceneMode(regionAction)
            : regionAction.entrySceneMode,
      };
      const selectionKey = [
        submittedRegionAction.selection.x,
        submittedRegionAction.selection.y,
        submittedRegionAction.selection.width,
        submittedRegionAction.selection.height,
      ]
        .map((value) => Number(value || 0).toFixed(3))
        .join(":");
      const regionActionRequestKey = [
        sourceScene.id,
        submittedRegionAction.activeImageId || sourceScene.activeImageId || "",
        submittedRegionAction.actionType,
        selectionKey,
        actionText.toLocaleLowerCase(),
      ].join("|");
      if (scope.regionActions.has(regionActionRequestKey)) {
        if (fromMap) throw new Error("这个区域已经在后台生成。");
        setChoiceFeedback("这个框选操作已经在后台生成，不会重复提交。");
        console.warn("[region:duplicate-submit]", { regionActionRequestKey });
        return;
      }
      const submittedEntryMode = getRegionEntrySceneMode(submittedRegionAction);
      const pendingHotspotType: SceneHotspot["type"] =
        submittedRegionAction.actionType === "enter"
          ? "entrance"
          : submittedRegionAction.actionType === "alter"
            ? "visual_patch"
            : "note";
      const pendingMessage =
        pendingHotspotType === "entrance"
          ? submittedEntryMode === "state_package"
            ? "这个新地点的互动内容正在后台准备。你可以继续探索当前地点。"
            : "这个新地点画面正在后台生成。你可以继续探索当前地点。"
          : pendingHotspotType === "visual_patch"
            ? "这处局部变化正在后台生成。你可以继续操作。"
            : "这条互动记录正在后台生成。你可以继续操作。";
      let pendingHotspot = createPendingRegionHotspot({
        sceneId: sourceScene.id,
        regionAction: submittedRegionAction,
        type: pendingHotspotType,
        message: pendingMessage,
      });
      const backgroundTaskId = createBackgroundTaskId(pendingHotspot.id);
      const now = Date.now();
      const taskLabel = getRegionBackgroundTaskLabel(submittedRegionAction);
      const review = submittedRegionAction.runtimeRegionOptions?.reviewMode
        ? reviewDesk.begin(backgroundTaskId, "扩区 · " + actionText.slice(0, 22), scope.lifetime.signal,
            Object.fromEntries(Object.values(scenesById as Record<string, SceneSnapshot>).map(s => [s.id, s.title]))) : undefined;
      const mapExpansion = fromMap && submittedRegionAction.runtimeRegionOptions?.mapPlacement
        ? { placement: submittedRegionAction.runtimeRegionOptions.mapPlacement, wish: actionText, options: submittedRegionAction.runtimeRegionOptions }
        : undefined;
      addBackgroundTask({
        id: backgroundTaskId,
        kind: getRegionBackgroundTaskKind(submittedRegionAction.actionType),
        status: "generating",
        label: taskLabel,
        mapExpansion,
        sourceSceneId: sourceScene.id,
        sourceSceneTitle: sourceScene.title || "当前位置",
        hotspotId: pendingHotspot.id,
        createdAt: now,
        updatedAt: now,
        message: pendingMessage,
      });
      if (!fromMap) updateScene(sourceScene.id, (scene) => mergeHotspotsById(scene, [pendingHotspot]));
      setSceneGenerationError(null);
      setImageRefreshError(null);
      setChoiceFeedback(`“${taskLabel}”已加入后台生成，你可以继续操作。`);
      setActionPanelOpen(false);

      const cancelled = () => !scope.isCurrent() || isBackgroundTaskCancelled(backgroundTaskId);
      scope.regionActions.add(regionActionRequestKey);
      void (async () => {
        const regionStartedAt = perfNow();
        const residentWork = new AbortController();
        let providerTrace: ProviderRequestTrace[] = [];
        const captureProviderTrace = <T,>(result: T): T => {
          if (cancelled()) return result;
          providerTrace = mergeProviderRequestTraces(providerTrace, result);
          if (providerTrace.length) updateBackgroundTask(backgroundTaskId, { providerTrace });
          return result;
        };
        let regionTimeoutId: number | null = null;
        let regionFailurePhase: "judgment" | "patch" | "composite" | "commit" =
          "judgment";
        console.log("[perf:region] background submit started", {
          actionText,
          actionType: submittedRegionAction.actionType,
          sceneId: sourceScene.id,
          textModel: settings.textModel,
          imageModel: settings.imageModel,
        });

        const failPendingTask = (message: string) => {
          if (cancelled()) return;
          updateScene(sourceScene.id, (scene) =>
            patchHotspotById(scene, pendingHotspot.id, {
              content: message,
              generationStatus: "failed",
              generationMessage: message,
            }),
          );
          updateBackgroundTask(backgroundTaskId, {
            status: "failed",
            message,
          });
          setChoiceFeedback(message);
        };

        try {
          if (review) {
            await checkResidentPlanner(scope.lifetime.signal);
            if (cancelled()) return;
          }
          // Resolve before the first model call, after registering the duplicate guard.
          if (submittedRegionAction.visibleImageUrl?.startsWith("blob:")) {
            submittedRegionAction.visibleImageUrl = await panoramaRequestUrl(submittedRegionAction.visibleImageUrl);
            if (cancelled()) return;
          }
          const transitionBaseImageUrl =
            submittedRegionAction.visibleImageUrl ||
            submittedRegionAction.activeImageUrl ||
            currentImageUrl ||
            sourceScene.imageVariants.find((image) => image.id === sourceScene.activeImageId)?.url ||
            sourceScene.imageVariants.at(-1)?.url ||
            "";
          const transitionSourceImage = getBaseSceneImage(
            sourceScene,
            submittedRegionAction.activeImageId || sourceScene.activeImageId,
          );
          let markedTransitionPanorama: string | null = null;
          if (fromMap) {
            const existingEntrances = (sourceScene.hotspots || []).filter(hotspot =>
              (hotspot.type === "entrance" || hotspot.type === "return") && hotspot.targetSceneId);
            if (existingEntrances.length >= 4) throw new Error("当前场景已有四个出口，请从其他场景添加区域。");
            updateBackgroundTask(backgroundTaskId, { message: "正在寻找通向新区的可见出口" });
            const target = submittedRegionAction.runtimeRegionOptions?.mapPlacement;
            const entrance = target?.mode === "child"
              ? ({inward: "通向内部的门或通路", up: "通向上层的通路", down: "通向下层的通路", special: "通向独立空间的入口"})[target.portalDirection || "inward"]
              : "向外通路";
            const placements = await placeOpeningHotspots({
              scene: sourceScene, settings, activeScenario, imageUrl: transitionBaseImageUrl,
              sourceLocation: { id: sourceScene.id, name: sourceScene.title, description: sourceScene.narrativeText || "", x: 0, y: 0, role: "start" },
              destinations: [{ id: "map_new_region", name: actionText, description: `通向${actionText}的可见通路`, x: 0, y: 0, role: "other" }],
              placementMode: "calibrate", allowProgramConfirmedRouteFallback: false,
              placementInstruction: `只定位图片中真实可见、尚未被已有导航入口占用的${entrance}。没有合适通路则返回空数组。已有入口中心：` +
                JSON.stringify(existingEntrances.map(hotspot => ({ x: hotspot.x, y: hotspot.y }))),
            });
            if (cancelled()) return;
            const placement = placements.find(item => item.destinationLocationId === "map_new_region"
              && item.placementSource !== "mechanical_fallback" && Number(item.confidence || 0) >= 0.55
              && Number.isFinite(item.x) && Number.isFinite(item.y)
              && item.x >= 0 && item.x <= 1 && item.y >= 0 && item.y <= 1
              && !existingEntrances.some(hotspot => {
                const dx = Math.abs(hotspot.x - item.x);
                return Math.min(dx, 1 - dx) < 0.06 && Math.abs(hotspot.y - item.y) < 0.08;
              }));
            if (!placement) throw new Error("当前画面中没有找到空闲的可见出口。请到区域内其他场景再添加新区。");
            const width = Math.max(0.03, Math.min(0.25, placement.width || 0.08));
            const height = Math.max(0.03, Math.min(0.3, placement.height || 0.12));
            submittedRegionAction.selection = { ...submittedRegionAction.selection,
              x: Math.max(0, placement.x - width / 2), y: Math.max(0, placement.y - height / 2), width, height };
            submittedRegionAction.worldPosition = placement.yaw !== undefined && placement.pitch !== undefined
              ? { yaw: placement.yaw, pitch: placement.pitch } : undefined;
            const bounds = placement.bounds;
            submittedRegionAction.worldBounds = bounds
              && [bounds.minYaw, bounds.maxYaw, bounds.minPitch, bounds.maxPitch].every(Number.isFinite)
              ? {
                  minYaw: bounds.minYaw!, maxYaw: bounds.maxYaw!,
                  minPitch: bounds.minPitch!, maxPitch: bounds.maxPitch!,
                }
              : undefined;
            pendingHotspot = { ...pendingHotspot, x: placement.x, y: placement.y, yaw: placement.yaw, pitch: placement.pitch,
              width, height, bounds: placement.bounds };
          }
          if (transitionBaseImageUrl) {
            try {
              markedTransitionPanorama = await createMarkedPanoramaImageUrl({
                baseImageUrl: transitionBaseImageUrl,
                regionAction: submittedRegionAction,
              });
            } catch (error) {
              console.warn("[scene-transition-reference:create-before-judgment]", error);
            }
          }
          if (cancelled()) return;
          const regionActionForJudgment: RegionActionPayload = {
            ...submittedRegionAction,
            markedImage: markedTransitionPanorama || submittedRegionAction.markedImage,
          };

          const selectedRuntimeMapPlacement =
            regionActionForJudgment.runtimeRegionOptions?.mapPlacement;
          if (
            regionActionForJudgment.actionType === "enter" &&
            selectedRuntimeMapPlacement
          ) {
            regionFailurePhase = "commit";
            const referenceDataUrl =
              markedTransitionPanorama ||
              (regionActionForJudgment.markedImage?.startsWith("data:image")
                ? regionActionForJudgment.markedImage
                : submittedRegionAction.fullImage?.startsWith("data:image")
                  ? submittedRegionAction.fullImage
                  : fromMap ? await loadImageAsDataUrl(transitionBaseImageUrl) : "");
            if (!referenceDataUrl) {
              throw new Error("区域边缘框选没有生成可用的视觉证据，请重新框选清楚的出口。可用的旧区域不会被修改。");
            }
            const { buildRuntimeRegionMapContext, generateRuntimeRegionPackage } = await import("../lib/runtimeRegionBuilder");
            if (cancelled()) return;
            const draftInput = JSON.stringify([
              "world-creation-layout-v2",
              activeScenario.id, sourceScene.id, transitionSourceImage?.id, actionText,
              selectedRuntimeMapPlacement, activeScenario.imagePrompt,
              settings.enablePanorama, settings.imageModel, settings.imageSize,
              sourceScene.imagePrompt, sourceScene.narrativeText,
              submittedRegionAction.runtimeRegionOptions,
              (worldExtensionsRef.current.illustratedRegionMaps || []).map(tile => [
                tile.id, tile.imageUrl, tile.gridX, tile.gridY, tile.creatorLayout,
              ]),
            ]);
            const draftHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(draftInput));
            const draftKey = `region:${Array.from(new Uint8Array(draftHash), byte => byte.toString(16).padStart(2, "0")).join("")}`;
            const savedPlan = fromMap
              ? await creationDraft<Awaited<ReturnType<typeof planRuntimeRegion>>>(draftKey)
              : undefined;
            if (cancelled()) return;
            const runtimeRegionId = savedPlan?.id || `runtime_region_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            const normalizedWorldExtensions = normalizeWorldExtensions(worldExtensionsRef.current);
            const sourceSpaceId = selectedRuntimeMapPlacement.sourceMapSpaceId || ROOT_MAP_SPACE_ID;
            const levels = worldLayers(normalizedWorldExtensions.mapSpaces || []);
            const sourceLayer = levels.find(s => s.id === sourceSpaceId);
            const direction = selectedRuntimeMapPlacement.mode === "child" ? selectedRuntimeMapPlacement.portalDirection : undefined;
            const vertical = direction === "up" || direction === "down" || direction === "special";
            let targetLevel = (sourceLayer?.layer ?? 0) + (direction === "up" ? 1 : direction === "down" ? -1 : 0);
            if (direction === "special") { targetLevel = -1; while (levels.some(s => s.layer === targetLevel)) targetLevel--; }
            const existingLayer = vertical ? levels.find(s => s.kind !== "interior" && s.layer === targetLevel) : undefined;
            const childSpaceId = existingLayer?.id || (vertical ? `map_space_level_${targetLevel}` : `${runtimeRegionId}_map_space`);
            const suppliedName = selectedRuntimeMapPlacement.childSpaceName?.trim();
            const layerName = vertical ? existingLayer?.layerName ?? suppliedName ?? "" : sourceLayer?.layerName || "";
            const childSpaceName = vertical ? layerName || layerNumber(targetLevel) : suppliedName || `${sourceScene.title}内部`;
            const layerInfo = { layer: targetLevel, layerName, suggestLayerName: vertical && !existingLayer && !suppliedName };
            const mapContextFor = (tiles: Parameters<typeof buildRuntimeRegionMapContext>[0]["tiles"]) => buildRuntimeRegionMapContext({
              ...layerInfo,
              tiles,
              sourceSceneId: sourceScene.id,
              sourceRegionId: String(
                (sourceScene.state?.flags as Record<string, unknown> | undefined)?.presetRegionId || "",
              ),
              sourceTileId: selectedRuntimeMapPlacement.sourceTileId,
              sourceMapSpaceId: selectedRuntimeMapPlacement.sourceMapSpaceId || ROOT_MAP_SPACE_ID,
              targetGridX: selectedRuntimeMapPlacement.targetGridX,
              targetGridY: selectedRuntimeMapPlacement.targetGridY,
              childSpace: selectedRuntimeMapPlacement.mode === "child"
                ? {
                    id: childSpaceId,
                    name: childSpaceName,
                    parentSceneId: sourceScene.id,
                    direction: selectedRuntimeMapPlacement.portalDirection || "inward",
                    label: selectedRuntimeMapPlacement.portalLabel?.trim() || childSpaceName,
                    visibleFeature: selectedRuntimeMapPlacement.portalVisibleFeature?.trim() || "入口通路",
                  }
                : undefined,
            });
            const runtimeMapContext = mapContextFor(normalizedWorldExtensions.illustratedRegionMaps || []);
            const runtimeMapPlacement = selectedRuntimeMapPlacement.mode === "child"
              ? normalizeMapPlacement({
                  relation: selectedRuntimeMapPlacement.portalDirection === "up"
                    ? "up"
                    : selectedRuntimeMapPlacement.portalDirection === "down"
                      ? "down"
                      : "inward",
                  verticalDelta: selectedRuntimeMapPlacement.portalDirection === "up"
                    ? 1
                    : selectedRuntimeMapPlacement.portalDirection === "down"
                      ? -1
                      : 0,
                  connectionType: selectedRuntimeMapPlacement.portalDirection === "special"
                    ? "portal"
                    : selectedRuntimeMapPlacement.portalDirection === "inward"
                      ? "threshold"
                      : "vertical",
                  floorLabel: childSpaceName,
                })
              : inferMapPlacementFromAction(regionActionForJudgment);
            let runtimePlan!: Awaited<ReturnType<typeof planRuntimeRegion>>;
            const transitionReferenceImage: SceneTransitionReferenceImage = {
              dataUrl: referenceDataUrl,
              kind: markedTransitionPanorama ? "marked_panorama" : "context_image",
              purpose: "transition",
              actionText,
              sourceSceneId: sourceScene.id,
              sourceSceneTitle: sourceScene.title,
              sourceImageId: transitionSourceImage?.id,
              sourceImageDepth: getPanoramaReferenceDepth(transitionSourceImage),
              recognizedTarget: actionText,
            };
            const requestedRuntimeRegionSize = [3, 5, 7].includes(
              Number(submittedRegionAction.runtimeRegionOptions?.size),
            )
              ? Number(submittedRegionAction.runtimeRegionOptions?.size)
              : 3;
            updateBackgroundTask(backgroundTaskId, {
              message: submittedRegionAction.runtimeRegionOptions?.fastProgressive
                ? `正在规划「${actionText}」的 ${requestedRuntimeRegionSize} 个地点与建筑光影…`
                : fromMap
                  ? `正在设计新区的 ${requestedRuntimeRegionSize} 个场景和连接。`
                  : `程序正在确认 ${requestedRuntimeRegionSize} 个场景职责，AI 正在填写区域人物、跨场景动作库和全天作息。`,
            });
            const requestPlan = (revision?: {instruction: string; previous: string}) => planRuntimeRegion({
              entryActionText: actionText,
              regionId: runtimeRegionId,
              currentScene: sourceScene,
              sceneHistory,
              settings,
              activeScenario,
              statusValues: requestStatusValues,
              worldState: requestWorldState,
              worldCharacters: worldCharactersRef.current,
              imageDataUrl: referenceDataUrl,
              transitionReferenceImage,
              runtimeRegionOptions: revision ? { ...submittedRegionAction.runtimeRegionOptions!, revision } : submittedRegionAction.runtimeRegionOptions,
              existingScenes: latestSessionRef.current?.scenesById || scenesById,
              mapContext: runtimeMapContext,
            });
            if (cancelled()) return;
            let approved: ProductionChoice | undefined;
            if (review) {
              updateBackgroundTask(backgroundTaskId, { message: "在左侧查看并确认方案后才会制作图片。" });
              const decision = await reviewDesign(review, async revision => {
                const plan = await requestPlan(revision);
                if (plan.version !== 6 || !Array.isArray(plan.residents)) throw new Error("未收到完整设计，请检查本地服务版本。");
                return {region: plan, residents: plan.residents};
              }, undefined, savedPlan?.version === 6 && savedPlan.residents ? {region: savedPlan, residents: savedPlan.residents} : undefined);
              if (cancelled()) return;
              if (!decision?.draft.region) {
                setChoiceFeedback("已放弃本次区域设计，未制作图片。");
                setBackgroundTasks(tasks => tasks.filter(t => t.id !== backgroundTaskId));
                if (!fromMap) updateScene(sourceScene.id, scene => ({...scene,
                  hotspots: scene.hotspots.filter(h => h.id !== pendingHotspot.id),
                  objects: (scene.objects || []).filter(o => o.id !== pendingHotspot.id),
                }));
                return;
              }
              if (sourceScene.activeImageId !== latestSessionRef.current?.scenesById[sourceScene.id]?.activeImageId) {
                throw new Error("起点画面在审核期间已变化，请重新选择。未开始制作。");
              }
              runtimePlan = decision.draft.region;
              approved = decision.choice;
              if (fromMap && savedPlan && savedPlan !== runtimePlan) await creationDraft(`${draftKey}:assets`, null);
            } else runtimePlan = savedPlan || await requestPlan();
            if (cancelled()) return;
            captureProviderTrace(runtimePlan);
            if (fromMap) await creationDraft(draftKey, runtimePlan);
            if (cancelled()) return;
            if (
              runtimePlan.version === 6 &&
              !review && submittedRegionAction.runtimeRegionOptions?.reviewCharacterDesigns
            ) {
              const newCharacters = runtimePlan.characters.filter((character) => character.source === "new");
              if (newCharacters.length) {
                const reviewText = newCharacters.map((character, index) => {
                  const fixedSchedule = character.schedule.length
                    ? character.schedule.map((block) => {
                        const startHour = String(Math.floor(block.startMinute / 60)).padStart(2, "0");
                        const startMinute = String(block.startMinute % 60).padStart(2, "0");
                        const endHour = String(Math.floor(block.endMinute / 60) % 24).padStart(2, "0");
                        const endMinute = String(block.endMinute % 60).padStart(2, "0");
                        return `${startHour}:${startMinute}-${endHour}:${endMinute}`;
                      }).join("、")
                    : "无固定作息";
                  return [
                    `${index + 1}. ${character.characterName}`,
                    `身份：${character.profile?.identity || "未填写"}`,
                    `性格：${character.profile?.personality || "未填写"}`,
                    `外观：${character.profile?.appearance || "未填写"}`,
                    `活动地点：${character.activityLocations.map((location) => location.title || location.sceneId).join("、")}`,
                    `固定作息：${fixedSchedule}`,
                  ].join("\n");
                }).join("\n\n");
                const approved = window.confirm(
                  `请先检查新区人物文字设计。\n\n${reviewText}\n\n确认后才会开始生成图片；取消不会修改现有世界。`,
                );
                if (!approved) {
                  failPendingTask("已取消新区素材生成，现有世界没有被修改。");
                  return;
                }
              }
            }
            const resolvedLayerName = layerName || (layerInfo.suggestLayerName && runtimePlan.version === 6 ? runtimePlan.suggestedLayerName : "") || "";
            const residentSignal = AbortSignal.any([scope.lifetime.signal, residentWork.signal]);
            const prepared = approved && prepareResidents(approved,
              (p, id) => drawResident(p, id, settings, activeScenario), {
                cancelled: () => residentSignal.aborted || cancelled(),
                people: () => worldCharactersRef.current,
                scenes: () => latestSessionRef.current?.scenesById || {},
                animate: (c, check) => animateResident(c, settings, residentSignal, check),
                render: (c, rule, scene) => residentIsland(c, rule, scene, true),
              });
            review?.set("正在制作已确认的素材…");
            let provisionalRootOpened = false;
            const runtimePackage = await generateRuntimeRegionPackage({
              onPanoramaReady: prepared?.panoramaReady,
              checkpointKey: fromMap ? `${draftKey}:assets` : undefined,
              creatorImageMode: settings.enablePanorama !== false ? "panorama" : undefined,
              plan: runtimePlan,
              scenario: activeScenario,
              settings,
              sourceScene,
              sourceHotspotId: pendingHotspot.id,
              transitionReferenceImage,
              statusValues: statusValuesRef.current,
              worldState: worldStateRef.current,
              worldCharacters: worldCharactersRef.current,
              existingScenes: latestSessionRef.current?.scenesById || scenesById,
              mapContext: vertical && resolvedLayerName ? {...runtimeMapContext, layerName: resolvedLayerName, childSpaceName: resolvedLayerName} : runtimeMapContext,
              onProgress: (message) => {
                if (cancelled()) return;
                updateBackgroundTask(backgroundTaskId, { message });
              },
              onProviderTrace: (liveTraces) => {
                if (cancelled()) return;
                providerTrace = Array.from(
                  new Map([...providerTrace, ...liveTraces].map((trace) => [trace.id, trace])).values(),
                ).sort((a, b) => a.queueStartedAt - b.queueStartedAt);
                updateBackgroundTask(backgroundTaskId, { providerTrace });
              },
              onRootSceneReady: async ({ rootScene: earlyRootScene, rootMapNode: earlyRootNode, sourceReturnHotspotId: earlyReturnId }) => {
                if (cancelled()) return;
                provisionalRootOpened = true;
                const currentLatest = latestSessionRef.current;
                const earlyBaseScenes = currentLatest?.scenesById || scenesById;
                const earlyBaseOrder = currentLatest?.sceneOrder || sceneOrder;
                const earlyBaseNodes = currentLatest?.sceneMapNodes || sceneMapNodes;
                const earlyBaseEdges = currentLatest?.sceneMapEdges || sceneMapEdges;
                const earlyEntrance: SceneHotspot = {
                  ...(earlyBaseScenes[sourceScene.id]?.hotspots || sourceScene.hotspots || [])
                    .find((hotspot) => hotspot.id === pendingHotspot.id) || pendingHotspot,
                  id: pendingHotspot.id,
                  type: "entrance",
                  label: `前往 ${runtimePlan.name}`,
                  content: runtimePlan.description,
                  targetSceneId: earlyRootScene.id,
                  targetLocationKey: earlyRootScene.locationKey,
                  pairedHotspotId: earlyReturnId,
                  baseImageId: submittedRegionAction.activeImageId || sourceScene.activeImageId,
                  generationStatus: "ready",
                  generationMessage: "首景已开门，可直接进入；其余地点与地图正在后台补齐。",
                };
                const earlySourceWithEntrance = upsertHotspotById(
                  earlyBaseScenes[sourceScene.id] || sourceScene,
                  earlyEntrance,
                );
                const earlyNextScenesById: Record<string, SceneSnapshot> = {
                  ...earlyBaseScenes,
                  [sourceScene.id]: earlySourceWithEntrance,
                  [earlyRootScene.id]: earlyBaseScenes[earlyRootScene.id] || earlyRootScene,
                };
                const earlyNextOrder = earlyBaseOrder.includes(earlyRootScene.id)
                  ? earlyBaseOrder
                  : [...earlyBaseOrder, earlyRootScene.id];
                const earlySourceNode =
                  earlyBaseNodes.find((node) => node.sceneId === sourceScene.id) ||
                  earlyBaseNodes.find((node) => node.sceneId === currentSceneId) ||
                  earlyBaseNodes.at(-1);
                const earlySourceConnCount = earlySourceNode
                  ? earlyBaseEdges.filter(
                      (edge) => edge.fromSceneId === earlySourceNode.sceneId || edge.toSceneId === earlySourceNode.sceneId,
                    ).length
                  : 0;
                const earlyRootPos = earlySourceNode
                  ? findGraphPosition(earlySourceNode, earlyBaseNodes, earlySourceConnCount, runtimeMapPlacement)
                  : { x: 0, y: 0, z: 0, floorLabel: "" };
                const positionedEarlyRootNode: SceneMapNode = {
                  ...earlyRootNode,
                  x: earlyRootPos.x,
                  y: earlyRootPos.y,
                  z: earlyRootPos.z,
                  floorLabel: earlyRootNode.floorLabel || earlyRootPos.floorLabel,
                };
                const earlyNextNodes = earlyBaseNodes.some((node) => node.sceneId === earlyRootScene.id)
                  ? earlyBaseNodes
                  : [...earlyBaseNodes, positionedEarlyRootNode];
                const earlyCrossEdge = createMapEdge({
                  fromSceneId: sourceScene.id,
                  toSceneId: earlyRootScene.id,
                  label: earlyEntrance.label,
                  mapPlacement: runtimeMapPlacement,
                  sourceHotspotId: earlyEntrance.id,
                  targetHotspotId: earlyReturnId,
                });
                const earlyNextEdges = earlyBaseEdges.some(
                  (edge) =>
                    edge.id === earlyCrossEdge.id ||
                    (edge.fromSceneId === earlyCrossEdge.fromSceneId && edge.toSceneId === earlyCrossEdge.toSceneId),
                )
                  ? earlyBaseEdges
                  : [...earlyBaseEdges, earlyCrossEdge];
                setScenesById(earlyNextScenesById);
                setSceneOrder(earlyNextOrder);
                setSceneMapNodes(earlyNextNodes);
                setSceneMapEdges(earlyNextEdges);
                updateBackgroundTask(backgroundTaskId, {
                  label: runtimePlan.name,
                  targetSceneId: earlyRootScene.id,
                  message: `「${runtimePlan.name}」首景已开门，可直接点击进入！其余地点与 3D 地图正在后台补齐…`,
                });
                setChoiceFeedback(`「${runtimePlan.name}」入口已开放！现在即可点击进入，其余地点与地图正在后台补齐。`);
                persistCurrentSession({
                  scenesById: earlyNextScenesById,
                  sceneOrder: earlyNextOrder,
                  sceneMapNodes: earlyNextNodes,
                  sceneMapEdges: earlyNextEdges,
                });
              },
            });
            const runtimeProviderTrace = Array.from(new Map(
              [...providerTrace, ...(runtimePackage.providerTrace || [])]
                .map((trace) => [trace.id, trace]),
            ).values()).sort((a, b) => a.queueStartedAt - b.queueStartedAt);
            providerTrace = runtimeProviderTrace;
            const runtimeGenerationTimings: RuntimeRegionGenerationTiming[] =
              runtimePackage.generationTimings || [];
            if (runtimePackage.illustratedMapTile) {
              runtimePackage.illustratedMapTile = {
                ...runtimePackage.illustratedMapTile,
                providerTrace: runtimeProviderTrace,
                generationTimings: runtimeGenerationTimings,
              };
            }
            if (cancelled()) return;

            const staged = stageRegionCommit(() => {
              const session = latestSessionRef.current;
              return {
                currentSceneId: session?.currentSceneId || currentScene.id,
                scenesById: session?.scenesById || scenesById,
                sceneOrder: session?.sceneOrder || sceneOrder,
                sceneMapNodes: session?.sceneMapNodes || sceneMapNodes,
                sceneMapEdges: session?.sceneMapEdges || sceneMapEdges,
                storyLog: session?.storyLog || storyLog,
                backgroundTasks: session?.backgroundTasks || backgroundTasks,
                worldCharacters: worldCharactersRef.current,
                worldState: worldStateRef.current,
                worldExtensions: worldExtensionsRef.current,
              };
            }, base => {
              // Another completed expansion may have occupied the requested cell while images were rendering.
              const currentWorldExtensions = normalizeWorldExtensions(base.worldExtensions);
              const latestMapContext = mapContextFor(currentWorldExtensions.illustratedRegionMaps || []);
              if ((vertical && !existingLayer && currentWorldExtensions.mapSpaces?.some(s => s.kind !== "interior" && s.layer === targetLevel)) || JSON.stringify(latestMapContext) !== JSON.stringify(runtimeMapContext)) {
                throw new Error("地图布局在生成期间改变，本次新区未接入。请按当前地图重新选择位置。");
              }
              const baseScenesById = base.scenesById;
              if (fromMap) {
                const latestSource = baseScenesById[sourceScene.id];
                if (!latestSource || latestSource.activeImageId !== sourceScene.activeImageId) {
                  throw new Error("来源画面已改变，本次新区未接入，请从当前画面重新添加。");
                }
                const entrances = (latestSource.hotspots || []).filter(hotspot =>
                  hotspot.id !== pendingHotspot.id &&
                  (hotspot.type === "entrance" || hotspot.type === "return") && hotspot.targetSceneId);
                if (entrances.length >= 4 || entrances.some(hotspot => {
                  const dx = Math.abs(hotspot.x - pendingHotspot.x);
                  return Math.min(dx, 1 - dx) < 0.06 && Math.abs(hotspot.y - pendingHotspot.y) < 0.08;
                })) throw new Error("来源场景的出口已被其他操作占用，本次新区未接入。");
              }
              const baseSceneOrder = base.sceneOrder;
              const baseMapNodes = base.sceneMapNodes;
              const baseMapEdges = base.sceneMapEdges;
              const baseStoryLog = base.storyLog;
              const rootScene = runtimePackage.scenesById[runtimePackage.rootSceneId];
              if (!rootScene) throw new Error("生成区域没有可进入的起始场景。");
              const readyEntrance: SceneHotspot = {
                ...(baseScenesById[sourceScene.id]?.hotspots || sourceScene.hotspots || [])
                  .find((hotspot) => hotspot.id === pendingHotspot.id) || pendingHotspot,
                id: pendingHotspot.id,
                type: "entrance",
                label: `前往 ${runtimePlan.name}`,
                content: runtimePlan.description,
                targetSceneId: rootScene.id,
                targetLocationKey: rootScene.locationKey,
                pairedHotspotId: runtimePackage.sourceReturnHotspotId,
                baseImageId: submittedRegionAction.activeImageId || sourceScene.activeImageId,
                generationStatus: "ready",
                generationMessage: "完整区域已生成，可以进入。",
              };
              const sourceSceneWithEntrance = upsertHotspotById(
                baseScenesById[sourceScene.id] || sourceScene,
                readyEntrance,
              );
              const mergedRuntimeScenesById: Record<string, SceneSnapshot> = { ...runtimePackage.scenesById };
              if (provisionalRootOpened && baseScenesById[rootScene.id]) {
                const existingRoot = baseScenesById[rootScene.id];
                const existingNonNavHotspots = (existingRoot.hotspots || []).filter(
                  (hotspot) => hotspot.type !== "entrance" && hotspot.type !== "return",
                );
                const mergedRootHotspots = [...(rootScene.hotspots || [])];
                for (const hotspot of existingNonNavHotspots) {
                  if (!mergedRootHotspots.some((candidate) => candidate.id === hotspot.id)) {
                    mergedRootHotspots.push(hotspot);
                  }
                }
                mergedRuntimeScenesById[rootScene.id] = {
                  ...rootScene,
                  hotspots: mergedRootHotspots,
                  objects: existingRoot.objects?.length ? existingRoot.objects : rootScene.objects,
                };
              }
              const nextScenesById: Record<string, SceneSnapshot> = {
                ...baseScenesById,
                [sourceScene.id]: sourceSceneWithEntrance,
                ...mergedRuntimeScenesById,
              };
              const nextSceneOrder = [
                ...baseSceneOrder,
                ...runtimePackage.sceneOrder.filter((sceneId) => !baseSceneOrder.includes(sceneId)),
              ];

              const sourceNode =
                baseMapNodes.find((node) => node.sceneId === sourceScene.id) ||
                baseMapNodes.find((node) => node.sceneId === currentSceneId) ||
                baseMapNodes.at(-1);
              const rootNode = runtimePackage.mapNodes.find(
                (node) => node.sceneId === runtimePackage.rootSceneId,
              );
              const mapPlacement = runtimeMapPlacement;
              const sourceConnectionCount = sourceNode
                ? baseMapEdges.filter(
                    (edge) => edge.fromSceneId === sourceNode.sceneId || edge.toSceneId === sourceNode.sceneId,
                  ).length
                : 0;
              const targetRootPosition = sourceNode
                ? findGraphPosition(sourceNode, baseMapNodes, sourceConnectionCount, mapPlacement)
                : { x: 0, y: 0, z: 0, floorLabel: "" };
              const offsetX = targetRootPosition.x - Number(rootNode?.x || 0);
              const offsetY = targetRootPosition.y - Number(rootNode?.y || 0);
              const offsetZ = Number(targetRootPosition.z || 0) - Number(rootNode?.z || 0);
              const runtimeMapNodes = runtimePackage.mapNodes.map((node) => ({
                ...node,
                x: Number(node.x || 0) + offsetX,
                y: Number(node.y || 0) + offsetY,
                z: Number(node.z || 0) + offsetZ,
                floorLabel: node.floorLabel || targetRootPosition.floorLabel,
                visits: 0,
                visitState: "unvisited" as const,
              }));
              const nextMapNodes = [
                ...baseMapNodes,
                ...runtimeMapNodes.filter(
                  (node) => !baseMapNodes.some((existing) => existing.sceneId === node.sceneId),
                ),
              ];
              const crossRegionEdge = createMapEdge({
                fromSceneId: sourceScene.id,
                toSceneId: rootScene.id,
                label: readyEntrance.label,
                mapPlacement,
                sourceHotspotId: readyEntrance.id,
                targetHotspotId: runtimePackage.sourceReturnHotspotId,
              });
              const nextMapEdges = [...baseMapEdges];
              for (const edge of [crossRegionEdge, ...runtimePackage.mapEdges]) {
                if (
                  nextMapEdges.some(
                    (existing) =>
                      existing.id === edge.id ||
                      (existing.fromSceneId === edge.fromSceneId && existing.toSceneId === edge.toSceneId),
                  )
                ) continue;
                nextMapEdges.push(edge);
              }
              const nextWorldCharacters = mergeRegionCharacters(
                runtimePlan, base.worldCharacters, runtimePackage.worldCharacters, runtimePackage.sceneOrder, now,
              );
              const nextWorldState = syncWorldEntityRegistryInState(base.worldState, {
                scenario: activeScenario,
                scenes: Object.values(nextScenesById),
                worldCharacters: nextWorldCharacters,
              });
              const illustratedMapTile = runtimePackage.illustratedMapTile || null;
              const parentMapSpace = currentWorldExtensions.mapSpaces?.find(
                (space) => space.id === selectedRuntimeMapPlacement.sourceMapSpaceId,
              );
              const portalId = `${runtimeRegionId}_portal`;
              const nextMapSpaces = selectedRuntimeMapPlacement.mode === "child" && !existingLayer
                ? [
                    ...(currentWorldExtensions.mapSpaces || []).filter(
                      (space) => space.id !== runtimeMapContext.mapSpaceId,
                    ),
                    {
                      id: runtimeMapContext.mapSpaceId,
                      layer: targetLevel, layerName: resolvedLayerName,
                      name: vertical ? resolvedLayerName || layerNumber(targetLevel) : childSpaceName,
                      kind: selectedRuntimeMapPlacement.portalDirection === "down"
                        ? "underground" as const
                        : selectedRuntimeMapPlacement.portalDirection === "up"
                          ? "upper" as const
                          : selectedRuntimeMapPlacement.portalDirection === "special"
                            ? "special" as const
                            : "interior" as const,
                      parentSpaceId: selectedRuntimeMapPlacement.sourceMapSpaceId,
                      parentSceneId: sourceScene.id,
                      portalId,
                      depth: (parentMapSpace?.depth || 0) + 1,
                      createdAt: Date.now(),
                    },
                  ]
                : currentWorldExtensions.mapSpaces;
              const nextMapPortals = selectedRuntimeMapPlacement.mode === "child"
                ? [
                    ...(currentWorldExtensions.mapPortals || []).filter(
                      (portal) => portal.id !== portalId,
                    ),
                    {
                      id: portalId,
                      parentSpaceId: selectedRuntimeMapPlacement.sourceMapSpaceId,
                      childSpaceId: runtimeMapContext.mapSpaceId,
                      sourceSceneId: sourceScene.id,
                      targetSceneId: rootScene.id,
                      sourceHotspotId: readyEntrance.id,
                      targetHotspotId: runtimePackage.sourceReturnHotspotId,
                      direction: selectedRuntimeMapPlacement.portalDirection || "inward",
                      label: selectedRuntimeMapPlacement.portalLabel?.trim() || runtimePlan.name,
                      visibleFeature: selectedRuntimeMapPlacement.portalVisibleFeature?.trim() || "入口通路",
                      createdAt: Date.now(),
                    },
                  ]
                : currentWorldExtensions.mapPortals;
              const nextWorldExtensions = illustratedMapTile
                ? normalizeWorldExtensions({
                    ...currentWorldExtensions,
                    illustratedRegionMaps: [
                      ...(currentWorldExtensions.illustratedRegionMaps || []).filter(
                        (tile) => tile.regionId !== illustratedMapTile.regionId,
                      ),
                      illustratedMapTile,
                    ],
                    mapSpaces: nextMapSpaces,
                    mapPortals: nextMapPortals,
                    updatedAt: Date.now(),
                  })
                : currentWorldExtensions;
              const storyEntries: HistoryEntry[] = [
                { role: "user", content: actionText },
                {
                  role: "system",
                  content: runtimePlan.characters.length === 0
                    ? `完整区域“${runtimePlan.name}”已经生成：${runtimePlan.scenes.length}个场景、双向连接与区域地图已保存。`
                    : runtimePlan.version === 6
                      ? `完整区域“${runtimePlan.name}”已经生成：${runtimePlan.scenes.length}个场景、人物全天作息与真实动作贴片、独立衔接场景、下一处区域边缘已经写入地图。`
                      : `完整区域“${runtimePlan.name}”已经生成：人物全天作息与真实动作贴片、休息据点、采集场景、独立衔接场景、下一处区域边缘，以及全部 8 种资源立绘均已写入地图。`,
                },
              ];
              const nextStoryLog = fromMap ? baseStoryLog : [...baseStoryLog, ...storyEntries];
              const existingBackgroundTasks = base.backgroundTasks;
              const completedBackgroundTask: BackgroundGenerationTask = {
                ...(existingBackgroundTasks.find((task) => task.id === backgroundTaskId) || {
                  id: backgroundTaskId,
                  kind: "enter_scene" as const,
                  sourceSceneId: sourceScene.id,
                  sourceSceneTitle: sourceScene.title || "当前位置",
                  createdAt: Date.now(),
                  updatedAt: Date.now(),
                }),
                status: "ready",
                mapExpansion,
                kind: "enter_scene",
                label: runtimePlan.name,
                targetSceneId: rootScene.id,
                providerTrace: runtimeProviderTrace,
                generationTimings: runtimeGenerationTimings,
                message: "完整区域“" + runtimePlan.name + "”已生成。点击入口进入。",
                updatedAt: Date.now(),
              };
              const nextBackgroundTasks = [
                ...existingBackgroundTasks.filter((task) => task.id !== backgroundTaskId),
                completedBackgroundTask,
              ].slice(-12);

              return {
                scenesById: nextScenesById,
                sceneOrder: nextSceneOrder,
                sceneMapNodes: nextMapNodes,
                sceneMapEdges: nextMapEdges,
                currentSceneId: base.currentSceneId,
                currentPageIndex: Math.max(0, nextSceneOrder.indexOf(base.currentSceneId)),
                storyLog: nextStoryLog,
                worldCharacters: nextWorldCharacters,
                worldState: nextWorldState,
                worldExtensions: nextWorldExtensions,
                backgroundTasks: nextBackgroundTasks,
              };
            });
            await writeCurrentWorldSave(undefined, "recovery", staged.snapshot);
            if (cancelled()) return;
            const publication = staged.forPublication();
            const {
              scenesById: nextScenesById, sceneOrder: nextSceneOrder,
              sceneMapNodes: nextMapNodes, sceneMapEdges: nextMapEdges,
              worldCharacters: nextWorldCharacters, worldState: nextWorldState,
              worldExtensions: nextWorldExtensions, storyLog: nextStoryLog,
              backgroundTasks: nextBackgroundTasks,
            } = publication;
            if (latestSessionRef.current) {
              latestSessionRef.current = { ...latestSessionRef.current, ...publication };
            }
            storyLogRef.current = nextStoryLog;
            worldCharactersRef.current = nextWorldCharacters;
            worldStateRef.current = nextWorldState;
            worldExtensionsRef.current = nextWorldExtensions;
            setScenesById(nextScenesById);
            setSceneOrder(nextSceneOrder);
            setSceneMapNodes(nextMapNodes);
            setSceneMapEdges(nextMapEdges);
            setWorldCharacters(nextWorldCharacters);
            setWorldState(nextWorldState);
            setWorldExtensions(nextWorldExtensions);
            setStoryLog(nextStoryLog);
            setBackgroundTasks(nextBackgroundTasks);
            persistCurrentSession(publication);
            setChoiceFeedback(`完整区域“${runtimePlan.name}”已生成。点击全景图中的入口进入。`);
            if (fromMap) {
              await creationDraft(draftKey, null).catch(console.warn);
              await creationDraft(`${draftKey}:assets`, null).catch(console.warn);
            }
            if (review && approved && runtimePlan.version === 6 && !cancelled()) {
              const slots: string[] = [];
              for (const planned of runtimePlan.scenes) {
                slots[planned.index] = Object.values(runtimePackage.scenesById).find(scene =>
                  scene.state?.flags?.presetLocationId === planned.id)?.id || "";
              }
              await finishResidents(review, approved, slots, prepared);
            }
            logPerf("runtime-region:total", regionStartedAt, {
              regionId: runtimePlan.id,
              regionName: runtimePlan.name,
              sceneCount: runtimePackage.sceneOrder.length,
              resourcePoolSize: Object.values(runtimePackage.scenesById)
                .find((scene) => scene.state?.flags?.runtimeRegionSlot === "gathering")
                ?.resourceEcology?.pool.length || 0,
              selectedCharacterIds: runtimePlan.characters.map((character) => character.characterId),
              scheduledActionCount: runtimePlan.characters
                .map((character) => character.actions.length)
                .reduce((total, count) => total + count, 0),
            });
            return;
          }

          let resolution: ActionResolution;
          const useFastEntryPath = regionActionForJudgment.actionType === "enter";
          let discoveryCard: DirectorCard | null = null;
          if (useFastEntryPath) {
            const drawResult = drawDirectorCard(eventBoardRef.current, {
              kind: "discovery",
              sceneId: sourceScene.id,
              locationKey: sourceScene.locationKey,
            });
            discoveryCard = drawResult.card;
            if (drawResult.card) {
              const dirtyBoard = markDirectorDeckDirty(drawResult.board, "discovery");
              commitEventBoard(dirtyBoard);
            }
            const fastEntryStartedAt = perfNow();
            regionFailurePhase = "commit";
            resolution = createFastEntryResolution({
              activeScenario,
              sourceScene,
              regionAction: regionActionForJudgment,
              actionText,
              sceneHistory,
              directorCard: discoveryCard,
            });
            logPerf("region:fast-entry-plan", fastEntryStartedAt, {
              interactionType: resolution.interactionType,
              needsNewImage: resolution.needsNewImage,
              recognizedTarget: resolution.recognizedTarget,
              explorationMode: resolution.explorationPlan?.visualGenerationMode,
              explorationRole: resolution.explorationPlan?.role,
              directorCardId: discoveryCard?.id,
            });
          } else {
            const regionAbortController = new AbortController();
            regionTimeoutId = window.setTimeout(
              () => regionAbortController.abort(),
              240000,
            );
            const judgmentStartedAt = perfNow();
            regionFailurePhase = "judgment";
            const requestEventBoard = ensureTextContextBudget({
              source: "region_action",
              actionText,
              actionType: regionActionForJudgment.actionType,
              currentScene: {
                id: sourceScene.id,
                title: sourceScene.title,
                locationKey: sourceScene.locationKey,
                narrativeText: sourceScene.narrativeText,
              },
              sceneHistory: sceneHistory.slice(-5).map((item) => ({
                id: item.id,
                title: item.title,
                locationKey: item.locationKey,
                narrativeText: item.narrativeText,
              })),
              selection: regionActionForJudgment.selection,
              worldPosition: regionActionForJudgment.worldPosition,
              worldBounds: regionActionForJudgment.worldBounds,
            });
            resolution = await resolveRegionAction({
              currentScene: sourceScene,
              sceneHistory,
              settings,
              activeScenario,
              statusValues: requestStatusValues,
              worldState: requestWorldState,
              worldCharacters,
              eventBoard: requestEventBoard,
              gameSeed: seed,
              signal: regionAbortController.signal,
              regionAction: regionActionForJudgment,
            });
            captureProviderTrace(resolution);
            logPerf("region:judgment", judgmentStartedAt, {
              interactionType: resolution.interactionType,
              needsNewImage: resolution.needsNewImage,
              recognizedTarget: resolution.recognizedTarget,
              explorationMode: resolution.explorationPlan?.visualGenerationMode,
              explorationRole: resolution.explorationPlan?.role,
            });
          }
          if (regionTimeoutId) {
            window.clearTimeout(regionTimeoutId);
            regionTimeoutId = null;
          }
          if (cancelled()) return;

          if (resolution.interactionType === "visual_patch") {
            updateBackgroundTask(backgroundTaskId, {
              kind: "visual_patch",
              label: getRegionBackgroundTaskLabel({
                ...submittedRegionAction,
                actionType: "alter",
              }),
              message: "局部变化正在生成图片。",
            });
            updateScene(sourceScene.id, (scene) =>
              patchHotspotById(scene, pendingHotspot.id, {
                type: "visual_patch",
                label: getHotspotLabel({
                  ...submittedRegionAction,
                  actionType: "alter",
                }),
                content: "局部变化正在生成图片。",
                generationStatus: "generating",
                generationMessage: "局部变化正在生成图片。",
                patchVisible: false,
              }),
            );
            const baseImageUrl =
              submittedRegionAction.activeImageUrl ||
              currentImageUrl ||
              sourceScene.imageVariants.find((image) => image.id === sourceScene.activeImageId)?.url ||
              sourceScene.imageVariants.at(-1)?.url ||
              "";
            if (!baseImageUrl) {
              throw new Error("当前没有可用于局部改图的场景图片。");
            }
            const patchAbortController = new AbortController();
            const patchTimeoutId = window.setTimeout(
              () => patchAbortController.abort(),
              420000,
            );
            let patchImage: SceneImageVariant;
            try {
              const visibleBaseImageUrl = submittedRegionAction.visibleImageUrl?.startsWith("data:image")
                ? submittedRegionAction.visibleImageUrl
                : baseImageUrl;
              const markedImage =
                markedTransitionPanorama && transitionBaseImageUrl === visibleBaseImageUrl
                  ? markedTransitionPanorama
                  : await createMarkedPanoramaImageUrl({
                      baseImageUrl: visibleBaseImageUrl,
                      regionAction: submittedRegionAction,
                    });
              const patchStartedAt = perfNow();
              regionFailurePhase = "patch";
              if (cancelled()) return;
              patchImage = await generateRegionPatch({
                currentScene: sourceScene,
                settings,
                activeScenario,
                regionAction: {
                  ...submittedRegionAction,
                  markedImage,
                },
                resolution,
                baseImageUrl,
                signal: patchAbortController.signal,
              });
              captureProviderTrace(patchImage);
              logPerf("region:patch-image", patchStartedAt, {
                imageId: patchImage.id,
                size: patchImage.size,
                sceneId: sourceScene.id,
              });
            } finally {
              window.clearTimeout(patchTimeoutId);
            }
            if (cancelled()) return;
            const patchHotspot = createRegionHotspot({
              sceneId: sourceScene.id,
              regionAction: submittedRegionAction,
              resolution,
            });
            const localPatch = await createLocalPatchImageUrl({
              baseImageUrl,
              patchImageUrl: patchImage.url,
              regionAction: submittedRegionAction,
            });
            if (cancelled()) return;
            const persistedPatchUrl = await persistClientImage(
              localPatch.url,
              "region_patch_composite",
              {
                kind: "region_patch_crop",
                actionText,
                sceneId: sourceScene.id,
                patchImageId: patchImage.id,
                ...localPatch.cropMeta,
              },
            );
            if (cancelled()) return;
            const patchHotspotWithImage: SceneHotspot = {
              ...patchHotspot,
              id: pendingHotspot.id,
              createdAt: pendingHotspot.createdAt,
              patchImageId: patchImage.id,
              patchImageUrl: persistedPatchUrl,
              patchImageSize: localPatch.imageSize,
              patchTextureRect: localPatch.textureRect,
              baseImageId: submittedRegionAction.activeImageId || sourceScene.activeImageId,
              patchVisible: true,
              expandedByDefault: false,
              generationStatus: "ready",
              generationMessage: "局部变化已完成。",
            };
            regionFailurePhase = "commit";
            updateScene(sourceScene.id, (scene) => {
              const sceneWithHotspot = upsertHotspotById(scene, patchHotspotWithImage);
              return {
                ...sceneWithHotspot,
                objects: [
                  ...(sceneWithHotspot.objects || []).filter((object) => object.id !== patchHotspotWithImage.id),
                  {
                    id: patchHotspotWithImage.id,
                    name: patchHotspotWithImage.label,
                    description: resolution.resultText,
                    state: {
                      hotspotType: patchHotspotWithImage.type,
                      patchImageId: patchImage.id,
                      baseImageId: patchHotspotWithImage.baseImageId,
                    },
                  },
                ],
              };
            });
            setStoryLog((prev) => [
              ...prev,
              { role: "user", content: actionText },
              {
                role: "system",
                content: resolution.nextScene.narrativeText || resolution.resultText,
              },
            ]);
            const updateContext = {
              sceneId: sourceScene.id,
              locationKey: sourceScene.locationKey,
              source: "region",
              sourceLabel: actionText,
            } as const;
            applyResolutionStatusUpdates(activeScenario, resolution.statusUpdates, updateContext);
            applyResolutionWorldUpdates(resolution.worldUpdates, updateContext);
            updateBackgroundTask(backgroundTaskId, {
              status: "ready",
              label: patchHotspotWithImage.label,
              message: "局部变化已完成。点击这里回到来源场景。",
            });
            setChoiceFeedback(`“${patchHotspotWithImage.label}”已生成完成。`);
            logPerf("region:total", regionStartedAt, {
              interactionType: resolution.interactionType,
              sceneId: sourceScene.id,
            });
            return;
          }

          if (!resolution.needsNewImage) {
            const noteHotspot = createRegionHotspot({
              sceneId: sourceScene.id,
              regionAction: submittedRegionAction,
              resolution,
            });
            const noteHotspotWithBase: SceneHotspot = {
              ...noteHotspot,
              id: pendingHotspot.id,
              createdAt: pendingHotspot.createdAt,
              baseImageId: submittedRegionAction.activeImageId || sourceScene.activeImageId,
              generationStatus: "ready",
              generationMessage: "互动记录已完成。",
            };
            updateScene(sourceScene.id, (scene) => {
              const sceneWithHotspot = upsertHotspotById(scene, noteHotspotWithBase);
              return {
                ...sceneWithHotspot,
                objects: [
                  ...(sceneWithHotspot.objects || []).filter((object) => object.id !== noteHotspotWithBase.id),
                  {
                    id: noteHotspotWithBase.id,
                    name: noteHotspotWithBase.label,
                    description: noteHotspotWithBase.content || resolution.resultText,
                    state: {
                      hotspotType: noteHotspotWithBase.type,
                      baseImageId: noteHotspotWithBase.baseImageId,
                    },
                  },
                ],
              };
            });
            setStoryLog((prev) => [
              ...prev,
              { role: "user", content: actionText },
              {
                role: "system",
                content: resolution.nextScene.narrativeText || resolution.resultText,
              },
            ]);
            const updateContext = {
              sceneId: sourceScene.id,
              locationKey: sourceScene.locationKey,
              source: "region",
              sourceLabel: actionText,
            } as const;
            applyResolutionStatusUpdates(activeScenario, resolution.statusUpdates, updateContext);
            applyResolutionWorldUpdates(resolution.worldUpdates, updateContext);
            updateBackgroundTask(backgroundTaskId, {
              status: "ready",
              kind: "region_note",
              label: noteHotspotWithBase.label,
              message: "互动记录已完成。点击这里回到来源场景。",
            });
            setChoiceFeedback(`“${noteHotspotWithBase.label}”已生成完成。`);
            logPerf("region:total", regionStartedAt, {
              interactionType: resolution.interactionType || "text_only",
              sceneId: sourceScene.id,
            });
            return;
          }

          const entranceHotspot = createRegionHotspot({
            sceneId: sourceScene.id,
            regionAction: submittedRegionAction,
            resolution,
            targetScene: resolution.nextScene,
          });
          const entranceHotspotWithStableId: SceneHotspot = {
            ...entranceHotspot,
            id: pendingHotspot.id,
            createdAt: pendingHotspot.createdAt,
          };
          const returnHotspot = createReturnHotspot({
            sourceScene,
            targetScene: resolution.nextScene,
            actionText,
            pairedHotspotId: entranceHotspotWithStableId.id,
          });
          const nextSceneWithReturnHotspot: SceneSnapshot = {
            ...resolution.nextScene,
            explorationPlan: resolution.explorationPlan || resolution.nextScene.explorationPlan || null,
            hotspots: [
              returnHotspot,
              ...(resolution.nextScene.hotspots || []),
            ],
          };
          const entryUsesNaturalPanorama = shouldUseNaturalPanoramaBranch(nextSceneWithReturnHotspot);
          const entranceWithTarget: SceneHotspot = {
            ...entranceHotspotWithStableId,
            targetSceneId: nextSceneWithReturnHotspot.id,
            targetLocationKey: nextSceneWithReturnHotspot.locationKey,
            pairedHotspotId: returnHotspot.id,
            generationStatus: "generating",
            generationMessage: entryUsesNaturalPanorama
              ? "新地点画面正在后台生成，完成后可进入。"
              : "新地点互动内容正在后台准备，完成后可进入。",
          };

          const pendingEntryHotspots =
            pendingEntryHotspotsBySceneRef.current.get(sourceScene.id) || [];
          pendingEntryHotspotsBySceneRef.current.set(sourceScene.id, [
            ...pendingEntryHotspots.filter((hotspot) => hotspot.id !== entranceWithTarget.id),
            entranceWithTarget,
          ]);

          updateScene(sourceScene.id, (scene) =>
            upsertHotspotById(scene, entranceWithTarget),
          );

          let transitionReferenceImage: CommitSceneOptions["transitionReferenceImage"] | undefined;
          if (markedTransitionPanorama) {
            transitionReferenceImage = {
              dataUrl: markedTransitionPanorama,
              kind: "marked_panorama",
              purpose: "transition",
              actionText,
              sourceSceneId: sourceScene.id,
              sourceSceneTitle: sourceScene.title,
              sourceImageId: transitionSourceImage?.id,
              sourceImageDepth: getPanoramaReferenceDepth(transitionSourceImage),
              recognizedTarget: resolution.recognizedTarget,
            };
          }
          if (!transitionReferenceImage && regionActionForJudgment.markedImage?.startsWith("data:image")) {
            transitionReferenceImage = {
              dataUrl: regionActionForJudgment.markedImage,
              kind: "context_image",
              purpose: "transition",
              actionText,
              sourceSceneId: sourceScene.id,
              sourceSceneTitle: sourceScene.title,
              sourceImageId: transitionSourceImage?.id,
              sourceImageDepth: getPanoramaReferenceDepth(transitionSourceImage),
              recognizedTarget: resolution.recognizedTarget,
            };
          } else if (!transitionReferenceImage && submittedRegionAction.fullImage?.startsWith("data:image")) {
            transitionReferenceImage = {
              dataUrl: submittedRegionAction.fullImage,
              kind: "context_image",
              purpose: "transition",
              actionText,
              sourceSceneId: sourceScene.id,
              sourceSceneTitle: sourceScene.title,
              sourceImageId: transitionSourceImage?.id,
              sourceImageDepth: getPanoramaReferenceDepth(transitionSourceImage),
              recognizedTarget: resolution.recognizedTarget,
            };
          }

          let sceneForCommit = nextSceneWithReturnHotspot;
          if (transitionReferenceImage?.dataUrl) {
            try {
              const persistedTransitionReferenceUrl = await persistClientImage(
                transitionReferenceImage.dataUrl,
                "region_transition_reference",
                {
                  kind: transitionReferenceImage.kind,
                  actionText,
                  sourceSceneId: sourceScene.id,
                  sourceSceneTitle: sourceScene.title,
                  targetSceneId: nextSceneWithReturnHotspot.id,
                  targetSceneTitle: nextSceneWithReturnHotspot.title,
                  recognizedTarget: resolution.recognizedTarget,
                },
              );
              const { dataUrl: _dataUrl, ...referenceMeta } = transitionReferenceImage;
              sceneForCommit = {
                ...nextSceneWithReturnHotspot,
                pendingTransitionReferenceImage: {
                  ...referenceMeta,
                  url: persistedTransitionReferenceUrl,
                },
              };
            } catch (error) {
              console.warn("[region-transition-reference:persist]", error);
            }
          }

          if (cancelled()) return;
          const initialMapPlacement = inferMapPlacementFromAction(regionActionForJudgment);
          const transitionMapEdge = createMapEdge({
            fromSceneId: sourceScene.id,
            toSceneId: nextSceneWithReturnHotspot.id,
            label: entranceWithTarget.label,
            mapPlacement: initialMapPlacement,
            sourceHotspotId: entranceWithTarget.id,
            targetHotspotId: returnHotspot.id,
          });
          const latestSession = latestSessionRef.current;
          const baseRecoveryScenesById = latestSession?.scenesById || scenesById;
          const baseRecoverySceneOrder = latestSession?.sceneOrder || sceneOrder;
          const baseRecoverySceneMapNodes = latestSession?.sceneMapNodes || sceneMapNodes;
          const baseRecoverySceneMapEdges = latestSession?.sceneMapEdges || sceneMapEdges;
          const baseRecoveryStoryLog = latestSession?.storyLog || storyLog;
          const sourceSceneWithEntrance = upsertHotspotById(
            baseRecoveryScenesById[sourceScene.id] || sourceScene,
            entranceWithTarget,
          );
          const recoveryScenesById = {
            ...baseRecoveryScenesById,
            [sourceScene.id]: sourceSceneWithEntrance,
            [sceneForCommit.id]: sceneForCommit,
          };
          const recoverySceneOrder = baseRecoverySceneOrder.includes(sceneForCommit.id)
            ? baseRecoverySceneOrder
            : [...baseRecoverySceneOrder, sceneForCommit.id];
          const recoveryPageIndex = Math.max(0, recoverySceneOrder.indexOf(sourceScene.id));
          const recoveryOriginNode =
            baseRecoverySceneMapNodes.find((node) => node.sceneId === sourceScene.id) ||
            baseRecoverySceneMapNodes.find((node) => node.sceneId === currentSceneId) ||
            baseRecoverySceneMapNodes[baseRecoverySceneMapNodes.length - 1];
          const recoveryOriginConnectionCount = recoveryOriginNode
            ? baseRecoverySceneMapEdges.filter(
                (edge) =>
                  edge.fromSceneId === recoveryOriginNode.sceneId ||
                  edge.toSceneId === recoveryOriginNode.sceneId,
              ).length
            : 0;
          const recoverySceneMapNodes = baseRecoverySceneMapNodes.some((node) => node.sceneId === sceneForCommit.id)
            ? baseRecoverySceneMapNodes
            : [
                ...baseRecoverySceneMapNodes,
                {
                  locationKey: sceneForCommit.locationKey,
                  sceneId: sceneForCommit.id,
                  visits: 0,
                  visitState: "unvisited" as const,
                  ...(baseRecoverySceneMapNodes.length === 0
                    ? { x: 0, y: 0, z: 0, floorLabel: "" }
                    : findGraphPosition(
                        recoveryOriginNode,
                        baseRecoverySceneMapNodes,
                        recoveryOriginConnectionCount,
                        initialMapPlacement,
                      )),
                },
              ];
          const recoverySceneMapEdges = baseRecoverySceneMapEdges.some(
            (edge) =>
              edge.id === transitionMapEdge.id ||
              (edge.fromSceneId === transitionMapEdge.fromSceneId &&
                edge.toSceneId === transitionMapEdge.toSceneId),
          )
            ? baseRecoverySceneMapEdges
            : [...baseRecoverySceneMapEdges, transitionMapEdge];
          const recoveryStoryEntries = [
            { role: "user" as const, content: actionText },
            { role: "system" as const, content: `已发现通往“${sceneForCommit.title}”的入口，新地点正在后台生成。` },
          ];
          const recoveryStoryLog = [
            ...baseRecoveryStoryLog,
            ...recoveryStoryEntries,
          ];

          if (sceneForCommit.pendingTransitionReferenceImage?.url) {
            try {
              await writeCurrentWorldSave(undefined, "recovery", {
                scenesById: recoveryScenesById,
                sceneOrder: recoverySceneOrder,
                sceneMapNodes: recoverySceneMapNodes,
                sceneMapEdges: recoverySceneMapEdges,
                currentSceneId: sourceScene.id,
                currentSegmentIndex: 0,
                currentPageIndex: recoveryPageIndex,
                inputValue: "",
                storyLog: recoveryStoryLog,
                choiceFeedback: null,
                statusValues,
                statusLog,
                worldCharacters,
                worldState,
                eventBoard: eventBoardRef.current,
              });
            } catch (error) {
              console.warn("[world-save:transition-recovery]", error);
            }
          }

          if (cancelled()) return;
          addSceneWithoutActivating(sceneForCommit);
          updateLocationMap(sceneForCommit, {
            forceNewNode: true,
            originSceneId: sourceScene.id,
            mapPlacement: initialMapPlacement,
            markVisited: false,
          });
          addSceneMapEdge(transitionMapEdge);
          setStoryLog((prev) => [...prev, ...recoveryStoryEntries]);
          updateBackgroundTask(backgroundTaskId, {
            kind: "enter_scene",
            label: sceneForCommit.title || taskLabel,
            targetSceneId: sceneForCommit.id,
            message: entryUsesNaturalPanorama
              ? `“${sceneForCommit.title}”正在生成新地点画面。`
              : `“${sceneForCommit.title}”正在准备互动内容。`,
          });
          setChoiceFeedback(
            entryUsesNaturalPanorama
              ? `“${sceneForCommit.title}”正在生成新地点画面。你可以先继续探索当前地点。`
              : `“${sceneForCommit.title}”正在准备互动内容。你可以先继续探索当前地点。`,
          );
          startBackgroundEntrySceneGeneration({
            scene: sceneForCommit,
            sourceSceneId: sourceScene.id,
            entranceHotspotId: entranceWithTarget.id,
            backgroundTaskId,
            initialProviderTrace: providerTrace,
            transitionReferenceImage,
            regionAction: regionActionForJudgment,
          });
          logPerf("region:total", regionStartedAt, {
            interactionType: resolution.interactionType || "enter_scene",
            fromSceneId: sourceScene.id,
            toSceneId: nextSceneWithReturnHotspot.id,
            imageContinuesAsync: true,
            mode: entryUsesNaturalPanorama ? "natural_panorama" : "state_package",
            waitedForAutoCharacterPackage: false,
          });
          const updateContext = {
            sceneId: sceneForCommit.id,
            locationKey: sceneForCommit.locationKey,
            source: "region",
            sourceLabel: actionText,
          } as const;
          applyResolutionStatusUpdates(activeScenario, resolution.statusUpdates, updateContext);
          applyResolutionWorldUpdates(resolution.worldUpdates, updateContext);
        } catch (error) {
          if (cancelled()) return;
          review?.remove();
          console.error("Failed to resolve region action", error);
          providerTrace = mergeProviderRequestTraces(providerTrace, error);
          if (providerTrace.length) updateBackgroundTask(backgroundTaskId, { providerTrace });
          logPerf("region:total", regionStartedAt, {
            ok: false,
            error: (error as Error).message || String(error),
            sceneId: sourceScene.id,
          });
          const message =
            (error as Error).name === "AbortError"
              ? regionFailurePhase === "patch"
                ? "局部改图等待超时：图片模型太慢或排队中，请稍后重试，或框选更小的区域。"
                : "区域判定等待超时，请重新框选一个更明确的区域再试。"
              : (error as Error).message || "Region action failed";
          failPendingTask(message);
          setSceneGenerationError(message);
        } finally {
          residentWork.abort();
          if (regionTimeoutId) window.clearTimeout(regionTimeoutId);
          scope.regionActions.delete(regionActionRequestKey);
        }
      })();
    },
    [
      activeScenario,
      addSceneWithoutActivating,
      addSceneMapEdge,
      addBackgroundTask,
      reviewDesk, finishResidents, residentIsland,
      backgroundTasks,
      applyResolutionStatusUpdates,
      applyResolutionWorldUpdates,
      currentGameSeed,
      currentSceneId,
      currentScene,
      currentImageUrl,
      ensureTextContextBudget,
      eventBoard,
      isBackgroundTaskCancelled,
      sessionWork,
      persistCurrentSession,
      sceneMapEdges,
      sceneMapNodes,
      sceneOrder,
      scenesById,
      sceneHistory,
      settings,
      startBackgroundEntrySceneGeneration,
      statusLog,
      statusValues,
      storyLog,
      updateBackgroundTask,
      updateScene,
      updateLocationMap,
      worldCharacters,
      worldState,
      writeCurrentWorldSave,
    ],
  );

  useEffect(() => {
    if (!activeScenario || !currentScene) return;
    if (gameState !== "playing") return;
    if (isGenerating || generationPhase) return;
    if (refreshingImageSceneIds.includes(currentScene.id)) return;
    if (!currentImageUrl) return;
    if (!shouldAutoPreloadNextScene(currentScene, settings.enableAutoScenePreload === true)) return;
    if (autoPreloadSceneIdsRef.current.has(currentScene.id)) return;

    const sourceScene = currentScene;
    const sourceImageUrl = currentImageUrl;
    const sourceImageId = currentScene.activeImageId || activeImage?.id || null;
    autoPreloadSceneIdsRef.current.add(sourceScene.id);

    const timeoutId = window.setTimeout(() => {
      void (async () => {
        const startedAt = perfNow();
        try {
          const sourceDataUrl = await loadImageAsDataUrl(sourceImageUrl);
          const suggestion = await suggestPreloadEntry({
            currentScene: sourceScene,
            sceneHistory,
            settings,
            activeScenario,
            imageDataUrl: sourceDataUrl,
          });
          if (!suggestion || !hasUsablePreloadSelection(suggestion)) {
            autoPreloadSceneIdsRef.current.delete(sourceScene.id);
            logPerf("auto-preload-entry", startedAt, {
              sourceSceneId: sourceScene.id,
              skipped: true,
              reason: suggestion ? "no_visible_entry_selection" : "no_visible_entry_suggestion",
            });
            return;
          }
          const regionAction = createAutoPreloadRegionAction(
            sourceImageUrl,
            sourceImageId,
            suggestion,
          );
          const actionText = regionAction.actionText.trim() || `前往${suggestion.label}`;
          let resolution = createFastEntryResolution({
            activeScenario,
            sourceScene,
            regionAction,
            actionText,
            sceneHistory,
          });
          resolution = applyPreloadSuggestionToResolution(resolution, suggestion);
          const entranceHotspot = createRegionHotspot({
            sceneId: sourceScene.id,
            regionAction,
            resolution,
            targetScene: resolution.nextScene,
          });
          const returnHotspot = createReturnHotspot({
            sourceScene,
            targetScene: resolution.nextScene,
            actionText,
            pairedHotspotId: entranceHotspot.id,
          });
          const nextSceneWithReturnHotspot: SceneSnapshot = {
            ...resolution.nextScene,
            explorationPlan: resolution.explorationPlan || resolution.nextScene.explorationPlan || null,
            hotspots: [
              returnHotspot,
              ...(resolution.nextScene.hotspots || []),
            ],
          };
          const entranceWithTarget: SceneHotspot = {
            ...entranceHotspot,
            targetSceneId: nextSceneWithReturnHotspot.id,
            targetLocationKey: nextSceneWithReturnHotspot.locationKey,
            pairedHotspotId: returnHotspot.id,
            generationStatus: "generating",
            generationMessage: `“${suggestion.label}”正在提前准备，完成后可直接进入。`,
          };
          const backgroundTaskId = createBackgroundTaskId(entranceWithTarget.id);
          const taskNow = Date.now();
          const preloadProviderTrace = getProviderRequestTrace(suggestion);
          addBackgroundTask({
            id: backgroundTaskId,
            kind: "enter_scene",
            status: "generating",
            label: suggestion.label || nextSceneWithReturnHotspot.title || "新地点",
            sourceSceneId: sourceScene.id,
            sourceSceneTitle: sourceScene.title || "当前位置",
            hotspotId: entranceWithTarget.id,
            targetSceneId: nextSceneWithReturnHotspot.id,
            createdAt: taskNow,
            updatedAt: taskNow,
            providerTrace: preloadProviderTrace,
            message: `“${suggestion.label || nextSceneWithReturnHotspot.title}”正在提前准备。`,
          });
          updateScene(sourceScene.id, (scene) => ({
            ...scene,
            hotspots: (scene.hotspots || []).some((hotspot) => hotspot.id === entranceWithTarget.id)
              ? scene.hotspots || []
              : [...(scene.hotspots || []), entranceWithTarget],
          }));
          let transitionReferenceImage: CommitSceneOptions["transitionReferenceImage"] | undefined;
          let sceneForCommit = nextSceneWithReturnHotspot;
          try {
            let markedTransitionPanorama: string | null = null;
            try {
              markedTransitionPanorama = await createMarkedPanoramaImageUrl({
                baseImageUrl: sourceImageUrl,
                regionAction,
              });
            } catch (error) {
              console.warn("[auto-preload:marked-reference]", error);
            }
            const referenceDataUrl = markedTransitionPanorama || sourceDataUrl;
            transitionReferenceImage = {
              dataUrl: referenceDataUrl,
              kind: markedTransitionPanorama ? "marked_panorama" : "context_image",
              purpose: "transition",
              actionText,
              sourceSceneId: sourceScene.id,
              sourceSceneTitle: sourceScene.title,
              sourceImageId: sourceImageId || activeImage?.id,
              sourceImageDepth: getPanoramaReferenceDepth(activeImage),
              recognizedTarget: suggestion.label || resolution.recognizedTarget,
            };
            const persistedReferenceUrl = !markedTransitionPanorama && sourceImageUrl.startsWith("/generated-images/")
              ? sourceImageUrl
              : await persistClientImage(referenceDataUrl, "auto_preload_reference", {
                  kind: transitionReferenceImage.kind,
                  actionText,
                  sourceSceneId: sourceScene.id,
                  sourceSceneTitle: sourceScene.title,
                  targetSceneId: nextSceneWithReturnHotspot.id,
                  targetSceneTitle: nextSceneWithReturnHotspot.title,
                  recognizedTarget: transitionReferenceImage.recognizedTarget,
                });
            sceneForCommit = {
              ...nextSceneWithReturnHotspot,
              pendingTransitionReferenceImage: {
                kind: transitionReferenceImage.kind,
                purpose: transitionReferenceImage.purpose,
                actionText,
                sourceSceneId: sourceScene.id,
                sourceSceneTitle: sourceScene.title,
                sourceImageId: transitionReferenceImage.sourceImageId,
                sourceImageDepth: transitionReferenceImage.sourceImageDepth,
                recognizedTarget: transitionReferenceImage.recognizedTarget,
                url: persistedReferenceUrl,
              },
            };
          } catch (error) {
            console.warn("[auto-preload:reference]", error);
          }
          const initialMapPlacement = inferMapPlacementFromAction(regionAction);
          const transitionMapEdge = createMapEdge({
            fromSceneId: sourceScene.id,
            toSceneId: nextSceneWithReturnHotspot.id,
            label: entranceWithTarget.label,
            mapPlacement: initialMapPlacement,
            sourceHotspotId: entranceWithTarget.id,
            targetHotspotId: returnHotspot.id,
          });
          addSceneWithoutActivating(sceneForCommit);
          updateLocationMap(sceneForCommit, {
            forceNewNode: true,
            originSceneId: sourceScene.id,
            mapPlacement: initialMapPlacement,
            markVisited: false,
          });
          addSceneMapEdge(transitionMapEdge);
          startBackgroundEntrySceneGeneration({
            scene: sceneForCommit,
            sourceSceneId: sourceScene.id,
            entranceHotspotId: entranceWithTarget.id,
            backgroundTaskId,
            initialProviderTrace: preloadProviderTrace,
            transitionReferenceImage,
            regionAction,
          });
          logPerf("auto-preload-entry", startedAt, {
            sourceSceneId: sourceScene.id,
            targetSceneId: sceneForCommit.id,
            mode: "natural_panorama",
            suggestedLabel: suggestion.label,
            confidence: suggestion.confidence,
          });
        } catch (error) {
          console.warn("[auto-preload-entry]", error);
          autoPreloadSceneIdsRef.current.delete(sourceScene.id);
        }
      })();
    }, 1800);
    return () => window.clearTimeout(timeoutId);
  }, [
    activeImage?.id,
    activeScenario,
    addBackgroundTask,
    addSceneMapEdge,
    addSceneWithoutActivating,
    currentImageUrl,
    currentScene,
    gameState,
    generationPhase,
    isGenerating,
    refreshingImageSceneIds,
    sceneHistory,
    startBackgroundEntrySceneGeneration,
    settings,
    updateLocationMap,
    updateScene,
  ]);
  useEffect(() => {
    if (!currentScene || !activeScenario) return;
    if (isGenerating || generationPhase || refreshingImageSceneIds.includes(currentScene.id)) return;
    const pendingReference = currentScene.pendingTransitionReferenceImage;
    if (!currentScene.needsNewImage || !pendingReference?.url) return;
    const useNaturalPanorama = shouldUseNaturalPanoramaBranch(currentScene);
    if (!useNaturalPanorama && (currentScene.hotspots || []).some((hotspot) => hotspot.characterStatePackageId)) return;
    if (hasExplicitOwnedImage(currentScene)) return;
    const scope = sessionWork.capture();
    if (scope.recovering.has(currentScene.id)) return;
    scope.recovering.add(currentScene.id);
    void (async () => {
      try {
        const { url, ...referenceMeta } = pendingReference;
        const transitionReferenceImage = {
          ...referenceMeta,
          dataUrl: await loadImageAsDataUrl(url),
        };
        if (!scope.isCurrent()) return;
        if (useNaturalPanorama) {
          const sceneForImage = withNaturalEntryImageGuidance(currentScene);
          updateScene(currentScene.id, (storedScene) => ({
            ...storedScene,
            imagePrompt: sceneForImage.imagePrompt,
            imagePrompts: sceneForImage.imagePrompts,
            explorationPlan: sceneForImage.explorationPlan,
          }));
          const image = await refreshSceneImage(sceneForImage, "needed", {
            transitionReferenceImage,
            attachToScene: true,
          });
          if (image) {
            updateScene(currentScene.id, (storedScene) => ({
              ...storedScene,
              pendingTransitionReferenceImage: undefined,
            }));
          }
        } else {
          await generateCharacterStatePackageForScene({
            scene: currentScene,
            transitionReferenceImage,
            source: "auto",
          });
        }
      } finally {
        scope.recovering.delete(currentScene.id);
      }
    })();
  }, [
    activeScenario,
    currentScene,
    generateCharacterStatePackageForScene,
    generationPhase,
    isGenerating,
    refreshSceneImage,
    refreshingImageSceneIds,
    sessionWork,
    updateScene,
  ]);
  useEffect(() => {
    if (!currentScene || !activeScenario || refreshingImageSceneIds.includes(currentScene.id)) return;
    const hasPendingCharacterPackageRecovery =
      currentScene.needsNewImage &&
      Boolean(currentScene.pendingTransitionReferenceImage?.url) &&
      !(currentScene.hotspots || []).some((hotspot) => hotspot.characterStatePackageId) &&
      !hasExplicitOwnedImage(currentScene);
    if (hasPendingCharacterPackageRecovery) return;
    const imageIndex = getSegmentImageIndex(currentScene, currentSegmentIndex);
    if (!hasImageForIndex(currentScene, imageIndex)) {
      if (sessionWork.capture().failedImages.has(`${currentScene.id}:${imageIndex}`)) {
        return;
      }
      void refreshSceneImage(currentScene, "needed");
    }
  }, [
    activeScenario,
    currentScene,
    currentSegmentIndex,
    refreshingImageSceneIds,
    refreshSceneImage,
    sessionWork,
  ]);
  const revisitScene = useCallback(
    (
      sceneId: string,
      options: {
        closeMap?: boolean;
        clearFeedback?: boolean;
      } = {},
    ) => {
      enterExistingScene(sceneId, options);
    },
    [enterExistingScene],
  );
  const activateHotspot = useCallback(
    (hotspot: SceneHotspot) => {
      if (hotspot.type === "note") {
        return;
      }
      if (hotspot.type === "dialogue") {
        return;
      }
      if (hotspot.type === "visual_patch") {
        if (!hotspot.patchImageUrl) return;
        const scheduledCharacter = findWorldCharacterEntryForHotspot(
          hotspot,
          worldCharactersRef.current,
        )?.[1];
        if (hasFormalCharacterSchedule(scheduledCharacter) || isFollowingPlayer(scheduledCharacter)) return;
        const sceneId = hotspot.sourceSceneId || currentSceneId;
        if (!sceneId) return;
        updateScene(sceneId, (scene) => {
          const currentHotspot =
            (scene.hotspots || []).find((item) => item.id === hotspot.id) || hotspot;
          const nextVisible = currentHotspot.patchVisible === false;
          return {
            ...scene,
            hotspots: (scene.hotspots || []).map((item) =>
              item.id === hotspot.id
                ? { ...item, patchVisible: nextVisible }
                : item,
            ),
          };
        });
        return;
      }
      const targetId = hotspot.targetSceneId;
      if (targetId) {
        if (hotspot.generationStatus === "generating") {
          setChoiceFeedback(hotspot.generationMessage || "这个地点还在后台生成，完成后再进入。");
          return;
        }
        if (hotspot.generationStatus === "failed") {
          setChoiceFeedback(hotspot.generationMessage || "这个地点生成失败，请重新框选或稍后重试。");
          return;
        }
        const gate = evaluateNavigationGate({
          hotspot,
          scenario: activeScenario,
          worldState: worldStateRef.current,
          statusValues: statusValuesRef.current,
          worldCharacters: worldCharactersRef.current,
        });
        if (gate && !gate.available) {
          setChoiceFeedback(hotspot.gameplayRule?.description || gate.availabilityMessage);
          return;
        }
        const didEnter = enterExistingScene(targetId);
        if (!didEnter) {
          setChoiceFeedback("这个入口指向的场景不在当前世界记录中，已阻止错误跳转。");
        }
        return;
      }
      if (hotspot.type === "entrance" && hotspot.generationStatus === "generating") {
        setChoiceFeedback(hotspot.generationMessage || "这个入口还在后台生成，完成后再进入。");
        return;
      }
      if (
        hotspot.type === "entrance" &&
        hotspot.generationStatus === "failed" &&
        !hotspot.retryRuntimeRegionOptions
      ) {
        setChoiceFeedback(hotspot.generationMessage || "这个入口生成失败，请重新框选或稍后重试。");
        return;
      }
      if (hotspot.type === "entrance" && !targetId) {
        const minX = clamp01(
          typeof hotspot.bounds?.minX === "number"
            ? hotspot.bounds.minX
            : hotspot.x - (hotspot.width || 0.14) / 2,
        );
        const maxX = clamp01(
          typeof hotspot.bounds?.maxX === "number"
            ? hotspot.bounds.maxX
            : hotspot.x + (hotspot.width || 0.14) / 2,
        );
        const minY = clamp01(
          typeof hotspot.bounds?.minY === "number"
            ? hotspot.bounds.minY
            : hotspot.y - (hotspot.height || 0.14) / 2,
        );
        const maxY = clamp01(
          typeof hotspot.bounds?.maxY === "number"
            ? hotspot.bounds.maxY
            : hotspot.y + (hotspot.height || 0.14) / 2,
        );
        const width = Math.max(0.04, maxX - minX || hotspot.width || 0.14);
        const height = Math.max(0.05, maxY - minY || hotspot.height || 0.14);
        const actionText =
          hotspot.createdByAction ||
          (hotspot.targetLocationKey ? `框选进入${hotspot.targetLocationKey}` : hotspot.label);
        const hotspotWorldPosition = getHotspotWorldPosition(hotspot);
        const hotspotWorldBounds =
          typeof hotspot.bounds?.minYaw === "number" &&
          typeof hotspot.bounds?.maxYaw === "number" &&
          typeof hotspot.bounds?.minPitch === "number" &&
          typeof hotspot.bounds?.maxPitch === "number"
            ? {
                minYaw: hotspot.bounds.minYaw,
                maxYaw: hotspot.bounds.maxYaw,
                minPitch: hotspot.bounds.minPitch,
                maxPitch: hotspot.bounds.maxPitch,
              }
            : undefined;
        const regionAction: RegionActionPayload = {
          actionType: "enter",
          actionText,
          visibleImageUrl: currentImageUrl || null,
          activeImageUrl: currentImageUrl || null,
          activeImageId: currentScene?.activeImageId || activeImage?.id || null,
          selection: {
            x: Math.min(1 - width, minX),
            y: Math.min(1 - height, minY),
            width,
            height,
            viewportWidth: 1280,
            viewportHeight: 720,
          },
          worldPosition: hotspotWorldPosition,
          worldBounds: hotspotWorldBounds,
          runtimeRegionOptions: hotspot.retryRuntimeRegionOptions,
        };
        if (hotspot.generationStatus === "failed" && hotspot.retryRuntimeRegionOptions) {
          const retrySourceSceneId = hotspot.sourceSceneId || currentSceneId;
          if (!retrySourceSceneId) {
            setChoiceFeedback("找不到这次新区生成的来源场景，请重新框选。 ");
            return;
          }
          updateScene(retrySourceSceneId, (scene) => ({
            ...scene,
            hotspots: (scene.hotspots || []).filter((item) => item.id !== hotspot.id),
          }));
          setBackgroundTasks((tasks) => tasks.filter((task) => task.hotspotId !== hotspot.id));
          setChoiceFeedback("正在用原来的框选和新区规划重新尝试，不需要重新填写。");
        }
        void handleRegionAction(regionAction);
      }
    },
    [
      activateVisibleWorldCharactersForScene,
      advanceCharacterStatesForScene,
      activeImage?.id,
      activeScenario,
      currentSceneId,
      currentImageUrl,
      currentScene?.activeImageId,
      enterExistingScene,
      handleRegionAction,
      markSceneMapNodeVisited,
      persistCurrentSession,
      refreshSceneWorldClosure,
      sceneOrder,
      scenesById,
      updateScene,
    ],
  );
  const goHome = useCallback(() => {
    clearStoredSceneSession(selectedScenarioId);
    setRestoredSession(null);
    setGameState("home");
    setScenesById({});
    setSceneOrder([]);
    setSceneMapNodes([]);
    setSceneMapEdges([]);
    setCurrentSceneId(null);
    setCurrentSegmentIndex(0);
    setCurrentPageIndex(0);
    setInputValue("");
    setCurrentGameSeed(0);
    setStoryLog([]);
    setPendingQuestOffer(null);
    statusValuesRef.current = {};
    setStatusValues({});
    setStatusLog([]);
    setWorldCharacters({});
    setWorldState(normalizeWorldState(null));
    setEventBoard(createEmptyEventBoard());
    worldExtensionsRef.current = normalizeWorldExtensions(null);
    setWorldExtensions(worldExtensionsRef.current);
    setActiveWorldSaveId(null);
    setActiveWorldSaveName(null);
    setLastWorldSavedAt(null);
    activeWorldSaveIdRef.current = null;
    activeWorldSaveNameRef.current = null;
    lastWorldSavedAtRef.current = null;
    lastSavedSignatureRef.current = null;
    suppressNextAutoSaveRef.current = false;
    sessionWork.reset();
    setIsGenerating(false);
    setWorldSaveStatus({ state: "idle", message: null });
    setActionPanelOpen(false);
    setSceneMapOpen(false);
    setSceneGenerationError(null);
    setGenerationPhase(null);
    setImageRefreshError(null);
    setRecentSceneMovements([]);
    setAmbientWorldPulse(null);
    recentVisitedEmptyScenesRef.current = [];
    recentLocalMovementsRef.current = [];
    setBackgroundTasks([]);
    setRefreshingImageSceneIds([]);
    cancelledBackgroundTaskIdsRef.current.clear();
    inFlightLightInteractionKeysRef.current.clear();
    autoPreloadSceneIdsRef.current.clear();
    pendingEntryHotspotsBySceneRef.current.clear();
  }, [selectedScenarioId, sessionWork]);
  const evaluateAndCommitStorytellerEncounter = useCallback(
    (options: {
      triggerMode: "room_enter" | "wait_idle" | "explicit_wait";
      greetingActorIds: ReadonlySet<string>;
      justArrivedIds?: string[];
      sceneIdOverride?: string;
      greetingInterval?: ProactiveGreetingInterval;
      greetingFrequency?: ProactiveGreetingFrequency;
    }): StorytellerTriggerPlan | null => {
      if (!options.greetingActorIds.size) return null;
      const targetSceneId = options.sceneIdOverride || currentSceneId;
      const targetScene = targetSceneId ? scenesById[targetSceneId] : null;
      if (!targetScene || !activeScenario) return null;
      const ws = worldStateRef.current;
      const totalMinutes = normalizeWorldRuntime(ws.runtime).totalMinutes;
      const st = normalizeStorytellerState(ws.storyteller, totalMinutes);
      const justArrivedSet = options.justArrivedIds?.length
        ? new Set(options.justArrivedIds)
        : undefined;
      const actorBriefs = buildStorytellerActorBriefs({
        worldCharacters: worldCharactersRef.current,
        scenesById,
        totalMinutes,
        justArrivedIds: justArrivedSet,
      });
      const reachablePlaces = collectStorytellerReachablePlaces({
        currentSceneId: targetScene.id,
        scenesById,
        mapEdges: sceneMapEdges,
        worldCharacters: worldCharactersRef.current,
      });
      const plan = evaluateStorytellerTrigger({
        state: st,
        triggerMode: options.triggerMode,
        currentSceneId: targetScene.id,
        currentSceneTitle: targetScene.title,
        currentMinutes: totalMinutes,
        presentActors: actorBriefs.filter(actor => options.greetingActorIds.has(actor.id)),
        reachablePlaces,
        greetingInterval: normalizeProactiveGreetingInterval(
          options.greetingInterval,
          options.greetingFrequency,
        ),
        greetingFrequency: normalizeProactiveGreetingFrequency(options.greetingFrequency),
      });
      if (!plan) return null;
      const nextSt = commitStorytellerEventFired(st, plan, totalMinutes, targetScene.id);
      const nextWs: WorldState = { ...ws, storyteller: nextSt };
      worldStateRef.current = nextWs;
      setWorldState(nextWs);
      persistCurrentSession({ worldState: nextWs }, true);
      return plan;
    },
    [activeScenario, currentSceneId, persistCurrentSession, sceneMapEdges, scenesById],
  );

  const pullNearbyWandererForWait = useCallback((): {
    characterId: string;
    characterName: string;
  } | null => {
    const scene = currentSceneId ? scenesById[currentSceneId] : null;
    if (!scene) return null;
    const totalMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
    const adjacentScenes = getAdjacentPlayableScenes(scene.id, scenesById, sceneMapEdges);
    const allActors = buildStorytellerActorBriefs({
      worldCharacters: worldCharactersRef.current,
      scenesById,
      totalMinutes,
    });
    const picked = pickNearbyWandererForGentleArrival({
      currentSceneId: scene.id,
      isCurrentScenePrivate: isPrivateBedroomScene(scene),
      adjacentSceneIds: adjacentScenes.map((s) => s.id),
      allActors,
      currentMinutes: totalMinutes,
    });
    if (!picked) return null;
    const liveChar = worldCharactersRef.current[picked.id];
    if (!liveChar) return null;
    const nextChars: Record<string, WorldCharacterState> = {
      ...worldCharactersRef.current,
      [picked.id]: {
        ...liveChar,
        currentSceneId: scene.id,
        currentLocationKey: scene.locationKey || liveChar.currentLocationKey,
        presence: "present",
        movement: null,
        updatedAt: Date.now(),
      },
    };
    const baseScenes = (latestSessionRef.current?.scenesById || scenesById) as Record<
      string,
      SceneSnapshot
    >;
    const projected = projectCharacterPresenceToScenes({
      scenesById: baseScenes,
      worldCharacters: nextChars,
      totalMinutes,
    });
    worldCharactersRef.current = projected.worldCharacters;
    setWorldCharacters(projected.worldCharacters);
    let nextScenes = projected.scenesById;
    if (nextScenes[scene.id]) {
      nextScenes = {
        ...nextScenes,
        [scene.id]: normalizeSceneWithPresenceLedger({
          scene: nextScenes[scene.id],
          worldCharacters: projected.worldCharacters,
          worldState: worldStateRef.current,
          eventBoard: eventBoardRef.current,
        }),
      };
    }
    setScenesById(nextScenes);
    setAmbientWorldPulse(null);
    recentLocalMovementsRef.current = [
      `${liveChar.name}顺路走到了「${scene.title}」`,
      ...recentLocalMovementsRef.current,
    ].slice(0, 4);
    persistCurrentSession({
      worldCharacters: projected.worldCharacters,
      scenesById: nextScenes,
    });
    return { characterId: liveChar.id, characterName: liveChar.name };
  }, [currentSceneId, persistCurrentSession, sceneMapEdges, scenesById]);

  const prepareStageMoveCompanions = useCallback(
    (
      companionIds: string[],
      getPortrait?: (c: WorldCharacterState) => WorldCharacterState["followPortrait"],
    ) => {
      for (const id of companionIds) {
        const ch = worldCharactersRef.current[id];
        if (!ch) continue;
        if (!isFollowingPlayer(ch)) {
          const portrait = getPortrait ? getPortrait(ch) : ch.followPortrait || null;
          setCharacterFollowingPlayer(id, true, portrait);
        }
      }
    },
    [setCharacterFollowingPlayer],
  );

  const updateDailyChronicleSettings = useCallback(
    (patch: {
      sleepStartHour?: number;
      configured?: boolean;
      narratorPreference?: string;
      eventPreference?: { id: string; text: string };
      focusCharacterIds?: string[];
      pendingAutoSleep?: boolean;
    }) => {
      const nowMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
      const currentDc = normalizeDailyChronicleState(
        worldStateRef.current.dailyChronicle,
        nowMinutes,
      );
      const nextSleepHour =
        patch.sleepStartHour !== undefined
          ? ((Math.floor(patch.sleepStartHour) % 24) + 24) % 24
          : currentDc.sleepSchedule.sleepStartHour;
      const sleepHourChanged = nextSleepHour !== currentDc.sleepSchedule.sleepStartHour;
      const nextAutoSleep = sleepHourChanged
        ? computeNextAutoSleepMinutes(nowMinutes, nextSleepHour, 60)
        : currentDc.nextAutoSleepAtMinutes;
      const nextDc: DailyChronicleState = {
        ...currentDc,
        sleepSchedule: {
          sleepStartHour: nextSleepHour,
          configured: patch.configured ?? currentDc.sleepSchedule.configured,
        },
        nextAutoSleepAtMinutes: nextAutoSleep,
        ...applyStoryPreferences(currentDc, patch),
        focusCharacterIds:
          patch.focusCharacterIds !== undefined
            ? patch.focusCharacterIds.slice(0, 6)
            : currentDc.focusCharacterIds,
        pendingAutoSleep:
          patch.pendingAutoSleep !== undefined
            ? patch.pendingAutoSleep
            : sleepHourChanged
              ? false
              : currentDc.pendingAutoSleep,
      };
      const nextWorldState: WorldState = {
        ...worldStateRef.current,
        dailyChronicle: nextDc,
      };
      worldStateRef.current = nextWorldState;
      setWorldState(nextWorldState);
      persistCurrentSession({ worldState: nextWorldState });
      return nextDc;
    },
    [persistCurrentSession],
  );

  const markDailyEventEngaged = useCallback(
    (eventId: string) => {
      const nowMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
      const currentDc = normalizeDailyChronicleState(
        worldStateRef.current.dailyChronicle,
        nowMinutes,
      );
      const targetEv = currentDc.todayEvents.find((e) => e.id === eventId);
      if (!targetEv) return null;
      const nextEvents = currentDc.todayEvents.map((ev) =>
        ev.id === eventId
          ? {
              ...ev,
              status: "engaged" as const,
              engagedAtMinutes: ev.engagedAtMinutes ?? nowMinutes,
            }
          : ev,
      );
      const nextDc: DailyChronicleState = {
        ...currentDc,
        todayEvents: nextEvents,
      };
      // Ensure map event actors are placed on scene when player enters
      let nextChars = worldCharactersRef.current;
      let nextScenes = latestSessionRef.current?.scenesById || scenesById;
      if (targetEv.delivery === "map") {
        const placed = ensureMapEventActorsPresent({
          event: targetEv,
          worldCharacters: nextChars,
          scenesById: nextScenes,
          currentTotalMinutes: nowMinutes,
        });
        if (placed !== nextChars) {
          const projected = projectCharacterPresenceToScenes({
            scenesById: nextScenes,
            worldCharacters: placed,
            totalMinutes: nowMinutes,
          });
          nextChars = projected.worldCharacters;
          nextScenes = projected.scenesById;
          worldCharactersRef.current = nextChars;
          setWorldCharacters(nextChars);
          setScenesById(nextScenes);
        }
      }
      const nextWorldState: WorldState = {
        ...worldStateRef.current,
        dailyChronicle: nextDc,
      };
      worldStateRef.current = nextWorldState;
      setWorldState(nextWorldState);
      persistCurrentSession({
        worldState: nextWorldState,
        worldCharacters: nextChars,
        scenesById: nextScenes,
      });
      return nextEvents.find((e) => e.id === eventId) || null;
    },
    [persistCurrentSession, scenesById],
  );

  const planDailyChronicleDay = useCallback(
    async (options?: {
      force?: boolean;
      dayNumberOverride?: number;
      sleepStartHourOverride?: number;
      mapEventCountOverride?: number;
      dayStartMinutesOverride?: number;
      nextAutoSleepOverride?: number;
      focusCharacterIdsOverride?: string[];
      narratorPreferenceOverride?: string;
      worldCharactersOverride?: Record<string, WorldCharacterState>;
      recentChaptersOverride?: DailyChronicleChapter[];
      commitToState?: boolean;
      signal?: AbortSignal;
    }) => {
      const nowMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
      const currentDc = normalizeDailyChronicleState(
        worldStateRef.current.dailyChronicle,
        nowMinutes,
      );
      const targetDay = options?.dayNumberOverride ?? currentDc.dayNumber;
      const targetMapEventCount = normalizeDailyMapEventCount(
        options?.mapEventCountOverride ?? settings.dailyMapEventCount,
      );
      if (targetMapEventCount <= 0) {
        if (options?.commitToState !== false && targetDay === currentDc.dayNumber) {
          const nextDc: DailyChronicleState = {
            ...currentDc,
            plannedForDayNumber: targetDay,
            todayEvents: [],
          };
          const nextWorldState: WorldState = {
            ...worldStateRef.current,
            dailyChronicle: nextDc,
          };
          worldStateRef.current = nextWorldState;
          setWorldState(nextWorldState);
          persistCurrentSession({ worldState: nextWorldState });
        }
        return [] as DailyWorldEvent[];
      }
      if (
        !options?.force &&
        options?.commitToState !== false &&
        currentDc.plannedForDayNumber === targetDay &&
        currentDc.todayEvents.length > 0
      ) {
        return currentDc.todayEvents;
      }

      const activeCharsMap = options?.worldCharactersOverride || worldCharactersRef.current;
      const activeScenesMap = (latestSessionRef.current?.scenesById || scenesById) as Record<
        string,
        SceneSnapshot
      >;
      const dayStart = options?.dayStartMinutesOverride ?? currentDc.dayStartedAtMinutes;
      const nextSleep = options?.nextAutoSleepOverride ?? currentDc.nextAutoSleepAtMinutes;
      const sleepStartHour =
        options?.sleepStartHourOverride ?? currentDc.sleepSchedule.sleepStartHour;
      const overlaps = computeAllCharacterAwakeOverlaps({
        worldCharacters: activeCharsMap,
        dayStartMinutes: dayStart,
        nextSleepAtMinutes: nextSleep,
      });

      const scope = sessionWork.capture();
      const seed = currentGameSeed + targetDay * 65537;
      const focusIds = options?.focusCharacterIdsOverride ?? currentDc.focusCharacterIds;
      const priority = new Set(focusIds);
      const direction = storyPreference(options?.narratorPreferenceOverride ?? currentDc.narratorPreference);
      const wakeId = latestSessionRef.current?.currentSceneId;
      const people = (Object.values(activeCharsMap) as WorldCharacterState[]).filter(c => c?.id && c?.name);
      for (const c of people) {
        if ((wakeId && c.currentSceneId === wakeId) || (c.name.length > 1 && direction.includes(c.name))) priority.add(c.id);
      }
      const charsPayload = eventPool(people, seed, priority, [], 18)
        .map((c) => {
          const profile = activeScenario?.characterProfiles?.find(
            (p) => p.id === c.profileId || p.name === c.name,
          );
          const ov = overlaps[c.id];
          return {
            id: c.id,
            name: c.name,
            homeSceneId: c.homeSceneId || null,
            homeSceneTitle: c.homeSceneId ? activeScenesMap[c.homeSceneId]?.title : undefined,
            currentSceneId: c.currentSceneId || null,
            currentSceneTitle: c.currentSceneId
              ? activeScenesMap[c.currentSceneId]?.title
              : undefined,
            settingText: composeCharacterSettingText(c, profile).slice(0, 500),
            hasMetPlayer: Boolean(c.playerContact || c.mobilityMode === "following" ||
              (worldStateRef.current.openingScenePlayed && worldStateRef.current.journey?.script.characterId === c.id)),
            relationship: c.relationship || undefined,
            moodState: c.moodState,
            moodReason: c.moodReason,
            livingCondition: c.livingCondition,
            livingHistory: c.livingHistory,
            overlapSummary: ov?.summaryLine,
            canDoorstepVisit: ov ? ov.canDoorstepVisit : true,
            canAppearInMapEvent: ov ? ov.canAppearInMapEvent : true,
            activeDuringPlayerSleep: ov ? ov.activeDuringPlayerSleep : false,
          };
        });

      const previousKey = `first-day-places:${activeScenario?.id}`;
      let avoid: string[] = [];
      if (targetDay === 1) {
        try {
          const ids = JSON.parse(localStorage.getItem(previousKey) || "[]");
          if (Array.isArray(ids)) avoid = ids.filter(id => typeof id === "string").slice(0, 4);
        } catch { /* Optional local variety hint, not a dependency of the save. */ }
      }
      const places = Object.values(activeScenesMap)
        .filter(s => s?.id && s?.title && s.imageVariants?.some(v => v.url && !v.error));
      const familiar = new Set(charsPayload.flatMap(c => [c.homeSceneId || "", c.currentSceneId || ""]));
      const scenesPayload = eventPool(places, seed ^ 0x51ac, familiar, avoid, 36)
        .map((s) => ({
          id: s.id,
          title: s.title,
          summary: String(s.narrativeText || "").slice(0, 120),
          occupantNames: (Object.values(activeCharsMap) as WorldCharacterState[])
            .filter((c) => c.currentSceneId === s.id)
            .map((c) => c.name),
        }));

      if (!charsPayload.length || !scenesPayload.length) {
        return [] as DailyWorldEvent[];
      }

      const focusNames = focusIds
        .map((id) => activeCharsMap[id]?.name)
        .filter((n): n is string => Boolean(n));
      const chaptersSource = options?.recentChaptersOverride ?? currentDc.chapters;
      const recentChapters = chaptersSource.slice(-3).map((ch) => ({
        dayNumber: ch.dayNumber,
        entries: ch.entries.map((e) => ({
          title: e.title,
          locationName: e.locationName,
          participationLabel: e.participationLabel,
          actors: e.actorNames,
          story: e.story,
        })),
      }));

      const res = await requestDailyChroniclePlanDay(
        {
          settings,
          dayNumber: targetDay,
          sleepStartHour,
          mapEventCount: targetMapEventCount,
          scenarioTitle: activeScenario?.title || "未命名世界",
          worldBrief: storyWorldBrief(activeScenario, 1100),
          dialogueStyleGuide: activeScenario?.dialogueStyleGuide?.trim() || undefined,
          playerIdentity: activeScenario?.playerIdentity || undefined,
          openingPremise:
            formatOpeningPremiseSummaryForPrompt(activeScenario?.openingSceneScript) || undefined,
          playerWakeSceneTitle:
            (latestSessionRef.current?.currentSceneId
              ? activeScenesMap[latestSessionRef.current.currentSceneId]?.title
              : undefined) || undefined,
          narratorPreference: direction,
          focusCharacterNames: focusNames,
          characters: charsPayload,
          scenes: scenesPayload,
          recentChapters,
          recentWorldRumors: (worldStateRef.current.recentWorldRumors || [])
            .slice(-6)
            .map((r) => `${r.locationName}：${r.summary}`),
        },
        options?.signal || scope.lifetime.signal,
      );
      if (!scope.isCurrent() || options?.signal?.aborted) return [];

      const stamped = stampPlannedDailyEventTimings({
        events: res.events,
        overlaps,
        dayStartMinutes: dayStart,
        nextAutoSleepAtMinutes: nextSleep,
      });

      if (options?.commitToState !== false) {
        const latestNow = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
        const latestDc = normalizeDailyChronicleState(
          worldStateRef.current.dailyChronicle,
          latestNow,
        );
        if (targetDay !== latestDc.dayNumber) return [];
        if (targetDay === 1) {
          const ids = stamped.filter(e => e.delivery === "map").map(e => e.sceneId);
          if (!ids.length) throw new Error("没有排出首日地图事件，请重新安排。");
          try { localStorage.setItem(previousKey, JSON.stringify(ids)); } catch { /* optional */ }
        }
        const nextDc: DailyChronicleState = {
          ...latestDc,
          plannedForDayNumber: targetDay,
          todayEvents: stamped,
        };
        const nextWorldState: WorldState = {
          ...worldStateRef.current,
          dailyChronicle: nextDc,
        };
        worldStateRef.current = nextWorldState;
        setWorldState(nextWorldState);
        persistCurrentSession({ worldState: nextWorldState });
      }
      return stamped;
    },
    [activeScenario, currentGameSeed, sessionWork, persistCurrentSession, scenesById, settings],
  );

  const settleDailyChronicleDay = useCallback(
    async (options?: {
      signal?: AbortSignal;
      onStreamDelta?: (accumulatedPreview: string) => void;
    }) => {
      if (!configured(settings, "text")) {
        throw new Error("尚未配置文本模型接口，本次未能生成故事书记录；可直接迎接下一天继续游玩。");
      }
      const nowMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
      const currentDc = normalizeDailyChronicleState(
        worldStateRef.current.dailyChronicle,
        nowMinutes,
      );
      const activeCharsMap = worldCharactersRef.current;
      const activeScenesMap = (latestSessionRef.current?.scenesById || scenesById) as Record<
        string,
        SceneSnapshot
      >;
      const nowClock = describeWorldTimePhase(nowMinutes);
      const result = await requestDailyChronicleSettleDay(
        {
          settings,
          dayNumber: currentDc.dayNumber,
          sleepStartHour: currentDc.sleepSchedule.sleepStartHour,
          currentClockText: `${nowClock.timeText} ${nowClock.phaseLabel}`,
          scenarioTitle: activeScenario?.title || "未命名世界",
          worldBrief: storyWorldBrief(activeScenario, 900),
          playerIdentity: activeScenario?.playerIdentity || undefined,
          dialogueStyleGuide: activeScenario?.dialogueStyleGuide,
          narratorPreference: currentDc.narratorPreference,
          ...buildNightlyStoryContext(currentDc, activeCharsMap, activeScenesMap, activeScenario?.characterProfiles,
            deriveTextContextBudget(settings).modelInputTokenLimit, normalizeStatusPanel(activeScenario)),
        },
        options,
      );

      const cycleLabel = `第 ${currentDc.dayNumber} 天 · ${formatAwakeWindowLabel(currentDc.sleepSchedule.sleepStartHour)}`;
      const chapter: DailyChronicleChapter = {
        dayNumber: currentDc.dayNumber,
        cycleLabel,
        entries: result.entries,
        evolutions: result.evolutions,
        focusNextDayIds: [],
        focusNextDayNames: [],
        narratorPreferenceUsed: currentDc.narratorPreference,
        settledAtMinutes: nowMinutes,
      };
      return chapter;
    },
    [activeScenario, scenesById, settings],
  );

  const completeDailySleepAndWake = useCallback(
    async (params: {
      chapter?: DailyChronicleChapter | null;
      skipNextDayEvents?: boolean;
      nextSleepStartHour: number;
      focusCharacterIds: string[];
      narratorPreference: string;
      signal?: AbortSignal;
    }) => {
      const nowMinutes = normalizeWorldRuntime(worldStateRef.current.runtime).totalMinutes;
      const currentDc = normalizeDailyChronicleState(
        worldStateRef.current.dailyChronicle,
        nowMinutes,
      );
      const scope = sessionWork.capture();
      const ensureCurrentNight = () => {
        const live = worldStateRef.current;
        if (!scope.isCurrent() || params.signal?.aborted ||
            normalizeWorldRuntime(live.runtime).totalMinutes !== nowMinutes ||
            (live.dailyChronicle?.dayNumber ?? 1) !== currentDc.dayNumber ||
            (params.chapter && params.chapter.dayNumber !== currentDc.dayNumber)) {
          throw new DOMException("当前旅程或日期已改变，已取消本次过夜。", "AbortError");
        }
      };
      ensureCurrentNight();
      const safeSleepStart = ((Math.floor(params.nextSleepStartHour) % 24) + 24) % 24;
      const sleepAdv = computeSleepSettlementAdvance(nowMinutes, safeSleepStart);
      const nextDayNumber = currentDc.dayNumber + 1;

      // 1) Apply living character evolutions when nightly settlement succeeded; skip cleanly when skipped/offline
      const wakeMinutes = nowMinutes + sleepAdv.deltaMinutes;
      const sourceCharacters = worldCharactersRef.current;
      const evolve = (worldCharacters: Record<string, WorldCharacterState>) => params.chapter
        ? applyDailyEvolutionsToCharacters({
            worldCharacters, evolutions: params.chapter.evolutions, dayNumber: currentDc.dayNumber, wakeMinutes,
            todaySpeakerIds: currentDc.todaySpeakerIds, statusPanel: normalizeStatusPanel(activeScenario),
          })
        : worldCharacters;
      const evolvedCharacters = evolve(sourceCharacters);
      let updatedChapters = currentDc.chapters;
      if (params.chapter) {
        // 2) Record focus choices onto the settled chapter
        const focusNames = params.focusCharacterIds
          .map((id) => evolvedCharacters[id]?.name)
          .filter((n): n is string => Boolean(n));
        const finalizedChapter: DailyChronicleChapter = {
          ...params.chapter,
          focusNextDayIds: params.focusCharacterIds.slice(0, 6),
          focusNextDayNames: focusNames,
          narratorPreferenceUsed: params.chapter.narratorPreferenceUsed,
        };
        updatedChapters = [
          ...currentDc.chapters.filter((c) => c.dayNumber !== finalizedChapter.dayNumber),
          finalizedChapter,
        ].slice(-30);
      }

      // 3) Advance world clock through the 8-hour sleep window — player wakes IN PLACE!
      const projectWake = (characters: Record<string, WorldCharacterState>) =>
        advanceCharactersAfterClockChange(nowMinutes, wakeMinutes, [], undefined, undefined, characters);
      let charSettlement = projectWake(evolvedCharacters);

      // 4) Plan tomorrow's living events when text API is configured, nightly settled, and daily map events enabled
      let nextDayEvents: DailyWorldEvent[] = [];
      let plannedForDayNumber = 0;
      const nextDayMapEventCount = normalizeDailyMapEventCount(settings.dailyMapEventCount);
      // An explicit skip is final for this morning: don't silently start another paid
      // request in GameScreen's auto-plan effect. Manual replanning still works.
      if (params.skipNextDayEvents || nextDayMapEventCount <= 0) {
        plannedForDayNumber = nextDayNumber;
      } else if (params.chapter && configured(settings, "text")) {
        nextDayEvents = await planDailyChronicleDay({
          force: true,
          dayNumberOverride: nextDayNumber,
          sleepStartHourOverride: safeSleepStart,
          mapEventCountOverride: nextDayMapEventCount,
          dayStartMinutesOverride: wakeMinutes,
          nextAutoSleepOverride: sleepAdv.nextAutoSleepAtMinutes,
          focusCharacterIdsOverride: params.focusCharacterIds,
          narratorPreferenceOverride: params.narratorPreference,
          worldCharactersOverride: charSettlement.worldCharacters,
          recentChaptersOverride: updatedChapters,
          commitToState: false,
          signal: params.signal,
        });
        ensureCurrentNight();
        if (!nextDayEvents.length) throw new Error("没有生成明日事件，请重试或跳过。");
        plannedForDayNumber = nextDayNumber;
      }

      // A close, reload, abort or concurrent wake invalidates the entire draft. Rebase on
      // any local character changes made while the next day's events were pending.
      ensureCurrentNight();
      if (sourceCharacters !== worldCharactersRef.current) {
        charSettlement = projectWake(evolve(worldCharactersRef.current));
      }
      const runtimeSettled = settleWorldRuntimeAction(worldStateRef.current, {
        kind: "interaction", minutes: sleepAdv.deltaMinutes, energyCost: 0,
      });
      const nextDc: DailyChronicleState = {
        dayNumber: nextDayNumber,
        sleepSchedule: {
          sleepStartHour: safeSleepStart,
          configured: true,
        },
        dayStartedAtMinutes: wakeMinutes,
        nextAutoSleepAtMinutes: sleepAdv.nextAutoSleepAtMinutes,
        plannedForDayNumber,
        todayEvents: nextDayEvents,
        todayCasualTalks: [],
        focusCharacterIds: params.focusCharacterIds.slice(0, 6),
        narratorPreference: storyPreference(params.narratorPreference),
        chapters: updatedChapters,
        pendingAutoSleep: false,
      };

      const nextWorldState: WorldState = {
        ...runtimeSettled.worldState,
        dailyChronicle: nextDc,
      };
      worldCharactersRef.current = charSettlement.worldCharacters;
      setWorldCharacters(charSettlement.worldCharacters);
      setScenesById(charSettlement.scenesById);
      worldStateRef.current = nextWorldState;
      setWorldState(nextWorldState);

      const wakeClock = describeWorldTimePhase(wakeMinutes);
      const wakeFeedback = `第 ${nextDayNumber} 天 · ${wakeClock.timeText} ${wakeClock.phaseLabel}，你在原地醒来。${
        nextDayEvents.some((event) => event.delivery === "map" && event.status === "active")
          ? "大地图上亮起了新的动静。"
          : ""
      }`;
      setChoiceFeedback(wakeFeedback);
      persistCurrentSession({
        worldState: nextWorldState,
        worldCharacters: charSettlement.worldCharacters,
        scenesById: charSettlement.scenesById,
        choiceFeedback: wakeFeedback,
      });

      return {
        nextDayNumber,
        wakeMinutes,
        nextDayEvents,
      };
    },
    [
      activeScenario,
      advanceCharactersAfterClockChange,
      persistCurrentSession,
      planDailyChronicleDay,
      sessionWork,
      settings,
    ],
  );

  const retryInitialScene = useCallback(async () => {
    if (!lastInitialAction) return;
    await handleAction(lastInitialAction.action, true, lastInitialAction.scenario);
  }, [handleAction, lastInitialAction]);
  return {
    gameState,
    reviewDesk, startResidentDesign,
    currentScene,
    currentSegmentIndex,
    setCurrentSegmentIndex,
    inputValue,
    setInputValue,
    isGenerating,
    generationPhase,
    backgroundTasks,
    addBackgroundTask,
    updateBackgroundTask,
    focusBackgroundTask,
    dismissBackgroundTask,
    isImageRefreshing,
    sceneGenerationError,
    imageRefreshError:
      imageRefreshError?.sceneId === currentSceneId ? imageRefreshError.message : null,
    choiceFeedback,
    setChoiceFeedback,
    storyLog,
    sceneHistory,
    sceneMapNodes,
    sceneMapEdges,
    scenesById,
    sceneOrder,
    currentPageIndex,
    setCurrentPageIndex,
    currentSceneId,
    logOpen,
    setLogOpen,
    sceneMapOpen,
    setSceneMapOpen,
    actionPanelOpen,
    setActionPanelOpen,
    currentImageUrl,
    activeImageId: currentScene?.activeImageId,
    activeWorldSaveId,
    activeWorldSaveName,
    lastWorldSavedAt,
    worldSaveStatus: snapshotFailed && worldSaveStatus.state === "idle"
      ? { state: "error" as const, message: "无法暂存当前进度。刷新前请先保存游戏。" }
      : worldSaveStatus,
    activeScenario,
    statusValues,
    statusLog,
    worldCharacters,
    worldState,
    mergeLiveWorldEvents,
    setLiveWorldEventStatus,
    markOpeningScenePlayed,
    pendingQuestOffer,
    acceptPendingQuestOffer,
    rejectPendingQuestOffer,
    eventBoard,
    worldExtensions,
    updateWorldExtensions,
    runtimeEventPerformanceCue,
    startRuntimeEventMine,
    consumeRuntimeEventPerformanceCue,
    recentSceneMovements,
    dismissSceneMovement,
    ambientWorldPulse,
    dismissAmbientWorldPulse,
    evaluateAndCommitStorytellerEncounter,
    pullNearbyWandererForWait,
    prepareStageMoveCompanions,
    updateDailyChronicleSettings,
    markDailyEventEngaged,
    planDailyChronicleDay,
    settleDailyChronicleDay,
    completeDailySleepAndWake,
    goHome,
    loadWorldSave,
    saveCurrentWorld,
    retryInitialScene,
    startOpeningScene,
    handleAction,
    createCharacterActivityPlace,
    handleOptionAction,
    handleRegionAction,
    generateCharacterStatePackageForCurrentScene,
    placeCreationCharacter,
    addDialogueHotspot,
    sendDialogueHotspotMessage,
    requestInteractionCg,
    finishDialogueHotspotInteraction,
    resolveSceneEventTurn: resolveSceneEventTurnForCurrentScene,
    playSceneTurnPerformance,
    activateHotspot,
    activateWorldCharacterHotspotState,
    commitInvitation,
    promoteWorldCharacter,
    updateWorldCharacterDossier,
    setCharacterFollowingPlayer,
    revisitScene,
    refreshSceneImage,
    refreshSceneVersion,
    setActiveImage,
    renameImageVariant,
    updateHotspot,
    deleteHotspot,
    pickUpHotspot,
    performInventoryItemAction,
    transferSharedStorageItem,
    performGameplayRuleAction,
    restAtCurrentScene,
    passWorldTime,
  };
}

function resolveSceneRuntimeRegionId(
  sceneId: string | null | undefined,
  sceneMapNodes: SceneMapNode[],
  scenesById: Record<string, SceneSnapshot>,
  scenario: Scenario | null | undefined,
  fallbackSceneId?: string | null,
) {
  const directNode = sceneMapNodes.find((node) => node.sceneId === sceneId);
  if (directNode?.regionId) return directNode.regionId;
  const scene = sceneId ? scenesById[sceneId] : null;
  const flagRegionId = String(scene?.state?.flags?.presetRegionId || "").trim();
  if (flagRegionId) return flagRegionId;
  const presetRegionId = scenario?.presetLocations?.find(
    (location) => location.name === scene?.title || location.id === scene?.locationKey,
  )?.regionId;
  if (presetRegionId) return presetRegionId;
  if (fallbackSceneId && fallbackSceneId !== sceneId) {
    const fallbackNode = sceneMapNodes.find((node) => node.sceneId === fallbackSceneId);
    if (fallbackNode?.regionId) return fallbackNode.regionId;
  }
  return scenario?.mapRegions?.[0]?.id || "region_start";
}
