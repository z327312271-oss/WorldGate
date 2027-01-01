import { AutoOptionsToggle } from "./AutoOptionsToggle";
import { CreationReviews } from "./CreationReviews";
import { PlayManual } from "./PlayGuide";
import { FirstTimePlayGuide as PlayHint } from "./gameScreen/FirstTimePlayGuide";
import { StoryPreferenceButton } from "./StoryPreferenceButton";
import { configured, storyModelLabel } from "../lib/modelConnection";
import { displayCharacters, displayScenePatches, gameplayBasePortrait } from "../lib/displayRepairs";
import { characterEncounterTurns, unansweredOpening } from "../lib/dialogueActions";
import { LassoPreview, RegionTools } from "./gameScreen/RegionSelectionLayer";
import { ScreenView } from "./ScreenView";
import { SceneReplyComposer, DialogueComposer } from "./gameScreen/ReplyComposers";
import { panoramaRequestUrl, releasePanorama } from "../lib/panoramaDisplay";
import { buildSceneMapIndex } from "./gameScreen/sceneMapIndex";
import { buildSceneMapGraph, navigationTargetLabel } from "./gameScreen/sceneMapGraph";
import { invitationHistory } from "../../shared/characterInvitation";
import { useInvitationStage } from "./gameScreen/useInvitationStage";
import { useStorytellerStage } from "./gameScreen/useStorytellerStage";
import {
  formatProactiveGreetingInterval,
  normalizeProactiveGreetingFrequency,
  normalizeProactiveGreetingInterval,
  type ProactiveGreetingInterval,
} from "../../shared/worldStoryteller";
import { ProactiveGreetingIntervalControl } from "./ProactiveGreetingIntervalControl";
import {
  DailyChronicleModal,
  type DailyChronicleAtlasProps,
  type DailyChronicleModalMode,
} from "./gameScreen/DailyChronicleModal";
import {
  eventForSpeakers,
  formatSleepWindowLabel,
  normalizeDailyChronicleState,
  normalizeDailyMapEventCount,
  type DailyWorldEvent,
} from "../../shared/dailyChronicle";
import {
  buildDailyMapLiveEvents,
  findDailyEventForScene,
  parseDailyEventOpeningToBeats,
} from "../lib/dailyChronicleRuntime";
import { useSceneEventObjects } from "./gameScreen/useSceneEventObjects";
import { useHotspotEditing } from "./gameScreen/useHotspotEditing";
import { useHotspotFeedback } from "./gameScreen/useHotspotFeedback";
import { useRuntimeEventCueEffects } from "./gameScreen/useRuntimeEventCueEffects";
import { useRuntimeEventCueState } from "./gameScreen/useRuntimeEventCueState";
import { useSceneEventReply } from "./gameScreen/useSceneEventReply";
import { resolveEffectiveCharacterMood } from "../../shared/eraConsequences";
import { dialogueCharTarget, dialogueMinimum, DIALOGUE_STYLES, GROUP_ADDRESSEE_ID, MAX_DIALOGUE_CHARS, normalizeDialogueStyle } from "../../shared/dialogueLength";
import { DialogueStyleControl } from "./DialogueStyleControl";
import {
  resolveSceneEventGeneratingPlaceholder,
  resolveSceneEventThinkingLabel,
  useSceneEventReplyState,
} from "./gameScreen/useSceneEventReplyState";
import {
  findPendingHeadpatForActor,
  mergeRestoredPendingHeadpats,
  partitionPendingHeadpatsForParticipants,
  prunePendingHeadpatsForPresentCharacters,
  recordPendingHeadpat,
  removePendingHeadpat,
  type PendingHeadpatEntry,
} from "./gameScreen/headpatContext";
import { StageHeadpatOverlay, type HeadpatBurst } from "./gameScreen/StageHeadpatOverlay";
import { createHeadpatReactions, HEADPAT_REPLY_CHANCE, headpatTarget, supportsHeadpatReply } from "./gameScreen/headpatReply";
import { useSceneEventPlayback } from "./gameScreen/useSceneEventPlayback";
import { StageActorMotionWrap } from "./gameScreen/StageActorMotionWrap";
import { QuickCharacterCreatorDrawer } from "./gameScreen/QuickCharacterCreatorDrawer";
import { useProactiveEncounter } from "./gameScreen/useProactiveEncounter";
import { useDialogueFocusState } from "./gameScreen/useDialogueFocusState";
import { useDialogueBubbleActions } from "./gameScreen/useDialogueBubbleActions";
import { useDialogueInputState } from "./gameScreen/useDialogueInputState";
import { PortraitGroupControls, PortraitHeightControl } from "./gameScreen/PortraitGroupControls";
import { defaultPortraitGroup, layoutPortraitGroup, PORTRAIT_ASPECT, PORTRAIT_VISIBLE, withPortraitGroup } from "./gameScreen/portraitGroup";
import { useFocusPanelPreferences } from "./gameScreen/useFocusPanelPreferences";
import { useRuntimeRegionSubmission } from "./gameScreen/useRuntimeRegionSubmission";
import { useRuntimeRegionTargets } from "./gameScreen/useRuntimeRegionTargets";
import { useRuntimeRegionOptions } from "./gameScreen/useRuntimeRegionOptions";
import { useRegionIntent } from "./gameScreen/useRegionIntent";
import { useRegionSelectionActions } from "./gameScreen/useRegionSelectionActions";
import { useRegionSelectionState } from "./gameScreen/useRegionSelectionState";
import { useHotspotPointerHandlers } from "./gameScreen/useHotspotPointerHandlers";
import { useHotspotPointerState } from "./gameScreen/useHotspotPointerState";
import { useDefaultHotspotExpansion } from "./gameScreen/useDefaultHotspotExpansion";
import { useSceneEntryCamera } from "./gameScreen/useSceneEntryCamera";
import { PanoramaLayer } from "./gameScreen/panoramaView";
import { useSceneTransitionAnimation } from "./gameScreen/useSceneTransitionAnimation";
import { usePanoramaCameraCues } from "./gameScreen/usePanoramaCameraCues";
import { useSceneTransitionActions } from "./gameScreen/useSceneTransitionActions";
import { useSceneCameraTransitionState } from "./gameScreen/useSceneCameraTransitionState";
import { usePanoramaVisualCallbacks } from "./gameScreen/usePanoramaVisualCallbacks";
import { useSceneVisualReadyFallback } from "./gameScreen/useSceneVisualReadyFallback";
import { useSceneDisplayComposition } from "./gameScreen/useSceneDisplayComposition";
import { useSceneDisplayState } from "./gameScreen/useSceneDisplayState";
import { useSceneMapControls } from "./gameScreen/useSceneMapControls";
import { useSceneMapScopeSync } from "./gameScreen/useSceneMapScopeSync";
import { useSceneMapRegionSelection } from "./gameScreen/useSceneMapRegionSelection";
import { useSceneMapSpaceSelection } from "./gameScreen/useSceneMapSpaceSelection";
import { useSceneMapPreferences } from "./gameScreen/useSceneMapPreferences";
import { useSceneMapState } from "./gameScreen/useSceneMapState";
import { useFocusVisualProbeState } from "./gameScreen/useFocusVisualProbeState";
import { usePortraitStageSettings } from "./gameScreen/usePortraitStageSettings";
import { usePortraitLibraryDrafts } from "./gameScreen/usePortraitLibraryDrafts";
import { useInteractionVisualActions } from "./gameScreen/useInteractionVisualActions";
import { useInteractionVisualDrafts } from "./gameScreen/useInteractionVisualDrafts";
import { useSceneImageVersionActions } from "./gameScreen/useSceneImageVersionActions";
import { useSceneImageVersionState } from "./gameScreen/useSceneImageVersionState";
import { useCharacterSceneLighting } from "./gameScreen/useCharacterSceneLighting";
import { useCharacterLayerState } from "./gameScreen/useCharacterLayerState";
import { useSceneCharacterVisibility } from "./gameScreen/useSceneCharacterVisibility";
import { useSceneViewModeState } from "./gameScreen/useSceneViewModeState";
import { useCharacterDossierActions } from "./gameScreen/useCharacterDossierActions";
import { useCharacterDossierDrafts } from "./gameScreen/useCharacterDossierDrafts";
import { useCharacterDossierSelection } from "./gameScreen/useCharacterDossierSelection";
import { useCharacterDossierSelectionState } from "./gameScreen/useCharacterDossierSelectionState";
import { useBackgroundTaskPanel } from "./gameScreen/useBackgroundTaskPanel";
import { useRestTransition } from "./gameScreen/useRestTransition";
import { useInventoryPanelSelection } from "./gameScreen/useInventoryPanelSelection";
import { useWorldPanelState } from "./gameScreen/useWorldPanelState";
import { useHudLayoutControls } from "./gameScreen/useHudLayoutControls";
import { useHudCollapsePersistence } from "./gameScreen/useHudCollapsePersistence";
import { useHudLayoutState } from "./gameScreen/useHudLayoutState";
import { useReadingPanelScroll } from "./gameScreen/useReadingPanelScroll";
import { useCompactViewport } from "./gameScreen/useCompactViewport";
import { useReadingPanelState } from "./gameScreen/useReadingPanelState";
import { useImageResolutionProbe } from "./gameScreen/useImageResolutionProbe";
import { useCharacterCapacityPreview } from "./gameScreen/useCharacterCapacityPreview";
import { useWorldShare } from "./gameScreen/useWorldShare";
import {
  lazy,
  memo,
  Suspense,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type Dispatch,
  type PointerEvent,
  type ReactNode,
  type SetStateAction,
  type WheelEvent,
} from "react";
import * as THREE from "three";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bed,
  ChevronLeft,
  ChevronRight,
  Check,
  Clock3,
  Compass,
  Code2,
  Coins,
  Crop,
  DoorOpen,
  Eye,
  EyeOff,
  Home,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  LocateFixed,
  LogOut,
  Map,
  Maximize2,
  Menu,
  MessageCircle,
  Minimize2,
  Moon,
  MoreHorizontal,
  Move,
  Package,
  Pencil,
  Plus,
  RefreshCcw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings,
  Share2,
  Sparkles,
  ScrollText,
  Sun,
  Trash2,
  Undo2,
  Upload,
  UserRound,
  Users,
  WandSparkles,
  X,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { PanoramaViewer } from "./PanoramaViewer";
import { SceneMarkers, MarkerTag, findPreparedCharacterFacePosition, type SceneMarkerCache, type MarkerTagKind, type SceneMarkerCharacter } from "./gameScreen/SceneMarkers";
import { CharacterActivityPlaceComposer } from "./CharacterActivityPlaceComposer";
import { CharacterDossierComposer } from "./CharacterDossierComposer";
import { DialogueCharacterPortrait, resolveDialogueAnimation } from "./DialogueCharacterPortrait";
import { WorldExportModal } from "./WorldExportModal";
import type {
  PanoramaCameraCue,
  PanoramaPosition,
  PanoramaProjection,
  PanoramaVisualReadyState,
  PanoramaViewState,
} from "./PanoramaViewer";
import type {
  CameraMotionMode,
  GameSettings,
} from "../config/defaultSettings";
import type {
  GenerationPhase,
  PendingQuestOffer,
  SceneActionResult,
} from "../hooks/useSceneSession";
import { actionIconMap } from "../lib/actionIcons";
import {
  fetchLiveWorldEvents,
  type ProactiveCharacterGreeting,
  generateCharacterDesignImage,
  generateBreachVisualOverride,
  generateCharacterStatePackage as requestCharacterStatePackage,
  generateCharacterPortraitVariants,
  persistClientImage,
  planCharacterPortraitVariants,
  planRegionInteractionHotspot,
  testImageResolution,
  writeWorldSave,
  type ImageResolutionProbeResult,
} from "../lib/api";
import { estimateTextTokens } from "../lib/contextBudget";
import { getEquivalentImageIds } from "../../shared/characterPatchFreshness";
import { compatibleScenePatchPreview } from "../lib/characterSceneConflicts";
import {
  compactEventBoardForContextBudget,
} from "../lib/eventBoard";
import {
  formatStatusValue,
  normalizeStatusPanel,
  statusPanelGroupDescriptions,
  statusPanelGroupLabels,
  statusPanelGroupOrder,
} from "../lib/statusPanel";
import {
  REGION_SPACE_NODE_PREFIX,
} from "../lib/mapRegionGraph";
import {
  getRuntimeRegionFallbackWorldPosition,
  isRuntimeRegionBoundaryScene,
} from "../lib/runtimeRegionPlan";
import { playUiSound } from "../lib/uiFeedback";
import {
  createBreachExtensionRequest,
  findIllustratedMapTileForScene,
  getAvailableAdjacentMapTargets,
  ROOT_MAP_SPACE_ID,
  type AvailableMapGridTarget,
} from "../lib/worldExtensions";
import {
  describePasserbyCardStatus,
  getCharacterActiveRoutineStatus,
} from "../lib/characterMovement";
import {
  createWorldCharacterId,
  filterPortraitVariantsForSelectedReference,
  findWorldCharacterEntryForHotspot,
  getHotspotWorldCharacterId,
  getScenarioCharacterReferenceCalmPortrait,
  getSelectedScenarioCharacterReference,
  getWorldCharacterHeightScale,
  isLikelyBrokenCutoutMeta,
  isStaleOrBrokenFollowPortrait,
  normalizeWorldCharacterHeightCm,
  normalizeWorldCharacterStateLabel,
  worldCharacterAllowsHotspot,
  isFollowingPlayer,
  WITNESS_MEMORY_MARK,
  appendWitnessMemory,
} from "../lib/worldCharacters";
import {
  buildScenarioProfileFromCharacterDossier,
  composeCharacterAppearanceText,
  composeCharacterSettingText,
  getActiveCharacterPortraitVariant,
  getCharacterAvatarImage,
  getCharacterKeyForHotspot,
  getCharacterMobilityMode,
  getCharacterReferenceDisplayImage,
  getSelectedCharacterArtReference,
  getSelectedCharacterPortraitVariants,
  mergeSceneEventPortraitState,
  migrateCharacterDossierFromRuntimeSources,
  normalizeActivityLocations,
  normalizeCharacterArtProfile,
  resolveSceneEventParticipantPortraitStates,
} from "../lib/characterDossiers";
import { generateCharacterPortraitLibrary } from "../services/characterPortraitLibraryService";
import {
  CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET,
  CHARACTER_PORTRAIT_LIBRARY_TARGET_OPTIONS,
  buildCharacterPortraitWorldContext,
  normalizeCharacterPortraitMood,
  normalizeCharacterPortraitLibraryTarget,
} from "../../shared/characterPortraitLibrary";
import {
  buildOpeningSceneBeats,
  normalizeOpeningSceneScript,
  resolveOpeningSpeakerCandidate,
  type ScenarioOpeningSceneScript,
} from "../../shared/worldOpening";
import { buildScenePresenceSummary } from "../lib/scenePresence";
import {
  getHotspotBoundsWorldPosition,
  getPanoramaCharacterFootprintScale,
  getPanoramaCharacterReferenceHeightPx,
  getPanoramaOverlayBillboardScale,
  isAnchoredCharacterSceneHotspot,
} from "../lib/hotspotAnchors";
import { getHotspotPickupAvailability } from "../lib/pickup";
import { applyWorldUpdates, WORLD_MONEY_ITEM_ID } from "../lib/worldState";
import {
  computeNextEraPhaseAdvance,
  computeSleepUntilMorningAdvance,
  DEFAULT_INTERACTION_MINUTES,
  describeWorldTimePhase,
  formatWorldClock,
  formatWorldDuration,
  normalizeWorldRuntime,
  WORLD_ENERGY_ENABLED,
} from "../lib/worldRuntime";
import {
  evaluateGameplayRule,
  type GameplayRuleSettlement,
} from "../lib/gameplayRules";
import { evaluateNavigationGate } from "../lib/navigationGate";
import {
  getEffectivePlayerStatusValues,
  getScenarioGameplayCatalog,
  hydrateWorldStateGameplay,
} from "../lib/gameplayItems";
import {
  type SceneLayerKind,
  deduplicateCharacterHotspots,
  getHotspotDisplayLabel,
  getHotspotUiLabel,
  getHotspotLayerKind,
  getHotspotPresentation,
  getLatestCharacterPackageId,
  hotspotMatchesActiveImage,
  imageBelongsToCurrentScene,
  isArchivedCharacterPackageHotspot,
  isPlayerVisibleHotspot,
  linkedPatchIsHidden,
  recoverMissingMapNavigationHotspots,
  sceneLayerLabels,
} from "./gameScreen/hotspots";
import {
  dialogueBubbleSideOptions,
  getDialogueBubblePlacement,
  getDialogueBubbleSettings,
  getDialogueTailClipPath,
  getDialogueTailInnerStyle,
  getDialogueTailWrapperClass,
} from "./gameScreen/dialogueBubble";
import { IllustratedRegionMapView } from "./gameScreen/IllustratedRegionMapView";
import { LayeredIllustratedMapView } from "./gameScreen/LayeredIllustratedMapView";
import { extractScenarioRegionLightModes } from "../lib/mapDayNightLighting";
import {
  computePortraitDayNightFilter,
  evaluatePanoramaCelestial,
  resolveSceneLightMode,
  shouldSoftenBakedShadows,
  type PanoramaLightingRuntimeStatus,
} from "../lib/panoramaDayNightLighting";
import {
  computeMidChatParticipantSync,
  hasStreamedTimePassMarker,
  type LiveStreamPendingTail,
} from "../lib/multiCharacterDialogue";
import { SceneFxProbe } from "./gameScreen/SceneFxProbe";
import { BackgroundTaskDock } from "./gameScreen/BackgroundTaskDock";
import { OpeningPerformanceGate } from "./gameScreen/OpeningPerformanceGate";
import {
  buildSceneEventPlayerHistoryText,
  buildSelectedInventoryNarration,
  createUiBackgroundTaskId,
  formatInventorySummary,
  formatWorldMoney,
  getWorldMoneyName,
  stripSceneEventPlayerWrapper,
} from "./gameScreen/uiPresentation";
import type {
  ActionOption,
  BackgroundGenerationTask,
  CharacterStateCandidatePlan,
  CharacterStatePackageResult,
  HistoryEntry,
  Scenario,
  ScenarioCharacterProfile,
  ScenarioCharacterPortraitVariant,
  ScenarioCharacterReferenceImage,
  SceneMapEdge,
  SceneHotspot,
  SceneImageVariant,
  SceneSnapshot,
  SceneEventBeat,
  SceneEventParticipant,
  SceneEventPerformance,
  SceneEventStageDirection,
  SceneEventStageDistance,
  SceneEventStageMotion,
  RuntimeEventPerformanceCue,
  DirectedEventTurnResult,
  StatusPanelItem,
  StatusPanelLogEntry,
  StatusPanelValue,
  StatusPanelValues,
  WorldSaveData,
  WorldCharacterState,
  WorldExtensions,
  WorldState,
  WorldInventoryItem,
  WorldObjectVisualOverride,
  WorldCharacterArtReference,
  DialogueBubbleSettings,
  DialogueBubbleSide,
  DialogueHotspotPayload,
  DialogueTurn,
  ActiveDirectedEvent,
  DirectorEventBoard,
  RegionActionPayload,
  RegionSelection,
  MapPortalDirection,
  RuntimeRegionMapPlacement,
  VisualGenerationMode,
  WorldExtensionKind,
  LiveWorldEvent,
} from "../types/game";
import { masterImageUrl } from "../lib/masterImageUrl";

import { normalizeMapLocationKey } from "./gameScreen/mapHelpers";
import { HudCollapseState, isCompactViewport, loadHudCollapseState, saveHudCollapseState, HudPanelId, HudPanelLayout, HudLayoutState, HudResizeHandle, HUD_RESIZE_HANDLES, readStoredHudLayout, saveStoredHudLayout, getHudFrameBounds, clampNumber, clampHudLayout, getDefaultHudLayout, layoutIsSame, resizeHudLayout, getHudPointerPosition } from "./gameScreen/hudLayout";
import { FocusPanelSettings, SceneEventObjectLayout, EVENT_ACTOR_SCALE_MIN, EVENT_ACTOR_SCALE_MAX, EVENT_FLOOR_Y_MIN, EVENT_FLOOR_Y_MAX, EVENT_OBJECT_SCALE_MIN, EVENT_OBJECT_SCALE_MAX, DEFAULT_FOCUS_PANEL_SETTINGS, normalizeFocusPanelSettings, readStoredFocusPanelSettings, readStoredSceneEventObjectLayout, saveStoredSceneEventObjectLayout, saveStoredFocusPanelSettings } from "./gameScreen/focusPanelSettings";
import { SceneViewMode, SceneMapScope, SceneMapViewMode, HotspotFeedbackKind, HotspotFeedbackCue, SceneTransitionCue, SceneTransitionOrigin, sceneMapScopeLabels, loadSceneMapViewModePreference, saveSceneMapViewModePreference, SCENE_TRANSITION_SWITCH_MS, SCENE_MAP_TRANSITION_SWITCH_MS, SCENE_TRANSITION_SAFETY_MS, getStatusNumberPercent, getStatusTone } from "./gameScreen/viewPreferences";
import {
  shouldAutoSubmitObjectInteraction,
} from "../lib/objectInteractionEntry";
import { GameScreenProps } from "./gameScreen/GameScreen.types";
import { ObjectInteractionPanel } from "./gameScreen/ObjectInteractionPanel";
import { EditableHudPanel } from "./gameScreen/EditableHudPanel";
import { SceneSyncBadge, StableImageFrame } from "./gameScreen/SceneImageFrame";
import { RegionCornerWorld, getHotspotDialogueFocusPosition, getHotspotWorldPosition, normalizeYaw, degreesToRadians, radiansToDegrees, roundTo, shortestYawDelta, clampPitch, deriveWorldBounds, deriveWorldBoundsFromPoints, clampHotspotToViewport, projectHotspotScreenPosition, getHotspotScreenPlacement, screenPointToWorld, projectPanoramaPosition, sphericalToWorldVector } from "./gameScreen/panoramaGeometry";
import { SelectionRect, RegionDraft, composeVisiblePatchHotspots, normalizeRect, loadImageForCanvas, captureRegionImages, captureRegionFromViewport } from "./gameScreen/regionCapture";
import { RegionIntentMode, mapPortalDirectionOptions, regionIntentMeta, sceneGenerationModeMeta, getSceneImageVersionLabel } from "./gameScreen/regionPresentation";
import { SceneEventPortraitOption, buildDialoguePages, DialoguePageView, PortraitLibraryDraft, DossierImagePreviewTarget, getPortraitLibraryDraftText, parsePortraitLibraryDrafts, formatPortraitLibraryRequest, readImageFileAsDataUrl, getPortraitLibraryCharacterKey, defaultPortraitStageSettings, PORTRAIT_STAGE_HEIGHT_MIN, PORTRAIT_STAGE_HEIGHT_MAX, PORTRAIT_STAGE_SCALE_MIN, PORTRAIT_STAGE_SCALE_MAX, PORTRAIT_STAGE_OFFSET_X_MIN, PORTRAIT_STAGE_OFFSET_X_MAX, PORTRAIT_STAGE_OFFSET_Y_MIN, PORTRAIT_STAGE_OFFSET_Y_MAX, getPortraitStageHeightScale, getPortraitStageFitScale, normalizePortraitStageSettings, getPortraitStageSettingsCharacterKey, getPortraitStageSettingsLookupKeys, getPortraitStageSettingsForCharacterFromRecord, inferPortraitMoodFromText, characterProfileMatchKey, getCharacterProfileAliasKeys, findScenarioCharacterProfileForHotspot, getDialoguePortraitVariants, buildSceneEventPortraitOptions, getParticipantPortraitOptionVariants, resolveDialoguePortraitVariant, resolvePortraitVariantFromMoodOrId } from "./gameScreen/characterPortraits";
import { FocusHotspotVisual, getLatestObjectVisualOverride, getFocusVisualKindForHotspot, getFocusDisplayModeForKind, normalizeFocusDisplayMode, getFocusTargetName, getRuntimeCharacterProfileForHotspot, getInventoryItemVisual, worldMoneyVisualUrl, focusVisualPrewarmBatchSize, FocusVisualGenerationSource, getFocusVisualGenerationKey, hasCurrentFocusVisualPrompt, getFocusVisualBackgroundColor, isFocusVisualNavigationHotspot, canHotspotStartStageInteraction, getCharacterEvaluationTask, shouldShowHotspotPickupState, isFocusVisualCharacterTarget, isSceneEventCharacterHotspotCandidate, formatFocusVisualDuration, getFocusVisualTimings } from "./gameScreen/focusVisuals";
import { SceneEventParticipantPool, getSceneEventBeatDirection, normalizeSceneEventStageMotion, getSceneEventParticipantDistance, getSceneEventParticipantMotion, getSceneEventParticipantState, getSceneEventBeatSpeakerLabel, sceneEventBeatHasSpeakerLabel, getSceneEventParticipantSlot, getSceneEventParticipantVisualLabel, canSceneEventParticipantSpeak, mergeSceneEventParticipants, mergeSceneEventParticipantsForResult, getDefaultSceneEventObjectLayout, stripSceneEventSpeakerPrefix, buildSceneEventStageDirections, getSceneEventVisibleParticipantIds, buildSceneEventBeatsFromScriptLines, createSceneEventBeatId } from "./gameScreen/sceneEventHelpers";
import { RuntimeEventVisibleCue, cleanRuntimeEventText, getRuntimeEventLine, getRuntimeEventScriptLines, findRuntimeEventHotspotTarget, findRuntimeEventDialogueHotspot, appendRuntimeEventLineToHotspot } from "./gameScreen/runtimeEventHelpers";
import { CharacterLayerDraft, CharacterSceneLighting, defaultCharacterLayerDraft, characterLayerPoses, defaultCharacterSceneLighting, deriveCharacterSceneLighting, ThreeCharacterRuntime, updateThreeCharacterRuntime } from "./gameScreen/characterLayer";
import { CharacterLayerExperiment } from "./gameScreen/CharacterLayerExperiment";
import { PLAY_EXTRAS_ENABLED } from "../lib/playFeatures";
import { CharacterCapacityTestSample, CHARACTER_CAPACITY_PREVIEW_STORAGE_KEY, CHARACTER_CAPACITY_3840_PREVIEW_URL, readStoredCharacterCapacityPreview, ImageResolutionProbeSample, CHARACTER_LAYERING_QA_FULL_STATE_URL, CHARACTER_LAYERING_QA_CLEAN_BACKGROUND_URL, CHARACTER_CAPACITY_ACTIONS, makeCharacterCapacitySamples, loadCharacterCapacityReference } from "./gameScreen/characterCapacity";

import { FocusVisualProbe } from "./gameScreen/FocusVisualProbe";
import { CreatorLayerPanel } from "./gameScreen/CreatorLayerPanel";
import { InventoryWorldPanel } from "./gameScreen/InventoryWorldPanel";
import { InventoryItemInspect } from "./gameScreen/InventoryItemInspect";
import { BreachDrawer } from "./gameScreen/BreachDrawer";
import { StatusGroupsSection } from "./gameScreen/StatusGroupsSection";
import { ScenePresenceSection } from "./gameScreen/ScenePresenceSection";
import { WorldStateSection } from "./gameScreen/WorldStateSection";
import { BreachFunctionPanel } from "./gameScreen/BreachFunctionPanel";
const CharacterCapacityPanel = import.meta.env.DEV
  ? lazy(() => import("./gameScreen/CharacterCapacityPanel").then(m => ({ default: m.CharacterCapacityPanel })))
  : null;
// Build-time choice, stable across renders. Do not load QA storage or probes in player builds.
const useCapacityTools = import.meta.env.DEV ? useCharacterCapacityPreview : () => null;
const useResolutionTools = import.meta.env.DEV ? useImageResolutionProbe : () => null;

// Keep the outgoing canvas and its camera while the parent panel zooms away.
// Passing the destination here would rebuild a second map behind the transition.
const GameplayMap = memo(function GameplayMap({ leaving, ...props }:
  Parameters<typeof LayeredIllustratedMapView>[0] & { leaving: boolean }) {
  return <LayeredIllustratedMapView {...props} />;
}, (_, next) => next.leaving);

export function GameScreen({
  currentScene: savedScene,
  currentSegmentIndex,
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
  imageRefreshError,
  choiceFeedback,
  setChoiceFeedback,
  storyLog,
  sceneHistory,
  scenesById,
  currentSceneId,
  sceneMapNodes,
  sceneMapEdges,
  sceneMapOpen,
  setSceneMapOpen,
  logOpen,
  setLogOpen,
  actionPanelOpen,
  setActionPanelOpen,
  currentImageUrl,
  isFullscreen,
  toggleFullscreen,
  settings,
  settingsOpen,
  setSettings,
  openSettings,
  goHome,
  settingsModal,
  getLoaderTexts,
  handleAction,
  createCharacterActivityPlace,
  handleOptionAction,
  handleRegionAction,
  generateCharacterStatePackage,
  placeCreationCharacter,
  addDialogueHotspot,
  sendDialogueHotspotMessage,
  requestInteractionCg,
  finishDialogueHotspotInteraction,
  resolveSceneEventTurn,
  activateHotspot,
  activateWorldCharacterHotspotState,
  updateHotspot,
  deleteHotspot,
  revisitScene,
  refreshSceneVersion,
  setActiveImage,
  renameImageVariant,
  activeWorldSaveId,
  activeWorldSaveName,
  lastWorldSavedAt,
  worldSaveStatus,
  saveCurrentWorld,
  pickUpHotspot,
  performInventoryItemAction,
  transferSharedStorageItem,
  performGameplayRuleAction,
  restAtCurrentScene,
  passWorldTime,
  promoteWorldCharacter,
  updateWorldCharacterDossier,
  setCharacterFollowingPlayer,
  activeScenario,
  statusValues,
  statusLog,
  worldCharacters: savedCharacters,
  worldState,
  commitInvitation,
  mergeLiveWorldEvents,
  setLiveWorldEventStatus,
  markOpeningScenePlayed,
  pendingQuestOffer,
  acceptPendingQuestOffer,
  rejectPendingQuestOffer,
  worldExtensions,
  updateWorldExtensions,
  eventBoard,
  activeDirectedEvent,
  runtimeEventPerformanceCue,
  startRuntimeEventMine,
  consumeRuntimeEventPerformanceCue,
  recentSceneMovements = [],
  dismissSceneMovement,
  ambientWorldPulse = null,
  dismissAmbientWorldPulse,
  evaluateAndCommitStorytellerEncounter,
  pullNearbyWandererForWait,
  prepareStageMoveCompanions,
  updateDailyChronicleSettings,
  markDailyEventEngaged,
  planDailyChronicleDay,
  settleDailyChronicleDay,
  completeDailySleepAndWake,
  reviewDesk,
  writeCharacterDossierToScenario,
  getReusableCharacterProfiles,
  onOpenCreatorStudio,
  creatorPreviewSession = false,
  onExitCreatorPreview,
}: GameScreenProps) {
  const worldCharacters: GameScreenProps["worldCharacters"] = useMemo(() => displayCharacters(activeScenario, savedCharacters), [activeScenario, savedCharacters]);
  const currentScene: GameScreenProps["currentScene"] = useMemo(() => displayScenePatches(activeScenario, savedScene), [activeScenario, savedScene]);
  const streamPage = currentScene;
  const currentSegment =
    currentScene.segments[currentSegmentIndex] || currentScene.segments[0];
  const streamPageText =
    streamPage.narrativeText ||
    streamPage.segments?.map((segment) => segment.text).filter(Boolean).join("\n\n") ||
    "";
  const { worldShareDialogOpen, setWorldShareDialogOpen, isSharingWorld, worldShareProgress, worldShareError, setWorldShareError, worldShareNotice, setWorldShareNotice, handleShareCurrentWorld, handlePublishCurrentWorld } = useWorldShare({ currentScene, sceneHistory, saveCurrentWorld, activeScenario });



  const { characterCapacityTestEnabled, characterCapacityPanoramaQueryEnabled, characterCapacitySamples, characterCapacityRunning, setCharacterCapacityPreviewSampleId, characterCapacityPreviewCandidateId, setCharacterCapacityPreviewCandidateId, characterCapacityMessage, characterCapacityPreviewSample, startCharacterCapacityTest, startSingleCharacterLayeringQa, recutExistingCharacterLayeringQa, recutLatest3840CharacterLayeringQa, startCharacterCropAbTest, extendCharacterCapacityGroup, setCharacterCapacityVerdict } = useCapacityTools({ currentScene, activeScenario, settings, statusValues, worldCharacters }) ?? {};










  const { imageResolutionProbeSamples, imageResolutionProbeRunning, imageResolutionProbeMessage, runImageResolutionProbe, startImageResolutionProbe, repeatHighestNativeResolution } = useResolutionTools({ settings }) ?? {};



  const { worldPanelOpen, setWorldPanelOpen, questPanelFilter, setQuestPanelFilter, functionalObjectMessage, setFunctionalObjectMessage, focusedInventoryItemId, setFocusedInventoryItemId, inventoryItemInspectOpen, setInventoryItemInspectOpen, inventoryMobilePane, setInventoryMobilePane, inventoryCategoryFilter, setInventoryCategoryFilter, inventorySlotFilterId, setInventorySlotFilterId, openInventoryItemInteraction, closeInventoryItemInteraction } = useWorldPanelState({ setSceneMapOpen });


  const runtimeState = normalizeWorldRuntime(worldState.runtime);
  const worldClock = formatWorldClock(runtimeState.totalMinutes);
  const energyPercent = WORLD_ENERGY_ENABLED
    ? Math.max(0, Math.min(100, (runtimeState.energy / Math.max(1, runtimeState.maxEnergy)) * 100))
    : 0;
  const { restTransition } = useRestTransition({ runtimeState });







  const { selectedCharacterDossierId, setSelectedCharacterDossierId, dossierImagePreviewTarget, setDossierImagePreviewTarget } = useCharacterDossierSelectionState();
  const { characterComposerTargetId, setCharacterComposerTargetId, characterActivityPlaceTarget, setCharacterActivityPlaceTarget, characterReferencePromptById, setCharacterReferencePromptById, characterUploadedReferenceById, setCharacterUploadedReferenceById, characterDossierStatus, setCharacterDossierStatus, promotionDraft, setPromotionDraft } = useCharacterDossierDrafts();






  const statusPanel = useMemo(
    () => normalizeStatusPanel(activeScenario),
    [activeScenario],
  );
  const gameplayWorldState = useMemo(
    () => hydrateWorldStateGameplay(worldState, activeScenario),
    [activeScenario, worldState],
  );
  const gameplayCatalog = useMemo(
    () => getScenarioGameplayCatalog(activeScenario),
    [activeScenario],
  );
  const effectivePlayerStatus = useMemo(
    () => getEffectivePlayerStatusValues(activeScenario, gameplayWorldState, statusValues),
    [activeScenario, gameplayWorldState, statusValues],
  );
  const visibleStatusItems = useMemo(
    () =>
      statusPanel.enabled
        ? statusPanel.items.filter(
            (item) =>
              item.visible !== false &&
              statusPanelGroupOrder.includes(item.group || "player"),
          )
        : [],
    [statusPanel],
  );
  const characterStatusItems = useMemo(
    () => visibleStatusItems.filter((item) => (item.group || "player") === "character"),
    [visibleStatusItems],
  );
  const dockStatusItems = useMemo(
    () => visibleStatusItems.filter((item) => (item.group || "player") !== "character"),
    [visibleStatusItems],
  );
  const statusGroups = useMemo(
    () =>
      statusPanelGroupOrder
        .map((group) => ({
          group,
          label: statusPanelGroupLabels[group],
          description: statusPanelGroupDescriptions[group],
          items: dockStatusItems.filter((item) => (item.group || "player") === group),
        }))
        .filter((group) => group.items.length > 0),
    [dockStatusItems],
  );
  const { sortedBackgroundTasks, backgroundTaskDockOpen, setBackgroundTaskDockOpen, backgroundTaskStats } = useBackgroundTaskPanel({ backgroundTasks, creatorPreviewSession });




  const deriveCharacterActivitySnippet = useCallback(
    (
      ch: WorldCharacterState,
      profile: Scenario["characterProfiles"] extends Array<infer T> | undefined ? T | undefined : undefined,
      sceneSnapshot: SceneSnapshot | undefined,
    ): string | undefined => {
      if (isFollowingPlayer(ch)) return "与你同行";
      const totalMinutes = normalizeWorldRuntime(worldState.runtime).totalMinutes;
      const routineStatus = getCharacterActiveRoutineStatus(ch, totalMinutes, scenesById);
      if (routineStatus.isInTransit && routineStatus.destinationName) {
        return routineStatus.movementReason === "sleep"
          ? `正回${routineStatus.destinationName}休息`
          : `正往「${routineStatus.destinationName}」走去`;
      }
      if (routineStatus.isSleepingTime) {
        return "正在休息";
      }
      if (routineStatus.activeJob?.atWorkplace && routineStatus.activeJob.activity) {
        return routineStatus.activeJob.activity.slice(0, 26);
      }
      const clean = (raw: unknown) => {
        const rawText = String(raw || "").trim();
        if (!rawText) return "";
        // 严禁把「互动 某某」「查看 某某」这类原始热点标签直接漏进人物此刻动态文案里。
        const strippedVerb = rawText
          .replace(/^(互动|查看|对话|交谈|联系|前往|观察|检查)\s*[:：·\-]?\s*/, "")
          .trim();
        if (!strippedVerb || strippedVerb === ch.name) return "";
        const normalized = normalizeWorldCharacterStateLabel(strippedVerb, ch.name);
        if (
          !normalized ||
          normalized === ch.name ||
          normalized === "在场" ||
          normalized === "人物" ||
          /^(互动|查看|对话|交谈|联系)\s*/.test(normalized)
        ) {
          return "";
        }
        return normalized.slice(0, 26);
      };
      const direct = clean(ch.currentStateLabel);
      if (direct) return direct;
      if (
        routineStatus.activeGravity &&
        ch.currentSceneId &&
        routineStatus.activeGravity.sceneId === ch.currentSceneId &&
        routineStatus.activeGravity.activity
      ) {
        return routineStatus.activeGravity.activity.slice(0, 26);
      }
      if (ch.schedule?.actions?.length) {
        const matchedAction =
          ch.schedule.actions.find((a) => ch.currentStateId && a.stateId === ch.currentStateId) ||
          ch.schedule.actions.find((a) => ch.currentSceneId && a.sceneId === ch.currentSceneId);
        const fromSchedule = clean(matchedAction?.stateLabel);
        if (fromSchedule) return fromSchedule;
      }
      if (profile?.coreSchedule?.length) {
        const totalMinutes = normalizeWorldRuntime(worldState.runtime).totalMinutes;
        const minuteOfDay = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
        const presetLocId = String(sceneSnapshot?.state?.flags?.presetLocationId || ch.currentLocationKey || "");
        const matchedCore = profile.coreSchedule.find((entry) => {
          const inWindow =
            entry.startMinute <= entry.endMinute
              ? minuteOfDay >= entry.startMinute && minuteOfDay < entry.endMinute
              : minuteOfDay >= entry.startMinute || minuteOfDay < entry.endMinute;
          return inWindow && (!presetLocId || entry.locationId === presetLocId);
        }) || profile.coreSchedule.find((entry) => presetLocId && entry.locationId === presetLocId);
        const fromCore = clean(matchedCore?.activity);
        if (fromCore) return fromCore;
      }
      if (sceneSnapshot?.hotspots?.length) {
        const patch = sceneSnapshot.hotspots.find(
          (h) =>
            h.type === "visual_patch" &&
            h.patchVisible !== false &&
            (h.characterId === ch.id || h.characterName === ch.name || h.entityName === ch.name),
        );
        const fromPatch = clean(patch?.label);
        if (fromPatch) return fromPatch;
      }
      const roleHint = String(profile?.role || ch.identity || ch.role || "").trim();
      if (roleHint && roleHint.length <= 12) {
        return `在附近（${roleHint}）`;
      }
      return ch.presence === "present" || ch.currentSceneId || ch.homeSceneId
        ? "正在此地歇脚"
        : "在此处停留";
    },
    [worldState.runtime, scenesById],
  );

  const worldCharacterEntries = useMemo(
    () => Object.values(worldCharacters).sort((a, b) => b.updatedAt - a.updatedAt),
    [worldCharacters],
  );
  const mapSearchCharacters = useMemo(() => {
    const out: Array<{
      id: string;
      name: string;
      aliases?: string;
      avatarUrl?: string;
      sceneId: string;
      locationKey?: string;
      locationLabel?: string;
      isFollowing?: boolean;
      stateLabel?: string;
    }> = [];
    const currentPresetLocationId = String(currentScene?.state?.flags?.presetLocationId || "");
    for (const ch of worldCharacterEntries) {
      const following = isFollowingPlayer(ch);
      const sceneId = following
        ? currentScene.id
        : ch.currentSceneId || ch.homeSceneId || "";
      const sceneSnapshot = sceneId ? scenesById[sceneId] : undefined;
      const locationKey = following
        ? currentPresetLocationId || currentScene.title
        : ch.currentLocationKey ||
          String(sceneSnapshot?.state?.flags?.presetLocationId || "") ||
          sceneSnapshot?.title ||
          ch.homeLocationKey ||
          "";
      const locationLabel = following
        ? currentScene.title
        : sceneSnapshot?.title || ch.currentLocationKey || ch.homeLocationKey || undefined;
      if (!sceneId && !locationKey) continue;
      const profile = (activeScenario.characterProfiles || []).find(
        (candidate) =>
          candidate.id === ch.profileId ||
          candidate.id === ch.id ||
          candidate.name === ch.name,
      );
      const selectedRef = getSelectedScenarioCharacterReference(profile, ch);
      const dossierAvatar = getCharacterAvatarImage(ch);
      const scopedProfileVariants = filterPortraitVariantsForSelectedReference(
        profile?.portraitVariants,
        selectedRef?.id,
      );
      const profileVariant =
        scopedProfileVariants.find(
          (variant) => variant.id === ch.activePortraitVariantId && (variant.cutoutImage || variant.image),
        ) ||
        scopedProfileVariants.find((variant) => variant.cutoutImage || variant.image);
      const validFollowSrc =
        following && !isStaleOrBrokenFollowPortrait(ch.followPortrait, profile, ch)
          ? ch.followPortrait?.src || ""
          : "";
      const avatarUrl =
        getCharacterReferenceDisplayImage(gameplayBasePortrait(profile, ch)) ||
        validFollowSrc ||
        dossierAvatar ||
        (selectedRef ? getCharacterReferenceDisplayImage(selectedRef) : "") ||
        (profileVariant ? profileVariant.cutoutImage || profileVariant.image : "") ||
        undefined;
      out.push({
        id: ch.id,
        name: ch.name,
        aliases: ch.aliases,
        avatarUrl,
        sceneId,
        locationKey: locationKey || undefined,
        locationLabel,
        isFollowing: following,
        stateLabel: deriveCharacterActivitySnippet(ch, profile, sceneSnapshot),
      });
    }
    return out;
  }, [worldCharacterEntries, activeScenario.characterProfiles, scenesById, currentScene.id, currentScene.title, currentScene?.state?.flags?.presetLocationId, deriveCharacterActivitySnippet]);
  // companion-follow（2026-11-26）：跟着玩家的人，立绘固定在屏幕上。主人 11-26 第二轮：跟随后就是正常全景界面，界面照常显示，可在底部小条收起。
  const followingCharacters = useMemo(
    () =>
      Object.values(worldCharacters)
        .filter((character) => isFollowingPlayer(character))
        // 按跟上来的先后排：场上站位、底部小条、「位置」面板都用这个顺序，有人加入时前面的人不动。
        .sort(
          (left, right) =>
            (left.followRestore?.followedAt ?? 0) - (right.followRestore?.followedAt ?? 0),
        ),
    [worldCharacters],
  );
  const [followHudShown, setFollowHudShown] = useState(true);
  const [followPositionOpen, setFollowPositionOpen] = useState(false);
  const followHudHidden = followingCharacters.length > 0 && !followHudShown;
  const [objectInteractionTarget, setObjectInteractionTarget] = useState<{
    sceneId: string;
    hotspotId: string;
    initialInput?: string;
    preferredCharacterId?: string;
    autoSubmit?: boolean;
  } | null>(null);
  const [pendingObjectInteractionCharacterId, setPendingObjectInteractionCharacterId] = useState<string | null>(null);
  const scenePresenceSummary = useMemo(
    () =>
      buildScenePresenceSummary({
        scene: currentScene,
        worldCharacters,
        worldState,
        eventBoard,
      }),
    [currentScene, eventBoard, worldCharacters, worldState],
  );
  const moneyInventoryItem = useMemo<WorldInventoryItem | null>(() => {
    if (worldState.money.amount <= 0) return null;
    const moneyName = getWorldMoneyName(worldState);
    return {
      id: WORLD_MONEY_ITEM_ID,
      name: moneyName,
      type: "common",
      quantity: worldState.money.amount,
      description: "可以用于交易、支付条件，也可以在互动中交给角色。",
      source: "玩家背包",
      imageUrl: worldMoneyVisualUrl,
      updatedAt: worldState.money.updatedAt,
    };
  }, [worldState]);
  const { selectedCharacterDossier, selectedCharacterDossierArtProfile, selectedCharacterDossierReference } = useCharacterDossierSelection({ selectedCharacterDossierId, worldCharacters, worldCharacterEntries, worldPanelOpen, setSelectedCharacterDossierId });



  const worldPanelMeta = {
    inventory: {
      title: "背包",
      subtitle: formatInventorySummary(worldState),
      icon: Package,
    },
    quests: {
      title: "任务",
      subtitle: `${worldState.quests.filter((quest) => quest.status === "active").length} 个进行中`,
      icon: ScrollText,
    },
    clues: {
      title: "线索",
      subtitle: `${worldState.clues.length} 条记录`,
      icon: Lightbulb,
    },
    characters: {
      title: "人物",
      subtitle: `${worldCharacterEntries.length} 个对象`,
      icon: Users,
    },
  } as const;
  const focusedInventoryItem = useMemo(
    () =>
      focusedInventoryItemId
        ? focusedInventoryItemId === WORLD_MONEY_ITEM_ID
          ? moneyInventoryItem
          : gameplayWorldState.inventory.find((item) => item.id === focusedInventoryItemId) || null
        : null,
    [focusedInventoryItemId, gameplayWorldState.inventory, moneyInventoryItem],
  );
  const inventoryPlayerStatusItems = useMemo(
    () => statusPanel.items.filter(
      (item) => item.visible !== false && (item.group || "player") === "player",
    ),
    [statusPanel.items],
  );
  const formatInventoryEffectLabels = (effects: WorldInventoryItem["useEffects"]) =>
    (effects || []).map((effect) => {
      const status = statusPanel.items.find((entry) => entry.id === effect.statusId);
      const value = effect.steps * Number(status?.step || 1);
      const formattedValue = Math.abs(value).toLocaleString("zh-CN", { maximumFractionDigits: 2 });
      return `${status?.label || effect.statusId} ${value > 0 ? "+" : "-"}${formattedValue}`;
    });
  useInventoryPanelSelection({ worldPanelOpen, setInventoryItemInspectOpen, focusedInventoryItemId, moneyInventoryItem, gameplayWorldState, gameplayCatalog, setFocusedInventoryItemId });
  const { setSceneViewMode, isCreatorMode, creatorCharacterPatchesVisible, setCreatorCharacterPatchesVisible, creatorPreviewPatchId, setCreatorPreviewPatchId } = useSceneViewModeState({ creatorPreviewSession });



  const streamSide: "right" = "right";
  const { streamCollapsed, setStreamCollapsed, isMobileViewport, setIsMobileViewport, streamScrollRef, streamShouldStickToBottomRef } = useReadingPanelState();



  const { gameFrameRef, layoutEditMode, setLayoutEditMode, hudLayout, setHudLayout, hudFrameSize, setHudFrameSize, hudCollapseState, setHudCollapseState } = useHudLayoutState();
  const sceneMapPanelRef = useRef<HTMLDivElement | null>(null);
  const sceneViewportRef = useRef<HTMLDivElement | null>(null);
  const activateReticleRef = useRef<(() => boolean) | null>(null);



  const { tool: regionTool, setTool: setRegionTool, regionSelectMode, setRegionSelectMode, regionDragRect, setRegionDragRect, regionDraft, setRegionDraft, regionCaptureError, setRegionCaptureError, regionDragRef, regionWorldRef } = useRegionSelectionState();


  const { regionInput, setRegionInput, selectedRegionIntent, setSelectedRegionIntent, isPlanningRegionInteraction, setIsPlanningRegionInteraction, regionIntentPulse, setRegionIntentPulse, regionIntentPulseTimerRef, pulseRegionIntent } = useRegionIntent();

  const [reviewMode, setReviewMode] = useState<"joint" | "empty">("joint");
  const { runtimeRegionSize, setRuntimeRegionSize, runtimeRegionLocationDescriptions, setRuntimeRegionLocationDescriptions, runtimeRegionAdvancedOpen, setRuntimeRegionAdvancedOpen, runtimeRegionExpansionMode, setRuntimeRegionExpansionMode, runtimeRegionTargetGrid, setRuntimeRegionTargetGrid, runtimeRegionPortalDirection, setRuntimeRegionPortalDirection, runtimeRegionChildSpaceName, setRuntimeRegionChildSpaceName, runtimeRegionPortalLabel, setRuntimeRegionPortalLabel, runtimeRegionPortalVisibleFeature, setRuntimeRegionPortalVisibleFeature } = useRuntimeRegionOptions();












  const { expandedHotspotIds, setExpandedHotspotIds, editingHotspotId, setEditingHotspotId, hotspotLabelDraft, setHotspotLabelDraft, pendingDeleteHotspotId, setPendingDeleteHotspotId, toggleNoteHotspot, requestDeletePatchHotspot, confirmDeletePatchHotspot, beginRenameHotspot, saveHotspotName } = useHotspotEditing({ deleteHotspot, currentScene, updateHotspot });



  const { activeDialogueHotspotId, setActiveDialogueHotspotId, focusHotspotId, setFocusHotspotId, transientFocusHotspot, setTransientFocusHotspot } = useDialogueFocusState();


  const focusVisualGenerationRef = useRef<Set<string>>(new Set());
  const focusVisualTaskIdsRef = useRef<globalThis.Map<string, string>>(new globalThis.Map());
  const { dialogueInput, setDialogueInput, selectedInventoryByHotspot, setSelectedInventoryByHotspot, selectedInventoryQuantityByHotspot, setSelectedInventoryQuantityByHotspot, dialogueComposerHotspotId, setDialogueComposerHotspotId, dialoguePageByHotspot, setDialoguePageByHotspot, dialogueBubbleDragId, setDialogueBubbleDragId, dialogueInputRef, dialogueBubbleDragRef } = useDialogueInputState();


  const { focusInfoPanel, setFocusInfoPanel, dialogueToolsOpen, setDialogueToolsOpen, breachDrawerOpen, setBreachDrawerOpen, breachRequestInput, setBreachRequestInput, focusBreachOpen, setFocusBreachOpen, focusPanelControlsOpen, setFocusPanelControlsOpen, focusPanelSettings, updateFocusPanelSettings, resetFocusPanelSettings } = useFocusPanelPreferences();










  const { visualOverrideInput, setVisualOverrideInput, visualOverrideStatus, setVisualOverrideStatus } = useInteractionVisualDrafts();

  const { portraitLibraryDraftTextByCharacter, setPortraitLibraryDraftTextByCharacter, portraitLibraryCountByCharacter, setPortraitLibraryCountByCharacter } = usePortraitLibraryDrafts();

  const { hotspotFeedbackCue, hotspotFeedbackTimerRef, flashHotspotFeedback, clearHotspotFeedback } = useHotspotFeedback();
  const { runtimeEventVisibleCue, setRuntimeEventVisibleCue, pendingOpeningPerformanceCue, setPendingOpeningPerformanceCue, openingPerformanceStartNonce, runtimeEventVisibleTimerRef, processedRuntimeEventCueIdsRef, startedOpeningPerformanceCueIdsRef, startOpeningPerformanceCue } = useRuntimeEventCueState();


  const [plainDialogueAutoPace, setPlainDialogueAutoPace] = useState(true);
  const [quickCreatorOpen, setQuickCreatorOpen] = useState(false);
  const [quickCreatorEditId, setQuickCreatorEditId] = useState<string | null>(null);
  const [rightNearbyOpen, setRightNearbyOpen] = useState(false);
  const [manualAddresseeBeatId, setManualAddresseeBeatId] = useState<string | null>(null);
  const [pendingStageMove, setPendingStageMove] = useState<{
    performanceId: string;
    move: NonNullable<DirectedEventTurnResult["validatedStageMove"]>;
  } | null>(null);
  const { sceneEventPerformance, setSceneEventPerformance, sceneEventBeatIndex, setSceneEventBeatIndex, sceneEventRevealedTextLength, setSceneEventRevealedTextLength, sceneEventScriptEndRef, activeSceneEventBeat, revealAllBeatsImmediately } = useSceneEventPlayback({ autoPacePlainDialogue: plainDialogueAutoPace });

  const sceneEventBeatIndexRef = useRef(sceneEventBeatIndex);
  sceneEventBeatIndexRef.current = sceneEventBeatIndex;
  const sceneEventRevealedTextLengthRef = useRef(sceneEventRevealedTextLength);
  sceneEventRevealedTextLengthRef.current = sceneEventRevealedTextLength;
  const revealAllOnStreamFinishRef = useRef(false);

  const { sceneEventInput, setSceneEventInput, sceneEventGenerating, setSceneEventGenerating, sceneEventGeneratingMode, setSceneEventGeneratingMode, sceneEventGeneratingSpeakerName, setSceneEventGeneratingSpeakerName, sceneEventError, setSceneEventError, sceneEventSelectedParticipantId, setSceneEventSelectedParticipantId } = useSceneEventReplyState();
  const [selectingPhoto, setSelectingPhoto] = useState(false);
  const [photoTool, setPhotoTool] = useState<"rect" | "lasso" | null>(null);
  const [scenePhotos, setScenePhotos] = useState<[string, string] | undefined>();
  const [inviting, setInviting] = useState(false);
  const [replyLengthPopoverOpen, setReplyLengthPopoverOpen] = useState(false);
  const replyLengthPopoverRef = useRef<HTMLDivElement | null>(null);
  const currentSceneIdRef = useRef(currentScene.id);
  currentSceneIdRef.current = currentScene.id;
  const currentDialogueCharTarget = dialogueCharTarget(settings.dialogueCharTarget);
  const dialogueStyle = normalizeDialogueStyle(settings.dialogueStyle);
  const replyMinimum = dialogueMinimum(currentDialogueCharTarget, dialogueStyle);
  const updateDialogueCharTargetSetting = (nextValue: number) => {
    const normalized = dialogueCharTarget(nextValue);
    setSettings((prev) => ({
      ...prev,
      dialogueCharTarget: normalized,
    }));
  };
  useEffect(() => {
    if (!replyLengthPopoverOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (replyLengthPopoverRef.current?.contains(event.target as Node)) return;
      setReplyLengthPopoverOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReplyLengthPopoverOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [replyLengthPopoverOpen]);
  useEffect(() => {
    if (!focusHotspotId) setReplyLengthPopoverOpen(false);
  }, [focusHotspotId]);
  const [sceneEventStreamingText, setSceneEventStreamingText] = useState("");
  const [sceneEventGeneratingSeconds, setSceneEventGeneratingSeconds] = useState(0);
  const [sceneEventGeneratingClockNow, setSceneEventGeneratingClockNow] = useState(() => Date.now());
  const [sceneEventAttemptNonce, setSceneEventAttemptNonce] = useState(0);
  const [liveStreamProgress, setLiveStreamProgress] = useState<{
    mountedBeatCount: number;
    hasPendingTailText: boolean;
    pendingTail?: LiveStreamPendingTail | null;
    lastDeltaAt: number;
  }>({ mountedBeatCount: 0, hasPendingTailText: false, pendingTail: null, lastDeltaAt: 0 });
  const selectAddresseeManually = (participantId: string) => {
    setSceneEventSelectedParticipantId(participantId);
    setManualAddresseeBeatId(activeSceneEventBeat?.id || "__open__");
  };
  useEffect(() => {
    if (!sceneEventGenerating) {
      setSceneEventGeneratingSeconds(0);
      setSceneEventStreamingText("");
      setSceneEventGeneratingMode("reply");
      setSceneEventGeneratingSpeakerName(null);
      setLiveStreamProgress({ mountedBeatCount: 0, hasPendingTailText: false, pendingTail: null, lastDeltaAt: 0 });
      return;
    }
    const startedAt = Date.now();
    setSceneEventGeneratingSeconds(0);
    setSceneEventGeneratingClockNow(startedAt);
    const timer = window.setInterval(() => {
      const now = Date.now();
      setSceneEventGeneratingSeconds(Math.floor((now - startedAt) / 1000));
      setSceneEventGeneratingClockNow(now);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sceneEventGenerating, sceneEventAttemptNonce]);
  useEffect(() => {
    if (!sceneEventStreamingText) return;
    sceneEventScriptEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [sceneEventStreamingText, sceneEventScriptEndRef]);



  const { sceneEventObjectLayouts, setSceneEventObjectLayouts, sceneEventDefaultObjectLayout, setSceneEventDefaultObjectLayout, selectedSceneEventObjectId, setSelectedSceneEventObjectId, handleSceneEventObjectPointerDown, handleSceneEventObjectWheel } = useSceneEventObjects({ sceneEventPerformance, setSceneEventSelectedParticipantId });









  const sceneEventParticipantKey =
    sceneEventPerformance?.participants.map((participant) => participant.id).join("|") || "";
  useEffect(() => {
    if (!sceneEventPerformance) {
      setSceneEventSelectedParticipantId(null);
      setSelectedSceneEventObjectId(null);
      setSceneEventObjectLayouts({});
      return;
    }
    setSceneEventSelectedParticipantId((current) => {
      if (
        current === GROUP_ADDRESSEE_ID &&
        sceneEventPerformance.participants.filter((participant) => participant.kind === "character").length > 1
      ) {
        return current;
      }
      if (
        current &&
        sceneEventPerformance.participants.some((participant) => participant.id === current)
      ) {
        return current;
      }
      const anchorParticipant =
        sceneEventPerformance.hotspotId
          ? sceneEventPerformance.participants.find(
              (participant) => participant.hotspotId === sceneEventPerformance.hotspotId,
            )
          : null;
      return (
        anchorParticipant?.id ||
        sceneEventPerformance.participants.find((participant) => participant.kind === "character")?.id ||
        sceneEventPerformance.participants[0]?.id ||
        null
      );
    });
  }, [sceneEventParticipantKey, sceneEventPerformance]);
  const { hoveredHotspotId, setHoveredHotspotId, hotspotDragId, setHotspotDragId, hotspotDragRef } = useHotspotPointerState();
  const { sceneMapSearchQuery, setSceneMapSearchQuery, sceneMapScope, setSceneMapScope, sceneMapViewMode, setSceneMapViewMode, sceneMapRegionId, setSceneMapRegionId, activeMapSpaceId, setActiveMapSpaceId, setSelectedSceneMapNodeId } = useSceneMapState();






  const { sceneTransitionCue, setSceneTransitionCue, cameraCue, setCameraCue, panoramaView, panoramaProjection, setPanoramaProjection, sceneTransitionTimerRef, sceneTransitionFrameRef, sceneTransitionStageRef, sceneTransitionCoverRef, sceneTransitionNonceRef, sceneTransitionProgressRef, sceneTransitionFinishStartedAtRef, navigationActivationTimerRef, lastSceneEnterCueRef } = useSceneCameraTransitionState();


  const { sceneRefreshComposerOpen, setSceneRefreshComposerOpen, sceneRefreshInput, setSceneRefreshInput, editingImageVersionId, setEditingImageVersionId, imageVersionNameInput, setImageVersionNameInput } = useSceneImageVersionState();



  const canShowSceneRefreshTools = isCreatorMode;
  const canShowSceneFxProbe =
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("fxTest");
  const { canShowFocusVisualProbe, focusVisualProbeOpen, setFocusVisualProbeOpen } = useFocusVisualProbeState();
  const recordingFocusHotspotId =
    import.meta.env.DEV && typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("recordingFocus")
      : null;

  const recordingFocusCueRef = useRef<string | null>(null);
  const pendingBackgroundTaskHotspotFocusRef = useRef<{
    sceneId: string;
    hotspotId: string;
  } | null>(null);
  const backgroundTaskHotspotFocusHoldUntilRef = useRef(0);

  useSceneMapPreferences({ sceneMapViewMode, setSceneMapViewMode, worldExtensions, activeWorldSaveId });



  useHudCollapsePersistence({ hudCollapseState });





  const { sceneDisplayImageUrl, setSceneDisplayImageUrl, sceneDisplaySourceKey, setSceneDisplaySourceKey, readySceneVisualKey, setReadySceneVisualKey, renderedSceneVisualKey, setRenderedSceneVisualKey, visiblePatchCompositeUrl, setVisiblePatchCompositeUrl, visiblePatchCompositeUrlRef, visualReadyFallbackTimerRef } = useSceneDisplayState({ currentImageUrl });




  const { characterLayer, setCharacterLayer, characterLayerPanelOpen, setCharacterLayerPanelOpen, characterSceneLighting, setCharacterSceneLighting } = useCharacterLayerState();





















  const hotspotCameraStatusRef = useRef<globalThis.Map<string, string>>(new globalThis.Map());



  const canShowActions = !isGenerating;
  const sceneActionObjects = useMemo(() => {
    const objects = currentScene.objects || [];
    if (isCreatorMode) return objects;
    return objects.filter((object) => object.state?.visible !== false);
  }, [currentScene.objects, isCreatorMode]);
  const imageVariants = (currentScene.imageVariants || []).filter(
    (image) =>
      !image.error &&
      !image.patchOfHotspotId &&
      !image.sourceImageId &&
      !image.url.startsWith("data:image/svg+xml") &&
      !image.url.includes("Fallback/Error"),
  );
  const currentImageIndex = Math.max(0, Number(currentSegment?.imageIndex) || 0);
  const currentSegmentImage =
    imageVariants
      .filter((image) => (image.imageIndex ?? 0) === currentImageIndex)
      .at(-1) || null;
  const ownedImageVariants = imageVariants.filter((image) =>
    imageBelongsToCurrentScene(image, currentScene),
  );
  const ownedCurrentSegmentImage =
    ownedImageVariants
      .filter((image) => (image.imageIndex ?? 0) === currentImageIndex)
      .at(-1) || null;
  const canSelectRegion = Boolean(currentImageUrl && imageVariants.length > 0);
  const activeImageId =
    currentScene.activeImageId &&
    ownedImageVariants.some((image) => image.id === currentScene.activeImageId)
      ? currentScene.activeImageId
      : ownedCurrentSegmentImage?.id ||
        ownedImageVariants[ownedImageVariants.length - 1]?.id ||
        currentSegmentImage?.id ||
        imageVariants[imageVariants.length - 1]?.id;
  const sceneImageVersions = ownedImageVariants.filter(
    (image) => (image.imageIndex ?? 0) === currentImageIndex,
  );
  const activeSceneImageVersionIndex = Math.max(
    0,
    sceneImageVersions.findIndex((image) => image.id === activeImageId),
  );
  const activeSceneImageVersion = sceneImageVersions[activeSceneImageVersionIndex];
  const activeImageEquivalentIds = useMemo(
    () => getEquivalentImageIds(activeImageId, currentScene.imageVariants || [], "display"),
    [activeImageId, currentScene.imageVariants],
  );
  const currentSceneDisplayTitle = getSceneImageVersionLabel(
    currentScene,
    activeSceneImageVersion,
    activeSceneImageVersionIndex,
    sceneImageVersions.length,
  );
  const getSceneDisplayTitle = useCallback((scene: SceneSnapshot | undefined, fallbackIndex = 0) => {
    if (!scene) return `地点 ${fallbackIndex + 1}`;
    const versions = (scene.imageVariants || []).filter(
      (image) =>
        !image.error &&
        !image.patchOfHotspotId &&
        !image.sourceImageId &&
        !image.transient &&
        imageBelongsToCurrentScene(image, scene),
    );
    const activeIndex = Math.max(
      0,
      versions.findIndex((image) => image.id === scene.activeImageId),
    );
    return getSceneImageVersionLabel(
      scene,
      versions[activeIndex],
      activeIndex,
      versions.length,
    );
  }, []);
  const allSceneHotspots = useMemo(
    () => {
      const hotspots = currentScene.hotspots || [];
      const visibleHotspots = hotspots.filter(
        (hotspot) =>
          !(
            hotspot.type === "entrance" &&
            hotspot.createdByAction === "继续深入"
          ),
      );
      const now = Date.now();
      const recoveredMapHotspots = recoverMissingMapNavigationHotspots({
        scene: { ...currentScene, hotspots: visibleHotspots },
        scenesById,
        sceneMapEdges,
        sceneMapNodes,
        now,
      });
      const existingTargetSceneIds = new Set(
        recoveredMapHotspots
          .map((hotspot) => hotspot.targetSceneId)
          .filter(Boolean),
      );
      const sceneByIdForRecoveredEntrances = new globalThis.Map(
        [...Object.values(scenesById), ...sceneHistory, currentScene].map((scene) => [scene.id, scene]),
      );
      const recoveredPersonalHomeEntrances = sceneMapEdges
        .filter((edge) => edge.fromSceneId === currentScene.id)
        .map((edge, index) => {
          if (!edge.toSceneId || existingTargetSceneIds.has(edge.toSceneId)) return null;
          const targetScene = sceneByIdForRecoveredEntrances.get(edge.toSceneId);
          const targetTitle = targetScene?.title || edge.label || "";
          const isPersonalHome =
            edge.sourceHotspotId?.startsWith("promoted_home_entry_") ||
            targetScene?.id?.startsWith("promoted_home_") ||
            targetScene?.locationKey?.startsWith("personal_") ||
            /据点/.test(targetTitle);
          if (!isPersonalHome || !targetScene) return null;
          const y = Math.min(0.62, Math.max(0.34, 0.44 + index * 0.08));
          return {
            id: edge.sourceHotspotId || `recovered_personal_home_entry_${currentScene.id}_${edge.toSceneId}`,
            type: "entrance" as const,
            label: `前往 ${targetTitle || "个人据点"}`,
            x: 0.5,
            y,
            yaw: normalizeYaw(0),
            pitch: clampPitch(Math.PI / 2 - y * Math.PI),
            width: 0.14,
            height: 0.14,
            content: `前往${targetTitle || "个人据点"}。`,
            targetSceneId: targetScene.id,
            targetLocationKey: targetScene.locationKey,
            sourceSceneId: currentScene.id,
            pairedHotspotId: edge.targetHotspotId,
            createdByAction: "人物升格",
            createdAt: now,
          } satisfies SceneHotspot;
        })
        .filter(Boolean) as SceneHotspot[];
      return [...recoveredMapHotspots, ...recoveredPersonalHomeEntrances];
    },
    [currentScene, sceneHistory, sceneMapEdges, sceneMapNodes, scenesById],
  );
  const visibleActionOptions = useMemo(
    () => {
      return (currentScene.options || []).filter(
        (option) => option.id !== "continue_fast_entry" && option.label !== "继续深入",
      );
    },
    [currentScene.options],
  );
  const latestCharacterPackageId = useMemo(
    () => getLatestCharacterPackageId(allSceneHotspots),
    [allSceneHotspots],
  );
  const hotspotsById = useMemo(
    () => new globalThis.Map(allSceneHotspots.map((hotspot) => [hotspot.id, hotspot])),
    [allSceneHotspots],
  );
  const characterVisibilityContext = useMemo(
    () => ({
      currentSceneId: currentScene.id,
      currentLocationKey: currentScene.locationKey,
      worldCharacters,
    }),
    [currentScene.id, currentScene.locationKey, worldCharacters],
  );
  const versionScopedHotspots = useMemo(
    () =>
      allSceneHotspots.filter((hotspot) => {
        if (isArchivedCharacterPackageHotspot(hotspot, latestCharacterPackageId)) {
          return false;
        }
        if (hotspot.baseImageId && activeImageEquivalentIds.has(hotspot.baseImageId)) {
          return true;
        }
        return hotspotMatchesActiveImage(hotspot, activeImageId);
      }),
    [
      activeImageId,
      activeImageEquivalentIds,
      allSceneHotspots,
      latestCharacterPackageId,
    ],
  );
  const creatorOverriddenCharacterPackageIds = useMemo(
    () =>
      new Set(
        versionScopedHotspots
          .filter(
            (hotspot) =>
              hotspot.characterStatePackageId &&
              typeof hotspot.creatorPatchVisibleOverride === "boolean",
          )
          .map((hotspot) => hotspot.characterStatePackageId!),
      ),
    [versionScopedHotspots],
  );
  // 正在说话的人已经站到台上（立绘那一张），全景里画进去的她这时先让开：同一时刻一个人只出现一次。
  const dialogueStageCharacterIds = useMemo(() => {
    const ids = new Set<string>();
    const visit = worldState.characterInvitation;
    if (!isCreatorMode && visit && (visit.phase === "opening" || visit.phase === "invite" || visit.phase === "lead" || visit.phase === "scene" || (visit.phase === "decline" && !visit.index))) {
      ids.add(visit.guide);
      if (visit.phase === "scene" && visit.host) ids.add(visit.host);
    }
    if (isCreatorMode || !focusHotspotId || !sceneEventPerformance) return ids;
    for (const participant of sceneEventPerformance.participants) {
      if (participant.kind !== "character") continue;
      const id =
        (participant.characterId && worldCharacters[participant.characterId] ? participant.characterId : null) ||
        Object.entries(worldCharacters).find(([, character]) => character.name === participant.name)?.[0];
      if (id) ids.add(id);
    }
    return ids;
  }, [focusHotspotId, isCreatorMode, sceneEventPerformance, worldCharacters, worldState.characterInvitation]);
  const compositionHotspots = useMemo(
    () =>
      compatibleScenePatchPreview(versionScopedHotspots
        .filter((hotspot) => {
          if (hotspot.type !== "visual_patch" || hotspot.visible === false) return false;
          if (dialogueStageCharacterIds.size) {
            const stageId = findWorldCharacterEntryForHotspot(hotspot, worldCharacters)?.[0];
            if (stageId && dialogueStageCharacterIds.has(stageId)) return false;
          }
          if (!hotspot.characterStatePackageId) return true;
          if (!isCreatorMode && Array.isArray(hotspot.conflictingStateIds)) {
            return hotspot.patchVisible !== false && worldCharacterAllowsHotspot({
              hotspot, ...characterVisibilityContext, hotspotsById,
            });
          }
          if (typeof hotspot.creatorPatchVisibleOverride === "boolean") {
            return hotspot.creatorPatchVisibleOverride;
          }
          if (creatorOverriddenCharacterPackageIds.has(hotspot.characterStatePackageId)) {
            return true;
          }
          if (isCreatorMode) return true;
          return worldCharacterAllowsHotspot({
            hotspot,
            ...characterVisibilityContext,
            hotspotsById,
          });
        })
        .map((hotspot) =>
          hotspot.characterStatePackageId
            ? {
                ...hotspot,
                patchVisible:
                  (!isCreatorMode && Array.isArray(hotspot.conflictingStateIds))
                    ? hotspot.patchVisible
                    : hotspot.creatorPatchVisibleOverride ??
                  (creatorOverriddenCharacterPackageIds.has(hotspot.characterStatePackageId)
                    ? true
                    : isCreatorMode || hotspot.patchVisible !== false),
              }
            : hotspot,
        )),
    [
      characterVisibilityContext,
      creatorOverriddenCharacterPackageIds,
      dialogueStageCharacterIds,
      hotspotsById,
      isCreatorMode,
      versionScopedHotspots,
      worldCharacters,
    ],
  );
  const { displayCompositionHotspots } = useSceneCharacterVisibility({ isCreatorMode, compositionHotspots, creatorPreviewPatchId, versionScopedHotspots, creatorCharacterPatchesVisible });
  const characterCapacityPreviewHotspots = useMemo<SceneHotspot[]>(() => {
    const candidate = characterCapacityPreviewSample?.result?.candidates.find(
      (item) => item.id === characterCapacityPreviewCandidateId,
    );
    if (!candidate?.patchImageUrl || !candidate.patchTextureRect) return [];
    return [
      {
        id: `capacity_preview_${candidate.id}`,
        type: "visual_patch",
        label: candidate.stateLabel,
        x: 0,
        y: 0,
        createdAt: 0,
        visible: true,
        patchVisible: true,
        patchImageUrl: candidate.patchImageUrl,
        patchImageSize: candidate.patchImageSize,
        patchTextureRect: candidate.patchTextureRect,
      },
    ];
  }, [characterCapacityPreviewCandidateId, characterCapacityPreviewSample]);
  const effectiveDisplayCompositionHotspots = characterCapacityPreviewSample
    ? characterCapacityPreviewHotspots
    : displayCompositionHotspots;
  const effectiveCurrentImageUrl =
    characterCapacityPreviewSample?.result?.cleanBackgroundImage?.url || currentImageUrl;
  const sceneMarkerCache = useMemo<SceneMarkerCache>(() => ({}), [currentSceneId, activeImageId, effectiveCurrentImageUrl]);
  const sceneHotspots = useMemo(() => {
    if (isCreatorMode) return versionScopedHotspots;
    return deduplicateCharacterHotspots(
      versionScopedHotspots.filter((hotspot) =>
        (PLAY_EXTRAS_ENABLED || activeScenario?.dialogueGameplay
          || (!hotspot.gameplayFunction && !hotspot.resourceEcologyId && !hotspot.resourceBatchEntryId)) &&
        isPlayerVisibleHotspot(
          hotspot,
          activeImageId,
          latestCharacterPackageId,
          hotspotsById,
          characterVisibilityContext,
          activeImageEquivalentIds,
        ),
      ),
    );
  }, [
    activeImageEquivalentIds,
    activeImageId,
    activeScenario?.dialogueGameplay,
    characterVisibilityContext,
    hotspotsById,
    isCreatorMode,
    latestCharacterPackageId,
    versionScopedHotspots,
  ]);
  const recordingFocusPosition = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const yaw = Number(params.get("recordingYaw"));
    const pitch = Number(params.get("recordingPitch"));
    if (
      params.has("recordingYaw") &&
      params.has("recordingPitch") &&
      Number.isFinite(yaw) &&
      Number.isFinite(pitch)
    ) return { yaw, pitch };
    if (!recordingFocusHotspotId) return null;
    const hotspot = sceneHotspots.find((item) => item.id === recordingFocusHotspotId);
    return hotspot ? getHotspotWorldPosition(hotspot, hotspotsById) : null;
  }, [hotspotsById, recordingFocusHotspotId, sceneHotspots]);
  const focusHotspot = useMemo(
    () => {
      if (!focusHotspotId) return null;
      return (
        sceneHotspots.find((hotspot) => hotspot.id === focusHotspotId) ||
        (transientFocusHotspot?.id === focusHotspotId ? transientFocusHotspot : null)
      );
    },
    [focusHotspotId, sceneHotspots, transientFocusHotspot],
  );
  useEffect(() => {
    setFocusBreachOpen(false);
    setFunctionalObjectMessage("");
    setVisualOverrideInput("");
    setVisualOverrideStatus({ state: "idle" });
  }, [focusHotspotId]);
  const isSavingWorld = worldSaveStatus.state === "saving";
  const saveButtonTitle = isSavingWorld
    ? "正在保存"
    : activeWorldSaveName
      ? `保存到：${activeWorldSaveName}`
      : "保存本地世界";
  const isCharacterPackageGenerating = generationPhase === "character_package";
  const isSceneRefreshBusy = isImageRefreshing || isCharacterPackageGenerating;


  const handleSaveWorld = async () => {
    try {
      playUiSound("confirm");
      await saveCurrentWorld({
        scenesById: {
          ...Object.fromEntries(sceneHistory.map((scene) => [scene.id, scene])),
          [currentScene.id]: currentScene,
        },
      });
    } catch (error) {
      console.error("Failed to save world:", error);
    }
  };





  const breachEnabled = isCreatorMode && worldExtensions.breachEnabled === true;
  const installedBreachExtensions = worldExtensions.installedExtensions || [];
  const activeBreachExtensions = useMemo(
    () => installedBreachExtensions.filter((extension) => extension.enabled !== false),
    [installedBreachExtensions],
  );
  const playerBreachExtensions = useMemo(
    () => activeBreachExtensions.filter((extension) => extension.kind !== "visual_override"),
    [activeBreachExtensions],
  );
  const manageableBreachExtensions = useMemo(
    () => installedBreachExtensions.filter((extension) => extension.kind !== "visual_override"),
    [installedBreachExtensions],
  );

  const toggleBreachEnabled = () => {
    playUiSound("select");
    updateWorldExtensions((current) => ({
      ...current,
      breachEnabled: current.breachEnabled !== true,
    }));
    if (breachEnabled) setBreachDrawerOpen(false);
  };

  const submitBreachRequest = () => {
    const request = breachRequestInput.trim();
    if (!request) return;
    const extension = createBreachExtensionRequest(request);
    playUiSound("confirm");
    updateWorldExtensions((current) => ({
      ...current,
      breachEnabled: true,
      installedExtensions: [extension, ...(current.installedExtensions || [])].slice(0, 80),
    }));
    setBreachRequestInput("");
  };

  const setBreachExtensionEnabled = (extensionId: string, enabled: boolean) => {
    updateWorldExtensions((current) => ({
      ...current,
      installedExtensions: (current.installedExtensions || []).map((extension) =>
        extension.id === extensionId
          ? { ...extension, enabled, updatedAt: Date.now() }
          : extension,
      ),
    }));
  };

  const deleteBreachExtension = (extensionId: string) => {
    playUiSound("close");
    updateWorldExtensions((current) => ({
      ...current,
      installedExtensions: (current.installedExtensions || []).filter(
        (extension) => extension.id !== extensionId,
      ),
      portraitOverrides: extensionId.startsWith("breach_visual_")
        ? (current.portraitOverrides || []).filter(
            (override) => `breach_visual_${override.id}` !== extensionId,
          )
        : current.portraitOverrides,
      objectVisualOverrides: extensionId.startsWith("breach_visual_")
        ? (current.objectVisualOverrides || []).filter(
            (override) => `breach_visual_${override.id}` !== extensionId,
          )
        : current.objectVisualOverrides,
      lockedPortraitByHotspotId: extensionId.startsWith("breach_visual_")
        ? Object.fromEntries(
            Object.entries(current.lockedPortraitByHotspotId || {}).filter(
              ([, variantId]) => `breach_visual_${variantId}` !== extensionId,
            ),
          )
        : current.lockedPortraitByHotspotId,
    }));
  };

  const { updatePortraitStageSettingsForCharacter, resetPortraitStageSettingsForCharacter } = usePortraitStageSettings({ worldCharacters, updateWorldCharacterDossier, updateWorldExtensions });



  const { updateCharacterDossierField, updateCharacterSpeechExamples, getCharacterComposerProfile, saveComposedWorldCharacter, updateWorldCharacterArtStyle, handleWorldArtStyleReferenceUpload, selectCharacterReference, setCharacterMobilityMode, requestCharacterActivityPlace, handleCharacterReferenceUpload, generateDossierPortraitLibrary, generateCharacterReferenceFromDossier, requestFocusCharacterPromotion, confirmCharacterPromotion } = useCharacterDossierActions({ updateWorldCharacterDossier, characterComposerTargetId, worldCharacters, setSelectedCharacterDossierId, setCharacterComposerTargetId, setCharacterDossierStatus, updateWorldExtensions, activeWorldSaveId, currentScene, characterDossierStatus, setWorldPanelOpen, createCharacterActivityPlace, setCharacterUploadedReferenceById, portraitLibraryCountByCharacter, portraitLibraryDraftTextByCharacter, activeScenario, worldExtensions, settings, setPortraitLibraryDraftTextByCharacter, characterReferencePromptById, characterUploadedReferenceById, setPromotionDraft, promotionDraft, promoteWorldCharacter });

































  const { submitFocusVisualOverride } = useInteractionVisualActions({ visualOverrideInput, visualOverrideStatus, setVisualOverrideStatus, settings, activeScenario, currentScene, statusValues, worldState, worldCharacters, eventBoard, activeDirectedEvent, updateWorldExtensions, setVisualOverrideInput });

  const { submitSceneRefresh, startEditingImageVersion, submitImageVersionRename } = useSceneImageVersionActions({ isSceneRefreshBusy, currentImageUrl, sceneRefreshInput, setSceneRefreshComposerOpen, setSceneRefreshInput, refreshSceneVersion, setEditingImageVersionId, setImageVersionNameInput, currentScene, sceneImageVersions, editingImageVersionId, renameImageVariant, imageVersionNameInput });









  const { runSceneTransition } = useSceneTransitionActions({ settings, setSceneTransitionCue, sceneTransitionTimerRef, gameFrameRef, sceneMapPanelRef, currentScene, setSceneMapOpen, navigationActivationTimerRef });





  const {
    cueCameraToPosition,
    cueCameraToHotspot,
    notifyCameraCueSettled,
    focusHotspotBeforeDialogue,
    cancelPendingDialogueFocus,
    isFocusingDialogueRef,
  } = usePanoramaCameraCues({
    settings,
    setCameraCue,
    hotspotsById,
    readPanoramaPosition: panoramaView.read,
    resolveCharacterFocusPosition: (hotspot) =>
      findPreparedCharacterFacePosition(sceneMarkerCache, hotspot) ||
      getHotspotDialogueFocusPosition(hotspot, hotspotsById),
    sceneId: currentScene.id,
  });

  useEffect(() => {
    if (sceneMapOpen || settingsOpen) {
      cancelPendingDialogueFocus();
    }
  }, [cancelPendingDialogueFocus, sceneMapOpen, settingsOpen]);



  useEffect(() => {
    const pending = pendingBackgroundTaskHotspotFocusRef.current;
    if (!pending || pending.sceneId !== currentScene.id) return;
    const hotspot = sceneHotspots.find((item) => item.id === pending.hotspotId);
    if (!hotspot) return;
    pendingBackgroundTaskHotspotFocusRef.current = null;
    backgroundTaskHotspotFocusHoldUntilRef.current = Date.now() + 2200;
    cueCameraToHotspot(hotspot, "hotspot-focus", {
      priority: "critical",
      speed: 300,
    });
  }, [cueCameraToHotspot, currentScene.id, sceneHotspots]);

  useEffect(() => {
    return () => {
      releasePanorama(visiblePatchCompositeUrlRef.current);
      if (hotspotFeedbackTimerRef.current) {
        window.clearTimeout(hotspotFeedbackTimerRef.current);
      }
      if (sceneTransitionTimerRef.current) {
        window.clearTimeout(sceneTransitionTimerRef.current);
      }
      if (sceneTransitionFrameRef.current) {
        window.cancelAnimationFrame(sceneTransitionFrameRef.current);
      }
      if (regionIntentPulseTimerRef.current) {
        window.clearTimeout(regionIntentPulseTimerRef.current);
      }
      if (runtimeEventVisibleTimerRef.current) {
        window.clearTimeout(runtimeEventVisibleTimerRef.current);
      }
      if (visualReadyFallbackTimerRef.current) {
        window.clearTimeout(visualReadyFallbackTimerRef.current);
      }
      if (navigationActivationTimerRef.current) {
        window.clearTimeout(navigationActivationTimerRef.current);
      }
    };
  }, []);

  useCompactViewport({ setIsMobileViewport, setStreamCollapsed, setHudCollapseState });

  const { mapDockLayout, streamPanelLayout, canEditHudLayout, updateHudPanelLayout, resetHudLayout } = useHudLayoutControls({ setHudFrameSize, gameFrameRef, hudLayout, hudFrameSize, streamSide, layoutEditMode, focusHotspotId, logOpen, sceneMapOpen, worldPanelOpen, setHudLayout });

  // 对话那一页就长在右侧综合栏现在真正占的那块矩形上：量它的像素，而不是猜布局值。
  const focusTheatreRef = useRef<HTMLDivElement | null>(null);
  const [dialogueDockRect, setDialogueDockRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  useEffect(() => {
    const measure = () => {
      const shell = gameFrameRef.current?.querySelector<HTMLElement>(
        '[data-testid="hud-layout-panel-streamPanel"]',
      );
      const host = focusTheatreRef.current;
      if (!shell || !host) return;
      // 用布局尺寸而不是 getBoundingClientRect：剧院的入场动画会缩放进 0.985，
      // 用矩形去量会把「动画中间那一刻」记下来，左边缘和宽度都会缩水。
      const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = shell;
      if (!width || !height) return;
      setDialogueDockRect(previous => previous && previous.left === left && previous.top === top
        && previous.width === width && previous.height === height ? previous : { left, top, width, height });
    };
    measure();
    const raf = requestAnimationFrame(measure);
    const timers = [120, 260, 520].map((delay) => window.setTimeout(measure, delay));
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener("resize", measure);
    };
  }, [
    focusHotspotId,
    gameFrameRef,
    focusPanelSettings.size,
    streamPanelLayout.x,
    streamPanelLayout.y,
    streamPanelLayout.width,
    streamPanelLayout.height,
  ]);










  const focusPanelStyle = useMemo(() => {
    const width = Math.max(320, hudFrameSize.width || 1180);
    const height = Math.max(420, hudFrameSize.height || 760);
    const size = focusPanelSettings.size;
    const desktopPanelBaseWidth = clampNumber(width * 0.34, 390, 540);
    const desktopPanelMaxWidth = Math.max(300, width - 24);
    const desktopPanelWidth = clampNumber(
      desktopPanelBaseWidth * size,
      Math.min(320, desktopPanelMaxWidth),
      desktopPanelMaxWidth,
    );
    const desktopTop = clampNumber(height * 0.06, 52, 76);
    const desktopBottom = 14;
    const desktopAvailableHeight = Math.max(260, height - desktopTop - desktopBottom);
    const desktopPanelHeight = clampNumber(
      desktopAvailableHeight * Math.min(size, 1),
      Math.min(260, desktopAvailableHeight),
      desktopAvailableHeight,
    );
    const compactPanelBaseHeight =
      width <= 420
        ? Math.min(clampNumber(height * 0.34, 210, 330), Math.max(210, height - 92))
        : Math.min(clampNumber(height * 0.38, 220, 390), Math.max(220, height - 100));
    const compactPanelHeight = clampNumber(
      compactPanelBaseHeight * size,
      Math.min(190, compactPanelBaseHeight),
      Math.max(210, height - 76),
    );
    const sceneEventPanelBaseHeight = Math.min(
      clampNumber(height * 0.34, 250, 340),
      Math.max(230, height - 96),
    );
    const sceneEventPanelHeight = clampNumber(
      sceneEventPanelBaseHeight * size,
      Math.min(220, sceneEventPanelBaseHeight),
      Math.max(240, height - 92),
    );
    const sceneEventPanelBottom = clampNumber(height * 0.024, 12, 24);
    const sceneEventActorScale = clampNumber(
      focusPanelSettings.eventActorScale,
      EVENT_ACTOR_SCALE_MIN,
      EVENT_ACTOR_SCALE_MAX,
    );
    const sceneEventFloorY = clampNumber(
      focusPanelSettings.eventFloorY,
      EVENT_FLOOR_Y_MIN,
      EVENT_FLOOR_Y_MAX,
    );
    const viewportScale = clampNumber(Math.min(width / 1280, height / 760), 0.82, 1.08);
    const uiScale = clampNumber(viewportScale * size, 0.78, 1.18);
    const bgAlpha = clampNumber(focusPanelSettings.opacity / 100, 0.18, 0.86);
    return {
      "--wg-focus-theatre-panel-width": `${Math.round(desktopPanelWidth)}px`,
      "--wg-focus-theatre-panel-height": `${Math.round(desktopPanelHeight)}px`,
      "--wg-focus-theatre-mobile-panel-height": `${Math.round(compactPanelHeight)}px`,
      "--wg-scene-event-panel-height": `${Math.round(sceneEventPanelHeight)}px`,
      "--wg-scene-event-panel-bottom": `${Math.round(sceneEventPanelBottom)}px`,
      "--wg-focus-panel-ui-scale": uiScale.toFixed(3),
      "--wg-focus-panel-bg-alpha": bgAlpha.toFixed(3),
      "--wg-scene-event-panel-actor-scale": sceneEventActorScale.toFixed(3),
      "--wg-scene-event-panel-floor-y": `${sceneEventFloorY}%`,
      "--wg-focus-panel-fill-alpha": clampNumber(bgAlpha * 0.36, 0.06, 0.24).toFixed(3),
      "--wg-focus-panel-fill-soft-alpha": clampNumber(bgAlpha * 0.18, 0.03, 0.12).toFixed(3),
      "--wg-focus-panel-highlight-alpha": clampNumber(bgAlpha * 0.18, 0.025, 0.12).toFixed(3),
      "--wg-focus-panel-highlight-soft-alpha": clampNumber(bgAlpha * 0.08, 0.012, 0.055).toFixed(3),
      "--wg-focus-panel-pad-x": `${clampNumber(16 * uiScale, 12, 21).toFixed(1)}px`,
      "--wg-focus-panel-pad-y": `${clampNumber(12 * uiScale, 8.5, 15).toFixed(1)}px`,
      "--wg-focus-panel-input-pad-x": `${clampNumber(10 * uiScale, 8, 13).toFixed(1)}px`,
      "--wg-focus-panel-input-pad-y": `${clampNumber(7.5 * uiScale, 6, 10).toFixed(1)}px`,
      "--wg-focus-panel-title-size": `${clampNumber(17 * uiScale, 13, 20).toFixed(1)}px`,
      "--wg-focus-panel-body-size": `${clampNumber(15 * uiScale, 12, 18).toFixed(1)}px`,
      "--wg-focus-panel-meta-size": `${clampNumber(10.5 * uiScale, 8.5, 12.5).toFixed(1)}px`,
      "--wg-focus-panel-input-size": `${clampNumber(13 * uiScale, 11, 16).toFixed(1)}px`,
      "--wg-focus-panel-button-size": `${clampNumber(32 * uiScale, 26, 38).toFixed(1)}px`,
      "--wg-focus-panel-step-size": `${clampNumber(24 * uiScale, 22, 28).toFixed(1)}px`,
      "--wg-focus-panel-icon-size": `${clampNumber(16 * uiScale, 13, 19).toFixed(1)}px`,
      "--wg-focus-panel-header-min-height": `${clampNumber(62 * uiScale, 48, 74).toFixed(1)}px`,
    } as CSSProperties;
  }, [
    focusPanelSettings.eventActorScale,
    focusPanelSettings.eventFloorY,
    focusPanelSettings.opacity,
    focusPanelSettings.size,
    hudFrameSize.height,
    hudFrameSize.width,
  ]);

  useEffect(() => {
    if (isCreatorMode) return;
    setSceneRefreshComposerOpen(false);
    setCharacterLayerPanelOpen(false);
    setDialogueToolsOpen(false);
    setEditingHotspotId(null);
    setPendingDeleteHotspotId(null);
    hotspotDragRef.current = null;
    dialogueBubbleDragRef.current = null;
    setHotspotDragId(null);
    setDialogueBubbleDragId(null);
  }, [isCreatorMode]);

  useEffect(() => {
    setFollowPositionOpen(false);
    if (regionSelectMode) {
      cancelRegionSelection();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene.id, sceneMapOpen]);

  useEffect(() => {
    if (focusHotspotId) {
      setFollowPositionOpen(false);
    }
  }, [focusHotspotId]);

  useEffect(() => {
    if (!regionSelectMode) return;
    const previousOverflow = document.body.style.overflow;
    const previousTouchAction = document.body.style.touchAction;
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.touchAction = previousTouchAction;
    };
  }, [regionSelectMode]);

  const generationTitle =
    generationPhase === "region_submit"
      ? "正在提交入口"
      : generationPhase === "region"
      ? "正在分析框选区域"
      : generationPhase === "dialogue"
        ? "正在生成互动"
        : generationPhase === "character_package"
          ? "正在生成场景人物分层"
          : getLoaderTexts().title;
  const layerSummary = useMemo(() => {
    const playerVisibleHotspots = versionScopedHotspots.filter((hotspot) =>
      isPlayerVisibleHotspot(
        hotspot,
        activeImageId,
        latestCharacterPackageId,
        hotspotsById,
        characterVisibilityContext,
        activeImageEquivalentIds,
      ),
    );
    const layerCounts = versionScopedHotspots.reduce(
      (counts, hotspot) => {
        const kind = getHotspotLayerKind(hotspot);
        counts[kind] += 1;
        return counts;
      },
      {
        navigation: 0,
        dialogue: 0,
        observation: 0,
        visual_state: 0,
        system_hidden: 0,
      } satisfies Record<SceneLayerKind, number>,
    );
    const inactiveLinkedDialogueCount = versionScopedHotspots.filter((hotspot) =>
      linkedPatchIsHidden(hotspot, hotspotsById, characterVisibilityContext),
    ).length;
    const inactiveVisualStateCount = versionScopedHotspots.filter(
      (hotspot) =>
        hotspot.type === "visual_patch" &&
        hotspot.characterStatePackageId &&
        !worldCharacterAllowsHotspot({
          hotspot,
          ...characterVisibilityContext,
          hotspotsById,
        }),
    ).length;
    const archivedPackageIds = new Set(
      allSceneHotspots
        .filter((hotspot) =>
          isArchivedCharacterPackageHotspot(hotspot, latestCharacterPackageId),
        )
        .map((hotspot) => hotspot.characterStatePackageId)
        .filter((id): id is string => Boolean(id)),
    );
    const hiddenStatusItems = statusPanel.enabled
      ? statusPanel.items.filter((item) => item.visible === false)
      : [];
    const hiddenHotspots = versionScopedHotspots
      .filter(
        (hotspot) =>
          hotspot.visible === false ||
          linkedPatchIsHidden(hotspot, hotspotsById, characterVisibilityContext) ||
          (hotspot.type === "visual_patch" &&
            hotspot.characterStatePackageId &&
            !worldCharacterAllowsHotspot({
              hotspot,
              ...characterVisibilityContext,
              hotspotsById,
            })),
      )
      .slice(0, 5);
    const worldCharacterList = Object.values(worldCharacters);
    const sceneWorldCharacters = worldCharacterList.filter((character) =>
      character.currentSceneId
        ? character.currentSceneId === currentScene.id
        : character.currentLocationKey === currentScene.locationKey,
    );
    const latestPackageHotspots = latestCharacterPackageId
      ? allSceneHotspots.filter(
          (hotspot) => hotspot.characterStatePackageId === latestCharacterPackageId,
        )
      : [];
    const latestPackageMaterialImage = latestCharacterPackageId
      ? currentScene.imageVariants.find((image) => image.id === latestCharacterPackageId)
      : undefined;
    const latestPackageCleanImage = latestPackageMaterialImage?.sourceImageId
      ? currentScene.imageVariants.find(
          (image) => image.id === latestPackageMaterialImage.sourceImageId,
        )
      : undefined;
    const latestPackageVisualStates = latestPackageHotspots.filter(
      (hotspot) => hotspot.type === "visual_patch",
    );
    const latestPackageSource = latestPackageHotspots.some((hotspot) =>
      String(hotspot.createdByAction || "").startsWith("自动"),
    )
      ? "自动"
      : latestPackageHotspots.length > 0
        ? "手动"
        : "";

    return {
      playerVisibleHotspots: playerVisibleHotspots.length,
      layerCounts,
      inactiveLinkedDialogueCount,
      inactiveVisualStateCount,
      activeVisualPatchCount: compositionHotspots.filter(
        (hotspot) => hotspot.patchVisible !== false,
      ).length,
      hiddenStatusItems,
      archivedPackageCount: archivedPackageIds.size,
      hiddenHotspots,
      worldCharacterCount: worldCharacterList.length,
      sceneWorldCharacters,
      latestPackage: latestCharacterPackageId
        ? {
            id: latestCharacterPackageId,
            source: latestPackageSource,
            visualStates: latestPackageVisualStates.length,
            visibleStates: latestPackageVisualStates.filter(
              (hotspot) =>
                worldCharacterAllowsHotspot({
                  hotspot,
                  ...characterVisibilityContext,
                  hotspotsById,
                }),
            ).length,
            dialogueHotspots: latestPackageHotspots.filter(
              (hotspot) => hotspot.type === "dialogue",
            ).length,
            visualStateHotspots: latestPackageVisualStates,
            materialImageUrl: latestPackageMaterialImage?.url,
            cleanBackgroundImageUrl: latestPackageCleanImage?.url,
          }
        : null,
    };
  }, [
    activeImageEquivalentIds,
    activeImageId,
    allSceneHotspots,
    characterVisibilityContext,
    compositionHotspots,
    currentScene.imageVariants,
    currentScene.id,
    currentScene.locationKey,
    hotspotsById,
    latestCharacterPackageId,
    statusPanel,
    versionScopedHotspots,
    worldCharacters,
  ]);
  const activeBaseImageUrl =
    ownedImageVariants.find((image) => image.id === activeImageId)?.url ||
    imageVariants.find((image) => image.id === activeImageId)?.url ||
    ownedCurrentSegmentImage?.url ||
    ownedImageVariants[ownedImageVariants.length - 1]?.url ||
    currentSegmentImage?.url ||
    imageVariants[imageVariants.length - 1]?.url ||
    currentImageUrl;
  const visiblePatchSignature = effectiveDisplayCompositionHotspots
    .filter((hotspot) => hotspot.type === "visual_patch" && hotspot.patchImageUrl && hotspot.patchTextureRect)
    .map((hotspot) =>
      [
        hotspot.id,
        hotspot.patchVisible !== false ? "1" : "0",
        hotspot.patchImageUrl?.slice(0, 36) || "",
        hotspot.patchTextureRect?.x,
        hotspot.patchTextureRect?.y,
        hotspot.patchTextureRect?.width,
        hotspot.patchTextureRect?.height,
        hotspot.patchTextureRect?.wraps ? "w" : "",
      ].join(":"),
    )
    .join("|");
  const currentSceneDisplaySourceKey = [
    currentScene.id,
    activeImageId || "no-image",
    effectiveCurrentImageUrl || "no-src",
    characterCapacityPreviewSample?.id || "no-capacity-preview",
    characterCapacityPreviewCandidateId || "clean-background",
    visiblePatchSignature || "no-patch",
  ].join("::");
  const roundVisualKey = [
    currentScene.id,
    currentImageIndex,
    activeImageId || "no-image",
  ].join("::");
  // A composed panorama can be a multi-megabyte data URL. Reuse the same
  // readiness key during unrelated HUD, dialogue and transition updates.
  const currentSceneVisualKey = useMemo(() => [
    currentSceneDisplaySourceKey,
    roundVisualKey,
    sceneDisplayImageUrl || "no-display-src",
  ].join("::"), [currentSceneDisplaySourceKey, roundVisualKey, sceneDisplayImageUrl]);
  const isCurrentSceneDisplaySource =
    Boolean(sceneDisplayImageUrl) && sceneDisplaySourceKey === currentSceneDisplaySourceKey;
  const isSceneDisplayFromCurrentScene =
    sceneDisplaySourceKey.split("::", 1)[0] === currentScene.id;
  const isCurrentSceneVisualReady =
    settings.enablePanorama === false
      ? Boolean(currentImageUrl)
      : isCurrentSceneDisplaySource && readySceneVisualKey === currentSceneVisualKey;
  const isCurrentSceneVisualRendered =
    isCurrentSceneDisplaySource && renderedSceneVisualKey === currentSceneVisualKey;
  const isTransitionTargetReached = Boolean(
    sceneTransitionCue && (
      sceneTransitionCue.mode === "map-zoom"
        ? Boolean(sceneTransitionCue.targetSceneId) && currentScene.id === sceneTransitionCue.targetSceneId
        : currentScene.id !== sceneTransitionCue.sourceSceneId &&
          (!sceneTransitionCue.targetSceneId || currentScene.id === sceneTransitionCue.targetSceneId)
    ),
  );
  const isTransitionVisualReady = Boolean(
    !sceneTransitionCue ||
      (isTransitionTargetReached &&
        (isCurrentSceneVisualRendered ||
          (settings.enablePanorama === false && isCurrentSceneVisualReady))),
  );
  const shouldRenderSceneDisplay = Boolean(
    sceneDisplayImageUrl &&
      (characterCapacityPreviewSample ||
        isSceneDisplayFromCurrentScene ||
        (sceneTransitionCue && !isTransitionVisualReady)),
  );

  useSceneTransitionAnimation({ sceneTransitionStageRef, sceneTransitionCoverRef, sceneTransitionFrameRef, sceneTransitionCue, sceneMapPanelRef, sceneTransitionNonceRef, sceneTransitionProgressRef, sceneTransitionFinishStartedAtRef, sceneTransitionTimerRef, setSceneMapOpen, setSceneTransitionCue, isTransitionVisualReady });
  const sceneMapIndex = useMemo(
    () => buildSceneMapIndex(sceneHistory, currentScene, sceneMapNodes, worldExtensions.illustratedRegionMaps),
    [sceneHistory, currentScene, sceneMapNodes, worldExtensions.illustratedRegionMaps],
  );
  const { illustratedRegionMaps, illustratedMapVisitedSceneIds } = sceneMapIndex;
  const mapSpaces = worldExtensions.mapSpaces || [];
  const mapPortals = worldExtensions.mapPortals || [];
  const layeredMapSpaces = mapSpaces.length
    ? mapSpaces
    : activeScenario.mapSpaces || [];
  const layeredPlanningRegions = activeScenario.mapRegions || [];
  const currentSceneRegionId = String(
    (currentScene.state?.flags as Record<string, unknown> | undefined)?.presetRegionId || "",
  );
  const currentSceneMapTile =
    findIllustratedMapTileForScene(illustratedRegionMaps, currentScene.id) ||
    illustratedRegionMaps.find((tile) => tile.regionId === currentSceneRegionId) ||
    null;
  const currentSceneMapSpaceId = currentSceneMapTile?.mapSpaceId || ROOT_MAP_SPACE_ID;
  const currentScenePlanningRegion = layeredPlanningRegions.find(
    (region) => region.id === (currentSceneMapTile?.regionId || currentSceneRegionId),
  );
  const currentSceneMapSpace = layeredMapSpaces.find(
    (space) => space.id === currentSceneMapSpaceId,
  );
  const currentScenePresetLocation = useMemo(() => {
    const presetId = String(
      (currentScene.state?.flags as Record<string, unknown> | undefined)?.presetLocationId || "",
    ).trim();
    const list = activeScenario.presetLocations || [];
    if (presetId) {
      const byId = list.find((loc) => loc.id === presetId);
      if (byId) return byId;
    }
    const cleanTitle = String(currentScene.title || "").trim();
    return list.find((loc) => loc.name === cleanTitle) || null;
  }, [activeScenario.presetLocations, currentScene]);
  const scenarioRegionLightModes = useMemo(
    () => extractScenarioRegionLightModes(activeScenario),
    [activeScenario],
  );
  const sceneLightResolution = useMemo(
    () =>
      resolveSceneLightMode({
        sceneLightMode: currentScene.lightMode ?? currentScenePresetLocation?.lightMode ?? null,
        sceneFixedLight: currentScene.fixedLight ?? currentScenePresetLocation?.fixedLight ?? null,
        regionId: currentSceneMapTile?.regionId || currentSceneRegionId || currentScenePresetLocation?.regionId || null,
        regionLightModes: scenarioRegionLightModes,
        spaceKind: currentSceneMapSpace?.kind ?? null,
        sceneName: currentScenePresetLocation?.name || currentScene.title,
        sceneDescription: currentScenePresetLocation?.description || currentScene.subtitle,
        spaceType: currentScenePresetLocation?.visualFacts?.spaceType || null,
        floorLabel: currentScenePresetLocation?.floorLabel || currentScenePlanningRegion?.floorLabel || null,
        worldTimeOfDay: activeScenario.worldTimeOfDay || null,
      }),
    [
      activeScenario.worldTimeOfDay,
      currentScene.fixedLight,
      currentScene.lightMode,
      currentScene.subtitle,
      currentScene.title,
      currentSceneMapSpace?.kind,
      currentSceneMapTile?.regionId,
      currentScenePlanningRegion?.floorLabel,
      currentScenePresetLocation,
      currentSceneRegionId,
      scenarioRegionLightModes,
    ],
  );
  const [sceneLightingUserOverride, setSceneLightingUserOverride] = useState<boolean | null>(null);
  const [sceneTimePreviewMinutes, setSceneTimePreviewMinutes] = useState<number | null>(null);
  const [sceneLightingPopoverOpen, setSceneLightingPopoverOpen] = useState(false);
  const [sceneLightingPreviewExpanded, setSceneLightingPreviewExpanded] = useState(false);
  const [panoramaResumeNonce, setPanoramaResumeNonce] = useState(0);
  const prevSceneMapOpenRef = useRef(sceneMapOpen);
  useEffect(() => {
    if (prevSceneMapOpenRef.current && !sceneMapOpen) {
      setPanoramaResumeNonce((n) => n + 1);
    }
    prevSceneMapOpenRef.current = sceneMapOpen;
  }, [sceneMapOpen]);
  const [sceneLightingStatus, setSceneLightingStatus] = useState<PanoramaLightingRuntimeStatus>({ phase: "off" });
  const sceneLightingPopoverRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setSceneLightingUserOverride(null);
    setSceneTimePreviewMinutes(null);
    setSceneLightingPopoverOpen(false);
  }, [activeScenario.id]);
  useEffect(() => {
    if (!sceneLightingPopoverOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!sceneLightingPopoverRef.current?.contains(event.target as Node)) {
        setSceneLightingPopoverOpen(false);
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [sceneLightingPopoverOpen]);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const topMenuRef = useRef<HTMLDivElement | null>(null);
  const [dialogueOverflowOpen, setDialogueOverflowOpen] = useState(false);
  const dialogueOverflowRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setDialogueOverflowOpen(false);
  }, [focusHotspotId, currentScene.id]);
  useEffect(() => {
    if (!topMenuOpen) return;
    const handlePointerDown = (event: globalThis.PointerEvent) => {
      if (!topMenuRef.current?.contains(event.target as Node)) {
        setTopMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTopMenuOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [topMenuOpen]);
  useEffect(() => {
    if (!dialogueOverflowOpen) return;
    const handlePointerDown = (event: globalThis.PointerEvent) => {
      if (!dialogueOverflowRef.current?.contains(event.target as Node)) {
        setDialogueOverflowOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDialogueOverflowOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [dialogueOverflowOpen]);
  const sceneDynamicLightingEnabled =
    sceneLightResolution.lightMode === "world" &&
    (sceneLightingUserOverride !== null
      ? sceneLightingUserOverride
      : Boolean(settings.enablePanoramaDayNightLighting));
  const liveStreamTimePassReached =
    sceneEventGenerating && hasStreamedTimePassMarker(sceneEventStreamingText);
  const worldTimePhase = useMemo(
    () =>
      describeWorldTimePhase(
        runtimeState.totalMinutes + (liveStreamTimePassReached ? DEFAULT_INTERACTION_MINUTES : 0),
      ),
    [runtimeState.totalMinutes, liveStreamTimePassReached],
  );
  const nextEraPhaseAdvance = useMemo(
    () => computeNextEraPhaseAdvance(runtimeState.totalMinutes),
    [runtimeState.totalMinutes],
  );
  const sleepUntilMorningAdvance = useMemo(
    () => computeSleepUntilMorningAdvance(runtimeState.totalMinutes),
    [runtimeState.totalMinutes],
  );
  const effectiveSceneMinutes =
    sceneTimePreviewMinutes !== null && sceneDynamicLightingEnabled
      ? sceneTimePreviewMinutes
      : runtimeState.totalMinutes;
  const sceneCelestialState = useMemo(
    () => evaluatePanoramaCelestial(effectiveSceneMinutes),
    [effectiveSceneMinutes],
  );
  const isSceneDynamicLightingLive =
    sceneDynamicLightingEnabled && sceneLightingStatus.phase === "ready";
  const portraitAmbientFilter = useMemo(
    () => computePortraitDayNightFilter(effectiveSceneMinutes, isSceneDynamicLightingLive),
    [effectiveSceneMinutes, isSceneDynamicLightingLive],
  );
  const sceneLightingSoftenBaked = useMemo(
    () => shouldSoftenBakedShadows(currentScenePresetLocation?.imagePromptHint || currentScene.imagePrompt),
    [currentScene.imagePrompt, currentScenePresetLocation?.imagePromptHint],
  );
  const visibleCharacterPatchMasks = useMemo(
    () =>
      effectiveDisplayCompositionHotspots
        .filter(
          (hotspot) =>
            hotspot.type === "visual_patch" &&
            hotspot.patchVisible !== false &&
            hotspot.patchImageUrl &&
            hotspot.patchTextureRect,
        )
        .map((hotspot) => ({
          id: hotspot.id,
          patchImageUrl: hotspot.patchImageUrl!,
          patchSilhouetteUrl: hotspot.patchSilhouetteUrl,
          patchTextureRect: hotspot.patchTextureRect!,
        })),
    [effectiveDisplayCompositionHotspots],
  );
  const panoramaDayNightLighting = useMemo(
    () => ({
      enabled: sceneDynamicLightingEnabled,
      totalMinutes: effectiveSceneMinutes,
      sourceImageUrl: effectiveCurrentImageUrl || currentImageUrl,
      characterPatches: visibleCharacterPatchMasks,
      softenBakedShadows: sceneLightingSoftenBaked,
      onStatusChange: setSceneLightingStatus,
    }),
    [
      currentImageUrl,
      effectiveCurrentImageUrl,
      effectiveSceneMinutes,
      sceneDynamicLightingEnabled,
      sceneLightingSoftenBaked,
      visibleCharacterPatchMasks,
    ],
  );
  const currentRegionDisplayName =
    currentSceneMapTile?.name || currentScenePlanningRegion?.name || currentSceneDisplayTitle;
  const currentMapSpaceTiles = illustratedRegionMaps.filter(
    (tile) => (tile.mapSpaceId || ROOT_MAP_SPACE_ID) === currentSceneMapSpaceId,
  );
  const { runtimeRegionAdjacentTargets, selectedRuntimeRegionTarget } = useRuntimeRegionTargets({ currentSceneMapTile, illustratedRegionMaps, currentSceneMapSpaceId, runtimeRegionTargetGrid });

  const activeMapSpace = layeredMapSpaces.find((space) => space.id === activeMapSpaceId) || layeredMapSpaces[0];
  const showMapToolbar = sceneMapOpen && sceneMapViewMode !== "layered";
  const mapSpaceBreadcrumb = useMemo(() => {
    if (!showMapToolbar) return [];
    const byId = new globalThis.Map<string, (typeof layeredMapSpaces)[number]>(
      layeredMapSpaces.map((space) => [space.id, space] as const),
    );
    const path: Array<(typeof layeredMapSpaces)[number]> = [];
    let cursor = activeMapSpace;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor.id)) {
      path.unshift(cursor);
      seen.add(cursor.id);
      cursor = cursor.parentSpaceId ? byId.get(cursor.parentSpaceId) : undefined;
    }
    return path;
  }, [showMapToolbar, layeredMapSpaces, activeMapSpace]);
  useSceneMapSpaceSelection({ sceneMapOpen, setActiveMapSpaceId, currentSceneMapSpaceId });
  const paintedLayers = useSceneDisplayComposition({ effectiveCurrentImageUrl, sceneTransitionCue, sceneDisplayImageUrl, setSceneDisplayImageUrl, setVisiblePatchCompositeUrl, setSceneDisplaySourceKey, currentSceneDisplaySourceKey, effectiveDisplayCompositionHotspots, visiblePatchCompositeUrlRef, visiblePatchSignature });

  useSceneVisualReadyFallback({ setReadySceneVisualKey, visualReadyFallbackTimerRef, isCurrentSceneDisplaySource, currentSceneVisualKey });

  const needsLayerLighting = isCreatorMode && (characterLayerPanelOpen || characterLayer.visible);
  useCharacterSceneLighting({ enabled: needsLayerLighting, sceneDisplayImageUrl, currentImageUrl, setCharacterSceneLighting });
  const [dailyModalState, setDailyModalState] = useState<{
    open: boolean;
    mode: DailyChronicleModalMode;
    autoTriggered: boolean;
    initialSettingsOpen?: boolean;
  }>({ open: false, mode: "book", autoTriggered: false, initialSettingsOpen: false });
  const includeConnections = sceneMapOpen || dailyModalState.open;
  const mapGraph = useMemo(() => buildSceneMapGraph({
    index: sceneMapIndex, currentScene, sceneMapEdges, activeWorldSaveId, activeScenario,
    sceneMapScope, sceneMapRegionId, sceneHotspots, getSceneDisplayTitle,
    includeConnections, mapPortals: worldExtensions.mapPortals,
  }), [
    sceneMapIndex, currentScene, sceneMapEdges, activeWorldSaveId, activeScenario,
    sceneMapScope, sceneMapRegionId, sceneHotspots, getSceneDisplayTitle,
    includeConnections, worldExtensions.mapPortals,
  ]);
  const {
    graphMapNodes, isSceneMapNodeVisited, mapNodeBySceneId, currentMapNodeId,
    visibleMapEdges, map3DNodes, illustratedMapConnections, currentRegionId,
    availableSceneMapRegions, activeRegionId, regionScopedMap3DNodes,
    regionIdsWithMapNodesKey, fallbackSceneMapRegionId,
  } = mapGraph;
  useSceneMapRegionSelection({ regionIdsWithMapNodesKey, setSceneMapRegionId, fallbackSceneMapRegionId, currentRegionId, setSelectedSceneMapNodeId, currentMapNodeId });

  const shouldShowRegionScope = sceneMapScope === "region" && regionScopedMap3DNodes.length > 0;
  const effectiveSceneMapScope =
    sceneMapScope === "region" && !shouldShowRegionScope ? "allLocations" : sceneMapScope;
  const availableSceneMapScopes: SceneMapScope[] = sceneMapViewMode === "illustrated"
    ? ["allLocations", "region"]
    : ["regions", "allLocations", "region"];
  useSceneMapScopeSync({ sceneMapViewMode, sceneMapScope, setSceneMapScope });
  const hoveredNavigationTargetLabel = navigationTargetLabel(sceneHotspots, hoveredHotspotId, map3DNodes);
  const normalizedSceneMapSearchQuery = showMapToolbar ? normalizeMapLocationKey(sceneMapSearchQuery) : "";
  const activeSceneMapSearchResults = useMemo(() => {
    if (!normalizedSceneMapSearchQuery) return [];
    const nodes = effectiveSceneMapScope === "regions" ? mapGraph.worldMapRegionGraph.nodes
      : effectiveSceneMapScope === "allLocations" ? map3DNodes : regionScopedMap3DNodes;
    return nodes.filter(node => (effectiveSceneMapScope !== "regions" || !node.id.startsWith(REGION_SPACE_NODE_PREFIX))
      && normalizeMapLocationKey(node.label).includes(normalizedSceneMapSearchQuery));
  }, [effectiveSceneMapScope, mapGraph, map3DNodes, regionScopedMap3DNodes, normalizedSceneMapSearchQuery]);
  const activeSceneMapSearchPlaceholder =
    effectiveSceneMapScope === "regions"
      ? "搜索区域"
      : effectiveSceneMapScope === "allLocations"
        ? "搜索全部地点"
        : "搜索当前区域地点";
  const activeSceneMapCountLabel = useMemo(() => {
    if (!showMapToolbar) return "";
    const tiles = illustratedRegionMaps.filter(tile =>
      (tile.mapSpaceId || ROOT_MAP_SPACE_ID) === (activeMapSpace?.id || ROOT_MAP_SPACE_ID)
      && (effectiveSceneMapScope !== "region" || !activeRegionId || tile.regionId === activeRegionId));
    const scenes = new Set(tiles.flatMap(tile => tile.markers.map(marker => marker.sceneId).filter(Boolean)));
    return `${tiles.length} 个区域 · ${scenes.size} 个地点`;
  }, [showMapToolbar, illustratedRegionMaps, activeMapSpace, effectiveSceneMapScope, activeRegionId]);
  const { selectSceneMapRegion, openSceneMapFromDock: openSceneMapFromDockRaw } = useSceneMapControls({ setSceneMapRegionId, setSceneMapScope, setSelectedSceneMapNodeId, graphMapNodes, setSceneMapViewMode, setSceneMapOpen });
  const openSceneMapFromDock = () => {
    if (focusHotspotId) {
      void closeFocusHotspot(focusHotspot);
    }
    setDialogueOverflowOpen(false);
    openSceneMapFromDockRaw();
  };

  const isNavigationHotspotUnvisited = (hotspot: SceneHotspot) => {
    if (hotspot.type !== "entrance" && hotspot.type !== "return") return false;
    if (hotspot.generationStatus === "generating" || hotspot.generationStatus === "failed") {
      return true;
    }
    if (!hotspot.targetSceneId) return false;
    const targetNode = mapNodeBySceneId.get(hotspot.targetSceneId);
    return !isSceneMapNodeVisited(targetNode);
  };

  const readPanoramaPosition = panoramaView.read;



  const { handlePanoramaVisualReady, handlePanoramaUserInput } = usePanoramaVisualCallbacks({ roundVisualKey, sceneDisplayImageUrl, isCurrentSceneDisplaySource, setReadySceneVisualKey, currentSceneVisualKey, setRenderedSceneVisualKey, recordingFocusHotspotId, sceneHotspots, currentScene, recordingFocusCueRef, cueCameraToHotspot });



  const { clearDrawing, cancelDrawing, stopRegionSelection, cancelRegionSelection: cancelRegionSelectionRaw, startRegionSelection, handleRegionPointerDown, handleRegionPointerMove, handleRegionPointerEnd } = useRegionSelectionActions({
    photo: selectingPhoto ? {
      src: sceneDisplayImageUrl || currentImageUrl || "",
      attach: images => { setScenePhotos(images); setSelectingPhoto(false); setPhotoTool(null); },
    } : undefined,
    tool: photoTool || regionTool, setRegionSelectMode, setRegionDragRect, setSelectedRegionIntent, setRegionIntentPulse, setRuntimeRegionTargetGrid, regionDragRef, setRegionDraft, setRegionInput, setRegionCaptureError, setStreamCollapsed, setRuntimeRegionExpansionMode, currentScene, currentSceneMapTile, regionWorldRef, sceneViewportRef, isGenerating, panoramaProjection, readPanoramaPosition, currentImageUrl });

  const leavePhotoSelection = () => {
    clearDrawing();
    setPhotoTool(null);
    setSelectingPhoto(false);
  };
  useEffect(() => {
    setScenePhotos(undefined);
    setInviting(false);
    if (selectingPhoto) leavePhotoSelection();
  }, [currentScene.id, sceneEventPerformance?.id, sceneEventSelectedParticipantId]);

  const cancelRegionSelection = () => {
    setPendingObjectInteractionCharacterId(null);
    cancelRegionSelectionRaw();
  };

  useEffect(() => {
    setFollowPositionOpen(false);
    if (regionSelectMode) {
      cancelRegionSelection();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene.id, sceneMapOpen]);

  useEffect(() => {
    if (focusHotspotId) {
      setFollowPositionOpen(false);
    }
  }, [focusHotspotId]);

  useEffect(() => {
    if (!regionSelectMode && !selectingPhoto) return;
    const handleEscapeRegionSelect = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      playUiSound("close");
      if (selectingPhoto) leavePhotoSelection();
      else cancelRegionSelection();
    };
    window.addEventListener("keydown", handleEscapeRegionSelect, true);
    return () => window.removeEventListener("keydown", handleEscapeRegionSelect, true);
  }, [regionSelectMode, selectingPhoto]);

  const startObjectInteractionBoxSelect = (characterId?: string | null) => {
    if (isGenerating || sceneEventGenerating) return;
    playUiSound("select");
    if (focusHotspotId) {
      closeFocusHotspot();
    }
    setPendingObjectInteractionCharacterId(characterId || null);
    startRegionSelection();
  };

  // Launched directly from a character's "互动景物" button: once a box is drawn, pre-select "dialogue" (互动景物/对象) so the player can immediately type their action.
  useEffect(() => {
    if (regionDraft && pendingObjectInteractionCharacterId && !selectedRegionIntent) {
      setSelectedRegionIntent("dialogue");
    }
  }, [regionDraft, pendingObjectInteractionCharacterId, selectedRegionIntent, setSelectedRegionIntent]);

  useEffect(() => {
    setPendingObjectInteractionCharacterId(null);
  }, [currentScene.id]);











  const { submitRegionAction } = useRuntimeRegionSubmission({ reviewMode, regionDraft, isGenerating, isPlanningRegionInteraction, runtimeRegionExpansionMode, currentSceneMapTile, setRegionCaptureError, selectedRuntimeRegionTarget, currentSceneMapSpaceId, runtimeRegionChildSpaceName, runtimeRegionPortalDirection, runtimeRegionPortalLabel, runtimeRegionPortalVisibleFeature, pulseRegionIntent, handleRegionAction, visiblePatchCompositeUrl, sceneDisplayImageUrl, currentImageUrl, activeBaseImageUrl, activeImageId, readPanoramaPosition, runtimeRegionSize, runtimeRegionLocationDescriptions, stopRegionSelection, setRegionDraft, setRegionInput, setSelectedRegionIntent, setStreamCollapsed });

  const submitDialogueHotspot = async (interactionText: string) => {
    if (!regionDraft || isGenerating || isPlanningRegionInteraction) return;
    const actionText = interactionText.trim() || regionIntentMeta.dialogue.defaultAction;
    playUiSound("confirm");
    pulseRegionIntent("dialogue");
    setRegionCaptureError(null);
    setIsPlanningRegionInteraction(true);
    try {
      const requestEventBoard = compactEventBoardForContextBudget(eventBoard, {
        settings,
        extraTokenEstimate: estimateTextTokens({
          source: "region_interaction_hotspot",
          actionText,
          currentScene: {
            id: currentScene.id,
            title: currentScene.title,
            locationKey: currentScene.locationKey,
            narrativeText: currentScene.narrativeText,
          },
          sceneHistory: sceneHistory.slice(-5).map((scene) => ({
            id: scene.id,
            title: scene.title,
            locationKey: scene.locationKey,
            narrativeText: scene.narrativeText,
          })),
          selection: regionDraft.selection,
          worldPosition: regionDraft.worldPosition,
          worldBounds: regionDraft.worldBounds,
        }),
      });
      const plan = await planRegionInteractionHotspot({
        currentScene,
        sceneHistory,
        settings,
        activeScenario,
        statusValues,
        worldState,
        worldCharacters,
        eventBoard: requestEventBoard,
        regionAction: {
          actionType: "custom",
          actionText,
          regionImage: regionDraft.regionImage,
          fullImage: regionDraft.fullImage,
          markedImage: regionDraft.markedImage,
          visibleImageUrl: await panoramaRequestUrl(visiblePatchCompositeUrl || sceneDisplayImageUrl || currentImageUrl),
          activeImageUrl: activeBaseImageUrl,
          activeImageId,
          regionImageSize: regionDraft.regionImageSize,
          selection: regionDraft.selection,
          worldPosition: regionDraft.worldPosition,
          worldBounds: regionDraft.worldBounds,
          viewState: readPanoramaPosition(),
        },
      });
      // 框出来的人如果就是世界里已有的人物，热点要挂到她本人身上：
      // 这样她跟着你走、或去了别处时，这个点会照常让位，不会变成第二个她。
      const framedWorldEntry =
        plan.entityKind === "character" && plan.entityName
          ? findWorldCharacterEntryForHotspot(
              { characterName: plan.entityName, entityName: plan.entityName, entityKind: "character", label: plan.entityName } as SceneHotspot,
              worldCharacters,
            )
          : null;
      const framedWorldCharacterId = framedWorldEntry?.[1] ? framedWorldEntry[0] : undefined;
      // 框到的是正跟着你的人：她已经在台上了，不再新建一个会立刻被藏起来的点，
      // 直接和她开聊，把玩家刚打的这句放进输入框。
      if (framedWorldCharacterId && isFollowingPlayer(worldCharacters[framedWorldCharacterId])) {
        const follower = worldCharacters[framedWorldCharacterId];
        openPresenceCharacterInteraction({
          id: framedWorldCharacterId,
          name: follower.name,
          stateLabel: follower.currentStateLabel ?? null,
        });
        const typed = interactionText.trim();
        if (typed) window.setTimeout(() => setSceneEventInput(typed), 0);
        stopRegionSelection();
        setRegionDraft(null);
        setRegionInput("");
        setSelectedRegionIntent(null);
        setStreamCollapsed(false);
        return;
      }
      const hotspot = addDialogueHotspot({
        characterName: plan.entityName || actionText,
        characterId: framedWorldCharacterId,
        label: plan.label,
        initialText: ["item", "mechanism"].includes(plan.entityKind) ? "" : plan.initialText,
        entityKind: plan.entityKind,
        entityName: plan.entityName,
        interactionMode: plan.interactionMode,
        selection: regionDraft.selection,
        baseImageId: activeImageId,
        focusReferenceImageUrl: ["item", "mechanism"].includes(plan.entityKind)
          ? await persistClientImage(regionDraft.regionImage, "interaction_object")
          : regionDraft.regionImage,
        focusReferenceImageSize: regionDraft.regionImageSize,
        worldPosition: regionDraft.worldPosition,
        worldBounds: regionDraft.worldBounds,
        focusVisualKind: plan.focusVisualKind,
        focusDisplayMode: plan.focusDisplayMode,
        objectClass: plan.objectClass,
        pickupMode: plan.pickupMode,
        pickupDisabledReason: plan.pickupDisabledReason,
        pickupItemId: plan.pickupItemId,
        pickupItemName: plan.pickupItemName,
        pickupItemType: plan.pickupItemType,
        pickupQuantity: plan.pickupQuantity,
        pickupDescription: plan.pickupDescription,
        pickupUsable: plan.pickupUsable,
        pickupRemoveHotspot: plan.pickupRemoveHotspot,
      });
      if (hotspot) {
        if (["item", "mechanism"].includes(hotspot.entityKind || "")) {
          const typedAction = interactionText.trim();
          setObjectInteractionTarget({
            sceneId: currentScene.id,
            hotspotId: hotspot.id,
            initialInput: typedAction,
            preferredCharacterId: pendingObjectInteractionCharacterId || undefined,
            autoSubmit: shouldAutoSubmitObjectInteraction(typedAction),
          });
        } else openStageInteractionPerformance(hotspot);
      }
      setPendingObjectInteractionCharacterId(null);
      stopRegionSelection();
      setRegionDraft(null);
      setRegionInput("");
      setSelectedRegionIntent(null);
      setStreamCollapsed(false);
    } catch (error) {
      console.error("Failed to plan region interaction hotspot", error);
      playUiSound("error");
      setRegionCaptureError((error as Error).message || "互动对象识别失败，请稍后重试。");
    } finally {
      setIsPlanningRegionInteraction(false);
    }
  };

  const { handleStreamScroll } = useReadingPanelScroll({ streamScrollRef, streamShouldStickToBottomRef, isGenerating, streamPage, streamPageText });





  useEffect(() => {
    // 离开场景这段聊天本该结束；但如果她正跟着你走，聊天跟着她一起走，不用重新点。
    const focusedCharacterId = transientFocusHotspot
      ? transientFocusHotspot.characterId ||
        findWorldCharacterEntryForHotspot(transientFocusHotspot, worldCharacters)?.[0] ||
        null
      : null;
    if (focusedCharacterId && isFollowingPlayer(worldCharacters[focusedCharacterId])) {
      // 人跟着走了，这段对话的「在哪里」也要跟着换，否则文字模型还以为大家站在上一个场景。
      setSceneEventPerformance((current) =>
        current && current.sceneId !== currentScene.id
          ? { ...current, sceneId: currentScene.id, locationKey: currentScene.locationKey }
          : current,
      );
      return;
    }
    setActiveDialogueHotspotId(null);
    setDialogueInput("");
    setSelectedInventoryByHotspot({});
    setDialogueComposerHotspotId(null);
    setDialogueToolsOpen(false);
    setRuntimeEventVisibleCue(null);
    setFocusHotspotId(null);
  }, [currentScene.id]);

  useEffect(() => {
    if (!dialogueComposerHotspotId) return;
    window.requestAnimationFrame(() => {
      dialogueInputRef.current?.focus();
    });
  }, [dialogueComposerHotspotId]);

  useDefaultHotspotExpansion({ sceneHotspots, setExpandedHotspotIds, updateHotspot, currentScene });

  useSceneEntryCamera({
    settings,
    sceneDisplayImageUrl,
    isCurrentSceneVisualReady,
    currentScene,
    roundVisualKey,
    activeImageId,
    lastSceneEnterCueRef,
    backgroundTaskHotspotFocusHoldUntilRef,
    sceneHotspots,
    hotspotsById,
    readPanoramaPosition,
    cueCameraToPosition,
    suppressed: Boolean(focusHotspotId || sceneEventPerformance || worldState.characterInvitation),
    isDialogueFocusActiveRef: isFocusingDialogueRef,
  });

  const playRuntimeEventPerformanceCue = useCallback(
    (cue: RuntimeEventPerformanceCue) => {
      const line = getRuntimeEventLine(cue);
      const title = cleanRuntimeEventText(cue.title || cue.anchorName || "新的事件", 80);
      const shouldOpenSceneEventPerformance =
        cue.source === "runtime_event_mine" || cue.presentation === "event_prompt";
      const openingBoundHotspot =
        cue.source === "opening_first_moment" && cue.hotspotId
          ? sceneHotspots.find((hotspot) => hotspot.id === cue.hotspotId) || null
          : null;
      if (cue.source === "opening_first_moment" && !openingBoundHotspot) {
        setPendingOpeningPerformanceCue(null);
        setRuntimeEventVisibleCue(null);
        consumeRuntimeEventPerformanceCue(cue.id);
        return;
      }
      if (!line && cue.presentation !== "camera_only") {
        consumeRuntimeEventPerformanceCue(cue.id);
        return;
      }

      const targetHotspot =
        openingBoundHotspot || findRuntimeEventHotspotTarget(cue, sceneHotspots, hotspotsById);
      const dialogueHotspot =
        cue.presentation !== "inspect" && targetHotspot
          ? findRuntimeEventDialogueHotspot(targetHotspot, sceneHotspots)
          : null;
      const focusHotspot = dialogueHotspot || targetHotspot;

      const willOpenDeferredStageDialogue =
        !shouldOpenSceneEventPerformance &&
        Boolean(
          dialogueHotspot &&
            canHotspotStartStageInteraction(dialogueHotspot) &&
            (cue.presentation === "dialogue" || !cue.presentation),
        );

      if (focusHotspot && !shouldOpenSceneEventPerformance && !willOpenDeferredStageDialogue) {
        cueCameraToHotspot(focusHotspot, "event-focus", {
          priority: "critical",
          speed: 430,
        });
        flashHotspotFeedback(focusHotspot.id, "open");
        if (
          cue.presentation !== "camera_only" &&
          focusHotspot.type !== "entrance" &&
          focusHotspot.type !== "return"
        ) {
          setFocusHotspotId(focusHotspot.id);
        }
      }

      if (
        shouldOpenSceneEventPerformance &&
        focusHotspot &&
        focusHotspot.type !== "entrance" &&
        focusHotspot.type !== "return"
      ) {
        const launchSceneId = currentScene.id;
        const commitSceneEventPerformance = () => {
          if (currentSceneIdRef.current !== launchSceneId) return;
          const now = Date.now();
          const scriptLines = getRuntimeEventScriptLines(cue);
          const { participants, candidateParticipants } = buildSceneEventScriptedParticipantPool(
            focusHotspot,
            scriptLines,
          );
          const anchorParticipant = participants[0] || createSceneEventParticipantFromHotspot(focusHotspot, 0);
          const openingLine = scriptLines[0] || line || title;
          const scriptedBeats = buildSceneEventBeatsFromScriptLines(
            scriptLines.length ? scriptLines : [openingLine],
            participants,
          );
          const beats: SceneEventBeat[] = scriptedBeats.length
            ? scriptedBeats
            : [
                {
                  id: createSceneEventBeatId("runtime_scene_event_opening"),
                  kind: (anchorParticipant.kind === "character" ? "speech" : "action") as SceneEventBeat["kind"],
                  speakerId: anchorParticipant.kind === "character" ? anchorParticipant.id : undefined,
                  actorId: anchorParticipant.kind === "character" ? undefined : anchorParticipant.id,
                  text: stripSceneEventSpeakerPrefix(openingLine),
                  stageDirections: buildSceneEventStageDirections(participants, anchorParticipant.id, {
                    visibleParticipantIds: [anchorParticipant.id],
                  }),
                } satisfies SceneEventBeat,
              ];

          setActiveDialogueHotspotId(null);
          setDialogueComposerHotspotId(null);
          setDialogueToolsOpen(false);
          setRuntimeEventVisibleCue(null);
          setPendingOpeningPerformanceCue(null);
          setSceneEventError(null);
          setSceneEventGenerating(false);
          setSceneEventInput("");
          setSceneEventBeatIndex(0);
          setSceneEventRevealedTextLength(0);
          setFocusHotspotId(focusHotspot.id);
          const charCount = participants.filter((p) => p.kind === "character").length;
          setSceneEventSelectedParticipantId(charCount > 1 ? GROUP_ADDRESSEE_ID : anchorParticipant.id);
          setSceneEventPerformance({
            id: `runtime_scene_event_${cue.mineId || cue.id}_${now}`,
            source: cue.source || "runtime_event_mine",
            title,
            sceneId: cue.sceneId || currentScene.id,
            locationKey: cue.locationKey || currentScene.locationKey,
            hotspotId: focusHotspot.id,
            directedEventId: cue.directedEventId || `runtime_directed_event_${cue.mineId || cue.id}`,
            directorCardId: cue.cardId || `runtime_director_card_${cue.mineId || cue.id}`,
            playerPrompt: "根据玩家回应继续安排这一场景事件的下一段演出。让角色反应、场景物件和可能的状态变化互相影响。",
            rewardHint: "玩家如果抓住当前事件里的关键风险、线索、关系或物件，可以获得线索、关系改善、任务推进或可记录的世界进展。",
            penaltyHint: "玩家如果无视明显风险、误解角色意图或做出不合适行动，可以让关系、线索或场景风险产生代价。",
            minTurns: cue.minTurns || 2,
            maxTurns: cue.maxTurns || 6,
            turnCount: 0,
            settled: false,
            dialogueHistory: [
              {
                id: createSceneEventBeatId("runtime_scene_event_history"),
                role: "character",
                text: scriptLines.join("\n") || openingLine,
                createdAt: cue.createdAt || now,
              },
            ],
            participants,
            candidateParticipants,
            beats,
            createdAt: cue.createdAt || now,
          });
        };

        flashHotspotFeedback(focusHotspot.id, "open");
        void focusHotspotBeforeDialogue(focusHotspot, {
          holdMs: 360,
          alreadyAlignedHoldMs: 180,
        }).then((aligned) => {
          if (aligned) commitSceneEventPerformance();
        });
      } else if (cue.presentation === "camera_only") {
        setRuntimeEventVisibleCue(null);
      } else if (
        cue.presentation === "dialogue" &&
        dialogueHotspot &&
        canHotspotStartStageInteraction(dialogueHotspot)
      ) {
        const existingHistory = dialogueHotspot.dialogueHistory || [];
        const alreadyHasLine = existingHistory.some(
          (turn) => turn.role !== "player" && turn.text.trim() === line,
        );
        if (!alreadyHasLine) {
          const nextHistory: DialogueTurn[] = [
            ...existingHistory,
            {
              id: `${cue.mineId}_event_line`,
              role: isFocusVisualCharacterTarget(dialogueHotspot)
                ? ("character" as const)
                : ("narration" as const),
              text: line,
              createdAt: cue.createdAt,
            },
          ].slice(-40);
          const directedEventPatch =
            cue.source === "directed_event" || cue.directedEventId || cue.cardId
              ? {
                  directedEventId: cue.directedEventId || dialogueHotspot.directedEventId,
                  directorCardId: cue.cardId || dialogueHotspot.directorCardId,
                  directedEventLocked: false,
                }
              : {};
          updateHotspot(currentScene.id, dialogueHotspot.id, {
            content: line,
            dialogueHistory: nextHistory,
            ...directedEventPatch,
          });
        }
        const launchSceneId = currentScene.id;
        flashHotspotFeedback(dialogueHotspot.id, "open");
        setRuntimeEventVisibleCue(null);
        void focusHotspotBeforeDialogue(dialogueHotspot, {
          holdMs: 360,
          alreadyAlignedHoldMs: 180,
        }).then((aligned) => {
          if (!aligned || currentSceneIdRef.current !== launchSceneId) return;
          openStageInteractionPerformance(dialogueHotspot);
        });
      } else if (cue.presentation === "dialogue" && dialogueHotspot) {
        const patch = appendRuntimeEventLineToHotspot(dialogueHotspot, line);
        if (patch) updateHotspot(currentScene.id, dialogueHotspot.id, patch);
        setExpandedHotspotIds((prev) =>
          prev.includes(dialogueHotspot.id) ? prev : [...prev, dialogueHotspot.id],
        );
        setRuntimeEventVisibleCue(null);
      } else if (cue.presentation === "inspect" && focusHotspot) {
        const patch = appendRuntimeEventLineToHotspot(focusHotspot, line);
        if (patch) updateHotspot(currentScene.id, focusHotspot.id, patch);
        setExpandedHotspotIds((prev) =>
          prev.includes(focusHotspot.id) ? prev : [...prev, focusHotspot.id],
        );
        setRuntimeEventVisibleCue(null);
      } else if (
        !cue.presentation &&
        dialogueHotspot &&
        canHotspotStartStageInteraction(dialogueHotspot)
      ) {
        const existingHistory = dialogueHotspot.dialogueHistory || [];
        const alreadyHasLine = existingHistory.some(
          (turn) => turn.role !== "player" && turn.text.trim() === line,
        );
        if (!alreadyHasLine) {
          const nextHistory: DialogueTurn[] = [
            ...existingHistory,
            {
              id: `${cue.mineId}_event_line`,
              role: isFocusVisualCharacterTarget(dialogueHotspot)
                ? ("character" as const)
                : ("narration" as const),
              text: line,
              createdAt: cue.createdAt,
            },
          ].slice(-40);
          updateHotspot(currentScene.id, dialogueHotspot.id, {
            content: line,
            dialogueHistory: nextHistory,
          });
        }
        const launchSceneId = currentScene.id;
        flashHotspotFeedback(dialogueHotspot.id, "open");
        setRuntimeEventVisibleCue(null);
        void focusHotspotBeforeDialogue(dialogueHotspot, {
          holdMs: 360,
          alreadyAlignedHoldMs: 180,
        }).then((aligned) => {
          if (!aligned || currentSceneIdRef.current !== launchSceneId) return;
          openStageInteractionPerformance(dialogueHotspot);
        });
      } else if (!cue.presentation && dialogueHotspot) {
        const patch = appendRuntimeEventLineToHotspot(dialogueHotspot, line);
        if (patch) updateHotspot(currentScene.id, dialogueHotspot.id, patch);
        setExpandedHotspotIds((prev) =>
          prev.includes(dialogueHotspot.id) ? prev : [...prev, dialogueHotspot.id],
        );
        setRuntimeEventVisibleCue(null);
      } else if (!cue.presentation && focusHotspot?.type === "note") {
        const patch = appendRuntimeEventLineToHotspot(focusHotspot, line);
        if (patch) updateHotspot(currentScene.id, focusHotspot.id, patch);
        setExpandedHotspotIds((prev) =>
          prev.includes(focusHotspot.id) ? prev : [...prev, focusHotspot.id],
        );
        setRuntimeEventVisibleCue(null);
      } else {
        if (
          focusHotspot &&
          focusHotspot.type !== "entrance" &&
          focusHotspot.type !== "return"
        ) {
          const patch = appendRuntimeEventLineToHotspot(focusHotspot, line);
          if (patch) updateHotspot(currentScene.id, focusHotspot.id, patch);
        }
        setRuntimeEventVisibleCue({
          cueId: cue.id,
          hotspotId: focusHotspot?.id,
          title,
          line,
          createdAt: cue.createdAt,
        });
        if (runtimeEventVisibleTimerRef.current) {
          window.clearTimeout(runtimeEventVisibleTimerRef.current);
        }
        runtimeEventVisibleTimerRef.current = window.setTimeout(() => {
          setRuntimeEventVisibleCue((current) =>
            current?.cueId === cue.id ? null : current,
          );
          runtimeEventVisibleTimerRef.current = null;
        }, 7200);
      }

      consumeRuntimeEventPerformanceCue(cue.id);
    },
    [
      consumeRuntimeEventPerformanceCue,
      cueCameraToHotspot,
      currentScene.id,
      flashHotspotFeedback,
      sceneHotspots,
      updateHotspot,
    ],
  );

  useRuntimeEventCueEffects({ runtimeEventPerformanceCue, processedRuntimeEventCueIdsRef, currentScene, consumeRuntimeEventPerformanceCue, startedOpeningPerformanceCueIdsRef, setPendingOpeningPerformanceCue, isCurrentSceneVisualReady, playRuntimeEventPerformanceCue, openingPerformanceStartNonce });





  useEffect(() => {
    if (settings.enablePanorama === false || regionSelectMode) return;
    if (Date.now() < backgroundTaskHotspotFocusHoldUntilRef.current) return;
    const visibleHotspotIds = new Set(sceneHotspots.map((hotspot) => hotspot.id));
    for (const id of Array.from(hotspotCameraStatusRef.current.keys())) {
      if (!visibleHotspotIds.has(id)) hotspotCameraStatusRef.current.delete(id);
    }

    for (const hotspot of sceneHotspots) {
      const status = hotspot.generationStatus || "ready";
      const key = `${currentScene.id}:${status}:${activeImageId || ""}`;
      if (hotspotCameraStatusRef.current.get(hotspot.id) === key) continue;
      hotspotCameraStatusRef.current.set(hotspot.id, key);
      if (!getHotspotWorldPosition(hotspot, hotspotsById)) continue;
      if (status === "generating") {
        cueCameraToHotspot(hotspot, "pending-hotspot", {
          priority: "assist",
          speed: 520,
        });
        break;
      }
    }
  }, [
    activeImageId,
    cueCameraToHotspot,
    currentScene.id,
    hotspotsById,
    regionSelectMode,
    sceneHotspots,
    settings.enablePanorama,
  ]);

  useEffect(() => {
    const visibleHotspotIds = new Set(sceneHotspots.map((hotspot) => hotspot.id));
    const transientHotspotId = transientFocusHotspot?.id;
    setExpandedHotspotIds((prev) => prev.filter((id) => visibleHotspotIds.has(id)));
    setPendingDeleteHotspotId((id) => (id && visibleHotspotIds.has(id) ? id : null));
    setEditingHotspotId((id) => (id && visibleHotspotIds.has(id) ? id : null));
    setActiveDialogueHotspotId((id) =>
      id && (visibleHotspotIds.has(id) || id === transientHotspotId) ? id : null,
    );
    setDialogueComposerHotspotId((id) =>
      id && (visibleHotspotIds.has(id) || id === transientHotspotId) ? id : null,
    );
    setFocusHotspotId((id) =>
      id && (visibleHotspotIds.has(id) || id === transientHotspotId) ? id : null,
    );
  }, [sceneHotspots, transientFocusHotspot]);

  useEffect(() => {
    setTransientFocusHotspot((hotspot) =>
      hotspot && hotspot.id === focusHotspotId ? hotspot : null,
    );
  }, [focusHotspotId]);

  const renderStreamToggleButton = (collapsed: boolean) => {
    const Icon =
      streamSide === "right"
        ? collapsed
          ? ChevronLeft
          : ChevronRight
        : collapsed
          ? ChevronRight
          : ChevronLeft;
    return (
      <button
        onClick={(event) => {
          event.stopPropagation();
          playUiSound(collapsed ? "open" : "close");
          setStreamCollapsed((value) => !value);
        }}
        onMouseEnter={() => playUiSound("hover")}
        className={`wg-tool-button pointer-events-auto absolute z-32 inline-flex h-11 w-7 items-center justify-center border border-border-gold/25 bg-black/50 text-border-gold/85 shadow-[0_12px_30px_rgba(0,0,0,0.38)] backdrop-blur-md transition-all hover:border-border-gold/50 hover:bg-border-gold/12 hover:text-yellow-300 ${
          collapsed
            ? streamSide === "right"
              ? "right-0 top-1/2 -translate-y-1/2 rounded-l-full lg:right-1"
              : "left-0 top-1/2 -translate-y-1/2 rounded-r-full lg:left-1"
            : streamSide === "right"
              ? "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-l-full"
              : "right-0 top-1/2 translate-x-1/2 -translate-y-1/2 rounded-r-full"
        }`}
        title={collapsed ? "展开阅读框" : "收起阅读框"}
      >
        <Icon className="h-4 w-4" />
      </button>
    );
  };

  const submitInput = () => {
    const action = inputValue.trim();
    if (!action || isGenerating) {
      playUiSound("error");
      return;
    }
    playUiSound("confirm");
    void Promise.resolve(handleAction(action));
    setActionPanelOpen(false);
  };







  const submitStageInteractionMessage = async (hotspot: SceneHotspot) => {
    if (!canHotspotStartStageInteraction(hotspot) || isGenerating) return;
    const characterId =
      findWorldCharacterEntryForHotspot(hotspot, worldCharacters)?.[0] ||
      hotspot.characterId ||
      (isFocusVisualCharacterTarget(hotspot)
        ? createWorldCharacterId(hotspot.characterName || hotspot.entityName || hotspot.label)
        : undefined);
    if (getCharacterEvaluationTask(characterId, backgroundTasks)) {
      setChoiceFeedback("这位人物的上一轮互动正在后台结算，请稍后再开始聊天。");
      return;
    }
    const text = dialogueInput.read().trim();
    if (!text) {
      playUiSound("error");
      return;
    }
    if (!sceneEventPerformance) openStageInteractionPerformance(hotspot);
    else setFocusHotspotId(hotspot.id);
    setDialogueInput("");
    setDialogueComposerHotspotId(null);
    setSceneEventInput(text);
    setDialoguePageByHotspot((prev) => ({
      ...prev,
      [hotspot.id]: Number.MAX_SAFE_INTEGER,
    }));
    setActiveDialogueHotspotId(hotspot.id);
  };

  const submitDialogueMessage = async (hotspot: SceneHotspot) => {
    await submitStageInteractionMessage(hotspot);
  };

  const toggleFocusInventoryItem = (hotspotId: string, itemId: string) => {
    setSelectedInventoryByHotspot((prev) => {
      const current = prev[hotspotId] || [];
      const wasSelected = current.includes(itemId);
      const selected = wasSelected ? current.filter((id) => id !== itemId) : [...current, itemId].slice(-4);
      setSelectedInventoryQuantityByHotspot((quantityPrev) => {
        const currentQuantities = quantityPrev[hotspotId] || {};
        if (wasSelected) {
          const { [itemId]: _removed, ...rest } = currentQuantities;
          return { ...quantityPrev, [hotspotId]: rest };
        }
        return {
          ...quantityPrev,
          [hotspotId]: {
            ...currentQuantities,
            [itemId]: currentQuantities[itemId] || 1,
          },
        };
      });
      return {
        ...prev,
        [hotspotId]: selected,
      };
    });
  };

  const setFocusInventoryQuantity = (
    hotspotId: string,
    itemId: string,
    quantity: number,
    maxQuantity: number,
  ) => {
    const safeMax = Math.max(1, Math.floor(maxQuantity || 1));
    const safeQuantity = Math.min(safeMax, Math.max(1, Math.floor(quantity || 1)));
    setSelectedInventoryByHotspot((prev) => {
      const current = prev[hotspotId] || [];
      if (current.includes(itemId)) return prev;
      return {
        ...prev,
        [hotspotId]: [...current, itemId].slice(-4),
      };
    });
    setSelectedInventoryQuantityByHotspot((prev) => ({
      ...prev,
      [hotspotId]: {
        ...(prev[hotspotId] || {}),
        [itemId]: safeQuantity,
      },
    }));
  };

  const shouldKeepDialogueComposerOpen = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('[data-dialogue-composer="true"]'));
  };

  const handleGameSurfaceClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!dialogueComposerHotspotId) return;
    if (shouldKeepDialogueComposerOpen(event.target)) return;
    hideDialogueComposer();
  };

  const findArmedRuntimeEventMineForHotspot = (hotspot: SceneHotspot) => {
    if (hotspot.type === "entrance" || hotspot.type === "return") return null;
    if (hotspot.visible === false || hotspot.generationStatus === "failed") return null;
    const currentLocationKey = currentScene.locationKey.toLowerCase();
    return (
      (eventBoard.eventMines || [])
        .filter((mine) => {
          if (mine.status !== "armed" || mine.hotspotId !== hotspot.id) return false;
          if (
            mine.trigger !== "on_hotspot_interact" &&
            mine.trigger !== "on_enter_scene"
          ) {
            return false;
          }
          if (mine.sceneId && mine.sceneId !== currentScene.id) return false;
          if (
            !mine.sceneId &&
            mine.locationKey &&
            mine.locationKey.toLowerCase() !== currentLocationKey
          ) {
            return false;
          }
          return true;
        })
        .sort((left, right) => {
          const priorityDelta = (Number(right.priority) || 0) - (Number(left.priority) || 0);
          if (priorityDelta) return priorityDelta;
          return (left.createdAt || 0) - (right.createdAt || 0);
        })[0] || null
    );
  };

  const startArmedRuntimeEventMineForHotspot = (hotspot: SceneHotspot) => {
    const runtimeEventMine = findArmedRuntimeEventMineForHotspot(hotspot);
    if (!runtimeEventMine) return false;
    flashHotspotFeedback(hotspot.id, "open");
    playUiSound("open");
    cueCameraToHotspot(hotspot, "hotspot-focus", {
      priority: "critical",
      speed: 320,
    });
    return startRuntimeEventMine(runtimeEventMine.id);
  };

  const activateRenderedHotspot = (hotspot: SceneHotspot) => {
    const didActivateCreatorState =
      isCreatorMode &&
      Boolean(hotspot.characterStatePackageId) &&
      activateWorldCharacterHotspotState(currentScene, hotspot);
    const isNavigationHotspot = hotspot.type === "entrance" || hotspot.type === "return";
    const canStartStageInteraction = canHotspotStartStageInteraction(hotspot);
    const isGameplayFunctionHotspot = Boolean(hotspot.gameplayFunction);
    const isPickupHotspot = getHotspotPickupAvailability(hotspot).mode !== "none";
    const navigationGate = isNavigationHotspot
      ? evaluateNavigationGate({
          hotspot,
          scenario: activeScenario,
          worldState,
          statusValues,
          worldCharacters,
        })
      : null;

    const willFocusCharacterBeforeDialogue =
      !isNavigationHotspot &&
      !(isGameplayFunctionHotspot || isPickupHotspot) &&
      canStartStageInteraction &&
      !(hotspot.type === "dialogue" && ["item", "mechanism"].includes(hotspot.entityKind || "")) &&
      focusHotspotId !== hotspot.id;

    if (
      !isNavigationHotspot &&
      hotspot.generationStatus !== "failed" &&
      !willFocusCharacterBeforeDialogue
    ) {
      cueCameraToHotspot(hotspot, "hotspot-focus", {
        priority: "critical",
        speed: 320,
      });
    }

    if (!isNavigationHotspot && (isGameplayFunctionHotspot || isPickupHotspot)) {
      const willOpen = focusHotspotId !== hotspot.id;
      if (willOpen) flashHotspotFeedback(hotspot.id, "open");
      else clearHotspotFeedback(hotspot.id);
      playUiSound(willOpen ? "open" : "close");
      if (willOpen) {
        setFocusHotspotId(hotspot.id);
        setPendingDeleteHotspotId(null);
      } else {
        closeFocusHotspot(hotspot);
      }
      return;
    }

    if (!isNavigationHotspot && canStartStageInteraction) {
      if (hotspot.type === "dialogue" && ["item", "mechanism"].includes(hotspot.entityKind || "")) {
        openStageInteractionPerformance(hotspot);
        return;
      }
      const willOpen = focusHotspotId !== hotspot.id;
      if (!willOpen) {
        clearHotspotFeedback(hotspot.id);
        playUiSound("close");
        closeFocusHotspot(hotspot);
        return;
      }
      const launchSceneId = currentScene.id;
      flashHotspotFeedback(hotspot.id, "open");
      playUiSound("open");
      void focusHotspotBeforeDialogue(hotspot, {
        holdMs: 220,
        alreadyAlignedHoldMs: 60,
      }).then((aligned) => {
        if (!aligned || currentSceneIdRef.current !== launchSceneId) return;
        if (startArmedRuntimeEventMineForHotspot(hotspot)) return;
        openStageInteractionPerformance(hotspot);
      });
      return;
    }

    if (hotspot.type === "note") {
      flashHotspotFeedback(hotspot.id, "select");
      playUiSound("select");
      setExpandedHotspotIds((prev) =>
        prev.includes(hotspot.id) ? prev : [...prev, hotspot.id],
      );
      setFocusHotspotId(hotspot.id);
      setPendingDeleteHotspotId(null);
      return;
    }
    if (hotspot.type === "dialogue") {
      const willOpen = activeDialogueHotspotId !== hotspot.id;
      if (willOpen) flashHotspotFeedback(hotspot.id, "open");
      else clearHotspotFeedback(hotspot.id);
      playUiSound(willOpen ? "open" : "close");
      setActiveDialogueHotspotId((current) =>
        current === hotspot.id ? null : hotspot.id,
      );
      setDialogueToolsOpen(false);
      setDialogueComposerHotspotId(null);
      setDialoguePageByHotspot((prev) => ({
        ...prev,
        [hotspot.id]: Number.MAX_SAFE_INTEGER,
      }));
      setFocusHotspotId((current) => (willOpen ? hotspot.id : current === hotspot.id ? null : current));
      if (willOpen) setDialogueInput("");
      setPendingDeleteHotspotId(null);
      return;
    }
    if (didActivateCreatorState) {
      flashHotspotFeedback(hotspot.id, "select");
      playUiSound("select");
      setExpandedHotspotIds((prev) =>
        prev.includes(hotspot.id) ? prev : [...prev, hotspot.id],
      );
      setPendingDeleteHotspotId(null);
      return;
    }
    const feedbackKind =
      hotspot.generationStatus === "failed"
        ? "error"
        : isNavigationHotspot
          ? "travel"
          : "select";
    flashHotspotFeedback(hotspot.id, feedbackKind);
    if (isNavigationHotspot) {
      cueCameraToHotspot(hotspot, "travel-focus", {
        priority: "critical",
        speed: 300,
      });
    }
    playUiSound(hotspot.generationStatus === "failed" ? "error" : isNavigationHotspot ? "travel" : "select");
    if (!isNavigationHotspot && hotspot.generationStatus !== "failed") {
      setFocusHotspotId(hotspot.id);
    }
    if (isNavigationHotspot && hotspot.generationStatus !== "failed") {
      if (navigationGate && !navigationGate.available) {
        void Promise.resolve(activateHotspot(hotspot));
        return;
      }
      runSceneTransition(() => activateHotspot(hotspot), undefined, "push", hotspot.targetSceneId);
      return;
    }
    void Promise.resolve(activateHotspot(hotspot));
  };

  const { handleHotspotPointerDown, handleHotspotPointerMove, handleHotspotPointerUp, handleGameSurfacePointerMove } = useHotspotPointerHandlers({ isCreatorMode, editingHotspotId, hotspotDragRef, setHotspotDragId, setHoveredHotspotId, sceneViewportRef, panoramaProjection, updateHotspot, currentScene, activateRenderedHotspot });







  const { updateDialogueBubbleSettings, handleDialogueBubblePointerDown, handleDialogueBubblePointerMove, handleDialogueBubblePointerUp, openDialogueComposer, hideDialogueComposer } = useDialogueBubbleActions({ updateHotspot, currentScene, dialogueBubbleDragRef, setDialogueBubbleDragId, isGenerating, setDialogueToolsOpen, setDialogueComposerHotspotId });











  const getFocusHotspotKindLabel = (hotspot: SceneHotspot) => {
    if (hotspot.entityKind === "character") return "人物";
    if (hotspot.entityKind || hotspot.interactionMode || hotspot.pickupMode) return "互动";
    if (hotspot.type === "dialogue" || hotspot.type === "note") return "互动";
    if (hotspot.type === "visual_patch") return "互动";
    return "互动";
  };

  const getNoteHotspotPanelTitle = (hotspot: SceneHotspot) => {
    void hotspot;
    return "互动对象";
  };

  const getFocusHotspotVisual = (
    hotspot: SceneHotspot,
    dialoguePage: DialoguePageView | null,
  ): FocusHotspotVisual => {
    const profile = findScenarioCharacterProfileForHotspot(activeScenario, hotspot);
    const canUseCharacterArt = isFocusVisualCharacterTarget(hotspot);
    const makeStoredFocusVisual = (): FocusHotspotVisual => {
      const storedFocusImage = hotspot.focusCutoutImageUrl || hotspot.focusImageUrl;
      if (!storedFocusImage) return null;
      const kind = getFocusVisualKindForHotspot(hotspot, canUseCharacterArt);
      return {
        src: storedFocusImage,
        label: getFocusTargetName(hotspot, profile),
        badge: canUseCharacterArt
          ? hotspot.focusCutoutImageUrl
            ? "抠图立绘"
            : "立绘"
          : hotspot.focusCutoutImageUrl
            ? "抠图"
            : "聚焦",
        kind,
        displayMode: normalizeFocusDisplayMode(hotspot.focusDisplayMode, kind),
        cutoutMeta: hotspot.focusCutoutMeta,
        isCutout: Boolean(hotspot.focusCutoutImageUrl),
      };
    };
    const makeRegistryItemFocusVisual = (): FocusHotspotVisual => {
      const nameKey = characterProfileMatchKey(
        hotspot.pickupItemName || hotspot.entityName || getHotspotDisplayLabel(hotspot),
      );
      const candidates = Object.values(worldState.entities.items || {})
        .filter((item) => {
          if (!(item.focusImageUrl || item.focusCutoutImageUrl || item.imageUrl || item.cutoutImageUrl || item.patchImageUrl)) {
            return false;
          }
          if (item.sourceHotspotId && item.sourceHotspotId === hotspot.id) return true;
          if (hotspot.pickupItemId && (item.id === hotspot.pickupItemId || item.pickupItemId === hotspot.pickupItemId)) {
            return true;
          }
          if (item.sourceSceneId && item.sourceSceneId !== currentScene.id) return false;
          const itemNameKey = characterProfileMatchKey(item.name || item.sourceHotspotLabel);
          return Boolean(nameKey && itemNameKey && nameKey === itemNameKey);
        })
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      const item = candidates[0];
      const src =
        item?.focusCutoutImageUrl ||
        item?.cutoutImageUrl ||
        item?.focusImageUrl ||
        item?.imageUrl ||
        item?.patchImageUrl ||
        "";
      if (!item || !src) return null;
      const kind = getFocusVisualKindForHotspot(hotspot, false);
      return {
        src,
        label: item.name || hotspot.entityName || getHotspotDisplayLabel(hotspot),
        badge: item.focusCutoutImageUrl || item.cutoutImageUrl ? "登记抠图" : "登记图像",
        kind,
        displayMode: normalizeFocusDisplayMode(hotspot.focusDisplayMode, kind),
        isCutout: Boolean(item.focusCutoutImageUrl || item.cutoutImageUrl),
      };
    };
    if (canUseCharacterArt) {
      const characterKey = getCharacterKeyForHotspot(hotspot, worldCharacters);
      const dossierCharacter = characterKey ? worldCharacters[characterKey] : undefined;
      const dossierReference = getSelectedCharacterArtReference(dossierCharacter);
      const runtimeProfile = getRuntimeCharacterProfileForHotspot({
        profile,
        hotspot,
        worldCharacter: dossierCharacter,
        worldExtensions,
      });
      const portrait = resolveDialoguePortraitVariant(runtimeProfile, hotspot, dialoguePage, worldExtensions, worldCharacters);
      if (portrait?.image && portrait.cutoutImage) {
        return {
          src: getCharacterReferenceDisplayImage(portrait),
          portraitId: portrait.id,
          label: portrait.label || portrait.mood || dossierCharacter?.name || profile?.name || "立绘",
          badge: "抠图立绘",
          kind: "character",
          displayMode: "dialogue-portrait",
          cutoutMeta: portrait.cutoutMeta,
          isCutout: true,
        };
      }
      if (portrait?.image) {
        return {
          src: portrait.image,
          portraitId: portrait.id,
          label: portrait.label || portrait.mood || dossierCharacter?.name || profile?.name || "立绘",
          badge: "立绘",
          kind: "character",
          displayMode: "dialogue-portrait",
          cutoutMeta: portrait.cutoutMeta,
          isCutout: Boolean(portrait.cutoutImage),
        };
      }
      if (dossierReference?.image) {
        return {
          src: getCharacterReferenceDisplayImage(dossierReference),
          portraitId: dossierReference.id,
          label: dossierReference.label || dossierCharacter?.name || profile?.name || "角色参考",
          badge: dossierReference.cutoutImage ? "档案抠图" : "档案参考",
          kind: "character",
          displayMode: "dialogue-portrait",
          isCutout: Boolean(dossierReference.cutoutImage),
        };
      }
      const reference =
        (profile?.referenceImages || []).find(
          (image) => image.image && (image.usage === "identity" || image.usage === "outfit"),
        ) ||
        (profile?.referenceImages || []).find((image) => Boolean(image.image));
      const referenceDisplayImage = getCharacterReferenceDisplayImage(reference);
      if (referenceDisplayImage) {
        return {
          src: referenceDisplayImage,
          portraitId: reference?.id,
          label: reference.note || profile?.name || "角色参考",
          badge: reference.cutoutImage ? "参考抠图" : "参考",
          kind: "character",
          displayMode: "dialogue-portrait",
          isCutout: Boolean(reference.cutoutImage),
        };
      }

      const stored = makeStoredFocusVisual();
      if (stored) return stored;

    }

    if (!canUseCharacterArt) {
      const objectOverride = getLatestObjectVisualOverride(worldExtensions, currentScene.id, hotspot);
      if (objectOverride?.image) {
        const kind = getFocusVisualKindForHotspot(hotspot, false);
        return {
          src: objectOverride.cutoutImage || objectOverride.image,
          label: objectOverride.label || hotspot.entityName || getHotspotDisplayLabel(hotspot),
          badge: "改造",
          kind,
          displayMode: getFocusDisplayModeForKind(kind),
          cutoutMeta: objectOverride.cutoutMeta,
          isCutout: Boolean(objectOverride.cutoutImage),
        };
      }

      const stored = makeStoredFocusVisual();
      if (stored) return stored;

      const registryVisual = makeRegistryItemFocusVisual();
      if (registryVisual) return registryVisual;

      const objectImage = hotspot.patchImageUrl || hotspot.compositeImageUrl;
      if (objectImage) {
        const kind = getFocusVisualKindForHotspot(hotspot, false);
        return {
          src: objectImage,
          label: hotspot.entityName || getHotspotDisplayLabel(hotspot),
          badge: hotspot.type === "visual_patch" ? "局部" : "图像",
          kind,
          displayMode: getFocusDisplayModeForKind(kind),
          isCutout: false,
        };
      }
    }
    return null;
  };

  // 临时会话：她说的话在场其他人也听见，聊完给未单独结算的在场旁听者记一句简明摘要（只记亲耳听到的）。
  const recordWitnessedDialogue = (payload: {
    characterId?: string | null;
    characterName?: string;
    evaluatedCharacterIds?: string[];
    turns: DialogueTurn[];
  }) => {
    const excludedIds = new Set(
      [payload.characterId, ...(payload.evaluatedCharacterIds || [])].filter(
        (id): id is string => Boolean(id),
      ),
    );
    const turns = payload.turns.filter((turn) => turn.role === "player" || turn.role === "character");
    const lastPlayer = [...turns].reverse().find((turn) => turn.role === "player");
    const playerWords = stripSceneEventPlayerWrapper(lastPlayer?.displayText || lastPlayer?.text || "").slice(0, 70);
    const resolveWorldId = (turn: DialogueTurn) => {
      if (turn.speakerId && worldCharacters[turn.speakerId]) return turn.speakerId;
      const name = turn.speakerName || "";
      return Object.entries(worldCharacters).find(([, character]) => character.name === name)?.[0] ||
        (turn.speakerId ? null : payload.characterId || null);
    };
    // 注意：本文件里 Map 是地图图标，不能 new Map()，这里用普通对象。
    const lastLineBySpeaker: Record<string, string> = {};
    for (const turn of turns) {
      if (turn.role !== "character") continue;
      const id = resolveWorldId(turn);
      if (id) lastLineBySpeaker[id] = String(turn.displayText || turn.text || "").trim().slice(0, 80);
    }
    if (!playerWords && !Object.keys(lastLineBySpeaker).length) return;
    for (const entry of scenePresenceSummary.presentCharacters) {
      // 已经独立触发 AI 结算的发言者不再重复塞旁听条，这里只给同场旁听者记。
      if (excludedIds.has(entry.id)) continue;
      const character = worldCharacters[entry.id];
      if (!character) continue;
      const parts = [
        playerWords ? `玩家说“${playerWords}”` : "",
        ...Object.entries(lastLineBySpeaker).map(([id, text]) =>
          id === entry.id ? `我说了“${text}”` : `${worldCharacters[id]?.name || "她"}说“${text}”`,
        ),
      ].filter(Boolean);
      const line = `${WITNESS_MEMORY_MARK}${parts.join("；").slice(0, 180)}。`;
      updateWorldCharacterDossier(entry.id, { memory: appendWitnessMemory(character.memory, line) });
    }
  };

  const abortSceneEventReplyRef = useRef<() => void>(() => {});

  const closeFocusHotspot = async (hotspot?: SceneHotspot | null, byPlayer = false) => {
    const wasGenerating = sceneEventGenerating;
    if (wasGenerating) {
      abortSceneEventReplyRef.current();
    }
    if (sceneEventPerformance) {
      const characterParticipants = sceneEventPerformance.participants.filter(
        (participant) => participant.kind === "character",
      );
      const primaryCharacter = characterParticipants[0];
      if (sceneEventPerformance.source === "dialogue" && primaryCharacter) {
        const priorTurnIds = new Set(
          (sceneEventPerformance.priorDialogueHistory || []).map((turn) => turn.id),
        );
        const currentInteractionHistory = (sceneEventPerformance.dialogueHistory || []).filter(
          (turn) => !priorTurnIds.has(turn.id),
        );
        const dialogueHotspot = hotspot
          ? findRuntimeEventDialogueHotspot(hotspot, sceneHotspots) || hotspot
          : null;
        // 多人同台对话时，给主对话对象和所有本轮真正开口发言的同场角色分别触发后台结算，
        // 避免第二、第三位角色永远只有粗暴截断的旁听句、没有关系与长期记忆更新。
        const speakerIdsInChat = new Set(
          currentInteractionHistory
            .filter((turn) => turn.role === "character")
            .map((turn) => turn.speakerId || "")
            .filter(Boolean),
        );
        const speakerNamesInChat = new Set(
          currentInteractionHistory
            .filter((turn) => turn.role === "character" && !turn.speakerId)
            .map((turn) => turn.speakerName || "")
            .filter(Boolean),
        );
        const participantsToEvaluate = characterParticipants.filter((participant, index) => {
          if (index === 0) return true;
          const resolvedId = participant.characterId || participant.id;
          return speakerIdsInChat.has(resolvedId) || speakerIdsInChat.has(participant.id) ||
            (speakerNamesInChat.has(participant.name) && characterParticipants.filter(p => p.name === participant.name).length === 1);
        });
        const evaluatedCharacterIds: string[] = [];
        const hasPlayerTurn = currentInteractionHistory.some((turn) => turn.role === "player");
        const unanswered = byPlayer && !selectingPhoto
          ? unansweredOpening(sceneEventPerformance, currentInteractionHistory, sceneEventBeatIndex, sceneEventRevealedTextLength)
          : null;
        if (unanswered) {
          const now = Date.now();
          // Closing mid-stream must not grant a later, still unseen speaker this exchange.
          const heard = characterParticipants.filter((p, index) => index === 0 || unanswered.some(turn =>
            turn.role === "character" && (turn.speakerId
              ? turn.speakerId === p.characterId || turn.speakerId === p.id
              : turn.speakerName === p.name)));
          const thread = {
            id: sceneEventPerformance.id, sceneId: currentScene.id, locationKey: currentScene.locationKey,
            hotspotId: sceneEventPerformance.hotspotId, createdAt: sceneEventPerformance.createdAt, updatedAt: now,
            participantIds: heard.map(p => p.characterId || p.id),
            participantNames: heard.map(p => p.name), turns: unanswered,
          };
          updateWorldExtensions(current => ({ ...current, stageDialogueThreads: [
            ...(current.stageDialogueThreads || []).filter(t => t.id !== thread.id), thread,
          ].slice(-120) }));
          updateHotspot(currentScene.id, thread.hotspotId, {
            dialogueHistory: [...(sceneEventPerformance.priorDialogueHistory || []), ...unanswered].slice(-40),
            dialogueParticipantIds: thread.participantIds, dialogueParticipantNames: thread.participantNames,
            dialogueUpdatedAt: now,
          });
        }
        if (hasPlayerTurn && !wasGenerating) {
          for (const participant of participantsToEvaluate) {
            const targetId = participant.characterId || participant.id;
            if (!targetId || evaluatedCharacterIds.includes(targetId)) continue;
            const canClose = await finishDialogueHotspotInteraction(
              currentScene.id,
              dialogueHotspot?.id || sceneEventPerformance.hotspotId,
              {
                characterId: targetId,
                characterName: participant.name,
                dialogueHistory: currentInteractionHistory,
              },
            );
            if (!canClose) return false;
            evaluatedCharacterIds.push(targetId);
          }
        }
        if (dialogueHotspot) clearHotspotFeedback(dialogueHotspot.id);
        recordWitnessedDialogue({
          characterId: primaryCharacter.characterId || primaryCharacter.id,
          characterName: primaryCharacter.name,
          evaluatedCharacterIds,
          turns: unanswered || currentInteractionHistory,
        });
      }
      closeSceneEventPerformance(wasGenerating);
      setFocusHotspotId(null);
      return true;
    }
    playUiSound("close");
    if (hotspot?.type === "dialogue") {
      const canClose = await finishDialogueHotspotInteraction(currentScene.id, hotspot.id);
      if (!canClose) return false;
      recordWitnessedDialogue({
        characterId: findWorldCharacterEntryForHotspot(hotspot, worldCharacters)?.[0] || hotspot.characterId || null,
        characterName: hotspot.characterName || hotspot.entityName || hotspot.label,
        turns: hotspot.dialogueHistory || [],
      });
      clearHotspotFeedback(hotspot.id);
      setActiveDialogueHotspotId(null);
      setDialogueComposerHotspotId(null);
      setDialogueToolsOpen(false);
    }
    if (hotspot && activeDialogueHotspotId === hotspot.id) {
      setActiveDialogueHotspotId(null);
      setDialogueComposerHotspotId(null);
      setDialogueToolsOpen(false);
    }
    if (hotspot?.type === "note") {
      clearHotspotFeedback(hotspot.id);
      setExpandedHotspotIds((prev) => prev.filter((id) => id !== hotspot.id));
    }
    setFocusHotspotId(null);
    return true;
  };

  // 跟随中随时聊天：当场和她说话，说完她继续跟着，不用先「不跟了」。
  const chatWithFollowingCharacter = (character: WorldCharacterState) => {
    if (focusHotspotId || sceneEventGenerating || isGenerating) return;
    if (regionSelectMode) cancelRegionSelection();
    const presence = scenePresenceSummary.presentCharacters.find((entry) => entry.id === character.id);
    playUiSound("select");
    openPresenceCharacterInteraction({
      id: character.id,
      name: character.name,
      stateLabel: presence?.stateLabel ?? character.currentStateLabel ?? null,
    });
  };

  const getFollowPortrait = (
    character: WorldCharacterState,
    preferredMood?: string,
    options?: { preferCalmExplore?: boolean },
  ) => {
    const profile = (activeScenario.characterProfiles || []).find(
      (candidate) => candidate.id === character.profileId || candidate.id === character.id || candidate.name === character.name,
    );
    const base = gameplayBasePortrait(profile, character);
    if (base) return { src: getCharacterReferenceDisplayImage(base), portraitId: base.id, profileId: profile?.id, label: character.name };
    const selectedRef = getSelectedScenarioCharacterReference(profile, character);
    const scopedVariants = (() => {
      const dossierVariants = getSelectedCharacterPortraitVariants(character);
      if (dossierVariants.length > 0) return dossierVariants;
      return filterPortraitVariantsForSelectedReference(profile?.portraitVariants, selectedRef?.id);
    })();
    const pickVariantByMood = (moodQuery: string) => {
      const normalized = moodQuery.trim().toLowerCase();
      if (!normalized || !scopedVariants.length) return null;
      const matchedVariant = scopedVariants.find((variant) => {
        const mood = String(variant.mood || "").trim().toLowerCase();
        const label = String(variant.label || "").trim().toLowerCase();
        return Boolean(
          (variant.cutoutImage || variant.image) &&
            (mood === normalized || label === normalized || mood.includes(normalized) || label.includes(normalized)),
        );
      });
      const variantSrc = matchedVariant ? (matchedVariant.cutoutImage || matchedVariant.image || "") : "";
      if (!variantSrc) return null;
      return {
        src: variantSrc,
        portraitId: matchedVariant?.id,
        profileId: profile?.id,
        label: character.name,
      };
    };

    if (preferredMood) {
      const matched = pickVariantByMood(preferredMood);
      if (matched) return matched;
    }

    // 逛图态回落自然常态（避免把上轮对话残留的夸张动作僵在逛图界面），
    // 同时优先命中已绑定的 V5 动态眼头跟随立绘；仅在持久不悦/生气时真实体现对应情绪。
    if (options?.preferCalmExplore) {
      const effectiveMood = resolveEffectiveCharacterMood({
        moodState: character.moodState,
        moodUpdatedAtMinutes: character.moodUpdatedAtMinutes,
        currentTotalMinutes: runtimeState.totalMinutes,
      });
      if (effectiveMood.mood === "angry") {
        const angryHit = pickVariantByMood("生气") || pickVariantByMood("愤怒");
        if (angryHit) return angryHit;
      } else if (effectiveMood.mood === "annoyed") {
        const annoyedHit = pickVariantByMood("不满") || pickVariantByMood("无奈");
        if (annoyedHit) return annoyedHit;
      }

      const animCharId = profile?.id || character.profileId || character.id;
      const calmCandidates: Array<{ src: string; portraitId?: string }> = [];
      const refSrc = selectedRef ? getCharacterReferenceDisplayImage(selectedRef) : "";
      if (refSrc) {
        calmCandidates.push({ src: refSrc, portraitId: selectedRef?.id });
        if (selectedRef?.id) {
          calmCandidates.push({ src: refSrc, portraitId: `portrait_reference_${selectedRef.id}_calm` });
        }
      }
      const calmVariant = pickVariantByMood("平静");
      if (calmVariant?.src) {
        calmCandidates.push({ src: calmVariant.src, portraitId: calmVariant.portraitId });
      }
      const refCalmVariant = getScenarioCharacterReferenceCalmPortrait(profile, selectedRef?.id);
      const refCalmSrc = refCalmVariant ? getCharacterReferenceDisplayImage(refCalmVariant) : "";
      if (refCalmSrc) {
        calmCandidates.push({ src: refCalmSrc, portraitId: refCalmVariant?.id });
      }
      for (const candidate of calmCandidates) {
        if (resolveDialogueAnimation(activeScenario, animCharId, candidate.src, candidate.portraitId)) {
          return {
            src: candidate.src,
            portraitId: candidate.portraitId,
            profileId: profile?.id,
            label: character.name,
          };
        }
      }
      if (calmVariant) return calmVariant;
      if (refCalmSrc) {
        return {
          src: refCalmSrc,
          portraitId: refCalmVariant?.id,
          profileId: profile?.id,
          label: character.name,
        };
      }
      if (refSrc) {
        return {
          src: refSrc,
          portraitId: selectedRef?.id,
          profileId: profile?.id,
          label: character.name,
        };
      }
    }

    if (
      isFollowingPlayer(character) &&
      character.followPortrait?.src &&
      !isStaleOrBrokenFollowPortrait(character.followPortrait, profile, character)
    ) {
      return character.followPortrait;
    }
    const activeVariant = getActiveCharacterPortraitVariant(character);
    const activeVariantSrc = activeVariant ? getCharacterReferenceDisplayImage(activeVariant) : "";
    if (activeVariantSrc && !isLikelyBrokenCutoutMeta(activeVariant?.cutoutMeta)) {
      return {
        src: activeVariantSrc,
        portraitId: activeVariant?.id,
        profileId: profile?.id,
        label: character.name,
      };
    }
    const src = selectedRef ? getCharacterReferenceDisplayImage(selectedRef) : "";
    return src ? { src, portraitId: selectedRef?.id, profileId: profile?.id, label: character.name } : null;
  };

  // 跟随立绘和对话里的人物共用同一个舞台：同样的位置、同一套「身高/比例/左右/脚底」校准。
  const collectStageEntries = () => {
    const isActiveDialogueOpen = invitation.dialogue || Boolean(focusHotspotId && sceneEventPerformance);
    const isBeatStreamingNow = Boolean(
      activeSceneEventBeat &&
        !activeSceneEventBeat.id.startsWith("scene_event_player_beat") &&
        sceneEventRevealedTextLength < activeSceneEventBeat.text.length,
    );
    // 场上人物只有这一个画法：正在对话的人 + 跟着你的人，画在同一块画面、同一个位置。
    const dialogueEntries = (focusHotspotId && sceneEventPerformance
      ? sceneEventPerformance.participants.filter((participant) => participant.kind === "character")
      : []
    ).flatMap((participant) => {
      const speakerState = getSceneEventParticipantState(activeSceneEventBeat, participant);
      if (speakerState === "hidden" || speakerState === "exited") return [];
      const visual = resolveSceneEventParticipantVisual(participant, activeSceneEventBeat);
      if (!visual?.src) return [];
      // 演出里的人物 id 常常是临时热点 id，必须回到世界人物本身，
      // 否则同一个人会以两个 key 各画一张立绘，右栏滑杆也改不到她。
      const resolvedCharacterKey =
        (participant.characterId && worldCharacters[participant.characterId] ? participant.characterId : null) ||
        Object.entries(worldCharacters).find(([, candidate]) => candidate.name === participant.name)?.[0] ||
        participant.characterId ||
        participant.id;
      const resolvedCharacter = worldCharacters[resolvedCharacterKey];
      // 对话中途离开的人（比如主动点了「不跟了」回原处）不再站在这个场景的台上；
      // 但在舞台演出/生成中且角色仍归属当前场景时，绝不因在场列表瞬时重算而把立绘抹掉。
      if (
        resolvedCharacter &&
        !scenePresenceSummary.ledger.presentCharacterIds.includes(resolvedCharacterKey) &&
        !(
          isActiveDialogueOpen &&
          (resolvedCharacter.currentSceneId === currentScene.id ||
            isFollowingPlayer(resolvedCharacter) ||
            sceneEventGenerating)
        )
      ) {
        return [];
      }
      const isGroupAddressing = sceneEventSelectedParticipantId === GROUP_ADDRESSEE_ID;
      const isAddressed = Boolean(
        isGroupAddressing ||
          (sceneEventSelectedParticipantId &&
            participant.id === sceneEventSelectedParticipantId),
      );
      const isPlayerBeat = Boolean(activeSceneEventBeat?.id?.startsWith("scene_event_player_beat"));
      const rawMotion = getSceneEventParticipantMotion(activeSceneEventBeat, participant);
      const resolvedMotion =
        rawMotion && rawMotion !== "none"
          ? rawMotion
          : speakerState === "active" && activeSceneEventBeat?.kind === "speech" && !isPlayerBeat
            ? "speakPulse"
            : "none";
      const isPlayingBeatTurn = Boolean(
        activeSceneEventBeat &&
          !isPlayerBeat &&
          (isBeatStreamingNow ||
            (sceneEventPerformance && sceneEventBeatIndex < sceneEventPerformance.beats.length - 1)),
      );
      const hasManualAddresseeForBeat = Boolean(
        sceneEventSelectedParticipantId &&
          manualAddresseeBeatId !== null &&
          manualAddresseeBeatId === (activeSceneEventBeat?.id || "__open__"),
      );
      const beatHasActiveSpeaker = Boolean(
        activeSceneEventBeat &&
          sceneEventPerformance?.participants.some(
            (candidate) =>
              candidate.kind === "character" &&
              getSceneEventParticipantState(activeSceneEventBeat, candidate) === "active",
          ),
      );
      const focusState: "active" | "normal" | "dimmed" =
        hasManualAddresseeForBeat && !isPlayingBeatTurn
          ? isAddressed
            ? "active"
            : "dimmed"
          : isPlayerBeat || !beatHasActiveSpeaker
            ? sceneEventSelectedParticipantId
              ? isAddressed
                ? "active"
                : "dimmed"
              : "active"
            : speakerState === "active"
              ? "active"
              : isAddressed && isBeatStreamingNow
                ? "normal"
                : "dimmed";
      return [{
        key: resolvedCharacterKey,
        participantId: participant.id,
        name: participant.name,
        src: visual.src,
        portraitId: visual.portraitVariantId,
        portraitMood:
          activeSceneEventBeat?.stageDirections?.find((d) => d.participantId === participant.id)?.portraitMood ||
          (speakerState === "active" ? activeSceneEventBeat?.portraitMood : undefined) ||
          visual.portraitMood,
        profileId: resolvedCharacter?.profileId || participant.characterId || participant.id,
        stage: resolvedCharacter
          ? getPortraitStageSettingsForCharacterFromRecord(
            worldExtensions.portraitStageSettingsByCharacterKey,
            resolvedCharacter,
          )
          : getSceneEventParticipantPortraitStageSettings(participant),
        stageState: focusState,
        isAddressed,
        isSpeakingNow: speakerState === "active" && isBeatStreamingNow,
        speechText: speakerState === "active" && !isPlayerBeat ? activeSceneEventBeat?.text : undefined,
        motion: resolvedMotion,
        motionTriggerKey:
          resolvedMotion !== "none" && activeSceneEventBeat?.id
            ? `${activeSceneEventBeat.id}:${participant.id}:${resolvedMotion}`
            : "",
      }];
    });
    if (focusHotspotId && !dialogueEntries.length) return null;
    // Invitations share the normal stage renderer and the player's portrait calibration.
    const visitEntries = invitation.stageIds.flatMap((id) => {
      const character = worldCharacters[id];
      const speaking = id === invitation.speaker;
      const line = speaking ? invitation.current : undefined;
      const mood = [...invitation.history].reverse().find((beat) =>
        worldState.characterInvitation?.[beat.actor] === id && !!beat.mood,
      )?.mood;
      const portrait = getFollowPortrait(character, mood);
      if (!portrait?.src) return [];
      return [{
        key: id, name: character.name, participantId: undefined as string | undefined,
        src: portrait.src, portraitId: portrait.portraitId, portraitMood: mood, profileId: portrait.profileId || character.profileId || id,
        stage: getPortraitStageSettingsForCharacterFromRecord(worldExtensions.portraitStageSettingsByCharacterKey, character),
        stageState: speaking ? "active" as const : "dimmed" as const,
        isAddressed: speaking, isSpeakingNow: false, speechText: line?.text,
        motion: line?.kind === "speech" ? "speakPulse" : "none", motionTriggerKey: speaking ? invitation.key : "",
      }];
    });
    const onStage = new Set([...dialogueEntries, ...visitEntries].map((entry) => entry.key));
    const followerEntries = followingCharacters
      .filter((character) => !onStage.has(character.id))
      .flatMap((character) => {
        const portrait = getFollowPortrait(character, undefined, { preferCalmExplore: true });
        if (!portrait?.src) return [];
        return [{
          key: character.id,
          participantId: undefined as string | undefined,
          name: character.name,
          src: portrait.src,
          portraitId: portrait.portraitId,
          portraitMood: undefined as string | undefined,
          profileId: portrait.profileId || character.profileId || character.id,
          stage: getPortraitStageSettingsForCharacterFromRecord(
            worldExtensions.portraitStageSettingsByCharacterKey,
            character,
          ),
          stageState: (isActiveDialogueOpen ? "dimmed" : "active") as "active" | "normal" | "dimmed",
          isAddressed: false,
          isSpeakingNow: false,
          speechText: undefined as string | undefined,
          motion: "none",
          motionTriggerKey: "",
        }];
      });
    // 站位顺序固定：跟着你的人按跟上来的先后站，不因为开聊、谁在说话而换位；
    // 没跟着你、只是在说话的人排在后面。这样开聊、收尾、再跟上时谁也不会跳位置。
    // 本文件里 Map 是地图图标，这里用普通对象。
    const followerOrder: Record<string, number> = Object.fromEntries(
      followingCharacters.map((character, index) => [character.id, index]),
    );
    // 接话对象排在对话名单首位，但舞台上仍按邀约出场顺序站立。
    const visitOrder = sceneEventPerformance?.invitationStageOrder || [];
    const orderOf = (key: string) => {
      const index = visitOrder.indexOf(key);
      return followerOrder[key] ?? followingCharacters.length + (index < 0 ? visitOrder.length : index);
    };
    const ordered = [...dialogueEntries, ...visitEntries, ...followerEntries]
      .map((entry, index) => ({ entry, index }))
      .sort((left, right) => orderOf(left.entry.key) - orderOf(right.entry.key) || left.index - right.index)
      .map(({ entry }) => entry);
    // 场上最多 3 人。和没跟着你的人说话、而三位都跟着时，排在最后的跟随者先让出位置给对方，
    // 前面的人站位不动；聊完她就回到原位。
    const STAGE_LIMIT = 3;
    const outsiders = ordered.filter((entry) => !(entry.key in followerOrder));
    const insiders = ordered.filter((entry) => entry.key in followerOrder);
    const stageEntries = [
      ...insiders.slice(0, Math.max(0, STAGE_LIMIT - outsiders.length)),
      ...outsiders,
    ].slice(0, STAGE_LIMIT);
    if (!stageEntries.length) return null;
    if (!isActiveDialogueOpen || stageEntries.length === 1) {
      return stageEntries.map((entry) => ({ ...entry, stageState: "active" as const }));
    }
    return stageEntries;
  };

  const useCompactRightDock =
    !breachEnabled &&
    !PLAY_EXTRAS_ENABLED &&
    !activeScenario?.dialogueGameplay &&
    !canEditHudLayout;
  const dialogueDrawerTargetWidth = Math.round(
    Math.min(432, Math.max(360, (hudFrameSize.width || 1440) * 0.3)),
  );
  // 跟随的小条和「位置」面板只占右侧暗幕左边的空地；平时逛图给画面满宽。
  const followChromeInsets = {
    left: 0,
    right: useCompactRightDock
      ? followHudHidden
        ? 0
        : focusHotspotId
          ? dialogueDrawerTargetWidth
          : quickCreatorOpen
            ? 392
            : 0
      : streamCollapsed || followHudHidden
        ? 0
        : Math.max(0, Math.round(streamPanelLayout.width)),
  };

  // 点场上立绘：没在聊时开聊（跟着你的人）；正在聊时把她设成下一句的对象。
  const clickStagePortrait = (characterKey: string) => {
    if (focusHotspotId && sceneEventPerformance) {
      const participant = sceneEventPerformance.participants.find(
        (candidate) =>
          candidate.characterId === characterKey ||
          candidate.name === worldCharacters[characterKey]?.name,
      );
      if (participant) {
        playUiSound("select");
        selectAddresseeManually(participant.id);
      }
      return;
    }
    const character = worldCharacters[characterKey];
    if (character && isFollowingPlayer(character)) chatWithFollowingCharacter(character);
  };

  const renderFollowingCompanions = () => {
    const stageEntries = collectStageEntries();
    if (!stageEntries) return null;
    // 统一舞台逻辑（2026-12-15 主人定调）：
    // 同行同伴与对话中人物共用完全同一套无框 100% 实色半身渲染逻辑、同一套舒展比例（48%/46%/43%）、
    // 同一套「位置」校准与 V5 动态眼头跟随——逛图时稳站左下角，开聊时只顺滑让出右侧暗幕、绝不缩水成两套显示。
    // 路过/未入画角色则独立走右下角有框「邂逅轻签」UI。
    const isDialogueStageActive = invitation.dialogue || Boolean(focusHotspot && focusHotspot.type === "dialogue");
    const frameW = Math.max(320, hudFrameSize.width || 1180);
    const frameH = Math.max(360, hudFrameSize.height || 760);
    const count = stageEntries.length;
    const VISIBLE = PORTRAIT_VISIBLE;
    const ASPECT = PORTRAIT_ASPECT;
    const OVERLAP = 0.08;
    const rightStageInset = isDialogueStageActive
      ? useCompactRightDock
        ? dialogueDrawerTargetWidth
        : followChromeInsets.right
      : 0;
    const leftPad = 20;
    const availableWidth = Math.max(220, frameW - rightStageInset - leftPad - 20);
    const visibleByHeight = frameH * (count === 1 ? 0.48 : count === 2 ? 0.46 : 0.43);
    const visibleByWidth =
      (availableWidth / (ASPECT * (count - OVERLAP * (count - 1)))) * VISIBLE;
    const baseVisible = Math.min(visibleByHeight, visibleByWidth);
    const groupLayout = layoutPortraitGroup(
      stageEntries.map(entry => entry.stage), focusPanelSettings.portraitGroup, baseVisible, frameH,
    );
    const breathProfiles = [
      { dur: "4.6s", delay: "-0.8s" },
      { dur: "5.3s", delay: "-2.1s" },
      { dur: "4.9s", delay: "-3.4s" },
    ];
    return (
      <div
        className={`wg-focus-layer wg-follow-layer pointer-events-none absolute inset-0 z-[35] ${
          isDialogueStageActive ? "is-stage-dialogue" : "is-stage-explore"
        }`}
        data-focus-visual-kind="character"
        data-selecting-photo={selectingPhoto || undefined}
        data-stage-mode={isDialogueStageActive ? "dialogue" : "explore"}
        data-testid="following-companions"
      >
        <div
          className={`wg-stage-viewport pointer-events-none relative z-[2] flex h-full w-full items-end overflow-hidden transition-[padding] duration-[380ms] ease-out ${
            isDialogueStageActive ? "justify-center" : "justify-start"
          }`}
          style={{
            ...focusPanelStyle,
            paddingLeft: `${Math.round(leftPad)}px`,
            paddingRight: `${Math.round(rightStageInset + (isDialogueStageActive ? 20 : 16))}px`,
          }}
        >
          {stageEntries.map((entry, index) => {
            const { visible, figureHeight, shiftX, shiftY } = groupLayout[index];
            const breath = breathProfiles[index % breathProfiles.length];
            const breathStyle = {
              "--wg-breath-dur": breath.dur,
              "--wg-breath-delay": breath.delay,
            } as CSSProperties;
            const actorHeadpat = findPendingHeadpatForActor(pendingHeadpats, {
              id: entry.key,
              profileId: entry.profileId,
              name: entry.name,
            });
            const actorHeadpatBursts = matchHeadpatBurstsForActor({
              id: entry.key,
              profileId: entry.profileId,
              name: entry.name,
            });
            const headpatSide: "left" | "right" =
              isDialogueStageActive && count >= 2 && index === 0 ? "left" : "right";
            const headpatTopPercent =
              isDialogueStageActive && count === 3 && index === 1 ? 4 : 12;
            const headpatLeftPercent =
              headpatSide === "left"
                ? count === 3
                  ? 26
                  : 28
                : isDialogueStageActive && count === 3 && index === 1
                  ? 66
                  : 70;
            return (
              <div
                key={entry.key}
                className="wg-stage-actor-slot pointer-events-none flex shrink-0 items-end justify-center"
                style={{
                  height: `${Math.round(figureHeight)}px`,
                  marginLeft: index ? `${Math.round(-figureHeight * ASPECT * OVERLAP)}px` : undefined,
                  transform: `translate(${Math.round(shiftX)}px, ${Math.round(shiftY)}px)`,
                }}
                data-testid="following-companion"
                data-character-id={entry.key}
                data-visible-height={Math.round(visible)}
                data-stage-state={entry.stageState}
                data-addressed={entry.isAddressed ? "true" : "false"}
              >
                <div
                  className="relative flex h-full items-end justify-center overflow-visible"
                  style={{
                    transform: `translateX(${entry.stage.offsetX || 0}%)`,
                  }}
                  onClick={() => clickStagePortrait(entry.key)}
                  data-testid="stage-portrait-hit"
                >
                  {/* 鼠标移到场上的人身上，出和全景里一样的「名字 · 点击说话」小卡（G61）。 */}
                  {!invitation.stageIds.includes(entry.key) && <MarkerTag
                    kind="talk"
                    name={entry.name}
                    hint={focusHotspotId ? (entry.isAddressed ? "当前对象" : "点击对她说") : "点击说话"}
                    dot={false}
                    className="wg-stage-portrait-tag"
                  />}
                  <StageHeadpatOverlay
                    characterKey={actorHeadpat?.characterKey}
                    characterName={entry.name}
                    count={actorHeadpat?.count || 0}
                    bursts={actorHeadpatBursts}
                    side={headpatSide}
                    topPercent={headpatTopPercent}
                    leftPercent={headpatLeftPercent}
                    disabled={sceneEventGenerating}
                    onClear={removeCharacterHeadpat}
                  />
                  <div className="wg-stage-actor-body">
                    <div className="wg-stage-actor-breath" style={breathStyle}>
                      <StageActorMotionWrap
                        motion={entry.motion}
                        motionTriggerKey={entry.motionTriggerKey}
                      >
                        {/* 点场上的人就是和她说话；对话中点谁，下一句就默认对谁说。点/抚头顶可摸头，轻点脸颊可戳脸，拖下巴可轻托，旁边空白照常能拖动视角。 */}
                        {(() => {
                          const stageChar = worldCharacters[entry.key];
                          const effectiveMood = stageChar
                            ? resolveEffectiveCharacterMood({
                                moodState: stageChar.moodState,
                                moodReason: stageChar.moodReason,
                                moodUpdatedAtMinutes: stageChar.moodUpdatedAtMinutes,
                                currentTotalMinutes: runtimeState.totalMinutes,
                              }).mood
                            : undefined;
                          const liveMood =
                            entry.portraitMood ||
                            (entry.stageState === "active"
                              ? (activeSceneEventBeat?.portraitMood || stageChar?.activePortraitMood || effectiveMood)
                              : (stageChar?.activePortraitMood || undefined));
                          return (
                            <DialogueCharacterPortrait
                              scenario={activeScenario}
                              characterId={entry.profileId}
                              portraitId={entry.portraitId}
                              src={entry.src}
                              alt={entry.name}
                              speaking={false}
                              speechText={undefined}
                              ambientFilter={portraitAmbientFilter}
                              attitude="warm"
                              liveMood={liveMood}
                              getListening={() =>
                                Boolean(
                                  focusHotspotId &&
                                    !sceneEventGenerating &&
                                    entry.isAddressed &&
                                    sceneEventInput.read().trim().length > 0,
                                )
                              }
                              onTouchEvent={(notice) => {
                                if (notice.kind !== "headpat") return;
                                recordCharacterHeadpat(entry.key || entry.profileId, entry.name);
                              }}
                              className="pointer-events-auto h-full w-auto cursor-pointer object-contain object-bottom"
                            />
                          );
                        })()}
                      </StageActorMotionWrap>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {followPositionOpen && !focusHotspotId && !sceneMapOpen && !dailyModalState.open && followingCharacters[0] && (
            <div
              // 立绘从左往右排，面板贴着右侧那一栏的左边，调的时候既不挡人、也不压住右栏。
              // 放在空地的上半部：立绘站在下半部，三四个人排开时也不会被面板盖住。
              style={{ right: `${followChromeInsets.right + 12}px` }}
              className="pointer-events-auto absolute top-[min(26%,210px)] z-10 w-[min(92vw,284px)] rounded-lg border border-[#d5b474]/28 bg-[#0b0d12]/94 p-3.5 text-[11.5px] text-[#f4ece0]/82 shadow-[0_18px_44px_rgba(0,0,0,0.68)] backdrop-blur-xl"
              data-testid="following-position-panel"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-white/50">全员立绘位置</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => updateFocusPanelSettings({ portraitGroup: defaultPortraitGroup })}
                    className="rounded-md px-1.5 py-0.5 text-white/45 hover:bg-white/10 hover:text-white/80"
                    data-testid="following-position-reset"
                  >
                    还原
                  </button>
                  <button
                    type="button"
                    aria-label="关闭位置调整"
                    title="关闭位置调整"
                    onClick={() => setFollowPositionOpen(false)}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md text-white/45 hover:bg-white/10 hover:text-white/85"
                    data-testid="following-position-close"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <PortraitGroupControls compact group={focusPanelSettings.portraitGroup}
                onChange={portraitGroup => updateFocusPanelSettings({ portraitGroup })} />
            </div>
        )}
        {/* 底部极简跟随条：停靠在右下角，与左下 28% 同行立绘互不遮挡，也不压地面中心出口；开对话时自动收起。 */}
        {followingCharacters.length > 0 && (
        <div
          className={`wg-following-bar-wrap pointer-events-none absolute bottom-[18px] z-[6] flex justify-end ${
            focusHotspotId ? "is-dialogue-hidden" : ""
          }`}
          style={{
            left: `${followChromeInsets.left + 16}px`,
            right: `${followChromeInsets.right + 20}px`,
          }}
          aria-hidden={Boolean(focusHotspotId)}
        >
        <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto whitespace-nowrap rounded-[6px] border border-[#f3ede2]/12 bg-[#0a0b0f]/76 px-1.5 py-1 text-[11.5px] text-[#f3ede2]/80 shadow-[0_10px_28px_rgba(0,0,0,0.46)] backdrop-blur-md" data-testid="following-controls">
          {followingCharacters.length > 1 ? (
            <>
              <span className="shrink-0 pl-2 pr-1 text-white/50">跟着你</span>
              {/* 多人时每人一个小标签，点 × 就让这个人不跟了；省掉一长串「某某不跟了」。 */}
              {followingCharacters.map((character) => (
                <button
                  key={character.id}
                  type="button"
                  onClick={() => {
                    playUiSound("close");
                    setCharacterFollowingPlayer(character.id, false);
                    setFollowHudShown(true);
                  }}
                  className="group inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-white/[0.06] px-2 text-white/75 hover:bg-white/12 hover:text-white"
                  data-testid="following-stop"
                  aria-label={`${character.name}不跟了`}
                  title={`${character.name}不跟了`}
                >
                  {character.name}
                  <X className="h-3 w-3 text-white/40 group-hover:text-white/80" />
                </button>
              ))}
            </>
          ) : (
            <span className="shrink-0 px-2 text-white/60">{followingCharacters[0]?.name}跟着你</span>
          )}
          <button
            type="button"
            onClick={() => {
              const first = followingCharacters[0];
              if (first) chatWithFollowingCharacter(first);
            }}
            disabled={isGenerating || sceneEventGenerating || !followingCharacters.length}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 font-semibold text-border-gold hover:bg-white/10 disabled:opacity-40"
            data-testid="following-chat"
            title="打开对话；栏里再选这次和谁说话"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            对话
          </button>
          <button
            type="button"
            onClick={() => {
              const first = followingCharacters[0];
              startObjectInteractionBoxSelect(first?.id || null);
            }}
            disabled={isGenerating || sceneEventGenerating || !followingCharacters.length}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-white/82 hover:bg-white/10 hover:text-border-gold disabled:opacity-40"
            data-testid="following-object-interact"
            title={`框选眼前物品或机关，和${followingCharacters[0]?.name || "同伴"}一起互动并可出插图`}
          >
            <Crop className="h-3.5 w-3.5" />
            互动景物
          </button>
          <button
            type="button"
            onClick={() => setFollowPositionOpen((open) => !open)}
            className={`inline-flex h-7 shrink-0 items-center rounded-full px-2.5 hover:bg-white/10 ${followPositionOpen ? "bg-white/10 text-white" : ""}`}
            data-testid="following-position"
            title="调整全员立绘：大小 / 左右 / 高低"
          >
            位置
          </button>
          <button
            type="button"
            onClick={() => setFollowHudShown((shown) => !shown)}
            className="inline-flex h-7 shrink-0 items-center rounded-full px-2.5 hover:bg-white/10"
            data-testid="following-toggle-hud"
          >
            {followHudShown ? "收起界面" : "显示界面"}
          </button>
          {followingCharacters.length === 1 && (
            <button
              type="button"
              onClick={() => {
                playUiSound("close");
                setCharacterFollowingPlayer(followingCharacters[0].id, false);
                setFollowHudShown(true);
              }}
              className="inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-white/70 hover:bg-white/10 hover:text-white"
              data-testid="following-stop"
              aria-label={`${followingCharacters[0].name}不跟了`}
            >
              不跟了
            </button>
          )}
        </div>
        </div>
        )}
      </div>
    );
  };

  const openCharacterDossierFromInteraction = async (
    hotspot: SceneHotspot,
    characterId: string,
  ) => {
    if (!worldCharacters[characterId] || sceneEventGenerating) return;
    const closed = await closeFocusHotspot(hotspot);
    if (!closed) return;
    setSelectedCharacterDossierId(characterId);
    setWorldPanelOpen("characters");
  };

  const createSceneEventParticipantFromHotspot = (
    hotspot: SceneHotspot,
    index: number,
  ): SceneEventParticipant => {
    const characterEntry = findWorldCharacterEntryForHotspot(hotspot, worldCharacters);
    const visual = getFocusHotspotVisual(hotspot, null);
    const isCharacter = isFocusVisualCharacterTarget(hotspot);
    const profile = getRuntimeCharacterProfileForHotspot({
      profile: findScenarioCharacterProfileForHotspot(activeScenario, hotspot),
      hotspot,
      worldCharacter: characterEntry?.[1],
      focusVisual: visual,
      worldExtensions,
    });
    const hotspotPortraitVariants = isCharacter
      ? getDialoguePortraitVariants(profile, hotspot, worldExtensions, worldCharacters)
      : [];
    const portraitOptions = isCharacter
      ? [...buildSceneEventPortraitOptions(hotspotPortraitVariants)].slice(
          0,
          CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET,
        )
      : [];
    const activePortrait = isCharacter
      ? getActiveCharacterPortraitVariant(characterEntry?.[1])
      : null;
    const hotspotEffectiveMood =
      isCharacter && characterEntry?.[1]
        ? resolveEffectiveCharacterMood({
            moodState: characterEntry[1].moodState,
            moodReason: characterEntry[1].moodReason,
            moodUpdatedAtMinutes: characterEntry[1].moodUpdatedAtMinutes,
            currentTotalMinutes: normalizeWorldRuntime(worldState.runtime).totalMinutes,
          }).mood
        : "calm";
    const angryPortraitChoice =
      isCharacter && (hotspotEffectiveMood === "angry" || hotspotEffectiveMood === "annoyed")
        ? resolvePortraitVariantFromMoodOrId(hotspotPortraitVariants, { mood: "生气" })
        : undefined;
    const name =
      hotspot.characterName ||
      characterEntry?.[1]?.name ||
      hotspot.entityName ||
      getHotspotDisplayLabel(hotspot);
    return {
      id: `hotspot_${hotspot.id}`,
      name,
      kind: isCharacter ? "character" : "object",
      hotspotId: hotspot.id,
      characterId: hotspot.characterId || characterEntry?.[0],
      visualUrl: visual?.src,
      visualLabel: visual?.label,
      portraitVariantId:
        angryPortraitChoice?.id ||
        characterEntry?.[1]?.activePortraitVariantId ||
        hotspot.activePortraitVariantId ||
        activePortrait?.id,
      portraitMood:
        angryPortraitChoice?.mood ||
        characterEntry?.[1]?.activePortraitMood ||
        hotspot.activePortraitMood ||
        activePortrait?.mood,
      portraitOptions,
      stageSlot: isCharacter
        ? index === 0
          ? "left"
          : "right"
        : "center",
    };
  };

  const createSceneEventParticipantFromPresenceCharacter = (
    character: { id: string; name: string; stateLabel?: string | null; hotspotId?: string },
    index: number,
  ): SceneEventParticipant | null => {
    const byHotspot = character.hotspotId
      ? sceneHotspots.find(
          (hotspot) =>
            hotspot.id === character.hotspotId &&
            isAnchoredCharacterSceneHotspot(hotspot, hotspotsById),
        )
      : undefined;
    const matchedHotspot =
      byHotspot ||
      sceneHotspots.find((hotspot) => {
        if (!isAnchoredCharacterSceneHotspot(hotspot, hotspotsById)) return false;
        const keys = [
          hotspot.characterId,
          hotspot.characterName,
          hotspot.entityName,
          hotspot.label,
        ]
          .map((value) => characterProfileMatchKey(value))
          .filter(Boolean);
        const idKey = characterProfileMatchKey(character.id);
        const nameKey = characterProfileMatchKey(character.name);
        return keys.some(
          (key) =>
            key === idKey ||
            key === nameKey ||
            (nameKey && key.includes(nameKey)) ||
            (nameKey && nameKey.includes(key)),
        );
      });
    if (matchedHotspot) {
      return createSceneEventParticipantFromHotspot(matchedHotspot, index);
    }

    const worldCharacter = worldCharacters[character.id];
    const registryCharacter = worldState.entities.characters[character.id];
    const profile = (activeScenario.characterProfiles || []).find((candidate) => {
      const keys = [
        candidate.id,
        candidate.name,
        ...getCharacterProfileAliasKeys(candidate),
      ]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      const idKey = characterProfileMatchKey(character.id);
      const nameKey = characterProfileMatchKey(character.name);
      return keys.some(
        (key) =>
          key === idKey ||
          key === nameKey ||
          (nameKey && key.includes(nameKey)) ||
          (nameKey && nameKey.includes(key)),
      );
    });
    const portraitVariants = getDialoguePortraitVariants(
      getRuntimeCharacterProfileForHotspot({
        profile,
        hotspot: {
          id: `presence_${character.id}`,
          type: "dialogue",
          label: character.name,
          x: 0,
          y: 0,
          createdAt: 0,
          entityKind: "character",
          entityName: character.name,
          characterId: character.id,
          characterName: character.name,
          focusDisplayMode: "dialogue-portrait",
          focusVisualKind: "character",
        },
        worldCharacter,
        worldExtensions,
      }),
      {
        id: `presence_${character.id}`,
        type: "dialogue",
        label: character.name,
        x: 0,
        y: 0,
        createdAt: 0,
        entityKind: "character",
        entityName: character.name,
        characterId: character.id,
        characterName: character.name,
        focusDisplayMode: "dialogue-portrait",
        focusVisualKind: "character",
      },
      worldExtensions,
      worldCharacters,
    );
    const builtPortraitOptions = buildSceneEventPortraitOptions(portraitVariants);
    const presenceEffectiveMood = worldCharacter
      ? resolveEffectiveCharacterMood({
          moodState: worldCharacter.moodState,
          moodReason: worldCharacter.moodReason,
          moodUpdatedAtMinutes: worldCharacter.moodUpdatedAtMinutes,
          currentTotalMinutes: normalizeWorldRuntime(worldState.runtime).totalMinutes,
        }).mood
      : "calm";
    const angryPresenceVariant =
      presenceEffectiveMood === "angry" || presenceEffectiveMood === "annoyed"
        ? resolvePortraitVariantFromMoodOrId(portraitVariants, { mood: "生气" })
        : undefined;
    const firstVariant =
      angryPresenceVariant ||
      getActiveCharacterPortraitVariant(worldCharacter) ||
      portraitVariants[0];
    return {
      id: `character_${character.id}`,
      name: worldCharacter?.name || registryCharacter?.name || character.name,
      kind: "character",
      characterId: character.id,
      visualUrl:
        firstVariant?.cutoutImage ||
        firstVariant?.image ||
        registryCharacter?.portraitCutoutImageUrl ||
        registryCharacter?.portraitImageUrl ||
        "",
      visualLabel: firstVariant?.label || character.stateLabel || character.name,
      portraitVariantId: angryPresenceVariant?.id || firstVariant?.id,
      portraitMood: angryPresenceVariant?.mood || firstVariant?.mood,
      portraitOptions: builtPortraitOptions,
      stageSlot: index % 2 === 0 ? "right" : "left",
    };
  };

  const findHotspotForSceneEventParticipant = (
    participant: SceneEventParticipant,
  ): SceneHotspot | undefined => {
    const canUseParticipantHotspot = (hotspot: SceneHotspot) =>
      participant.kind !== "character" || isAnchoredCharacterSceneHotspot(hotspot, hotspotsById);
    if (participant.hotspotId) {
      const byId = sceneHotspots.find((hotspot) => hotspot.id === participant.hotspotId);
      if (byId && canUseParticipantHotspot(byId)) return byId;
    }
    const participantNameKey = characterProfileMatchKey(participant.name);
    const participantCharacterKey = characterProfileMatchKey(participant.characterId);
    return sceneHotspots.find((hotspot) => {
      if (!canUseParticipantHotspot(hotspot)) return false;
      const keys = [
        hotspot.characterId,
        hotspot.characterName,
        hotspot.entityName,
        hotspot.label,
      ]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      return keys.some(
        (key) =>
          key === participantNameKey ||
          key === participantCharacterKey ||
          (participantNameKey && key.includes(participantNameKey)) ||
          (participantNameKey && participantNameKey.includes(key)),
      );
    });
  };

  const findProfileForSceneEventParticipant = (
    participant: SceneEventParticipant,
    hotspot?: SceneHotspot,
  ): ScenarioCharacterProfile | undefined => {
    if (hotspot) {
      const profile = findScenarioCharacterProfileForHotspot(activeScenario, hotspot);
      if (profile) return profile;
    }
    const participantNameKey = characterProfileMatchKey(participant.name);
    const participantCharacterKey = characterProfileMatchKey(participant.characterId);
    return (activeScenario.characterProfiles || []).find((profile) => {
      const keys = [
        profile.id,
        profile.name,
        ...getCharacterProfileAliasKeys(profile),
      ]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      return keys.some(
        (key) =>
          key === participantCharacterKey ||
          key === participantNameKey ||
          (participantNameKey && key.includes(participantNameKey)) ||
          (participantNameKey && participantNameKey.includes(key)),
      );
    });
  };

  const createSceneEventFallbackHotspot = (
    participant: SceneEventParticipant,
  ): SceneHotspot => ({
    id: `scene_event_participant_${participant.id}`,
    type: "dialogue",
    label: participant.name,
    x: 0,
    y: 0,
    createdAt: 0,
    entityKind: participant.kind === "character" ? "character" : "item",
    entityName: participant.name,
    interactionMode: participant.kind === "character" ? "dialogue" : "inspect",
    characterId: participant.characterId,
    characterName: participant.kind === "character" ? participant.name : undefined,
  });

  const resolveSceneEventParticipantVisual = (
    participant: SceneEventParticipant,
    beat: SceneEventBeat | null,
  ) => {
    const hotspot = findHotspotForSceneEventParticipant(participant);
    if (participant.kind !== "character" && hotspot) {
      const focusVisual = getFocusHotspotVisual(hotspot, null);
      if (focusVisual?.src) {
        return {
          src: focusVisual.src,
          label: focusVisual.label || participant.visualLabel || participant.name,
          portraitVariantId: undefined,
          portraitMood: undefined,
        };
      }
      const participantKey = characterProfileMatchKey(participant.name);
      const labelKey = characterProfileMatchKey(participant.visualLabel);
      const relatedHotspot = sceneHotspots.find((candidate) => {
        if (candidate.id === hotspot.id || isFocusVisualNavigationHotspot(candidate)) return false;
        const keys = [
          candidate.entityName,
          candidate.pickupItemName,
          candidate.characterName,
          candidate.label,
        ]
          .map((value) => characterProfileMatchKey(value))
          .filter(Boolean);
        return keys.some(
          (key) =>
            key === participantKey ||
            key === labelKey ||
            (participantKey && key.includes(participantKey)) ||
            (participantKey && participantKey.includes(key)),
        );
      });
      if (relatedHotspot) {
        const relatedVisual = getFocusHotspotVisual(relatedHotspot, null);
        if (relatedVisual?.src) {
          return {
            src: relatedVisual.src,
            label: relatedVisual.label || participant.visualLabel || participant.name,
            portraitVariantId: undefined,
            portraitMood: undefined,
          };
        }
      }
    }
    const portraitHotspot = hotspot || createSceneEventFallbackHotspot(participant);
    const profile = getRuntimeCharacterProfileForHotspot({
      profile: findProfileForSceneEventParticipant(participant, hotspot),
      hotspot: portraitHotspot,
      worldCharacter: participant.characterId
        ? worldCharacters[participant.characterId]
        : undefined,
      worldExtensions,
      focusVisual: participant.visualUrl
        ? {
            src: participant.visualUrl,
            label: participant.visualLabel || participant.name,
            badge: "舞台",
            kind: participant.kind === "character" ? "character" : "object",
            displayMode: participant.kind === "character" ? "dialogue-portrait" : "inspect-object",
            isCutout: true,
          }
        : undefined,
    });
    const direction = getSceneEventBeatDirection(beat, participant.id);
    const participantPortrait = beat?.participantPortraits?.[participant.id];
    const isActiveParticipant =
      Boolean(beat) &&
      (participant.id === beat?.speakerId || participant.id === beat?.actorId);
    const variants =
      participant.kind === "character"
        ? [
            ...getParticipantPortraitOptionVariants(participant),
            ...getDialoguePortraitVariants(profile, portraitHotspot, worldExtensions, worldCharacters),
          ]
        : [];
    const explicitVariantId =
      direction?.portraitVariantId ||
      participantPortrait?.portraitVariantId ||
      (isActiveParticipant ? beat?.portraitVariantId : undefined);
    const fallbackVariantId = participant.portraitVariantId;
    const targetMood =
      direction?.portraitMood ||
      participantPortrait?.portraitMood ||
      (isActiveParticipant ? beat?.portraitMood || inferPortraitMoodFromText(beat?.text || "") : undefined) ||
      participant.portraitMood;
    // Ignore stale pose ids and cached portraitOptions in saved events, but keep the live emotion.
    const base = participant.kind === "character" && gameplayBasePortrait(profile,
      participant.characterId ? worldCharacters[participant.characterId] : undefined);
    if (base) return {
      src: getCharacterReferenceDisplayImage(base), label: participant.name,
      portraitVariantId: base.id, portraitMood: targetMood,
    };
    const explicitVariant = explicitVariantId
      ? resolvePortraitVariantFromMoodOrId(variants, {
          id: explicitVariantId,
          mood: targetMood,
          text: isActiveParticipant ? beat?.text : undefined,
        })
      : null;
    const moodVariant = targetMood
      ? resolvePortraitVariantFromMoodOrId(variants, {
          mood: targetMood,
          text: isActiveParticipant ? beat?.text : undefined,
        })
      : null;
    const fallbackVariant = fallbackVariantId
      ? resolvePortraitVariantFromMoodOrId(variants, {
          id: fallbackVariantId,
        })
      : null;
    const variant =
      explicitVariant ||
      moodVariant ||
      fallbackVariant ||
      (hotspot ? resolveDialoguePortraitVariant(profile, hotspot, null, worldExtensions, worldCharacters) : null) ||
      variants[0] ||
      null;

    return {
      src: getCharacterReferenceDisplayImage(variant) || participant.visualUrl || "",
      label: variant?.label || participant.visualLabel || participant.name,
      portraitVariantId: variant?.id || explicitVariantId || fallbackVariantId,
      portraitMood: variant?.mood || targetMood || participant.portraitMood,
    };
  };

  const getSceneEventParticipantPortraitStageSettings = (
    participant: SceneEventParticipant,
  ) => {
    if (participant.kind !== "character") return defaultPortraitStageSettings;
    const hotspot = findHotspotForSceneEventParticipant(participant);
    const portraitHotspot = hotspot || createSceneEventFallbackHotspot(participant);
    const profile = findProfileForSceneEventParticipant(participant, hotspot);
    const characterKey = getPortraitLibraryCharacterKey(profile, portraitHotspot, worldCharacters);
    const characterState =
      (participant.characterId ? worldCharacters[participant.characterId] : undefined) ||
      (characterKey ? worldCharacters[characterKey] : undefined);
    return characterState
      ? getPortraitStageSettingsForCharacterFromRecord(
          worldExtensions.portraitStageSettingsByCharacterKey,
          characterState,
        )
      : normalizePortraitStageSettings(
          worldExtensions.portraitStageSettingsByCharacterKey?.[characterKey],
        );
  };

  const resolvePresenceCharacterAvatar = (character: { id: string; name: string; hotspotId?: string }) => {
    const dossierAvatar = getCharacterReferenceDisplayImage(gameplayBasePortrait(undefined, worldCharacters[character.id])) ||
      getCharacterAvatarImage(worldCharacters[character.id]);
    if (dossierAvatar) return dossierAvatar;
    const characterKey = characterProfileMatchKey(character.id);
    const nameKey = characterProfileMatchKey(character.name);
    const registryCharacter = worldState.entities.characters[character.id];
    if (registryCharacter?.portraitCutoutImageUrl || registryCharacter?.portraitImageUrl) {
      return registryCharacter.portraitCutoutImageUrl || registryCharacter.portraitImageUrl || "";
    }
    const worldCharacter = worldCharacters[character.id];
    const profile = (activeScenario.characterProfiles || []).find((candidate) => {
      const keys = [
        candidate.id,
        candidate.name,
        ...getCharacterProfileAliasKeys(candidate),
      ]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      return keys.some((key) => key === characterKey || key === nameKey);
    });
    const reference = getSelectedScenarioCharacterReference(profile, worldCharacter);
    return getCharacterReferenceDisplayImage(reference);
  };

  const isPromotableWorldCharacter = (characterId: string | null | undefined) => {
    if (!characterId) return false;
    const character = worldCharacters[characterId];
    if (!character) return false;
    if (character.promoted || character.importance === "promoted" || character.importance === "key") return false;
    return character.importance === "temporary" || !character.profileId;
  };

  const promotePresenceCharacter = (
    character: { id: string; name: string; hotspotId?: string },
    event?: MouseEvent<HTMLButtonElement>,
  ) => {
    event?.stopPropagation();
    setPromotionDraft({
      characterId: character.id,
      characterName: character.name,
      source: "presence",
      text: "",
    });
  };





  const findPresenceCharacterHotspot = (character: { id: string; name: string; hotspotId?: string }) => {
    if (character.hotspotId) {
      const byId = sceneHotspots.find((hotspot) => hotspot.id === character.hotspotId);
      if (byId && isAnchoredCharacterSceneHotspot(byId, hotspotsById)) return byId;
    }
    const characterKey = characterProfileMatchKey(character.id);
    const nameKey = characterProfileMatchKey(character.name);
    return sceneHotspots.find((candidate) => {
      if (candidate.visible === false || candidate.generationStatus === "failed") return false;
      if (!isFocusVisualCharacterTarget(candidate)) return false;
      if (!isAnchoredCharacterSceneHotspot(candidate, hotspotsById)) return false;
      const keys = [
        candidate.characterId,
        candidate.characterName,
        candidate.entityName,
        candidate.label,
      ]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      return keys.some(
        (key) =>
          key === characterKey ||
          key === nameKey ||
          (nameKey && key.includes(nameKey)) ||
          (nameKey && nameKey.includes(key)),
      );
    });
  };

  useEffect(() => {
    if (focusHotspotId || sceneMapOpen) {
      setQuickCreatorOpen(false);
      setQuickCreatorEditId(null);
      setRightNearbyOpen(false);
    }
  }, [focusHotspotId, sceneMapOpen]);

  const openQuickCharacterEditor = async (characterId: string) => {
    if (!characterId || !worldCharacters[characterId]) return;
    setFocusedInventoryItemId(null);
    setFocusInfoPanel(null);
    setRightNearbyOpen(false);
    if (focusHotspot || sceneEventPerformance) {
      const closed = await closeFocusHotspot(focusHotspot);
      if (!closed) return;
    }
    playUiSound("open");
    setQuickCreatorEditId(characterId);
    setQuickCreatorOpen(true);
  };

  const openPresenceCharacterInteraction = (
    character: {
      id: string; name: string; stateLabel?: string | null; hotspotId?: string;
    },
    options?: {
      liveEvent?: LiveWorldEvent;
      proactiveGreeting?: ProactiveCharacterGreeting;
      openingSceneScript?: ScenarioOpeningSceneScript;
      resumeOnly?: boolean;
      forcedParticipantIds?: string[];
      greetingActorIds?: ReadonlySet<string>;
      defaultGroupAddressee?: boolean;
    },
  ): { hotspot: SceneHotspot; performance: SceneEventPerformance } | null => {
    const resolvedLiveEvent = options?.liveEvent;
    const resolvedOpeningScript = options?.openingSceneScript;
    const resolvedProactiveGreeting = options?.proactiveGreeting;
    const resumeOnly = options?.resumeOnly ?? false;
    // 跟着玩家的人不借用她原场景里的热点：那个热点换场景就不存在了，聊天会被一起清掉。
    // 用临时热点开聊，换场景时这段对话才能跟着人走。
    const existingHotspot = isFollowingPlayer(worldCharacters[character.id])
      ? null
      : findPresenceCharacterHotspot(character);
    if (existingHotspot && canHotspotStartStageInteraction(existingHotspot)) {
      setTransientFocusHotspot(null);
      if (
        !resolvedLiveEvent &&
        !resolvedOpeningScript &&
        !resolvedProactiveGreeting &&
        startArmedRuntimeEventMineForHotspot(existingHotspot)
      ) {
        return null;
      }
      const performance = openStageInteractionPerformance(existingHotspot, resolvedLiveEvent, {
        resumeOnly,
        proactiveGreeting: resolvedProactiveGreeting,
        openingSceneScript: resolvedOpeningScript,
        forcedParticipantIds: options?.forcedParticipantIds,
        greetingActorIds: options?.greetingActorIds,
        defaultGroupAddressee: options?.defaultGroupAddressee,
      });
      return performance ? { hotspot: existingHotspot, performance } : null;
    }
    const participant = createSceneEventParticipantFromPresenceCharacter(character, 0);
    const currentAction = normalizeWorldCharacterStateLabel(character.stateLabel, character.name);
    const transientHotspot: SceneHotspot = {
      id: `presence_interaction_${character.id}_${Date.now()}`,
      type: "dialogue",
      characterId: character.id,
      label: character.name,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      content: currentAction && currentAction !== character.name
        ? currentAction.startsWith(character.name)
          ? currentAction
          : `${character.name}：${currentAction}`
        : `${character.name}正在当前场景里。`,
      sourceSceneId: currentScene.id,
      createdByAction: "当前在场栏互动",
      createdAt: Date.now(),
      entityKind: "character",
      entityName: character.name,
      interactionMode: "dialogue",
      focusDisplayMode: "dialogue-portrait",
      activePortraitVariantId: participant?.portraitVariantId,
      activePortraitMood: participant?.portraitMood,
      characterName: character.name,
    };
    setTransientFocusHotspot(transientHotspot);
    const performance = openStageInteractionPerformance(transientHotspot, resolvedLiveEvent, {
      presenceAction: currentAction,
      resumeOnly,
      proactiveGreeting: resolvedProactiveGreeting,
      openingSceneScript: resolvedOpeningScript,
      forcedParticipantIds: options?.forcedParticipantIds,
      greetingActorIds: options?.greetingActorIds,
      defaultGroupAddressee: options?.defaultGroupAddressee,
    });
    return performance ? { hotspot: transientHotspot, performance } : null;
  };

  const openPresenceCharacterInteractionWithFocus = async (
    character: {
      id: string; name: string; stateLabel?: string | null; hotspotId?: string;
    },
    options?: Parameters<typeof openPresenceCharacterInteraction>[1] & {
      holdMs?: number;
      alreadyAlignedHoldMs?: number;
    },
  ): Promise<{ hotspot: SceneHotspot; performance: SceneEventPerformance } | null> => {
    const launchSceneId = currentScene.id;
    const existingHotspot = isFollowingPlayer(worldCharacters[character.id])
      ? null
      : findPresenceCharacterHotspot(character);
    if (existingHotspot && canHotspotStartStageInteraction(existingHotspot)) {
      flashHotspotFeedback(existingHotspot.id, "open");
      const aligned = await focusHotspotBeforeDialogue(existingHotspot, {
        holdMs: options?.holdMs ?? 240,
        alreadyAlignedHoldMs: options?.alreadyAlignedHoldMs ?? 70,
      });
      if (!aligned || currentSceneIdRef.current !== launchSceneId) return null;
    }
    return openPresenceCharacterInteraction(character, options);
  };

  const buildSceneEventInteractionParticipantPool = (
    anchorHotspot: SceneHotspot,
  ): SceneEventParticipantPool => {
    const usedHotspotIds = new Set<string>([anchorHotspot.id]);
    const usedCharacterIds = new Set<string>();
    const anchorBase = createSceneEventParticipantFromHotspot(anchorHotspot, 0);
    if (anchorBase.characterId) usedCharacterIds.add(anchorBase.characterId);
    const anchorIsObject = anchorBase.kind === "object";
    const getInteractionStageSlot = (
      index: number,
      kind: SceneEventParticipant["kind"],
    ): SceneEventParticipant["stageSlot"] => {
      if (kind === "object") return "center";
      if (anchorIsObject) {
        return (["left", "right", "left", "right"] as Array<SceneEventParticipant["stageSlot"]>)[index - 1] ||
          "right";
      }
      return (["left", "right", "center", "left", "right"] as Array<SceneEventParticipant["stageSlot"]>)[index] ||
        "center";
    };
    const anchor = {
      ...anchorBase,
      stageSlot: getInteractionStageSlot(0, anchorBase.kind),
    };
    const presentCandidateParticipants = sceneHotspots
      .filter((candidate) => {
        if (candidate.id === anchorHotspot.id) return false;
        if (candidate.visible === false || candidate.generationStatus === "failed") return false;
        if (usedHotspotIds.has(candidate.id)) return false;
        return isSceneEventCharacterHotspotCandidate(candidate, hotspotsById);
      })
      .filter((candidate) => {
        const characterId = candidate.characterId || findWorldCharacterEntryForHotspot(candidate, worldCharacters)?.[0];
        if (!characterId) return true;
        return scenePresenceSummary.ledger.presentCharacterIds.includes(characterId);
      })
      .slice(0, 4)
      .map((candidate, index) => {
        usedHotspotIds.add(candidate.id);
        const participant = createSceneEventParticipantFromHotspot(candidate, index + 1);
        if (participant.characterId) usedCharacterIds.add(participant.characterId);
        return {
          ...participant,
          stageSlot: getInteractionStageSlot(index + 1, participant.kind),
        };
      });
    // 在场但场景里没有热点的人（典型是跟着你的人或前景路过者）必须完整保留在最前面，
    // 绝不被热点上限裁掉；其余空位再补附近与常驻人物。
    const livePresentWithoutHotspot = [
      ...followingCharacters.map((character) => ({
        id: character.id,
        name: character.name,
        stateLabel: character.currentStateLabel,
      })),
      ...scenePresenceSummary.presentCharacters,
    ].filter(
      (character, index, list) =>
        !usedCharacterIds.has(character.id) &&
        list.findIndex((other) => other.id === character.id) === index,
    );
    const livePresentParticipants = livePresentWithoutHotspot.reduce<SceneEventParticipant[]>(
      (acc, character, index) => {
        const participant = createSceneEventParticipantFromPresenceCharacter(
          character,
          presentCandidateParticipants.length + index + 1,
        );
        if (!participant) return acc;
        if (participant.characterId) usedCharacterIds.add(participant.characterId);
        acc.push({
          ...participant,
          stageSlot: getInteractionStageSlot(
            presentCandidateParticipants.length + index + 1,
            participant.kind,
          ),
        });
        return acc;
      },
      [],
    );
    const nearbyPresenceCandidates = [
      ...scenePresenceSummary.nearbyCharacters,
      ...scenePresenceSummary.fixedCharacters,
    ]
      .filter((character, index, list) =>
        !usedCharacterIds.has(character.id) &&
        list.findIndex((other) => other.id === character.id) === index)
      .slice(0, Math.max(0, 4 - presentCandidateParticipants.length - livePresentParticipants.length))
      .reduce<SceneEventParticipant[]>((acc, character, index) => {
        const participant = createSceneEventParticipantFromPresenceCharacter(
          character,
          presentCandidateParticipants.length + livePresentParticipants.length + index + 1,
        );
        if (!participant) return acc;
        if (participant.characterId) usedCharacterIds.add(participant.characterId);
        acc.push({
          ...participant,
          stageSlot: getInteractionStageSlot(
            presentCandidateParticipants.length + livePresentParticipants.length + index + 1,
            participant.kind,
          ),
        });
        return acc;
      }, []);
    return {
      participants: [anchor],
      candidateParticipants: [
        ...livePresentParticipants,
        ...presentCandidateParticipants,
        ...nearbyPresenceCandidates,
      ],
    };
  };

  const buildSceneEventScriptedParticipantPool = (
    anchorHotspot: SceneHotspot,
    scriptLines: string[] = [],
  ): SceneEventParticipantPool => {
    const basePool = buildSceneEventInteractionParticipantPool(anchorHotspot);
    const normalizedScriptLines = scriptLines
      .map((line) => String(line || "").trim())
      .filter(Boolean);
    if (!normalizedScriptLines.length) return basePool;

    const isCandidateMentionedByScript = (candidate: SceneEventParticipant) => {
      const candidateKeys = [
        candidate.name,
        candidate.id,
        candidate.characterId,
      ]
        .map((value) => characterProfileMatchKey(value))
        .filter(Boolean);
      if (!candidateKeys.length) return false;

      return normalizedScriptLines.some((line) => {
        const labelMatch = line.match(/^\s*([^：:\n]{1,24})\s*[：:]/);
        const labelKey = characterProfileMatchKey(labelMatch?.[1]);
        if (!labelKey || ["narration", "ensemble"].includes(labelKey)) return false;
        return candidateKeys.some(
          (key) => key === labelKey || key.includes(labelKey) || labelKey.includes(key),
        );
      });
    };

    const scriptedParticipants = basePool.candidateParticipants.filter(isCandidateMentionedByScript);
    if (!scriptedParticipants.length) return basePool;
    const scriptedIds = new Set(scriptedParticipants.map((participant) => participant.id));
    return {
      participants: mergeSceneEventParticipants(basePool.participants, scriptedParticipants),
      candidateParticipants: basePool.candidateParticipants.filter(
        (participant) => !scriptedIds.has(participant.id),
      ),
    };
  };

  const buildStageInteractionOpeningBeat = (
    hotspot: SceneHotspot,
    participants: SceneEventParticipant[],
    presenceAction?: string,
  ): SceneEventBeat | null => {
    const primary = participants[0];
    if (!primary) return null;
    const pickupAvailability = getHotspotPickupAvailability(hotspot);
    const stageCharacters = participants.filter((participant) => participant.kind === "character");
    const visibleParticipantIds = stageCharacters.length
      ? stageCharacters.map((participant) => participant.id)
      : [primary.id];
    const fallbackText =
      primary.kind === "character"
        ? `${primary.name}就在这里。`
        : pickupAvailability.mode === "allowed"
          ? `${primary.name}就在眼前，当前状态是“可直接拿走”。你也可以先观察、使用道具，或让同场人物对此作出反应。`
          : pickupAvailability.mode === "requires_condition"
            ? `${primary.name}就在眼前，当前状态是“可能可以获得”。它需要先满足条件，或者通过道具、金钱、解锁、说服、交换等方式改变状态。`
            : `${primary.name}就在眼前，当前状态是“固定/不可取”。你仍然可以观察、操作、询问同场人物，或尝试让它触发场景变化。`;
    // 人物热点的 content 经常存着创作/建档期写入的人设简介，绝不能直接拿来当开场白；
    // 只取她此刻在做的具体动作（且排除人设/身份说明和占位词），没有就用干净的自然在场句。
    const primaryWorldCharacter = primary.kind === "character"
      ? worldCharacters[primary.characterId || ""] ||
        Object.values(worldCharacters).find((character) => character.name === primary.name)
      : undefined;
    const primaryProfile = primary.kind === "character"
      ? (activeScenario.characterProfiles || []).find(
          (candidate) =>
            candidate.id === primaryWorldCharacter?.profileId ||
            candidate.id === primary.characterId ||
            candidate.name === primary.name,
        )
      : undefined;
    const runtimeAction = normalizeWorldCharacterStateLabel(primaryWorldCharacter?.currentStateLabel, primary.name);
    // Only the current presence entry can supply a missing action. Authored
    // hotspot content may be a biography, so it is never used for this.
    const primaryAction = runtimeAction || presenceAction || "";
    const hotspotLine = (hotspot.content?.trim() || hotspot.generationMessage?.trim() || "");
    const isPlaceholderLine = (text: string) =>
      /^(?:[^：:\n]{1,16}[：:])?\s*(?:互动|前往|查看|点击|在场|present|unknown)\s*[^\s，。！？]{0,16}$/i.test(text.trim());
    const looksLikeDossierBio = (text: string) => {
      const normalized = text.trim();
      if (!normalized) return false;
      if (/(?:人物设定|角色设定|身份|职业|性格|外貌|习惯|擅长|拥有.{0,8}能力|是.{1,14}的(?:巫女|魔法使|妖怪|女仆|少女|主人|守卫|店主|居民))/.test(normalized)) {
        return true;
      }
      const bioSnippets = [
        primaryProfile?.description,
        primaryProfile?.identity,
        primaryProfile?.role,
        primaryProfile?.personality,
        primaryProfile?.appearance,
        primaryWorldCharacter?.identity,
        primaryWorldCharacter?.role,
        primaryWorldCharacter?.personality,
      ]
        .map((value) => String(value || "").trim())
        .filter((value) => value.length >= 6);
      return bioSnippets.some((snippet) => {
        const probe = snippet.slice(0, Math.min(18, snippet.length));
        return normalized.includes(probe) || snippet.includes(normalized.slice(0, Math.min(18, normalized.length)));
      });
    };
    const usableAction =
      primaryAction &&
      primaryAction !== primary.name &&
      primaryAction.length <= 48 &&
      !isPlaceholderLine(primaryAction) &&
      !looksLikeDossierBio(primaryAction)
        ? primaryAction
        : "";
    const otherStageParticipants = stageCharacters.slice(1);
    const broughtCompanionNames: string[] = [];
    const presentBystanderNames: string[] = [];
    for (const participant of otherStageParticipants) {
      if (!participant.name) continue;
      const worldChar =
        (participant.characterId && worldCharacters[participant.characterId]) ||
        worldCharacterEntries.find((entry) => entry.name === participant.name);
      if (worldChar && isFollowingPlayer(worldChar)) {
        broughtCompanionNames.push(participant.name);
      } else {
        presentBystanderNames.push(participant.name);
      }
    }
    const companionLead = broughtCompanionNames.length
      ? `你带着${broughtCompanionNames.join("、")}走了过来。`
      : "";
    const bystanderTail = presentBystanderNames.length
      ? `（${presentBystanderNames.join("、")}也在一旁）`
      : "";
    const companionTail = `${companionLead}${bystanderTail}`;
    const primaryRoutineStatus =
      primaryWorldCharacter && primary.kind === "character"
        ? getCharacterActiveRoutineStatus(
            primaryWorldCharacter,
            runtimeState.totalMinutes,
            scenesById,
          )
        : null;
    const openingText = primary.kind === "character"
      ? primaryWorldCharacter && isFollowingPlayer(primaryWorldCharacter)
        ? `${primary.name}正陪在你身旁。${companionTail}`
        : primaryRoutineStatus?.isInTransit && primaryRoutineStatus.destinationName
          ? `${primary.name}正路过这里，准备前往【${primaryRoutineStatus.destinationName}】。${companionTail}`
          : usableAction
            ? !runtimeAction && presenceAction
              ? `${usableAction.startsWith(primary.name) ? usableAction : `${primary.name}：${usableAction}`}${companionTail}`
              : `${usableAction.startsWith(primary.name) ? usableAction : usableAction.startsWith("在") ? `${primary.name}正${usableAction}` : `${primary.name}正在${usableAction.replace(/^正在/, "")}`}${/[。！？…]$/.test(usableAction) ? "" : "。"}${companionTail}`
            : `${primary.name}就在这里。${companionTail}`
      : hotspotLine || fallbackText;
    return {
      id: createSceneEventBeatId("stage_interaction_open"),
      kind: primary.kind === "character" ? "action" : "narration",
      actorId: primary.kind === "character" ? primary.id : undefined,
      text: openingText,
      stageDirections: buildSceneEventStageDirections(participants, primary.id, {
        visibleParticipantIds,
      }),
      stateEffects:
        primary.kind === "object"
          ? [
              {
                targetType: "world",
                targetId: hotspot.id,
                label: "对象状态",
                value:
                  pickupAvailability.mode === "allowed"
                    ? "可直接拿走"
                    : pickupAvailability.mode === "requires_condition"
                      ? "可能可以获得"
                      : "固定/不可取",
                summary: pickupAvailability.blockedReason || pickupAvailability.itemName,
              },
            ]
          : undefined,
    };
  };

  const collectStageInteractionHistory = (
    hotspot: SceneHotspot,
    participants: SceneEventParticipant[],
  ): DialogueTurn[] => {
    const anchor = participants[0];
    const anchorKey = characterProfileMatchKey(anchor?.characterId || anchor?.name);
    const isExperiencedTurn = (turn: DialogueTurn) => {
      if (turn.role === "player") return true;
      if (
        turn.id.startsWith("opening_dialogue_character_") ||
        turn.id.startsWith("dialogue_initial_") ||
        turn.id.startsWith("stage_interaction_open_")
      ) {
        return false;
      }
      return Boolean(String(turn.displayText || turn.text || "").trim());
    };
    const sanitizeTurn = (turn: DialogueTurn): DialogueTurn => {
      if (turn.role !== "player") return turn;
      const clean = stripSceneEventPlayerWrapper(turn.displayText || turn.text);
      return { ...turn, text: clean, displayText: clean };
    };
    if (!anchorKey || anchor?.kind !== "character") {
      return (hotspot.dialogueHistory || [])
        .filter(isExperiencedTurn)
        .map(sanitizeTurn)
        .slice(-40);
    }

    return characterEncounterTurns(
      anchor,
      worldExtensions.stageDialogueThreads || [],
      Object.values(scenesById).flatMap((scene) => scene.hotspots || []),
    ).filter(isExperiencedTurn).map(sanitizeTurn).slice(-40);
  };

  const openStageInteractionPerformance = (
    hotspot: SceneHotspot,
    liveEvent?: LiveWorldEvent,
    options?: {
      presenceAction?: string;
      resumeOnly?: boolean;
      proactiveGreeting?: ProactiveCharacterGreeting;
      openingSceneScript?: ScenarioOpeningSceneScript;
      forcedParticipantIds?: string[];
      greetingActorIds?: ReadonlySet<string>;
      defaultGroupAddressee?: boolean;
    },
  ): SceneEventPerformance | null => {
    if (hotspot.type === "dialogue" && ["item", "mechanism"].includes(hotspot.entityKind || "")) {
      setObjectInteractionTarget({ sceneId: currentScene.id, hotspotId: hotspot.id });
      return null;
    }
    if (hotspot.type !== "dialogue" && isFocusVisualCharacterTarget(hotspot)) {
      const dialogueHotspot = findRuntimeEventDialogueHotspot(hotspot, sceneHotspots);
      if (dialogueHotspot && dialogueHotspot.id !== hotspot.id) {
        return openStageInteractionPerformance(dialogueHotspot, liveEvent, options);
      }
    }
    if (!canHotspotStartStageInteraction(hotspot)) return null;
    const recordingPerformance = hotspot.recordingPerformance;
    const basePool = recordingPerformance?.lines?.length
      ? buildSceneEventScriptedParticipantPool(hotspot, recordingPerformance.lines)
      : buildSceneEventInteractionParticipantPool(hotspot);
    // 同一场景里在场的其他人物与同行同伴一起加入这场对话：大家都在场上，由剧情分配谁说话、谁亮谁暗。
    // 只在「在场」或「同行」里挑，附近但不在这个场景的人不会凭空出现。
    const followingIdSet = new Set(followingCharacters.map((character) => character.id));
    const forcedIdSet = new Set((options?.forcedParticipantIds || []).filter(Boolean));
    const basePresentExtraParticipants = basePool.candidateParticipants.filter(
      (candidate) =>
        candidate.kind === "character" &&
        Boolean(candidate.characterId) &&
        (!options?.greetingActorIds || options.greetingActorIds.has(candidate.characterId || "")) &&
        (forcedIdSet.has(candidate.characterId || "") ||
          followingIdSet.has(candidate.characterId || "") ||
          scenePresenceSummary.ledger.presentCharacterIds.includes(candidate.characterId || "")),
    );
    const alreadyStagedCharIds = new Set<string>([
      ...basePool.participants.map((p) => p.characterId || "").filter(Boolean),
      ...basePresentExtraParticipants.map((p) => p.characterId || "").filter(Boolean),
    ]);
    const synthesizedForcedParticipants: SceneEventParticipant[] = [];
    for (const forcedId of forcedIdSet) {
      if (alreadyStagedCharIds.has(forcedId)) continue;
      const ch = worldCharacters[forcedId];
      if (!ch) continue;
      const synth = createSceneEventParticipantFromPresenceCharacter(
        { id: ch.id, name: ch.name, stateLabel: ch.currentStateLabel },
        basePool.participants.length + basePresentExtraParticipants.length + synthesizedForcedParticipants.length,
      );
      if (synth) {
        alreadyStagedCharIds.add(forcedId);
        synthesizedForcedParticipants.push(synth);
      }
    }
    const presentExtraParticipants = [
      ...synthesizedForcedParticipants,
      ...basePresentExtraParticipants,
    ];
    // 场上最多 3 人：优先保留本次事件必出场角色与同行同伴，其余按在场补齐。
    const invitationStageOrder = options?.proactiveGreeting?.id.startsWith("invitation_")
      ? Array.from(new Set(options.proactiveGreeting.beats.flatMap((beat) =>
          beat.speakerId && worldCharacters[beat.speakerId]?.currentSceneId === currentScene.id ? [beat.speakerId] : [],
        )))
      : undefined;
    const followerRank = (participant: SceneEventParticipant) => {
      if (participant.characterId && forcedIdSet.has(participant.characterId)) return -2;
      if (participant.characterId && invitationStageOrder?.includes(participant.characterId)) return -1;
      const index = followingCharacters.findIndex((character) => character.id === participant.characterId);
      return index >= 0 ? index : followingCharacters.length;
    };
    const participants = mergeSceneEventParticipants(
      basePool.participants,
      [...presentExtraParticipants].sort((left, right) => followerRank(left) - followerRank(right)),
    ).slice(0, 3);
    // 普通人物对话（不管有没有跟随者）都保持随时可聊、不自动截断收尾，由玩家自己关。
    const keepOpen = !recordingPerformance;
    const presentExtraIds = new Set(participants.map((participant) => participant.id));
    const candidateParticipants = basePool.candidateParticipants.filter(
      (candidate) => !presentExtraIds.has(candidate.id),
    );
    const primary = participants[0];
    if (!primary) return null;
    const now = Date.now();
    const priorDialogueHistory = collectStageInteractionHistory(hotspot, participants);
    const openingBeat = buildStageInteractionOpeningBeat(hotspot, participants, options?.presenceAction);
    let initialBeats: SceneEventBeat[] = openingBeat ? [openingBeat] : [];
    let initialHistory: DialogueTurn[] = priorDialogueHistory;
    let initialBeatIndex = 0;
    const activeEvent = liveEvent;
    const seededGreeting = options?.proactiveGreeting;
    const isResumingWithoutReplay = Boolean(
      options?.resumeOnly && priorDialogueHistory.some((t) => t.role === "player"),
    );

    const openingScript = options?.openingSceneScript
      ? normalizeOpeningSceneScript(options.openingSceneScript)
      : undefined;
    const openingScriptBeats =
      openingScript && !recordingPerformance && !isResumingWithoutReplay
        ? buildOpeningSceneBeats({
            script: openingScript,
            speakerId: primary.characterId || primary.id,
            speakerName: primary.name,
          })
        : [];
    const externalOpeningBeats: {
      idPrefix: string;
      revealAllImmediately?: boolean;
      beats: Array<{
        kind: "narration" | "action" | "speech";
        text: string;
        speakerId?: string;
        speakerName?: string;
        portraitMood?: string;
        motion?: string;
        openingNarration?: boolean;
      }>;
    } | null =
      openingScriptBeats.length > 0
        ? { idPrefix: `world_opening_${now}`, beats: openingScriptBeats }
        : activeEvent && !recordingPerformance && activeEvent.openingBeats.length > 0 && !isResumingWithoutReplay
          ? { idPrefix: `live_evt_${activeEvent.id}`, beats: activeEvent.openingBeats }
          : seededGreeting && !recordingPerformance && seededGreeting.beats.length > 0
            ? { idPrefix: `proactive_${seededGreeting.id}`, revealAllImmediately: seededGreeting.id.startsWith("invitation_"), beats: seededGreeting.beats }
            : null;

    let initialRevealedLength = 0;
    if (externalOpeningBeats) {
      const seededBeats: SceneEventBeat[] = [];
      const seededTurns: DialogueTurn[] = [];
      externalOpeningBeats.beats.forEach((evBeat, index) => {
        const matchingSpeaker =
          participants.find(
            (p) =>
              (evBeat.speakerId && (p.characterId === evBeat.speakerId || p.id === evBeat.speakerId)) ||
              (evBeat.speakerName && p.name === evBeat.speakerName),
          );
        // An invitation actor may already have left. Never give their lines to the remaining speaker.
        if (!matchingSpeaker && seededGreeting?.id.startsWith("invitation_")) {
          // Preserve what was heard without bringing the departed speaker back on stage.
          evBeat = {kind:"narration",text:`${evBeat.speakerName}：${evBeat.text}`};
        }
        const speakerParticipant = matchingSpeaker || primary;
        const portraitOpts = getParticipantPortraitOptionVariants(speakerParticipant);
        const resolvedVariant = evBeat.portraitMood
          ? resolvePortraitVariantFromMoodOrId(portraitOpts, { mood: evBeat.portraitMood })
          : undefined;
        const portraitVariantId = resolvedVariant?.id || speakerParticipant.portraitVariantId;
        const portraitMood =
          resolvedVariant?.mood || evBeat.portraitMood || speakerParticipant.portraitMood;
        const beatId = createSceneEventBeatId(`${externalOpeningBeats.idPrefix}_${index}`);
        const motion = normalizeSceneEventStageMotion(evBeat.motion);
        const isPureNarration = evBeat.kind === "narration";
        seededBeats.push({
          id: beatId,
          kind: isPureNarration ? "narration" : evBeat.kind === "action" ? "action" : "speech",
          speakerId: evBeat.kind === "speech" ? speakerParticipant.id : undefined,
          actorId: evBeat.kind === "action" ? speakerParticipant.id : undefined,
          text: evBeat.text,
          portraitVariantId: isPureNarration ? undefined : portraitVariantId,
          portraitMood: isPureNarration ? undefined : portraitMood,
          ...(evBeat.openingNarration ? { openingNarration: true } : {}),
          ...(externalOpeningBeats.revealAllImmediately ? { preRevealed: true } : {}),
          stageDirections: participants.map((p) => {
            const isActive = p.id === speakerParticipant.id;
            return {
              participantId: p.id,
              state: isActive ? ("active" as const) : ("dimmed" as const),
              slot: p.stageSlot,
              distance: "medium" as const,
              motion: isActive && !isPureNarration ? motion : ("none" as const),
              focus: isActive,
              portraitVariantId: isActive ? portraitVariantId : undefined,
              portraitMood: isActive ? portraitMood : undefined,
            };
          }),
        });
        seededTurns.push({
          id: beatId,
          role: evBeat.kind === "speech" ? "character" : "narration",
          speakerId: isPureNarration ? undefined : speakerParticipant.characterId || speakerParticipant.id,
          speakerName: isPureNarration ? undefined : speakerParticipant.name,
          text: evBeat.text,
          portraitVariantId: isPureNarration ? undefined : portraitVariantId,
          portraitMood: isPureNarration ? undefined : portraitMood,
          createdAt: now + index,
        });
      });
      if (seededBeats.length > 0) {
        initialBeats = seededBeats;
        initialHistory = [...priorDialogueHistory, ...seededTurns].slice(-40);
        initialBeatIndex = externalOpeningBeats.revealAllImmediately ? seededBeats.length - 1 : 0;
        initialRevealedLength = externalOpeningBeats.revealAllImmediately
          ? seededBeats[seededBeats.length - 1].text.length
          : 0;
      }
    }

    const performance: SceneEventPerformance = {
      id: `stage_interaction_${currentScene.id}_${hotspot.id}_${now}`,
      source: recordingPerformance ? "local_demo" : "dialogue",
      title: recordingPerformance?.title || activeEvent?.eventTitle || primary.name,
      sceneId: currentScene.id,
      locationKey: currentScene.locationKey,
      hotspotId: hotspot.id,
      directedEventId: `dialogue_event_${currentScene.id}_${hotspot.id}`,
      directorCardId: `dialogue_event_card_${currentScene.id}_${hotspot.id}`,
      playerPrompt: seededGreeting?.id.startsWith("invitation_")
        ? "角色主动邀请玩家同行，现已抵达。紧接已演出的最后一句回应玩家，离场者不能插话。"
        : "这是玩家主动点击当前场景角色/对象后进入的统一演出互动层。事件和普通互动使用同一套舞台：优先回应玩家当前目标；只有当前场景内其他参与者有明确动机时，才让他们插话、动作或加入。",
      rewardHint: "如果玩家通过交流、赠与、交易、观察或使用道具达成真实进展，可以写入关系、记忆、背包、金钱、任务、线索或物品状态。",
      penaltyHint: "如果玩家冒犯、欺骗、失败使用道具、交易条件不成立，或错误处理物品，可以让关系、信任、线索、资源或场景风险产生合理代价。",
      minTurns: 1,
      maxTurns: 6,
      turnCount: 0,
      settled: false,
      keepOpen,
      invitationStageOrder,
      liveEventId: activeEvent?.id,
      liveEventTitle: activeEvent?.eventTitle,
      liveEventHookSummary: activeEvent?.hookSummary,
      liveEventGoalHint: activeEvent?.goalHint,
      suggestedActions: !externalOpeningBeats || isResumingWithoutReplay || recordingPerformance
        ? undefined
        : openingScriptBeats.length ? openingScript?.quickChoices
          : activeEvent?.openingBeats.length
            ? activeEvent.status !== "completed" ? activeEvent.suggestedActions : undefined
            : seededGreeting?.quickChoices,
      proactiveOpening: Boolean(externalOpeningBeats),
      dialogueHistory: initialHistory,
      priorDialogueHistory,
      participants,
      candidateParticipants,
      beats: initialBeats,
      createdAt: now,
    };

    setActiveDialogueHotspotId(hotspot.id);
    setDialogueComposerHotspotId(null);
    setDialogueToolsOpen(false);
    setDialogueInput("");
    setSceneEventInput("");
    setSceneEventError(null);
    setSceneEventGenerating(false);
    setSceneEventBeatIndex(initialBeatIndex);
    setSceneEventRevealedTextLength(initialRevealedLength);
    setRuntimeEventVisibleCue(null);
    setPendingOpeningPerformanceCue(null);
    // 同步写入 transientFocusHotspot 作为兜底快照，确保对话中即使场景热点重投影也不会让舞台意外卸载。
    setTransientFocusHotspot(hotspot);
    setFocusHotspotId(hotspot.id);
    const stageCharParticipantsCount = participants.filter((p) => p.kind === "character").length;
    setSceneEventSelectedParticipantId(
      options?.defaultGroupAddressee && stageCharParticipantsCount > 1
        ? GROUP_ADDRESSEE_ID
        : primary.id,
    );
    setSceneEventPerformance(performance);
    setDialoguePageByHotspot((prev) => ({
      ...prev,
      [hotspot.id]: Number.MAX_SAFE_INTEGER,
    }));
    setExpandedHotspotIds((prev) => prev.filter((id) => id !== hotspot.id));
    setPendingDeleteHotspotId(null);
    return performance;
  };

  const buildSceneEventDirectedEvent = (
    performance: SceneEventPerformance,
    hotspot: SceneHotspot,
  ): ActiveDirectedEvent => {
    const minTurns = Math.max(1, Math.min(8, Math.floor(Number(performance.minTurns) || 2)));
    const maxTurns = Math.max(
      minTurns,
      Math.min(8, Math.floor(Number(performance.maxTurns) || 6)),
    );
    return {
      id: performance.directedEventId || performance.id,
      cardId: performance.directorCardId || `scene_event_card_${performance.id}`,
      sceneId: performance.sceneId || currentScene.id,
      locationKey: performance.locationKey || currentScene.locationKey,
      hotspotId: performance.hotspotId || hotspot.id,
      status: performance.settled ? "settled" : "active",
      title: performance.title || getHotspotDisplayLabel(hotspot),
      openingLine: performance.beats[0]?.text,
      playerPrompt: performance.playerPrompt || "根据玩家回应继续安排下一段事件演出。",
      rewardHint: performance.rewardHint,
      penaltyHint: performance.penaltyHint,
      minTurns,
      maxTurns,
      // 随时能聊的对话永远不告诉模型「这是最后一轮」，免得它自己收尾。
      turnCount: Math.max(
        0,
        Math.min(
          performance.keepOpen ? Math.max(0, maxTurns - 2) : maxTurns,
          Math.floor(Number(performance.turnCount) || 0),
        ),
      ),
      outcome: performance.outcome,
      createdAt: performance.createdAt || Date.now(),
      updatedAt: Date.now(),
      settledAt: performance.settled ? Date.now() : undefined,
    };
  };

  const buildSceneEventStateEffectsFromResult = (
    result: DirectedEventTurnResult,
  ): SceneEventBeat["stateEffects"] => {
    const statusEffects = (result.statusUpdates || []).slice(0, 4).map((update, index) => ({
      targetType: "status" as const,
      targetId: String(update.itemId || `status_${index}`),
      label: "状态变化",
      value: String(update.reason || update.itemId || "已更新"),
    }));
    const worldEffects = (result.worldUpdates || []).slice(0, 4).map((update, index) => ({
      targetType: "world" as const,
      targetId: String(update.id || update.name || update.title || `world_${index}`),
      label:
        update.kind === "inventory"
          ? "背包变化"
          : update.kind === "money"
            ? "金钱变化"
            : update.kind === "quest"
              ? "任务变化"
              : update.kind === "character"
                ? "角色记忆/关系"
                : "世界变化",
      value: String(update.name || update.title || update.reason || "已记录"),
    }));
    return [...statusEffects, ...worldEffects].slice(0, 6);
  };

  const buildSceneEventAiBeat = (
    performance: SceneEventPerformance,
    hotspot: SceneHotspot,
    result: DirectedEventTurnResult,
    preferredParticipantId?: string | null,
  ): SceneEventBeat => {
    const anchorParticipant =
      (preferredParticipantId
        ? performance.participants.find((participant) => participant.id === preferredParticipantId)
        : null) ||
      performance.participants.find((participant) => participant.hotspotId === hotspot.id) ||
      performance.participants[0];
    const actorId = anchorParticipant?.id;
    const isSpeech = anchorParticipant?.kind === "character";
    return {
      id: createSceneEventBeatId("scene_event_ai_beat"),
      kind: isSpeech ? "speech" : "action",
      speakerId: isSpeech ? actorId : undefined,
      actorId: isSpeech ? undefined : actorId,
      text: result.text,
      portraitVariantId: result.portraitVariantId,
      portraitMood: result.portraitMood || inferPortraitMoodFromText(result.text),
      stageDirections: performance.participants.map((participant) => {
        const active = Boolean(actorId && participant.id === actorId);
        return {
          participantId: participant.id,
          portraitVariantId: active ? result.portraitVariantId : undefined,
          portraitMood: active
            ? result.portraitMood || inferPortraitMoodFromText(result.text)
            : undefined,
          state: active ? ("active" as const) : ("hidden" as const),
          slot: participant.stageSlot,
          distance: "medium" as const,
          focus: active,
        };
      }),
      stateEffects: buildSceneEventStateEffectsFromResult(result),
    };
  };

  const normalizeSceneEventAiBeats = (
    performance: SceneEventPerformance,
    hotspot: SceneHotspot,
    result: DirectedEventTurnResult,
    preferredParticipantId?: string | null,
  ): SceneEventBeat[] => {
    const resultBeats = Array.isArray(result.beats) ? result.beats : [];
    const turnPortraitFallback: Pick<
      DirectedEventTurnResult,
      "portraitVariantId" | "portraitMood"
    > = resultBeats.length === 1 ? result : {};
    const portraitStateByParticipantId = new globalThis.Map<
      string,
      { portraitVariantId?: string; portraitMood?: string }
    >(
      performance.participants.map((participant) => [
        participant.id,
        {
          portraitVariantId: participant.portraitVariantId,
          portraitMood: participant.portraitMood,
        },
      ]),
    );
    const normalizedBeats = resultBeats
      .map((beat, index): SceneEventBeat | null => {
        const text = String(beat?.text || "").trim();
        if (!text) return null;
        const kind =
          beat.kind === "speech" ||
          beat.kind === "action" ||
          beat.kind === "ensemble" ||
          beat.kind === "narration"
            ? beat.kind
            : "narration";
        const speakerParticipant =
          kind === "speech"
            ? performance.participants.find((participant) => participant.id === beat.speakerId)
            : undefined;
        const speakerId = canSceneEventParticipantSpeak(speakerParticipant)
          ? speakerParticipant?.id
          : undefined;
        const actorId =
          kind === "action" &&
          performance.participants.some((participant) => participant.id === beat.actorId)
            ? beat.actorId
            : undefined;
        const objectSpeechActorId =
          kind === "speech" && !speakerId && speakerParticipant?.kind === "object"
            ? speakerParticipant.id
            : undefined;
        const effectiveKind =
          kind === "speech" && objectSpeechActorId ? ("action" as const) : kind;
        const activeParticipantId = speakerId || actorId || objectSpeechActorId;
        const getParticipantPortraitChoice = (
          participant: SceneEventParticipant,
          direction?: SceneEventStageDirection,
        ) => {
          const currentPortraitState = portraitStateByParticipantId.get(participant.id);
          const visual = resolveSceneEventParticipantVisual({
            ...participant,
            portraitVariantId:
              currentPortraitState?.portraitVariantId || participant.portraitVariantId,
            portraitMood:
              currentPortraitState?.portraitMood || participant.portraitMood,
          }, {
            id: `scene_event_portrait_probe_${index}_${participant.id}`,
            kind: effectiveKind,
            speakerId:
              participant.id === activeParticipantId && effectiveKind === "speech"
                ? participant.id
                : undefined,
            actorId:
              participant.id === activeParticipantId && effectiveKind === "action"
                ? participant.id
                : undefined,
            text,
            portraitVariantId:
              participant.id === activeParticipantId
                ? beat.portraitVariantId || turnPortraitFallback.portraitVariantId
                : undefined,
            portraitMood:
              direction?.portraitMood ||
              (participant.id === activeParticipantId && canSceneEventParticipantSpeak(participant)
                ? beat.portraitMood || turnPortraitFallback.portraitMood || inferPortraitMoodFromText(text)
                : undefined),
            participantPortraits: beat.participantPortraits,
            stageDirections: direction ? [direction] : undefined,
          });
          return {
            portraitVariantId: visual.portraitVariantId,
            portraitMood: visual.portraitMood,
          };
        };
        const stageCharacterIds = performance.participants
          .filter((participant) => participant.kind === "character")
          .map((participant) => participant.id);
        const keepOnStageInDialogue = performance.source === "dialogue";
        const baseStageDirections: SceneEventStageDirection[] =
          Array.isArray(beat.stageDirections) && beat.stageDirections.length
            ? performance.participants.map((participant) => {
                const direction = beat.stageDirections?.find(
                  (item) => item.participantId === participant.id,
                );
                const explicitState =
                  direction?.state === "hidden" ||
                  direction?.state === "normal" ||
                  direction?.state === "active" ||
                  direction?.state === "dimmed" ||
                  direction?.state === "exited"
                    ? direction.state
                    : null;
                // 多人日常对话中，未在某一句发言的同场角色默认保持柔和退后（dimmed）而不是隐藏消失。
                const state =
                  explicitState && !(keepOnStageInDialogue && participant.kind === "character" && explicitState === "hidden")
                    ? explicitState
                    : activeParticipantId
                      ? participant.id === activeParticipantId
                        ? "active"
                        : keepOnStageInDialogue && participant.kind === "character"
                          ? "dimmed"
                          : "hidden"
                      : keepOnStageInDialogue && participant.kind === "character"
                        ? "normal"
                        : "hidden";
                const slot =
                  direction?.slot === "left" ||
                  direction?.slot === "center" ||
                  direction?.slot === "right"
                    ? direction.slot
                    : participant.stageSlot;
                return {
                  participantId: participant.id,
                  state,
                  slot,
                  distance: "medium",
                  motion: normalizeSceneEventStageMotion(direction?.motion),
                  portraitVariantId: direction?.portraitVariantId,
                  portraitMood: direction?.portraitMood,
                  focus: Boolean(direction?.focus || state === "active"),
                };
              })
            : buildSceneEventStageDirections(performance.participants, activeParticipantId, {
                ensemble: effectiveKind === "ensemble",
                visibleParticipantIds:
                  keepOnStageInDialogue && stageCharacterIds.length
                    ? stageCharacterIds
                    : activeParticipantId
                      ? [activeParticipantId]
                      : preferredParticipantId
                        ? [preferredParticipantId]
                        : performance.participants[0]?.id
                          ? [performance.participants[0].id]
                          : undefined,
              }) || [];
        const stageDirections = baseStageDirections.map((direction) => {
          const participant = performance.participants.find(
            (item) => item.id === direction.participantId,
          );
          if (!participant) return direction;
          const currentPortraitState = portraitStateByParticipantId.get(participant.id);
          const portraitChoice = getParticipantPortraitChoice(participant, direction);
          const nextPortraitState = mergeSceneEventPortraitState(currentPortraitState, {
            portraitVariantId: portraitChoice.portraitVariantId || direction.portraitVariantId,
            portraitMood: portraitChoice.portraitMood || direction.portraitMood,
          });
          portraitStateByParticipantId.set(participant.id, nextPortraitState);
          return {
            ...direction,
            portraitVariantId: nextPortraitState.portraitVariantId,
            portraitMood: nextPortraitState.portraitMood,
          };
        });
        const activePortraitState = activeParticipantId
          ? portraitStateByParticipantId.get(activeParticipantId)
          : undefined;

        return {
          id: beat.id || createSceneEventBeatId(`scene_event_ai_directed_${index}`),
          kind: effectiveKind,
          speakerId: effectiveKind === "speech" ? speakerId : undefined,
          actorId: effectiveKind === "action" ? actorId || objectSpeechActorId : actorId,
          text,
          timeDividerLabel: beat.timeDividerLabel,
          movementNotice: beat.movementNotice,
          followNotice: beat.followNotice,
          workNotice: beat.workNotice,
          moodNotice: beat.moodNotice,
          leaveNotice: beat.leaveNotice,
          portraitVariantId:
            beat.timeDividerLabel || beat.movementNotice || beat.followNotice || beat.workNotice || beat.moodNotice || beat.leaveNotice
              ? undefined
              : beat.portraitVariantId ||
                turnPortraitFallback.portraitVariantId ||
                activePortraitState?.portraitVariantId,
          portraitMood:
            beat.timeDividerLabel || beat.movementNotice || beat.followNotice || beat.workNotice || beat.moodNotice || beat.leaveNotice
              ? undefined
              : beat.portraitMood ||
                turnPortraitFallback.portraitMood ||
                activePortraitState?.portraitMood ||
                inferPortraitMoodFromText(text),
          participantPortraits: beat.participantPortraits,
          stageDirections,
          stateEffects: index === resultBeats.length - 1 ? buildSceneEventStateEffectsFromResult(result) : [],
        };
      })
      .filter((beat): beat is SceneEventBeat => Boolean(beat));

    return normalizedBeats.length
      ? normalizedBeats
      : [buildSceneEventAiBeat(performance, hotspot, result, preferredParticipantId)];
  };

  const persistSceneEventParticipantPortraitStates = (
    participants: SceneEventParticipant[],
    beats: SceneEventBeat[],
  ) => {
    const nextParticipants = resolveSceneEventParticipantPortraitStates(participants, beats);

    nextParticipants.forEach((participant) => {
      if (participant.kind !== "character") return;
      const state = {
        portraitVariantId: participant.portraitVariantId,
        portraitMood: participant.portraitMood,
      };
      if (!state?.portraitVariantId && !state?.portraitMood) return;
      const participantHotspot = findHotspotForSceneEventParticipant(participant);
      const characterEntry =
        (participant.characterId && worldCharacters[participant.characterId]
          ? ([participant.characterId, worldCharacters[participant.characterId]] as const)
          : undefined) ||
        (participantHotspot
          ? findWorldCharacterEntryForHotspot(participantHotspot, worldCharacters)
          : undefined) ||
        Object.entries(worldCharacters).find(([, character]) => {
          const participantIdKey = characterProfileMatchKey(participant.characterId);
          const participantNameKey = characterProfileMatchKey(participant.name);
          return [character.id, character.profileId, character.name]
            .map((value) => characterProfileMatchKey(value))
            .filter(Boolean)
            .some((key) => key === participantIdKey || key === participantNameKey);
        });
      if (characterEntry) {
        updateWorldCharacterDossier(characterEntry[0], (current) => ({
          ...(current || characterEntry[1]),
          activePortraitVariantId:
            state.portraitVariantId || current?.activePortraitVariantId,
          activePortraitMood: state.portraitMood || current?.activePortraitMood,
        }));
      }
      if (participantHotspot) {
        updateHotspot(currentScene.id, participantHotspot.id, {
          activePortraitVariantId:
            state.portraitVariantId || participantHotspot.activePortraitVariantId,
          activePortraitMood:
            state.portraitMood || participantHotspot.activePortraitMood,
        });
      }
    });

    return nextParticipants;
  };

  const buildSceneEventPlayerBeat = (
    performance: SceneEventPerformance,
    text: string,
    selectedParticipantId?: string | null,
  ): SceneEventBeat => {
    const previousBeat = performance.beats[performance.beats.length - 1] || null;
    const previouslyExitedIds = new Set(
      (previousBeat?.stageDirections || [])
        .filter((direction) => direction.state === "exited")
        .map((direction) => direction.participantId)
        .filter(Boolean),
    );
    const visibleParticipantIds = getSceneEventVisibleParticipantIds(previousBeat);
    const selectedParticipant = selectedParticipantId
      ? performance.participants.find(
          (participant) =>
            participant.id === selectedParticipantId && !previouslyExitedIds.has(participant.id),
        )
      : null;
    const activeParticipantId = selectedParticipant?.id || undefined;
    const nextVisibleParticipantIds = Array.from(
      new Set([
        ...(visibleParticipantIds.length ? visibleParticipantIds : []),
        ...(activeParticipantId ? [activeParticipantId] : []),
      ]),
    ).filter((id) => !previouslyExitedIds.has(id));
    const baseDirections = buildSceneEventStageDirections(performance.participants, activeParticipantId, {
      visibleParticipantIds: nextVisibleParticipantIds.length
        ? nextVisibleParticipantIds
        : activeParticipantId
          ? [activeParticipantId]
          : undefined,
    });
    const stageDirections = previouslyExitedIds.size
      ? (baseDirections || []).map((direction) =>
          previouslyExitedIds.has(direction.participantId)
            ? { ...direction, state: "exited" as const, focus: false, motion: "none" as const }
            : direction,
        )
      : baseDirections;
    return {
      id: createSceneEventBeatId("scene_event_player_beat"),
      kind: "narration",
      text,
      stageDirections,
    };
  };



  const closeSceneEventPerformance = (force = false) => {
    if (!force && sceneEventGenerating) return;
    playUiSound("close");
    setPendingStageMove(null);
    setManualAddresseeBeatId(null);
    revealAllOnStreamFinishRef.current = false;
    setSceneEventPerformance(null);
    setTransientFocusHotspot(null);
    setSceneEventBeatIndex(0);
    setSceneEventRevealedTextLength(0);
    setSceneEventInput("");
    setSceneEventError(null);
    setSceneEventGenerating(false);
  };

  const revealAllSceneEventBeats = () => {
    if (!sceneEventPerformance) return;
    if (sceneEventGenerating && liveStreamProgress.mountedBeatCount === 0) return;
    if (sceneEventGenerating) {
      revealAllOnStreamFinishRef.current = true;
    }
    playUiSound("select");
    revealAllBeatsImmediately();
  };

  useEffect(() => {
    if (
      !focusHotspotId ||
      !sceneEventPerformance ||
      !activeSceneEventBeat ||
      (sceneEventGenerating && liveStreamProgress.mountedBeatCount === 0) ||
      sceneMapOpen ||
      quickCreatorOpen
    ) {
      return;
    }
    const isStreaming = sceneEventRevealedTextLength < activeSceneEventBeat.text.length;
    const isLastBeat = sceneEventBeatIndex >= sceneEventPerformance.beats.length - 1;
    if (!isStreaming && isLastBeat) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl) {
        const tag = activeEl.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          tag === "BUTTON" ||
          tag === "A" ||
          activeEl.isContentEditable
        ) {
          return;
        }
      }
      event.preventDefault();
      advanceSceneEventPerformance();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    focusHotspotId,
    sceneEventPerformance,
    activeSceneEventBeat,
    sceneEventGenerating,
    liveStreamProgress.mountedBeatCount,
    sceneMapOpen,
    quickCreatorOpen,
    sceneEventBeatIndex,
    sceneEventRevealedTextLength,
  ]);

  const advanceSceneEventPerformance = () => {
    if (!sceneEventPerformance) return;
    if (sceneEventGenerating && liveStreamProgress.mountedBeatCount === 0) return;
    if (
      activeSceneEventBeat &&
      sceneEventRevealedTextLength < activeSceneEventBeat.text.length
    ) {
      playUiSound("select");
      setSceneEventRevealedTextLength(activeSceneEventBeat.text.length);
      return;
    }
    if (
      !sceneEventGenerating &&
      sceneEventBeatIndex >= sceneEventPerformance.beats.length - 1 &&
      sceneEventPerformance.settled
    ) {
      void closeFocusHotspot(focusHotspot);
      return;
    }
    if (sceneEventBeatIndex >= sceneEventPerformance.beats.length - 1) return;
    playUiSound("select");
    setSceneEventRevealedTextLength(0);
    setSceneEventBeatIndex((index) =>
      Math.min(index + 1, sceneEventPerformance.beats.length - 1),
    );
  };

  const [dialogueArrivedCharacterIds, setDialogueArrivedCharacterIds] = useState<string[]>([]);
  useEffect(() => {
    setDialogueArrivedCharacterIds([]);
  }, [sceneEventPerformance?.id, currentScene.id]);

  // 跨场景跳转（例如大地图直达新地点）时自动收起上一个场景残留的对话栏，防止旧场景非同行人物页签跨图滞留。
  useEffect(() => {
    if (!sceneEventPerformance) return;
    if (sceneEventPerformance.sceneId && sceneEventPerformance.sceneId !== currentScene.id) {
      if (sceneEventGenerating) {
        abortSceneEventReplyRef.current();
      }
      closeSceneEventPerformance(true);
      setFocusHotspotId(null);
    }
  }, [currentScene.id, sceneEventPerformance?.id, sceneEventPerformance?.sceneId]);

  // Phase 2.2: Live mid-conversation sync — when a familiar/following character walks into
  // or leaves the current scene while a dialogue is already open (e.g. after passing time),
  // dynamically welcome them into the conversation pool (up to 3 speakers) and emit a subtle cue.
  const activePresenceKey = scenePresenceSummary.ledger.presentCharacterIds.join("|");
  const activeFollowingKey = followingCharacters.map((c) => c.id).join("|");
  useEffect(() => {
    if (
      !sceneEventPerformance ||
      sceneEventPerformance.source !== "dialogue" ||
      sceneEventPerformance.settled ||
      sceneEventGenerating ||
      sceneEventPerformance.sceneId !== currentScene.id
    ) {
      return;
    }
    const lastBeat = sceneEventPerformance.beats[sceneEventPerformance.beats.length - 1];
    const alreadyExitedIds = new Set<string>(
      (lastBeat?.stageDirections || [])
        .filter((direction) => direction.state === "exited")
        .map((direction) => direction.participantId)
        .filter((id): id is string => Boolean(id)),
    );
    const activeCurrentParticipants = sceneEventPerformance.participants.filter(
      (participant) => !alreadyExitedIds.has(participant.id),
    );
    // If all stage characters have already departed, keep the conversation closed in its departed state.
    if (!activeCurrentParticipants.some((participant) => participant.kind === "character")) {
      return;
    }
    const sync = computeMidChatParticipantSync({
      currentParticipants: activeCurrentParticipants,
      presentCharacterIds: scenePresenceSummary.ledger.presentCharacterIds,
      followingCharacterIds: followingCharacters.map((c) => c.id),
      maxCharacters: 3,
    });
    if (!sync.addedCharacterIds.length && !sync.removedParticipantIds.length) {
      return;
    }

    const removedSet = new Set(sync.removedParticipantIds);
    const removedNames: string[] = [];
    for (const participant of activeCurrentParticipants) {
      if (removedSet.has(participant.id)) {
        removedNames.push(participant.name);
      }
    }
    const nextExitedIds = new Set<string>([...alreadyExitedIds, ...removedSet]);

    const slots: Array<SceneEventParticipant["stageSlot"]> = ["left", "right", "center"];
    const addedParticipants: SceneEventParticipant[] = [];
    const addedIds: string[] = [];
    const baseParticipants = sceneEventPerformance.participants;
    sync.addedCharacterIds.forEach((characterId) => {
      const presentEntry = scenePresenceSummary.presentCharacters.find((c) => c.id === characterId);
      const wc = worldCharacters[characterId];
      const name = presentEntry?.name || wc?.name;
      if (!name) return;
      // If a previously exited participant walked back in, re-activate instead of duplicating.
      const existingParticipant = baseParticipants.find(
        (p) => p.characterId === characterId || p.name === name,
      );
      if (existingParticipant) {
        if (nextExitedIds.has(existingParticipant.id)) {
          nextExitedIds.delete(existingParticipant.id);
          addedIds.push(characterId);
        }
        return;
      }
      const participant = createSceneEventParticipantFromPresenceCharacter(
        {
          id: characterId,
          name,
          stateLabel: presentEntry?.stateLabel || wc?.currentStateLabel,
          hotspotId: presentEntry?.hotspotId,
        },
        baseParticipants.length + addedParticipants.length,
      );
      if (!participant) return;
      const nextSlot = slots[(baseParticipants.length + addedParticipants.length) % slots.length] || "right";
      addedParticipants.push({ ...participant, stageSlot: nextSlot });
      addedIds.push(characterId);
    });

    if (!addedParticipants.length && !addedIds.length && !removedNames.length) return;

    // Preserve all existing participants (even exited ones) so historical dialogue beats keep their speaker headers.
    const nextParticipants = [...baseParticipants, ...addedParticipants];
    const nextCandidateIds = new Set(nextParticipants.map((p) => p.id));
    const nextCandidates = (sceneEventPerformance.candidateParticipants || []).filter(
      (candidate) => !nextCandidateIds.has(candidate.id),
    );
    const cueLines: string[] = [];
    if (addedParticipants.length) {
      cueLines.push(`${addedParticipants.map((p) => p.name).join("、")}来到这里，加入了场中。`);
    }
    if (removedNames.length) {
      cueLines.push(`${removedNames.join("、")}离开了这里。`);
    }
    const cueBeat: SceneEventBeat | null = cueLines.length
      ? {
          id: createSceneEventBeatId("scene_event_presence_cue"),
          kind: "narration",
          text: cueLines.join(" "),
          stageDirections: nextParticipants.map((participant) => {
            const prevDir = lastBeat?.stageDirections?.find((d) => d.participantId === participant.id);
            if (nextExitedIds.has(participant.id)) {
              return {
                participantId: participant.id,
                state: "exited" as const,
                slot: prevDir?.slot || participant.stageSlot,
                distance: "medium" as const,
                motion: removedSet.has(participant.id) ? ("exit" as const) : ("none" as const),
                focus: false,
                portraitVariantId: prevDir?.portraitVariantId || participant.portraitVariantId,
                portraitMood: prevDir?.portraitMood || participant.portraitMood,
              };
            }
            return {
              participantId: participant.id,
              state: prevDir?.state === "active" ? ("active" as const) : ("dimmed" as const),
              slot: participant.stageSlot,
              distance: "medium" as const,
              motion: "none" as const,
              focus: prevDir?.state === "active",
              portraitVariantId: prevDir?.portraitVariantId || participant.portraitVariantId,
              portraitMood: prevDir?.portraitMood || participant.portraitMood,
            };
          }),
        }
      : null;

    const wasAtEnd = sceneEventBeatIndex >= sceneEventPerformance.beats.length - 1;
    setSceneEventPerformance((current) =>
      current && current.id === sceneEventPerformance.id
        ? {
            ...current,
            participants: nextParticipants,
            candidateParticipants: nextCandidates,
            beats: cueBeat ? [...current.beats, cueBeat] : current.beats,
          }
        : current,
    );
    if (cueBeat && wasAtEnd) {
      setSceneEventBeatIndex(sceneEventPerformance.beats.length);
      setSceneEventRevealedTextLength(cueBeat.text.length);
    }
    if (addedIds.length) {
      setDialogueArrivedCharacterIds((prev) => Array.from(new Set([...prev, ...addedIds])));
    }
    if (removedSet.size) {
      const remainingActive = nextParticipants.filter(
        (p) => p.kind === "character" && !nextExitedIds.has(p.id),
      );
      setDialogueArrivedCharacterIds((prev) =>
        prev.filter((id) => remainingActive.some((p) => p.characterId === id)),
      );
      if (sceneEventSelectedParticipantId && removedSet.has(sceneEventSelectedParticipantId)) {
        setSceneEventSelectedParticipantId(remainingActive[0]?.id || null);
      }
    }
  }, [
    activeFollowingKey,
    activePresenceKey,
    currentScene.id,
    sceneEventGenerating,
    sceneEventPerformance?.id,
    sceneEventPerformance?.settled,
    sceneEventPerformance?.source,
  ]);

  const liveTimePassLabelForStream = useMemo(() => {
    const nextTickPhase = describeWorldTimePhase(
      runtimeState.totalMinutes + DEFAULT_INTERACTION_MINUTES,
    );
    return `+${DEFAULT_INTERACTION_MINUTES}分钟 · ${nextTickPhase.timeText} ${nextTickPhase.phaseLabel}`;
  }, [runtimeState.totalMinutes]);
  const storytellerStageMoveHandlerRef = useRef<((move: NonNullable<DirectedEventTurnResult["validatedStageMove"]>) => void) | null>(null);
  const [pendingHeadpats, setPendingHeadpats] = useState<PendingHeadpatEntry[]>([]);
  const pendingHeadpatsRef = useRef<PendingHeadpatEntry[]>([]);
  pendingHeadpatsRef.current = pendingHeadpats;
  const [headpatBursts, setHeadpatBursts] = useState<HeadpatBurst[]>([]);
  const headpatBurstSeqRef = useRef(0);
  const headpatBurstTimersRef = useRef<number[]>([]);
  const clearAllHeadpatBursts = useCallback(() => {
    for (const timer of headpatBurstTimersRef.current) {
      window.clearTimeout(timer);
    }
    headpatBurstTimersRef.current = [];
    setHeadpatBursts([]);
  }, []);
  useEffect(() => clearAllHeadpatBursts, [clearAllHeadpatBursts]);
  const spawnHeadpatBurst = useCallback(
    (entry: Pick<PendingHeadpatEntry, "characterKey" | "characterId" | "characterName">) => {
      const id = ++headpatBurstSeqRef.current;
      const sx = 2 + Math.random() * 12;
      const dx = 8 + Math.random() * 10;
      setHeadpatBursts((prev) => [
        ...prev.slice(-11),
        {
          id,
          characterKey: entry.characterKey,
          characterId: entry.characterId,
          characterName: entry.characterName,
          sx,
          dx,
        },
      ]);
      const timer = window.setTimeout(() => {
        headpatBurstTimersRef.current = headpatBurstTimersRef.current.filter((t) => t !== timer);
        setHeadpatBursts((prev) => prev.filter((item) => item.id !== id));
      }, 1150);
      headpatBurstTimersRef.current.push(timer);
    },
    [],
  );
  const matchHeadpatBurstsForActor = (actor: {
    id?: string | null;
    profileId?: string | null;
    name: string;
  }): HeadpatBurst[] => {
    if (!headpatBursts.length) return [];
    const actorId = String(actor.id || "").trim();
    const profileId = String(actor.profileId || "").trim();
    const normName = String(actor.name || "").trim().toLowerCase();
    return headpatBursts.filter((burst) => {
      const burstId = String(burst.characterId || "").trim();
      if (burstId && (burstId === actorId || burstId === profileId)) return true;
      return Boolean(normName && burst.characterName.trim().toLowerCase() === normName);
    });
  };
  const headpatWorld = !creatorPreviewSession && supportsHeadpatReply(activeScenario.id);
  const autoHeadpat = headpatWorld && settings.gensokyoHeadpatReply !== false;
  const headpatReactions = useMemo(() => createHeadpatReactions(), [activeScenario.id, activeWorldSaveId]);
  const recordCharacterHeadpat = (characterId: string | undefined, characterName: string) => {
    const before = pendingHeadpatsRef.current;
    const next = recordPendingHeadpat(before, { characterId, characterName });
    pendingHeadpatsRef.current = next;
    setPendingHeadpats(next);
    const entry =
      next.find((item, i) => item !== before[i]) ||
      findPendingHeadpatForActor(next, { id: characterId, name: characterName });
    if (entry) {
      spawnHeadpatBurst(entry);
    }
    // Only a fresh touch in a live, readable dialogue may initiate a paid turn.
    if (!autoHeadpat || !focusHotspot || !canAutoPlan || sceneEventGenerating || isGenerating ||
        sceneEventPerformance?.source !== "dialogue" || sceneEventPerformance.settled ||
        sceneEventPerformance.sceneId !== currentScene.id || sceneEventPerformance.hotspotId !== focusHotspot.id ||
        !activeSceneEventBeat || sceneEventBeatIndex < sceneEventPerformance.beats.length - 1 ||
        sceneEventRevealedTextLength < activeSceneEventBeat.text.length || pendingStageMove ||
        selectingPhoto || scenePhotos || inviting || regionSelectMode || sceneMapOpen ||
        sceneEventInput.read().trim() || selectedInventoryByHotspot[focusHotspot.id]?.length) return;
    if (!entry) return;
    const target = headpatTarget(entry, sceneEventPerformance.participants);
    if (!target || ["hidden", "exited"].includes(getSceneEventParticipantState(activeSceneEventBeat, target))) return;
    if (!headpatReactions.touch(entry.characterKey)) return;
    void submitSceneEventReply(focusHotspot, {
      text: "",
      selectedParticipantId: target.id,
      headpatKey: entry.characterKey,
      onDelivered: () => headpatReactions.delivered(entry.characterKey),
    });
  };
  const removeCharacterHeadpat = useCallback((characterKey: string) => {
    const next = removePendingHeadpat(pendingHeadpatsRef.current, characterKey);
    pendingHeadpatsRef.current = next;
    setPendingHeadpats(next);
    setHeadpatBursts((prev) => prev.filter((item) => item.characterKey !== characterKey));
  }, []);
  const consumePendingHeadpatsForStage = useCallback((participants: SceneEventParticipant[], onlyKey?: string) => {
    const { matched, remaining } = partitionPendingHeadpatsForParticipants(
      onlyKey ? pendingHeadpatsRef.current.filter(item => item.characterKey === onlyKey) : pendingHeadpatsRef.current,
      participants,
    );
    if (matched.length) {
      if (onlyKey) remaining.push(...pendingHeadpatsRef.current.filter(item => item.characterKey !== onlyKey));
      pendingHeadpatsRef.current = remaining;
      setPendingHeadpats(remaining);
    }
    return matched;
  }, []);
  const restorePendingHeadpatsForStage = useCallback((entries: PendingHeadpatEntry[]) => {
    if (!entries.length) return;
    const next = mergeRestoredPendingHeadpats(pendingHeadpatsRef.current, entries);
    pendingHeadpatsRef.current = next;
    setPendingHeadpats(next);
  }, []);
  useEffect(() => {
    pendingHeadpatsRef.current = [];
    setPendingHeadpats([]);
    clearAllHeadpatBursts();
  }, [activeScenario.id, activeWorldSaveId, clearAllHeadpatBursts]);
  useEffect(() => {
    if (!pendingHeadpatsRef.current.length) return;
    const presentIds = new Set<string>();
    const presentNames = new Set<string>();
    for (const ch of Object.values(worldCharacters) as WorldCharacterState[]) {
      if (ch.currentSceneId === currentScene.id || isFollowingPlayer(ch)) {
        if (ch.id) presentIds.add(ch.id);
        if (ch.profileId) presentIds.add(ch.profileId);
        if (ch.name) presentNames.add(ch.name.trim().toLowerCase());
      }
    }
    const pruned = prunePendingHeadpatsForPresentCharacters(
      pendingHeadpatsRef.current,
      presentIds,
      presentNames,
    );
    if (pruned.length !== pendingHeadpatsRef.current.length) {
      pendingHeadpatsRef.current = pruned;
      setPendingHeadpats(pruned);
    }
  }, [currentScene.id, worldCharacters]);
  const { submitSceneEventReply, abortSceneEventReply, retrySceneEventReply, canRetrySceneEventReply, headpatNotice } = useSceneEventReply({ draftPhotos: scenePhotos, inviting, sceneEventPerformance, sceneEventGenerating, sceneEventInput, buildSceneEventDirectedEvent, selectedInventoryByHotspot, selectedInventoryQuantityByHotspot, sceneEventSelectedParticipantId, worldState, buildSceneEventPlayerBeat, persistSceneEventParticipantPortraitStates, setSceneEventInput, setSceneEventError, setSceneEventGenerating, setSceneEventGeneratingMode, setSceneEventGeneratingSpeakerName, setSceneEventStreamingText, setSceneEventPerformance, updateHotspot, currentScene, setSceneEventBeatIndex, setSceneEventRevealedTextLength, sceneEventBeatIndexRef, sceneEventRevealedTextLengthRef, revealAllOnStreamFinishRef, liveTimePassLabel: liveTimePassLabelForStream, onLiveStreamProgress: setLiveStreamProgress, autoPacePlainDialogue: plainDialogueAutoPace, onRetryStarted: () => setSceneEventAttemptNonce((n) => n + 1), resolveSceneEventTurn, normalizeSceneEventAiBeats, buildSceneEventAiBeat, updateWorldExtensions, activeScenario, justArrivedCharacterIds: dialogueArrivedCharacterIds, onConsumeArrivedCharacters: () => setDialogueArrivedCharacterIds([]), consumePendingHeadpats: consumePendingHeadpatsForStage, restorePendingHeadpats: restorePendingHeadpatsForStage, onClearCarriedInventory: (hotspotId) => {
    setSelectedInventoryByHotspot((prev) => {
      if (!(hotspotId in prev)) return prev;
      const next = { ...prev };
      delete next[hotspotId];
      return next;
    });
    setSelectedInventoryQuantityByHotspot((prev) => {
      if (!(hotspotId in prev)) return prev;
      const next = { ...prev };
      delete next[hotspotId];
      return next;
    });
  }, onApplyFollowDecisions: (decisions, options) => {
    const applied: NonNullable<SceneEventBeat["followNotice"]>[] = [];
    const departingSleepIds = options?.departingSleepCharacterIds;
    let liveFollowingCount = followingCharacters.length;
    const allWorldChars = Object.values(worldCharacters) as WorldCharacterState[];
    for (const decision of decisions) {
      const targetChar =
        (decision.characterId ? worldCharacters[decision.characterId] : undefined) ||
        allWorldChars.find(
          (ch) =>
            (decision.characterId && (ch.id === decision.characterId || ch.profileId === decision.characterId)) ||
            ch.name === decision.characterName,
        );
      if (!targetChar) continue;
      const alreadyFollowing = isFollowingPlayer(targetChar);
      if (decision.action === "accept") {
        if (alreadyFollowing) continue;
        if (departingSleepIds?.has(targetChar.id)) continue;
        if (liveFollowingCount >= 3) {
          applied.push({
            ...decision,
            characterId: targetChar.id,
            characterName: targetChar.name,
            blockedByFullParty: true,
          });
          continue;
        }
        const portrait = getFollowPortrait(targetChar);
        const ok = setCharacterFollowingPlayer(
          targetChar.id,
          true,
          portrait?.src
            ? {
                src: portrait.src,
                portraitId: portrait.portraitId,
                profileId: portrait.profileId,
                label: portrait.label,
              }
            : null,
        );
        if (ok) {
          liveFollowingCount += 1;
          setFollowHudShown(true);
          playUiSound("select");
          applied.push({
            ...decision,
            characterId: targetChar.id,
            characterName: targetChar.name,
          });
        }
      } else if (decision.action === "leave") {
        if (!alreadyFollowing) continue;
        const ok = setCharacterFollowingPlayer(targetChar.id, false, undefined, { keepCurrentScene: true });
        if (ok) {
          liveFollowingCount = Math.max(0, liveFollowingCount - 1);
          setFollowHudShown(true);
          playUiSound("close");
          applied.push({
            ...decision,
            characterId: targetChar.id,
            characterName: targetChar.name,
          });
        }
      } else if (decision.action === "refuse") {
        if (alreadyFollowing) continue;
        applied.push({
          ...decision,
          characterId: targetChar.id,
          characterName: targetChar.name,
        });
      }
    }
    return applied;
  }, onStageCharactersDeparted: (_departedIds, remaining) => {
    if (remaining.length > 0) {
      setSceneEventSelectedParticipantId(remaining[0].id);
    } else {
      setSceneEventSelectedParticipantId(null);
    }
  }, onStageMoveRequested: (move) => {
    if (sceneEventPerformance?.id) {
      setPendingStageMove({ performanceId: sceneEventPerformance.id, move });
    } else {
      storytellerStageMoveHandlerRef.current?.(move);
    }
  } });
  abortSceneEventReplyRef.current = abortSceneEventReply;

  // 等当前轮次所有逐拍立绘演出播放到末拍且打字完毕后，再正式收起暗幕按真实路线迈步换场，绝不在第 1 句就把台词截断
  useEffect(() => {
    if (!pendingStageMove) return;
    if (!sceneEventPerformance || sceneEventPerformance.id !== pendingStageMove.performanceId) {
      setPendingStageMove(null);
      return;
    }
    if (sceneEventGenerating) return;
    const isLast = sceneEventBeatIndex >= (sceneEventPerformance.beats.length || 1) - 1;
    const isBeatDone =
      !activeSceneEventBeat || sceneEventRevealedTextLength >= activeSceneEventBeat.text.length;
    if (!isLast || !isBeatDone) return;
    const moveToRun = pendingStageMove.move;
    setPendingStageMove(null);
    storytellerStageMoveHandlerRef.current?.(moveToRun);
  }, [
    activeSceneEventBeat,
    pendingStageMove,
    sceneEventBeatIndex,
    sceneEventGenerating,
    sceneEventPerformance,
    sceneEventRevealedTextLength,
  ]);

  // 活世界事件导演（预生成 3-4 个全舞台事件 + 进场直开真实对话舞台 Choice A + 同行撞场全舞台演出）
  const isLiveEventPrimaryPresentAtScene = useCallback(
    (ev: LiveWorldEvent) => {
      const targetId = ev.primaryCharacterId;
      const targetName = ev.primaryCharacterName;
      const matched =
        (targetId && worldCharacters[targetId]) ||
        Object.values(worldCharacters).find(
          (ch) =>
            (targetId && (ch.id === targetId || ch.profileId === targetId)) ||
            (targetName && ch.name === targetName),
        );
      if (!matched) return true;
      if (isFollowingPlayer(matched)) {
        // 如果主角已经把她带在身边，只有当玩家此刻正好站在该事件场景里才算她在现场。
        return ev.sceneId === currentScene.id;
      }
      if (matched.presence === "away" || matched.presence === "unknown") return false;
      const stationedSceneId = matched.currentSceneId || matched.homeSceneId || "";
      return !stationedSceneId || stationedSceneId === ev.sceneId;
    },
    [worldCharacters, currentScene.id],
  );
  const uncompletedLiveEvents = useMemo(
    () =>
      (worldState.liveWorldEvents || []).filter(
        (ev) => ev.status !== "completed" && isLiveEventPrimaryPresentAtScene(ev),
      ),
    [worldState.liveWorldEvents, isLiveEventPrimaryPresentAtScene],
  );
  const completedLiveEventTitles = useMemo(
    () =>
      (worldState.liveWorldEvents || [])
        .filter((ev) => ev.status === "completed")
        .map((ev) => ev.eventTitle)
        .slice(-10),
    [worldState.liveWorldEvents],
  );
  const [liveEventBatchStagingForCurrent, setLiveEventBatchStagingForCurrent] = useState(false);
  const [collisionStagingSceneId, setCollisionStagingSceneId] = useState<string | null>(null);
  const liveEventBatchInFlightRef = useRef<AbortController | null>(null);
  const liveEventBatchFailedCountRef = useRef(0);
  const autoOpenedLiveEventIdsRef = useRef<Set<string>>(new Set());
  const collisionEventPlayedRef = useRef<Set<string>>(new Set());
  const collisionEventInFlightRef = useRef<{ key: string; controller: AbortController } | null>(null);
  const collisionEventDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    liveEventBatchInFlightRef.current?.abort();
    liveEventBatchInFlightRef.current = null;
    liveEventBatchFailedCountRef.current = 0;
    autoOpenedLiveEventIdsRef.current.clear();
    collisionEventPlayedRef.current.clear();
    collisionEventInFlightRef.current?.controller.abort();
    collisionEventInFlightRef.current = null;
    if (collisionEventDebounceRef.current !== null) {
      window.clearTimeout(collisionEventDebounceRef.current);
      collisionEventDebounceRef.current = null;
    }
    setLiveEventBatchStagingForCurrent(false);
    setCollisionStagingSceneId(null);
  }, [activeScenario.id, activeWorldSaveId]);

  useEffect(() => {
    return () => {
      liveEventBatchInFlightRef.current?.abort();
      liveEventBatchInFlightRef.current = null;
      collisionEventInFlightRef.current?.controller.abort();
      collisionEventInFlightRef.current = null;
      if (collisionEventDebounceRef.current !== null) {
        window.clearTimeout(collisionEventDebounceRef.current);
        collisionEventDebounceRef.current = null;
      }
    };
  }, []);

  // 每当有事件完成时重置失败计数，允许后台补齐下一批活世界事件。
  useEffect(() => {
    liveEventBatchFailedCountRef.current = 0;
  }, [completedLiveEventTitles.length]);

  const liveEventTimeInfo = useMemo(() => {
    const totalMinutes = Number(worldState?.runtime?.totalMinutes);
    if (Number.isFinite(totalMinutes) && totalMinutes >= 0) {
      const day = Math.floor(totalMinutes / 1440) + 1;
      const minsOfDay = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
      const hour = Math.floor(minsOfDay / 60);
      const minute = minsOfDay % 60;
      const period =
        hour < 5
          ? "深夜"
          : hour < 8
            ? "清晨"
            : hour < 12
              ? "上午"
              : hour < 14
                ? "正午"
                : hour < 17
                  ? "午后"
                  : hour < 20
                    ? "傍晚"
                    : "夜晚";
      return {
        periodKey: `d${day}_${period}`,
        timeLabel: `第 ${day} 天 ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}（${period}）`,
      };
    }
    const fallback = String(activeScenario.worldTimeOfDay || "默认").trim() || "默认";
    return { periodKey: fallback, timeLabel: fallback };
  }, [worldState?.runtime?.totalMinutes, activeScenario.worldTimeOfDay]);

  const pendingWorldOpeningScript = useMemo(() => {
    if (creatorPreviewSession) return undefined;
    if (worldState.openingScenePlayed) return undefined;
    if ((storyLog || []).length > 1) return undefined;
    return normalizeOpeningSceneScript(activeScenario.openingSceneScript);
  }, [
    creatorPreviewSession,
    worldState.openingScenePlayed,
    storyLog,
    activeScenario.openingSceneScript,
  ]);
  const openingSceneTriggeredRef = useRef(false);
  useEffect(() => {
    openingSceneTriggeredRef.current = false;
  }, [activeScenario.id, activeWorldSaveId]);

  const encounterSuppressed = Boolean(
    pendingWorldOpeningScript ||
      focusHotspotId ||
      sceneEventPerformance ||
      sceneEventGenerating ||
      objectInteractionTarget ||
      sceneMapOpen ||
      settingsOpen || manualOpen ||
      regionSelectMode ||
      regionDraft ||
      quickCreatorOpen ||
      characterCapacityPreviewSample ||
      isGenerating,
  );

  const invitation = useInvitationStage({
    advance:passWorldTime,
    settings, saveKey: `${activeScenario.id}:${activeWorldSaveId || ''}`, here:currentScene.id,
    scenes: scenesById, edges: sceneMapEdges, scenario: activeScenario, worldState, worldCharacters, statusValues,
    time:liveEventTimeInfo.timeLabel, portrait:getFollowPortrait, commit:commitInvitation,
    blocked:encounterSuppressed || !!worldPanelOpen || topMenuOpen || sceneLightingPopoverOpen || logOpen || followHudHidden,
    visualReady:isCurrentSceneVisualReady || isCurrentSceneVisualRendered,
    reply(run) {
      const speaker=run.script.accept.reply.actor==='host'?run.host!:run.guide;
      const wc=worldCharacters[speaker];
      if(!wc||wc.currentSceneId!==currentScene.id)return false;
      const id=`invitation_${run.id}`;
      const beats=invitationHistory(run).map((line)=>{
        const who=worldCharacters[run[line.actor]!];
        return {kind:line.kind,speakerId:who.id,speakerName:who.name,text:line.text,portraitMood:line.mood,motion:'none' as const};
      });
      return !!openPresenceCharacterInteraction(wc,{proactiveGreeting:{id,sceneId:currentScene.id,characterId:speaker,characterName:wc.name,
        encounterKind:'arrived',previewLine:run.script.accept.reply.text,beats,createdAt:Date.now()}});
    },
  });

  const dailyChronicle = useMemo(
    () => normalizeDailyChronicleState(worldState.dailyChronicle, runtimeState.totalMinutes),
    [worldState.dailyChronicle, runtimeState.totalMinutes],
  );
  const dailyMapLiveEvents = useMemo(
    () => buildDailyMapLiveEvents(dailyChronicle, scenesById),
    [dailyChronicle, scenesById],
  );
  const activeDailyEventHere = useMemo(
    () => findDailyEventForScene(dailyChronicle, currentScene.id),
    [dailyChronicle, currentScene.id],
  );
  const remainingMinutesToSleep = Math.max(
    0,
    dailyChronicle.nextAutoSleepAtMinutes - runtimeState.totalMinutes,
  );
  const [dailyDayPlanning, setDailyDayPlanning] = useState(false);
  const [dailyPlanError, setDailyPlanError] = useState<string | null>(null);
  const [dismissedMapReminderKey, setDismissedMapReminderKey] = useState<string | null>(null);
  const [mapEventPreview, setMapEventPreview] = useState<Pick<LiveWorldEvent, "id" | "sceneId" | "locationName"> | null>(null);
  const mapEventTile = mapEventPreview && findIllustratedMapTileForScene(illustratedRegionMaps, mapEventPreview.sceneId);
  const dailyAutoPlanAttemptedKeyRef = useRef<string | null>(null);
  const openedDailyEventIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!sceneMapOpen) {
      setMapEventPreview(null);
    }
  }, [sceneMapOpen]);

  const currentMapReminderKey = useMemo(() => {
    const ids = dailyMapLiveEvents.map((e) => e.id).join(",");
    return ids ? `d${dailyChronicle.dayNumber}:${ids}` : "";
  }, [dailyChronicle.dayNumber, dailyMapLiveEvents]);

  const dailyScenarioRegionLightModes = useMemo(
    () => extractScenarioRegionLightModes(activeScenario),
    [activeScenario],
  );

  const handleVisitSceneFromChronicle = useCallback(
    (sceneId: string) => {
      if (sceneId === currentScene.id) {
        void Promise.resolve(revisitScene(sceneId));
        return;
      }
      void Promise.resolve(revisitScene(sceneId, { closeMap: true }));
    },
    [currentScene.id, revisitScene],
  );

  const dailyChronicleAtlasProps = useMemo<DailyChronicleAtlasProps>(
    () => ({
      mapSpaces: layeredMapSpaces,
      connections: illustratedMapConnections,
      searchCharacters: mapSearchCharacters,
      mapPortals,
      tiles: illustratedRegionMaps,
      planningRegions: layeredPlanningRegions,
      regionLightModes: dailyScenarioRegionLightModes,
      activeMapSpaceId: activeMapSpace?.id,
      currentMapSpaceId: currentSceneMapSpaceId,
      currentSceneId: currentScene.id,
      initialFocusRegionId: currentSceneMapTile?.regionId || currentSceneRegionId || undefined,
      onVisitScene: handleVisitSceneFromChronicle,
    }),
    [
      activeMapSpace?.id,
      currentScene.id,
      currentSceneMapSpaceId,
      currentSceneMapTile?.regionId,
      currentSceneRegionId,
      dailyScenarioRegionLightModes,
      handleVisitSceneFromChronicle,
      illustratedMapConnections,
      illustratedRegionMaps,
      layeredMapSpaces,
      layeredPlanningRegions,
      mapPortals,
      mapSearchCharacters,
    ],
  );

  const dailySession = worldState.journeySeed ?? activeWorldSaveId;
  const canAutoPlan = configured(settings, "text");
  useEffect(() => {
    dailyAutoPlanAttemptedKeyRef.current = null;
    openedDailyEventIdsRef.current.clear();
    setDismissedMapReminderKey(null);
    setDailyModalState({ open: false, mode: "book", autoTriggered: false });
  }, [activeScenario.id, dailySession]);

  const todayPlanRef = useRef<AbortController | null>(null);
  useEffect(() => {
    setDailyDayPlanning(false);
    setDailyPlanError(null);
    return () => {
      todayPlanRef.current?.abort();
      todayPlanRef.current = null;
    };
  }, [activeScenario.id, dailySession, dailyChronicle.dayNumber]);

  const currentDailyMapEventCount = normalizeDailyMapEventCount(settings.dailyMapEventCount);

  const triggerPlanTodayNow = useCallback(async (force = false, mapEventCountOverride?: number) => {
    if (!planDailyChronicleDay || creatorPreviewSession) return;
    todayPlanRef.current?.abort();
    const controller = new AbortController();
    todayPlanRef.current = controller;
    dailyAutoPlanAttemptedKeyRef.current = `${activeScenario.id}:${dailySession || ""}:d${dailyChronicle.dayNumber}`;
    const effectiveCount = normalizeDailyMapEventCount(
      mapEventCountOverride ?? settings.dailyMapEventCount,
    );
    setDailyDayPlanning(true);
    setDailyPlanError(null);
    try {
      const events = await planDailyChronicleDay({ force, mapEventCountOverride: effectiveCount, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (force && effectiveCount <= 0) setChoiceFeedback("已关闭每日大地图事件（0 个）。");
      else if (force && events.length > 0) setChoiceFeedback(`第 ${dailyChronicle.dayNumber} 天的世界动静已经排好了。`);
      return events;
    } catch (err: any) {
      if (controller.signal.aborted) return;
      const msg = err?.message || "排定今日动静失败，请稍后重试。";
      setDailyPlanError(msg);
      if (force) {
        setChoiceFeedback(msg);
      }
    } finally {
      if (todayPlanRef.current === controller) {
        todayPlanRef.current = null;
        setDailyDayPlanning(false);
      }
    }
  }, [activeScenario.id, dailySession, creatorPreviewSession, dailyChronicle.dayNumber, planDailyChronicleDay, setChoiceFeedback, settings.dailyMapEventCount]);

  // 进入可玩世界后静默排定当天事件（不阻挡玩家看 360° 画面；仅每个存档+天号尝试一次）
  useEffect(() => {
    if (
      creatorPreviewSession ||
      !planDailyChronicleDay || !canAutoPlan ||
      dailyChronicle.pendingAutoSleep ||
      dailyChronicle.plannedForDayNumber >= dailyChronicle.dayNumber ||
      Object.keys(worldCharacters).length === 0 ||
      dailyDayPlanning
    ) {
      return;
    }
    const planKey = `${activeScenario.id}:${dailySession || ""}:d${dailyChronicle.dayNumber}`;
    if (dailyAutoPlanAttemptedKeyRef.current === planKey) return;
    const timer = window.setTimeout(() => {
      dailyAutoPlanAttemptedKeyRef.current = planKey;
      void triggerPlanTodayNow(false);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    activeScenario.id,
    dailySession, canAutoPlan,
    creatorPreviewSession,
    dailyChronicle.dayNumber,
    dailyChronicle.pendingAutoSleep,
    dailyChronicle.plannedForDayNumber,
    dailyDayPlanning,
    planDailyChronicleDay,
    triggerPlanTodayNow,
    worldCharacters,
  ]);

  const openDailyEventOnStage = useCallback(
    async (ev: DailyWorldEvent) => {
      const launchSceneId = currentScene.id;
      const leadId =
        (ev.delivery === "doorstep" ? ev.chaserCharacterId : undefined) || ev.actorIds[0];
      const lead =
        (leadId && worldCharacters[leadId]) ||
        ev.actorIds.map((id) => worldCharacters[id]).find(Boolean) ||
        null;
      if (!lead) return false;
      const targetHotspot = isFollowingPlayer(lead)
        ? null
        : findPresenceCharacterHotspot({
            id: lead.id,
            name: lead.name,
          });
      if (targetHotspot && canHotspotStartStageInteraction(targetHotspot)) {
        flashHotspotFeedback(targetHotspot.id, "open");
        const aligned = await focusHotspotBeforeDialogue(targetHotspot, {
          holdMs: 360,
          alreadyAlignedHoldMs: 180,
        });
        if (!aligned || currentSceneIdRef.current !== launchSceneId) return false;
      }
      const engagedEv = markDailyEventEngaged?.(ev.id) || ev;
      const beats = parseDailyEventOpeningToBeats(engagedEv, worldCharacters).map((b) => ({
        ...b,
        motion: b.motion || ("none" as const),
      }));
      const opened = openPresenceCharacterInteraction(lead, {
        forcedParticipantIds: engagedEv.actorIds,
        proactiveGreeting: {
          id: engagedEv.id,
          sceneId: currentScene.id,
          characterId: lead.id,
          characterName: lead.name,
          encounterKind: engagedEv.delivery === "doorstep" ? "arrived" : "stationed",
          previewLine: engagedEv.title,
          quickChoices: engagedEv.quickChoices,
          beats,
          createdAt: Date.now(),
        },
      });
      return Boolean(opened);
    },
    [
      currentScene.id,
      findPresenceCharacterHotspot,
      flashHotspotFeedback,
      focusHotspotBeforeDialogue,
      markDailyEventEngaged,
      openPresenceCharacterInteraction,
      worldCharacters,
    ],
  );

  // 主动上门追上玩家，或玩家首次走进今日地图事件现场：先转头对准场景里的人，再在 48% 立绘舞台与右暗幕自然开演
  useEffect(() => {
    if (
      creatorPreviewSession ||
      encounterSuppressed ||
      dailyModalState.open ||
      dailyChronicle.pendingAutoSleep ||
      invitation.active ||
      !(isCurrentSceneVisualReady || isCurrentSceneVisualRendered) ||
      !activeDailyEventHere ||
      activeDailyEventHere.status !== "active"
    ) {
      return;
    }
    if (openedDailyEventIdsRef.current.has(activeDailyEventHere.id)) return;
    const eventToOpen = activeDailyEventHere;
    const timer = window.setTimeout(() => {
      if (openedDailyEventIdsRef.current.has(eventToOpen.id)) return;
      openedDailyEventIdsRef.current.add(eventToOpen.id);
      void openDailyEventOnStage(eventToOpen).then((opened) => {
        if (!opened) {
          openedDailyEventIdsRef.current.delete(eventToOpen.id);
        }
      });
    }, 520);
    return () => window.clearTimeout(timer);
  }, [
    activeDailyEventHere,
    creatorPreviewSession,
    dailyChronicle.pendingAutoSleep,
    dailyModalState.open,
    encounterSuppressed,
    invitation.active,
    isCurrentSceneVisualReady,
    isCurrentSceneVisualRendered,
    openDailyEventOnStage,
  ]);

  // 到达玩家设定的 8 小时入睡时间后自动入睡（若正在对话中则不半句打断，收起暗幕后立刻入夜）
  useEffect(() => {
    if (
      creatorPreviewSession ||
      !dailyChronicle.pendingAutoSleep ||
      dailyModalState.open ||
      sceneEventGenerating ||
      isGenerating ||
      focusHotspotId ||
      sceneEventPerformance ||
      sceneMapOpen
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      setSceneLightingPopoverOpen(false);
      setDailyModalState({ open: true, mode: "sleep", autoTriggered: true });
    }, 380);
    return () => window.clearTimeout(timer);
  }, [
    creatorPreviewSession,
    dailyChronicle.pendingAutoSleep,
    dailyModalState.open,
    focusHotspotId,
    isGenerating,
    sceneEventGenerating,
    sceneEventPerformance,
    sceneMapOpen,
  ]);

  const currentProactiveGreetingFrequency = normalizeProactiveGreetingFrequency(
    settings.proactiveGreetingFrequency,
    settings.proactiveCharacterGreetings,
  );
  const currentProactiveGreetingInterval = normalizeProactiveGreetingInterval(
    settings.proactiveGreetingInterval,
    settings.proactiveGreetingFrequency,
    settings.proactiveCharacterGreetings,
  );
  const updateProactiveGreetingInterval = useCallback(
    (next: ProactiveGreetingInterval) => {
      const normalized = normalizeProactiveGreetingInterval(next);
      setSettings((prev) => ({
        ...prev,
        proactiveGreetingInterval: normalized,
        proactiveCharacterGreetings: normalized.enabled,
      }));
    },
    [setSettings],
  );

  const storytellerStage = useStorytellerStage({
    paintedLayers,
    saveKey: `${activeScenario.id}:${activeWorldSaveId || ""}`,
    currentScene,
    scenesById,
    worldCharacters,
    worldState,
    blocked:
      encounterSuppressed ||
      invitation.active ||
      dailyModalState.open ||
      Boolean(dailyChronicle.pendingAutoSleep) ||
      Boolean(activeDailyEventHere) ||
      Boolean(worldPanelOpen) ||
      topMenuOpen ||
      sceneLightingPopoverOpen ||
      logOpen ||
      followHudHidden,
    waitBlocked:
      encounterSuppressed ||
      invitation.active ||
      dailyModalState.open ||
      Boolean(dailyChronicle.pendingAutoSleep) ||
      Boolean(worldPanelOpen) ||
      logOpen ||
      followHudHidden,
    visualReady: isCurrentSceneVisualReady || isCurrentSceneVisualRendered,
    creatorPreviewSession,
    passWorldTime,
    revisitScene,
    evaluateAndCommitStorytellerEncounter,
    pullNearbyWandererForWait,
    prepareStageMoveCompanions,
    getCharacterPortrait: (character) => {
      const p = getFollowPortrait(character);
      return p?.src
        ? {
            src: p.src,
            portraitId: p.portraitId,
            profileId: p.profileId,
            label: p.label,
          }
        : null;
    },
    proactiveEncountersAllowed: currentProactiveGreetingInterval.enabled,
    proactiveGreetingInterval: currentProactiveGreetingInterval,
    proactiveGreetingFrequency: currentProactiveGreetingFrequency,
    focusCharacterBeforeStage: async (character) => {
      const targetHotspot = findPresenceCharacterHotspot({
        id: character.id,
        name: character.name,
      });
      if (!targetHotspot) return true;
      flashHotspotFeedback(targetHotspot.id, "open");
      return await focusHotspotBeforeDialogue(targetHotspot, {
        holdMs: 360,
        alreadyAlignedHoldMs: 180,
      });
    },
    openCharacterStage: (character, greetingActorIds) =>
      openPresenceCharacterInteraction(
        {
          id: character.id,
          name: character.name,
          stateLabel: character.currentStateLabel,
        },
        { defaultGroupAddressee: true, greetingActorIds },
      ),
    closeCurrentDialogueStage: () => {
      void closeFocusHotspot(focusHotspot);
    },
    triggerAutonomousStageTurn: async ({
      hotspot,
      performance,
      mode,
      storytellerPlan,
      arrivalContext,
    }) => {
      const charCount = performance.participants.filter((p) => p.kind === "character").length;
      await submitSceneEventReply(hotspot, {
        text: "",
        performance,
        selectedParticipantId: charCount > 1 ? GROUP_ADDRESSEE_ID : undefined,
        stageHarnessMode: mode,
        storytellerPlan,
        arrivalContext,
      });
    },
    setChoiceFeedback,
  });
  storytellerStageMoveHandlerRef.current = storytellerStage.executeStageMove;

  const {
    passingCharacters,
    visibleMovementNotice,
    dismissMovementWhisper,
  } = useProactiveEncounter({
    currentScene,
    scenesById,
    worldCharacters,
    worldState,
    activeScenario,
    presentCharacters: scenePresenceSummary.presentCharacters,
    recentSceneMovements,
    isPaintedCharacter: (entry) => Boolean(findPresenceCharacterHotspot(entry)),
    getCharacterPortrait: (character, preferredMood) =>
      getFollowPortrait(character, preferredMood, { preferCalmExplore: true }),
    activeWorldSaveId,
  });

  const isDialogueStageFocused = invitation.dialogue || Boolean(focusHotspot && focusHotspot.type === "dialogue");
  const isRightCurtainOpen = Boolean(isDialogueStageFocused || invitation.panel);

  const renderPassingCharactersAndEncounterOverlay = () => {
    const showForegroundPassersby =
      !invitation.active &&
      !focusHotspotId &&
      !sceneEventPerformance &&
      !sceneMapOpen &&
      !followHudHidden &&
      !characterCapacityPreviewSample &&
      passingCharacters.length > 0;

    const movementWhisperText = visibleMovementNotice
      ? visibleMovementNotice.direction === "arrived"
        ? visibleMovementNotice.destinationName
          ? `${visibleMovementNotice.characterName}路过这里，正往「${visibleMovementNotice.destinationName}」走去`
          : `${visibleMovementNotice.characterName}来到了这里`
        : visibleMovementNotice.targetSceneName
          ? `${visibleMovementNotice.characterName}离开了这里，往「${visibleMovementNotice.targetSceneName}」走去`
          : `${visibleMovementNotice.characterName}离开了这里`
      : "";

    const invitationPanelStyle: CSSProperties = useCompactRightDock
      ? {
          left: "auto",
          right: 0,
          top: 0,
          bottom: 0,
          width: `${dialogueDrawerTargetWidth}px`,
          height: "auto",
          margin: 0,
        }
      : {
          left: `${dialogueDockRect ? dialogueDockRect.left : streamPanelLayout.x}px`,
          top: `${dialogueDockRect ? dialogueDockRect.top : streamPanelLayout.y}px`,
          width: `${dialogueDockRect ? dialogueDockRect.width : streamPanelLayout.width}px`,
          height: `${dialogueDockRect ? dialogueDockRect.height : streamPanelLayout.height}px`,
          right: "auto",
          bottom: "auto",
          margin: 0,
        };

    return (
      <>
        {storytellerStage.travelBanner && !sceneMapOpen ? (
          <div
            className="pointer-events-none absolute inset-x-0 top-14 z-[62] flex justify-center px-4"
            data-testid="storyteller-travel-banner"
          >
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-[#e1c48e]/30 bg-[#0b0d11]/88 px-3.5 py-1.5 text-xs text-[#f5dfb3] shadow-lg backdrop-blur-md">
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-border-gold" />
              <span>
                正
                {storytellerStage.travelBanner.companionNames.length > 0
                  ? `与${storytellerStage.travelBanner.companionNames.join("、")}`
                  : ""}
                前往「{storytellerStage.travelBanner.destinationTitle}」
                {storytellerStage.travelBanner.phase === "walking"
                  ? `（${storytellerStage.travelBanner.hopIndex}/${storytellerStage.travelBanner.totalHops}）`
                  : "…"}
              </span>
              <button
                type="button"
                data-testid="storyteller-travel-cancel"
                onClick={() => storytellerStage.cancelTravel()}
                className="rounded-full border border-white/15 px-2 py-0.5 text-[11px] text-white/75 transition hover:border-white/35 hover:text-white"
              >
                停下
              </button>
            </div>
          </div>
        ) : storytellerStage.waiting && !sceneMapOpen && !focusHotspotId ? (
          <div
            className="pointer-events-none absolute inset-x-0 top-14 z-[38] flex justify-center px-4"
            data-testid="storyteller-wait-banner"
          >
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-white/14 bg-[#0b0d11]/84 px-3.5 py-1.5 text-xs text-white/85 shadow-lg backdrop-blur-md">
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-border-gold" />
              <span>
                在「{currentScene.title}」等了一会儿
                {storytellerStage.waitElapsedMinutes > 0
                  ? `（+${storytellerStage.waitElapsedMinutes}分钟）`
                  : "…"}
              </span>
              <button
                type="button"
                data-testid="storyteller-wait-cancel"
                onClick={() => storytellerStage.cancelWait()}
                className="rounded-full border border-white/15 px-2 py-0.5 text-[11px] text-white/65 transition hover:border-white/35 hover:text-white"
              >
                取消
              </button>
            </div>
          </div>
        ) : visibleMovementNotice && !sceneMapOpen && !focusHotspotId ? (
          <div
            className="pointer-events-none absolute inset-x-0 top-14 z-[38] flex justify-center px-4"
            data-testid="scene-movement-whisper"
          >
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/12 bg-[#0b0d11]/82 px-3.5 py-1.5 text-xs text-white/82 shadow-lg backdrop-blur-md">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-border-gold" />
              <span>{movementWhisperText}</span>
              <button
                type="button"
                aria-label="关闭动静提示"
                onClick={() => {
                  dismissMovementWhisper();
                  dismissSceneMovement?.(visibleMovementNotice.id);
                }}
                className="ml-0.5 text-white/40 transition hover:text-white/85"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        ) : ambientWorldPulse && !sceneMapOpen && !focusHotspotId ? (
          <div
            className="pointer-events-none absolute inset-x-0 top-14 z-[38] flex justify-center px-4"
            data-testid="ambient-world-pulse"
          >
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-[#0b0d11]/74 px-3.5 py-1.5 text-xs text-white/74 shadow-md backdrop-blur-md">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white/40" />
              <span>{ambientWorldPulse}</span>
              <button
                type="button"
                aria-label="关闭附近动静"
                onClick={() => dismissAmbientWorldPulse?.()}
                className="ml-0.5 text-white/35 transition hover:text-white/80"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        ) : null}

        {showForegroundPassersby && (
          <div
            className="wg-passerby-dock pointer-events-none absolute z-[34] flex flex-col items-end gap-[9px]"
            style={{
              right: `${Math.round(Math.max(24, followChromeInsets.right + 24))}px`,
              bottom: `${followingCharacters.length > 0 ? 68 : 24}px`,
            }}
            data-testid="passing-characters-layer"
          >
            {passingCharacters.map((passerby) => {
              const liveActivity =
                deriveCharacterActivitySnippet(passerby.character, undefined, currentScene) ||
                passerby.statusPill;
              const cardInfo = describePasserbyCardStatus({
                character: passerby.character,
                currentScene,
                scenesById,
                totalMinutes: runtimeState.totalMinutes,
                routineStatus: passerby.routineStatus,
                justArrived: passerby.justArrived,
                activitySnippet: liveActivity,
              });
              return (
                <div
                  key={passerby.id}
                  data-testid="passing-character-portrait"
                  data-character-id={passerby.id}
                >
                  <button
                    type="button"
                    className="wg-passerby-card pointer-events-auto text-left"
                    data-testid="passing-portrait-hit"
                    title={`${passerby.name}（${cardInfo.badge}）：${cardInfo.intentLine} · 点击${cardInfo.actionLabel}`}
                    onClick={() => {
                      playUiSound("select");
                      void openPresenceCharacterInteractionWithFocus(passerby.entry, {
                        holdMs: 220,
                        alreadyAlignedHoldMs: 60,
                      });
                    }}
                  >
                    <span className="wg-passerby-ava" aria-hidden="true">
                      <img
                        src={passerby.portrait.src}
                        alt={passerby.name}
                        draggable={false}
                      />
                    </span>
                    <span className="wg-passerby-body">
                      <span className="wg-passerby-top">
                        <span className="wg-passerby-name">{passerby.name}</span>
                        <span
                          className={`wg-passerby-badge ${cardInfo.isPassing ? "is-passing" : ""}`}
                          data-testid="passing-card-badge"
                        >
                          {cardInfo.badge}
                        </span>
                      </span>
                      <span
                        className="wg-passerby-act"
                        data-testid="passing-card-intent"
                      >
                        {cardInfo.intentLine}
                      </span>
                    </span>
                    <span className="wg-passerby-cta" aria-hidden="true">
                      {cardInfo.actionLabel}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {invitation.panel && (
          <div
            className="wg-focus-layer pointer-events-none absolute inset-0 z-[58] overflow-hidden text-stone-100"
            data-testid="right-column-invitation-layer"
          >
            <div
              className="wg-focus-avg-panel wg-focus-avg-panel--dialogue wg-stream-panel pointer-events-auto absolute flex flex-col overflow-hidden text-left"
              style={invitationPanelStyle}
              data-testid="right-column-invitation"
              onClick={(event) => event.stopPropagation()}
            >
              {invitation.panel}
            </div>
          </div>
        )}
      </>
    );
  };

  const buildCandidateCharacterPayload = useCallback(
    (charId: string, charName: string, sceneSnap: SceneSnapshot, fallbackState?: string | null) => {
      const wc = worldCharacters[charId];
      const profile = (activeScenario.characterProfiles || []).find(
        (candidate) =>
          candidate.id === wc?.profileId || candidate.id === charId || candidate.name === charName,
      );
      const activity = wc
        ? deriveCharacterActivitySnippet(wc, profile, sceneSnap)
        : normalizeWorldCharacterStateLabel(fallbackState, charName) || undefined;
      const availableMoods = (profile?.portraitVariants || [])
        .map((v) => String(v.mood || v.label || "").trim())
        .filter(Boolean)
        .filter((m, idx, arr) => arr.indexOf(m) === idx)
        .slice(0, 8);
      return {
        id: charId,
        name: charName,
        role: profile?.role || wc?.identity || wc?.role || undefined,
        personality: profile?.personality || wc?.personality || undefined,
        speakingStyle: profile?.speakingStyle || wc?.speakingStyle || undefined,
        speechExamples: (profile?.speechExamples || wc?.speechExamples || []).slice(0, 2),
        currentAction: activity,
        relationship: wc?.relationship || undefined,
        memorySnippet: wc?.memory ? String(wc.memory).slice(-180) : undefined,
        isFollowingPlayer: Boolean(wc && isFollowingPlayer(wc)),
        availableMoods: availableMoods.length ? availableMoods : undefined,
      };
    },
    [activeScenario.characterProfiles, deriveCharacterActivitySnippet, worldCharacters],
  );

  const extractSceneVisibleObjects = useCallback((sceneSnap: SceneSnapshot) => {
    return (sceneSnap.hotspots || [])
      .filter(
        (item) =>
          item &&
          item.type !== "entrance" &&
          item.type !== "return" &&
          item.type !== "visual_patch" &&
          item.entityKind !== "character" &&
          item.patchVisible !== false,
      )
      .map((item) =>
        String(item.entityName || item.label || "")
          .replace(/^(互动|查看|操作|检查)\s*/, "")
          .trim()
          .slice(0, 28),
      )
      .filter(Boolean)
      .filter((name, idx, arr) => arr.indexOf(name) === idx)
      .slice(0, 6);
  }, []);

  // 取消进场景自动强塞后台事件：改回自由看场景、想找谁就点谁聊（后端路由与类型保留兼容）。
  const AUTO_LIVE_WORLD_EVENTS_ENABLED = false;

  // 1) 后台批量预生成活世界事件（已停用自动触发）
  useEffect(() => {
    if (!AUTO_LIVE_WORLD_EVENTS_ENABLED) return;
    if (creatorPreviewSession) return;
    if (uncompletedLiveEvents.length >= 2) return;
    if (liveEventBatchInFlightRef.current) return;
    if (liveEventBatchFailedCountRef.current >= 2) return;

    const existingActiveSceneIds = new Set(uncompletedLiveEvents.map((ev) => ev.sceneId));
    const regionNameById = new globalThis.Map<string, string>();
    for (const r of activeScenario.mapRegions || []) {
      if (r?.id && r?.name) regionNameById.set(r.id, r.name);
    }
    const resolveSceneRegionName = (s: SceneSnapshot) => {
      const rid = String(s.state?.flags?.presetRegionId || "");
      return (rid && regionNameById.get(rid)) || undefined;
    };

    const candidateScenes: Parameters<typeof fetchLiveWorldEvents>[0]["candidateScenes"] = [];
    const pickedSceneIds = new Set<string>();
    const pickedRegionIds = new Set<string>();

    // 当前场景若有本地在场人物且尚未挂事件，必定排第一位！
    const currentLocals = scenePresenceSummary.presentCharacters.filter(
      (c) => !isFollowingPlayer(worldCharacters[c.id]),
    );
    if (currentLocals.length > 0 && !existingActiveSceneIds.has(currentScene.id)) {
      const curCharacters = scenePresenceSummary.presentCharacters
        .slice(0, 3)
        .map((c) => buildCandidateCharacterPayload(c.id, c.name, currentScene, c.stateLabel));
      candidateScenes.push({
        sceneId: currentScene.id,
        locationName: currentScene.title,
        regionName: resolveSceneRegionName(currentScene),
        summary: String(currentScene.narrativeText || "").slice(0, 220),
        visibleObjects: extractSceneVisibleObjects(currentScene),
        isCurrentScene: true,
        characters: curCharacters,
      });
      pickedSceneIds.add(currentScene.id);
      const curRid = String(currentScene.state?.flags?.presetRegionId || "");
      if (curRid) pickedRegionIds.add(curRid);
    }

    // 再从世界其他不同区域挑选 3-4 个有真实人物所在的场景，保证跨区域多样性
    const charsByScene = new globalThis.Map<string, WorldCharacterState[]>();
    for (const ch of worldCharacterEntries) {
      if (isFollowingPlayer(ch)) continue;
      if (ch.presence === "away" || ch.presence === "unknown") continue;
      const sid = ch.currentSceneId || ch.homeSceneId || "";
      if (!sid || pickedSceneIds.has(sid) || existingActiveSceneIds.has(sid)) continue;
      if (!scenesById[sid]) continue;
      const bucket = charsByScene.get(sid) || [];
      bucket.push(ch);
      charsByScene.set(sid, bucket);
    }

    const otherSceneEntries = Array.from(charsByScene.entries());
    // 优先挑不同区域，其次补充其他有人的场景
    const orderedOthers = [
      ...otherSceneEntries.filter(([sid]) => {
        const rid = String(scenesById[sid]?.state?.flags?.presetRegionId || "");
        return Boolean(rid && !pickedRegionIds.has(rid));
      }),
      ...otherSceneEntries.filter(([sid]) => {
        const rid = String(scenesById[sid]?.state?.flags?.presetRegionId || "");
        return !rid || pickedRegionIds.has(rid);
      }),
    ];

    for (const [sid, chars] of orderedOthers) {
      if (candidateScenes.length >= 5) break;
      if (pickedSceneIds.has(sid)) continue;
      const snap = scenesById[sid];
      if (!snap) continue;
      const rid = String(snap.state?.flags?.presetRegionId || "");
      if (rid && pickedRegionIds.has(rid) && candidateScenes.length < 4 && orderedOthers.some(([osid]) => {
        const orid = String(scenesById[osid]?.state?.flags?.presetRegionId || "");
        return !pickedSceneIds.has(osid) && Boolean(orid && !pickedRegionIds.has(orid));
      })) {
        continue;
      }
      candidateScenes.push({
        sceneId: snap.id,
        locationName: snap.title,
        regionName: resolveSceneRegionName(snap),
        summary: String(snap.narrativeText || "").slice(0, 200),
        visibleObjects: extractSceneVisibleObjects(snap),
        isCurrentScene: false,
        characters: chars
          .slice(0, 3)
          .map((ch) => buildCandidateCharacterPayload(ch.id, ch.name, snap, ch.currentStateLabel)),
      });
      pickedSceneIds.add(sid);
      if (rid) pickedRegionIds.add(rid);
    }

    if (candidateScenes.length === 0) return;

    const timer = window.setTimeout(() => {
      if (liveEventBatchInFlightRef.current) return;
      const controller = new AbortController();
      liveEventBatchInFlightRef.current = controller;
      const includesCurrent = candidateScenes.some((s) => s.isCurrentScene);
      if (includesCurrent) setLiveEventBatchStagingForCurrent(true);

      void fetchLiveWorldEvents(
        {
          mode: "batch_plan",
          settings,
          scenarioTitle: activeScenario.title,
          scenarioDescription: String(activeScenario.description || "").slice(0, 320),
          worldBrief: String(activeScenario.systemPrompt || "").slice(0, 420),
          scenarioDialogueStyleGuide: activeScenario.dialogueStyleGuide?.trim() || undefined,
          playerIdentity: String(activeScenario.playerIdentity || "").slice(0, 160) || undefined,
          timeLabel: liveEventTimeInfo.timeLabel,
          candidateScenes,
          recentWorldRumors: (worldState.recentWorldRumors || []).slice(-6).map((r) => ({
            locationName: r.locationName,
            summary: r.summary,
          })),
          completedEventTitles: completedLiveEventTitles,
        },
        controller.signal,
      )
        .then((events) => {
          if (controller.signal.aborted) return;
          liveEventBatchFailedCountRef.current = 0;
          if (events.length > 0) {
            mergeLiveWorldEvents(events);
          }
        })
        .catch((error: any) => {
          if (controller.signal.aborted || error?.name === "AbortError") return;
          liveEventBatchFailedCountRef.current += 1;
          console.warn("[world-live-events:batch] failed:", error?.message || error);
        })
        .finally(() => {
          if (liveEventBatchInFlightRef.current === controller) {
            liveEventBatchInFlightRef.current = null;
          }
          setLiveEventBatchStagingForCurrent(false);
        });
    }, 160);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    creatorPreviewSession,
    uncompletedLiveEvents,
    currentScene,
    scenePresenceSummary.presentCharacters,
    worldCharacters,
    worldCharacterEntries,
    scenesById,
    activeScenario,
    settings,
    liveEventTimeInfo.timeLabel,
    worldState.recentWorldRumors,
    completedLiveEventTitles,
    buildCandidateCharacterPayload,
    extractSceneVisibleObjects,
    mergeLiveWorldEvents,
  ]);

  // 1.5) 世界开局「旁白 + 真实角色开场白」：首次进入新世界且配有 openingSceneScript 时，先等画面就绪并转头对准开场角色，再展开右幕演出（仅播一次）。
  useEffect(() => {
    if (
      !pendingWorldOpeningScript ||
      openingSceneTriggeredRef.current ||
      creatorPreviewSession ||
      !(isCurrentSceneVisualReady || isCurrentSceneVisualRendered) ||
      focusHotspotId ||
      sceneEventPerformance ||
      sceneEventGenerating ||
      objectInteractionTarget ||
      sceneMapOpen ||
      quickCreatorOpen ||
      isGenerating
    ) {
      return;
    }
    const present = scenePresenceSummary.presentCharacters;
    let targetChar: { id: string; name: string; stateLabel?: string | null; hotspotId?: string } | null =
      resolveOpeningSpeakerCandidate({
        script: pendingWorldOpeningScript,
        presentCharacters: present,
        worldCharacters,
      });

    if (!targetChar) {
      const targetId = (pendingWorldOpeningScript.characterId || "").trim();
      const targetName = (pendingWorldOpeningScript.characterName || "").trim();
      const allChars = Object.values(worldCharacters);
      const matchedWorldChar =
        allChars.find(
          (ch) =>
            (targetId && (ch.id === targetId || ch.profileId === targetId)) ||
            (targetName && ch.name === targetName),
        ) ||
        (!targetId && !targetName ? allChars[0] : undefined);
      if (matchedWorldChar) {
        targetChar = {
          id: matchedWorldChar.id,
          name: matchedWorldChar.name,
          stateLabel: matchedWorldChar.currentStateLabel,
        };
      } else if (present.length > 0) {
        targetChar = present[0];
      }
    }
    if (!targetChar) return;

    openingSceneTriggeredRef.current = true;
    const launchSceneId = currentScene.id;
    const launchSceneTitle = currentScene.title;
    const openingScript = pendingWorldOpeningScript;
    const resolvedTarget = targetChar;
    const targetHotspot = isFollowingPlayer(worldCharacters[resolvedTarget.id])
      ? null
      : findPresenceCharacterHotspot(resolvedTarget);

    void (async () => {
      if (targetHotspot && canHotspotStartStageInteraction(targetHotspot)) {
        flashHotspotFeedback(targetHotspot.id, "open");
        const aligned = await focusHotspotBeforeDialogue(targetHotspot, {
          holdMs: 360,
          alreadyAlignedHoldMs: 180,
        });
        if (!aligned || currentSceneIdRef.current !== launchSceneId) {
          openingSceneTriggeredRef.current = false;
          return;
        }
      }
      const summaryFirstLine = (openingScript.narration || openingScript.characterOpening || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 68);
      markOpeningScenePlayed?.(
        summaryFirstLine
          ? `在「${launchSceneTitle}」开启了这段旅程（${resolvedTarget.name}）：${summaryFirstLine}`
          : `在「${launchSceneTitle}」遇见了${resolvedTarget.name}。`,
        resolvedTarget.id,
      );
      openPresenceCharacterInteraction(resolvedTarget, {
        openingSceneScript: openingScript,
        resumeOnly: false,
      });
    })();
  }, [
    pendingWorldOpeningScript,
    creatorPreviewSession,
    isCurrentSceneVisualReady,
    isCurrentSceneVisualRendered,
    focusHotspotId,
    sceneEventPerformance,
    sceneEventGenerating,
    objectInteractionTarget,
    sceneMapOpen,
    quickCreatorOpen,
    isGenerating,
    scenePresenceSummary.presentCharacters,
    worldCharacters,
    currentScene.id,
    currentScene.title,
    markOpeningScenePlayed,
  ]);

  // 2) 进场自动弹出活世界事件（已停用自动触发）
  useEffect(() => {
    if (!AUTO_LIVE_WORLD_EVENTS_ENABLED) return;
    if (
      creatorPreviewSession ||
      focusHotspotId ||
      sceneEventPerformance ||
      sceneEventGenerating ||
      objectInteractionTarget ||
      sceneMapOpen ||
      quickCreatorOpen ||
      isGenerating
    ) {
      return;
    }
    const activeEvent = (worldState.liveWorldEvents || []).find(
      (ev) => ev.sceneId === currentScene.id && ev.status === "active",
    );
    if (!activeEvent) return;
    if (autoOpenedLiveEventIdsRef.current.has(activeEvent.id)) return;
    const present = scenePresenceSummary.presentCharacters;
    // 严格匹配事件主角本人：绝不把别人的开场剧本兜底塞给房间里不相关的角色来念！
    const targetChar = present.find(
      (c) =>
        (activeEvent.primaryCharacterId &&
          (c.id === activeEvent.primaryCharacterId ||
            worldCharacters[c.id]?.profileId === activeEvent.primaryCharacterId)) ||
        (activeEvent.primaryCharacterName && c.name === activeEvent.primaryCharacterName),
    );
    if (!targetChar) {
      // 若主角已被带走或因旧档漂移确实不在此地，静默标记过时事件以免反复卡住，不再错配他人。
      autoOpenedLiveEventIdsRef.current.add(activeEvent.id);
      setLiveWorldEventStatus(activeEvent.id, "completed");
      return;
    }

    autoOpenedLiveEventIdsRef.current.add(activeEvent.id);
    setLiveWorldEventStatus(activeEvent.id, "seen");
    openPresenceCharacterInteraction(targetChar, { liveEvent: activeEvent, resumeOnly: false });
  }, [
    creatorPreviewSession,
    focusHotspotId,
    sceneEventPerformance,
    sceneEventGenerating,
    objectInteractionTarget,
    sceneMapOpen,
    quickCreatorOpen,
    isGenerating,
    currentScene.id,
    worldState.liveWorldEvents,
    scenePresenceSummary.presentCharacters,
    worldCharacters,
    setLiveWorldEventStatus,
  ]);

  // 3) 同行撞场全舞台演出：带同伴进入有其他在场角色且无待看事件的场景 → 异步生成 4-5 beat 同场演出并直开真实舞台！
  const companionCollisionKey = useMemo(() => {
    const present = scenePresenceSummary.presentCharacters;
    if (!present.length) return "";
    const followers = present.filter((c) => isFollowingPlayer(worldCharacters[c.id])).map((c) => c.id).sort();
    const locals = present.filter((c) => !isFollowingPlayer(worldCharacters[c.id])).map((c) => c.id).sort();
    if (followers.length === 0 || locals.length === 0) return "";
    return `collision:${currentScene.id}:${liveEventTimeInfo.periodKey}:${[...locals, ...followers].sort().join(",")}`;
  }, [scenePresenceSummary.presentCharacters, worldCharacters, currentScene.id, liveEventTimeInfo.periodKey]);

  useEffect(() => {
    if (!AUTO_LIVE_WORLD_EVENTS_ENABLED) return;
    const abortCollision = () => {
      if (collisionEventDebounceRef.current !== null) {
        window.clearTimeout(collisionEventDebounceRef.current);
        collisionEventDebounceRef.current = null;
      }
      if (collisionEventInFlightRef.current) {
        collisionEventInFlightRef.current.controller.abort();
        collisionEventInFlightRef.current = null;
      }
      setCollisionStagingSceneId(null);
    };

    if (
      creatorPreviewSession ||
      focusHotspotId ||
      sceneEventPerformance ||
      sceneEventGenerating ||
      objectInteractionTarget ||
      sceneMapOpen ||
      quickCreatorOpen ||
      isGenerating ||
      !companionCollisionKey
    ) {
      if (
        !companionCollisionKey ||
        focusHotspotId ||
        sceneEventPerformance ||
        objectInteractionTarget ||
        sceneMapOpen ||
        quickCreatorOpen
      ) {
        abortCollision();
      }
      return;
    }

    // 如果当前场景已有未看（active）的预生成事件，优先播那场事件，不重复撞场
    const hasPendingSceneEvent = (worldState.liveWorldEvents || []).some(
      (ev) => ev.sceneId === currentScene.id && ev.status === "active",
    );
    if (hasPendingSceneEvent) return;

    if (collisionEventInFlightRef.current && collisionEventInFlightRef.current.key !== companionCollisionKey) {
      abortCollision();
    }
    if (collisionEventInFlightRef.current?.key === companionCollisionKey) return;
    if (collisionEventPlayedRef.current.has(companionCollisionKey)) return;

    const targetSceneId = currentScene.id;
    const targetKey = companionCollisionKey;

    collisionEventDebounceRef.current = window.setTimeout(() => {
      collisionEventDebounceRef.current = null;
      if (collisionEventPlayedRef.current.has(targetKey) || collisionEventInFlightRef.current?.key === targetKey) {
        return;
      }
      const present = scenePresenceSummary.presentCharacters.slice(0, 4);
      const characters = present.map((c) =>
        buildCandidateCharacterPayload(c.id, c.name, currentScene, c.stateLabel),
      );
      const controller = new AbortController();
      collisionEventInFlightRef.current = { key: targetKey, controller };
      collisionEventPlayedRef.current.add(targetKey);
      setCollisionStagingSceneId(targetSceneId);

      void fetchLiveWorldEvents(
        {
          mode: "companion_collision",
          settings,
          scenarioTitle: activeScenario.title,
          scenarioDescription: String(activeScenario.description || "").slice(0, 260),
          worldBrief: String(activeScenario.systemPrompt || "").slice(0, 360),
          scenarioDialogueStyleGuide: activeScenario.dialogueStyleGuide?.trim() || undefined,
          playerIdentity: String(activeScenario.playerIdentity || "").slice(0, 140) || undefined,
          timeLabel: liveEventTimeInfo.timeLabel,
          candidateScenes: [
            {
              sceneId: currentScene.id,
              locationName: currentScene.title,
              summary: String(currentScene.narrativeText || "").slice(0, 220),
              visibleObjects: extractSceneVisibleObjects(currentScene),
              isCurrentScene: true,
              characters,
            },
          ],
          recentWorldRumors: (worldState.recentWorldRumors || []).slice(-6).map((r) => ({
            locationName: r.locationName,
            summary: r.summary,
          })),
          completedEventTitles: completedLiveEventTitles,
        },
        controller.signal,
      )
        .then((events) => {
          if (controller.signal.aborted || !events.length) return;
          mergeLiveWorldEvents(events);
        })
        .catch((error: any) => {
          if (controller.signal.aborted || error?.name === "AbortError") {
            collisionEventPlayedRef.current.delete(targetKey);
            return;
          }
          console.warn("[world-live-events:collision] failed:", error?.message || error);
        })
        .finally(() => {
          if (collisionEventInFlightRef.current?.controller === controller) {
            collisionEventInFlightRef.current = null;
          }
          setCollisionStagingSceneId((cur) => (cur === targetSceneId ? null : cur));
        });
    }, 150);

    return () => {
      if (collisionEventDebounceRef.current !== null) {
        window.clearTimeout(collisionEventDebounceRef.current);
        collisionEventDebounceRef.current = null;
      }
    };
  }, [
    companionCollisionKey,
    creatorPreviewSession,
    focusHotspotId,
    objectInteractionTarget,
    sceneMapOpen,
    quickCreatorOpen,
    isGenerating,
    currentScene,
    worldState.liveWorldEvents,
    worldState.recentWorldRumors,
    scenePresenceSummary.presentCharacters,
    settings,
    activeScenario,
    liveEventTimeInfo.timeLabel,
    completedLiveEventTitles,
    buildCandidateCharacterPayload,
    extractSceneVisibleObjects,
    mergeLiveWorldEvents,
  ]);

  const shouldGenerateFocusVisualForHotspot = (
    hotspot: SceneHotspot,
    options: { force?: boolean } = {},
  ) => {
    const generationKey = getFocusVisualGenerationKey(currentScene.id, hotspot.id);
    const isGeneratingInThisSession = focusVisualGenerationRef.current.has(generationKey);
    if (regionSelectMode) return false;
    if (isFocusVisualNavigationHotspot(hotspot)) return false;
    if (isFocusVisualCharacterTarget(hotspot)) return false;
    // Object dialogue uses its selection crop and per-turn CG, not an extra prewarmed object portrait.
    if (!options.force && hotspot.type === "dialogue" && ["item", "mechanism"].includes(hotspot.entityKind || "")) return false;
    if (hotspot.visible === false) return false;
    if (!options.force && hotspot.gameplayFunction) return false;
    if (!options.force && hotspot.resourceEcologyId) return false;
    if (hotspot.generationStatus === "generating") return false;
    if (hotspot.focusVisualStatus === "generating") {
      if (isGeneratingInThisSession) return false;
      if (!options.force) return false;
    }
    if (!options.force && hotspot.focusVisualStatus === "failed") return false;
    if (!options.force && (hotspot.focusCutoutImageUrl || hotspot.focusImageUrl)) return false;
    const hasCurrentPrompt = hasCurrentFocusVisualPrompt(hotspot.focusCutoutMeta);
    if (!options.force && hotspot.focusCutoutImageUrl && hasCurrentPrompt) return false;
    if (
      !options.force &&
      hotspot.focusVisualStatus === "ready" &&
      hotspot.focusImageUrl &&
      hasCurrentPrompt
    ) {
      return false;
    }
    const existingVisual = getFocusHotspotVisual(hotspot, null);
    if (
      !options.force &&
      existingVisual?.src &&
      !["参考", "贴片", "局部", "图像"].includes(existingVisual.badge)
    ) {
      return false;
    }
    if (!options.force && existingVisual?.isCutout && hasCurrentPrompt) return false;
    return true;
  };

  const startFocusVisualGeneration = (
    hotspot: SceneHotspot,
    source: FocusVisualGenerationSource,
    options: { force?: boolean } = {},
  ) => {
    if (!shouldGenerateFocusVisualForHotspot(hotspot, options)) return false;
    const profile = findScenarioCharacterProfileForHotspot(activeScenario, hotspot);
    const existingVisual = getFocusHotspotVisual(hotspot, null);
    const generationKey = getFocusVisualGenerationKey(currentScene.id, hotspot.id);
    if (focusVisualGenerationRef.current.has(generationKey)) return false;
    focusVisualGenerationRef.current.add(generationKey);

    const targetName = getFocusTargetName(hotspot, profile);
    const targetKind = "object";
    const focusTaskId = createUiBackgroundTaskId(`focus_${currentScene.id}_${hotspot.id}`);
    focusVisualTaskIdsRef.current.set(generationKey, focusTaskId);
    const focusTaskStartedAt = Date.now();
    addBackgroundTask({
      id: focusTaskId,
      kind: "focus_visual",
      status: "generating",
      label: targetName.slice(0, 30) || "聚焦素材",
      sourceSceneId: currentScene.id,
      sourceSceneTitle: currentScene.title || "当前位置",
      hotspotId: hotspot.id,
      createdAt: focusTaskStartedAt,
      updatedAt: focusTaskStartedAt,
      message:
        source === "prewarm"
          ? "正在提前准备点击后的聚焦素材和抠图。"
          : "正在生成点击后的聚焦素材和抠图。",
    });
    const canUseExistingAsReference =
      existingVisual?.src &&
      !existingVisual.isCutout &&
      ["参考", "贴片", "局部", "图像", "改造"].includes(existingVisual.badge);
    const referenceImageUrl =
      hotspot.focusReferenceImageUrl ||
      (canUseExistingAsReference ? existingVisual.src : undefined) ||
      (hotspot.type === "visual_patch" ? hotspot.patchImageUrl : undefined);
    const extraReferenceImageUrls = [
      hotspot.focusReferenceImageUrl && hotspot.focusReferenceImageUrl !== referenceImageUrl
        ? hotspot.focusReferenceImageUrl
        : "",
    ].filter((url): url is string => Boolean(url));
    const request = `完整聚焦对象：${targetName}。${hotspot.content ? `内容：${hotspot.content}` : ""}`;

    updateHotspot(currentScene.id, hotspot.id, {
      focusVisualStatus: "generating",
      focusVisualMessage:
        source === "prewarm" ? "正在提前生成抠图素材..." : "正在生成聚焦素材...",
      focusVisualKind: getFocusVisualKindForHotspot(hotspot, false),
      focusDisplayMode: "inspect-object",
    });

    void (async () => {
      try {
        const result = await generateBreachVisualOverride({
          settings,
          activeScenario,
          currentScene,
          targetKind,
          targetName,
          request,
          referenceImageUrl,
          extraReferenceImageUrls,
          hotspot: {
            id: hotspot.id,
            label: hotspot.label,
            content: hotspot.content,
            entityKind: hotspot.entityKind,
            entityName: hotspot.entityName,
            interactionMode: hotspot.interactionMode,
            characterName: hotspot.characterName,
          },
          statusValues,
          worldState,
          worldCharacters,
          eventBoard,
          activeDirectedEvent,
        });
        const kind = getFocusVisualKindForHotspot(hotspot, false);
        const cutoutMeta = {
          ...(result.cutoutMeta || {}),
          prompt: result.prompt,
          promptDebug: result.promptDebug,
          timings: result.timings || result.cutoutMeta?.timings,
          fixedBackgroundColor:
            typeof result.cutoutMeta?.fixedBackgroundColor === "string"
              ? result.cutoutMeta.fixedBackgroundColor
              : getFocusVisualBackgroundColor(result.promptDebug),
          generationSource: source,
          generatedAt: Date.now(),
        };
        const timings = getFocusVisualTimings(cutoutMeta);
        const designDuration = formatFocusVisualDuration(timings.designMs);
        const imageDuration = formatFocusVisualDuration(timings.imageGenerationMs);
        const cutoutDuration = formatFocusVisualDuration(timings.cutoutMs);
        const timingText =
          designDuration || imageDuration || cutoutDuration
            ? `（设计 ${designDuration || "未知"} / 生图 ${imageDuration || "未知"} / 抠图 ${cutoutDuration || "未知"}）`
            : "";
        updateHotspot(currentScene.id, hotspot.id, {
          focusImageUrl: result.image,
          focusCutoutImageUrl: result.cutoutImage,
          focusCutoutMeta: cutoutMeta,
          focusVisualStatus: "ready",
          focusVisualMessage: result.cutoutImage
            ? `${source === "prewarm" ? "已提前生成并抠图" : "聚焦素材已生成并抠图"}${timingText}。`
            : `聚焦素材已生成，抠图失败时使用原图${timingText}。`,
          focusVisualKind: kind,
          focusDisplayMode: hotspot.focusDisplayMode || getFocusDisplayModeForKind(kind),
        });
        updateBackgroundTask(focusTaskId, {
          status: "ready",
          message: result.cutoutImage
            ? `“${targetName}”聚焦素材已准备好。点击任务可回到来源场景。`
            : `“${targetName}”聚焦素材已生成，抠图失败时会使用原图。`,
        });
      } catch (error) {
        console.error("[focus-visual:auto-generate]", error);
        updateHotspot(currentScene.id, hotspot.id, {
          focusVisualStatus: "failed",
          focusVisualMessage: (error as Error).message || "聚焦素材生成失败。",
        });
        updateBackgroundTask(focusTaskId, {
          status: "failed",
          message: (error as Error).message || "聚焦素材生成失败。",
        });
      } finally {
        focusVisualTaskIdsRef.current.delete(generationKey);
        focusVisualGenerationRef.current.delete(generationKey);
      }
    })();
    return true;
  };

  useEffect(() => {
    const hotspot = focusHotspot;
    if (!hotspot) return;
    void startFocusVisualGeneration(hotspot, "open");
  }, [
    focusHotspot,
  ]);

  useEffect(() => {
    if (regionSelectMode || isGenerating) return;
    const candidates = sceneHotspots
      .filter((hotspot) => shouldGenerateFocusVisualForHotspot(hotspot))
      .slice(0, focusVisualPrewarmBatchSize);
    candidates.forEach((hotspot) => {
      void startFocusVisualGeneration(hotspot, "prewarm");
    });
  }, [
    currentScene.id,
    isGenerating,
    regionSelectMode,
    sceneHotspots,
  ]);





  const renderPatchOverlayLayers = () => {
    return null;
  };

  const renderBackgroundTaskStack = () => {
    return (
      <BackgroundTaskDock
        tasks={sortedBackgroundTasks}
        stats={backgroundTaskStats}
        collapsed={hudCollapseState.backgroundTasks}
        open={backgroundTaskDockOpen}
        onExpand={() => {
          setHudCollapseState((state) => ({ ...state, backgroundTasks: false }));
          setBackgroundTaskDockOpen(true);
        }}
        onToggle={() => setBackgroundTaskDockOpen((value) => !value)}
        onCollapse={() => {
          setBackgroundTaskDockOpen(false);
          setHudCollapseState((state) => ({ ...state, backgroundTasks: true }));
        }}
        onFocus={(task) => {
          if (task.hotspotId) {
            pendingBackgroundTaskHotspotFocusRef.current = {
              sceneId: task.sourceSceneId,
              hotspotId: task.hotspotId,
            };
            backgroundTaskHotspotFocusHoldUntilRef.current = Date.now() + 2200;
          }
          focusBackgroundTask(task.id);
          if (task.hotspotId && task.sourceSceneId === currentScene.id) {
            const hotspot = sceneHotspots.find((item) => item.id === task.hotspotId);
            if (hotspot) {
              pendingBackgroundTaskHotspotFocusRef.current = null;
              backgroundTaskHotspotFocusHoldUntilRef.current = Date.now() + 2200;
              cueCameraToHotspot(hotspot, "hotspot-focus", {
                priority: "critical",
                speed: 300,
              });
            }
          }
        }}
        onDismiss={(task) => dismissBackgroundTask(task.id)}
      />
    );
  };

  const renderFocusCharacterStatusItem = (
    item: StatusPanelItem,
    index: number,
    characterState?: WorldCharacterState,
  ) => {
    const value = characterState?.statusValues?.[item.id] ?? item.initialValue;
    const tone = getStatusTone(index);

    if (item.type === "number") {
      const percent = getStatusNumberPercent(item, value);
      return (
        <div
          key={item.id}
          data-testid="focus-character-status-item"
          className="min-w-[7rem] flex-1 rounded-md border border-white/10 bg-black/22 px-2.5 py-2"
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-[10px] text-stone-100/52">
              {item.label}
            </span>
            <span className={`shrink-0 text-[11px] font-semibold ${tone.text}`}>
              {formatStatusValue(value)}
              {Number.isFinite(Number(item.max)) ? `/${item.max}` : ""}
            </span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-black/38">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${tone.bar} transition-all duration-500`}
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      );
    }

    return (
      <div
        key={item.id}
        data-testid="focus-character-status-item"
        className="inline-flex min-h-8 max-w-full items-center gap-2 rounded-md border border-white/10 bg-black/22 px-2.5 py-1.5"
      >
        <span className="shrink-0 text-[10px] text-stone-100/48">{item.label}</span>
        <span className="min-w-0 truncate text-[11px] font-medium text-stone-50/82">
          {formatStatusValue(value) || "暂无"}
        </span>
      </div>
    );
  };

  const renderGameplayFunctionLayer = (
    hotspot: SceneHotspot,
    focusVisual: ReturnType<typeof getFocusHotspotVisual>,
  ) => {
    const gameplayFunction = hotspot.gameplayFunction;
    if (!gameplayFunction) return null;
    const isRest = gameplayFunction === "rest";
    const isRuleAction = gameplayFunction === "rule_action";
    const isAuthoredObservation = isRuleAction && Boolean(activeScenario?.dialogueGameplay) && hotspot.entityKind === "clue";
    const title = hotspot.entityName || hotspot.label || getHotspotDisplayLabel(hotspot);
    const ruleEvaluation = isRuleAction
      ? evaluateGameplayRule({
          rule: hotspot.gameplayRule,
          fallbackId: hotspot.id,
          scenario: activeScenario,
          worldState,
          statusValues,
          worldCharacters,
          characterId: hotspot.characterId,
          characterName: hotspot.characterName || hotspot.entityName,
        })
      : null;
    const ruleInputCost = ruleEvaluation?.rule?.costs.find(
      (cost) => cost.kind === "inventory" || cost.kind === "money",
    );
    const ruleOutputEffect = ruleEvaluation?.rule?.effects.find(
      (effect) => effect.operation !== "remove",
    ) || ruleEvaluation?.rule?.effects[0];
    const findRuleInventoryItem = (itemId?: string, itemName?: string) => {
      const nameKey = itemName?.trim().toLowerCase();
      return worldState.inventory.find((item) =>
        Boolean(itemId && (item.id === itemId || item.definitionId === itemId || item.entityId === itemId))
        || Boolean(nameKey && item.name.trim().toLowerCase() === nameKey),
      );
    };
    const findRuleItemEntity = (itemId?: string, itemName?: string) => {
      const nameKey = itemName?.trim().toLowerCase();
      return Object.values(worldState.entities.items).find((item) =>
        Boolean(itemId && (item.id === itemId || item.pickupItemId === itemId))
        || Boolean(nameKey && item.name.trim().toLowerCase() === nameKey),
      );
    };
    const findRuleSceneItem = (itemId?: string, itemName?: string) => {
      const nameKey = itemName?.trim().toLowerCase();
      for (const scene of Object.values(scenesById)) {
        const hotspot = scene.hotspots?.find((entry) =>
          Boolean(itemId && (
            entry.pickupItemId === itemId
            || entry.resourceDefinitionId === itemId
          ))
          || Boolean(nameKey && [entry.pickupItemName, entry.entityName, entry.label]
            .some((name) => name?.trim().toLowerCase() === nameKey)),
        );
        const resource = scene.resourceEcology?.pool.find((entry) =>
          Boolean(itemId && entry.id === itemId)
          || Boolean(nameKey && entry.name.trim().toLowerCase() === nameKey),
        );
        if (hotspot || resource) return { hotspot, resource };
      }
      return null;
    };
    const resolveRuleItemVisual = (itemId?: string, itemName?: string) => {
      const inventoryItem = findRuleInventoryItem(itemId, itemName);
      const entity = findRuleItemEntity(itemId, itemName);
      const sceneItem = findRuleSceneItem(itemId, itemName);
      return {
        name:
          itemName
          || inventoryItem?.name
          || entity?.name
          || sceneItem?.resource?.name
          || sceneItem?.hotspot?.pickupItemName
          || sceneItem?.hotspot?.entityName
          || "物品",
        imageUrl:
          (inventoryItem ? getInventoryItemVisual(inventoryItem) : "")
          || entity?.focusCutoutImageUrl
          || entity?.cutoutImageUrl
          || entity?.focusImageUrl
          || entity?.imageUrl
          || entity?.patchImageUrl
          || sceneItem?.resource?.focusCutoutImageUrl
          || sceneItem?.resource?.focusImageUrl
          || sceneItem?.hotspot?.focusCutoutImageUrl
          || sceneItem?.hotspot?.focusImageUrl
          || sceneItem?.hotspot?.patchImageUrl
          || sceneItem?.hotspot?.compositeImageUrl
          || "",
        quantity: inventoryItem?.quantity || 0,
      };
    };
    const ruleInputItem = ruleInputCost?.kind === "inventory"
      ? resolveRuleItemVisual(ruleInputCost.itemId, ruleInputCost.itemName)
      : null;
    const ruleInputRequired = Math.max(1, Number(ruleInputCost?.amount) || 1);
    const ruleInputCurrent = ruleInputCost?.kind === "money"
      ? worldState.money.amount
      : ruleInputItem?.quantity || 0;
    const ruleInputMet = !ruleInputCost || ruleInputCurrent >= ruleInputRequired;
    const ruleOutputItem = ruleOutputEffect?.kind === "inventory"
      ? resolveRuleItemVisual(ruleOutputEffect.itemId, ruleOutputEffect.itemName)
      : null;
    const ruleInputName = ruleInputCost?.kind === "money"
      ? worldState.money.currencyName
      : ruleInputItem?.name || "满足条件";
    const ruleInputImage = ruleInputCost?.kind === "money"
      ? worldMoneyVisualUrl
      : ruleInputItem?.imageUrl || "";
    const ruleOutputName = ruleOutputEffect?.kind === "money"
      ? worldState.money.currencyName
      : ruleOutputItem?.name || ruleEvaluation?.effects[0] || "行动结果";
    const ruleOutputImage = ruleOutputEffect?.kind === "money"
      ? worldMoneyVisualUrl
      : ruleOutputItem?.imageUrl || "";
    const ruleOutputAmount = ruleOutputEffect?.kind === "money"
      ? `${Math.abs(Number(ruleOutputEffect.amount) || 0)}${worldState.money.currencyName}`
      : ruleOutputEffect?.kind === "inventory"
        ? `x${Math.max(1, Number(ruleOutputEffect.quantity) || 1)}`
        : "";
    const secondaryRuleCosts = ruleEvaluation?.rule?.costs
      .filter((cost) => cost !== ruleInputCost && (WORLD_ENERGY_ENABLED || cost.kind !== "energy"))
      .map((cost) => {
        if (cost.kind === "time") return formatWorldDuration(cost.amount);
        if (cost.kind === "energy") return `${cost.amount}精力`;
        if (cost.kind === "money") return `${cost.amount}${worldState.money.currencyName}`;
        return `${cost.itemName || "物品"} x${cost.amount}`;
      }) || [];
    const additionalRuleEffects = (ruleEvaluation?.effects || []).slice(1);
    const ruleBlockMessage = ruleEvaluation && !ruleEvaluation.available && ruleInputMet
      ? ruleEvaluation.availabilityMessage
      : "";
    const inventoryItems = worldState.inventory.filter((item) => item.quantity > 0);
    const storageItems = (worldState.sharedStorage || []).filter((item) => item.quantity > 0);
    const equippedItemIds = new Set(Object.values(worldState.equipment || {}));
    const closeLayer = () => closeFocusHotspot(hotspot);
    const transferItem = (
      item: WorldInventoryItem,
      direction: "deposit" | "withdraw",
    ) => {
      const result = transferSharedStorageItem(item.id, direction, 1);
      setFunctionalObjectMessage(result.message);
      playUiSound(result.changed ? "select" : "error");
    };
    const renderStorageColumn = (
      label: string,
      items: WorldInventoryItem[],
      direction: "deposit" | "withdraw",
    ) => (
      <section className="wg-functional-storage-column" data-storage-column={direction}>
        <div className="wg-functional-storage-heading">
          <span>{label}</span>
          <strong>{items.reduce((total, item) => total + item.quantity, 0)}</strong>
        </div>
        <div className="wg-functional-storage-list stream-scroll">
          {items.length > 0 ? (
            items.map((item) => {
              const isEquipped = equippedItemIds.has(item.id);
              return (
                <div
                  key={`${direction}:${item.id}`}
                  className="wg-functional-storage-item"
                  data-equipped={isEquipped ? "true" : "false"}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[12px] font-medium text-stone-50/88">
                        {item.name}
                      </span>
                      {isEquipped && (
                        <span className="shrink-0 border border-amber-200/18 bg-amber-300/[0.06] px-1.5 py-0.5 text-[9px] text-amber-100/72">
                          已装备
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <div className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-stone-100/38">
                        {item.description}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-white/54">
                    x{item.quantity}
                  </span>
                  <button
                    type="button"
                    data-testid={`shared-storage-${direction}-${item.id}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      transferItem(item, direction);
                    }}
                    className="wg-functional-transfer-button"
                    title={direction === "deposit" ? `存入 1 个${item.name}` : `取出 1 个${item.name}`}
                    aria-label={direction === "deposit" ? `存入 1 个${item.name}` : `取出 1 个${item.name}`}
                  >
                    {direction === "deposit" ? (
                      <ArrowRight className="h-4 w-4" />
                    ) : (
                      <ArrowLeft className="h-4 w-4" />
                    )}
                  </button>
                </div>
              );
            })
          ) : (
            <div className="flex min-h-28 items-center justify-center px-4 text-center text-[11px] text-white/30">
              暂无物品
            </div>
          )}
        </div>
      </section>
    );

    return (
      <motion.div
        key={hotspot.id}
        data-testid="gameplay-function-layer"
        data-focus-hotspot-id={hotspot.id}
        data-gameplay-function={gameplayFunction}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="wg-focus-layer wg-focus-layer--functional pointer-events-auto absolute inset-0 z-[62] overflow-hidden bg-black/34 text-stone-100 backdrop-blur-[4px]"
        data-focus-visual-kind={focusVisual?.kind || "object"}
        onClick={closeLayer}
      >
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_36%,rgba(255,255,255,0.08),rgba(0,0,0,0.18)_36%,rgba(0,0,0,0.62)_100%)]" />
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.985 }}
          transition={{ duration: 0.2 }}
          className="wg-focus-theatre pointer-events-none absolute inset-0 overflow-hidden"
          data-focus-theatre="true"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="wg-focus-visual-stage wg-focus-visual-stage--object absolute inset-x-4 flex items-center justify-center pointer-events-none sm:inset-x-8">
            {focusVisual?.src ? (
              <img
                src={focusVisual.src}
                alt={focusVisual.label || title}
                className="wg-focus-visual-image--object h-auto w-auto object-contain object-center drop-shadow-[0_34px_52px_rgba(0,0,0,0.72)]"
                draggable={false}
              />
            ) : (
              <div className="flex flex-col items-center gap-3 text-white/42">
                {isRest ? (
                  <Bed className="h-12 w-12" />
                ) : isRuleAction ? (
                  <Zap className="h-12 w-12" />
                ) : (
                  <Package className="h-12 w-12" />
                )}
                <span className="text-[12px]">{title}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="gameplay-function-close"
            onClick={(event) => {
              event.stopPropagation();
              closeLayer();
            }}
            className="pointer-events-auto absolute right-4 top-4 z-[70] inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-black/34 text-white/62 shadow-[0_14px_34px_rgba(0,0,0,0.42)] backdrop-blur-md transition hover:border-border-gold/34 hover:text-border-gold sm:right-6 sm:top-6"
            title="关闭"
            aria-label="关闭"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="wg-focus-avg-panel wg-focus-avg-panel--dialogue wg-gameplay-function-panel pointer-events-auto absolute flex flex-col overflow-hidden text-left">
            <div className="wg-focus-avg-header flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <div className="wg-focus-kind-label mb-1 flex items-center gap-2 text-[9px] font-semibold tracking-[0.18em] text-border-gold/72">
                  {isRest ? (
                    <Bed className="h-3 w-3" />
                  ) : isRuleAction ? (
                    <Zap className="h-3 w-3" />
                  ) : (
                    <Package className="h-3 w-3" />
                  )}
                  <span>
                    {isRest
                      ? "休息"
                      : isRuleAction
                        ? isAuthoredObservation ? "观察" : "兑换"
                        : "共享储物"}
                  </span>
                </div>
                <div className="wg-focus-avg-title truncate text-[17px] font-semibold text-stone-50">
                  {title}
                </div>
              </div>
            </div>

            {isRest ? (
              <div className="wg-focus-avg-body flex min-h-0 flex-1 flex-col justify-between gap-5 overflow-y-auto px-4 py-4 sm:px-5">
                <div className={`grid gap-3 ${WORLD_ENERGY_ENABLED ? "grid-cols-2" : "grid-cols-1"}`}>
                  <div className="wg-functional-stat">
                    <span>当前时间</span>
                    <strong>{worldClock.label}</strong>
                  </div>
                  {WORLD_ENERGY_ENABLED && (
                    <div className="wg-functional-stat">
                      <span>当前精力</span>
                      <strong>{runtimeState.energy}/{runtimeState.maxEnergy}</strong>
                    </div>
                  )}
                </div>
                <div className="wg-functional-rest-result">
                  <Clock3 className="h-5 w-5 text-cyan-100/72" />
                  <div>
                    <div className="text-[13px] font-medium text-stone-50/88">时间 +6 小时</div>
                    {WORLD_ENERGY_ENABLED && (
                      <div className="mt-1 text-[11px] text-stone-100/46">精力恢复至上限</div>
                    )}
                  </div>
                </div>
                {functionalObjectMessage && (
                  <div className="text-[11px] text-stone-100/58" role="status">
                    {functionalObjectMessage}
                  </div>
                )}
                <button
                  type="button"
                  data-testid="rest-function-confirm"
                  disabled={isGenerating}
                  onClick={(event) => {
                    event.stopPropagation();
                    const rested = restAtCurrentScene();
                    if (!rested) {
                      setFunctionalObjectMessage("这个休息物尚未登记为当前区域的休息点。");
                      playUiSound("error");
                      return;
                    }
                    playUiSound("confirm");
                    closeLayer();
                  }}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 border border-border-gold/32 bg-border-gold/12 px-4 text-[13px] font-semibold text-border-gold transition hover:border-border-gold/54 hover:bg-border-gold/18 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Bed className="h-4 w-4" />
                  休息 6 小时
                </button>
              </div>
            ) : isRuleAction && ruleEvaluation ? (
              <div className="wg-focus-avg-body wg-functional-rule-body flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-5">
                {isAuthoredObservation ? <p className="mb-4 text-sm leading-relaxed text-stone-100/80">{hotspot.content}</p> : <section className="wg-functional-exchange" data-testid="rule-effects">
                  <div className="wg-functional-exchange-side" data-side="input">
                    <div className="wg-functional-exchange-image">
                      {ruleInputImage ? (
                        <img src={ruleInputImage} alt={ruleInputName} draggable={false} />
                      ) : ruleInputCost?.kind === "money" ? (
                        <Coins className="h-8 w-8" />
                      ) : (
                        <Package className="h-8 w-8" />
                      )}
                    </div>
                    <strong>{ruleInputName}</strong>
                    <span data-met={ruleInputMet ? "true" : "false"}>
                      {ruleInputCost ? `${ruleInputCurrent}/${ruleInputRequired}` : "已满足"}
                    </span>
                  </div>

                  <ArrowRight className="wg-functional-exchange-arrow" aria-hidden="true" />

                  <div className="wg-functional-exchange-side" data-side="output">
                    <div className="wg-functional-exchange-image">
                      {ruleOutputImage ? (
                        <img src={ruleOutputImage} alt={ruleOutputName} draggable={false} />
                      ) : ruleOutputEffect?.kind === "money" ? (
                        <Coins className="h-8 w-8" />
                      ) : (
                        <Sparkles className="h-8 w-8" />
                      )}
                    </div>
                    <strong>
                      {ruleOutputEffect?.kind === "money" ? ruleOutputAmount : ruleOutputName}
                    </strong>
                    {ruleOutputEffect?.kind !== "money" && ruleOutputAmount && (
                      <span>{ruleOutputAmount}</span>
                    )}
                  </div>
                </section>}

                <section className="wg-functional-exchange-meta" data-testid="rule-costs">
                  {secondaryRuleCosts.length > 0 && (
                    <span>{secondaryRuleCosts.join(" · ")}</span>
                  )}
                  {ruleEvaluation.rule?.repeat.mode !== "unlimited" && (
                    <span data-testid="rule-repeat">{ruleEvaluation.repeatLabel}</span>
                  )}
                </section>

                {(functionalObjectMessage || ruleBlockMessage || additionalRuleEffects.length > 0) && (
                  <div
                    className="wg-functional-exchange-message"
                    data-tone={functionalObjectMessage ? "result" : ruleBlockMessage ? "blocked" : "info"}
                    data-testid="rule-action-message"
                    role="status"
                  >
                    {functionalObjectMessage
                      || ruleBlockMessage
                      || additionalRuleEffects.join(" · ")}
                  </div>
                )}
                <button
                  type="button"
                  data-testid="rule-action-confirm"
                  disabled={isGenerating || !ruleEvaluation.available}
                  onClick={(event) => {
                    event.stopPropagation();
                    const result = performGameplayRuleAction(hotspot);
                    setFunctionalObjectMessage(result.message);
                    playUiSound(result.changed ? "confirm" : "error");
                  }}
                  className="mt-3 inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 border border-border-gold/32 bg-border-gold/12 px-4 text-[13px] font-semibold text-border-gold transition hover:border-border-gold/54 hover:bg-border-gold/18 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/[0.03] disabled:text-white/32"
                >
                  <Zap className="h-4 w-4" />
                  {!ruleEvaluation.available
                    ? isAuthoredObservation ? ruleEvaluation.availabilityMessage : ruleInputMet ? "条件未满足" : "材料不足"
                    : ruleInputCost && ruleOutputEffect
                      ? "兑换"
                      : ruleEvaluation.rule?.actionLabel || "确认"}
                </button>
              </div>
            ) : (
              <div className="wg-focus-avg-body flex min-h-0 flex-1 flex-col px-3 py-3 sm:px-4">
                <div className="wg-functional-storage-grid min-h-0 flex-1">
                  {renderStorageColumn("背包", inventoryItems, "deposit")}
                  {renderStorageColumn("共享存储", storageItems, "withdraw")}
                </div>
                <div
                  className="mt-2 min-h-6 border-t border-white/8 pt-2 text-[11px] text-stone-100/58"
                  role="status"
                  data-testid="shared-storage-message"
                >
                  {functionalObjectMessage || "每次转移 1 个物品"}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    );
  };

  const allowHelp = !creatorPreviewSession && !isCreatorMode && !manualOpen && !settingsOpen &&
    !topMenuOpen && !logOpen && !quickCreatorOpen && !worldPanelOpen && !sceneTransitionCue &&
    !sceneLightingPopoverOpen && !characterCapacityPreviewSample && !followHudHidden;
  const renderFocusInteractionLayer = () => {
    const hotspot = focusHotspot;
    if (!hotspot || regionSelectMode) return null;
    const isDialogue = hotspot.type === "dialogue";
    const canStartStageInteraction = canHotspotStartStageInteraction(hotspot);
    const isCharacterFocus = isFocusVisualCharacterTarget(hotspot);
    const dialoguePages = isDialogue ? buildDialoguePages(hotspot.dialogueHistory || []) : [];
    const dialoguePageIndex = dialoguePages.length
      ? Math.min(
          dialoguePages.length - 1,
          Math.max(0, dialoguePageByHotspot[hotspot.id] ?? dialoguePages.length - 1),
        )
      : 0;
    const dialoguePage = dialoguePages[dialoguePageIndex] || null;
    const focusVisual = getFocusHotspotVisual(hotspot, dialoguePage);
    if (hotspot.gameplayFunction) {
      return renderGameplayFunctionLayer(hotspot, focusVisual);
    }
    const isSceneEventFocus = Boolean(sceneEventPerformance && activeSceneEventBeat);
    const sceneEventVisibleBeats =
      sceneEventPerformance?.beats.slice(0, sceneEventBeatIndex + 1) || [];
    const sceneEventParticipants = sceneEventPerformance?.participants || [];
    const sceneEventPriorDialogueHistory = sceneEventPerformance?.priorDialogueHistory || [];
    const sceneEventHistoryCharacterName =
      sceneEventParticipants.find((participant) => participant.kind === "character")?.name ||
      hotspot.characterName ||
      hotspot.entityName ||
      hotspot.label;
    const getSceneEventHistoryDisplayText = (turn: DialogueTurn) => {
      if (turn.displayText) return turn.displayText;
      if (turn.role !== "player") return turn.text;
      const playerInputMarker = "玩家输入：";
      const markerIndex = turn.text.lastIndexOf(playerInputMarker);
      return markerIndex >= 0
        ? turn.text.slice(markerIndex + playerInputMarker.length).trim()
        : turn.text;
    };
    const sceneEventAnchorParticipantId =
      sceneEventPerformance?.hotspotId
        ? sceneEventParticipants.find(
            (participant) => participant.hotspotId === sceneEventPerformance.hotspotId,
          )?.id
        : sceneEventParticipants[0]?.id;
    const sceneEventIntroducedParticipantIds = new Set<string>();
    if (sceneEventAnchorParticipantId) sceneEventIntroducedParticipantIds.add(sceneEventAnchorParticipantId);
    sceneEventVisibleBeats.forEach((beat) => {
      if (beat.speakerId) sceneEventIntroducedParticipantIds.add(beat.speakerId);
      if (beat.actorId) sceneEventIntroducedParticipantIds.add(beat.actorId);
      (beat.stageDirections || []).forEach((direction) => {
        if (
          direction.participantId &&
          direction.state !== "hidden" &&
          direction.state !== "exited"
        ) {
          sceneEventIntroducedParticipantIds.add(direction.participantId);
        }
      });
    });
    const sceneEventStageParticipants = sceneEventParticipants.filter((participant) => {
      // 人物一律由场上那张立绘来画（见下面 renderDialogueStage），这里只画物品，不画第二张人。
      if (participant.kind === "character") return false;
      const state = getSceneEventParticipantState(activeSceneEventBeat, participant);
      if (state === "hidden" || state === "exited") return false;
      const visual = isSceneEventFocus
        ? resolveSceneEventParticipantVisual(participant, activeSceneEventBeat)
        : null;
      return Boolean(visual?.src || participant.visualUrl || participant.kind === "character" || participant.kind === "object");
    });
    const isSceneEventLastBeat =
      Boolean(sceneEventPerformance) &&
      sceneEventBeatIndex >= (sceneEventPerformance?.beats.length || 1) - 1;
    const isSceneEventSettled = Boolean(sceneEventPerformance?.settled);
    const canSubmitSceneEventReply =
      Boolean(isSceneEventFocus && sceneEventPerformance && !isSceneEventSettled && !sceneEventGenerating);
    const isSceneEventBeatStreaming =
      Boolean(activeSceneEventBeat) &&
      sceneEventRevealedTextLength < (activeSceneEventBeat?.text.length || 0);
    const isSceneEventComicLayout =
      isSceneEventFocus && focusPanelSettings.eventLayout === "comic";
    const activeSceneEventActor = activeSceneEventBeat
      ? sceneEventParticipants.find(
          (participant) =>
            participant.id === activeSceneEventBeat.speakerId ||
            participant.id === activeSceneEventBeat.actorId,
        ) || null
      : null;
    const activeSceneEventActorSlot =
      activeSceneEventBeat && activeSceneEventActor
        ? getSceneEventParticipantSlot(activeSceneEventBeat, activeSceneEventActor)
        : "center";
    const sceneEventVisibleCharacterSlots = new Set<SceneEventParticipant["stageSlot"]>();
    sceneEventStageParticipants.forEach((participant) => {
      if (participant.kind !== "character") return;
      const state = getSceneEventParticipantState(activeSceneEventBeat, participant);
      if (state === "hidden" || state === "exited") return;
      sceneEventVisibleCharacterSlots.add(getSceneEventParticipantSlot(activeSceneEventBeat, participant));
    });
    const sceneEventHasVisibleCharacters = sceneEventVisibleCharacterSlots.size > 0;
    const sceneEventObjectStageIndexes = new globalThis.Map<string, number>();
    let sceneEventObjectStageIndex = 0;
    sceneEventStageParticipants.forEach((participant) => {
      if (participant.kind !== "object") return;
      sceneEventObjectStageIndexes.set(participant.id, sceneEventObjectStageIndex);
      sceneEventObjectStageIndex += 1;
    });
    const activeSceneEventActorDistance =
      activeSceneEventBeat && activeSceneEventActor
        ? getSceneEventParticipantDistance(activeSceneEventBeat, activeSceneEventActor)
        : "medium";
    const activeSceneEventText = activeSceneEventBeat
      ? activeSceneEventBeat.text.slice(
          0,
          Math.min(sceneEventRevealedTextLength, activeSceneEventBeat.text.length),
        )
      : "";
    const activeSceneEventBubbleKind =
      !activeSceneEventActor ||
      activeSceneEventBeat?.kind === "narration" ||
      activeSceneEventBeat?.kind === "ensemble"
        ? "narration"
        : activeSceneEventBeat?.kind === "action"
          ? "action"
          : "speech";
    const activeSceneEventBubbleActorIsObject =
      Boolean(activeSceneEventActor && activeSceneEventActor.kind === "object");
    const activeSceneEventBubbleSlot =
      activeSceneEventBubbleKind === "narration" || activeSceneEventBubbleActorIsObject
        ? "bottom"
        : activeSceneEventActorDistance === "near" || activeSceneEventActorDistance === "close"
          ? activeSceneEventActorSlot === "left"
            ? "right"
            : activeSceneEventActorSlot === "right"
              ? "left"
              : "bottom"
          : activeSceneEventActorSlot;
    const selectableSceneEventParticipants = sceneEventParticipants.filter(
      (participant) =>
        (participant.kind === "character" || participant.kind === "object") &&
        sceneEventIntroducedParticipantIds.has(participant.id) &&
        getSceneEventParticipantState(activeSceneEventBeat, participant) !== "exited",
    );
    const allStageCharactersDeparted =
      isSceneEventFocus &&
      sceneEventParticipants.some((participant) => participant.kind === "character") &&
      selectableSceneEventParticipants.filter((participant) => participant.kind === "character").length === 0;
    const sceneEventCharacterParticipants = sceneEventParticipants.filter(
      (participant) =>
        participant.kind === "character" &&
        sceneEventIntroducedParticipantIds.has(participant.id),
    );
    const selectableCharacterParticipants = selectableSceneEventParticipants.filter(
      (participant) => participant.kind === "character",
    );
    const isGroupAddresseeSelected = Boolean(
      isSceneEventFocus &&
        selectableCharacterParticipants.length > 1 &&
        sceneEventSelectedParticipantId === GROUP_ADDRESSEE_ID,
    );
    const sceneEventSelectedParticipant =
      isSceneEventFocus
        ? isGroupAddresseeSelected
          ? (activeSceneEventActor?.kind === "character" &&
            selectableCharacterParticipants.some((p) => p.id === activeSceneEventActor.id)
              ? activeSceneEventActor
              : null) ||
            selectableCharacterParticipants[0] ||
            selectableSceneEventParticipants[0] ||
            null
          : selectableSceneEventParticipants.find(
              (participant) => participant.id === sceneEventSelectedParticipantId,
            ) ||
            (activeSceneEventActor?.kind === "character" &&
            selectableCharacterParticipants.some((p) => p.id === activeSceneEventActor.id)
              ? activeSceneEventActor
              : null) ||
            selectableCharacterParticipants[0] ||
            selectableSceneEventParticipants[0] ||
            sceneEventCharacterParticipants[0] ||
            sceneEventParticipants[0] ||
            null
        : null;
    const sceneEventPortraitParticipant =
      isSceneEventFocus
        ? sceneEventSelectedParticipant?.kind === "character"
          ? sceneEventSelectedParticipant
          : activeSceneEventActor?.kind === "character"
            ? activeSceneEventActor
            : sceneEventCharacterParticipants[0] || null
        : null;
    const sceneEventActiveHotspot =
      isSceneEventFocus && sceneEventPortraitParticipant
        ? findHotspotForSceneEventParticipant(sceneEventPortraitParticipant) ||
          createSceneEventFallbackHotspot(sceneEventPortraitParticipant)
        : undefined;
    const sceneEventActiveCharacterHotspot =
      sceneEventActiveHotspot && isFocusVisualCharacterTarget(sceneEventActiveHotspot)
        ? sceneEventActiveHotspot
        : undefined;
    const focusCharacterProfile =
      isSceneEventFocus && sceneEventActiveCharacterHotspot
        ? findScenarioCharacterProfileForHotspot(activeScenario, sceneEventActiveCharacterHotspot)
        : isCharacterFocus
          ? findScenarioCharacterProfileForHotspot(activeScenario, hotspot)
          : undefined;
    const focusCharacterEntry =
      isSceneEventFocus && sceneEventActiveCharacterHotspot
        ? findWorldCharacterEntryForHotspot(sceneEventActiveCharacterHotspot, worldCharacters)
        : isCharacterFocus
          ? findWorldCharacterEntryForHotspot(hotspot, worldCharacters)
          : null;
    const focusCharacterId = focusCharacterEntry?.[0] || sceneEventPortraitParticipant?.characterId || null;
    const focusCharacterState = focusCharacterEntry?.[1];
    const portraitLibraryHotspot = sceneEventActiveCharacterHotspot || hotspot;
    const sceneEventCharacterFocusVisual =
      isSceneEventFocus && sceneEventPortraitParticipant
        ? (() => {
            const participantVisual = resolveSceneEventParticipantVisual(
              sceneEventPortraitParticipant,
              activeSceneEventBeat,
            );
            if (participantVisual.src) {
              return {
                src: participantVisual.src,
                label: participantVisual.label || sceneEventPortraitParticipant.name,
                badge: "舞台",
                kind: "character" as const,
                displayMode: "dialogue-portrait" as const,
                isCutout: true,
              };
            }
            return sceneEventActiveCharacterHotspot
              ? getFocusHotspotVisual(sceneEventActiveCharacterHotspot, null)
              : null;
          })()
        : null;
    const missingFocusCharacterVisual = Boolean(
      focusCharacterId &&
        (isSceneEventFocus
          ? !sceneEventCharacterFocusVisual?.src
          : isCharacterFocus && !focusVisual?.src),
    );
    const focusPortraitProfile = isCharacterFocus || sceneEventActiveCharacterHotspot
      ? getRuntimeCharacterProfileForHotspot({
          profile: focusCharacterProfile,
          hotspot: portraitLibraryHotspot,
          worldCharacter: focusCharacterState,
          focusVisual: sceneEventCharacterFocusVisual || focusVisual,
          worldExtensions,
        })
      : undefined;
    const focusPortraitCharacterKey = isCharacterFocus || sceneEventActiveCharacterHotspot
      ? getPortraitLibraryCharacterKey(focusPortraitProfile, portraitLibraryHotspot, worldCharacters)
      : "";
    const focusPersonalStage = focusCharacterState
      ? getPortraitStageSettingsForCharacterFromRecord(
          worldExtensions.portraitStageSettingsByCharacterKey,
          focusCharacterState,
        )
      : normalizePortraitStageSettings(
          worldExtensions.portraitStageSettingsByCharacterKey?.[focusPortraitCharacterKey],
        );
    // 方案 A · 暗幕舞台：紧凑模式贴右边缘通顶通底，无悬浮大圆角黑盒。
    const dialogueDockedStyle = isDialogue
      ? useCompactRightDock
        ? ({
            left: "auto",
            right: 0,
            top: 0,
            bottom: 0,
            width: `${dialogueDrawerTargetWidth}px`,
            height: "auto",
            margin: 0,
          } as CSSProperties)
        : ({
            left: `${dialogueDockRect ? dialogueDockRect.left : streamPanelLayout.x}px`,
            top: `${dialogueDockRect ? dialogueDockRect.top : streamPanelLayout.y}px`,
            width: `${dialogueDockRect ? dialogueDockRect.width : streamPanelLayout.width}px`,
            height: `${dialogueDockRect ? dialogueDockRect.height : streamPanelLayout.height}px`,
            right: "auto",
            bottom: "auto",
            margin: 0,
          } as CSSProperties)
      : undefined;
    // 点人说话也走演出这一套，但对玩家来说就是「对话」；只有真正的场景事件才叫「事件演出」。
    const isPlainDialoguePerformance = sceneEventPerformance?.source === "dialogue";
    const plainDialogueCharacterNames = (sceneEventPerformance?.participants || [])
      .filter((participant) => participant.kind === "character")
      .map((participant) => participant.name);
    const focusTitle = isSceneEventFocus
      ? sceneEventPerformance?.liveEventTitle
        ? sceneEventPerformance.liveEventTitle
        : isPlainDialoguePerformance
          ? plainDialogueCharacterNames.length > 1
            ? plainDialogueCharacterNames.join(" · ")
            : `和${plainDialogueCharacterNames[0] || "她"}说话`
          : sceneEventPerformance?.title || "事件演出"
      : getHotspotDisplayLabel(hotspot);
    const kindLabel = isSceneEventFocus
      ? isPlainDialoguePerformance ? "对话" : "事件演出"
      : getFocusHotspotKindLabel(hotspot);
    const bodyText =
      isDialogue
        ? dialoguePage?.characterText || hotspot.content?.trim() || "......"
        : hotspot.content?.trim() || hotspot.generationMessage?.trim() || "......";
    const playerText = isDialogue && !isSceneEventFocus ? dialoguePage?.playerText : "";
    const hasPatchToggle = hotspot.type === "visual_patch" && Boolean(hotspot.patchImageUrl);
    const canBreachFocus =
      breachEnabled &&
      !isCharacterFocus &&
      !sceneEventActiveCharacterHotspot &&
      hotspot.type !== "entrance" &&
      hotspot.type !== "return";
    const focusVisualKind = focusVisual?.kind || getFocusVisualKindForHotspot(hotspot, isCharacterFocus);
    const focusDisplayMode = normalizeFocusDisplayMode(
      focusVisual?.displayMode || hotspot.focusDisplayMode,
      focusVisualKind,
    );
    const isCharacterVisual = focusVisualKind === "character";
    const focusStageCharacterKey = focusCharacterState
      ? getPortraitStageSettingsCharacterKey(focusCharacterState)
      : focusPortraitCharacterKey;
    const canAdjustFocusCharacterStage = Boolean(isCharacterFocus || sceneEventPortraitParticipant);
    const focusPortraitStageSettings = withPortraitGroup(focusPersonalStage, focusPanelSettings.portraitGroup);
    const focusVisualStageStyle =
      !isSceneEventFocus && isCharacterVisual
        ? ({
            "--wg-focus-character-scale": focusPortraitStageSettings.scale,
            "--wg-focus-character-height-scale": getPortraitStageHeightScale(
              focusPortraitStageSettings.heightCm,
            ),
            "--wg-focus-character-fit-scale": getPortraitStageFitScale(
              focusPortraitStageSettings,
            ),
            "--wg-focus-character-offset-x": `${focusPortraitStageSettings.offsetX}%`,
            "--wg-focus-character-offset-y": `${focusPortraitStageSettings.offsetY}%`,
          } as CSSProperties)
        : undefined;
    const focusVisualGenerating = hotspot.focusVisualStatus === "generating";
    const visualStageClass = isCharacterVisual
      ? focusVisualGenerating
        ? "bottom-[calc(34dvh+2rem)] top-[4dvh] items-end justify-center"
        : "bottom-[calc(24dvh+1.5rem)] top-[4dvh] items-end justify-center"
      : "bottom-[calc(54dvh+1.25rem)] top-[6dvh] items-center justify-center";
    const visualImageClass = isCharacterVisual
      ? "wg-focus-visual-image--character max-h-[92dvh] max-w-[min(92vw,780px)] sm:max-w-[min(58vw,860px)]"
      : focusDisplayMode === "readable-panel"
        ? "wg-focus-visual-image--readable max-h-[34dvh] max-w-[min(76vw,720px)] sm:max-w-[min(54vw,760px)]"
        : "wg-focus-visual-image--object max-h-[32dvh] max-w-[min(66vw,560px)] sm:max-w-[min(44vw,580px)]";
    const pickupAvailability = getHotspotPickupAvailability(hotspot);
    const showPickupState = shouldShowHotspotPickupState(hotspot);
    const showPickupButton = pickupAvailability.mode !== "none";
    const pickupStatusLabel =
      pickupAvailability.mode === "allowed"
        ? "可拾取"
        : pickupAvailability.mode === "requires_condition"
          ? "可能可获得"
          : "固定/不可取";
    const pickupButtonLabel =
      pickupAvailability.mode === "allowed" ? "拾取" : "需先满足条件";
    const pickupReason =
      pickupAvailability.mode === "allowed"
        ? `可以直接放入背包：${pickupAvailability.itemName}`
        : pickupAvailability.mode === "requires_condition"
          ? `满足条件后可能获得：${pickupAvailability.itemName}。${pickupAvailability.blockedReason || ""}`
          : pickupAvailability.blockedReason;
    const handlePickupClick = (event: MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      if (!pickupAvailability.canPickup) return;
      const picked = pickUpHotspot(currentScene.id, hotspot.id, hotspot);
      if (picked) {
        setFocusHotspotId(null);
        setWorldPanelOpen("inventory");
        setFocusedInventoryItemId(hotspot.pickupItemId || `picked_${hotspot.id}`);
      }
    };
    const renderPickupControls = (className = "mt-4 flex flex-wrap items-center gap-2") => (
      <div className={className}>
        <span
          className={`inline-flex h-8 items-center rounded-md border px-2.5 text-[11px] font-medium ${
            pickupAvailability.mode === "allowed"
              ? "border-border-gold/30 bg-border-gold/10 text-border-gold"
              : pickupAvailability.mode === "requires_condition"
                ? "border-amber-200/22 bg-amber-300/[0.07] text-amber-100/80"
                : "border-white/10 bg-white/[0.035] text-white/42"
          }`}
        >
          {pickupStatusLabel}
        </span>
        {showPickupButton && (
          <button
            type="button"
            data-testid="pickup-hotspot-button"
            onClick={handlePickupClick}
            disabled={!pickupAvailability.canPickup}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-border-gold/30 bg-border-gold/12 px-3 text-[12px] font-medium text-border-gold transition hover:border-border-gold/55 hover:bg-border-gold/18 disabled:border-white/10 disabled:bg-white/[0.03] disabled:text-white/34"
            title={pickupAvailability.canPickup ? "拾取到背包" : pickupAvailability.blockedReason}
          >
            <Package className="h-4 w-4" />
            <span>{pickupButtonLabel}</span>
          </button>
        )}
        {pickupReason && (
          <span className="min-w-0 text-[11px] text-stone-100/42">
            {pickupReason}
          </span>
        )}
      </div>
    );
    const selectedInventoryIds = selectedInventoryByHotspot[hotspot.id] || [];
    const selectedInventoryQuantities = selectedInventoryQuantityByHotspot[hotspot.id] || {};
    const moneySelected =
      selectedInventoryIds.includes(WORLD_MONEY_ITEM_ID) && worldState.money.amount > 0;
    const moneyName = getWorldMoneyName(worldState);
    const selectedMoneyQuantity = Math.min(
      worldState.money.amount,
      Math.max(1, Math.floor(Number(selectedInventoryQuantities[WORLD_MONEY_ITEM_ID]) || 1)),
    );
    const selectedInventoryItems = selectedInventoryIds
      .map((id) => worldState.inventory.find((item) => item.id === id))
      .filter((item): item is WorldInventoryItem => Boolean(item && item.quantity > 0));
    const availableInventoryItems = worldState.inventory
      .filter((item) => item.quantity > 0)
      .slice(0, 12);
    const selectedInventoryNames = [
      ...selectedInventoryItems.map((item) => {
        const quantity = Math.min(
          item.quantity,
          Math.max(1, Math.floor(Number(selectedInventoryQuantities[item.id]) || 1)),
        );
        return quantity > 1 ? `${item.name} x${quantity}` : item.name;
      }),
      moneySelected ? `${moneyName} x${selectedMoneyQuantity}` : "",
    ].filter(Boolean).join("、");
    const focusCharacterFacts = [
      focusCharacterState?.relationship
        ? { label: "关系", value: focusCharacterState.relationship }
        : null,
      focusCharacterState?.currentStateLabel
        ? {
            label: "状态",
            value: normalizeWorldCharacterStateLabel(
              focusCharacterState.currentStateLabel,
              focusCharacterState.name,
            ),
          }
        : null,
      focusCharacterState?.companion
        ? { label: "同行", value: "是" }
        : null,
    ].filter((entry): entry is { label: string; value: string } => Boolean(entry?.value));
    const focusCharacterQuestKeys = new Set(
      [
        focusCharacterId,
        focusCharacterState?.id,
        focusCharacterState?.profileId,
        focusCharacterProfile?.id,
        hotspot.characterId,
      ].filter((value): value is string => Boolean(value)),
    );
    const pendingQuestMatchesFocus = Boolean(
      PLAY_EXTRAS_ENABLED &&
      pendingQuestOffer &&
      (!pendingQuestOffer.context?.sceneId || pendingQuestOffer.context.sceneId === currentScene.id) &&
      (
        isSceneEventFocus ||
        pendingQuestOffer.context?.characterId &&
          focusCharacterQuestKeys.has(pendingQuestOffer.context.characterId) ||
        (pendingQuestOffer.update.relatedCharacterIds || []).some((id) =>
          focusCharacterQuestKeys.has(id),
        )
      ),
    );
    const pendingQuestEvaluation = pendingQuestMatchesFocus && pendingQuestOffer?.update.settlementRule
      ? evaluateGameplayRule({
          rule: pendingQuestOffer.update.settlementRule,
          fallbackId: `quest:${pendingQuestOffer.update.id || pendingQuestOffer.update.title || "offered"}`,
          scenario: activeScenario,
          worldState: applyWorldUpdates(
            worldState,
            [pendingQuestOffer.update],
            pendingQuestOffer.context,
          ),
          statusValues,
          worldCharacters,
          characterId:
            pendingQuestOffer.context?.characterId ||
            pendingQuestOffer.update.relatedCharacterIds?.[0],
          characterName: pendingQuestOffer.context?.characterName,
        })
      : null;
    const pendingQuestRequirements = pendingQuestEvaluation?.requirements.length
      ? pendingQuestEvaluation.requirements.map((item) => item.label)
      : pendingQuestOffer?.update.requirements || [];
    const pendingQuestEffects = pendingQuestEvaluation?.effects.length
      ? pendingQuestEvaluation.effects
      : pendingQuestOffer?.update.rewards || [];
    const pendingQuestDeadline = pendingQuestOffer?.update.timeLimitMinutes
      ? `接受后限时 ${formatWorldDuration(pendingQuestOffer.update.timeLimitMinutes)}`
      : pendingQuestOffer?.update.deadlineMinutes && pendingQuestOffer.update.questKind !== "main"
        ? `剩余 ${formatWorldDuration(Math.max(0, pendingQuestOffer.update.deadlineMinutes - runtimeState.totalMinutes))}`
        : "";
    const focusQuestSettlements = isCharacterFocus
      ? worldState.quests
          .filter((quest) =>
            quest.status === "active" &&
            Boolean(quest.settlementRule) &&
            (quest.relatedCharacterIds || []).some((id) => focusCharacterQuestKeys.has(id))
          )
          .slice(0, 4)
          .map((quest) => {
            const ruleHotspot: SceneHotspot = {
              id: `quest:${quest.id}`,
              type: "dialogue",
              label: quest.title,
              x: hotspot.x,
              y: hotspot.y,
              createdAt: quest.updatedAt,
              gameplayFunction: "rule_action",
              gameplayRule: quest.settlementRule,
              characterId: focusCharacterId || hotspot.characterId,
              characterName: focusCharacterState?.name || hotspot.characterName,
            };
            return {
              quest,
              ruleHotspot,
              evaluation: evaluateGameplayRule({
                rule: quest.settlementRule,
                fallbackId: ruleHotspot.id,
                scenario: activeScenario,
                worldState,
                statusValues,
                worldCharacters,
                characterId: ruleHotspot.characterId,
                characterName: ruleHotspot.characterName,
              }),
            };
          })
      : [];
    const canPromoteFocusCharacter = isPromotableWorldCharacter(focusCharacterId);
    const showFocusCharacterStatus =
      Boolean(isCharacterFocus || sceneEventActiveCharacterHotspot) &&
      (characterStatusItems.length > 0 || focusCharacterFacts.length > 0 || canPromoteFocusCharacter);

    const selectedSceneEventTargetName =
      isSceneEventFocus && sceneEventSelectedParticipant
        ? sceneEventSelectedParticipant.name
        : focusTitle;
    const selectedSceneEventTargetKindLabel =
      isSceneEventFocus && sceneEventSelectedParticipant
        ? getSceneEventParticipantVisualLabel(sceneEventSelectedParticipant)
        : "";
    const selectedSceneEventInventoryHint =
      isSceneEventFocus && sceneEventSelectedParticipant
        ? sceneEventSelectedParticipant.kind === "character"
          ? `当前目标是人物：${sceneEventSelectedParticipant.name}。选中的道具/金钱会随下一句回应一起交给系统判断，可以送给他、给他看、交易，或拿来影响他。`
          : `当前目标是物品：${sceneEventSelectedParticipant.name}。选中的道具/金钱会被理解为对这个物品进行使用、投入、检查或改造；它不会被当成会说话的人。`
        : "";
    const selectedSceneEventTargetHint =
      isSceneEventFocus && sceneEventSelectedParticipant
        ? sceneEventSelectedParticipant.kind === "character"
          ? `当前查看/交互对象：${sceneEventSelectedParticipant.name}`
          : `当前关注对象：${sceneEventSelectedParticipant.name}`
        : "";
    const selectedSceneEventReplyHint =
      isGroupAddresseeSelected
        ? "对大家说"
        : isSceneEventFocus && sceneEventSelectedParticipant
          ? sceneEventSelectedParticipant.kind === "character"
            ? isPlainDialoguePerformance
              ? `对 ${sceneEventSelectedParticipant.name} 说`
              : `默认对 ${sceneEventSelectedParticipant.name} 回应`
            : `默认对 ${sceneEventSelectedParticipant.name} 互动`
          : "回应当前事件";
    const resolveParticipantAvatarUrl = (
      participant: SceneEventParticipant | null | undefined,
      beat?: SceneEventBeat | null,
    ) => {
      if (!participant) return "";
      const visual = resolveSceneEventParticipantVisual(participant, beat || activeSceneEventBeat);
      if (visual?.src) return visual.src;
      if (participant.visualUrl) return participant.visualUrl;
      const wc =
        (participant.characterId && worldCharacters[participant.characterId]) ||
        Object.values(worldCharacters).find((candidate) => candidate.name === participant.name);
      return wc ? getFollowPortrait(wc)?.src || "" : "";
    };
    const renderSceneEventParticipantSelector = (compact = false) => {
      if (!isSceneEventFocus || selectableSceneEventParticipants.length <= 1) return null;
      return (
        <div
          className={`wg-addressee-dock ${compact ? "mb-2" : ""}`}
          data-testid="scene-event-participant-selector"
        >
          <span className="mr-0.5 shrink-0 text-[11px] text-[#d6cec0]/48">
            {isPlainDialoguePerformance ? "对谁说" : "舞台目标"}
          </span>
          {selectableSceneEventParticipants.map((participant) => {
            const state = getSceneEventParticipantState(activeSceneEventBeat, participant);
            const active = state === "active";
            const hidden = state === "hidden" || state === "exited";
            const selected = sceneEventSelectedParticipant?.id === participant.id;
            const avatarUrl =
              participant.kind === "character" ? resolveParticipantAvatarUrl(participant) : "";
            const isFollowerChip = Boolean(
              participant.characterId &&
                followingCharacters.some((c) => c.id === participant.characterId),
            );
            const isArrivedChip = Boolean(
              participant.characterId &&
                dialogueArrivedCharacterIds.includes(participant.characterId),
            );
            const roleHint = isArrivedChip ? "刚到" : isFollowerChip ? "同行" : "";
            return (
              <button
                key={participant.id}
                type="button"
                data-testid="scene-event-participant-select"
                data-participant-id={participant.id}
                data-participant-kind={participant.kind}
                data-stage-state={state}
                data-selected={selected ? "true" : "false"}
                onClick={(event) => {
                  event.stopPropagation();
                  playUiSound("select");
                  setFocusedInventoryItemId(null);
                  selectAddresseeManually(participant.id);
                }}
                className={`wg-addressee-chip ${hidden ? "opacity-45" : ""}`}
                title={`切换对话对象：${participant.name}${roleHint ? `（${roleHint}）` : ""}`}
              >
                <span className="wg-addressee-chip-ava">
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" />
                  ) : participant.kind === "character" ? (
                    <UserRound className="h-3 w-3 text-[#e8c77a]/75" />
                  ) : (
                    <Package className="h-3 w-3 text-white/60" />
                  )}
                </span>
                <span className="max-w-[7.5rem] truncate">{participant.name}</span>
                {roleHint && (
                  <span className="rounded bg-border-gold/16 px-1 py-0.5 text-[9px] leading-none text-[#e8c77a]/90">
                    {roleHint}
                  </span>
                )}
                {active && <span className="wg-addressee-chip-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      );
    };
    const renderSceneEventCharacterStatusSelector = () => {
      if (!isSceneEventFocus || sceneEventCharacterParticipants.length <= 1) return null;
      const selectedCharacterId = sceneEventPortraitParticipant?.id || "";
      return (
        <div
          className="mb-3 flex flex-wrap items-center gap-2 text-[10px]"
          data-testid="scene-event-character-status-selector"
        >
          <span className="shrink-0 text-stone-100/38">查看角色</span>
          {sceneEventCharacterParticipants.map((participant) => {
            const selected = selectedCharacterId === participant.id;
            const state = getSceneEventParticipantState(activeSceneEventBeat, participant);
            return (
              <button
                key={participant.id}
                type="button"
                data-testid="scene-event-character-status-select"
                data-participant-id={participant.id}
                data-stage-state={state}
                data-selected={selected ? "true" : "false"}
                onClick={(event) => {
                  event.stopPropagation();
                  playUiSound("select");
                  setFocusedInventoryItemId(null);
                  selectAddresseeManually(participant.id);
                }}
                className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 transition ${
                  selected
                    ? "border-border-gold/55 bg-border-gold/16 text-border-gold"
                    : "border-white/10 bg-white/[0.035] text-white/58 hover:text-white/82"
                }`}
                title={`查看角色状态：${participant.name}`}
              >
                <UserRound className="h-3 w-3 shrink-0" />
                <span className="max-w-[8rem] truncate">{participant.name}</span>
                <span className="shrink-0 font-mono text-[9px] opacity-70">
                  {state === "active" ? "演出" : state === "dimmed" ? "同场" : "状态"}
                </span>
              </button>
            );
          })}
        </div>
      );
    };

    return (
      <motion.div
        key={hotspot.id}
        data-testid="focus-interaction-layer"
        data-focus-hotspot-id={hotspot.id}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className={`wg-focus-layer absolute inset-0 z-[62] overflow-hidden text-stone-100 ${
          isDialogue || isCharacterVisual ? "pointer-events-none bg-transparent" : "pointer-events-auto bg-black/34 backdrop-blur-[4px]"
        }`}
        data-selecting-photo={selectingPhoto || undefined}
        data-focus-visual-kind={focusVisualKind}
        data-focus-display-mode={focusDisplayMode}
        data-scene-event-generating={sceneEventGenerating ? "true" : "false"}
        onClick={() => {
          if (sceneEventGenerating) return;
          if (isSceneEventFocus) return;
          closeFocusHotspot(hotspot);
        }}
      >
        {allowHelp && !sceneMapOpen && !dailyModalState.open && !selectingPhoto && isDialogue &&
          !dialogueOverflowOpen && isSceneEventFocus && !isSceneEventSettled && selectableCharacterParticipants.length > 0 && (
            <PlayHint id={selectableCharacterParticipants.length > 1 ? "group" : "talk"} textReady={canAutoPlan} />
          )}
        {!(isDialogue || isCharacterVisual) && (
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_36%,rgba(255,255,255,0.08),rgba(0,0,0,0.18)_36%,rgba(0,0,0,0.62)_100%)]" />
        )}
        <motion.div
          ref={focusTheatreRef}
          initial={{ opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.985 }}
          transition={{ duration: 0.2 }}
          style={focusPanelStyle}
          className={`wg-focus-theatre pointer-events-none absolute inset-0 overflow-hidden ${
            isSceneEventFocus
              ? `wg-focus-theatre--scene-event wg-focus-theatre--scene-event-${focusPanelSettings.eventLayout}`
              : ""
          }`}
          data-focus-theatre="true"
          data-scene-event-layout={isSceneEventFocus ? focusPanelSettings.eventLayout : undefined}
          onClick={(event) => event.stopPropagation()}
        >
          <div
            className={`wg-focus-visual-stage ${isSceneEventFocus ? "wg-scene-event-stage wg-focus-visual-stage--character absolute inset-0" : `wg-focus-visual-stage--${focusVisualKind} absolute inset-x-4 ${visualStageClass} sm:inset-x-8`} flex pointer-events-none`}
            style={isSceneEventFocus ? { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } : focusVisualStageStyle}
            data-focus-visual-kind={focusVisualKind}
            data-focus-display-mode={focusDisplayMode}
            data-scene-event-stage={isSceneEventFocus ? "true" : "false"}
          >
            {isSceneEventFocus && sceneEventPerformance ? (
              <div
                className="wg-scene-event-actor-layer"
                data-testid="scene-event-stage"
                data-scene-event-beat-index={sceneEventBeatIndex}
              >
                {sceneEventStageParticipants.map((participant, index) => {
                  const isObjectParticipant = participant.kind === "object";
                  const state = getSceneEventParticipantState(activeSceneEventBeat, participant);
                  const slot = getSceneEventParticipantSlot(activeSceneEventBeat, participant);
                  const direction = getSceneEventBeatDirection(activeSceneEventBeat, participant.id);
                  const distance = getSceneEventParticipantDistance(activeSceneEventBeat, participant);
                  const motion = getSceneEventParticipantMotion(activeSceneEventBeat, participant);
                  const focus = Boolean(direction?.focus || state === "active");
                  const participantVisual = resolveSceneEventParticipantVisual(
                    participant,
                    activeSceneEventBeat,
                  );
                  const stageSettings = isObjectParticipant ? defaultPortraitStageSettings : withPortraitGroup(
                    getSceneEventParticipantPortraitStageSettings(participant), focusPanelSettings.portraitGroup,
                  );
                  const eventBaseScale = clampNumber(
                    focusPanelSettings.eventActorScale,
                    EVENT_ACTOR_SCALE_MIN,
                    EVENT_ACTOR_SCALE_MAX,
                  );
                  const defaultObjectLayout = getDefaultSceneEventObjectLayout({
                    hasVisibleCharacters: sceneEventHasVisibleCharacters,
                    visibleCharacterSlots: sceneEventVisibleCharacterSlots,
                    activeActorSlot: activeSceneEventActorSlot,
                    objectIndex: sceneEventObjectStageIndexes.get(participant.id) || 0,
                  });
                  const objectLayout =
                    sceneEventObjectLayouts[participant.id] ||
                    sceneEventDefaultObjectLayout ||
                    defaultObjectLayout;
                  const objectSelected = selectedSceneEventObjectId === participant.id;
                  return (
                    <div
                      key={participant.id}
                      className="wg-scene-event-actor"
                      data-testid="scene-event-stage-actor"
                      data-participant-id={participant.id}
                      data-participant-kind={participant.kind}
                      data-portrait-id={participantVisual.portraitVariantId || ""}
                      data-portrait-mood={participantVisual.portraitMood || ""}
                      data-stage-state={state}
                      data-stage-slot={slot}
                      data-stage-distance={distance}
                      data-stage-motion={motion}
                      data-stage-focus={focus ? "true" : "false"}
                      data-stage-object-layout={
                        isObjectParticipant
                          ? sceneEventHasVisibleCharacters
                            ? "with-characters"
                            : "solo"
                          : undefined
                      }
                      data-stage-object-selected={objectSelected ? "true" : "false"}
                      data-stage-object-x={isObjectParticipant ? Math.round(objectLayout.x) : undefined}
                      data-stage-object-y={isObjectParticipant ? Math.round(objectLayout.y) : undefined}
                      data-stage-object-scale={
                        isObjectParticipant
                          ? Math.round(objectLayout.scale * 100) / 100
                          : undefined
                      }
                      onPointerDown={
                        isObjectParticipant
                          ? (event) => handleSceneEventObjectPointerDown(event, participant.id, objectLayout)
                          : undefined
                      }
                      onWheel={
                        isObjectParticipant
                          ? (event) => handleSceneEventObjectWheel(event, participant.id, objectLayout)
                          : undefined
                      }
                      style={
                        {
                          "--wg-scene-event-actor-index": index,
                          "--wg-scene-event-character-scale": stageSettings.scale,
                          "--wg-scene-event-character-height-scale": getPortraitStageHeightScale(
                            stageSettings.heightCm,
                          ),
                          "--wg-scene-event-character-fit-scale": 1,
                          "--wg-scene-event-character-offset-x": `${stageSettings.offsetX}%`,
                          "--wg-scene-event-character-offset-y": `${stageSettings.offsetY}%`,
                          "--wg-scene-event-object-x": `${objectLayout.x}%`,
                          "--wg-scene-event-object-y": `${objectLayout.y}%`,
                          "--wg-scene-event-object-scale": objectLayout.scale,
                        } as CSSProperties
                      }
                    >
                      {participantVisual.src ? (
                        <div className="wg-scene-event-actor-frame">
                          {participant.kind === "character" ? <DialogueCharacterPortrait
                            scenario={activeScenario}
                            characterId={worldCharacters[participant.characterId || ""]?.profileId || participant.characterId}
                            portraitId={participantVisual.portraitVariantId}
                            speaking={activeSceneEventBeat?.speakerId === participant.id &&
                              activeSceneEventBeat?.kind === "speech" && isSceneEventBeatStreaming}
                            src={participantVisual.src}
                            alt={participantVisual.label || participant.name}
                            liveMood={participantVisual.portraitMood}
                            ambientFilter={portraitAmbientFilter}
                            onTouchEvent={(notice) => {
                              if (notice.kind !== "headpat") return;
                              recordCharacterHeadpat(participant.characterId || participant.id, participant.name);
                            }}
                          /> : <img
                            src={participantVisual.src}
                            alt={participantVisual.label || participant.name}
                            draggable={false}
                          />}
                        </div>
                      ) : (
                        <div className="wg-scene-event-actor-placeholder">
                          {participant.kind === "object" ? (
                            <Package className="h-14 w-14" />
                          ) : (
                            <UserRound className="h-14 w-14" />
                          )}
                        </div>
                      )}
                      {participant.kind === "character" && (() => {
                        const actorProfileId =
                          worldCharacters[participant.characterId || ""]?.profileId ||
                          participant.characterId;
                        const actorHeadpat = findPendingHeadpatForActor(pendingHeadpats, {
                          id: participant.characterId || participant.id,
                          profileId: actorProfileId,
                          name: participant.name,
                        });
                        const actorHeadpatBursts = matchHeadpatBurstsForActor({
                          id: participant.characterId || participant.id,
                          profileId: actorProfileId,
                          name: participant.name,
                        });
                        return (
                          <StageHeadpatOverlay
                            characterKey={actorHeadpat?.characterKey}
                            characterName={participant.name}
                            count={actorHeadpat?.count || 0}
                            bursts={actorHeadpatBursts}
                            side={slot === "left" ? "left" : "right"}
                            topPercent={12}
                            leftPercent={slot === "left" ? 26 : 70}
                            disabled={sceneEventGenerating}
                            onClear={removeCharacterHeadpat}
                          />
                        );
                      })()}
                      <div className="wg-scene-event-actor-name">
                        <span>{participant.name}</span>
                        <em>{getSceneEventParticipantVisualLabel(participant)}</em>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : focusVisual ? (
              <>
                {isCharacterVisual ? (
                  <div className="wg-focus-visual-portrait-frame flex h-[min(46dvh,560px)] w-[min(92vw,780px)] items-end justify-center overflow-visible sm:h-[min(50dvh,620px)] sm:w-[min(58vw,860px)]">
                    <DialogueCharacterPortrait
                      scenario={activeScenario}
                      characterId={focusCharacterState?.profileId || hotspot.characterId}
                      portraitId={focusVisual.portraitId}
                      speechText={dialoguePage?.responseRole === "character" ? dialoguePage.characterText : undefined}
                      src={focusVisual.src}
                      alt={focusVisual.label}
                      liveMood={dialoguePage?.portraitMood || hotspot.activePortraitMood}
                      ambientFilter={portraitAmbientFilter}
                      className={`${visualImageClass} h-full w-auto max-w-full object-contain object-bottom drop-shadow-[0_34px_52px_rgba(0,0,0,0.72)]`}
                    />
                  </div>
                ) : (
                  <img
                    src={focusVisual.src}
                    alt={focusVisual.label}
                    className={`${visualImageClass} h-auto w-auto object-contain object-center drop-shadow-[0_34px_52px_rgba(0,0,0,0.72)]`}
                    draggable={false}
                  />
                )}
                <div className="pointer-events-none absolute inset-x-[18%] bottom-0 h-16 bg-gradient-to-t from-black/32 to-transparent blur-xl" />
              </>
            ) : (
              <div className="flex max-w-[260px] flex-col items-center justify-center gap-3 text-center text-stone-100/58 drop-shadow-[0_22px_34px_rgba(0,0,0,0.72)]">
                <div className="flex h-24 w-24 items-center justify-center rounded-full border border-white/12 bg-black/28 backdrop-blur-sm">
                  {focusVisualGenerating ? (
                    <RefreshCcw className="h-12 w-12 animate-spin text-border-gold/55" />
                  ) : isCharacterFocus ? (
                    <UserRound className="h-12 w-12 text-border-gold/55" />
                  ) : hotspot.type === "note" || focusVisualKind === "paper" || focusVisualKind === "screen" ? (
                    <Eye className="h-12 w-12 text-sky-200/55" />
                  ) : (
                    <Package className="h-12 w-12 text-stone-100/46" />
                  )}
                </div>
                <div className="text-[13px] leading-relaxed">
                  {focusVisualGenerating
                    ? hotspot.focusVisualMessage || "正在生成聚焦素材..."
                    : focusTitle}
                </div>
              </div>
            )}
          </div>

          {isSceneEventComicLayout && sceneEventPerformance && activeSceneEventBeat && (
            <button
              type="button"
              className={`wg-scene-event-comic-bubble wg-scene-event-comic-bubble--${activeSceneEventBubbleSlot}`}
              data-testid="scene-event-comic-next"
              data-bubble-kind={activeSceneEventBubbleKind}
              data-bubble-slot={activeSceneEventBubbleSlot}
              data-scene-event-beat-index={sceneEventBeatIndex}
              data-scene-event-streaming={isSceneEventBeatStreaming ? "true" : "false"}
              onClick={(event) => {
                event.stopPropagation();
                advanceSceneEventPerformance();
              }}
              title={
                isSceneEventBeatStreaming
                  ? "显示完整当前段"
                  : isSceneEventLastBeat && isSceneEventSettled
                    ? "结束演出"
                    : isSceneEventLastBeat
                      ? (isPlainDialoguePerformance ? "接着说点什么" : "输入回应继续事件")
                      : (isPlainDialoguePerformance ? "下一句" : "继续演出")
              }
            >
              {sceneEventBeatHasSpeakerLabel(activeSceneEventBeat, sceneEventPerformance) ? (
                <div className="wg-scene-event-comic-bubble-header">
                  <span>{getSceneEventBeatSpeakerLabel(sceneEventPerformance, activeSceneEventBeat)}</span>
                  <em>
                    {sceneEventBeatIndex + 1}/{sceneEventPerformance.beats.length}
                    {sceneEventGenerating ? " +" : ""}
                  </em>
                </div>
              ) : (
                <em className="wg-scene-event-comic-bubble-count">
                  {sceneEventBeatIndex + 1}/{sceneEventPerformance.beats.length}
                  {sceneEventGenerating ? " +" : ""}
                </em>
              )}
              <div className="wg-scene-event-comic-bubble-text">
                {activeSceneEventText}
                {isSceneEventBeatStreaming && (
                  <span className="wg-scene-event-comic-cursor" />
                )}
              </div>
              {activeSceneEventBeat.stateEffects?.length && !isSceneEventBeatStreaming ? (
                <div className="wg-scene-event-comic-effects">
                  {activeSceneEventBeat.stateEffects.map((effect) => (
                    <div key={`${effect.targetType}:${effect.targetId || effect.label}`}>
                      {effect.label}
                      {effect.value ? `：${effect.value}` : ""}
                      {effect.summary ? `（${effect.summary}）` : ""}
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="wg-scene-event-comic-hint">
                {sceneEventGenerating
                  ? "正在生成下一段..."
                  : isSceneEventBeatStreaming
                    ? "点击显示完整"
                    : isSceneEventLastBeat && isSceneEventSettled
                      ? "点击结束"
                      : isSceneEventLastBeat
                        ? "可输入回应"
                        : "点击继续"}
              </div>
            </button>
          )}

          {isSceneEventComicLayout && showPickupState &&
            renderPickupControls("wg-scene-event-comic-pickup pointer-events-auto")}

          <div
            className="wg-focus-avg-panel wg-focus-avg-panel--dialogue wg-stream-panel pointer-events-auto absolute flex flex-col overflow-hidden text-left"
            style={dialogueDockedStyle}
          >
            <div className="wg-focus-avg-header wg-curtain-header">
              <div
                className="wg-curtain-speaker-tabs"
                data-testid={
                  isSceneEventFocus && selectableSceneEventParticipants.length > 0
                    ? "scene-event-participant-selector"
                    : "dialogue-header-speaker-tabs"
                }
              >
                {isSceneEventFocus && selectableSceneEventParticipants.length > 0 ? (
                  <>
                    {selectableCharacterParticipants.length > 1 && (
                      <button
                        type="button"
                        data-testid="scene-event-participant-all"
                        data-selected={isGroupAddresseeSelected ? "true" : "false"}
                        onClick={(event) => {
                          event.stopPropagation();
                          playUiSound("select");
                          setFocusedInventoryItemId(null);
                          setInviting(false);
                          selectAddresseeManually(GROUP_ADDRESSEE_ID);
                        }}
                        className={`wg-curtain-speaker-tab ${isGroupAddresseeSelected ? "is-target" : ""}`}
                        title={`和在场所有人一起聊（${selectableCharacterParticipants.map((p) => p.name).join("、")}）`}
                      >
                        <span>大家</span>
                      </button>
                    )}
                    {selectableSceneEventParticipants.map((participant) => {
                    const state = getSceneEventParticipantState(activeSceneEventBeat, participant);
                    const hidden = state === "hidden" || state === "exited";
                    const selected =
                      !isGroupAddresseeSelected &&
                      (selectableSceneEventParticipants.length === 1 ||
                        sceneEventSelectedParticipant?.id === participant.id);
                    const isFollowerChip = Boolean(
                      participant.characterId &&
                        followingCharacters.some((c) => c.id === participant.characterId),
                    );
                    const isArrivedChip = Boolean(
                      participant.characterId &&
                        dialogueArrivedCharacterIds.includes(participant.characterId),
                    );
                    const participantChar = participant.characterId
                      ? worldCharacters[participant.characterId]
                      : undefined;
                    const participantMood = participantChar
                      ? resolveEffectiveCharacterMood({
                          moodState: participantChar.moodState,
                          moodReason: participantChar.moodReason,
                          moodUpdatedAtMinutes: participantChar.moodUpdatedAtMinutes,
                          currentTotalMinutes: normalizeWorldRuntime(worldState.runtime).totalMinutes,
                        }).mood
                      : "calm";
                    const moodHint =
                      participantMood === "angry"
                        ? "生气"
                        : participantMood === "annoyed"
                          ? "不悦"
                          : "";
                    const baseRoleHint = isArrivedChip ? "刚到" : isFollowerChip ? "同行" : "";
                    const roleHintTitle = [baseRoleHint, moodHint].filter(Boolean).join(" · ");
                    return (
                      <button
                        key={participant.id}
                        type="button"
                        data-testid="scene-event-participant-select"
                        data-participant-id={participant.id}
                        data-participant-kind={participant.kind}
                        data-stage-state={state}
                        data-selected={selected ? "true" : "false"}
                        onClick={(event) => {
                          event.stopPropagation();
                          playUiSound("select");
                          setFocusedInventoryItemId(null);
                          selectAddresseeManually(participant.id);
                        }}
                        className={`wg-curtain-speaker-tab ${selected ? "is-target" : ""} ${
                          hidden ? "opacity-45" : ""
                        }`}
                        title={
                          selectableSceneEventParticipants.length > 1
                            ? `切换对话对象：${participant.name}${roleHintTitle ? `（${roleHintTitle}）` : ""}`
                            : participant.name
                        }
                      >
                        <span>{participant.name}</span>
                        {baseRoleHint && <span className="wg-curtain-speaker-tag">{baseRoleHint}</span>}
                        {moodHint && (
                          <span
                            className={`wg-curtain-speaker-tag ${
                              participantMood === "angry" ? "is-mood-angry" : "is-mood-annoyed"
                            }`}
                          >
                            {moodHint}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  </>
                ) : (
                  <span className="wg-curtain-speaker-tab is-target" title={focusTitle}>
                    {focusTitle}
                  </span>
                )}
              </div>

              <div className="wg-curtain-actions" onClick={(event) => event.stopPropagation()}>
                {!allStageCharactersDeparted && focusCharacterId && worldCharacters[focusCharacterId] && (() => {
                  const targetChar = worldCharacters[focusCharacterId];
                  const alreadyFollowing = isFollowingPlayer(targetChar);
                  const targetParticipantId =
                    selectableSceneEventParticipants.find(
                      (p) => p.characterId === focusCharacterId || p.name === targetChar.name,
                    )?.id ?? sceneEventSelectedParticipantId;
                  const runtimeMinutesNow = normalizeWorldRuntime(worldState.runtime).totalMinutes;
                  const targetEffectiveMood = resolveEffectiveCharacterMood({
                    moodState: targetChar.moodState,
                    moodReason: targetChar.moodReason,
                    moodUpdatedAtMinutes: targetChar.moodUpdatedAtMinutes,
                    currentTotalMinutes: runtimeMinutesNow,
                  });
                  const canApologizeNow = Boolean(
                    (targetEffectiveMood.mood === "annoyed" || targetEffectiveMood.mood === "angry") &&
                      sceneEventPerformance &&
                      !sceneEventPerformance.settled,
                  );
                  return (
                    <>
                      {!isGroupAddresseeSelected && canApologizeNow && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            void submitSceneEventReply(hotspot, {
                              text: "刚才是我说话太没分寸了，对不起，能原谅我吗？",
                              selectedParticipantId: targetParticipantId,
                              followIntent: "apologize",
                            });
                          }}
                          disabled={sceneEventGenerating || isGenerating}
                          className="wg-curtain-text-action is-on"
                          title={`向正在${targetEffectiveMood.mood === "angry" ? "生气" : "不悦"}的${targetChar.name}真诚道歉`}
                          data-testid="focus-character-apologize"
                        >
                          真诚道歉
                        </button>
                      )}
                      {!isGroupAddresseeSelected && (alreadyFollowing ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            if (sceneEventPerformance && !sceneEventPerformance.settled) {
                              void submitSceneEventReply(hotspot, {
                                text: "今天就先逛到这吧，你先去忙自己的事。",
                                selectedParticipantId: targetParticipantId,
                                followIntent: "dismiss",
                              });
                              return;
                            }
                            playUiSound("close");
                            setCharacterFollowingPlayer(focusCharacterId, false);
                            setFollowHudShown(true);
                          }}
                          disabled={sceneEventGenerating || isGenerating}
                          className="wg-curtain-text-action is-on"
                          title={`点击向${targetChar.name}道别并结束同行`}
                          data-testid="focus-character-following-badge"
                        >
                          同行中
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            if (!targetParticipantId) return;
                            playUiSound("select");
                            setInviting((value) => !value);
                            focusTheatreRef.current
                              ?.querySelector<HTMLTextAreaElement>("[data-scene-event-composer] textarea")
                              ?.focus();
                          }}
                          aria-pressed={inviting}
                          disabled={
                            !sceneEventPerformance ||
                            sceneEventPerformance.settled ||
                            !targetParticipantId ||
                            sceneEventGenerating ||
                            isGenerating ||
                            followingCharacters.length >= 3
                          }
                          className={`wg-curtain-text-action ${inviting ? "is-on" : ""}`}
                          title={
                            followingCharacters.length >= 3
                              ? "已经有 3 个人跟着你了，先让一位「不跟了」"
                              : `邀请${targetChar.name}一起同行：写下理由后由她决定是否答应`
                          }
                          data-testid="focus-character-follow"
                        >
                          邀她同行
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          playUiSound("select");
                          setFocusInfoPanel(null);
                          setDialogueOverflowOpen(false);
                          clearDrawing();
                          setPhotoTool(null);
                          setSelectingPhoto(true);
                        }}
                        disabled={
                          !sceneEventPerformance ||
                          sceneEventPerformance.settled ||
                          sceneEventGenerating ||
                          isGenerating
                        }
                        className={`wg-curtain-text-action ${scenePhotos ? "is-on" : ""}`}
                        title={
                          isGroupAddresseeSelected
                            ? "框选眼前画面里的物件或风景，随下一条消息发给大家看"
                            : `框选眼前画面里的物件或风景，随下一条消息发给${targetChar.name}看`
                        }
                        data-testid="focus-character-object-interact"
                      >
                        {scenePhotos ? "重选景物" : "框选景物"}
                      </button>
                    </>
                  );
                })()}
                <div ref={dialogueOverflowRef} className="relative flex items-center">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      playUiSound(dialogueOverflowOpen ? "close" : "open");
                      setDialogueOverflowOpen((open) => !open);
                    }}
                    className={`wg-curtain-icon-action ${
                      dialogueOverflowOpen || focusPanelControlsOpen || Boolean(focusInfoPanel) ? "is-on" : ""
                    }`}
                    title="更多选项"
                    aria-label="更多对话选项"
                    data-testid="dialogue-overflow-toggle"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                  {dialogueOverflowOpen && (
                    <div
                      className="wg-curtain-overflow-menu"
                      data-testid="dialogue-overflow-menu"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {showFocusCharacterStatus && (
                        <button
                          type="button"
                          onClick={() => {
                            setFocusedInventoryItemId(null);
                            setFocusInfoPanel((panel) => (panel === "character" ? null : "character"));
                            setDialogueOverflowOpen(false);
                          }}
                          className={focusInfoPanel === "character" ? "is-active" : ""}
                          data-testid="focus-character-status-toggle"
                        >
                          <UserRound className="h-3.5 w-3.5" />
                          <span>角色状态</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setFocusPanelControlsOpen((open) => !open);
                          setDialogueOverflowOpen(false);
                        }}
                        className={focusPanelControlsOpen ? "is-active" : ""}
                        data-testid="focus-panel-controls-toggle"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                        <span>调整舞台与面板</span>
                      </button>
                      {isPlainDialoguePerformance && (
                        <button
                          type="button"
                          onClick={() => {
                            setPlainDialogueAutoPace((value) => !value);
                            setDialogueOverflowOpen(false);
                          }}
                          data-testid="dialogue-pace-toggle"
                        >
                          <ScrollText className="h-3.5 w-3.5" />
                          <span>{plainDialogueAutoPace ? "切为手动逐句" : "切为自动连播"}</span>
                        </button>
                      )}
                      {missingFocusCharacterVisual && focusCharacterId && worldCharacters[focusCharacterId] && (
                        <button
                          type="button"
                          onClick={() => {
                            setDialogueOverflowOpen(false);
                            void openCharacterDossierFromInteraction(hotspot, focusCharacterId);
                          }}
                          disabled={sceneEventGenerating}
                          data-testid="focus-character-add-portrait"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          <span>补充角色立绘</span>
                        </button>
                      )}
                      {!isSceneEventFocus && canBreachFocus && (
                        <button
                          type="button"
                          onClick={() => {
                            setFocusBreachOpen((open) => !open);
                            setDialogueOverflowOpen(false);
                          }}
                          className={focusBreachOpen ? "is-active" : ""}
                        >
                          <WandSparkles className="h-3.5 w-3.5" />
                          <span>越界改造</span>
                        </button>
                      )}
                      {!isSceneEventFocus && hasPatchToggle && (
                        <button
                          type="button"
                          onClick={() => {
                            setDialogueOverflowOpen(false);
                            void Promise.resolve(activateHotspot(hotspot));
                          }}
                        >
                          {hotspot.patchVisible === false ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                          <span>{hotspot.patchVisible === false ? "显示贴片" : "隐藏贴片"}</span>
                        </button>
                      )}
                      {isDialogue && (
                        <button
                          type="button"
                          onClick={() => {
                            setDialogueOverflowOpen(false);
                            void closeFocusHotspot(hotspot, true);
                          }}
                          data-testid="right-column-tab-presence"
                        >
                          <Users className="h-3.5 w-3.5" />
                          <span>回到在场人物</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="focus-interaction-close"
                  onClick={(event) => {
                    event.stopPropagation();
                    void closeFocusHotspot(hotspot, true);
                  }}
                  className="wg-curtain-close-btn"
                  title={sceneEventGenerating ? "中断生成并收起对话" : "收起对话"}
                  aria-label="关闭互动"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {focusPanelControlsOpen && (
              <div
                className="wg-focus-panel-controls"
                data-testid="focus-panel-controls"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="wg-focus-controls-header">
                  <span className="wg-focus-controls-title min-w-0 flex-1 truncate">
                    {canAdjustFocusCharacterStage
                      ? "立绘与对话面板"
                      : "调整对话面板"}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        playUiSound("click");
                        resetFocusPanelSettings();
                      }}
                      title="恢复默认位置与面板大小"
                      className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[#f3ede2]/12 bg-white/[0.03] px-2 text-[11px] text-[#d8d0c2]/72 transition hover:border-[#e1c48e]/45 hover:bg-[#e1c48e]/10 hover:text-[#fff3d1]"
                    >
                      <RotateCcw className="h-3 w-3 shrink-0" />
                      <span>还原</span>
                    </button>
                    <button
                      type="button"
                      aria-label="收起位置与面板调整"
                      title="完成并收起"
                      data-testid="focus-panel-controls-close"
                      onClick={(event) => {
                        event.stopPropagation();
                        playUiSound("close");
                        setFocusPanelControlsOpen(false);
                      }}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#f3ede2]/14 bg-white/[0.04] text-[#f3ede2]/72 transition hover:border-[#e1c48e]/50 hover:bg-[#e1c48e]/12 hover:text-[#fff3d1]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {canAdjustFocusCharacterStage && (
                  <div className="space-y-2" key={focusStageCharacterKey}>
                    {focusStageCharacterKey && !isGroupAddresseeSelected && (
                      <PortraitHeightControl
                        name={focusCharacterState?.name || sceneEventPortraitParticipant?.name || focusTitle}
                        heightCm={focusPersonalStage.heightCm}
                        onChange={heightCm => updatePortraitStageSettingsForCharacter(focusStageCharacterKey, { heightCm })}
                      />
                    )}
                    <div className="wg-focus-controls-group-label">全员立绘位置</div>
                    <PortraitGroupControls group={focusPanelSettings.portraitGroup}
                      onChange={portraitGroup => updateFocusPanelSettings({ portraitGroup })} />
                  </div>
                )}

                <details className="border-t border-[#f3ede2]/8 pt-2.5" open={!canAdjustFocusCharacterStage}>
                  <summary className="cursor-pointer select-none text-[11px] tracking-[0.06em] text-[#d8d0c2]/56 transition hover:text-[#fff3d1]">
                    对话栏外观（缩放与底色）
                  </summary>
                  <div className="mt-2.5 space-y-2">
                    <label className="wg-focus-panel-control-row">
                      <span>面板缩放</span>
                      <button
                        type="button"
                        className="wg-focus-panel-step"
                        onClick={(event) => {
                          event.stopPropagation();
                          updateFocusPanelSettings({ size: focusPanelSettings.size - 0.05 });
                        }}
                        data-testid="focus-panel-size-down"
                        title="缩小面板"
                      >
                        -
                      </button>
                      <input
                        type="range"
                        min={78}
                        max={128}
                        step={1}
                        value={Math.round(focusPanelSettings.size * 100)}
                        onChange={(event) =>
                          updateFocusPanelSettings({ size: Number(event.target.value) / 100 })
                        }
                        data-testid="focus-panel-size-range"
                      />
                      <button
                        type="button"
                        className="wg-focus-panel-step"
                        onClick={(event) => {
                          event.stopPropagation();
                          updateFocusPanelSettings({ size: focusPanelSettings.size + 0.05 });
                        }}
                        data-testid="focus-panel-size-up"
                        title="放大面板"
                      >
                        +
                      </button>
                      <strong>{Math.round(focusPanelSettings.size * 100)}%</strong>
                    </label>
                    <label className="wg-focus-panel-control-row">
                      <span>背景底色</span>
                      <button
                        type="button"
                        className="wg-focus-panel-step"
                        onClick={(event) => {
                          event.stopPropagation();
                          updateFocusPanelSettings({ opacity: focusPanelSettings.opacity - 8 });
                        }}
                        data-testid="focus-panel-opacity-down"
                        title="降低底色"
                      >
                        -
                      </button>
                      <input
                        type="range"
                        min={18}
                        max={86}
                        step={1}
                        value={Math.round(focusPanelSettings.opacity)}
                        onChange={(event) =>
                          updateFocusPanelSettings({ opacity: Number(event.target.value) })
                        }
                        data-testid="focus-panel-opacity-range"
                      />
                      <button
                        type="button"
                        className="wg-focus-panel-step"
                        onClick={(event) => {
                          event.stopPropagation();
                          updateFocusPanelSettings({ opacity: focusPanelSettings.opacity + 8 });
                        }}
                        data-testid="focus-panel-opacity-up"
                        title="加深底色"
                      >
                        +
                      </button>
                      <strong>{Math.round(focusPanelSettings.opacity)}%</strong>
                    </label>
                    {isSceneEventFocus && !isPlainDialoguePerformance && (
                      <>
                        <div className="wg-focus-panel-control-row wg-focus-panel-control-row--layout">
                          <span>事件布局</span>
                          <button
                            type="button"
                            className="wg-focus-panel-layout-choice"
                            data-active={focusPanelSettings.eventLayout === "side" ? "true" : "false"}
                            onClick={(event) => {
                              event.stopPropagation();
                              updateFocusPanelSettings({ eventLayout: "side" });
                            }}
                            data-testid="scene-event-layout-side"
                            title="保留现在的右侧文本栏"
                          >
                            右侧
                          </button>
                          <button
                            type="button"
                            className="wg-focus-panel-layout-choice"
                            data-active={focusPanelSettings.eventLayout === "bottom" ? "true" : "false"}
                            onClick={(event) => {
                              event.stopPropagation();
                              updateFocusPanelSettings({ eventLayout: "bottom" });
                            }}
                            data-testid="scene-event-layout-bottom"
                            title="切换到底部 Galgame 文本栏"
                          >
                            底部
                          </button>
                          <button
                            type="button"
                            className="wg-focus-panel-layout-choice"
                            data-active={focusPanelSettings.eventLayout === "comic" ? "true" : "false"}
                            onClick={(event) => {
                              event.stopPropagation();
                              updateFocusPanelSettings({ eventLayout: "comic" });
                            }}
                            data-testid="scene-event-layout-comic"
                            title="切换到漫画小框演出"
                          >
                            漫画
                          </button>
                        </div>
                        <label className="wg-focus-panel-control-row">
                          <span>人物</span>
                          <button
                            type="button"
                            className="wg-focus-panel-step"
                            onClick={(event) => {
                              event.stopPropagation();
                              updateFocusPanelSettings({
                                eventActorScale: focusPanelSettings.eventActorScale - 0.2,
                              });
                            }}
                            data-testid="scene-event-actor-scale-down"
                            title="缩小事件人物"
                          >
                            -
                          </button>
                          <input
                            type="range"
                            min={Math.round(EVENT_ACTOR_SCALE_MIN * 100)}
                            max={Math.round(EVENT_ACTOR_SCALE_MAX * 100)}
                            step={1}
                            value={Math.round(focusPanelSettings.eventActorScale * 100)}
                            onInput={(event) =>
                              updateFocusPanelSettings({
                                eventActorScale: Number(event.currentTarget.value) / 100,
                              })
                            }
                            onChange={(event) =>
                              updateFocusPanelSettings({
                                eventActorScale: Number(event.target.value) / 100,
                              })
                            }
                            data-testid="scene-event-actor-scale-range"
                          />
                          <button
                            type="button"
                            className="wg-focus-panel-step"
                            onClick={(event) => {
                              event.stopPropagation();
                              updateFocusPanelSettings({
                                eventActorScale: focusPanelSettings.eventActorScale + 0.2,
                              });
                            }}
                            data-testid="scene-event-actor-scale-up"
                            title="放大事件人物"
                          >
                            +
                          </button>
                          <strong>{Math.round(focusPanelSettings.eventActorScale * 100)}%</strong>
                        </label>
                        <label className="wg-focus-panel-control-row">
                          <span>脚底线</span>
                          <button
                            type="button"
                            className="wg-focus-panel-step"
                            onClick={(event) => {
                              event.stopPropagation();
                              updateFocusPanelSettings({
                                eventFloorY: focusPanelSettings.eventFloorY - 15,
                              });
                            }}
                            data-testid="scene-event-floor-down"
                            title="脚底线上移，人物露出更多身体"
                          >
                            -
                          </button>
                          <input
                            type="range"
                            min={EVENT_FLOOR_Y_MIN}
                            max={EVENT_FLOOR_Y_MAX}
                            step={1}
                            value={Math.round(focusPanelSettings.eventFloorY)}
                            onInput={(event) =>
                              updateFocusPanelSettings({ eventFloorY: Number(event.currentTarget.value) })
                            }
                            onChange={(event) =>
                              updateFocusPanelSettings({ eventFloorY: Number(event.target.value) })
                            }
                            data-testid="scene-event-floor-range"
                          />
                          <button
                            type="button"
                            className="wg-focus-panel-step"
                            onClick={(event) => {
                              event.stopPropagation();
                              updateFocusPanelSettings({
                                eventFloorY: focusPanelSettings.eventFloorY + 15,
                              });
                            }}
                            data-testid="scene-event-floor-up"
                            title="脚底线下移到画面外，更接近半身或特写"
                          >
                            +
                          </button>
                          <strong>{Math.round(focusPanelSettings.eventFloorY)}%</strong>
                        </label>
                      </>
                    )}
                  </div>
                </details>
              </div>
            )}

            <div className="wg-focus-avg-body stream-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
              {(canStartStageInteraction || isSceneEventFocus) && (
                <div className="wg-focus-pager mb-3 flex flex-wrap items-center gap-2 text-[10px] text-stone-200/48">
                  {isDialogue && !isSceneEventFocus && dialoguePages.length > 1 && (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDialoguePageByHotspot((prev) => ({
                            ...prev,
                            [hotspot.id]: Math.max(0, dialoguePageIndex - 1),
                          }))
                        }
                        disabled={dialoguePageIndex <= 0}
                        className="wg-focus-icon-button inline-flex h-7 w-7 items-center justify-center text-white/50 transition hover:text-border-gold disabled:opacity-25"
                        title="上一页"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="font-mono">
                        {dialoguePageIndex + 1}/{dialoguePages.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDialoguePageByHotspot((prev) => ({
                            ...prev,
                            [hotspot.id]: Math.min(dialoguePages.length - 1, dialoguePageIndex + 1),
                          }))
                        }
                        disabled={dialoguePageIndex >= dialoguePages.length - 1}
                        className="wg-focus-icon-button inline-flex h-7 w-7 items-center justify-center text-white/50 transition hover:text-border-gold disabled:opacity-25"
                        title="下一页"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                  {isDialogue && !isSceneEventFocus && playerText && (
                    <div className="wg-focus-player-line inline-flex min-w-0 max-w-full items-center px-2.5 py-1.5 text-[11px] leading-relaxed text-border-gold/78 sm:max-w-[32rem]">
                      <span className="mr-2 shrink-0 text-border-gold/48">你的话</span>
                      <span className="min-w-0 truncate">{playerText}</span>
                    </div>
                  )}
                  {(selectedInventoryItems.length > 0 || moneySelected) && (
                    <div
                      data-testid="focus-selected-inventory-summary"
                      className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-1.5 text-[11px] text-border-gold/72"
                    >
                      <span className="shrink-0 text-stone-100/42">本次携带</span>
                      {moneySelected && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleFocusInventoryItem(hotspot.id, WORLD_MONEY_ITEM_ID);
                          }}
                          className="inline-flex h-6 max-w-[10rem] items-center gap-1 rounded-md border border-border-gold/24 bg-border-gold/10 px-2 text-border-gold/82 transition hover:border-border-gold/42"
                          title={`移除：${formatWorldMoney(worldState)}`}
                        >
                          <span className="truncate">
                            {moneyName} x{selectedMoneyQuantity}
                          </span>
                          <X className="h-3 w-3 shrink-0" />
                        </button>
                      )}
                      {selectedInventoryItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleFocusInventoryItem(hotspot.id, item.id);
                          }}
                          className="inline-flex h-6 max-w-[10rem] items-center gap-1 rounded-md border border-border-gold/24 bg-border-gold/10 px-2 text-border-gold/82 transition hover:border-border-gold/42"
                          title={`移除：${item.name}`}
                        >
                          <span className="truncate">
                            {item.name}
                            {Math.min(
                              item.quantity,
                              Math.max(1, Math.floor(Number(selectedInventoryQuantities[item.id]) || 1)),
                            ) > 1
                              ? ` x${Math.min(
                                  item.quantity,
                                  Math.max(1, Math.floor(Number(selectedInventoryQuantities[item.id]) || 1)),
                                )}`
                              : ""}
                          </span>
                          <X className="h-3 w-3 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {isSceneEventFocus && sceneEventPerformance ? (
                <>
                  {sceneEventPriorDialogueHistory.length > 0 && (
                    <details
                      key={sceneEventPerformance.id}
                      className="wg-scene-event-history group"
                      data-testid="scene-event-history"
                    >
                      <summary className="mb-2 flex cursor-pointer list-none items-center gap-1.5 py-2 text-xs text-white/55 hover:text-white/85">
                        <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
                        此前对话
                        <span className="ml-auto tabular-nums">{sceneEventPriorDialogueHistory.length}</span>
                      </summary>
                      {sceneEventPriorDialogueHistory.map((turn) => (
                        <div
                          key={turn.id}
                          className="wg-scene-event-history-turn"
                          data-role={turn.role}
                        >
                          <span className="wg-scene-event-history-speaker">
                            {turn.role === "player"
                              ? "你"
                              : turn.speakerName ||
                                (turn.role === "narration" ? "场景" : sceneEventHistoryCharacterName)}
                          </span>
                          <div className="wg-scene-event-history-text">
                            {getSceneEventHistoryDisplayText(turn)}
                          </div>
                        </div>
                      ))}
                    </details>
                  )}
                  {(() => {
                    type StreamGroup =
                      | { kind: "opening_narration"; id: string; paragraphs: string[] }
                      | { kind: "cue"; id: string; text: string }
                      | { kind: "time_pass"; id: string; text: string }
                      | { kind: "movement"; id: string; text: string; notice: NonNullable<SceneEventBeat["movementNotice"]> }
                      | { kind: "follow"; id: string; text: string; notice: NonNullable<SceneEventBeat["followNotice"]> }
                      | { kind: "work"; id: string; text: string; notice: NonNullable<SceneEventBeat["workNotice"]> }
                      | { kind: "mood"; id: string; text: string; notice: NonNullable<SceneEventBeat["moodNotice"]> }
                      | { kind: "leave"; id: string; text: string; notice: NonNullable<SceneEventBeat["leaveNotice"]> }
                      | { kind: "player"; id: string; text: string }
                      | {
                          kind: "speaker";
                          id: string;
                          speakerKey: string;
                          speakerLabel: string;
                          participant: SceneEventParticipant | null;
                          avatarUrl: string;
                          mood?: string;
                          items: Array<{
                            beat: SceneEventBeat;
                            index: number;
                            isCurrentBeat: boolean;
                            renderedText: string;
                            showStreamCursor: boolean;
                          }>;
                        };

                    const groups: StreamGroup[] = [];
                    const lastSpeechBeatIndex = (() => {
                      for (let i = sceneEventVisibleBeats.length - 1; i >= 0; i -= 1) {
                        const candidate = sceneEventVisibleBeats[i];
                        if (
                          !candidate.id.startsWith("scene_event_player_beat") &&
                          candidate.kind !== "action" &&
                          candidate.kind !== "narration"
                        ) {
                          return i;
                        }
                      }
                      return -1;
                    })();

                    sceneEventVisibleBeats.forEach((beat, index) => {
                      const isPlayerBeat = beat.id.startsWith("scene_event_player_beat");
                      const isCurrentBeat = index === sceneEventVisibleBeats.length - 1;
                      const renderedText =
                        isCurrentBeat && !isPlayerBeat
                          ? beat.text.slice(0, Math.min(sceneEventRevealedTextLength, beat.text.length))
                          : beat.text;
                      const showStreamCursor = isCurrentBeat && !isPlayerBeat && isSceneEventBeatStreaming;

                      if (isPlayerBeat) {
                        groups.push({ kind: "player", id: beat.id, text: beat.text });
                        return;
                      }

                      if (beat.timeDividerLabel) {
                        groups.push({ kind: "time_pass", id: beat.id, text: beat.timeDividerLabel });
                        return;
                      }

                      if (beat.movementNotice) {
                        groups.push({
                          kind: "movement",
                          id: beat.id,
                          text: beat.text,
                          notice: beat.movementNotice,
                        });
                        return;
                      }

                      if (beat.followNotice) {
                        groups.push({
                          kind: "follow",
                          id: beat.id,
                          text: beat.text,
                          notice: beat.followNotice,
                        });
                        return;
                      }

                      if (beat.workNotice) {
                        groups.push({
                          kind: "work",
                          id: beat.id,
                          text: beat.text,
                          notice: beat.workNotice,
                        });
                        return;
                      }

                      if (beat.moodNotice) {
                        groups.push({
                          kind: "mood",
                          id: beat.id,
                          text: beat.text,
                          notice: beat.moodNotice,
                        });
                        return;
                      }

                      if (beat.openingNarration) {
                        const prevGroup = groups[groups.length - 1];
                        if (prevGroup && prevGroup.kind === "opening_narration") {
                          prevGroup.paragraphs.push(renderedText);
                        } else {
                          groups.push({
                            kind: "opening_narration",
                            id: beat.id,
                            paragraphs: [renderedText],
                          });
                        }
                        return;
                      }

                      if (beat.leaveNotice) {
                        groups.push({
                          kind: "leave",
                          id: beat.id,
                          text: beat.text,
                          notice: beat.leaveNotice,
                        });
                        return;
                      }

                      const hasSpeaker = sceneEventBeatHasSpeakerLabel(beat, sceneEventPerformance);
                      if ((index === 0 && !hasSpeaker) || beat.id.startsWith("scene_event_presence_cue")) {
                        groups.push({ kind: "cue", id: beat.id, text: renderedText });
                        return;
                      }

                      const speakerLabel = hasSpeaker
                        ? getSceneEventBeatSpeakerLabel(sceneEventPerformance, beat)
                        : "";
                      const participant =
                        sceneEventPerformance.participants.find(
                          (candidate) =>
                            candidate.id === beat.speakerId ||
                            candidate.id === beat.actorId ||
                            (speakerLabel && candidate.name === speakerLabel),
                        ) || null;
                      const speakerKey = participant?.id || speakerLabel || `narration_${index}`;
                      const avatarUrl =
                        participant?.kind === "character"
                          ? resolveParticipantAvatarUrl(participant, beat)
                          : "";
                      const moodRaw =
                        beat.portraitMood ||
                        (participant ? beat.participantPortraits?.[participant.id]?.portraitMood : undefined) ||
                        "";
                      const mood = moodRaw && moodRaw.length <= 6 ? moodRaw : undefined;

                      const prevGroup = groups[groups.length - 1];
                      if (
                        prevGroup &&
                        prevGroup.kind === "speaker" &&
                        prevGroup.speakerKey === speakerKey &&
                        Boolean(speakerLabel || participant)
                      ) {
                        prevGroup.items.push({ beat, index, isCurrentBeat, renderedText, showStreamCursor });
                        if (avatarUrl) prevGroup.avatarUrl = avatarUrl;
                        if (mood) prevGroup.mood = mood;
                      } else {
                        groups.push({
                          kind: "speaker",
                          id: beat.id,
                          speakerKey,
                          speakerLabel,
                          participant,
                          avatarUrl,
                          mood,
                          items: [{ beat, index, isCurrentBeat, renderedText, showStreamCursor }],
                        });
                      }
                    });

                    const canClickStreamToAdvance =
                      (!sceneEventGenerating || liveStreamProgress.mountedBeatCount > 0) &&
                      (isSceneEventBeatStreaming || !isSceneEventLastBeat);

                    return (
                      <div
                        className="wg-dialogue-stream"
                        data-testid="scene-event-focus-script"
                        data-scene-event-beat-index={sceneEventBeatIndex}
                        data-scene-event-streaming={isSceneEventBeatStreaming ? "true" : "false"}
                        data-can-advance={canClickStreamToAdvance ? "true" : undefined}
                        onClick={(event) => {
                          if (!canClickStreamToAdvance) return;
                          if (window.getSelection()?.toString()) return;
                          const target = event.target instanceof Element ? event.target : null;
                          if (target?.closest("button, a, input, textarea, select, summary, details")) {
                            return;
                          }
                          event.stopPropagation();
                          advanceSceneEventPerformance();
                        }}
                      >
                        {groups.map((group) => {
                          if (group.kind === "opening_narration") {
                            return (
                              <div
                                key={group.id}
                                className="wg-world-opening-narration"
                                data-beat-role="opening-narration"
                                data-testid="world-opening-narration"
                              >
                                {group.paragraphs.map((paragraph, pIdx) => (
                                  <p key={`${group.id}_p_${pIdx}`}>{paragraph}</p>
                                ))}
                              </div>
                            );
                          }
                          if (group.kind === "cue") {
                            return (
                              <div key={group.id} className="wg-dialogue-scene-cue" data-beat-role="cue">
                                {group.text}
                              </div>
                            );
                          }
                          if (group.kind === "time_pass") {
                            return (
                              <div
                                key={group.id}
                                className="wg-era-time-divider"
                                data-beat-role="time-pass"
                                data-testid="era-time-pass-divider"
                              >
                                <span className="wg-era-time-divider-line" aria-hidden="true" />
                                <span className="wg-era-time-divider-text">{group.text}</span>
                                <span className="wg-era-time-divider-line" aria-hidden="true" />
                              </div>
                            );
                          }
                          if (group.kind === "movement") {
                            const notice = group.notice;
                            const targetDestId = notice.destinationSceneId;
                            const targetCharRecord = worldCharacters[notice.characterId];
                            const canOfferTagAlong = Boolean(
                              notice.direction === "departed" &&
                                notice.canTagAlong &&
                                targetDestId &&
                                targetDestId !== currentScene.id &&
                                scenesById[targetDestId] &&
                                targetCharRecord,
                            );
                            const isTagAlongFollowFull = Boolean(
                              targetCharRecord &&
                                !isFollowingPlayer(targetCharRecord) &&
                                followingCharacters.length >= 3,
                            );
                            const destTitle = notice.destinationName || (targetDestId ? scenesById[targetDestId]?.title : "") || "";
                            return (
                              <div
                                key={group.id}
                                className="wg-era-movement-line"
                                data-beat-role="movement"
                                data-movement-direction={notice.direction}
                                data-testid="era-movement-line"
                              >
                                <span>{group.text}</span>
                                {canOfferTagAlong && targetDestId && (
                                  <button
                                    type="button"
                                    className="wg-era-tagalong-btn"
                                    data-testid="era-departure-tag-along"
                                    data-follow-full={isTagAlongFollowFull ? "true" : undefined}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      playUiSound("select");
                                      const targetChar = worldCharacters[notice.characterId];
                                      if (targetChar && !isFollowingPlayer(targetChar)) {
                                        if (followingCharacters.length < 3) {
                                          const portrait = getFollowPortrait(targetChar);
                                          setCharacterFollowingPlayer(
                                            notice.characterId,
                                            true,
                                            portrait
                                              ? {
                                                  src: portrait.src,
                                                  portraitId: portrait.portraitId,
                                                  profileId: portrait.profileId,
                                                  label: portrait.label,
                                                }
                                              : undefined,
                                          );
                                        } else {
                                          const currentFollowers = followingCharacters.map((c) => c.name).join("、");
                                          setChoiceFeedback?.(
                                            `同行已满 3 人（${currentFollowers}），已先前往「${destTitle}」；如需让${notice.characterName}加入同行，请先让一位同伴暂别。`,
                                          );
                                        }
                                      }
                                      void Promise.resolve(closeFocusHotspot(hotspot)).then(() => {
                                        void revisitScene(targetDestId, {
                                          closeMap: true,
                                          clearFeedback: !isTagAlongFollowFull,
                                        });
                                      });
                                    }}
                                    title={
                                      isTagAlongFollowFull
                                        ? `同行已满 3 人，直接跟去「${destTitle}」`
                                        : `和${notice.characterName}一起前往「${destTitle}」`
                                    }
                                  >
                                    {isTagAlongFollowFull ? "顺路跟去（同行已满）" : "顺路一起去"}
                                  </button>
                                )}
                              </div>
                            );
                          }
                          if (group.kind === "follow") {
                            const followTone =
                              group.notice.action === "accept"
                                ? group.notice.blockedByFullParty
                                  ? "full"
                                  : "accept"
                                : group.notice.action;
                            return (
                              <div
                                key={group.id}
                                className="wg-era-follow-line"
                                data-beat-role="follow"
                                data-follow-action={followTone}
                                data-testid="era-follow-line"
                              >
                                <span>{group.text}</span>
                              </div>
                            );
                          }
                          if (group.kind === "work") {
                            return (
                              <div
                                key={group.id}
                                className="wg-era-follow-line"
                                data-beat-role="work"
                                data-work-action={group.notice.action}
                                data-testid="era-work-line"
                              >
                                <span>{group.text}</span>
                              </div>
                            );
                          }
                          if (group.kind === "mood") {
                            return (
                              <div
                                key={group.id}
                                className="wg-era-follow-line"
                                data-beat-role="mood"
                                data-mood-state={group.notice.mood}
                                data-testid="era-mood-line"
                              >
                                <span>{group.text}</span>
                              </div>
                            );
                          }
                          if (group.kind === "leave") {
                            return (
                              <div
                                key={group.id}
                                className="wg-era-follow-line"
                                data-beat-role="leave"
                                data-testid="era-leave-line"
                              >
                                <span>{group.text}</span>
                              </div>
                            );
                          }
                          if (group.kind === "player") {
                            return (
                              <div key={group.id} className="wg-dialogue-player-turn" data-beat-role="player">
                                <span className="wg-dialogue-player-label">你：</span>
                                <div className="wg-dialogue-player-text">{group.text}</div>
                              </div>
                            );
                          }
                          const hasHeader = Boolean(group.speakerLabel || group.participant);
                          const clickableParticipant =
                            group.participant &&
                            selectableSceneEventParticipants.some((candidate) => candidate.id === group.participant?.id)
                              ? group.participant
                              : null;

                          return (
                            <div
                              key={group.id}
                              className="wg-turn-group"
                              data-beat-role="stage"
                              data-speaker-id={group.participant?.id || undefined}
                            >
                              {hasHeader && (
                                <div className="wg-turn-speaker-head">
                                  {clickableParticipant ? (
                                    <button
                                      type="button"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        playUiSound("select");
                                        setFocusedInventoryItemId(null);
                                        selectAddresseeManually(clickableParticipant.id);
                                      }}
                                      className="wg-speaker-name wg-speaker-name--clickable"
                                      title={`点击对${clickableParticipant.name}说`}
                                    >
                                      {group.speakerLabel}：
                                    </button>
                                  ) : (
                                    <span className="wg-speaker-name">{group.speakerLabel}：</span>
                                  )}
                                </div>
                              )}
                              <div
                                className="wg-turn-lines"
                                data-testid="turn-speech-flow"
                              >
                                {group.items.map(({ beat, index, renderedText, showStreamCursor }) => {
                                  const isActionLine =
                                    beat.kind === "action" || beat.kind === "narration";
                                  if (isActionLine) {
                                    return (
                                      <div key={beat.id}>
                                        <div className="wg-beat-action">
                                          {renderedText}
                                          {showStreamCursor && <span className="wg-stream-caret" />}
                                        </div>
                                        {beat.stateEffects?.length && !showStreamCursor ? (
                                          <div className="mt-1.5 rounded-md border border-cyan-200/14 bg-cyan-200/8 px-2.5 py-1.5 text-[11px] leading-relaxed text-cyan-50/76">
                                            {beat.stateEffects.map((effect) => (
                                              <div key={`${effect.targetType}:${effect.targetId || effect.label}`}>
                                                {effect.label}
                                                {effect.value ? `：${effect.value}` : ""}
                                                {effect.summary ? `（${effect.summary}）` : ""}
                                              </div>
                                            ))}
                                          </div>
                                        ) : null}
                                      </div>
                                    );
                                  }
                                  const isLatestSpeech = index === lastSpeechBeatIndex;
                                  const speechDisplay = (() => {
                                    if (!renderedText) return "";
                                    const hasOpen = renderedText.startsWith("「");
                                    const hasClose = renderedText.endsWith("」");
                                    if (hasOpen && hasClose) return renderedText;
                                    const withOpen = hasOpen ? renderedText : `「${renderedText}`;
                                    return showStreamCursor || hasClose ? withOpen : `${withOpen}」`;
                                  })();
                                  return (
                                    <div key={beat.id}>
                                      <div className={`wg-beat-speech ${isLatestSpeech ? "is-latest" : ""}`}>
                                        {speechDisplay}
                                        {showStreamCursor && <span className="wg-stream-caret" />}
                                      </div>
                                      {beat.stateEffects?.length && !showStreamCursor ? (
                                        <div className="mt-1.5 rounded-md border border-cyan-200/14 bg-cyan-200/8 px-2.5 py-1.5 text-[11px] leading-relaxed text-cyan-50/76">
                                          {beat.stateEffects.map((effect) => (
                                            <div key={`${effect.targetType}:${effect.targetId || effect.label}`}>
                                              {effect.label}
                                              {effect.value ? `：${effect.value}` : ""}
                                              {effect.summary ? `（${effect.summary}）` : ""}
                                            </div>
                                          ))}
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}

                        {sceneEventGenerating && (() => {
                          const liveTail = liveStreamProgress.pendingTail || null;
                          const canShowLiveTail = Boolean(
                            liveTail &&
                              (liveStreamProgress.mountedBeatCount === 0 ||
                                (isSceneEventLastBeat &&
                                  !isSceneEventBeatStreaming &&
                                  (plainDialogueAutoPace || revealAllOnStreamFinishRef.current))),
                          );
                          if (!canShowLiveTail || !liveTail) return null;
                          const lastGroup = groups[groups.length - 1];
                          const matchesPrevSpeaker = Boolean(
                            lastGroup &&
                              lastGroup.kind === "speaker" &&
                              liveTail.speakerName &&
                              ((liveTail.speakerId && lastGroup.participant?.id === liveTail.speakerId) ||
                                lastGroup.speakerLabel === liveTail.speakerName),
                          );
                          const showTailHeader = Boolean(
                            liveTail.kind === "speech" && liveTail.speakerName && !matchesPrevSpeaker,
                          );
                          return (
                            <div
                              className="wg-turn-group"
                              data-beat-role="stage-live-tail"
                              data-testid="scene-event-live-tail"
                            >
                              {showTailHeader && (
                                <div className="wg-turn-speaker-head">
                                  <span className="wg-speaker-name">{liveTail.speakerName}：</span>
                                </div>
                              )}
                              <div className="wg-turn-lines">
                                {liveTail.kind === "speech" ? (
                                  <div className="wg-beat-speech is-latest">
                                    {`「${liveTail.text}`}
                                    <span className="wg-stream-caret" />
                                  </div>
                                ) : (
                                  <div className="wg-beat-action">
                                    {liveTail.text}
                                    <span className="wg-stream-caret" />
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        {sceneEventGenerating && (() => {
                          const SLOW_REPLY_PROMPT_SECONDS = 25;
                          const allCharNames = sceneEventPerformance.participants
                            .filter((participant) => participant.kind === "character")
                            .map((participant) => participant.name);
                          const responderName = isGroupAddresseeSelected
                            ? "大家"
                            : sceneEventSelectedParticipant?.name ||
                              allCharNames[0] ||
                              "对方";
                          const thinkingSpeakerName =
                            sceneEventGeneratingMode === "proactive" &&
                            sceneEventGeneratingSpeakerName
                              ? sceneEventGeneratingSpeakerName
                              : responderName;
                          const otherCompanionNames = isGroupAddresseeSelected
                            ? allCharNames
                            : allCharNames.filter((name) => name !== thinkingSpeakerName);
                          const stalledSeconds =
                            liveStreamProgress.lastDeltaAt > 0
                              ? Math.max(
                                  0,
                                  Math.floor(
                                    (sceneEventGeneratingClockNow - liveStreamProgress.lastDeltaAt) /
                                      1000,
                                  ),
                                )
                              : sceneEventGeneratingSeconds;
                          const showSlowRetryPrompt =
                            stalledSeconds >= SLOW_REPLY_PROMPT_SECONDS && canRetrySceneEventReply;
                          const hasStartedLiveBeats = liveStreamProgress.mountedBeatCount > 0;
                          const caughtUpToMountedBeats =
                            isSceneEventLastBeat && !isSceneEventBeatStreaming;
                          const isRenderingLiveTail = Boolean(
                            liveStreamProgress.pendingTail &&
                              (liveStreamProgress.mountedBeatCount === 0 ||
                                (caughtUpToMountedBeats &&
                                  (plainDialogueAutoPace || revealAllOnStreamFinishRef.current))),
                          );
                          // 已有实时首行或首拍上台演出且玩家尚未追到末尾（也未卡顿）时，保持静默不叠多余思考卡片
                          if (
                            (isRenderingLiveTail && !showSlowRetryPrompt) ||
                            (hasStartedLiveBeats && !caughtUpToMountedBeats && !showSlowRetryPrompt)
                          ) {
                            return null;
                          }
                          const statusLabel = (!hasStartedLiveBeats && headpatNotice) || resolveSceneEventThinkingLabel({
                            mode: sceneEventGeneratingMode,
                            speakerName: thinkingSpeakerName,
                            hasStartedLiveBeats,
                          });
                          return (
                            <div
                              data-testid="scene-event-thinking-indicator"
                              data-generating-mode={sceneEventGeneratingMode}
                              data-slow-wait={showSlowRetryPrompt ? "true" : undefined}
                              className="wg-thinking-card"
                            >
                              <div className="wg-thinking-dots" aria-hidden="true">
                                <span />
                                <span />
                                <span />
                              </div>
                              <div className="flex min-w-0 flex-1 flex-col gap-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[12.5px] font-medium text-[#e8c77a]">
                                    {statusLabel}
                                  </span>
                                  {sceneEventGeneratingSeconds >= 3 && (
                                    <span
                                      className="font-mono text-[10.5px] text-white/42"
                                      data-testid="scene-event-wait-seconds"
                                    >
                                      {sceneEventGeneratingSeconds}s
                                    </span>
                                  )}
                                </div>
                                {!headpatNotice && !hasStartedLiveBeats && otherCompanionNames.length > 0 && (
                                  <div className="text-[11px] text-[#d6cec0]/48">
                                    {isGroupAddresseeSelected ? "在场" : "同场"}：{otherCompanionNames.join("、")}
                                  </div>
                                )}
                                {showSlowRetryPrompt && (
                                  <div
                                    className="wg-thinking-slow-row"
                                    data-testid="scene-event-slow-wait-prompt"
                                  >
                                    <span className="min-w-0 flex-1 text-[11px] leading-snug text-[#e6d7b8]/78">
                                      已等待 {sceneEventGeneratingSeconds}s，模型思考较久或线路偏慢
                                    </span>
                                    <button
                                      type="button"
                                      className="wg-thinking-retry-btn"
                                      data-testid="scene-event-retry-wait"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        retrySceneEventReply();
                                      }}
                                    >
                                      重试
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                        <div ref={sceneEventScriptEndRef} />
                      </div>
                    );
                  })()}
                </>
              ) : (
                <div className="wg-focus-main-text whitespace-pre-wrap text-[14px] leading-[1.75] text-stone-100/90 sm:text-[15px]">
                  {bodyText}
                </div>
              )}

              {pendingQuestMatchesFocus && pendingQuestOffer && (
                <section
                  className="mt-4 rounded-md border border-border-gold/24 bg-border-gold/[0.07] p-3"
                  data-testid="focus-character-quest-offer"
                  data-quest-id={pendingQuestOffer.update.id || undefined}
                >
                  <div className="flex items-center gap-2">
                    <ScrollText className="h-4 w-4 shrink-0 text-border-gold/72" />
                    <div className="min-w-0 truncate text-[13px] font-semibold text-stone-50/92">
                      {pendingQuestOffer.update.title || pendingQuestOffer.update.name || "未命名任务"}
                    </div>
                  </div>

                  <div className="mt-3 space-y-2 border-y border-white/8 py-2.5">
                    <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-2 text-[11px] leading-relaxed">
                      <div className="font-semibold text-white/38">目标</div>
                      <div className="space-y-1 text-stone-100/72">
                        {pendingQuestRequirements.length > 0 ? pendingQuestRequirements.map((label, index) => (
                          <div key={`${label}:${index}`}>{label}</div>
                        )) : <div>—</div>}
                        {pendingQuestDeadline && <div className="text-amber-100/72">{pendingQuestDeadline}</div>}
                      </div>
                    </div>
                    <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-2 text-[11px] leading-relaxed">
                      <div className="font-semibold text-white/38">奖励</div>
                      <div className="space-y-1 text-emerald-50/72">
                        {pendingQuestEffects.length > 0 ? pendingQuestEffects.map((label, index) => (
                          <div key={`${label}:${index}`}>{label}</div>
                        )) : <div>—</div>}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="focus-character-quest-reject"
                      onClick={(event) => {
                        event.stopPropagation();
                        playUiSound(rejectPendingQuestOffer() ? "select" : "error");
                      }}
                      className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-white/12 bg-white/[0.035] px-3 text-[12px] font-semibold text-stone-100/66 transition hover:border-white/24 hover:bg-white/[0.07]"
                    >
                      <X className="h-3.5 w-3.5" />
                      拒绝
                    </button>
                    <button
                      type="button"
                      data-testid="focus-character-quest-accept"
                      disabled={!pendingQuestEvaluation?.rule}
                      title={!pendingQuestEvaluation?.rule ? "任务缺少有效规则" : undefined}
                      onClick={(event) => {
                        event.stopPropagation();
                        playUiSound(acceptPendingQuestOffer() ? "confirm" : "error");
                      }}
                      className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-border-gold/30 bg-border-gold/12 px-3 text-[12px] font-semibold text-border-gold transition hover:border-border-gold/50 hover:bg-border-gold/18 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/[0.03] disabled:text-white/30"
                    >
                      <Check className="h-3.5 w-3.5" />
                      接受
                    </button>
                  </div>
                </section>
              )}

              {focusQuestSettlements.length > 0 && (
                <section
                  className="mt-4 border-t border-white/10 pt-3"
                  data-testid="focus-character-quest-settlements"
                >
                  <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold tracking-[0.14em] text-border-gold/72">
                    <ScrollText className="h-3.5 w-3.5" />
                    可向此人交付
                  </div>
                  <div className="space-y-2">
                    {focusQuestSettlements.map(({ quest, ruleHotspot, evaluation }) => {
                      const visibleRequirements = evaluation.requirements.filter(
                        (_, index) => evaluation.rule?.requirements[index]?.kind !== "quest",
                      );
                      const visibleEffects = evaluation.effects.filter(
                        (_, index) => evaluation.rule?.effects[index]?.kind !== "quest",
                      );
                      return <div
                        key={quest.id}
                        className="rounded-md border border-white/10 bg-black/20 px-3 py-2.5"
                        data-testid="focus-character-quest-settlement"
                        data-quest-id={quest.id}
                      >
                        <div className="text-[12px] font-semibold text-stone-50/88">
                          {quest.title}
                        </div>
                        <div className="mt-2.5 space-y-2 border-y border-white/8 py-2.5">
                          <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-2 text-[11px] leading-relaxed">
                            <div className="font-semibold text-white/38">目标</div>
                            <div className="space-y-1">
                              {visibleRequirements.length > 0 ? visibleRequirements.map((item) => (
                                <div
                                  key={item.key}
                                  className={`flex gap-1.5 ${item.met ? "text-stone-100/68" : "text-amber-100/78"}`}
                                >
                                  {item.met ? (
                                    <Check className="mt-0.5 h-3 w-3 shrink-0" />
                                  ) : (
                                    <X className="mt-0.5 h-3 w-3 shrink-0" />
                                  )}
                                  <span>{item.label}</span>
                                </div>
                              )) : <div className="text-stone-100/68">—</div>}
                              {quest.deadlineMinutes && quest.kind !== "main" && (
                                <div className="text-amber-100/68">
                                  剩余 {formatWorldDuration(Math.max(0, quest.deadlineMinutes - runtimeState.totalMinutes))}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-2 text-[11px] leading-relaxed">
                            <div className="font-semibold text-emerald-100/52">奖励</div>
                            <div className="text-emerald-50/72">
                              {visibleEffects.join(" · ") || quest.rewards?.join(" · ") || "—"}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid="focus-character-quest-hand-in"
                          data-quest-id={quest.id}
                          disabled={isGenerating || !evaluation.available}
                          title={!evaluation.available ? evaluation.availabilityMessage : undefined}
                          onClick={(event) => {
                            event.stopPropagation();
                            const result = performGameplayRuleAction(ruleHotspot);
                            setFunctionalObjectMessage(result.message);
                            playUiSound(result.changed ? "confirm" : "error");
                          }}
                          className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-border-gold/28 bg-border-gold/10 px-3 text-[12px] font-semibold text-border-gold transition hover:border-border-gold/50 hover:bg-border-gold/16 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/[0.03] disabled:text-white/30"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {evaluation.rule?.actionLabel || "交付任务"}
                        </button>
                      </div>;
                    })}
                  </div>
                </section>
              )}

              {showPickupState && !isSceneEventComicLayout && renderPickupControls()}

              {!isSceneEventFocus && focusBreachOpen && canBreachFocus && (
                <div className="mt-4 rounded-lg border border-cyan-200/18 bg-cyan-300/[0.055] p-3 shadow-[0_12px_32px_rgba(0,0,0,0.22)]">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.16em] text-cyan-100/78">
                        <WandSparkles className="h-3.5 w-3.5" />
                        越界
                      </div>
                      <div className="mt-1 text-[11px] text-stone-100/48">
                        改造只写入当前存档，不改变游戏本体。
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/28 px-2 py-1.5">
                    <input
                      value={visualOverrideInput}
                      onChange={(event) => setVisualOverrideInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void submitFocusVisualOverride(
                            hotspot,
                            focusVisual,
                          );
                        }
                      }}
                      disabled={visualOverrideStatus.state === "generating"}
                      placeholder="比如：改造成发光旧电脑终端"
                      className="min-w-0 flex-1 bg-transparent px-1 text-[12px] text-stone-100 outline-none placeholder:text-stone-200/32 disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void submitFocusVisualOverride(
                          hotspot,
                          focusVisual,
                        )
                      }
                      disabled={!visualOverrideInput.trim() || visualOverrideStatus.state === "generating"}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-cyan-100 transition hover:bg-cyan-300/10 disabled:text-white/24"
                      title="生成对象图像"
                    >
                      {visualOverrideStatus.state === "generating" ? (
                        <RefreshCcw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {visualOverrideStatus.message && (
                    <div
                      className={`mt-2 text-[11px] leading-relaxed ${
                        visualOverrideStatus.state === "error"
                          ? "text-red-100/82"
                          : "text-cyan-100/70"
                      }`}
                    >
                      {visualOverrideStatus.message}
                    </div>
                  )}
                </div>
              )}
            </div>

            {isSceneEventFocus &&
              sceneEventPerformance &&
              (!sceneEventGenerating || liveStreamProgress.mountedBeatCount > 0) &&
              (isSceneEventBeatStreaming || !isSceneEventLastBeat || (!sceneEventGenerating && isSceneEventSettled)) && (() => {
                const totalBeats = sceneEventPerformance.beats.length;
                const currentStep = Math.min(totalBeats, sceneEventBeatIndex + 1);
                const remainingBeats = Math.max(0, totalBeats - currentStep);
                return (
                  <div className="wg-next-beat-bar">
                    <button
                      type="button"
                      className="wg-next-beat-btn"
                      onClick={(event) => {
                        event.stopPropagation();
                        advanceSceneEventPerformance();
                      }}
                      data-testid="scene-event-focus-next"
                    >
                      <span>
                        {isSceneEventBeatStreaming
                          ? `显示完整当前句 · ${currentStep} / ${totalBeats}${sceneEventGenerating ? "+" : ""}`
                          : !sceneEventGenerating && isSceneEventLastBeat && isSceneEventSettled
                            ? "点击结束演出"
                            : `点击继续 · ${currentStep} / ${totalBeats}${sceneEventGenerating ? "+" : ""}`}
                      </span>
                    </button>
                    {!isSceneEventSettled && (remainingBeats >= 1 || sceneEventGenerating) && (
                      <button
                        type="button"
                        className="wg-reveal-all-btn"
                        onClick={(event) => {
                          event.stopPropagation();
                          revealAllSceneEventBeats();
                        }}
                        title="一次展开本轮全部句子"
                        data-testid="scene-event-reveal-all"
                      >
                        全部展开
                      </button>
                    )}
                  </div>
                );
              })()}

            {isSceneEventFocus && sceneEventPerformance && (
              <div className="wg-focus-avg-footer flex flex-col gap-2">
                {sceneEventError && (
                  <div
                    className="flex items-center justify-between gap-2 rounded-md border border-red-200/16 bg-red-400/[0.07] px-2.5 py-2 text-[11px] leading-relaxed text-red-100/80"
                    data-testid="scene-event-error-banner"
                  >
                    <span className="min-w-0 flex-1">{sceneEventError}</span>
                    {canRetrySceneEventReply && !sceneEventGenerating && (
                      <button
                        type="button"
                        className="wg-thinking-retry-btn shrink-0"
                        data-testid="scene-event-retry-error"
                        onClick={(event) => {
                          event.stopPropagation();
                          retrySceneEventReply();
                        }}
                      >
                        重试
                      </button>
                    )}
                  </div>
                )}
                {sceneEventPerformance.eventResolvedSummary && (
                  <div className="wg-stage-event-resolved" data-testid="stage-event-resolved-banner">
                    <span>事件告一段落：{sceneEventPerformance.eventResolvedSummary}</span>
                  </div>
                )}
                {isSceneEventSettled ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 text-[12px] text-stone-100/56">
                      这段事件已经告一段落，状态变化会保留在当前存档里。
                    </div>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        void closeFocusHotspot(hotspot);
                      }}
                      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-border-gold/28 bg-border-gold/10 px-3 text-[12px] font-semibold text-border-gold transition hover:border-border-gold/50 hover:bg-border-gold/16"
                      data-testid="scene-event-close-after-settle"
                    >
                      <Check className="h-4 w-4" />
                      结束事件
                    </button>
                  </div>
                ) : (
                  <>
                    {scenePhotos && (
                      <div className="mb-2 flex items-center gap-2.5 rounded-md border border-[#e1c48e]/26 bg-[#e1c48e]/[0.07] px-2.5 py-2" data-testid="dialogue-photo">
                        <img src={scenePhotos[0]} alt="已选景物" className="h-14 max-w-28 rounded border border-[#f3ede2]/15 object-contain" />
                        <span className="min-w-0 flex-1 text-xs text-[#f3ede2]/75">已附带景物截图，发送时将一并给她看</span>
                        <button type="button" disabled={sceneEventGenerating} aria-label="移除景物截图" onClick={() => setScenePhotos(undefined)} className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#f3ede2]/55 hover:bg-white/10 hover:text-[#fff3d1]"><X size={14} /></button>
                      </div>
                    )}
                    {inviting && (
                      <div className="mb-2 flex items-center justify-between rounded-md border border-[#e1c48e]/32 bg-[#e1c48e]/10 px-3 py-1.5 text-xs text-[#fff3d1]">
                        <span>邀请 {sceneEventSelectedParticipant?.name} 同行 · 在下方写下理由发送</span>
                        <button type="button" disabled={sceneEventGenerating} onClick={() => setInviting(false)} className="text-[#e1c48e]/80 transition hover:text-[#fff3d1]">取消</button>
                      </div>
                    )}
                    {(() => {
                      const visiblePendingHeadpats = partitionPendingHeadpatsForParticipants(
                        pendingHeadpats,
                        sceneEventPerformance.participants,
                      ).matched;
                      return (
                        <SceneReplyComposer
                          draft={sceneEventInput}
                          options={settings.autoOptions !== false && !inviting && !scenePhotos && !sceneEventError &&
                            isSceneEventLastBeat && !isSceneEventBeatStreaming ? sceneEventPerformance.suggestedActions : undefined}
                          disabled={!canSubmitSceneEventReply || allStageCharactersDeparted}
                          generating={sceneEventGenerating}
                          plain={isPlainDialoguePerformance}
                          hasPendingAttachment={visiblePendingHeadpats.length > 0}
                          placeholder={sceneEventGenerating
                              ? headpatNotice || resolveSceneEventGeneratingPlaceholder(
                                  sceneEventGeneratingMode,
                                  sceneEventGeneratingMode === "proactive"
                                    ? sceneEventGeneratingSpeakerName ||
                                        (isGroupAddresseeSelected
                                          ? "大家"
                                          : sceneEventSelectedParticipant?.name)
                                    : isGroupAddresseeSelected
                                      ? "大家"
                                      : sceneEventSelectedParticipant?.name,
                                )
                              : allStageCharactersDeparted ? "对方已经离开此处"
                                : inviting ? "说说为什么想一起走…"
                                : selectedInventoryNames ? `${selectedSceneEventReplyHint}… 已带上：${selectedInventoryNames}`
                                  : `${selectedSceneEventReplyHint}…`}
                            onSubmit={() => void submitSceneEventReply(hotspot, {
                              scenePhotos,
                              selectedParticipantId: isGroupAddresseeSelected
                                ? GROUP_ADDRESSEE_ID
                                : sceneEventSelectedParticipant?.id,
                              followIntent: inviting ? "invite" : undefined,
                              onDelivered: () => { setScenePhotos(undefined); setInviting(false); },
                            })}
                            onClose={() => inviting ? setInviting(false) : void closeFocusHotspot(hotspot, true)}
                          />
                      );
                    })()}
                    {(isPlainDialoguePerformance || activeDailyEventHere || selectableCharacterParticipants.length > 0) && (
                      <div
                        ref={replyLengthPopoverRef}
                        className="relative mt-2 flex flex-wrap items-center justify-between gap-1"
                      >
                        {isPlainDialoguePerformance && <button
                          type="button"
                          data-testid="dialogue-length-toggle"
                          onClick={(event) => {
                            event.stopPropagation();
                            playUiSound(replyLengthPopoverOpen ? "close" : "open");
                            setReplyLengthPopoverOpen((open) => !open);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11.5px] transition ${
                            currentDialogueCharTarget > 0 || replyLengthPopoverOpen
                              ? "text-[#e4c37b] hover:bg-[#e1c48e]/10"
                              : "text-[#d8d0c2]/52 hover:bg-white/[0.04] hover:text-[#f4ece0]/85"
                          }`}
                          title="调整回复方式与字数（同步到文本模型设置）"
                        >
                          <span>
                            {DIALOGUE_STYLES[dialogueStyle].label} · {replyMinimum ? `${replyMinimum} 字起` : "自然长度"} ▾
                          </span>
                        </button>}
                        <AutoOptionsToggle enabled={settings.autoOptions !== false} onChange={(autoOptions) =>
                          setSettings((prev) => ({ ...prev, autoOptions }))} />
                        {updateDailyChronicleSettings && <StoryPreferenceButton
                          value={dailyChronicle.narratorPreference}
                          event={eventForSpeakers(activeDailyEventHere, selectableCharacterParticipants,
                            isGroupAddresseeSelected ? GROUP_ADDRESSEE_ID : sceneEventSelectedParticipant?.id)}
                          disabled={sceneEventGenerating}
                          onSave={(narratorPreference, eventPreference) => updateDailyChronicleSettings({ narratorPreference, eventPreference })}
                        />}
                        {isPlainDialoguePerformance && replyLengthPopoverOpen && (
                          <div
                            data-testid="dialogue-length-popover"
                            onClick={(event) => event.stopPropagation()}
                            className="absolute bottom-full left-0 right-0 z-40 mb-2 max-h-[55vh] overflow-y-auto rounded-lg border border-[#d5b474]/30 bg-[#0b0d12]/96 p-3.5 text-left shadow-[0_18px_44px_rgba(0,0,0,0.72)] backdrop-blur-xl"
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-[#f3ede2]/10 pb-2">
                              <span className="font-serif text-[13px] font-medium tracking-[0.05em] text-[#fbf6ec]">
                                回复方式与字数
                              </span>
                              <div className="flex items-center gap-2">
                                {currentDialogueCharTarget > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => updateDialogueCharTargetSetting(0)}
                                    className="text-[11px] text-[#d8d0c2]/65 transition hover:text-[#e4c37b]"
                                  >
                                    重置字数
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label="关闭回复方式与字数设置"
                                  onClick={() => setReplyLengthPopoverOpen(false)}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#f3ede2]/14 bg-white/[0.04] text-[#f3ede2]/72 transition hover:border-[#e1c48e]/50 hover:text-[#fff3d1]"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                            <div className="mt-2.5">
                              <DialogueStyleControl value={dialogueStyle} target={currentDialogueCharTarget} onChange={(next) =>
                                setSettings((prev) => ({ ...prev, dialogueStyle: next }))} />
                            </div>
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {[
                                { label: "默认", value: 0 },
                                { label: "80字", value: 80 },
                                { label: "200字", value: 200 },
                                { label: "400字", value: 400 },
                                { label: "700字", value: 700 },
                              ].map((preset) => {
                                const active = currentDialogueCharTarget === preset.value;
                                return (
                                  <button
                                    key={preset.value}
                                    type="button"
                                    data-testid={`dialogue-length-preset-${preset.value}`}
                                    onClick={() => {
                                      playUiSound("click");
                                      updateDialogueCharTargetSetting(preset.value);
                                    }}
                                    className={`rounded border px-2 py-1 text-[11.5px] transition ${
                                      active
                                        ? "border-[#e1c48e]/60 bg-[#e1c48e]/16 text-[#fff3d1]"
                                        : "border-[#f3ede2]/12 bg-white/[0.03] text-[#f3ede2]/72 hover:border-[#e1c48e]/38 hover:text-[#fff3d1]"
                                    }`}
                                  >
                                    {preset.label}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="mt-3 flex items-center gap-2.5">
                              <input
                                type="range"
                                min={0}
                                max={MAX_DIALOGUE_CHARS}
                                step={20}
                                value={currentDialogueCharTarget}
                                aria-label="每轮正文下限字数滑条"
                                onChange={(event) => updateDialogueCharTargetSetting(Number(event.target.value))}
                                className="min-w-0 flex-1 accent-[#e1c48e] cursor-pointer"
                              />
                              <div className="flex shrink-0 items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={MAX_DIALOGUE_CHARS}
                                  step={10}
                                  value={currentDialogueCharTarget || ""}
                                  placeholder="默认"
                                  aria-label="每轮正文下限字数输入"
                                  data-testid="dialogue-length-input"
                                  onChange={(event) =>
                                    updateDialogueCharTargetSetting(
                                      event.target.value.trim() ? Number(event.target.value) : 0,
                                    )
                                  }
                                  className="w-16 rounded border border-[#f3ede2]/16 bg-black/45 px-2 py-1 text-right text-xs tabular-nums text-[#fbf6ec] outline-none focus:border-[#e1c48e]/60"
                                />
                                <span className="text-[11px] text-[#d8d0c2]/55">字</span>
                              </div>
                            </div>
                            <p className="mt-2 text-[10.5px] leading-relaxed text-[#d8d0c2]/48">
                              字数为台词、动作和旁白合计的下限。下一轮生效。
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

          </div>

          <AnimatePresence>
            {focusInfoPanel === "character" && showFocusCharacterStatus && (
              <motion.div
                key="focus-character-status-panel"
                data-testid="focus-character-status-panel"
                initial={{ opacity: 0, x: 18, scale: 0.985 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 12, scale: 0.985 }}
                transition={{ duration: 0.18 }}
                className="wg-focus-side-panel pointer-events-auto absolute top-[64px] z-[69] w-[min(360px,calc(100vw-1.5rem))] overflow-hidden rounded-[6px] border border-[#f3ede2]/12 bg-[#0b0c10]/92 text-left shadow-[0_24px_70px_rgba(0,0,0,0.62)] backdrop-blur-xl"
                style={{
                  right: useCompactRightDock && !isMobileViewport ? `${Math.max(dialogueDrawerTargetWidth, 432) + 16}px` : "16px",
                }}
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3 border-b border-white/10 px-3.5 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.16em] text-border-gold/72">
                      <UserRound className="h-3.5 w-3.5" />
                      角色状态
                    </div>
                    <div className="mt-1 truncate text-sm font-semibold text-stone-50">
                      {focusCharacterState?.name || selectedSceneEventTargetName}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {focusCharacterId && worldCharacters[focusCharacterId] && (
                      <button
                        type="button"
                        onClick={() => void openQuickCharacterEditor(focusCharacterId)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-border-gold/30 bg-border-gold/10 px-2 text-[11px] font-medium text-[#e8c77a] transition hover:border-border-gold/60 hover:bg-border-gold/18"
                        title="编辑该人物设定、立绘，或把她画进当前全景"
                        data-testid="focus-status-edit-character"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>编辑 / 入景</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedInventoryItemId(null);
                        setFocusInfoPanel(null);
                      }}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-white/48 transition hover:text-white"
                      title="关闭角色状态"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="stream-scroll wg-focus-side-panel-body wg-focus-side-panel-body--status max-h-[48dvh] overflow-y-auto p-3">
                  {renderSceneEventCharacterStatusSelector()}
                  {canPromoteFocusCharacter && focusCharacterId && (
                    <button
                      type="button"
                      className="mb-3 flex w-full items-center justify-between gap-3 rounded-lg border border-cyan-200/20 bg-cyan-300/[0.075] px-3 py-2 text-left transition hover:border-cyan-100/34 hover:bg-cyan-300/[0.12]"
                      data-testid="focus-promote-character-button"
                      onClick={(event) =>
                        requestFocusCharacterPromotion(
                          focusCharacterId,
                          focusCharacterState?.name || selectedSceneEventTargetName,
                          event,
                        )
                      }
                    >
                      <span className="min-w-0">
                        <span className="block text-[12px] font-semibold text-cyan-50/86">
                          升格为长期人物
                        </span>
                        <span className="mt-0.5 block text-[10px] leading-relaxed text-cyan-50/46">
                          让这个角色进入长期记录，后续可补完整档案、立绘库和个人地点。
                        </span>
                      </span>
                      <UserRound className="h-4 w-4 shrink-0 text-cyan-100/74" />
                    </button>
                  )}
                  {focusCharacterFacts.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-1.5">
                      {focusCharacterFacts.map((fact) => (
                        <span
                          key={`${fact.label}:${fact.value}`}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px]"
                        >
                          <span className="shrink-0 text-stone-100/38">{fact.label}</span>
                          <span className="min-w-0 truncate text-stone-100/72">{fact.value}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {characterStatusItems.length > 0 ? (
                    <div className="space-y-2">
                      {characterStatusItems
                        .slice(0, 10)
                        .map((item, index) =>
                          renderFocusCharacterStatusItem(item, index, focusCharacterState),
                        )}
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-white/38">
                      暂无角色状态
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {focusInfoPanel === "inventory" && (canStartStageInteraction || isSceneEventFocus) && (
              <motion.div
                key="focus-inventory-panel"
                data-testid="focus-inventory-panel"
                data-dialogue-composer="true"
                initial={{ opacity: 0, x: 18, scale: 0.985 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 12, scale: 0.985 }}
                transition={{ duration: 0.18 }}
                className="wg-focus-side-panel pointer-events-auto absolute top-[64px] z-[69] w-[min(420px,calc(100vw-1.5rem))] overflow-hidden rounded-[6px] border border-[#f3ede2]/12 bg-[#0b0c10]/92 text-left shadow-[0_24px_70px_rgba(0,0,0,0.62)] backdrop-blur-xl"
                style={{
                  right: useCompactRightDock && !isMobileViewport ? `${Math.max(dialogueDrawerTargetWidth, 432) + 16}px` : "16px",
                }}
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3 border-b border-white/10 px-3.5 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.16em] text-border-gold/72">
                      <Package className="h-3.5 w-3.5" />
                      玩家背包
                    </div>
                    <div className="mt-1 truncate text-sm text-stone-100/62">
                      {isSceneEventFocus
                        ? selectedSceneEventTargetHint || "选择道具后，在回应里写给谁/怎么用"
                        : isDialogue
                          ? "给对方看、赠送、交易或使用"
                          : "选择后，在互动里写清楚怎么使用"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedInventoryItemId(null);
                      setFocusInfoPanel(null);
                    }}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-white/48 transition hover:text-white"
                    title="关闭背包"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="stream-scroll wg-focus-side-panel-body wg-focus-side-panel-body--inventory max-h-[52dvh] overflow-y-auto p-3">
                  {isSceneEventFocus && (
                  <div className="mb-3 rounded-lg border border-border-gold/14 bg-border-gold/[0.055] px-3 py-2 text-[11px] leading-relaxed text-stone-100/62">
                      {renderSceneEventParticipantSelector(true)}
                      <div>
                        {selectedSceneEventInventoryHint ||
                          `选中道具后，在下方回应里写清楚“给谁、怎么用、想交换什么”。如果只写“给她/递过去”，系统会优先按当前舞台目标理解：${selectedSceneEventTargetName}${
                            selectedSceneEventTargetKindLabel ? `（${selectedSceneEventTargetKindLabel}）` : ""
                          }。`}
                      </div>
                    </div>
                  )}
                  {worldState.money.amount > 0 && (
                    <div className="mb-2 rounded-lg border border-border-gold/18 bg-border-gold/[0.06] p-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          data-testid={moneySelected ? "focus-money-item-selected" : "focus-money-item"}
                          onClick={() => toggleFocusInventoryItem(hotspot.id, WORLD_MONEY_ITEM_ID)}
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition ${
                            moneySelected
                              ? "border-border-gold/50 bg-border-gold/16 text-border-gold"
                              : "border-white/10 bg-black/18 text-stone-100/58 hover:border-border-gold/28 hover:text-stone-100"
                          }`}
                          title={moneySelected ? "取消携带金钱" : "携带金钱"}
                        >
                          {moneySelected ? <Check className="h-4 w-4" /> : <Coins className="h-4 w-4" />}
                        </button>
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border-gold/16 bg-black/24">
                          <img
                            src={worldMoneyVisualUrl}
                            alt={moneyName}
                            className="h-full w-full object-contain"
                            draggable={false}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => openInventoryItemInteraction(WORLD_MONEY_ITEM_ID)}
                          className="min-w-0 flex-1 text-left"
                          title={`查看：${moneyName}`}
                        >
                          <div className="truncate text-sm font-semibold text-stone-50">
                            {moneyName}
                          </div>
                          <div className="text-[11px] text-white/42">
                            持有 {worldState.money.amount}
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setFocusInventoryQuantity(
                                hotspot.id,
                                WORLD_MONEY_ITEM_ID,
                                selectedMoneyQuantity - 1,
                                worldState.money.amount,
                              )
                            }
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-black/18 text-white/52 transition hover:text-white"
                            title="减少数量"
                          >
                            -
                          </button>
                          <input
                            value={selectedMoneyQuantity}
                            onChange={(event) =>
                              setFocusInventoryQuantity(
                                hotspot.id,
                                WORLD_MONEY_ITEM_ID,
                                Number(event.target.value),
                                worldState.money.amount,
                              )
                            }
                            className="h-7 w-14 rounded-md border border-white/10 bg-black/22 text-center text-xs text-stone-50 outline-none"
                            inputMode="numeric"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setFocusInventoryQuantity(
                                hotspot.id,
                                WORLD_MONEY_ITEM_ID,
                                selectedMoneyQuantity + 1,
                                worldState.money.amount,
                              )
                            }
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-black/18 text-white/52 transition hover:text-white"
                            title="增加数量"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {availableInventoryItems.length === 0 && worldState.money.amount <= 0 ? (
                    <div className="py-10 text-center text-sm text-white/35">
                      暂无物品
                    </div>
                  ) : availableInventoryItems.length > 0 ? (
                    <div className="grid gap-2">
                      {availableInventoryItems.map((item) => {
                        const itemVisual = getInventoryItemVisual(item);
                        const selected = selectedInventoryIds.includes(item.id);
                        const selectedQuantity = Math.min(
                          item.quantity,
                          Math.max(1, Math.floor(Number(selectedInventoryQuantities[item.id]) || 1)),
                        );
                        return (
                          <div
                            role="button"
                            tabIndex={0}
                            key={item.id}
                            onClick={() => toggleFocusInventoryItem(hotspot.id, item.id)}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" && event.key !== " ") return;
                              event.preventDefault();
                              toggleFocusInventoryItem(hotspot.id, item.id);
                            }}
                            className={`w-full rounded-lg border p-2.5 text-left transition ${
                              selected
                                ? "border-border-gold/34 bg-border-gold/[0.07]"
                                : "border-white/10 bg-white/[0.035] hover:border-border-gold/20 hover:bg-border-gold/[0.035]"
                            }`}
                            data-testid={selected ? "focus-inventory-card-selected" : "focus-inventory-card"}
                            data-inventory-item-id={item.id}
                            title={selected ? `取消携带：${item.name}` : `携带：${item.name}`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                data-testid={selected ? "focus-inventory-item-selected" : "focus-inventory-item"}
                                data-inventory-item-id={item.id}
                                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition ${
                                  selected
                                    ? "border-border-gold/50 bg-border-gold/16 text-border-gold"
                                    : "border-white/10 bg-black/18 text-stone-100/58 hover:border-border-gold/28 hover:text-stone-100"
                                }`}
                                title={selected ? `取消携带：${item.name}` : `携带：${item.name}`}
                              >
                                {selected ? <Check className="h-4 w-4" /> : <Package className="h-4 w-4" />}
                              </span>
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  openInventoryItemInteraction(item.id);
                                }}
                                className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-white/10 bg-black/24"
                                title={`查看：${item.name}`}
                              >
                                {itemVisual ? (
                                  <img
                                    src={itemVisual}
                                    alt={item.name}
                                    className="h-full w-full object-contain"
                                    draggable={false}
                                  />
                                ) : (
                                  <Package className="h-5 w-5 text-white/30" />
                                )}
                              </button>
                              <div className="min-w-0 flex-1 text-left">
                                <div className="truncate text-sm font-semibold text-stone-50">
                                  {item.name}
                                </div>
                                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-white/42">
                                  <span>{item.type || "common"}</span>
                                  <span>持有 x{item.quantity}</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  openInventoryItemInteraction(item.id);
                                }}
                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-black/18 text-white/46 transition hover:border-border-gold/24 hover:text-border-gold"
                                title={`查看：${item.name}`}
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setFocusInventoryQuantity(
                                      hotspot.id,
                                      item.id,
                                      selectedQuantity - 1,
                                      item.quantity,
                                    );
                                  }}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-black/18 text-white/52 transition hover:text-white"
                                  title="减少数量"
                                >
                                  -
                                </button>
                                <input
                                  value={selectedQuantity}
                                  onClick={(event) => event.stopPropagation()}
                                  onChange={(event) =>
                                    setFocusInventoryQuantity(
                                      hotspot.id,
                                      item.id,
                                      Number(event.target.value),
                                      item.quantity,
                                    )
                                  }
                                  className="h-7 w-12 rounded-md border border-white/10 bg-black/22 text-center text-xs text-stone-50 outline-none"
                                  inputMode="numeric"
                                />
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setFocusInventoryQuantity(
                                      hotspot.id,
                                      item.id,
                                      selectedQuantity + 1,
                                      item.quantity,
                                    );
                                  }}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-black/18 text-white/52 transition hover:text-white"
                                  title="增加数量"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                            {item.description && (
                              <div className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-white/42">
                                {item.description}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </motion.div>
      </motion.div>
    );
  };

  const renderRuntimeEventCue = (panoramaPosition: PanoramaViewState) => {
    if (!runtimeEventVisibleCue) return null;

    const targetHotspot = runtimeEventVisibleCue.hotspotId
      ? sceneHotspots.find((hotspot) => hotspot.id === runtimeEventVisibleCue.hotspotId)
      : null;
    const viewport = sceneViewportRef.current;
    const viewportWidth = viewport?.clientWidth || 1;
    const viewportHeight = viewport?.clientHeight || 1;
    const hotspotWorldPosition = targetHotspot
      ? getHotspotWorldPosition(targetHotspot, hotspotsById)
      : null;
    const projected = hotspotWorldPosition
      ? (
          panoramaProjection
            ? panoramaProjection.project(hotspotWorldPosition)
            : projectPanoramaPosition(
                hotspotWorldPosition,
                panoramaPosition,
                viewportWidth,
                viewportHeight,
              )
        )
      : null;
    const left = projected?.visible
      ? Math.min(viewportWidth - 170, Math.max(170, projected.x))
      : viewportWidth / 2;
    const top = projected?.visible
      ? Math.min(viewportHeight - 128, Math.max(104, projected.y + 72))
      : Math.min(viewportHeight - 128, Math.max(104, viewportHeight * 0.28));

    return (
      <motion.div
        key={runtimeEventVisibleCue.cueId}
        data-testid="runtime-event-cue"
        data-runtime-event-hotspot-id={runtimeEventVisibleCue.hotspotId}
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: 0.18 }}
        className="pointer-events-auto absolute z-[47] w-[min(340px,calc(100vw-2rem))] -translate-x-1/2 rounded-lg border border-border-gold/24 bg-[#070807]/82 px-3.5 py-3 text-left text-stone-100/90 shadow-[0_18px_46px_rgba(0,0,0,0.5)] backdrop-blur-md"
        style={{ left, top }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <div className="min-w-0 text-[9px] font-semibold tracking-[0.18em] text-border-gold/62">
            场景事件
          </div>
          <button
            type="button"
            className="shrink-0 rounded-full p-0.5 text-white/42 transition hover:bg-white/10 hover:text-white/86"
            title="收起"
            onClick={(event) => {
              event.stopPropagation();
              setRuntimeEventVisibleCue(null);
            }}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
        <div className="mb-1 truncate text-[12px] font-semibold text-border-gold/88">
          {runtimeEventVisibleCue.title}
        </div>
        <div className="max-h-[112px] overflow-y-auto whitespace-pre-wrap text-[12px] leading-relaxed text-stone-100/86">
          {runtimeEventVisibleCue.line}
        </div>
      </motion.div>
    );
  };

  const renderOpeningPerformanceGate = () => {
    const cue = pendingOpeningPerformanceCue;
    if (!cue) return null;
    const title = cleanRuntimeEventText(cue.title || cue.anchorName || "开局演出", 80);
    const line = getRuntimeEventLine(cue);
    const preview = line.split(/\n+/).find(Boolean) || "场景已经准备好了。";

    return (
      <OpeningPerformanceGate
        id={cue.id}
        title={title}
        preview={preview}
        onStart={startOpeningPerformanceCue}
      />
    );
  };

  // Play mode: exits and characters use the program-drawn markers (SceneMarkers, G42).
  // Creator mode shows the same markers as players (G56); the editable chips come back only when
  // the creator turns them on in settings. Hotspots still generating or failed keep their chips too.
  const useSceneMarkers =
    (!isCreatorMode || settings.creatorEditableHotspotLabels !== true) &&
    settings.enablePanorama !== false && Boolean(panoramaProjection?.projectFront);
  const markerExits = useSceneMarkers
    ? sceneHotspots.filter((hotspot) =>
        (hotspot.type === "entrance" || hotspot.type === "return") &&
        hotspot.generationStatus !== "generating" &&
        hotspot.generationStatus !== "failed")
    : [];
  const visiblePatchIds = new Set(
    displayCompositionHotspots.filter((hotspot) => hotspot.patchVisible !== false).map((hotspot) => hotspot.id),
  );
  const markerCharacters: SceneMarkerCharacter[] = useSceneMarkers
    ? sceneHotspots.flatMap((hotspot) => {
        if (hotspot.type !== "dialogue" || !hotspot.linkedPatchHotspotId) return [];
        const patch = hotspotsById.get(hotspot.linkedPatchHotspotId);
        if (!patch?.patchImageUrl || !patch.patchTextureRect || !visiblePatchIds.has(patch.id)) return [];
        return [{ hotspot, patch, name: patch.characterName || hotspot.characterName || getHotspotDisplayLabel(hotspot) }];
      })
    : [];
  const markerHotspotIds = new Set([
    ...markerExits.map((hotspot) => hotspot.id),
    ...markerCharacters.map((character) => character.hotspot.id),
  ]);

  const renderSceneHotspots = (panoramaPosition: PanoramaViewState) => {
    if (!sceneHotspots.length || regionSelectMode) return null;

    const viewport = sceneViewportRef.current;
    const viewportWidth = viewport?.clientWidth || 1;
    const viewportHeight = viewport?.clientHeight || 1;
    return (
      <div className="absolute inset-0 z-30 pointer-events-none">
        {useSceneMarkers && (
          <SceneMarkers
            cache={sceneMarkerCache}
            activateReticleRef={activateReticleRef}
            onButtonAim={setHoveredHotspotId}
            projection={panoramaProjection}
            viewKey={panoramaPosition}
            hostRef={sceneViewportRef}
            baseImageUrl={effectiveCurrentImageUrl}
            exits={markerExits}
            characters={markerCharacters}
            onActivate={activateRenderedHotspot}
            suspended={Boolean(sceneEventPerformance)}
          />
        )}
        {sceneHotspots.map((hotspot, index) => {
          const isExpanded = expandedHotspotIds.includes(hotspot.id);
          const isFocusedHotspot = focusHotspotId === hotspot.id;
          const canStartStageInteraction = canHotspotStartStageInteraction(hotspot);
          const isDialogueOpen =
            activeDialogueHotspotId === hotspot.id &&
            !isFocusedHotspot &&
            !canStartStageInteraction;
          if (markerHotspotIds.has(hotspot.id) && !isDialogueOpen && !isExpanded && !isFocusedHotspot) return null;
          const isPanoramaPlacementRequired =
            settings.enablePanorama !== false && !isCreatorMode;
          const hotspotWorldPosition =
            settings.enablePanorama !== false
              ? getHotspotWorldPosition(hotspot, hotspotsById)
              : null;
          if (isPanoramaPlacementRequired && !hotspotWorldPosition) return null;
          const projected = hotspotWorldPosition
            ? (
                panoramaProjection
                  ? panoramaProjection.project(hotspotWorldPosition)
                  : projectPanoramaPosition(
                      hotspotWorldPosition,
                      panoramaPosition,
                      viewportWidth,
                      viewportHeight,
                    )
              )
            : projectHotspotScreenPosition(
                hotspot,
                viewportWidth,
                viewportHeight,
              );
          if (!projected) return null;
          if (!projected.visible) return null;
          const isNote = hotspot.type === "note";
          const isPatch = hotspot.type === "visual_patch";
          const isDialogue = hotspot.type === "dialogue";
          const isCurrentCharacterPatch =
            isCreatorMode &&
            isPatch &&
            Boolean(hotspot.characterStatePackageId);
          const isCreatorCharacterPatchHidden =
            hotspot.creatorPatchVisibleOverride === false;
          const spatialCharacterEntry = isDialogue
            ? findWorldCharacterEntryForHotspot(hotspot, worldCharacters)
            : null;
          const spatialCharacterState = spatialCharacterEntry?.[1];
          const spatialCharacterPortrait =
            getActiveCharacterPortraitVariant(spatialCharacterState) ||
            getSelectedCharacterPortraitVariants(spatialCharacterState)[0];
          const spatialCharacterAvatar = getCharacterAvatarImage(spatialCharacterState);
          const spatialPortraitImage =
            isDialogue &&
            hotspot.focusDisplayMode === "dialogue-bust"
              ? getCharacterReferenceDisplayImage(gameplayBasePortrait(undefined, spatialCharacterState)) ||
                hotspot.focusCutoutImageUrl ||
                spatialCharacterPortrait?.cutoutImage ||
                spatialCharacterPortrait?.image ||
                spatialCharacterAvatar
              : undefined;
          const spatialPickupImage =
            hotspot.pickupMode === "allowed" &&
            hotspot.objectClass === "independent" &&
            !hotspot.pickedUpAt
              ? hotspot.focusCutoutImageUrl
              : undefined;
          const spatialOverlayKind = spatialPortraitImage
            ? "character"
            : spatialPickupImage
              ? "pickup"
              : undefined;
          const spatialOverlayImage = spatialPortraitImage || spatialPickupImage;
          const hotspotDisplayLabel = getHotspotDisplayLabel(hotspot);
          const visibleHotspotLabel =
            hotspot.type === "entrance" || hotspot.type === "return" || hotspot.type === "dialogue"
              ? getHotspotUiLabel(hotspot)
              : spatialOverlayImage || isFocusVisualCharacterTarget(hotspot)
                ? (hotspot.characterName || hotspot.entityName || hotspotDisplayLabel)
                .replace(/^互动\s*/, "")
                .trim() || hotspotDisplayLabel
                : hotspotDisplayLabel;
          const spatialPortraitStageSettings = spatialCharacterState
            ? getPortraitStageSettingsForCharacterFromRecord(
                worldExtensions.portraitStageSettingsByCharacterKey,
                spatialCharacterState,
              )
            : defaultPortraitStageSettings;
          const spatialPortraitScale = spatialPortraitImage
            ? Math.min(
                1.8,
                Math.max(
                  0.45,
                  getPanoramaCharacterFootprintScale(hotspot) *
                    spatialPortraitStageSettings.scale *
                    getWorldCharacterHeightScale(spatialCharacterState?.heightCm),
                ),
              )
            : 1;
          const spatialPickupScale = spatialPickupImage
            ? Math.min(1.16, Math.max(0.72, ((hotspot.width || 0.12) / 0.12) * 0.88))
            : 1;
          const spatialCharacterReferenceHeight =
            getPanoramaCharacterReferenceHeightPx(viewportHeight);
          const currentHorizontalFov = panoramaPosition.horizontalFov || Math.PI * 0.62;
          const currentVerticalFov =
            panoramaPosition.verticalFov ||
            currentHorizontalFov * (viewportHeight / Math.max(1, viewportWidth));
          const spatialBillboardScale =
            spatialOverlayImage && hotspotWorldPosition
              ? getPanoramaOverlayBillboardScale({
                  deltaYaw: shortestYawDelta(panoramaPosition.yaw, hotspotWorldPosition.yaw),
                  deltaPitch: hotspotWorldPosition.pitch - panoramaPosition.pitch,
                  verticalFov: currentVerticalFov,
                })
              : 1;
          // 她已经在台上（正在对话或跟着你）时，全景里不再画她的贴片和人物点，避免同一个人出现两次。
          // 框选新建的人物热点只带名字（id 是按名字算的 char_xxx），要按名字回到世界人物再比。
          const hotspotCharacterId =
            (isDialogue ? spatialCharacterEntry : findWorldCharacterEntryForHotspot(hotspot, worldCharacters))?.[0] ||
            getHotspotWorldCharacterId(hotspot);
          if (hotspotCharacterId && stageCharacterIds.has(hotspotCharacterId)) return null;
          const dialoguePages = isDialogue
            ? buildDialoguePages(hotspot.dialogueHistory || [])
            : [];
          const dialoguePageIndex = dialoguePages.length
            ? Math.min(
                dialoguePages.length - 1,
                Math.max(0, dialoguePageByHotspot[hotspot.id] ?? dialoguePages.length - 1),
              )
            : 0;
          const dialoguePage = dialoguePages[dialoguePageIndex] || null;
          const dialogueCharacterProfile = isDialogue
            ? findScenarioCharacterProfileForHotspot(activeScenario, hotspot)
            : undefined;
          const dialoguePortraitVariant = isDialogue
            ? resolveDialoguePortraitVariant(dialogueCharacterProfile, hotspot, dialoguePage, worldExtensions, worldCharacters)
            : null;
          const presentation = getHotspotPresentation(hotspot, isExpanded);
          const IconComponent = presentation.Icon;
          const placement = getHotspotScreenPlacement(projected, viewportWidth, viewportHeight);
          const left = placement.left;
          const top = placement.top;
          const dialogueBubbleSettings = getDialogueBubbleSettings(hotspot);
          const dialogueBubbleWidth = Math.min(
            dialogueBubbleSettings.width + (dialoguePortraitVariant ? 116 : 0),
            Math.max(260, viewportWidth - 32),
          );
          const isDialogueComposerOpen = dialogueComposerHotspotId === hotspot.id;
          const dialogueBubbleHeight = dialogueToolsOpen
            ? isDialogueComposerOpen
              ? 252
              : 216
              : isDialogueComposerOpen
                ? dialoguePage
                  ? dialoguePortraitVariant
                    ? 264
                    : 236
                  : dialoguePortraitVariant
                    ? 230
                    : 206
              : dialoguePage
                ? dialoguePortraitVariant
                  ? 218
                  : 184
                : dialoguePortraitVariant
                  ? 178
                  : 142;
          const dialoguePlacement = getDialogueBubblePlacement({
            preferredSide: dialogueBubbleSettings.tailSide,
            anchorX: left,
            anchorY: top,
            width: dialogueBubbleWidth,
            height: dialogueBubbleHeight,
            viewportWidth,
            viewportHeight,
          });
          const dialogueBubbleLeft = dialoguePlacement.left + dialogueBubbleSettings.offsetX;
          const dialogueBubbleTop = dialoguePlacement.top + dialogueBubbleSettings.offsetY;
          const dialogueTailX = Math.min(
            dialogueBubbleWidth - 22,
            Math.max(22, left - dialogueBubbleLeft),
          );
          const dialogueTailY = Math.min(
            dialogueBubbleHeight - 30,
            Math.max(30, top - dialogueBubbleTop),
          );
          const dialogueTailSide = dialoguePlacement.tailSide;
          const showDialogueTail = isDialogueOpen;
          const dialogueBubbleAlpha = Math.min(0.78, Math.max(0, dialogueBubbleSettings.opacity / 118));
          const dialogueGlassStrength = Math.min(1, Math.max(0, dialogueBubbleAlpha / 0.68));
          const dialogueBubbleBackground = `rgba(9, 10, 9, ${dialogueBubbleAlpha})`;
          const dialogueSoftPanelBackground = `rgba(221, 208, 176, ${0.04 * dialogueGlassStrength})`;
          const dialogueInputBackground = `rgba(0, 0, 0, ${0.2 * dialogueGlassStrength})`;
          const hotspotFeedbackKind =
            hotspotFeedbackCue?.id === hotspot.id ? hotspotFeedbackCue.kind : undefined;
          const content = hotspot.content?.trim();
          const isEditing = editingHotspotId === hotspot.id;
          const isDeletePending = pendingDeleteHotspotId === hotspot.id;
          const layerKind = getHotspotLayerKind(hotspot);
          const showHotspotTypeBadge =
            hotspot.generationStatus === "generating" ||
            hotspot.generationStatus === "failed" ||
            !["navigation", "dialogue"].includes(layerKind);
          const isBackstageHotspot =
            isCreatorMode &&
            (hotspot.visible === false ||
              linkedPatchIsHidden(hotspot, hotspotsById) ||
              Boolean(hotspot.characterStatePackageId && hotspot.type === "visual_patch"));
          const creatorHotspotTitle =
            isCreatorMode && hotspot.characterStatePackageId && hotspot.type !== "visual_patch"
              ? "创作者调试：切换到这个角色状态"
              : presentation.title;
          const showUnvisitedMarker = isNavigationHotspotUnvisited(hotspot);
          // G61：游玩时其余的点（框出来的东西、没有人形图的人物、平面模式下的出口）也用同一套小标记：
          // 平时一个不动的小点，鼠标移上去出「名字 · 点击…」小卡。生成中/失败的点、创作者编辑标签照旧。
          const useMarkTag =
            (!isCreatorMode || settings.creatorEditableHotspotLabels !== true) &&
            hotspot.generationStatus !== "generating" &&
            hotspot.generationStatus !== "failed";
          const markKind: MarkerTagKind =
            layerKind === "navigation"
              ? "exit"
              : isDialogue && !["item", "mechanism"].includes(hotspot.entityKind || "")
                ? "talk"
                : "look";
          return (
            <div
              key={hotspot.id}
              className="contents"
            >
              <div
                className="wg-hotspot-stage absolute pointer-events-auto [perspective:900px]"
                style={{
                  left: 0,
                  top: 0,
                  transform: `translate3d(${left}px, ${top}px, 0) scale(${spatialBillboardScale}) translate(-50%, -50%)`,
                  "--wg-hotspot-delay": `${Math.min(index, 10) * 46}ms`,
                  "--wg-hotspot-anchor-x": `${placement.anchorOffsetX}px`,
                  "--wg-hotspot-anchor-y": `${placement.anchorOffsetY}px`,
                  "--wg-hotspot-anchor-length": `${placement.anchorLength}px`,
                  "--wg-hotspot-anchor-angle": placement.anchorAngle,
                  "--wg-hotspot-anchor-end-angle": placement.anchorEndAngle,
                  zIndex: isCurrentCharacterPatch ? 2 : 1,
                } as CSSProperties}
                data-hotspot-shifted={placement.isShifted ? "true" : undefined}
              >
              {!(isDialogue && isDialogueOpen) && (
                <button
                  onPointerDown={(event) => handleHotspotPointerDown(event, hotspot)}
                  onPointerEnter={() => {
                    playUiSound("hover");
                    setHoveredHotspotId(hotspot.id);
                  }}
                  onPointerOver={() => {
                    setHoveredHotspotId((current) => (current === hotspot.id ? current : hotspot.id));
                  }}
                  onPointerLeave={() => setHoveredHotspotId((current) => (current === hotspot.id ? null : current))}
                  onFocus={() => setHoveredHotspotId(hotspot.id)}
                  onBlur={() => setHoveredHotspotId((current) => (current === hotspot.id ? null : current))}
                  onPointerMove={(event) => handleHotspotPointerMove(event, hotspot)}
                  onPointerUp={(event) => handleHotspotPointerUp(event, hotspot)}
                  onClick={(event) => {
                    if (isCreatorMode) return;
                    event.stopPropagation();
                    activateRenderedHotspot(hotspot);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!isCreatorMode) return;
                    beginRenameHotspot(hotspot);
                  }}
                  data-hotspot-kind={layerKind}
                  data-hotspot-id={hotspot.id}
                  data-hotspot-state={hotspot.generationStatus || "ready"}
                  data-hotspot-feedback={hotspotFeedbackKind}
                  data-hotspot-aimed={hoveredHotspotId === hotspot.id ? "true" : undefined}
                  data-hotspot-open={isExpanded || isDialogueOpen || isFocusedHotspot ? "true" : undefined}
                  data-spatial-character={spatialPortraitImage ? "true" : undefined}
                  data-spatial-overlay={spatialOverlayKind}
                  data-testid="scene-hotspot-button"
                  className={useMarkTag
                    ? "wg-hotspot-button wg-hotspot-button--mark relative z-10 cursor-pointer"
                    : `wg-hotspot-button wg-interactive-choice ${
                    layerKind === "navigation"
                      ? "wg-hotspot-role-navigation"
                      : layerKind === "dialogue"
                        ? "wg-hotspot-role-dialogue"
                        : ""
                  } relative z-10 inline-flex max-w-[226px] items-center gap-2 border px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md ${
                    isCreatorMode && hotspotDragId === hotspot.id
                      ? "cursor-grabbing ring-2 ring-border-gold/45"
                      : isCreatorMode
                        ? "cursor-grab"
                        : "cursor-pointer"
                  } ${isBackstageHotspot ? "opacity-55 saturate-75" : ""} ${presentation.buttonClass}`}
                  title={useMarkTag ? undefined : creatorHotspotTitle}
                  aria-label={useMarkTag ? visibleHotspotLabel : undefined}
                >
                  {spatialOverlayImage && (
                    <span
                      className={`wg-spatial-overlay-visual ${
                        spatialOverlayKind === "character"
                          ? "wg-spatial-character-portrait"
                          : "wg-spatial-pickup-object"
                      }`}
                      style={{
                        width: `${Math.round(
                          spatialOverlayKind === "character"
                            ? spatialCharacterReferenceHeight * (190 / 246) * spatialPortraitScale
                            : 132 * spatialPickupScale,
                        )}px`,
                        height: `${Math.round(
                          spatialOverlayKind === "character"
                            ? spatialCharacterReferenceHeight * spatialPortraitScale
                            : 132 * spatialPickupScale,
                        )}px`,
                      }}
                      aria-hidden="true"
                    >
                      <img src={spatialOverlayImage} alt="" draggable={false} />
                    </span>
                  )}
                  {useMarkTag ? (
                    <MarkerTag kind={markKind} name={visibleHotspotLabel} aimed={hoveredHotspotId === hotspot.id} />
                  ) : (
                  <>
                  <span className="wg-hotspot-ring" />
                  <span className="wg-hotspot-anchor" />
                  {showUnvisitedMarker && <span className="wg-hotspot-new-marker" />}
                  <span className={`wg-hotspot-plate-glow ${presentation.glowClass}`} />
                  <span className="wg-hotspot-corner wg-hotspot-corner-tl" />
                  <span className="wg-hotspot-corner wg-hotspot-corner-br" />
                  <span className="wg-hotspot-icon-cell">
                    <IconComponent className="h-3.5 w-3.5 shrink-0" />
                  </span>
                  <span className="wg-hotspot-label truncate">{visibleHotspotLabel}</span>
                  {showHotspotTypeBadge && (
                    <span className={`wg-hotspot-badge ml-0.5 shrink-0 border px-1.5 py-0.5 text-[9px] leading-none ${presentation.badgeClass}`}>
                      {presentation.badge}
                    </span>
                  )}
                  {isCreatorMode && (
                    <span className="wg-hotspot-badge shrink-0 border border-white/10 bg-black/26 px-1.5 py-0.5 text-[9px] leading-none text-white/46">
                      {sceneLayerLabels[layerKind]}
                    </span>
                  )}
                  </>
                  )}
                </button>
              )}

              {isCreatorMode && !(isDialogue && isDialogueOpen) && (
                <button
                  type="button"
                  title="重命名热点"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                  }}
                  onPointerMove={(event) => event.stopPropagation()}
                  onPointerUp={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    beginRenameHotspot(hotspot);
                  }}
                  className="absolute -right-2 -top-2 inline-flex h-5 w-5 items-center justify-center rounded-full border border-white/12 bg-black/62 text-white/58 opacity-80 shadow-[0_8px_18px_rgba(0,0,0,0.42)] backdrop-blur-md transition hover:border-border-gold/35 hover:text-border-gold focus:opacity-100"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}

              {isCurrentCharacterPatch && (
                <button
                  type="button"
                  title={isCreatorCharacterPatchHidden ? "显示人物贴片" : "隐藏人物贴片"}
                  aria-label={isCreatorCharacterPatchHidden ? "显示人物贴片" : "隐藏人物贴片"}
                  aria-pressed={!isCreatorCharacterPatchHidden}
                  data-testid={`creator-character-patch-visibility-${hotspot.id}`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onPointerMove={(event) => event.stopPropagation()}
                  onPointerUp={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    setCreatorPreviewPatchId(null);
                    setCreatorCharacterPatchesVisible(true);
                    updateHotspot(currentScene.id, hotspot.id, {
                      creatorPatchVisibleOverride: isCreatorCharacterPatchHidden,
                    });
                  }}
                  className="absolute -left-2 -top-2 z-20 inline-flex h-5 w-5 items-center justify-center rounded-full border border-cyan-100/22 bg-cyan-950/72 text-cyan-50/78 opacity-90 shadow-[0_8px_18px_rgba(0,0,0,0.42)] backdrop-blur-md transition hover:border-cyan-100/48 hover:text-white focus:opacity-100"
                >
                  {isCreatorCharacterPatchHidden ? (
                    <Eye className="h-3 w-3" />
                  ) : (
                    <EyeOff className="h-3 w-3" />
                  )}
                </button>
              )}

              {isCreatorMode && isPatch && (
                <button
                  type="button"
                  title="删除这个局部改图热点"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                  }}
                  onPointerMove={(event) => event.stopPropagation()}
                  onPointerUp={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    requestDeletePatchHotspot(hotspot);
                  }}
                  className="absolute -right-2 top-10 inline-flex h-5 w-5 items-center justify-center rounded-full border border-red-200/22 bg-red-950/58 text-red-100/70 opacity-78 shadow-[0_8px_18px_rgba(0,0,0,0.42)] backdrop-blur-md transition hover:border-red-100/45 hover:text-red-50 focus:opacity-100"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}

              <AnimatePresence>
                {isCreatorMode && isDeletePending && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.16 }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                    }}
                    onPointerMove={(event) => event.stopPropagation()}
                    onPointerUp={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                    className="absolute left-1/2 top-full z-20 mt-2 flex w-[220px] -translate-x-1/2 flex-col gap-2 rounded-lg border border-red-200/22 bg-[#120608]/88 p-2.5 text-left text-[12px] text-red-50/90 shadow-[0_16px_40px_rgba(0,0,0,0.48)] backdrop-blur-md"
                  >
                    <div className="font-semibold">删除这个局部改图热点？</div>
                    <div className="text-[11px] leading-relaxed text-red-100/64">
                      会移除这个开关，并清理它使用的局部贴片图。
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingDeleteHotspotId(null)}
                        className="rounded-md border border-white/10 bg-black/28 px-2.5 py-1 text-[11px] text-white/72 hover:text-white"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => void confirmDeletePatchHotspot(hotspot)}
                        className="rounded-md border border-red-100/28 bg-red-500/18 px-2.5 py-1 text-[11px] font-semibold text-red-50 hover:bg-red-500/28"
                      >
                        删除
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {isCreatorMode && isEditing && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                    }}
                    onPointerMove={(event) => event.stopPropagation()}
                    onPointerUp={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                    className="absolute left-1/2 top-full mt-2 flex w-[220px] -translate-x-1/2 items-center gap-2 rounded-lg border border-border-gold/24 bg-[#07080c]/88 p-2 shadow-[0_16px_40px_rgba(0,0,0,0.46)] backdrop-blur-md"
                  >
                    <input
                      value={hotspotLabelDraft}
                      onChange={(event) => setHotspotLabelDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") saveHotspotName(hotspot);
                        if (event.key === "Escape") setEditingHotspotId(null);
                      }}
                      onFocus={(event) => event.currentTarget.select()}
                      className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/45 px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/35"
                      autoFocus
                    />
                    <button
                      onClick={() => saveHotspotName(hotspot)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-gold/24 bg-border-gold/12 text-border-gold hover:text-yellow-300"
                      title="保存名称"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {isNote && isExpanded && !isFocusedHotspot && content && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.16 }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                    }}
                    onPointerMove={(event) => event.stopPropagation()}
                    onPointerUp={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      clearHotspotFeedback(hotspot.id);
                      toggleNoteHotspot(hotspot.id);
                    }}
                    className="wg-note-popover absolute left-1/2 top-full mt-2 block w-[min(292px,calc(100vw-2rem))] -translate-x-1/2 origin-top rounded-lg border border-sky-200/20 bg-[#05090f]/72 p-3 text-left text-[12px] leading-relaxed text-slate-100/92 shadow-[0_18px_45px_rgba(0,0,0,0.48)] backdrop-blur-md ring-1 ring-white/5"
                  >
                    <div className="pointer-events-none absolute left-1/2 top-[-8px] h-4 w-4 -translate-x-1/2 rotate-45 border-l border-t border-sky-200/20 bg-[#05090f]/72" />
                    <div className="mb-1 flex items-center justify-between gap-2 text-[9px] font-semibold tracking-[0.18em] text-sky-200/65">
                      <span className="flex items-center gap-2">
                        <span className="h-px w-6 bg-sky-200/35" />
                        {getNoteHotspotPanelTitle(hotspot)}
                      </span>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          clearHotspotFeedback(hotspot.id);
                          toggleNoteHotspot(hotspot.id);
                        }}
                        className="pointer-events-auto rounded-full p-0.5 text-white/45 hover:bg-white/10 hover:text-white/85"
                        title="收起"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="max-h-[210px] overflow-y-auto pr-1 whitespace-pre-wrap">
                      {content}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {isDialogue && isDialogueOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.16 }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                    }}
                    onPointerMove={(event) => event.stopPropagation()}
                    onPointerUp={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                    className="absolute flex origin-top flex-col text-left"
                    style={{
                      left: `calc(50% + ${dialogueBubbleLeft - left}px)`,
                      top: `calc(50% + ${dialogueBubbleTop - top}px)`,
                      width: dialogueBubbleWidth,
                    }}
                  >
                    <div
                      className="wg-dialogue-bubble relative rounded-[6px] border px-3.5 pb-3 pt-2.5 text-stone-100/88"
                      data-testid="dialogue-bubble"
                      data-dialogue-hotspot-id={hotspot.id}
                      data-dragging={dialogueBubbleDragId === hotspot.id ? "true" : undefined}
                      style={{
                        backgroundColor: dialogueBubbleBackground,
                        borderColor: `rgba(197, 183, 145, ${0.2 * dialogueGlassStrength})`,
                        backdropFilter: `blur(${Math.round(10 * dialogueGlassStrength)}px) saturate(0.72)`,
                        boxShadow: `0 14px 30px rgba(0, 0, 0, ${0.36 * dialogueGlassStrength}), 0 0 0 1px rgba(0, 0, 0, ${0.22 * dialogueGlassStrength}), inset 0 1px 0 rgba(255, 244, 214, ${0.055 * dialogueGlassStrength})`,
                        cursor: dialogueBubbleDragId === hotspot.id ? "grabbing" : "grab",
                      }}
                      onPointerDown={(event) =>
                        handleDialogueBubblePointerDown(event, hotspot, dialogueBubbleSettings, {
                          left: dialogueBubbleLeft,
                          top: dialogueBubbleTop,
                          width: dialogueBubbleWidth,
                          height: dialogueBubbleHeight,
                          viewportWidth,
                          viewportHeight,
                        })
                      }
                      onPointerMove={(event) => handleDialogueBubblePointerMove(event, hotspot)}
                      onPointerUp={(event) => handleDialogueBubblePointerUp(event, hotspot)}
                      onPointerCancel={(event) => handleDialogueBubblePointerUp(event, hotspot)}
                    >
                      {showDialogueTail && (
                        <div
                          className={`pointer-events-none absolute ${getDialogueTailWrapperClass(dialogueTailSide)}`}
                          style={{
                            ...(dialogueTailSide === "top" || dialogueTailSide === "bottom"
                              ? { left: dialogueTailX }
                              : { top: dialogueTailY }),
                            filter: `drop-shadow(0 5px 8px rgba(0,0,0,${0.18 * dialogueGlassStrength}))`,
                          }}
                        >
                          <span
                            className="absolute inset-0"
                            style={{
                              backgroundColor: `rgba(197, 183, 145, ${0.18 * dialogueGlassStrength})`,
                              clipPath: getDialogueTailClipPath(dialogueTailSide),
                            }}
                          />
                          <span
                            className="absolute"
                            style={{
                              ...getDialogueTailInnerStyle(dialogueTailSide),
                              backgroundColor: dialogueBubbleBackground,
                              clipPath: getDialogueTailClipPath(dialogueTailSide),
                            }}
                          />
                        </div>
                      )}

                      <div className="mb-1.5 flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-1.5 text-[10px] text-stone-200/44">
                          <MessageCircle className="h-3 w-3 shrink-0 opacity-58" />
                          <button
                            type="button"
                            onClick={() =>
                              setDialoguePageByHotspot((prev) => ({
                                ...prev,
                                [hotspot.id]: Math.max(0, dialoguePageIndex - 1),
                              }))
                            }
                            disabled={!dialoguePages.length || dialoguePageIndex <= 0}
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-stone-200/42 transition hover:bg-border-gold/8 hover:text-border-gold/82 disabled:opacity-18"
                            title="上一页"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <span className="font-mono">
                            {dialoguePages.length ? `${dialoguePageIndex + 1}/${dialoguePages.length}` : "0/0"}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setDialoguePageByHotspot((prev) => ({
                                ...prev,
                                [hotspot.id]: Math.min(dialoguePages.length - 1, dialoguePageIndex + 1),
                              }))
                            }
                            disabled={!dialoguePages.length || dialoguePageIndex >= dialoguePages.length - 1}
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-stone-200/42 transition hover:bg-border-gold/8 hover:text-border-gold/82 disabled:opacity-18"
                            title="下一页"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDialogueToolsOpen((open) => !open)}
                            className="rounded-[3px] p-1 text-stone-200/34 transition hover:bg-border-gold/8 hover:text-border-gold/78"
                            title="互动选项"
                          >
                            <Settings className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDialogueToolsOpen(false);
                              clearHotspotFeedback(hotspot.id);
                              setActiveDialogueHotspotId(null);
                            }}
                            className="rounded-[3px] p-1 text-stone-200/34 transition hover:bg-white/7 hover:text-stone-100/82"
                            title="关闭互动"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div
                        data-dialogue-body="true"
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (isDialogueComposerOpen) {
                            hideDialogueComposer();
                          } else {
                            openDialogueComposer(hotspot.id);
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            openDialogueComposer(hotspot.id);
                          }
                        }}
                        className="wg-dialogue-body cursor-text rounded-[5px] outline-none transition-colors hover:bg-white/[0.018] focus-visible:ring-1 focus-visible:ring-border-gold/22"
                        style={{
                          backgroundColor: isDialogueComposerOpen
                            ? dialogueSoftPanelBackground
                            : "transparent",
                        }}
                        title="回应"
                      >
                        {dialoguePage ? (
                          <div className={dialoguePortraitVariant ? "flex gap-3 px-1 py-1" : "space-y-2 px-1 py-1"}>
                            {dialoguePortraitVariant && (
                              <div className="flex w-[96px] shrink-0 flex-col items-center">
                                <div className="relative h-[148px] w-full overflow-hidden rounded-[5px] border border-border-gold/12 bg-black/24">
                                  <DialogueCharacterPortrait
                                    scenario={activeScenario}
                                    characterId={spatialCharacterEntry?.[1]?.profileId || hotspot.characterId}
                                    portraitId={dialoguePortraitVariant.id}
                                    speechText={dialoguePage.responseRole === "character" ? dialoguePage.characterText : undefined}
                                    src={getCharacterReferenceDisplayImage(dialoguePortraitVariant)}
                                    liveMood={dialoguePage.portraitMood || hotspot.activePortraitMood}
                                    alt={`${dialogueCharacterProfile?.name || hotspot.characterName || hotspot.entityName || "角色"}：${dialoguePortraitVariant.label}`}
                                    className="h-full w-full object-contain object-bottom"
                                  />
                                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/58 to-transparent" />
                                </div>
                                <div className="mt-1 w-full truncate text-center text-[9px] text-border-gold/54">
                                  {dialoguePage.portraitMood || hotspot.activePortraitMood || dialoguePortraitVariant.label || "立绘"}
                                </div>
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-2">
                              {dialoguePage.playerText && (
                                <div
                                  className="inline-flex max-w-full rounded-[3px] border border-border-gold/12 px-2.5 py-1.5 text-[11px] leading-[1.5] text-border-gold/76"
                                  style={{
                                    backgroundColor: `rgba(197, 160, 89, ${0.075 * dialogueGlassStrength})`,
                                  }}
                                >
                                  <span className="mr-1 shrink-0 text-border-gold/48">你的话</span>
                                  <span className="max-h-[38px] overflow-hidden">{dialoguePage.playerText}</span>
                                </div>
                              )}
                              <div className="dialogue-bubble-scroll max-h-[220px] overflow-y-auto whitespace-pre-wrap text-[13px] leading-[1.62] text-stone-100/90">
                                {dialoguePage.characterText}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className={dialoguePortraitVariant ? "flex min-h-[112px] items-center gap-3 px-1 py-1" : "flex min-h-[78px] items-center justify-center text-center text-[20px] leading-relaxed text-stone-200/34"}>
                            {dialoguePortraitVariant && (
                              <div className="relative h-[132px] w-[88px] shrink-0 overflow-hidden rounded-[5px] border border-border-gold/12 bg-black/24">
                                <DialogueCharacterPortrait
                                  scenario={activeScenario}
                                  characterId={spatialCharacterEntry?.[1]?.profileId || hotspot.characterId}
                                  portraitId={dialoguePortraitVariant.id}
                                  src={getCharacterReferenceDisplayImage(dialoguePortraitVariant)}
                                  alt={dialoguePortraitVariant.label}
                                  className="h-full w-full object-contain object-bottom"
                                />
                              </div>
                            )}
                            <span className={dialoguePortraitVariant ? "flex-1 text-center text-[20px] leading-relaxed text-stone-200/34" : ""}>
                              ......
                            </span>
                          </div>
                        )}
                      </div>

                      <AnimatePresence initial={false}>
                        {isDialogueComposerOpen && (
                          <motion.div
                            data-dialogue-composer="true"
                            initial={{ opacity: 0, y: -4, height: 0 }}
                            animate={{ opacity: 1, y: 0, height: "auto" }}
                            exit={{ opacity: 0, y: -4, height: 0 }}
                            transition={{ duration: 0.14 }}
                            className="wg-dialogue-composer overflow-hidden"
                          >
                            <DialogueComposer draft={dialogueInput} inputRef={dialogueInputRef}
                              background={dialogueInputBackground} disabled={isGenerating}
                              onSubmit={() => void submitDialogueMessage(hotspot)} onClose={hideDialogueComposer} />
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {dialogueToolsOpen && (
                        <div
                          data-dialogue-tools="true"
                          className="wg-dialogue-tools mt-2 space-y-2 rounded-[5px] border px-2 py-1.5"
                          style={{
                            backgroundColor: `rgba(0, 0, 0, ${0.18 * dialogueGlassStrength})`,
                            borderColor: `rgba(197, 183, 145, ${0.12 * dialogueGlassStrength})`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="w-8 shrink-0 text-[10px] text-white/42">指向</span>
                            <div
                              className="grid flex-1 grid-cols-5 gap-1 rounded-[4px] border p-0.5"
                              style={{
                                backgroundColor: `rgba(0, 0, 0, ${0.18 * dialogueGlassStrength})`,
                                borderColor: `rgba(197, 183, 145, ${0.1 * dialogueGlassStrength})`,
                              }}
                            >
                              {dialogueBubbleSideOptions.map((option) => {
                                const DirectionIcon = option.Icon;
                                const isSelected =
                                  dialogueBubbleSettings.tailSide === option.value;
                                return (
                                  <button
                                    key={option.value}
                                    type="button"
                                    onClick={() =>
                                      updateDialogueBubbleSettings(hotspot, {
                                        tailSide: option.value,
                                      })
                                    }
                                    className={`inline-flex h-6 min-w-0 items-center justify-center gap-0.5 rounded-[3px] px-1 text-[10px] transition ${
                                      isSelected
                                        ? "text-border-gold/86"
                                        : "text-stone-200/42 hover:bg-white/7 hover:text-stone-100/78"
                                    }`}
                                    style={{
                                      backgroundColor: isSelected
                                        ? `rgba(197, 160, 89, ${0.12 * dialogueGlassStrength})`
                                        : "transparent",
                                      boxShadow: isSelected
                                        ? `0 5px 12px rgba(0,0,0,${0.25 * dialogueGlassStrength})`
                                        : "none",
                                    }}
                                    title={option.title}
                                  >
                                    <DirectionIcon className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{option.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <label className="flex items-center gap-2 text-[10px] text-white/42">
                            <span className="w-8 shrink-0">大小</span>
                            <input
                              type="range"
                              min="280"
                              max="460"
                              step="4"
                              value={dialogueBubbleSettings.width}
                              onInput={(event) =>
                                updateDialogueBubbleSettings(hotspot, {
                                  width: Number(event.currentTarget.value),
                                })
                              }
                              onChange={(event) =>
                                updateDialogueBubbleSettings(hotspot, {
                                  width: Number(event.target.value),
                                })
                              }
                              className="wg-dialogue-range h-1 min-w-0 flex-1"
                              title="调整互动框大小"
                            />
                            <span className="w-8 text-right text-[9px] text-white/32">
                              {dialogueBubbleSettings.width}
                            </span>
                          </label>
                          <label className="flex items-center gap-2 text-[10px] text-white/42">
                            <span className="w-8 shrink-0">透明</span>
                            <input
                              type="range"
                              min="0"
                              max="96"
                              value={dialogueBubbleSettings.opacity}
                              onInput={(event) =>
                                updateDialogueBubbleSettings(hotspot, {
                                  opacity: Number(event.currentTarget.value),
                                })
                              }
                              onChange={(event) =>
                                updateDialogueBubbleSettings(hotspot, {
                                  opacity: Number(event.target.value),
                                })
                              }
                              className="wg-dialogue-range h-1 min-w-0 flex-1"
                              title="调整互动框透明度"
                            />
                            <span className="w-8 text-right text-[9px] text-white/32">
                              {dialogueBubbleSettings.opacity}%
                            </span>
                          </label>
                          <div className="flex items-center justify-between gap-2 text-[10px] text-white/42">
                            <span>位置</span>
                            <button
                              type="button"
                              onClick={() =>
                                updateDialogueBubbleSettings(hotspot, {
                                  offsetX: 0,
                                  offsetY: 0,
                                })
                              }
                              className="rounded-[3px] border border-border-gold/12 bg-white/[0.025] px-2 py-0.5 text-[10px] text-stone-200/48 transition hover:border-border-gold/28 hover:text-border-gold/82"
                            >
                              重置
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderAuthoredSceneActions = () => {
    if (!activeScenario?.dialogueGameplay) return null;
    const actions = (currentScene.hotspots || []).filter((hotspot) =>
      hotspot.visible !== false && (hotspot.type === "entrance" || hotspot.type === "return" || hotspot.gameplayFunction === "rule_action"));
    return (
      <section className="wg-status-group rounded-lg border border-white/9 bg-black/16 p-2.5">
        <div className="mb-2 text-xs font-semibold text-border-gold">{currentScene.title}</div>
        <p className="mb-3 text-xs leading-relaxed text-white/70">{currentScene.narrativeText}</p>
        <div className="flex flex-wrap gap-2">
          {actions.map((hotspot) => {
            const gate = evaluateNavigationGate({ hotspot, scenario: activeScenario, worldState, statusValues, worldCharacters });
            return <button key={hotspot.id} type="button" disabled={isGenerating || Boolean(sceneTransitionCue)}
              className="rounded-md border border-border-gold/30 bg-border-gold/10 px-3 py-2 text-xs text-white/80 transition hover:bg-border-gold/20 disabled:opacity-40"
              onClick={() => {
                if (!gate || gate.available) setStreamCollapsed(true);
                if (hotspot.type !== "entrance" && hotspot.type !== "return") setTransientFocusHotspot(hotspot);
                activateRenderedHotspot(hotspot);
              }}>
              {hotspot.label}
              {gate && !gate.available && <span className="mt-1 block text-[10px] text-amber-200/65">{hotspot.content || gate.availabilityMessage}</span>}
            </button>;
          })}
        </div>
      </section>
    );
  };

  // 台上这些人，全景里就不再画她们的贴片和人物点：一个人只有一个地方。
  const stageCharacterIds = new Set((collectStageEntries() || []).map((entry) => entry.key));

  return <ScreenView>{() => (
    <>
    {reviewDesk && <CreationReviews desk={reviewDesk} syncProfile={writeCharacterDossierToScenario}
      residentInfo={id => {
        const person = worldCharacters[id];
        if (!person) return;
        const scene = person.currentSceneId && scenesById[person.currentSceneId];
        return {
          home: person.homeSceneId ? scenesById[person.homeSceneId]?.title : undefined,
          location: scene ? scene.title : undefined,
          viewDossier: () => {
            setSceneMapOpen(false);
            setSelectedCharacterDossierId(id);
            setWorldPanelOpen("characters");
          },
          viewMap: scene && findIllustratedMapTileForScene(illustratedRegionMaps, scene.id) ? () => {
            setWorldPanelOpen(null);
            setMapEventPreview({ id: `resident:${id}:${scene.id}`, sceneId: scene.id, locationName: scene.title });
            openSceneMapFromDock();
          } : undefined,
        };
      }} />}
    <div
      className={`wg-play-bg wg-exploration-v2 h-[100dvh] w-full bg-[#050505] text-white font-sans flex items-center justify-center selection:bg-border-gold/30 overflow-hidden ${
        isFullscreen ? "p-0" : "p-0 md:p-4"
      }`}
    >
      <div
        ref={gameFrameRef}
        className={`wg-game-frame w-full h-full flex flex-col relative overflow-hidden bg-black transition-all duration-300 ${
          isFullscreen
            ? "max-w-none max-h-none border-0 rounded-none shadow-none"
            : "lg:max-w-[1180px] lg:max-h-[min(760px,100%)] lg:border lg:border-white/10 lg:rounded-2xl lg:shadow-[0_0_50px_rgba(0,0,0,0.8)]"
        }`}
        data-transitioning={sceneTransitionCue ? "push" : undefined}
        data-region-mode={regionSelectMode ? "selecting" : undefined}
        data-generating={isGenerating ? generationPhase || "scene" : undefined}
        data-map-dock-collapsed="true"
        data-top-tools-collapsed={hudCollapseState.topTools ? "true" : undefined}
        data-background-tasks-collapsed={hudCollapseState.backgroundTasks ? "true" : undefined}
      >
        <div className="wg-game-vignette pointer-events-none absolute inset-0 z-10" />

        {CharacterCapacityPanel && characterCapacityTestEnabled && !characterCapacityPreviewSample && (
          <Suspense fallback={null}>
            <CharacterCapacityPanel
              characterCapacitySamples={characterCapacitySamples}
              characterCapacityRunning={characterCapacityRunning}
              characterCapacityMessage={characterCapacityMessage}
              startCharacterCapacityTest={startCharacterCapacityTest}
              startSingleCharacterLayeringQa={startSingleCharacterLayeringQa}
              recutExistingCharacterLayeringQa={recutExistingCharacterLayeringQa}
              recutLatest3840CharacterLayeringQa={recutLatest3840CharacterLayeringQa}
              startCharacterCropAbTest={startCharacterCropAbTest}
              extendCharacterCapacityGroup={extendCharacterCapacityGroup}
              setCharacterCapacityVerdict={setCharacterCapacityVerdict}
              imageResolutionProbeSamples={imageResolutionProbeSamples}
              imageResolutionProbeRunning={imageResolutionProbeRunning}
              imageResolutionProbeMessage={imageResolutionProbeMessage}
              runImageResolutionProbe={runImageResolutionProbe}
              startImageResolutionProbe={startImageResolutionProbe}
              repeatHighestNativeResolution={repeatHighestNativeResolution}
            />
          </Suspense>
        )}

        {import.meta.env.DEV && characterCapacityPreviewSample?.result ? (
          <div
            data-testid="capacity-panorama-preview-toolbar"
            className="absolute left-1/2 top-4 z-[170] w-[min(920px,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border border-white/14 bg-[#0b0d12]/90 p-3 shadow-2xl backdrop-blur-xl"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">3840 重互动场景 · 游戏全景实机</div>
                <div className="mt-0.5 text-[10px] text-white/45">
                  空场景图 + 原版两步裁切后的贴片；拖动画面查看实际旋转与缩放
                </div>
              </div>
              <button
                type="button"
                data-testid="capacity-panorama-preview-close"
                onClick={() => {
                  if (characterCapacityPanoramaQueryEnabled) {
                    window.location.assign("?capacityTest=1");
                    return;
                  }
                  setCharacterCapacityPreviewSampleId(null);
                  setCharacterCapacityPreviewCandidateId(null);
                }}
                className="rounded-lg border border-white/12 px-3 py-1.5 text-[11px] text-white/65 transition hover:bg-white/8 hover:text-white"
              >
                返回实验面板
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="capacity-panorama-preview-clean"
                onClick={() => setCharacterCapacityPreviewCandidateId(null)}
                className={`rounded-full border px-3 py-1.5 text-[11px] transition ${
                  characterCapacityPreviewCandidateId === null
                    ? "border-border-gold/45 bg-border-gold/16 text-border-gold"
                    : "border-white/10 bg-black/25 text-white/52 hover:text-white"
                }`}
              >
                空场景
              </button>
              {characterCapacityPreviewSample.result.candidates.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  data-testid={`capacity-panorama-preview-state-${candidate.id}`}
                  disabled={!candidate.patchImageUrl || !candidate.patchTextureRect}
                  onClick={() => setCharacterCapacityPreviewCandidateId(candidate.id)}
                  className={`rounded-full border px-3 py-1.5 text-[11px] transition disabled:opacity-35 ${
                    characterCapacityPreviewCandidateId === candidate.id
                      ? "border-border-gold/45 bg-border-gold/16 text-border-gold"
                      : "border-white/10 bg-black/25 text-white/52 hover:text-white"
                  }`}
                >
                  {candidate.stateLabel}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <AnimatePresence>
          {restTransition && (
            <motion.div
              key={`rest-${restTransition.sequence}`}
              className="pointer-events-none absolute inset-0 z-[100] overflow-hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 1, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2, times: [0, 0.18, 0.76, 1] }}
            >
              <motion.div
                className="absolute inset-x-0 top-0 h-1/2 bg-black"
                initial={{ y: "-100%" }}
                animate={{ y: ["-100%", "0%", "0%", "-100%"] }}
                transition={{ duration: 2, times: [0, 0.2, 0.72, 1], ease: "easeInOut" }}
              />
              <motion.div
                className="absolute inset-x-0 bottom-0 h-1/2 bg-black"
                initial={{ y: "100%" }}
                animate={{ y: ["100%", "0%", "0%", "100%"] }}
                transition={{ duration: 2, times: [0, 0.2, 0.72, 1], ease: "easeInOut" }}
              />
              <div className="absolute inset-0 z-10 flex items-center justify-center">
                <motion.div
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: [0, 0, 1, 1, 0], y: [5, 5, 0, 0, -4] }}
                  transition={{ duration: 2, times: [0, 0.22, 0.34, 0.72, 1] }}
                  className="text-center"
                >
                  <div className="text-xs font-semibold tracking-[0.2em] text-white/72">
                    {restTransition.reason === "exhausted" ? "精力耗尽" : "休息"}
                  </div>
                  <div className="mt-2 text-sm text-white/48">{restTransition.title}</div>
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <header
          className={`wg-game-hud absolute inset-0 ${
            sceneMapOpen || settingsOpen || dailyModalState.open
              ? "z-40"
              : sceneLightingPopoverOpen || topMenuOpen
                ? "z-[70]"
                : "z-[64]"
          } pointer-events-none transition-opacity duration-200 ${
            followHudHidden ? "invisible opacity-0" : "visible opacity-100"
          }`}
          style={{ inset: 0 }}
        >
          {WORLD_ENERGY_ENABLED && (
            <div
              className="wg-runtime-hud pointer-events-auto absolute flex h-10 w-[140px] -translate-x-1/2 items-center gap-2 rounded-full border border-white/12 bg-black/58 px-3 shadow-[0_10px_28px_rgba(0,0,0,0.38)] backdrop-blur-md"
            >
              <div className="w-full">
                <div className="mb-1 flex items-center justify-between text-[9px] text-white/54">
                  <span className="inline-flex items-center gap-1">
                    <Zap className="h-3 w-3 text-amber-200/80" />
                    精力
                  </span>
                  <span>{runtimeState.energy}/{runtimeState.maxEnergy}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full transition-[width] duration-300 ${
                      energyPercent <= 25 ? "bg-red-300/85" : "bg-amber-200/85"
                    }`}
                    style={{ width: `${energyPercent}%` }}
                  />
                </div>
              </div>
            </div>
          )}
          {!creatorPreviewSession &&
            !sceneMapOpen &&
            !dailyModalState.open &&
            !focusHotspotId &&
            !sceneEventPerformance &&
            !invitation.active &&
            dailyDayPlanning &&
            dailyMapLiveEvents.length === 0 && (
              <div
                data-testid="daily-map-planning-pill"
                className="pointer-events-none absolute left-1/2 top-4 z-[66] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#e7d6b1]/24 bg-[#0b0d12]/80 px-3.5 py-1.5 text-[11.5px] text-[#e9dbb9]/86 shadow-[0_10px_28px_rgba(0,0,0,0.48)] backdrop-blur-xl"
              >
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[#f0cc7c]" />
                <span>正在打听今日大地图上的动静…</span>
              </div>
            )}
          {!creatorPreviewSession &&
            !sceneMapOpen &&
            !dailyModalState.open &&
            !focusHotspotId &&
            !sceneEventPerformance &&
            !invitation.active &&
            currentMapReminderKey &&
            dismissedMapReminderKey !== currentMapReminderKey &&
            dailyMapLiveEvents.length > 0 && (
              <div
                data-testid="daily-map-event-reminder"
                className="pointer-events-auto absolute left-1/2 top-4 z-[66] flex max-w-[min(520px,calc(100%-300px))] -translate-x-1/2 items-center gap-2 rounded-full border border-[#e7c77f]/38 bg-[#0b0d12]/86 px-3.5 py-1.5 text-[11.5px] text-[#f7ebd1] shadow-[0_12px_32px_rgba(0,0,0,0.58)] backdrop-blur-xl"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#f2cd7c]" />
                <button
                  type="button"
                  onClick={() => {
                    playUiSound("open");
                    setDismissedMapReminderKey(currentMapReminderKey);
                    setMapEventPreview(dailyMapLiveEvents[0] ?? null);
                    openSceneMapFromDock();
                  }}
                  className="flex min-w-0 items-center gap-1.5 text-left transition hover:text-[#fff5d8]"
                >
                  <span className="shrink-0 text-[#e7cb90]">
                    第 {dailyChronicle.dayNumber} 天动静
                  </span>
                  <span className="truncate text-stone-200/90">
                    {dailyMapLiveEvents
                      .slice(0, 2)
                      .map((ev) => `「${ev.locationName}」`)
                      .join("、")}
                    {dailyMapLiveEvents.length > 2 ? ` 等 ${dailyMapLiveEvents.length} 处` : ""}
                  </span>
                  <span className="shrink-0 text-[#f3d182]">查看地图 ›</span>
                </button>
                <button
                  type="button"
                  aria-label="收起提示"
                  onClick={() => setDismissedMapReminderKey(currentMapReminderKey)}
                  className="ml-0.5 rounded-full p-0.5 text-stone-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          <EditableHudPanel
            id="mapDock"
            label="地图与框选"
            layout={mapDockLayout}
            editMode={canEditHudLayout}
            frameRef={gameFrameRef}
            onChange={updateHudPanelLayout}
          >
            <div className="flex flex-col items-start gap-1">
              <div className="wg-map-dock-compact wg-design-world-navigator wg-design-world-navigator-compact pointer-events-auto" data-testid="map-dock-compact">
                <button
                  type="button"
                  title="打开世界地图"
                  disabled={selectingPhoto}
                  onClick={openSceneMapFromDock}
                  onMouseEnter={() => playUiSound("hover")}
                  className="wg-map-dock-compact-main"
                  data-testid="scene-map-open"
                >
                  <span className="wg-map-dock-compact-kicker">
                    <Map className="h-3 w-3" />
                    <span>世界地图</span>
                    <span className="opacity-45">·</span>
                    <span className="inline-flex items-center gap-1 text-amber-100/80" data-testid="world-runtime-hud">
                      <Clock3 className="h-2.5 w-2.5 text-border-gold/80" />
                      {worldClock.label}
                    </span>
                  </span>
                  <span className="wg-map-dock-compact-title">
                    <span className="min-w-0 truncate">{currentSceneDisplayTitle}</span>
                    {!creatorPreviewSession && dailyMapLiveEvents.length > 0 && (
                      <span
                        data-testid="map-dock-event-indicator"
                        title={`今日大地图上有 ${dailyMapLiveEvents.length} 处事件`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#e7c77f]/44 bg-[#1a150b]/86 px-1.5 py-[1px] text-[10px] font-medium text-[#fae4a6]"
                      >
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#f5cf72]" />
                        {dailyMapLiveEvents.length} 事件
                      </span>
                    )}
                  </span>
                  <span className="wg-map-dock-compact-meta">
                    {hoveredNavigationTargetLabel ? `入口：${hoveredNavigationTargetLabel}` : currentRegionDisplayName}
                  </span>
                </button>
                <button
                  type="button"
                  title={
                    !canSelectRegion
                      ? "等待真实场景图生成后才能框选"
                      : regionSelectMode
                        ? "退出框选"
                        : "框选探索"
                  }
                  onClick={() => {
                    if (regionSelectMode) {
                      playUiSound("close");
                      cancelRegionSelection();
                    } else {
                      playUiSound("select");
                      startRegionSelection();
                    }
                  }}
                  disabled={selectingPhoto || isGenerating || !canSelectRegion}
                  onMouseEnter={() => playUiSound("hover")}
                  className={`wg-map-dock-compact-region ${
                    regionSelectMode ? "wg-map-dock-compact-region-active" : ""
                  }`}
                >
                  <Crop className="h-3.5 w-3.5" />
                  <span>{regionSelectMode ? "框选中" : "框选"}</span>
                </button>
              </div>
              <div ref={sceneLightingPopoverRef} className="pointer-events-auto relative ml-[20px] flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <button
                  type="button"
                  title={
                    sceneDynamicLightingEnabled
                      ? `${worldTimePhase.shortLabel} · 3D 法线昼夜已开启（点击推进时间或切换光照）`
                      : `${worldTimePhase.shortLabel}（点击推进时间或开启 3D 法线昼夜）`
                  }
                  onClick={() => {
                    playUiSound(sceneLightingPopoverOpen ? "close" : "open");
                    setSceneLightingPopoverOpen((value) => !value);
                  }}
                  onMouseEnter={() => playUiSound("hover")}
                  data-testid="scene-lighting-toggle"
                  data-active={sceneDynamicLightingEnabled ? "true" : undefined}
                  data-light-mode={sceneLightResolution.lightMode}
                  data-lighting-phase={sceneLightingStatus.phase}
                  className={`wg-frameless-clock-trigger ${
                    sceneLightingPopoverOpen || sceneDynamicLightingEnabled ? "is-active" : ""
                  }`}
                >
                  <span
                    className="wg-frameless-clock-dot"
                    style={{
                      backgroundColor: worldTimePhase.isNight ? "#a7c4f2" : "#f2c97d",
                      boxShadow: worldTimePhase.isNight
                        ? "0 0 8px rgba(167, 196, 242, 0.8)"
                        : "0 0 8px rgba(242, 201, 125, 0.72)",
                    }}
                    aria-hidden="true"
                  />
                  <span data-testid="world-clock-pill-text">
                    第 {dailyChronicle.dayNumber} 天 · {worldTimePhase.timeText} {worldTimePhase.phaseLabel}
                  </span>
                </button>
                {!creatorPreviewSession && (
                  <button
                    type="button"
                    data-testid="daily-storybook-button"
                    title="翻看世界故事书与今日动静"
                    onClick={() => {
                      playUiSound("open");
                      setSceneLightingPopoverOpen(false);
                      setDailyModalState({
                        open: true,
                        mode: "book",
                        autoTriggered: false,
                        initialSettingsOpen: false,
                      });
                    }}
                    onMouseEnter={() => playUiSound("hover")}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#e7d6b1]/20 bg-[#0b0c10]/50 px-2.5 py-0.5 text-[11.5px] text-[#f3e3be]/88 backdrop-blur-md transition hover:border-[#e1c48e]/52 hover:bg-[#0b0c10]/74 hover:text-[#fff3d6]"
                  >
                    <BookOpen className="h-3 w-3 text-[#e1c48e]" />
                    <span>故事书</span>
                    {(dailyMapLiveEvents.length > 0 || dailyChronicle.chapters.length > 0) && (
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#f6dfa4]" />
                    )}
                  </button>
                )}
                {!creatorPreviewSession &&
                  !sceneMapOpen &&
                  !focusHotspotId &&
                  activeDailyEventHere &&
                  activeDailyEventHere.status === "engaged" && (
                    <button
                      type="button"
                      data-testid="resume-daily-event-pill"
                      onClick={() => {
                        const leadId =
                          (activeDailyEventHere.delivery === "doorstep"
                            ? activeDailyEventHere.chaserCharacterId
                            : undefined) || activeDailyEventHere.actorIds[0];
                        const lead =
                          (leadId && worldCharacters[leadId]) ||
                          activeDailyEventHere.actorIds
                            .map((id) => worldCharacters[id])
                            .find(Boolean);
                        if (lead) {
                          void openPresenceCharacterInteractionWithFocus(
                            {
                              id: lead.id,
                              name: lead.name,
                              stateLabel: lead.currentStateLabel,
                            },
                            { holdMs: 220, alreadyAlignedHoldMs: 60 },
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#e1c48e]/45 bg-[#16130d]/82 px-2.5 py-0.5 text-[11px] text-[#f8e6bd] backdrop-blur-md transition hover:bg-[#241e12]/90"
                    >
                      <span>进行中：{activeDailyEventHere.title}</span>
                      <span className="text-[#e1c48e]">继续 ›</span>
                    </button>
                  )}
                {!creatorPreviewSession &&
                  dailyChronicle.pendingAutoSleep &&
                  Boolean(focusHotspotId || sceneEventPerformance) && (
                    <button
                      type="button"
                      data-testid="daily-pending-sleep-pill"
                      onClick={() => {
                        void closeFocusHotspot(focusHotspot);
                        setDailyModalState({ open: true, mode: "sleep", autoTriggered: true });
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-indigo-200/45 bg-indigo-950/75 px-2.5 py-0.5 text-[11px] text-indigo-100 backdrop-blur-md transition hover:bg-indigo-900/85"
                    >
                      <span>已到入睡时间 · 结束今天</span>
                    </button>
                  )}
                {sceneLightingPopoverOpen && (() => {
                  const previewMin =
                    sceneTimePreviewMinutes !== null && sceneDynamicLightingEnabled
                      ? sceneCelestialState.minuteOfDay
                      : worldTimePhase.minuteOfDay;
                  const miniArcT = Math.max(0, Math.min(1, previewMin / 1440));
                  const miniArcAngle = Math.PI * (1 - miniArcT);
                  const miniOrbX = 46 + Math.cos(miniArcAngle) * 38;
                  const miniOrbY = 42 - Math.sin(miniArcAngle) * 32;
                  const miniIsNight = previewMin >= 1200 || previewMin < 340;
                  return (
                    <div
                      role="dialog"
                      aria-label="世界时间与昼夜光照"
                      data-testid="scene-lighting-popover"
                      className="absolute left-0 top-8 z-[65] w-[312px] rounded-[10px] border border-[#e1c48e]/26 bg-[#0a0b0f]/94 p-4 text-left text-xs text-[#f3ede2] shadow-[0_26px_64px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,246,222,0.06)] backdrop-blur-[22px]"
                      onPointerDown={(event) => event.stopPropagation()}
                    >
                      {/* Celestial Header with Live Miniature Sun/Moon Sky Arc */}
                      <div className="border-b border-[#f3ede2]/10 pb-3.5">
                        <div className="flex items-end justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="font-serif text-[20px] font-medium leading-[1.2] tracking-[0.02em] tabular-nums text-[#fbf6ec]">
                              第 {dailyChronicle.dayNumber} 天 · {worldTimePhase.timeText}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[#ebe4d6]/60">
                              <span>{worldTimePhase.phaseLabel}</span>
                              {!creatorPreviewSession && (
                                <span className="text-[#e1c48e]/86">
                                  {dailyChronicle.pendingAutoSleep
                                    ? "已到入睡点"
                                    : `距入睡 ${Math.floor(remainingMinutesToSleep / 60)} 小时 ${remainingMinutesToSleep % 60} 分`}
                                </span>
                              )}
                            </div>
                          </div>
                          <svg
                            className="h-[48px] w-[92px] shrink-0 overflow-visible"
                            viewBox="0 0 92 48"
                            aria-hidden="true"
                          >
                            <path
                              d="M 6 42 A 40 36 0 0 1 86 42"
                              fill="none"
                              stroke="rgba(225,196,142,0.24)"
                              strokeWidth="1.2"
                              strokeDasharray="2 3"
                            />
                            <line
                              x1="2"
                              y1="42"
                              x2="90"
                              y2="42"
                              stroke="rgba(243,237,226,0.14)"
                              strokeWidth="1"
                            />
                            <circle
                              cx={miniOrbX.toFixed(1)}
                              cy={miniOrbY.toFixed(1)}
                              r="9"
                              fill={miniIsNight ? "rgba(167,196,242,0.24)" : "rgba(246,216,132,0.28)"}
                            />
                            <circle
                              cx={miniOrbX.toFixed(1)}
                              cy={miniOrbY.toFixed(1)}
                              r="4"
                              fill={miniIsNight ? "#c9ddff" : "#f6d884"}
                            />
                          </svg>
                        </div>
                      </div>

                      {/* Primary Hero CTA: End Today & Open Storybook */}
                      {passWorldTime && (
                        <button
                          type="button"
                          disabled={isGenerating || sceneEventGenerating}
                          data-testid="time-action-sleep-morning"
                          onClick={() => {
                            playUiSound("select");
                            setSceneTimePreviewMinutes(null);
                            setSceneLightingPopoverOpen(false);
                            if (!creatorPreviewSession && settleDailyChronicleDay) {
                              if (focusHotspotId) {
                                void closeFocusHotspot(focusHotspot);
                              }
                              setDailyModalState({
                                open: true,
                                mode: "sleep",
                                autoTriggered: false,
                                initialSettingsOpen: false,
                              });
                              return;
                            }
                            passWorldTime(sleepUntilMorningAdvance.deltaMinutes, {
                              kind: "sleep_morning",
                              targetPhaseLabel: "清晨",
                              activeDialogueCharacterIds: [],
                            });
                          }}
                          className="wg-btn-gold-glass is-between mt-3.5 w-full px-3.5 py-2.5 text-[12.5px] tracking-[0.04em]"
                        >
                          <span>结束今天 · 翻开故事书</span>
                          <span className="text-[11px] font-normal tracking-normal text-[#fff3d1]/72">
                            睡 8 小时
                          </span>
                        </button>
                      )}

                      {/* Time Advance & Daily Routine Rows */}
                      {(passWorldTime || !creatorPreviewSession) && (
                        <div className="mt-3.5 border-t border-[#f3ede2]/10 pt-3">
                          {passWorldTime && (
                            <>
                              <div className="mb-2 text-[11px] tracking-[0.04em] text-[#ebe4d6]/38">
                                推进时间
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  disabled={isGenerating || sceneEventGenerating}
                                  data-testid="time-action-rest-30"
                                  onClick={() => {
                                    playUiSound("select");
                                    setSceneTimePreviewMinutes(null);
                                    passWorldTime(30, {
                                      kind: "rest_short",
                                      activeDialogueCharacterIds: Array.from(dialogueStageCharacterIds),
                                    });
                                  }}
                                  className="rounded-[7px] border border-[#f3ede2]/11 bg-white/[0.028] px-2.5 py-2 text-left transition hover:border-[#e1c48e]/44 hover:bg-[#e1c48e]/10 disabled:opacity-40"
                                >
                                  <span className="block text-[12px] font-medium text-[#fbf6ec]">歇一会儿</span>
                                  <span className="mt-0.5 block text-[10.5px] tabular-nums text-[#ebe4d6]/58">+30 分钟</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isGenerating || sceneEventGenerating}
                                  data-testid="time-action-next-phase"
                                  onClick={() => {
                                    playUiSound("select");
                                    setSceneTimePreviewMinutes(null);
                                    passWorldTime(nextEraPhaseAdvance.deltaMinutes, {
                                      kind: "wait_phase",
                                      targetPhaseLabel: nextEraPhaseAdvance.targetPhaseLabel,
                                      activeDialogueCharacterIds: Array.from(dialogueStageCharacterIds),
                                    });
                                  }}
                                  className="rounded-[7px] border border-[#f3ede2]/11 bg-white/[0.028] px-2.5 py-2 text-left transition hover:border-[#e1c48e]/44 hover:bg-[#e1c48e]/10 disabled:opacity-40"
                                >
                                  <span className="block text-[12px] font-medium text-[#fbf6ec]">
                                    等到{nextEraPhaseAdvance.targetPhaseLabel}
                                  </span>
                                  <span className="mt-0.5 block text-[10.5px] tabular-nums text-[#ebe4d6]/58">
                                    {nextEraPhaseAdvance.crossesDay ? `第 ${nextEraPhaseAdvance.targetDay} 天 ` : ""}
                                    {nextEraPhaseAdvance.targetTimeText}
                                  </span>
                                </button>
                              </div>
                            </>
                          )}
                          {!creatorPreviewSession && (
                            <div className="mt-2 space-y-0.5">
                              <button
                                type="button"
                                data-testid="invitation-start"
                                disabled={
                                  storytellerStage.waiting ||
                                  storytellerStage.traveling ||
                                  invitation.active ||
                                  encounterSuppressed
                                }
                                onClick={() => {
                                  setSceneLightingPopoverOpen(false);
                                  storytellerStage.startWaitEncounter();
                                }}
                                className="flex w-full items-center justify-between px-0.5 py-1.5 text-[12px] text-[#f3ede2]/84 transition hover:text-[#fff3d1] disabled:opacity-45"
                              >
                                <span>
                                  {storytellerStage.waiting
                                    ? "正在静候动静"
                                    : storytellerStage.traveling
                                      ? "正在同行赶路"
                                      : "等一会儿看看动静"}
                                </span>
                                <span className="text-[11px] text-[#ebe4d6]/55">最多 30 分钟</span>
                              </button>
                              {headpatWorld && (
                                <button type="button" role="switch" aria-checked={autoHeadpat} aria-label="摸头回应"
                                  data-testid="clock-headpat-reply"
                                  className="flex w-full items-center justify-between gap-2 rounded-md px-1 py-2 text-left text-xs text-[#f3ede2]/90 hover:bg-white/5"
                                  onClick={() => {
                                    playUiSound("select");
                                    setSettings(prev => ({ ...prev, gensokyoHeadpatReply: prev.gensokyoHeadpatReply === false }));
                                  }}>
                                  <span>摸头回应<span className="mt-0.5 block text-[11px] text-white/60">每次有效摸头有 {HEADPAT_REPLY_CHANCE * 100}% 概率调用文本模型</span></span>
                                  <span className="shrink-0 text-[#e1c48e]">{autoHeadpat ? "已开启" : "已关闭"}</span>
                                </button>
                              )}
                              <div className="py-1.5" data-testid="clock-proactive-frequency">
                                <div className="flex items-center justify-between px-0.5 text-[12px] text-[#f3ede2]/84">
                                  <span>主动打招呼</span>
                                  <span
                                    data-testid="clock-proactive-interval-summary"
                                    className="tabular-nums text-[11px] text-[#e1c48e]/84"
                                  >
                                    {formatProactiveGreetingInterval(currentProactiveGreetingInterval)}
                                  </span>
                                </div>
                                <div className="mt-1.5">
                                  <ProactiveGreetingIntervalControl
                                    compact
                                    value={currentProactiveGreetingInterval}
                                    disabled={invitation.active || encounterSuppressed}
                                    testIdPrefix="clock-proactive-interval"
                                    onChange={(nextInterval) => {
                                      playUiSound("select");
                                      updateProactiveGreetingInterval(nextInterval);
                                    }}
                                  />
                                </div>
                              </div>
                              <button
                                type="button"
                                data-testid="popover-sleep-schedule-button"
                                onClick={() => {
                                  playUiSound("open");
                                  setSceneLightingPopoverOpen(false);
                                  setDailyModalState({
                                    open: true,
                                    mode: "book",
                                    autoTriggered: false,
                                    initialSettingsOpen: true,
                                  });
                                }}
                                className="flex w-full items-center justify-between px-0.5 py-1.5 text-[12px] text-[#f3ede2]/84 transition hover:text-[#fff3d1]"
                              >
                                <span>调整休息作息</span>
                                <span className="tabular-nums text-[11px] text-[#e1c48e]/84">
                                  {formatSleepWindowLabel(dailyChronicle.sleepSchedule.sleepStartHour)} ›
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Collapsible 3D Lighting Preview Accordion (collapsed by default; experimental) */}
                      {settings.enablePanorama !== false && (
                        <div className="mt-2.5 border-t border-[#f3ede2]/10 pt-2.5">
                          <button
                            type="button"
                            data-testid="scene-lighting-preview-accordion"
                            aria-expanded={sceneLightingPreviewExpanded}
                            onClick={() => setSceneLightingPreviewExpanded((prev) => !prev)}
                            className="flex w-full items-center justify-between px-0.5 py-1 text-[11.5px] text-[#ebe4d6]/58 transition hover:text-[#e1c48e]"
                          >
                            <span className="flex items-center gap-2">
                              <span>画面光影预览（实验）</span>
                              {sceneTimePreviewMinutes !== null && sceneDynamicLightingEnabled && (
                                <span className="tabular-nums text-[10.5px] text-[#f6dfa4]">
                                  预览 {sceneCelestialState.timeText}
                                </span>
                              )}
                            </span>
                            <span>{sceneLightingPreviewExpanded ? "收起 ▴" : "展开 ▾"}</span>
                          </button>
                          {sceneLightingPreviewExpanded && (
                            <div className="mt-2.5">
                              {sceneLightResolution.lightMode === "fixed" ? (
                                <p className="rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] leading-5 text-[#ebe4d6]/62">
                                  该场景为封闭或独立光源空间，保持原画固定光。
                                </p>
                              ) : (
                                <>
                                  <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#ebe4d6]/68">
                                    <button
                                      type="button"
                                      data-testid="scene-lighting-switch"
                                      onClick={() => {
                                        playUiSound("select");
                                        const next = !sceneDynamicLightingEnabled;
                                        setSceneLightingUserOverride(null);
                                        if (!next) setSceneTimePreviewMinutes(null);
                                        setSettings((prev) => ({
                                          ...prev,
                                          enablePanoramaDayNightLighting: next,
                                        }));
                                      }}
                                      className="flex flex-1 items-center justify-between text-left transition hover:text-[#fff3d1]"
                                    >
                                      <span>
                                        实时 3D 昼夜打光（实验功能）
                                        {sceneDynamicLightingEnabled && sceneLightingStatus.phase === "loading"
                                          ? "（准备贴图…）"
                                          : ""}
                                      </span>
                                      <span
                                        className={`wg-micro-switch ${sceneDynamicLightingEnabled ? "is-on" : ""}`}
                                        aria-hidden="true"
                                      >
                                        <i />
                                      </span>
                                    </button>
                                  </div>
                                  <p className="mt-1.5 text-[10.5px] leading-[1.55] text-[#ebe4d6]/44">
                                    实验功能，当前效果不够理想，进入场景后可能稍有延迟才切换渲染，默认建议保持关闭。
                                  </p>
                                  {sceneDynamicLightingEnabled && (
                                    <>
                                      <div className="mt-2.5">
                                        <input
                                          type="range"
                                          min={0}
                                          max={1439}
                                          step={5}
                                          aria-label="预览一天时间"
                                          data-testid="scene-lighting-time-slider"
                                          value={Math.round(sceneCelestialState.minuteOfDay)}
                                          onChange={(event) => {
                                            const minute = Number(event.target.value);
                                            setSceneTimePreviewMinutes((sceneCelestialState.day - 1) * 1440 + minute);
                                          }}
                                          className="wg-gold-range"
                                        />
                                      </div>
                                      <div className="mt-2 grid grid-cols-5 gap-1.5">
                                        {[
                                          { label: "黎明", m: 375 },
                                          { label: "上午", m: 570 },
                                          { label: "正午", m: 750 },
                                          { label: "黄昏", m: 1035 },
                                          { label: "月夜", m: 1350 },
                                        ].map((preset) => {
                                          const activePreset =
                                            Math.abs(Math.round(sceneCelestialState.minuteOfDay) - preset.m) < 45;
                                          return (
                                            <button
                                              key={preset.label}
                                              type="button"
                                              data-testid={`scene-lighting-preset-${preset.label}`}
                                              onClick={() => {
                                                playUiSound("select");
                                                setSceneTimePreviewMinutes((sceneCelestialState.day - 1) * 1440 + preset.m);
                                              }}
                                              className={`rounded-[5px] border py-1 text-center text-[11px] transition ${
                                                activePreset
                                                  ? "border-[#e1c48e]/56 bg-[#e1c48e]/14 text-[#fff3d1]"
                                                  : "border-[#f3ede2]/11 bg-white/[0.03] text-[#ebe4d6]/60 hover:border-[#e1c48e]/45 hover:text-[#fff3d1]"
                                              }`}
                                            >
                                              {preset.label}
                                            </button>
                                          );
                                        })}
                                      </div>
                                      {sceneTimePreviewMinutes !== null && (
                                        <div className="mt-2 flex justify-end">
                                          <button
                                            type="button"
                                            data-testid="scene-lighting-reset-time"
                                            onClick={() => {
                                              playUiSound("select");
                                              setSceneTimePreviewMinutes(null);
                                            }}
                                            className="inline-flex items-center gap-1 rounded-full border border-white/14 bg-white/[0.04] px-2.5 py-0.5 text-[10.5px] text-[#ebe4d6]/75 hover:border-[#e1c48e]/45 hover:text-[#fff3d1]"
                                          >
                                            <RotateCcw className="h-3 w-3" />
                                            回到游戏时间
                                          </button>
                                        </div>
                                      )}
                                    </>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </EditableHudPanel>

          <div
            ref={topMenuRef}
            className="wg-minimal-top-menu pointer-events-auto absolute top-[18px] z-[42]"
            style={{
              right:
                isRightCurtainOpen && useCompactRightDock && !isMobileViewport
                  ? `${Math.max(dialogueDrawerTargetWidth, 432) + 20}px`
                  : "20px",
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              title={topMenuOpen ? "收起菜单" : "世界与系统菜单"}
              aria-label="世界与系统菜单"
              aria-expanded={topMenuOpen}
              onClick={() => {
                playUiSound(topMenuOpen ? "close" : "open");
                setTopMenuOpen((open) => !open);
              }}
              onMouseEnter={() => playUiSound("hover")}
              className={`wg-minimal-menu-btn ${topMenuOpen ? "is-open" : ""}`}
              data-testid="top-tools-compact"
            >
              <Menu className="h-[15px] w-[15px]" />
            </button>
            {topMenuOpen && (
              <div
                className="wg-minimal-menu-dropdown"
                style={{ maxHeight: "calc(100dvh - 100px)", overflowY: "auto" }}
                data-testid="top-tools-panel"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    playUiSound("click");
                    toggleFullscreen();
                    setTopMenuOpen(false);
                  }}
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  <span>{isFullscreen ? "退出全屏" : "网页全屏"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playUiSound("select");
                    setSettings((prev) => ({
                      ...prev,
                      enablePanorama: !prev.enablePanorama,
                    }));
                    setTopMenuOpen(false);
                  }}
                  data-active={settings.enablePanorama ? "true" : undefined}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>{settings.enablePanorama ? "切为普通平面" : "切为 360 全景"}</span>
                </button>
                <button
                  type="button"
                  data-testid="hud-layout-toggle"
                  onClick={() => {
                    playUiSound(layoutEditMode ? "close" : "open");
                    setLayoutEditMode((value) => !value);
                    setTopMenuOpen(false);
                  }}
                >
                  <Move className="h-3.5 w-3.5" />
                  <span>{layoutEditMode ? "锁定界面布局" : "编辑界面布局"}</span>
                </button>
                {layoutEditMode && (
                  <button
                    type="button"
                    data-testid="hud-layout-reset"
                    onClick={() => {
                      resetHudLayout();
                      setTopMenuOpen(false);
                    }}
                  >
                    <RefreshCcw className="h-3.5 w-3.5" />
                    <span>重置界面布局</span>
                  </button>
                )}
                {creatorPreviewSession && (
                  <>
                    <div className="wg-minimal-menu-divider" />
                    <button
                      type="button"
                      data-active={isCreatorMode ? "true" : undefined}
                      onClick={() => {
                        playUiSound("select");
                        if (isCreatorMode) setCreatorPreviewPatchId(null);
                        setSceneViewMode((mode) => (mode === "player" ? "creator" : "player"));
                        setTopMenuOpen(false);
                      }}
                    >
                      {isCreatorMode ? <Layers className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>{isCreatorMode ? "切回玩家模式" : "切到创作者模式"}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="breach-toggle"
                      data-active={breachEnabled ? "true" : undefined}
                      onClick={() => {
                        toggleBreachEnabled();
                        setTopMenuOpen(false);
                      }}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>{breachEnabled ? "关闭越界入口" : "开启越界入口"}</span>
                    </button>
                  </>
                )}
                <div className="wg-minimal-menu-divider" />
                <button
                  type="button"
                  title={saveButtonTitle}
                  disabled={isGenerating || isSavingWorld}
                  data-state={worldSaveStatus.state}
                  onClick={() => {
                    setTopMenuOpen(false);
                    void handleSaveWorld();
                  }}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>保存世界</span>
                </button>
                <button
                  type="button"
                  disabled={isGenerating || isSavingWorld || isSharingWorld}
                  onClick={() => {
                    playUiSound("open");
                    setWorldShareDialogOpen(true);
                    setWorldShareError(null);
                    setWorldShareNotice(null);
                    setTopMenuOpen(false);
                  }}
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>分享世界</span>
                </button>
                {onOpenCreatorStudio && (
                  <button
                    type="button"
                    data-testid="open-creator-studio"
                    disabled={isGenerating || isSavingWorld}
                    onClick={() => {
                      playUiSound("open");
                      setTopMenuOpen(false);
                      onOpenCreatorStudio();
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>在创作台编辑</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    playUiSound("open");
                    setLogOpen(true);
                    setTopMenuOpen(false);
                  }}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>行动记录</span>
                </button>
                <button type="button" onClick={() => { setTopMenuOpen(false); setManualOpen(true); }}>
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>游玩说明</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playUiSound("open");
                    openSettings();
                    setTopMenuOpen(false);
                  }}
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>设置</span>
                </button>
                <div className="wg-minimal-menu-divider" />
                <button
                  type="button"
                  disabled={isGenerating || isSavingWorld || backgroundTasks.some(task => task.status === "generating")}
                  onClick={async () => {
                    playUiSound("close");
                    setTopMenuOpen(false);
                    try { if (await saveCurrentWorld()) goHome(); }
                    catch (error) { console.error("保存失败，保留当前世界", error); }
                  }}
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>保存并回主页</span>
                </button>
                <button
                  type="button"
                  data-testid="exit-without-save"
                  onClick={() => {
                    playUiSound("close");
                    setTopMenuOpen(false);
                    goHome();
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>不保存回主页</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {creatorPreviewSession && (
          <>
            <div
              className="pointer-events-none absolute left-4 top-[5.6rem] z-30 max-w-[min(360px,calc(100%-2rem))] border border-cyan-200/28 bg-black/55 px-3 py-2 text-[11px] text-cyan-50 shadow-[0_8px_24px_rgba(0,0,0,0.32)] backdrop-blur-md"
              data-testid="creator-preview-badge"
            >
              <div className="font-semibold tracking-[0.08em]">创作者实机检查</div>
              <div className="mt-0.5 text-[10px] leading-4 text-white/58">
                当前为真实 360 场景，可拖动查看热点与入口位置。
              </div>
            </div>
            {onExitCreatorPreview && (
              <button
                type="button"
                title="返回创作界面"
                onClick={() => {
                  playUiSound("close");
                  onExitCreatorPreview();
                }}
                onMouseEnter={() => playUiSound("hover")}
                data-testid="creator-preview-exit-visible"
                className="pointer-events-auto absolute left-4 top-[9.3rem] z-31 inline-flex min-h-9 items-center gap-1.5 border border-amber-200/32 bg-black/62 px-3 text-[11px] font-semibold text-amber-100 shadow-[0_8px_24px_rgba(0,0,0,0.32)] backdrop-blur-md transition-colors hover:bg-amber-200/16"
              >
                <Undo2 className="h-3.5 w-3.5" />
                返回创作界面
              </button>
            )}
          </>
        )}

        <AnimatePresence>
          {logOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="wg-game-modal-overlay absolute inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm"
            >
              <div className="wg-game-modal-panel wg-log-panel bg-[#1a1c23] border border-border-gold/30 rounded-xl p-5 w-full max-w-md max-h-[85vh] overflow-y-auto text-sm shadow-2xl relative flex flex-col h-full">
                <div className="wg-modal-sticky-header flex justify-between items-center mb-4 border-b border-white/10 pb-2 shrink-0">
                  <h2 className="text-base font-bold text-border-gold flex items-center gap-2">
                    <BookOpen className="w-5 h-5" /> 行动记录
                  </h2>
                  <button onClick={() => setLogOpen(false)} className="wg-modal-close text-white/50 hover:text-white">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto space-y-4 pb-4">
                  {storyLog.length === 0 ? (
                    <div className="text-white/30 text-center py-10 font-serif">暂无记录</div>
                  ) : (
                    storyLog.map((log, idx) => (
                      <div
                        key={idx}
                        style={{ "--wg-log-delay": `${Math.min(idx, 10) * 34}ms` } as CSSProperties}
                        className={`p-3 rounded-lg ${
                          log.role === "user"
                            ? "bg-bg-dark border border-white/10 ml-8"
                            : "bg-white/5 border border-border-gold/10 mr-8"
                        } wg-log-entry font-serif leading-relaxed`}
                      >
                        <div className="text-[10px] text-white/30 mb-1 uppercase tracking-widest">
                          {log.role === "user" ? "玩家行动" : "场景结果"}
                        </div>
                        <div className="text-white/80 whitespace-pre-wrap">{log.content}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {promotionDraft && (
            <motion.div
              key="character-promotion-dialog"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="wg-game-modal-overlay absolute inset-0 z-[82] flex items-center justify-center bg-black/76 p-4 backdrop-blur-sm"
              data-testid="character-promotion-dialog"
              onClick={() => setPromotionDraft(null)}
            >
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.985 }}
                transition={{ duration: 0.16 }}
                className="w-[min(560px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-cyan-200/18 bg-[#0b1118]/96 text-left text-stone-100 shadow-[0_26px_80px_rgba(0,0,0,0.68)]"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-4 border-b border-white/10 px-4 py-4 sm:px-5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.18em] text-cyan-100/74">
                      <UserRound className="h-4 w-4" />
                      升格人物
                    </div>
                    <div className="mt-1 truncate text-lg font-semibold text-stone-50">
                      {promotionDraft.characterName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPromotionDraft(null)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/48 transition hover:text-white"
                    title="取消升格"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="px-4 py-4 sm:px-5">
                  <div className="text-[12px] leading-relaxed text-stone-100/58">
                    先把这个角色登记成长期人物。你可以补一句设想，比如性格、住在哪里、和玩家的关系，后续做个人重互动地点和立绘库时会作为依据。
                  </div>
                  <textarea
                    value={promotionDraft.text}
                    onChange={(event) =>
                      setPromotionDraft((current) =>
                        current ? { ...current, text: event.target.value } : current,
                      )
                    }
                    className="mt-3 min-h-[132px] w-full resize-y rounded-lg border border-white/10 bg-black/28 px-3 py-2 text-[13px] leading-relaxed text-stone-100 outline-none placeholder:text-stone-200/30"
                    placeholder="例如：我希望她成为长期角色，住在神社附近，性格嘴硬但会关心玩家。"
                    data-testid="character-promotion-note"
                    autoFocus
                  />
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-white/10 px-4 py-3 sm:px-5">
                  <button
                    type="button"
                    onClick={() => setPromotionDraft(null)}
                    className="inline-flex h-9 items-center rounded-md border border-white/10 bg-white/[0.035] px-3 text-[12px] text-white/58 transition hover:text-white"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={confirmCharacterPromotion}
                    className="inline-flex h-9 items-center gap-2 rounded-md border border-cyan-200/24 bg-cyan-300/12 px-3 text-[12px] font-semibold text-cyan-50/86 transition hover:border-cyan-100/42 hover:bg-cyan-300/18"
                    data-testid="character-promotion-confirm"
                  >
                    <Check className="h-4 w-4" />
                    确认升格
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {worldPanelOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="wg-game-modal-overlay absolute inset-0 z-50 bg-black/78 flex items-center justify-center p-4 backdrop-blur-sm"
              onClick={() => {
                setWorldPanelOpen(null);
                setFocusedInventoryItemId(null);
              }}
            >
              {(() => {
                const meta = worldPanelMeta[worldPanelOpen];
                const Icon = meta.icon;
                const questTabs = [
                  { status: "active" as const, label: "进行中" },
                  { status: "completed" as const, label: "已完成" },
                  { status: "failed" as const, label: "未完成" },
                ];
                const visibleQuests = worldState.quests.filter(
                  (quest) => quest.status === questPanelFilter,
                );
                return (
                  <div
                    className={`wg-game-modal-panel flex w-full flex-col overflow-hidden rounded-xl border border-border-gold/30 bg-[#111318]/96 shadow-2xl ${
                      worldPanelOpen === "inventory"
                        ? "h-[min(86vh,860px)] max-w-[1180px] p-0"
                        : "max-h-[84vh] max-w-[720px] p-5"
                    }`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className={`flex items-start justify-between gap-4 border-b border-white/10 ${
                      worldPanelOpen === "inventory" ? "px-4 py-3 sm:px-5" : "mb-4 pb-3"
                    }`}>
                      <div>
                        <h2 className="flex items-center gap-2 text-lg font-bold text-border-gold">
                          <Icon className="h-5 w-5" />
                          {meta.title}
                        </h2>
                        <div className="mt-1 text-[11px] text-white/42">{meta.subtitle}</div>
                      </div>
                      <button
                        aria-label="关闭世界记录面板"
                        onClick={() => {
                          setWorldPanelOpen(null);
                          setFocusedInventoryItemId(null);
                        }}
                        className="wg-modal-close flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-white/55 transition hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className={worldPanelOpen === "inventory" ? "min-h-0 flex-1" : "max-h-[64vh] overflow-y-auto pr-1"}>
                      {worldPanelOpen === "inventory" && <InventoryWorldPanel
                        performInventoryItemAction={performInventoryItemAction} statusValues={statusValues}
                        setFocusedInventoryItemId={setFocusedInventoryItemId} inventoryMobilePane={inventoryMobilePane}
                        setInventoryMobilePane={setInventoryMobilePane} inventoryCategoryFilter={inventoryCategoryFilter}
                        setInventoryCategoryFilter={setInventoryCategoryFilter}
                        inventorySlotFilterId={inventorySlotFilterId} setInventorySlotFilterId={setInventorySlotFilterId}
                        runtimeState={runtimeState} worldClock={worldClock} gameplayWorldState={gameplayWorldState}
                        gameplayCatalog={gameplayCatalog} effectivePlayerStatus={effectivePlayerStatus}
                        moneyInventoryItem={moneyInventoryItem} focusedInventoryItem={focusedInventoryItem}
                        inventoryPlayerStatusItems={inventoryPlayerStatusItems}
                        formatInventoryEffectLabels={formatInventoryEffectLabels}
                      />}

                      {worldPanelOpen === "quests" && (
                        <div data-testid="world-quest-panel">
                          <div
                            className="mb-3 grid grid-cols-3 border-b border-white/10"
                            role="tablist"
                            aria-label="任务分类"
                          >
                            {questTabs.map(({ status, label }) => {
                              const selected = questPanelFilter === status;
                              const count = worldState.quests.filter((quest) => quest.status === status).length;
                              return (
                                <button
                                  key={status}
                                  type="button"
                                  role="tab"
                                  aria-selected={selected}
                                  data-testid={`world-quest-filter-${status}`}
                                  onClick={() => setQuestPanelFilter(status)}
                                  className={`border-b-2 px-2 py-2 text-[12px] font-semibold transition-colors ${
                                    selected
                                      ? "border-border-gold text-border-gold"
                                      : "border-transparent text-white/42 hover:text-white/72"
                                  }`}
                                >
                                  {label} <span className="text-[10px] opacity-60">{count}</span>
                                </button>
                              );
                            })}
                          </div>
                          <div className="space-y-2">
                          {visibleQuests.length === 0 ? (
                            <div className="py-12 text-center text-sm text-white/35">
                              暂无{questTabs.find((tab) => tab.status === questPanelFilter)?.label}任务
                            </div>
                          ) : (
                            visibleQuests.map((quest) => (
                              <div
                                key={quest.id}
                                className="rounded-lg border border-white/10 bg-white/[0.035] p-3"
                                data-testid="world-quest-item"
                                data-quest-status={quest.status}
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <div className="text-sm font-semibold text-white">
                                      {quest.title}
                                    </div>
                                    {quest.kind === "main" && (
                                      <span className="border border-cyan-200/20 bg-cyan-300/8 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-100/72">
                                        主线
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {quest.status === "active" && quest.deadlineMinutes && quest.kind !== "main" && (
                                  <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-amber-100/80">
                                    <Clock3 className="h-3.5 w-3.5" />
                                    剩余 {formatWorldDuration(Math.max(0, quest.deadlineMinutes - runtimeState.totalMinutes))}
                                  </div>
                                )}
                                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                                  <div>
                                    <div className="text-[10px] font-semibold text-white/38">目标</div>
                                    <div className="mt-1 leading-relaxed text-white/68">
                                      {quest.requirements?.join(" · ") || "—"}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-semibold text-emerald-100/58">奖励</div>
                                    <div className="mt-1 leading-relaxed text-emerald-50/72">
                                      {quest.rewards?.join(" · ") || "—"}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ))
                          )}
                          </div>
                        </div>
                      )}

                      {worldPanelOpen === "clues" && (
                        <div className="space-y-2">
                          {worldState.clues.length === 0 ? (
                            <div className="py-12 text-center text-sm text-white/35">
                              暂无线索
                            </div>
                          ) : (
                            worldState.clues.map((clue) => (
                              <div
                                key={clue.id}
                                className="rounded-lg border border-white/10 bg-white/[0.035] p-3"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="text-sm font-semibold text-white">
                                    {clue.title}
                                  </div>
                                  {clue.importance === "major" && (
                                    <span className="rounded-full border border-border-gold/30 bg-border-gold/10 px-2 py-0.5 text-[10px] text-border-gold">
                                      重要
                                    </span>
                                  )}
                                  {clue.isNew && (
                                    <span className="rounded-full border border-cyan-200/25 bg-cyan-300/10 px-2 py-0.5 text-[10px] text-cyan-100">
                                      新
                                    </span>
                                  )}
                                </div>
                                <div className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-white/62">
                                  {clue.content}
                                </div>
                                {(clue.sourceLocationKey || clue.relatedQuestId) && (
                                  <div className="mt-2 text-[11px] text-white/35">
                                    {[clue.sourceLocationKey, clue.relatedQuestId].filter(Boolean).join(" / ")}
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      )}

                      {worldPanelOpen === "characters" && !creatorPreviewSession && (
                        <div className="space-y-3" data-testid="character-journal">
                          {worldCharacterEntries.length === 0 && <p className="py-8 text-center text-sm text-white/45">还没有认识的人物。</p>}
                          {worldCharacterEntries.map(character => <article key={character.id} className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
                            <div className="flex items-center gap-3">
                              {resolvePresenceCharacterAvatar(character) && <img src={resolvePresenceCharacterAvatar(character)} alt={character.name} className="h-14 w-14 rounded-full object-cover object-top" />}
                              <div><h3 className="font-semibold text-white">{character.name}</h3><p className="mt-1 text-xs text-white/55">{character.identity || character.role}</p></div>
                            </div>
                            {character.memory && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-white/70">{character.memory}</p>}
                          </article>)}
                        </div>
                      )}
                      {worldPanelOpen === "characters" && creatorPreviewSession && (
                        <div className="space-y-4" data-testid="character-dossier-manager">
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3">
                            <div>
                              <div className="text-[11px] font-semibold text-white/72">当前存档的人物</div>
                              <div className="mt-1 text-[11px] text-white/38">
                                新人物先进入档案，不会在参考图和活动地点完成前突然出现在场景中。
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setCharacterComposerTargetId("__new__")}
                              className="inline-flex h-9 items-center gap-2 rounded-md border border-border-gold/28 bg-border-gold/10 px-3 text-[12px] font-semibold text-border-gold transition hover:border-border-gold/48"
                              data-testid="character-dossier-add"
                            >
                              <Plus className="h-4 w-4" />
                              添加新人物
                            </button>
                          </div>
                          {worldCharacterEntries.length === 0 ? (
                            <div className="py-12 text-center text-sm text-white/35">
                              暂无人物档案。可以先写一句人物想法，让 AI 整理成可继续修改的档案。
                            </div>
                          ) : (
                            <>
                              <section className="rounded-lg border border-border-gold/18 bg-border-gold/[0.045] p-3">
                                <div className="mb-2 flex items-center justify-between gap-3">
                                  <div>
                                    <div className="text-[10px] font-semibold tracking-[0.16em] text-border-gold/75">
                                      世界人物画风
                                    </div>
                                    <div className="mt-1 text-[11px] text-white/42">
                                      本存档人物参考图和立绘生成会优先读取这里，不读取其他卡。
                                    </div>
                                  </div>
                                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 text-[11px] text-white/70 transition hover:border-border-gold/28 hover:text-border-gold">
                                    <ImageIcon className="h-3.5 w-3.5" />
                                    上传画风图
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(event) => {
                                        void handleWorldArtStyleReferenceUpload(event.currentTarget.files?.[0]);
                                        event.currentTarget.value = "";
                                      }}
                                    />
                                  </label>
                                </div>
                                <textarea
                                  value={worldExtensions.characterArtStyle?.prompt || ""}
                                  onChange={(event) => updateWorldCharacterArtStyle({ prompt: event.target.value })}
                                  className="min-h-[68px] w-full resize-y rounded-lg border border-white/10 bg-black/24 px-3 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/26"
                                  placeholder="例如：东方同人 AVG 立绘风格，清晰线稿，柔和赛璐璐上色，角色比例稳定。"
                                  data-testid="world-character-art-style-prompt"
                                />
                                {(worldExtensions.characterArtStyle?.referenceImages || []).length > 0 && (
                                  <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                                    {(worldExtensions.characterArtStyle?.referenceImages || []).map((reference) => (
                                      <button
                                        key={reference.id}
                                        type="button"
                                        onDoubleClick={() =>
                                          setDossierImagePreviewTarget({
                                            src: reference.image,
                                            label: reference.note || "世界画风参考",
                                          })
                                        }
                                        className="h-16 w-12 shrink-0 overflow-hidden rounded-md border border-white/10 bg-black/22 transition hover:border-border-gold/36"
                                        title="双击查看大图"
                                      >
                                        <img src={reference.image} alt={reference.note || "画风参考"} className="h-full w-full object-cover" draggable={false} />
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </section>

                              <div className="grid gap-4 lg:grid-cols-[180px_1fr]">
                                <aside className="rounded-lg border border-white/10 bg-white/[0.025] p-2">
                                  <div className="mb-2 text-[10px] font-semibold tracking-[0.16em] text-white/46">
                                    人物档案
                                  </div>
                                  <div className="grid grid-cols-3 gap-2 lg:grid-cols-2">
                                    {worldCharacterEntries.map((character) => {
                                      const avatar = resolvePresenceCharacterAvatar(character);
                                      const selected = selectedCharacterDossier?.id === character.id;
                                      return (
                                        <button
                                          key={character.id}
                                          type="button"
                                          onClick={() => setSelectedCharacterDossierId(character.id)}
                                          className={`min-w-0 rounded-lg border p-1.5 text-center transition ${
                                            selected
                                              ? "border-border-gold/62 bg-border-gold/12"
                                              : "border-white/10 bg-black/18 hover:border-border-gold/28"
                                          }`}
                                          data-testid="character-dossier-avatar"
                                          title={`查看档案：${character.name}`}
                                        >
                                          <span className="mx-auto flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-white/12 bg-black/24">
                                            {avatar ? (
                                              <img src={avatar} alt={character.name} className="h-full w-full object-cover object-top" draggable={false} />
                                            ) : (
                                              <UserRound className="h-5 w-5 text-white/40" />
                                            )}
                                          </span>
                                          <span className="mt-1 block truncate text-[10px] font-semibold text-white/72">
                                            {character.name}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </aside>

                                {selectedCharacterDossier && (
                                  <section className="min-w-0 space-y-4 rounded-lg border border-white/10 bg-white/[0.025] p-3">
                                    {(() => {
                                      const character = selectedCharacterDossier;
                                      const artProfile = selectedCharacterDossierArtProfile;
                                      const references = artProfile?.references || [];
                                      const selectedReference = selectedCharacterDossierReference;
                                      const variants = (selectedReference?.portraitVariants || []).filter((variant) => Boolean(variant.image || variant.cutoutImage));
                                      const statusForCharacter =
                                        characterDossierStatus.characterId === character.id ||
                                        (!characterDossierStatus.characterId && characterDossierStatus.state !== "idle");
                                      const fieldClass =
                                        "rounded-md border border-white/10 bg-black/24 px-2.5 py-1.5 text-[12px] text-white outline-none placeholder:text-white/24 focus:border-border-gold/40";
                                      const textareaClass =
                                        "min-h-[72px] resize-y rounded-md border border-white/10 bg-black/24 px-2.5 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/24 focus:border-border-gold/40";
                                      const activityLocations = normalizeActivityLocations(character.activityLocations, []);
                                      const mobilityMode = getCharacterMobilityMode(character);
                                      const stageCharacterKey = getPortraitStageSettingsCharacterKey(character);
                                      const stageSettings = getPortraitStageSettingsForCharacterFromRecord(
                                        worldExtensions.portraitStageSettingsByCharacterKey,
                                        character,
                                      );
                                      const renderStageSlider = ({
                                        label,
                                        value,
                                        min,
                                        max,
                                        step,
                                        suffix,
                                        testId,
                                        onChange,
                                      }: {
                                        label: string;
                                        value: number;
                                        min: number;
                                        max: number;
                                        step: number;
                                        suffix: string;
                                        testId: string;
                                        onChange: (value: number) => void;
                                      }) => (
                                        <label className="grid gap-1 rounded-md border border-white/8 bg-black/18 px-2.5 py-2 text-[11px] text-white/42">
                                          <span className="flex items-center justify-between gap-2">
                                            <span>{label}</span>
                                            <strong className="font-mono text-[11px] text-border-gold/82">
                                              {Math.round(value * (step < 1 ? 100 : 1)) / (step < 1 ? 100 : 1)}
                                              {suffix}
                                            </strong>
                                          </span>
                                          <input
                                            type="range"
                                            min={min}
                                            max={max}
                                            step={step}
                                            value={value}
                                            onInput={(event) => onChange(Number(event.currentTarget.value))}
                                            onChange={(event) => onChange(Number(event.currentTarget.value))}
                                            className="w-full accent-[#e8c77a]"
                                            data-testid={testId}
                                          />
                                        </label>
                                      );
                                      return (
                                        <>
                                          <div className="flex flex-wrap items-start justify-between gap-3">
                                            <div className="min-w-0">
                                              <div className="flex flex-wrap items-center gap-2">
                                                <input
                                                  value={character.name}
                                                  onChange={(event) => updateCharacterDossierField(character.id, { name: event.target.value })}
                                                  className={`${fieldClass} w-[min(260px,100%)] text-sm font-semibold`}
                                                  data-testid="character-dossier-name"
                                                />
                                                <span className="rounded-full border border-white/10 bg-black/22 px-2 py-0.5 text-[10px] text-white/45">
                                                  {character.promoted || character.importance === "promoted"
                                                    ? "长期"
                                                    : character.importance === "key"
                                                      ? "关键"
                                                      : character.importance === "preset"
                                                        ? "预设"
                                                        : "临时"}
                                                </span>
                                              </div>
                                              <div className="mt-1 text-[11px] text-white/35">
                                                档案只负责查看和编辑；互动请从右侧“当前在场”进入。
                                              </div>
                                            </div>
                                            <div className="flex shrink-0 flex-wrap gap-2">
                                              <button
                                                type="button"
                                                onClick={() => setCharacterComposerTargetId(character.id)}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-white/64 transition hover:border-border-gold/34 hover:text-border-gold"
                                                data-testid="character-dossier-ai-edit"
                                              >
                                                <Sparkles className="h-3.5 w-3.5" />
                                                AI 修改设定
                                              </button>
                                              {isPromotableWorldCharacter(character.id) && (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setPromotionDraft({
                                                      characterId: character.id,
                                                      characterName: character.name,
                                                      source: "world",
                                                      text: "",
                                                    })
                                                  }
                                                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-cyan-200/18 bg-cyan-300/10 px-2.5 text-[11px] font-semibold text-cyan-100/78 transition hover:border-cyan-100/36"
                                                  data-testid="character-dossier-promote"
                                                >
                                                  <UserRound className="h-3.5 w-3.5" />
                                                  升格
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setCharacterActivityPlaceTarget({
                                                    characterId: character.id,
                                                    characterName: character.name,
                                                  })
                                                }
                                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-gold/26 bg-border-gold/10 px-2.5 text-[11px] font-semibold text-border-gold transition hover:border-border-gold/46"
                                                data-testid="character-dossier-generate-place"
                                              >
                                                <Map className="h-3.5 w-3.5" />
                                                生成活动场所
                                              </button>
                                              {writeCharacterDossierToScenario && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    writeCharacterDossierToScenario(character);
                                                    setCharacterDossierStatus({
                                                      characterId: character.id,
                                                      state: "done",
                                                      message: "已写回世界卡模板；以后新开档会以这份档案作为出生设定。",
                                                    });
                                                  }}
                                                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-white/62 transition hover:border-border-gold/34 hover:text-border-gold"
                                                  data-testid="character-dossier-writeback"
                                                >
                                                  <Save className="h-3.5 w-3.5" />
                                                  写回世界卡
                                                </button>
                                              )}
                                            </div>
                                          </div>

                                          {(() => {
                                            const matchedScenarioProfile = (activeScenario.characterProfiles || []).find(
                                              (candidate) =>
                                                candidate.id === character.profileId ||
                                                candidate.id === character.id ||
                                                candidate.name === character.name,
                                            );
                                            const appearanceValue = composeCharacterAppearanceText(
                                              character,
                                              matchedScenarioProfile,
                                            );
                                            const settingValue = composeCharacterSettingText(
                                              character,
                                              matchedScenarioProfile,
                                            );
                                            return (
                                              <div className="grid gap-3">
                                                <label className="grid gap-1 text-[11px] text-white/55">
                                                  <span>
                                                    角色外貌
                                                    <span className="ml-1.5 text-white/32">给图片模型看，决定长相、发型与衣着</span>
                                                  </span>
                                                  <textarea
                                                    rows={3}
                                                    value={appearanceValue}
                                                    onChange={(event) => {
                                                      const value = event.target.value;
                                                      updateCharacterDossierField(character.id, {
                                                        appearance: value,
                                                        visualPrompt: value,
                                                        artProfile: normalizeCharacterArtProfile({
                                                          ...(character.artProfile || {}),
                                                          visualPrompt: value,
                                                        }),
                                                      });
                                                    }}
                                                    placeholder="描述外观、发型、衣着与随身特征…"
                                                    className={textareaClass}
                                                    data-testid="character-dossier-appearance"
                                                  />
                                                </label>
                                                <label className="grid gap-1 text-[11px] text-white/55">
                                                  <span>
                                                    角色设定
                                                    <span className="ml-1.5 text-white/32">给文字模型看，自由写身份、性格、口吻、经历或直接粘贴酒馆角色卡</span>
                                                  </span>
                                                  <textarea
                                                    rows={8}
                                                    value={settingValue}
                                                    onChange={(event) =>
                                                      updateCharacterDossierField(character.id, {
                                                        characterSetting: event.target.value,
                                                      })
                                                    }
                                                    placeholder="自由书写人物的身份、性格、说话口吻、习惯与背景…"
                                                    className={`${textareaClass} min-h-[168px]`}
                                                    data-testid="character-dossier-setting"
                                                  />
                                                </label>
                                                <label className="grid gap-1 text-[11px] text-white/42">
                                                  <span>
                                                    记忆摘要
                                                    <span className="ml-1.5 text-white/28">可选，查看或清理聊天中记下的过往</span>
                                                  </span>
                                                  <textarea
                                                    rows={2}
                                                    value={character.memory || ""}
                                                    onChange={(event) =>
                                                      updateCharacterDossierField(character.id, {
                                                        memory: event.target.value,
                                                      })
                                                    }
                                                    className={`${textareaClass} min-h-[56px]`}
                                                    data-testid="character-dossier-memory"
                                                  />
                                                </label>
                                              </div>
                                            );
                                          })()}

                                          <div className="rounded-lg border border-white/10 bg-black/18 p-3" data-testid="character-dossier-stage-settings">
                                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                              <div>
                                                <div className="text-[10px] font-semibold tracking-[0.16em] text-white/48">显示校准</div>
                                                <div className="mt-1 text-[11px] text-white/34">
                                                  身高是人物档案事实，会同时影响互动舞台和场景贴片；显示比例与偏移只做美术校准。
                                                </div>
                                              </div>
                                              <button
                                                type="button"
                                                onClick={() => resetPortraitStageSettingsForCharacter(stageCharacterKey)}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 text-[11px] text-white/58 transition hover:border-border-gold/28 hover:text-border-gold"
                                                data-testid="character-dossier-stage-reset"
                                              >
                                                <RefreshCcw className="h-3.5 w-3.5" />
                                                重置
                                              </button>
                                            </div>
                                            <div className="grid gap-2 sm:grid-cols-2">
                                              {renderStageSlider({
                                                label: "身高",
                                                value: stageSettings.heightCm,
                                                min: PORTRAIT_STAGE_HEIGHT_MIN,
                                                max: PORTRAIT_STAGE_HEIGHT_MAX,
                                                step: 1,
                                                suffix: "cm",
                                                testId: "character-dossier-stage-height",
                                                onChange: (value) =>
                                                  updatePortraitStageSettingsForCharacter(stageCharacterKey, {
                                                    heightCm: value,
                                                  }),
                                              })}
                                              {renderStageSlider({
                                                label: "显示比例",
                                                value: stageSettings.scale,
                                                min: PORTRAIT_STAGE_SCALE_MIN,
                                                max: PORTRAIT_STAGE_SCALE_MAX,
                                                step: 0.01,
                                                suffix: "x",
                                                testId: "character-dossier-stage-scale",
                                                onChange: (value) =>
                                                  updatePortraitStageSettingsForCharacter(stageCharacterKey, {
                                                    scale: value,
                                                  }),
                                              })}
                                              {renderStageSlider({
                                                label: "左右微调",
                                                value: stageSettings.offsetX,
                                                min: PORTRAIT_STAGE_OFFSET_X_MIN,
                                                max: PORTRAIT_STAGE_OFFSET_X_MAX,
                                                step: 1,
                                                suffix: "%",
                                                testId: "character-dossier-stage-offset-x",
                                                onChange: (value) =>
                                                  updatePortraitStageSettingsForCharacter(stageCharacterKey, {
                                                    offsetX: value,
                                                  }),
                                              })}
                                              {renderStageSlider({
                                                label: "脚底微调",
                                                value: stageSettings.offsetY,
                                                min: PORTRAIT_STAGE_OFFSET_Y_MIN,
                                                max: PORTRAIT_STAGE_OFFSET_Y_MAX,
                                                step: 1,
                                                suffix: "%",
                                                testId: "character-dossier-stage-offset-y",
                                                onChange: (value) =>
                                                  updatePortraitStageSettingsForCharacter(stageCharacterKey, {
                                                    offsetY: value,
                                                  }),
                                              })}
                                            </div>
                                          </div>

                                          <div className="rounded-lg border border-white/10 bg-black/18 p-3">
                                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                              <div>
                                                <div className="text-[10px] font-semibold tracking-[0.16em] text-white/48">行动模式</div>
                                                <div className="mt-1 text-[11px] text-white/34">
                                                  跟随主角会始终出现在当前场景；地点概率隐藏。
                                                </div>
                                              </div>
                                              <div className="inline-flex rounded-md border border-white/10 bg-black/24 p-0.5">
                                                {([
                                                  { id: "mobile", label: "流动人物" },
                                                  { id: "fixed", label: "固定人物" },
                                                  { id: "following", label: "跟随主角" },
                                                ] as const).map((mode) => (
                                                  <button
                                                    key={mode.id}
                                                    type="button"
                                                    onClick={() => setCharacterMobilityMode(character.id, mode.id)}
                                                    className={`rounded px-3 py-1.5 text-[11px] font-semibold transition ${
                                                      mobilityMode === mode.id
                                                        ? "bg-border-gold/18 text-border-gold"
                                                        : "text-white/45 hover:text-white"
                                                    }`}
                                                    data-testid={`character-dossier-mobility-${mode.id}`}
                                                  >
                                                    {mode.label}
                                                  </button>
                                                ))}
                                              </div>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                              {mobilityMode === "following" && (
                                                <span className="w-full text-[11px] text-border-gold/68">
                                                  这个人物会跟着玩家移动，不参与可能活动地点抽签；仍可保留活动地点作为设定资料。
                                                </span>
                                              )}
                                              {activityLocations.length > 0 ? (
                                                activityLocations.map((location, index) => (
                                                  <span key={`${location.sceneId || ""}:${location.locationKey || ""}:${index}`} className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] text-white/54">
                                                    {location.title || location.locationKey || location.sceneId || "地点"}
                                                  </span>
                                                ))
                                              ) : (
                                                <span className="text-[11px] text-white/35">还没有登记可能活动地点。</span>
                                              )}
                                            </div>
                                          </div>

                                          <div className="rounded-lg border border-white/10 bg-black/18 p-3">
                                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                              <div>
                                                <div className="text-[10px] font-semibold tracking-[0.16em] text-white/48">人设参考图</div>
                                                <div className="mt-1 text-[11px] text-white/34">每张参考图拥有独立立绘库；系统只读取当前选中的参考图。</div>
                                              </div>
                                              <div className="flex flex-wrap gap-2">
                                                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 text-[11px] text-white/70 transition hover:border-border-gold/28 hover:text-border-gold">
                                                  <ImageIcon className="h-3.5 w-3.5" />
                                                  上传参考图
                                                  <input
                                                    type="file"
                                                    accept="image/*"
                                                    className="hidden"
                                                    onChange={(event) => {
                                                      void handleCharacterReferenceUpload(character, event.currentTarget.files?.[0]);
                                                      event.currentTarget.value = "";
                                                    }}
                                                  />
                                                </label>
                                                <button
                                                  type="button"
                                                  onClick={() => void generateCharacterReferenceFromDossier(character)}
                                                  disabled={characterDossierStatus.state === "generating"}
                                                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-gold/26 bg-border-gold/10 px-2.5 text-[11px] font-semibold text-border-gold transition hover:border-border-gold/46 disabled:opacity-45"
                                                  data-testid="character-dossier-generate-reference"
                                                >
                                                  <WandSparkles className="h-3.5 w-3.5" />
                                                  生成参考图
                                                </button>
                                              </div>
                                            </div>
                                            <textarea
                                              value={characterReferencePromptById[character.id] || ""}
                                              onChange={(event) =>
                                                setCharacterReferencePromptById((current) => ({
                                                  ...current,
                                                  [character.id]: event.target.value,
                                                }))
                                              }
                                              className="mb-3 min-h-[62px] w-full resize-y rounded-md border border-white/10 bg-black/24 px-2.5 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/24"
                                              placeholder="可选：描述新参考图，比如更接近原作、服装细节、年龄感、发型等。"
                                              data-testid="character-dossier-reference-prompt"
                                            />
                                            {references.length > 0 ? (
                                              <div className="flex gap-2 overflow-x-auto pb-1">
                                                {references.map((reference) => {
                                                  const selected = selectedReference?.id === reference.id;
                                                  return (
                                                    <button
                                                      key={reference.id}
                                                      type="button"
                                                      onClick={() => selectCharacterReference(character.id, reference.id)}
                                                      onDoubleClick={() =>
                                                        setDossierImagePreviewTarget({
                                                          src: getCharacterReferenceDisplayImage(reference),
                                                          label: reference.label || "人设参考图",
                                                          note: reference.note,
                                                        })
                                                      }
                                                      className={`h-24 w-16 shrink-0 overflow-hidden rounded-md border transition ${
                                                        selected
                                                          ? "border-border-gold/70 shadow-[0_0_18px_rgba(232,199,122,0.18)]"
                                                          : "border-white/10 opacity-75 hover:border-border-gold/36 hover:opacity-100"
                                                      }`}
                                                      title="单击选中；双击查看大图"
                                                      data-testid="character-dossier-reference"
                                                    >
                                                      <img src={getCharacterReferenceDisplayImage(reference)} alt={reference.label || "参考图"} className="h-full w-full object-cover object-top" draggable={false} />
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            ) : (
                                              <div className="rounded-lg border border-white/10 bg-black/24 px-3 py-5 text-center text-[12px] text-white/40">
                                                还没有参考图。上传或生成一张后，立绘会挂在这张参考图下面。
                                              </div>
                                            )}
                                          </div>

                                          <div className="rounded-lg border border-white/10 bg-black/18 p-3">
                                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                              <div>
                                                <div className="text-[10px] font-semibold tracking-[0.16em] text-white/48">当前参考图的立绘库</div>
                                                 <div className="mt-1 text-[11px] text-white/34">基础人设先生成4种表情；每组横向双动作再各自生成动作图和4种表情。</div>
                                              </div>
                                            </div>
                                            {variants.length > 0 ? (
                                              <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                                                {variants.map((variant) => (
                                                  <button
                                                    key={variant.id}
                                                    type="button"
                                                    onDoubleClick={() =>
                                                      setDossierImagePreviewTarget({
                                                        src: getCharacterReferenceDisplayImage(variant),
                                                        label: variant.label || variant.mood || "立绘",
                                                        note: variant.note,
                                                      })
                                                    }
                                                    className="rounded-lg border border-white/10 bg-white/[0.035] p-2 text-left transition hover:border-border-gold/28"
                                                    title="双击查看大图"
                                                    data-testid="character-dossier-portrait-variant"
                                                  >
                                                    <span className="block h-24 overflow-hidden rounded-md bg-black/24">
                                                      <img src={getCharacterReferenceDisplayImage(variant)} alt={variant.label || "立绘"} className="h-full w-full object-contain object-bottom" draggable={false} />
                                                    </span>
                                                    <span className="mt-1 block truncate text-[11px] font-semibold text-white/75">{variant.label || variant.mood || "未命名"}</span>
                                                  </button>
                                                ))}
                                              </div>
                                            ) : (
                                              <div className="mb-3 rounded-lg border border-white/10 bg-black/24 px-3 py-5 text-center text-[12px] text-white/40">
                                                当前参考图下还没有立绘差分。
                                              </div>
                                            )}
                                            <textarea
                                              value={portraitLibraryDraftTextByCharacter[character.id] || ""}
                                              onChange={(event) =>
                                                setPortraitLibraryDraftTextByCharacter((current) => ({
                                                  ...current,
                                                  [character.id]: event.target.value,
                                                }))
                                              }
                                              className="min-h-[72px] w-full resize-y rounded-md border border-white/10 bg-black/24 px-2.5 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/24"
                                              placeholder="可选：特别提醒 AI 想要或不要的动作、表情。留空时由 AI 根据人物设定安排。"
                                              data-testid="character-dossier-portrait-drafts"
                                            />
                                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                              <div className="min-w-0 text-[11px] text-white/42">
                                                {statusForCharacter && characterDossierStatus.message
                                                  ? characterDossierStatus.message
                                                  : "生成后会保存到当前选中参考图，不污染其他参考图。"}
                                              </div>
                                              <div className="flex shrink-0 items-center gap-2">
                                                <label className="inline-flex h-8 items-center gap-1 border border-white/10 bg-white/[0.04] px-2 text-[10px] text-white/60">
                                                  数量
                                                  <select
                                                    value={normalizeCharacterPortraitLibraryTarget(
                                                      portraitLibraryCountByCharacter[character.id] ||
                                                      (activeScenario.characterProfiles || []).find((profile) =>
                                                        profile.id === character.profileId || profile.id === character.id || profile.name === character.name,
                                                      )?.portraitVariantTargetCount,
                                                    )}
                                                    onChange={(event) => setPortraitLibraryCountByCharacter((current) => ({
                                                      ...current,
                                                      [character.id]: normalizeCharacterPortraitLibraryTarget(event.target.value),
                                                    }))}
                                                    disabled={characterDossierStatus.state === "generating"}
                                                    className="h-5 bg-black/35 text-center text-[10px] text-white outline-none"
                                                    aria-label={`${character.name}立绘数量`}
                                                  >
                                                    {CHARACTER_PORTRAIT_LIBRARY_TARGET_OPTIONS.map((option) => (
                                                      <option key={option} value={option}>{option}</option>
                                                    ))}
                                                  </select>
                                                </label>
                                                <button
                                                  type="button"
                                                  onClick={() => void generateDossierPortraitLibrary(character)}
                                                  disabled={!selectedReference || characterDossierStatus.state === "generating"}
                                                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-gold/28 bg-border-gold/12 px-2.5 text-[11px] font-medium text-border-gold transition hover:border-border-gold/55 disabled:opacity-40"
                                                  data-testid="character-dossier-generate-portrait-library"
                                                >
                                                  <Sparkles className="h-3.5 w-3.5" />
                                                   一键生成 {normalizeCharacterPortraitLibraryTarget(
                                                     portraitLibraryCountByCharacter[character.id] ||
                                                     (activeScenario.characterProfiles || []).find((profile) =>
                                                       profile.id === character.profileId || profile.id === character.id || profile.name === character.name,
                                                     )?.portraitVariantTargetCount,
                                                   )} 张差分
                                                </button>
                                              </div>
                                            </div>
                                          </div>
                                        </>
                                      );
                                    })()}
                                  </section>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </motion.div>
          )}
        </AnimatePresence>

        {characterComposerTargetId && (
          <CharacterDossierComposer
            open
            scenario={activeScenario}
            settings={settings}
            initialProfile={
              characterComposerTargetId === "__new__"
                ? null
                : getCharacterComposerProfile(worldCharacters[characterComposerTargetId])
            }
            onClose={() => setCharacterComposerTargetId(null)}
            onSave={saveComposedWorldCharacter}
          />
        )}

        {characterActivityPlaceTarget && (
          <CharacterActivityPlaceComposer
            open
            mode="generate"
            characterName={characterActivityPlaceTarget.characterName}
            onClose={() => setCharacterActivityPlaceTarget(null)}
            onConfirm={async (instruction) => {
              const character = worldCharacters[characterActivityPlaceTarget.characterId];
              setCharacterActivityPlaceTarget(null);
              if (character) await requestCharacterActivityPlace(character, instruction);
            }}
          />
        )}

        <AnimatePresence>
          {dossierImagePreviewTarget && (
            <motion.div
              key="dossier-image-preview"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="wg-game-modal-overlay absolute inset-0 z-[86] flex items-center justify-center bg-black/74 p-4 backdrop-blur-sm"
              data-testid="dossier-image-preview"
              onClick={() => setDossierImagePreviewTarget(null)}
            >
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.985 }}
                className="flex max-h-[88vh] w-[min(720px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-white/12 bg-[#0b0d12]/96 shadow-2xl"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">
                      {dossierImagePreviewTarget.label}
                    </div>
                    {dossierImagePreviewTarget.note && (
                      <div className="mt-0.5 truncate text-[11px] text-white/42">
                        {dossierImagePreviewTarget.note}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDossierImagePreviewTarget(null)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/54 transition hover:text-white"
                    title="关闭预览"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex min-h-0 flex-1 items-center justify-center bg-black/28 p-4">
                  <img
                    src={dossierImagePreviewTarget.src}
                    alt={dossierImagePreviewTarget.label}
                    className="max-h-[72vh] max-w-full object-contain"
                    draggable={false}
                  />
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {sceneMapOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="wg-map-overlay wg-world-map-overlay absolute inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm"
              data-testid="scene-map-overlay"
              data-transition-mode={
                sceneTransitionCue?.mode === "map-zoom" ? "map-zoom" : undefined
              }
            >
              <div
                ref={sceneMapPanelRef}
                className="wg-map-panel wg-world-map-panel relative flex w-full flex-col overflow-hidden"
                data-frameless={sceneMapViewMode === "layered" ? "true" : undefined}
                data-transition-mode={
                  sceneTransitionCue?.mode === "map-zoom" ? "map-zoom" : undefined
                }
                style={
                  sceneTransitionCue?.mode === "map-zoom"
                    ? {
                        transformOrigin: `${sceneTransitionCue.mapOriginX}% ${sceneTransitionCue.mapOriginY}%`,
                        animation: "none",
                      }
                    : undefined
                }
              >
                {sceneMapViewMode === "layered" ? (
                  <button
                    type="button"
                    onClick={() => setSceneMapOpen(false)}
                    className="wg-world-map-floating-close"
                    data-testid="scene-map-close"
                    title="关闭世界地图"
                    aria-label="关闭地图"
                  >
                    <X className="h-4 w-4" />
                    <span>关闭地图</span>
                  </button>
                ) : (
                  <div className="wg-map-header wg-world-map-header flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-border-gold flex items-center gap-2">
                        <Map className="w-5 h-5" /> 世界地图
                      </h2>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSceneMapOpen(false)}
                        className="wg-world-map-close"
                        data-testid="scene-map-close"
                        title="关闭地图"
                        aria-label="关闭地图"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                )}
                {sceneMapViewMode !== "layered" && (
                <div className="mb-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-2.5 py-2">
                    <div className="inline-flex shrink-0 rounded-md border border-white/10 bg-black/28 p-0.5">
                      {availableSceneMapScopes.map((scope) => (
                        <button
                          key={scope}
                          type="button"
                          onClick={() => {
                            setSceneMapScope(scope);
                            if (scope !== "regions") {
                              setSelectedSceneMapNodeId(null);
                            }
                          }}
                          className={`rounded px-2.5 py-1 text-[11px] font-semibold transition ${
                            sceneMapScope === scope
                              ? "bg-border-gold/18 text-border-gold"
                              : "text-white/45 hover:text-white"
                          }`}
                        >
                          {sceneMapScopeLabels[scope]}
                        </button>
                      ))}
                    </div>
                    {sceneMapScope === "region" && availableSceneMapRegions.length ? (
                      <select
                        value={activeRegionId || ""}
                        onChange={(event) => setSceneMapRegionId(event.target.value || null)}
                        className="rounded-md border border-white/10 bg-[#0a0b0d] px-2.5 py-1.5 text-xs text-white outline-none transition focus:border-border-gold/45"
                      >
                        {availableSceneMapRegions.map((region) => (
                          <option key={region.id} value={region.id}>
                            {region.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    <div className="relative min-w-[220px] flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/34" />
                      <input
                        type="search"
                        value={sceneMapSearchQuery}
                        onChange={(event) => setSceneMapSearchQuery(event.target.value)}
                        placeholder={activeSceneMapSearchPlaceholder}
                        className="w-full rounded-md border border-white/10 bg-[#0a0b0d] py-1.5 pl-8 pr-2 text-xs text-white outline-none transition focus:border-border-gold/45"
                      />
                    </div>
                    <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] text-white/45">
                      {normalizedSceneMapSearchQuery
                        ? `${activeSceneMapSearchResults.length} 个匹配`
                        : activeSceneMapCountLabel}
                    </span>
                  </div>
                  {normalizedSceneMapSearchQuery && activeSceneMapSearchResults.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {activeSceneMapSearchResults.slice(0, 12).map((node) => (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => {
                            if (sceneMapScope === "regions") {
                              selectSceneMapRegion(node.id);
                              return;
                            }
                            setSelectedSceneMapNodeId(node.id);
                          }}
                          className="shrink-0 rounded-full border border-cyan-300/24 bg-cyan-300/10 px-2.5 py-1 text-[10px] text-cyan-100"
                        >
                          {node.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {sceneMapViewMode === "illustrated" && layeredMapSpaces.length > 0 && (
                    <div className="rounded-lg border border-cyan-100/14 bg-[#0b1719]/72 px-2.5 py-2" data-testid="map-space-navigator">
                      <div className="flex flex-wrap items-center gap-1 text-[10px] text-cyan-50/54">
                        {mapSpaceBreadcrumb.map((space, index) => (
                          <div key={space.id} className="flex items-center gap-1">
                            {index > 0 && <ChevronRight className="h-3 w-3 text-cyan-100/28" />}
                            <button
                              type="button"
                              onClick={() => {
                                setActiveMapSpaceId(space.id);
                                setSceneMapScope("allLocations");
                              }}
                              className={space.id === activeMapSpace?.id ? "font-semibold text-cyan-50" : "hover:text-cyan-50"}
                            >
                              {space.name}
                            </button>
                          </div>
                        ))}
                        <span className="ml-auto rounded-full border border-cyan-100/14 px-2 py-0.5 text-cyan-50/46">
                          人物所在：{layeredMapSpaces.find((space) => space.id === currentSceneMapSpaceId)?.name || "地表"}
                        </span>
                      </div>
                      {layeredMapSpaces.length > 1 && (
                        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5" aria-label="已发现地图空间树">
                          {layeredMapSpaces
                            .slice()
                            .sort((left, right) => Number(left.depth || 0) - Number(right.depth || 0) || Number(left.createdAt || 0) - Number(right.createdAt || 0))
                            .map((space) => (
                              <button
                                key={space.id}
                                type="button"
                                data-testid={`map-space-${space.id}`}
                                onClick={() => {
                                  setActiveMapSpaceId(space.id);
                                  setSceneMapScope("allLocations");
                                }}
                                className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] transition ${
                                  space.id === activeMapSpace?.id
                                    ? "border-cyan-100/46 bg-cyan-200/16 text-cyan-50"
                                    : space.id === currentSceneMapSpaceId
                                      ? "border-amber-200/34 bg-amber-200/8 text-amber-50/78"
                                      : "border-white/10 bg-black/24 text-white/46 hover:text-white/76"
                                }`}
                              >
                                {"↳ ".repeat(Math.min(Number(space.depth || 0), 3))}{space.name}
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                )}
                <GameplayMap
                  leaving={sceneTransitionCue?.mode === "map-zoom" && currentScene.id !== sceneTransitionCue.sourceSceneId}
                  worldTitle={activeScenario?.title}
                  worldTimeMinutes={runtimeState.totalMinutes}
                  initialDetailSpaceId={mapEventTile?.mapSpaceId || currentSceneMapSpaceId}
                  eventPreview={mapEventPreview ? {
                    key: mapEventPreview.id,
                    sceneId: mapEventPreview.sceneId,
                    locationName: mapEventPreview.locationName,
                  } : undefined}
                  regionLightModes={extractScenarioRegionLightModes(activeScenario)}
                  mapSpaces={layeredMapSpaces}
                  connections={illustratedMapConnections}
                  searchCharacters={mapSearchCharacters}
                  liveWorldEvents={dailyMapLiveEvents}
                  mapPortals={mapPortals}
                  tiles={illustratedRegionMaps}
                  planningRegions={layeredPlanningRegions}
                  activeMapSpaceId={activeMapSpace?.id}
                  currentMapSpaceId={currentSceneMapSpaceId}
                  currentSceneId={currentScene.id}
                  initialFocusRegionId={currentSceneMapTile?.regionId || currentSceneRegionId || currentScenePresetLocation?.regionId || undefined}
                  disabled={isGenerating}
                  onSelectMapSpace={(mapSpaceId) => {
                    setActiveMapSpaceId(mapSpaceId);
                    setSceneMapScope("allLocations");
                  }}
                  onVisitScene={(sceneId, origin) => {
                    if (sceneId === currentScene.id) {
                      setSceneMapOpen(false);
                      void Promise.resolve(revisitScene(sceneId));
                      return;
                    }
                    const transitionStarted = runSceneTransition(
                      () => revisitScene(sceneId, { closeMap: false }),
                      origin,
                      "map-zoom",
                      sceneId,
                    );
                    if (!transitionStarted) setSceneMapOpen(false);
                  }}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {<InventoryItemInspect
          performInventoryItemAction={performInventoryItemAction}
          inventoryItemInspectOpen={inventoryItemInspectOpen}
          closeInventoryItemInteraction={closeInventoryItemInteraction}
          gameplayWorldState={gameplayWorldState} gameplayCatalog={gameplayCatalog}
          focusedInventoryItem={focusedInventoryItem}
          formatInventoryEffectLabels={formatInventoryEffectLabels}
        />}

        {!creatorPreviewSession && updateDailyChronicleSettings && settleDailyChronicleDay && completeDailySleepAndWake && (
          <DailyChronicleModal
            open={dailyModalState.open}
            mode={dailyModalState.mode}
            autoTriggeredSleep={dailyModalState.autoTriggered}
            initialSettingsOpen={Boolean(dailyModalState.initialSettingsOpen)}
            worldTitle={activeScenario?.title || activeWorldSaveName || "世界"}
            currentSceneTitle={currentSceneDisplayTitle}
            currentTotalMinutes={runtimeState.totalMinutes}
            dailyChronicle={dailyChronicle}
            dailyMapEventCount={currentDailyMapEventCount}
            modelLabel={dailyModalState.open && configured(settings, "text") ? storyModelLabel(settings) : undefined}
            liveWorldEvents={dailyMapLiveEvents}
            worldCharacters={worldCharacters}
            scenesById={scenesById}
            atlasProps={dailyChronicleAtlasProps}
            planningDay={dailyDayPlanning}
            planError={dailyPlanError}
            onClose={() =>
              setDailyModalState((prev) => ({
                ...prev,
                open: false,
                autoTriggered: false,
                initialSettingsOpen: false,
              }))
            }
            onChangeDailyMapEventCount={(nextCount) =>
              setSettings({
                ...settings,
                dailyMapEventCount: normalizeDailyMapEventCount(nextCount),
              })
            }
            onUpdateSettings={(patch) => {
              const prevSleepHour = dailyChronicle.sleepSchedule.sleepStartHour;
              const updated = updateDailyChronicleSettings(patch);
              if (
                patch.sleepStartHour !== undefined &&
                updated.sleepSchedule.sleepStartHour !== prevSleepHour
              ) {
                setChoiceFeedback(
                  `已更新每日休息时段：${formatSleepWindowLabel(updated.sleepSchedule.sleepStartHour)}（下次入睡起生效）`,
                );
              }
              return updated;
            }}
            onPlanTodayNow={(overrideCount) => triggerPlanTodayNow(true, overrideCount)}
            onSettleToday={settleDailyChronicleDay}
            onCompleteSleepAndWake={async (params) => {
              if (focusHotspotId) {
                void closeFocusHotspot(focusHotspot);
              }
              return completeDailySleepAndWake(params);
            }}
            onVisitMapEvent={(ev) => {
              if (ev.sceneId === currentScene.id) {
                openDailyEventOnStage(ev);
              } else {
                void Promise.resolve(revisitScene(ev.sceneId, { closeMap: true }));
              }
            }}
            onSwitchToSleep={() => {
              if (focusHotspotId) {
                void closeFocusHotspot(focusHotspot);
              }
              setDailyModalState({
                open: true,
                mode: "sleep",
                autoTriggered: false,
                initialSettingsOpen: false,
              });
            }}
          />
        )}

        {manualOpen && <PlayManual settings={settings} configure={openSettings} close={() => setManualOpen(false)} />}
        {allowHelp && (
          dailyModalState.open ? (dailyModalState.mode === "sleep" && <PlayHint id="night" textReady={canAutoPlan} />)
          : sceneMapOpen ? <PlayHint id={dailyMapLiveEvents.length ? "event" : "map"} textReady={canAutoPlan} />
          : selectingPhoto ? (!photoTool && <PlayHint id="photo" textReady={canAutoPlan} />)
          : !encounterSuppressed && !invitation.active && !invitation.panel && isCurrentSceneVisualReady && settings.enablePanorama !== false &&
            settings.panoramaLookMode === "drag" && <PlayHint id="panorama" textReady={canAutoPlan} />
        )}
        {settingsModal}
        {objectInteractionTarget?.sceneId === currentScene.id && (() => {
          const hotspot = currentScene.hotspots?.find(h => h.id === objectInteractionTarget.hotspotId);
          return hotspot ? <ObjectInteractionPanel key={`${activeWorldSaveId}:${currentScene.id}:${hotspot.id}`}
            hotspot={hotspot} scenario={activeScenario} characters={worldCharacters}
            presentIds={scenePresenceSummary.ledger.presentCharacterIds} settings={settings} busy={isGenerating}
            initialInput={objectInteractionTarget.initialInput}
            preferredCharacterId={objectInteractionTarget.preferredCharacterId}
            autoSubmit={objectInteractionTarget.autoSubmit}
            onSend={(text, selectedCharacterId) => sendDialogueHotspotMessage(currentScene.id, hotspot.id, text,
              { interactionCg: true, selectedCharacterId })}
            onDraw={turn => requestInteractionCg(currentScene.id, hotspot.id, turn)}
            onClose={() => setObjectInteractionTarget(null)} /> : null;
        })()}

        <WorldExportModal
          open={worldShareDialogOpen}
          title={activeScenario?.title || activeWorldSaveName || currentSceneDisplayTitle}
          subtitle={activeWorldSaveName || currentSceneDisplayTitle}
          sceneCount={Math.max(sceneHistory.length, Object.keys(scenesById || {}).length)}
          characterCount={Object.keys(worldCharacters || {}).length}
          mapTileCount={illustratedRegionMaps.length}
          canExportWithProgress={true}
          busy={isSharingWorld}
          progressText={worldShareProgress}
          error={worldShareError}
          notice={worldShareNotice}
          publishTestId="current-world-publish"
          onExport={(mode) => void handleShareCurrentWorld(mode)}
          onPublish={() => void handlePublishCurrentWorld()}
          onClose={() => setWorldShareDialogOpen(false)}
        />

        {<BreachDrawer
          breachDrawerOpen={breachDrawerOpen} setBreachDrawerOpen={setBreachDrawerOpen}
          breachRequestInput={breachRequestInput} setBreachRequestInput={setBreachRequestInput}
          manageableBreachExtensions={manageableBreachExtensions} submitBreachRequest={submitBreachRequest}
          setBreachExtensionEnabled={setBreachExtensionEnabled}
          deleteBreachExtension={deleteBreachExtension}
        />}

          <div
            ref={sceneViewportRef}
            onClickCapture={handleGameSurfaceClickCapture}
            onPointerMove={handleGameSurfacePointerMove}
            onPointerLeave={() => setHoveredHotspotId(null)}
            className="wg-scene-surface flex-1 h-full w-full relative bg-black overflow-hidden flex flex-col select-none"
            data-interaction-state={
              regionSelectMode ? "region" : isGenerating ? "generating" : "ready"
            }
          >
          {worldSaveStatus.message && (!followHudHidden || worldSaveStatus.state === "error") && (
            <div
              className={`wg-save-badge absolute left-6 top-[92px] z-32 max-w-[min(440px,calc(100%-3rem))] rounded-[4px] border px-2.5 py-1 text-[11px] shadow-[0_10px_24px_rgba(0,0,0,0.38)] backdrop-blur-md ${
                worldSaveStatus.state === "error"
                  ? "border-red-300/25 bg-red-950/60 text-red-100/90"
                  : "border-[#f3ede2]/12 bg-[#0a0b0f]/74 text-[#e4c37b]/88"
              }`}
            >
              {worldSaveStatus.message}
            </div>
          )}
          <div
            ref={sceneTransitionStageRef}
            className="wg-scene-visual-stage absolute inset-0"
            data-transition-mode={sceneTransitionCue?.mode}
            style={
              sceneTransitionCue
                ? {
                    transformOrigin: `${sceneTransitionCue.originX}% ${sceneTransitionCue.originY}%`,
                    animation: "none",
                  }
                : undefined
            }
          >
            {(characterCapacityPreviewSample || settings.enablePanorama !== false) &&
            sceneDisplayImageUrl &&
            shouldRenderSceneDisplay ? (
                <div
                  className="wg-panorama-stage-depth absolute inset-0"
                  data-dialogue-focused={isDialogueStageFocused && !selectingPhoto ? "true" : "false"}
                >
                  <PanoramaViewer
                  key={`${recordingFocusPosition?.yaw ?? ""}:${recordingFocusPosition?.pitch ?? ""}`}
                  src={sceneDisplayImageUrl}
                  resetKey={roundVisualKey}
                  initialPosition={recordingFocusPosition}
                  cameraCue={cameraCue}
                  motionIntensity={(settings.cameraMotionMode || "standard") as CameraMotionMode}
                  lookMode={selectingPhoto ? "drag" : settings.panoramaLookMode || "drag"}
                  dayNightLighting={panoramaDayNightLighting}
                  resumeNonce={panoramaResumeNonce}
                  activateReticleRef={activateReticleRef}
                  pointerLockBlocked={
                    settingsOpen || manualOpen ||
                    sceneMapOpen ||
                    sceneLightingPopoverOpen ||
                    topMenuOpen ||
                    dialogueOverflowOpen ||
                    logOpen ||
                    actionPanelOpen ||
                    layoutEditMode ||
                    regionSelectMode ||
                    isCreatorMode ||
                    isGenerating ||
                    Boolean(
                      regionDraft ||
                        worldPanelOpen ||
                        focusedInventoryItemId ||
                        (!selectingPhoto && (focusHotspotId || sceneEventPerformance)) ||
                        photoTool ||
                        worldShareDialogOpen ||
                        breachDrawerOpen ||
                        sceneRefreshComposerOpen ||
                        promotionDraft ||
                        characterComposerTargetId ||
                        characterActivityPlaceTarget ||
                        dossierImagePreviewTarget ||
                        characterLayerPanelOpen ||
                        focusVisualProbeOpen,
                    )
                  }
                  onPositionChange={panoramaView.update}
                  onProjectionChange={setPanoramaProjection}
                  onVisualReady={handlePanoramaVisualReady}
                  onUserInput={handlePanoramaUserInput}
                  onCameraCueSettled={notifyCameraCueSettled}
                />
                {isSceneRefreshBusy && (
                  <SceneSyncBadge
                    label={isCharacterPackageGenerating ? "正在重做场景状态" : undefined}
                  />
                )}
              </div>
            ) : (
                <StableImageFrame
                  targetSrc={
                    settings.enablePanorama !== false
                      ? ""
                      : sceneTransitionCue && !isTransitionVisualReady
                      ? sceneDisplayImageUrl
                      : isSceneDisplayFromCurrentScene
                      ? sceneDisplayImageUrl
                      : effectiveCurrentImageUrl
                  }
                  resetKey={roundVisualKey}
                  isImageRefreshing={isSceneRefreshBusy}
                  onVisualReady={handlePanoramaVisualReady}
                />
            )}
            <AnimatePresence>
              {sceneTransitionCue && (
                <div
                  ref={sceneTransitionCoverRef}
                  key={`scene-transition-cover:${sceneTransitionCue.nonce}`}
                  className="wg-scene-transition-cover pointer-events-none absolute inset-0 z-[28] overflow-hidden"
                  style={{ opacity: 0 }}
                  aria-hidden="true"
                >
                  <span className="wg-scene-transition-sweep" />
                </div>
              )}
            </AnimatePresence>
          </div>

          {!characterCapacityPreviewSample && renderPatchOverlayLayers()}

          {canShowSceneFxProbe && (
            <PanoramaLayer view={panoramaView}>{panoramaPosition => (
              <SceneFxProbe
                scene={currentScene}
                hotspots={sceneHotspots}
                viewState={panoramaPosition}
                projection={panoramaProjection}
                resetKey={`${currentScene.id}:${roundVisualKey}:${activeImageId || ""}`}
              />
            )}</PanoramaLayer>
          )}

          {<FocusVisualProbe
            currentScene={currentScene} updateHotspot={updateHotspot} regionSelectMode={regionSelectMode}
            focusVisualGenerationRef={focusVisualGenerationRef}
            canShowFocusVisualProbe={canShowFocusVisualProbe} focusVisualProbeOpen={focusVisualProbeOpen}
            setFocusVisualProbeOpen={setFocusVisualProbeOpen} sceneHotspots={sceneHotspots}
            getFocusHotspotKindLabel={getFocusHotspotKindLabel}
            startFocusVisualGeneration={startFocusVisualGeneration}
          />}

          {import.meta.env.DEV && isCreatorMode && (
            <PanoramaLayer view={panoramaView}>{panoramaPosition => (
              <CharacterLayerExperiment
                layer={characterLayer}
                onChange={(patch) => setCharacterLayer((layer) => ({ ...layer, ...patch }))}
                panelOpen={characterLayerPanelOpen}
                setPanelOpen={setCharacterLayerPanelOpen}
                projection={panoramaProjection}
                viewState={panoramaPosition}
                viewportElement={sceneViewportRef.current}
                lighting={characterSceneLighting}
              />
            )}</PanoramaLayer>
          )}

          {!characterCapacityPreviewSample && !selectingPhoto && !regionSelectMode && sceneHotspots.length > 0 && (
            <PanoramaLayer view={panoramaView}>{renderSceneHotspots}</PanoramaLayer>
          )}
          {/* 两态景深氛围层：逛图态 0 压暗 0 模糊；进入对话态 0.38s 柔缓过渡为轻压暗 + 极轻微 1.8px 景深虚化 + 底部托底暗角 */}
          <div
            className="wg-dialogue-atmosphere pointer-events-none absolute inset-0 z-[31]"
            data-dialogue-active={isDialogueStageFocused && !selectingPhoto ? "true" : "false"}
            aria-hidden="true"
          />
          {renderFollowingCompanions()}
          {renderPassingCharactersAndEncounterOverlay()}
          <AnimatePresence>{renderFocusInteractionLayer()}</AnimatePresence>
          {!sceneMapOpen && renderBackgroundTaskStack()}
          <PanoramaLayer view={panoramaView}>
            {position => <AnimatePresence>{renderRuntimeEventCue(position)}</AnimatePresence>}
          </PanoramaLayer>
          <AnimatePresence>{renderOpeningPerformanceGate()}</AnimatePresence>
          <AnimatePresence>
            {breachEnabled && streamCollapsed && !focusHotspotId && !regionSelectMode && (
              <motion.button
                key="breach-world-button"
                data-testid="breach-world-button"
                type="button"
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.16 }}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  playUiSound("open");
                  setStreamCollapsed(false);
                }}
                className="pointer-events-auto absolute right-4 top-[202px] z-[42] inline-flex items-center gap-2 rounded-full border border-cyan-200/24 bg-black/48 px-3 py-1.5 text-[11px] font-semibold text-cyan-100 shadow-[0_12px_30px_rgba(0,0,0,0.42)] backdrop-blur-md transition hover:bg-cyan-300/10 sm:right-5 lg:top-[74px]"
              >
                <WandSparkles className="h-3.5 w-3.5" />
                越界功能台
              </motion.button>
            )}
          </AnimatePresence>

          {isGenerating && (
            <div className="wg-generation-pill absolute left-4 top-[132px] z-32 rounded-full border border-border-gold/20 bg-black/38 px-3 py-1.5 text-[10px] tracking-[0.18em] text-border-gold/85 shadow-[0_8px_22px_rgba(0,0,0,0.35)] backdrop-blur-md pointer-events-none">
              {generationTitle}
            </div>
          )}

          {canShowSceneRefreshTools && (
          <div className="wg-scene-tools absolute right-4 top-[188px] z-20 flex max-w-[min(640px,calc(100%-2rem))] flex-col items-end gap-2">
            <div className="flex max-w-full gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSceneRefreshComposerOpen((open) => !open)}
                disabled={isGenerating || isSceneRefreshBusy || !currentImageUrl}
                className="wg-tool-button wg-scene-tool-button shrink-0 rounded-full border border-border-gold/25 bg-black/45 px-3 py-1.5 text-[11px] text-border-gold hover:bg-border-gold/10 disabled:opacity-50 flex items-center gap-1.5 backdrop-blur-md"
                title="刷新当前地点：生成同地点的新场景版本"
              >
                <RefreshCcw className={`w-3.5 h-3.5 ${isSceneRefreshBusy ? "animate-spin" : ""}`} />
                刷新场景
              </button>
              {isCreatorMode && (
                <>
                  {import.meta.env.DEV && <button
                    onClick={() => {
                      const panoramaPosition = readPanoramaPosition();
                      setCharacterLayer((layer) => {
                        const nextVisible = !layer.visible;
                        return {
                          ...layer,
                          visible: nextVisible,
                          yaw: nextVisible ? normalizeYaw(panoramaPosition.yaw) : layer.yaw,
                          pitch: nextVisible
                            ? clampPitch(
                                panoramaPosition.pitch -
                                  (panoramaPosition.verticalFov || Math.PI * 0.38) * 0.31,
                              )
                            : layer.pitch,
                        };
                      });
                      setCharacterLayerPanelOpen(true);
                    }}
                    className={`wg-tool-button wg-scene-tool-button shrink-0 rounded-full border px-3 py-1.5 text-[11px] backdrop-blur-md transition-colors flex items-center gap-1.5 ${
                      characterLayer.visible
                        ? "border-cyan-100/35 bg-cyan-400/14 text-cyan-50 hover:bg-cyan-400/20"
                        : "border-white/12 bg-black/45 text-white/60 hover:border-cyan-100/26 hover:text-cyan-50"
                    }`}
                    title="人物层实验：临时叠加独立角色，不写入场景图"
                  >
                    <UserRound className="h-3.5 w-3.5" />
                    人物层
                  </button>}
                  <button
                    type="button"
                    onClick={() => void generateCharacterStatePackage()}
                    disabled={isGenerating || isSceneRefreshBusy || !currentImageUrl}
                    className="wg-tool-button wg-scene-tool-button shrink-0 rounded-full border border-fuchsia-200/30 bg-black/45 px-3 py-1.5 text-[11px] text-fuchsia-50/82 backdrop-blur-md transition-colors hover:border-fuchsia-100/50 hover:bg-fuchsia-400/12 disabled:opacity-45 disabled:hover:bg-black/45 flex items-center gap-1.5"
                    title="创作者修复工具：重新生成当前场景的人物分层素材与互动热点"
                  >
                    <Users className={`h-3.5 w-3.5 ${isCharacterPackageGenerating ? "animate-pulse" : ""}`} />
                    重做人物分层
                  </button>
                </>
              )}
            </div>

            <AnimatePresence>
              {sceneRefreshComposerOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="wg-scene-refresh-composer w-[min(420px,calc(100vw-2rem))] rounded-lg border border-border-gold/20 bg-black/62 p-2 shadow-[0_14px_34px_rgba(0,0,0,0.38)] backdrop-blur-md"
                >
                  <div className="flex items-center gap-2">
                    <input
                      value={sceneRefreshInput}
                      onChange={(event) => setSceneRefreshInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          submitSceneRefresh();
                        }
                        if (event.key === "Escape") {
                          setSceneRefreshComposerOpen(false);
                        }
                      }}
                      disabled={isSceneRefreshBusy}
                      placeholder="想让这个场景怎么变化？可留空"
                      className="wg-input min-w-0 flex-1 rounded-md border border-white/10 bg-black/42 px-2.5 py-1.5 text-[12px] text-white/88 outline-none placeholder:text-white/34 focus:border-border-gold/36 disabled:opacity-50"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={submitSceneRefresh}
                      disabled={isSceneRefreshBusy || !currentImageUrl}
                      className="wg-tool-button inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-border-gold/24 bg-border-gold/12 px-2 text-[10px] text-border-gold hover:bg-border-gold/18 disabled:opacity-50"
                      title="生成轻互动场景版本"
                    >
                      <RefreshCcw className="h-3.5 w-3.5" />
                      刷新
                    </button>
                    <button
                      type="button"
                      onClick={() => setSceneRefreshComposerOpen(false)}
                      className="wg-tool-button inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/5 text-white/52 hover:text-white/86"
                      title="关闭"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {sceneImageVersions.length > 1 && (
              <div className="flex max-w-full gap-1.5 overflow-x-auto pb-1">
                {sceneImageVersions.map((image, index) => {
                  const isActiveVersion = image.id === activeImageId;
                  const imageLabel = getSceneImageVersionLabel(
                    currentScene,
                    image,
                    index,
                    sceneImageVersions.length,
                  );
                  const modeLabel = image.visualGenerationMode
                    ? sceneGenerationModeMeta[image.visualGenerationMode]?.shortLabel
                    : "";
                  return (
                    <div key={image.id} className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setActiveImage(currentScene.id, image.id)}
                        className={`wg-tool-button wg-version-chip max-w-[180px] shrink-0 truncate rounded-full border px-2.5 py-1 text-[10px] backdrop-blur-md transition-colors ${
                          isActiveVersion
                            ? "border-border-gold/42 bg-border-gold/18 text-border-gold"
                            : "border-white/10 bg-black/38 text-white/54 hover:border-border-gold/24 hover:text-border-gold/86"
                        }`}
                        style={{ "--wg-action-delay": `${Math.min(index, 8) * 30}ms` } as CSSProperties}
                        title={image.refreshInstruction || image.prompt || currentSceneDisplayTitle}
                      >
                        {imageLabel}
                        {modeLabel ? <span className="ml-1 text-white/42">{modeLabel}</span> : null}
                      </button>
                      {isActiveVersion && (
                        <button
                          type="button"
                          onClick={() => startEditingImageVersion(image, index)}
                          className="wg-tool-button inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-black/38 text-white/48 hover:border-border-gold/25 hover:text-border-gold"
                          title="修改这个场景版本名"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <AnimatePresence>
              {editingImageVersionId && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="flex w-[min(360px,calc(100vw-2rem))] items-center gap-2 rounded-lg border border-white/10 bg-black/58 px-2 py-1.5 backdrop-blur-md"
                >
                  <input
                    value={imageVersionNameInput}
                    onChange={(event) => setImageVersionNameInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        submitImageVersionRename();
                      }
                      if (event.key === "Escape") {
                        setEditingImageVersionId(null);
                        setImageVersionNameInput("");
                      }
                    }}
                    className="wg-input min-w-0 flex-1 bg-transparent text-[11px] text-white/86 outline-none placeholder:text-white/30"
                    placeholder="版本名称"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={submitImageVersionRename}
                    className="wg-tool-button inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-gold/24 bg-border-gold/12 text-border-gold hover:bg-border-gold/18"
                    title="保存名称"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingImageVersionId(null);
                      setImageVersionNameInput("");
                    }}
                    className="wg-tool-button inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/5 text-white/52 hover:text-white/86"
                    title="取消"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
            {isCreatorMode && <CreatorLayerPanel
              statusPanel={statusPanel} visibleStatusItems={visibleStatusItems} isCreatorMode={isCreatorMode}
              creatorCharacterPatchesVisible={creatorCharacterPatchesVisible}
              setCreatorCharacterPatchesVisible={setCreatorCharacterPatchesVisible}
              creatorPreviewPatchId={creatorPreviewPatchId} setCreatorPreviewPatchId={setCreatorPreviewPatchId}
              activeSceneImageVersion={activeSceneImageVersion} hotspotsById={hotspotsById}
              characterVisibilityContext={characterVisibilityContext} layerSummary={layerSummary}
            />}
          </div>
          )}

          {imageRefreshError && (
            <div className="wg-error-badge absolute left-4 right-4 top-[216px] z-32 rounded-lg border border-red-400/20 bg-red-950/55 px-3 py-2 text-[11px] text-red-100/90 backdrop-blur-md">
              场景刷新失败，已保留旧场景：{imageRefreshError}
            </div>
          )}

          <AnimatePresence>
            {(regionSelectMode || selectingPhoto) && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className={`absolute inset-0 z-[64] select-none ${selectingPhoto && !photoTool ? "pointer-events-none" : "wg-region-overlay pointer-events-auto touch-none overscroll-none"}`}
                onPointerDown={handleRegionPointerDown}
                onPointerMove={handleRegionPointerMove}
                onPointerUp={handleRegionPointerEnd}
                onPointerCancel={cancelDrawing}
                onLostPointerCapture={cancelDrawing}
                onTouchMove={(event) => event.preventDefault()}
                onContextMenu={(event) => event.preventDefault()}
              >
                {!selectingPhoto && <div className="wg-region-dim absolute inset-0" />}
                <RegionTools tool={selectingPhoto ? photoTool : regionTool} locked={!!regionDraft}
                  name={pendingObjectInteractionCharacterId ? worldCharacters[pendingObjectInteractionCharacterId]?.name : null}
                  choose={next => {
                    if (selectingPhoto) {
                      clearDrawing();
                      setPhotoTool(next === photoTool ? null : next);
                      return;
                    }
                    if (next === regionTool) return;
                    clearDrawing();
                    setRegionTool(next);
                  }} />
                <button
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    playUiSound("close");
                    if (selectingPhoto) leavePhotoSelection();
                    else cancelRegionSelection();
                  }}
                  className="pointer-events-auto wg-region-close wg-tool-button absolute z-10 right-4 top-[72px] rounded-full border border-white/14 bg-[#0a0c12]/86 p-2 text-white/70 backdrop-blur-md transition-colors hover:border-border-gold/55 hover:text-border-gold"
                  style={selectingPhoto ? { position: "absolute", right: 16 } : undefined}
                  title={selectingPhoto ? "取消截图，返回对话" : "退出框选"}
                >
                  <X className="h-4 w-4" />
                </button>

                {regionDragRect?.outline ? <LassoPreview rect={regionDragRect} locked={!!regionDraft} /> : regionDragRect && (
                  <div
                    className="wg-region-rect absolute border border-border-gold/60 bg-border-gold/6 shadow-[0_0_0_9999px_rgba(5,7,11,0.26),0_0_24px_rgba(197,160,89,0.28)]"
                    data-locked={regionDraft ? "true" : undefined}
                    style={{
                      left: regionDragRect.x,
                      top: regionDragRect.y,
                      width: regionDragRect.width,
                      height: regionDragRect.height,
                      borderRadius: 0,
                    }}
                  >
                    <span className="pointer-events-none absolute -left-[2px] -top-[2px] h-4 w-4 border-l-[2.5px] border-t-[2.5px] border-[#d4b06a]" />
                    <span className="pointer-events-none absolute -right-[2px] -top-[2px] h-4 w-4 border-r-[2.5px] border-t-[2.5px] border-[#d4b06a]" />
                    <span className="pointer-events-none absolute -bottom-[2px] -left-[2px] h-4 w-4 border-b-[2.5px] border-l-[2.5px] border-[#d4b06a]" />
                    <span className="pointer-events-none absolute -bottom-[2px] -right-[2px] h-4 w-4 border-b-[2.5px] border-r-[2.5px] border-[#d4b06a]" />
                    <span className="wg-region-size-label">
                      {Math.round(regionDragRect.width)} × {Math.round(regionDragRect.height)}
                    </span>
                  </div>
                )}

                {regionCaptureError && (
                  <div className="wg-region-error absolute left-4 bottom-5 rounded-lg border border-amber-300/25 bg-black/62 px-3 py-2 text-[11px] text-amber-100/85 backdrop-blur-md">
                    {regionCaptureError}
                  </div>
                )}

                {!selectingPhoto && regionDraft && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                    className={`wg-region-menu absolute z-20 rounded-lg border border-border-gold/28 bg-[#090b10]/82 p-3 shadow-[0_18px_45px_rgba(0,0,0,0.48)] backdrop-blur-md overscroll-contain ${
                      isMobileViewport
                        ? "left-3 right-3 bottom-3 h-[44dvh] overflow-y-auto"
                        : "max-h-[min(78vh,620px)] w-[min(360px,calc(100vw-2rem))] overflow-y-auto"
                    }`}
                    data-intent={selectedRegionIntent || undefined}
                    style={
                      isMobileViewport
                        ? undefined
                        : {
                            left: Math.min(
                              Math.max(16, regionDraft.rect.x + regionDraft.rect.width + 12),
                              Math.max(16, (sceneViewportRef.current?.clientWidth || 400) - 376),
                            ),
                            top: Math.min(
                              Math.max(124, regionDraft.rect.y),
                              Math.max(124, (sceneViewportRef.current?.clientHeight || 560) - 390),
                            ),
                          }
                    }
                  >
                    <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                      {regionDraft.rect.outline && regionDraft.regionImage && <img className="h-12 w-14 rounded bg-black/25 object-contain" src={regionDraft.regionImage} alt="套索选区预览" />}
                      <div className="flex-1">
                        <div className="text-[10px] font-semibold tracking-[0.18em] text-border-gold/85">
                          {regionDraft.rect.outline ? "自由套索" : "框选区域"}
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          playUiSound("close");
                          cancelRegionSelection();
                        }}
                        className="rounded-full p-1 text-white/45 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid gap-2">
                      {((pendingObjectInteractionCharacterId ? ["dialogue"] : ["enter", "alter"]) as RegionIntentMode[]).map((mode) => {
                        const meta = regionIntentMeta[mode];
                        const Icon =
                          mode === "inspect"
                            ? Eye
                            : mode === "alter"
                              ? ImageIcon
                              : mode === "dialogue"
                                ? MessageCircle
                                : DoorOpen;
                        const selected = selectedRegionIntent === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              playUiSound("select");
                              setSelectedRegionIntent(mode);
                              if (mode === "enter") {
                                const autoAdjacent =
                                  isRuntimeRegionBoundaryScene(currentScene) && Boolean(currentSceneMapTile);
                                setRuntimeRegionExpansionMode(autoAdjacent ? "adjacent" : "normal");
                                setRuntimeRegionTargetGrid(
                                  autoAdjacent && runtimeRegionAdjacentTargets[0]
                                    ? {
                                        gridX: runtimeRegionAdjacentTargets[0].gridX,
                                        gridY: runtimeRegionAdjacentTargets[0].gridY,
                                      }
                                    : null,
                                );
                              }
                              pulseRegionIntent(mode);
                              setRegionInput("");
                            }}
                            disabled={isGenerating || isPlanningRegionInteraction}
                            className={`wg-region-option flex items-start gap-2 rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
                              selected
                                ? "border-border-gold/55 bg-border-gold/16 text-border-gold"
                                : "border-white/10 bg-white/[0.045] text-white/86 hover:border-border-gold/35 hover:bg-border-gold/12"
                            }`}
                            data-intent={mode}
                            data-selected={selected ? "true" : undefined}
                            data-pulse={regionIntentPulse === mode ? "true" : undefined}
                          >
                            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-border-gold" />
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold">{meta.label}</span>
                              <span className="mt-0.5 block text-[10px] leading-snug text-white/46">
                                {meta.description}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {selectedRegionIntent && (
                      <div className="mt-2 space-y-2">
                        <div className="wg-region-confirm-strip rounded-lg border border-border-gold/18 bg-border-gold/[0.06] px-2.5 py-1.5 text-[10px] leading-relaxed text-border-gold/78">
                          已选择：{regionIntentMeta[selectedRegionIntent].label}
                        </div>
                        {selectedRegionIntent === "enter" && currentSceneMapTile && (
                          <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-black/25 p-1" data-testid="runtime-region-expansion-mode">
                            {!isRuntimeRegionBoundaryScene(currentScene) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRuntimeRegionExpansionMode("normal");
                                  setRuntimeRegionTargetGrid(null);
                                }}
                                className={`rounded-md px-2 py-1.5 text-[10px] transition ${
                                  runtimeRegionExpansionMode === "normal"
                                    ? "bg-white/14 text-white"
                                    : "text-white/45 hover:bg-white/8"
                                }`}
                              >
                                普通进入
                              </button>
                            )}
                            <button
                              type="button"
                              data-testid="runtime-region-mode-adjacent"
                              onClick={() => {
                                setRuntimeRegionExpansionMode("adjacent");
                                setRuntimeRegionTargetGrid((prev) =>
                                  prev ||
                                  (runtimeRegionAdjacentTargets[0]
                                    ? {
                                        gridX: runtimeRegionAdjacentTargets[0].gridX,
                                        gridY: runtimeRegionAdjacentTargets[0].gridY,
                                      }
                                    : null),
                                );
                              }}
                              className={`rounded-md px-2 py-1.5 text-[10px] transition ${
                                runtimeRegionExpansionMode === "adjacent"
                                  ? "bg-cyan-200/18 text-cyan-50"
                                  : "text-white/45 hover:bg-white/8"
                              }`}
                            >
                              平面新区
                            </button>
                            <button
                              type="button"
                              data-testid="runtime-region-mode-child"
                              onClick={() => {
                                setRuntimeRegionExpansionMode("child");
                                setRuntimeRegionTargetGrid(null);
                              }}
                              className={`rounded-md px-2 py-1.5 text-[10px] transition ${
                                runtimeRegionExpansionMode === "child"
                                  ? "bg-cyan-200/18 text-cyan-50"
                                  : "text-white/45 hover:bg-white/8"
                              }`}
                            >
                              附属空间
                            </button>
                          </div>
                        )}
                        {selectedRegionIntent === "enter" && currentSceneMapTile && runtimeRegionExpansionMode !== "normal" && (
                          <div
                            className="space-y-2 rounded-lg border border-cyan-200/16 bg-cyan-300/[0.055] p-2.5"
                            data-testid="runtime-region-options"
                          >
                            {runtimeRegionExpansionMode === "adjacent" ? (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2 text-[10px] text-cyan-50/64">
                                  <span>先在真实绘卷上选择新区方向</span>
                                  <span>{selectedRuntimeRegionTarget ? `已选${selectedRuntimeRegionTarget.label}侧` : "尚未选择"}</span>
                                </div>
                                {runtimeRegionAdjacentTargets.length ? (
                                  <div className="flex h-56 overflow-hidden rounded-lg border border-cyan-100/16 bg-[#0e1516]">
                                    <IllustratedRegionMapView
                                      tiles={currentMapSpaceTiles}
                                      mapEdges={visibleMapEdges}
                                      currentSceneId={currentScene.id}
                                      visitedSceneIds={illustratedMapVisitedSceneIds}
                                      sourceTileId={currentSceneMapTile.id}
                                      selectableGridCells={runtimeRegionAdjacentTargets.map((target) => ({
                                        gridX: target.gridX,
                                        gridY: target.gridY,
                                        label: target.label,
                                      }))}
                                      selectedGridCell={runtimeRegionTargetGrid}
                                      onSelectGridCell={(gridX, gridY) => {
                                        playUiSound("select");
                                        setRuntimeRegionTargetGrid({ gridX, gridY });
                                        setRegionCaptureError(null);
                                      }}
                                      disabled={isGenerating || isPlanningRegionInteraction}
                                    />
                                  </div>
                                ) : (
                                  <div className="rounded-md border border-amber-200/18 bg-amber-200/8 px-2.5 py-2 text-[10px] leading-relaxed text-amber-50/72">
                                    这个区域的东南西北都已有图块。请改用画面中的真实入口创建附属空间，或换一个区域拓展。
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <div className="text-[10px] leading-relaxed text-cyan-50/64">
                                  附属空间属于当前场景“{currentScene.title}”的这个入口；父子绘卷不硬拼图片，只通过真实通路连接。
                                </div>
                                <div className="grid grid-cols-4 gap-1">
                                  {mapPortalDirectionOptions.map((option) => (
                                    <button
                                      key={option.direction}
                                      type="button"
                                      data-testid={`runtime-region-portal-${option.direction}`}
                                      onClick={() => {
                                        setRuntimeRegionPortalDirection(option.direction);
                                        setRuntimeRegionPortalLabel(option.portalLabel);
                                        setRuntimeRegionPortalVisibleFeature(option.visibleFeature);
                                      }}
                                      className={`rounded-md border px-1.5 py-1 text-[10px] transition ${
                                        runtimeRegionPortalDirection === option.direction
                                          ? "border-cyan-100/45 bg-cyan-200/16 text-cyan-50"
                                          : "border-white/10 bg-black/20 text-white/44"
                                      }`}
                                    >
                                      {option.label}
                                    </button>
                                  ))}
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <input
                                    data-testid="runtime-region-child-space-name"
                                    value={runtimeRegionChildSpaceName}
                                    onChange={(event) => setRuntimeRegionChildSpaceName(event.target.value)}
                                    placeholder="层名或内部空间名（可选）"
                                    className="rounded-md border border-white/10 bg-black/28 px-2 py-1.5 text-[10px] text-white/82 outline-none placeholder:text-white/28"
                                  />
                                  <input
                                    data-testid="runtime-region-portal-label"
                                    value={runtimeRegionPortalLabel}
                                    onChange={(event) => setRuntimeRegionPortalLabel(event.target.value)}
                                    placeholder="入口标签"
                                    className="rounded-md border border-white/10 bg-black/28 px-2 py-1.5 text-[10px] text-white/82 outline-none placeholder:text-white/28"
                                  />
                                </div>
                                <input
                                  data-testid="runtime-region-portal-feature"
                                  value={runtimeRegionPortalVisibleFeature}
                                  onChange={(event) => setRuntimeRegionPortalVisibleFeature(event.target.value)}
                                  placeholder="画面中实际可见的入口，例如向下石阶"
                                  className="w-full rounded-md border border-white/10 bg-black/28 px-2 py-1.5 text-[10px] text-white/82 outline-none placeholder:text-white/28"
                                />
                              </div>
                            )}
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] text-cyan-50/62">新区地点数</span>
                              <div className="flex items-center gap-1">
                                {([3, 5, 7] as const).map((size) => (
                                  <button
                                    key={size}
                                    type="button"
                                    data-testid={`runtime-region-size-${size}`}
                                    onClick={() => {
                                      setRuntimeRegionSize(size);
                                      setRuntimeRegionLocationDescriptions((current) =>
                                        Array.from({ length: size }, (_, index) => current[index] || ""),
                                      );
                                    }}
                                    className={`rounded-md border px-2 py-1 text-[10px] transition ${
                                      runtimeRegionSize === size
                                        ? "border-cyan-100/45 bg-cyan-200/16 text-cyan-50"
                                        : "border-white/10 bg-black/20 text-white/44"
                                    }`}
                                  >
                                    {size}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  data-testid="runtime-region-advanced-toggle"
                                  onClick={() => setRuntimeRegionAdvancedOpen((prev) => !prev)}
                                  className="ml-1 rounded-md border border-white/12 bg-white/[0.04] px-2 py-1 text-[10px] text-cyan-50/70 transition hover:border-cyan-200/35 hover:text-cyan-50"
                                >
                                  {runtimeRegionAdvancedOpen ? "收起地点" : "定制地点"}
                                </button>
                              </div>
                            </div>
                            <div className="text-[10px] leading-snug text-cyan-50/52">
                              <label className="flex items-center gap-2 text-xs text-cyan-50/85">
                                <input type="checkbox" checked={reviewMode === "empty"} onChange={e => setReviewMode(e.target.checked ? "empty" : "joint")} />
                                只扩空景，不安排人物
                              </label>
                              {reviewMode === "joint" ? "先规划区域与人物，确认后制作。" : "先规划地点，确认后制作。"}
                            </div>
                            {runtimeRegionAdvancedOpen && (
                              <div className="space-y-2 border-t border-white/10 pt-2">
                                <div className="space-y-1.5">
                                  <div className="text-[10px] text-cyan-50/62">
                                    逐个填写地点（留空的地点由 AI 补全）
                                  </div>
                                  {Array.from({ length: runtimeRegionSize }, (_, index) => {
                                    const locationLabel = String.fromCharCode(65 + index);
                                    return (
                                      <label
                                        key={locationLabel}
                                        className="grid grid-cols-[22px_minmax(0,1fr)] items-start gap-1.5"
                                      >
                                        <span className="pt-1.5 text-[10px] font-semibold text-cyan-50/68">
                                          {locationLabel}
                                        </span>
                                        <textarea
                                          data-testid={`runtime-region-location-${index}`}
                                          value={runtimeRegionLocationDescriptions[index] || ""}
                                          onChange={(event) => {
                                            const value = event.target.value;
                                            setRuntimeRegionLocationDescriptions((current) =>
                                              Array.from({ length: runtimeRegionSize }, (_, currentIndex) =>
                                                currentIndex === index ? value : current[currentIndex] || "",
                                              ),
                                            );
                                          }}
                                          placeholder={`地点 ${locationLabel} 是什么、里面有什么`}
                                          rows={2}
                                          className="w-full resize-none rounded-md border border-white/10 bg-black/28 px-2 py-1.5 text-[10px] leading-relaxed text-white/82 outline-none placeholder:text-white/28"
                                        />
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                        <div className="wg-region-input-shell flex items-center gap-2 rounded-lg border border-white/10 bg-black/35 px-2 py-1.5">
                          <input
                            value={regionInput}
                            onChange={(event) => setRegionInput(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" && !isPlanningRegionInteraction) {
                                if (selectedRegionIntent === "dialogue") {
                                  void submitDialogueHotspot(regionInput);
                                } else if (selectedRegionIntent === "enter") {
                                  submitRegionAction(
                                    "enter",
                                    regionInput.trim() || regionIntentMeta.enter.defaultAction,
                                    "natural_panorama",
                                  );
                                } else if (selectedRegionIntent === "inspect") {
                                  void submitDialogueHotspot(regionInput || regionIntentMeta.inspect.defaultAction);
                                } else {
                                  submitRegionAction(
                                    selectedRegionIntent,
                                    regionInput.trim() ||
                                      regionIntentMeta[selectedRegionIntent].defaultAction,
                                  );
                                }
                              }
                            }}
                            disabled={isGenerating || isPlanningRegionInteraction}
                            placeholder={regionIntentMeta[selectedRegionIntent].placeholder}
                            className="wg-region-input min-w-0 flex-1 bg-transparent text-xs text-white/90 outline-none placeholder:text-white/30 disabled:opacity-50"
                            autoFocus
                          />
                          <button
                            onClick={() => {
                              if (selectedRegionIntent === "dialogue") {
                                void submitDialogueHotspot(regionInput);
                                return;
                              }
                              if (selectedRegionIntent === "inspect") {
                                void submitDialogueHotspot(regionInput || regionIntentMeta.inspect.defaultAction);
                                return;
                              }
                              submitRegionAction(
                                selectedRegionIntent,
                                regionInput.trim() ||
                                  regionIntentMeta[selectedRegionIntent].defaultAction,
                                selectedRegionIntent === "enter" ? "natural_panorama" : undefined,
                              );
                            }}
                            disabled={isGenerating || isPlanningRegionInteraction}
                            className="wg-region-send wg-tool-button rounded-full p-1.5 text-border-gold transition-colors hover:bg-border-gold/10 hover:text-yellow-300 disabled:text-white/20 disabled:hover:bg-transparent"
                            title={`执行${regionIntentMeta[selectedRegionIntent].shortLabel}`}
                          >
                            {isPlanningRegionInteraction && selectedRegionIntent === "dialogue" ? (
                              <RefreshCcw className="h-3.5 w-3.5 animate-spin" />
                            ) : selectedRegionIntent === "enter" ? (
                              <DoorOpen className="h-3.5 w-3.5" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {useCompactRightDock ? (
            <>
              {!followHudHidden && !(focusHotspot && focusHotspot.type === "dialogue") && !quickCreatorOpen && !invitation.panel && (() => {
                const present = scenePresenceSummary.presentCharacters.slice(0, 8);
                const presentIds = new Set(present.map((item) => item.id));
                const nearby = scenePresenceSummary.nearbyCharacters
                  .filter((item) => !presentIds.has(item.id))
                  .slice(0, 6);
                return (
                  <div
                    className="wg-right-presence-dock"
                    data-testid="compact-right-presence-dock"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {streamCollapsed ? (
                      <button
                        type="button"
                        className="wg-right-dock-collapsed-pill"
                        onClick={() => {
                          playUiSound("open");
                          setStreamCollapsed(false);
                        }}
                        title="展开在场人物与捏人入口"
                        data-testid="compact-right-dock-expand"
                      >
                        <span>{present.length > 0 ? `在场 ${present.length}` : "人物"}</span>
                      </button>
                    ) : (
                      <>
                        <div className="wg-right-dock-card" data-testid="scene-presence-section">
                          {present.length > 0 ? (
                            <div className="wg-right-dock-list">
                              {present.map((character) => {
                                const wc = worldCharacters[character.id];
                                const following = isFollowingPlayer(wc);
                                const canEdit = Boolean(wc);
                                const liveSnippet = wc
                                  ? deriveCharacterActivitySnippet(wc, undefined, currentScene)
                                  : character.stateLabel;
                                const visit = worldState.characterInvitation;
                                const statusHint = visit?.guide === character.id && visit.phase === "lead"
                                  ? "正在带路"
                                  : visit?.guide === character.id && visit.phase === "invite"
                                  ? "等你答复"
                                  : visit?.phase === "scene" && (character.id === visit.guide || character.id === visit.host)
                                  ? ""
                                  : following
                                  ? "同行中"
                                  : liveSnippet
                                    ? liveSnippet.slice(0, 12)
                                    : "";
                                return (
                                  <div key={character.id} className="wg-right-dock-person-row">
                                    {canEdit && (
                                      <button
                                        type="button"
                                        className="wg-right-dock-edit-btn"
                                        title={`编辑 ${character.name} 的设定、立绘或画进当前全景`}
                                        aria-label={`编辑 ${character.name}`}
                                        data-testid="right-dock-edit-character"
                                        data-character-id={character.id}
                                        onClick={() => void openQuickCharacterEditor(character.id)}
                                      >
                                        <Pencil className="h-3 w-3" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="wg-right-dock-person"
                                      title={`${character.name}${liveSnippet ? `：${liveSnippet}` : ""} · 点击开聊`}
                                      data-testid="scene-presence-character"
                                      onClick={() => {
                                        void openPresenceCharacterInteractionWithFocus(character, {
                                          holdMs: 220,
                                          alreadyAlignedHoldMs: 60,
                                        });
                                      }}
                                    >
                                      <span className="wg-right-dock-person-name">{character.name}</span>
                                      {statusHint && (
                                        <span className="wg-right-dock-person-status">{statusHint}</span>
                                      )}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <span className="wg-right-dock-empty">此处暂无人物</span>
                              <button
                                type="button"
                                onClick={() => {
                                  playUiSound("open");
                                  openSceneMapFromDock();
                                }}
                                className="wg-right-dock-action-btn wg-right-dock-action-btn--primary"
                                data-testid="right-dock-open-map-btn"
                                title="打开世界地图看看大家在哪里"
                              >
                                去地图找人
                              </button>
                            </div>
                          )}

                          <div className="wg-right-dock-actions">
                            {nearby.length > 0 && (
                              <button
                                type="button"
                                className="wg-right-dock-action-btn"
                                data-active={rightNearbyOpen ? "true" : undefined}
                                onClick={() => setRightNearbyOpen((open) => !open)}
                                title="查看附近有哪些人物"
                                data-testid="right-dock-nearby-toggle"
                              >
                                <span>附近 {nearby.length}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="wg-right-dock-action-btn wg-right-dock-action-btn--primary"
                              onClick={() => {
                                playUiSound("open");
                                setRightNearbyOpen(false);
                                setQuickCreatorEditId(null);
                                setQuickCreatorOpen(true);
                              }}
                              title="设计新人物与日常作息"
                              data-testid="right-dock-quick-creator-btn"
                            >
                              <Plus className="h-3 w-3" />
                              <span>捏人</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                playUiSound("close");
                                setRightNearbyOpen(false);
                                setStreamCollapsed(true);
                              }}
                              className="wg-right-dock-action-btn"
                              title="收起在场提示"
                              aria-label="收起人物栏"
                              data-testid="compact-right-dock-collapse"
                            >
                              收起
                            </button>
                          </div>
                        </div>

                        {rightNearbyOpen && nearby.length > 0 && (
                          <div className="wg-right-nearby-popover" data-testid="right-dock-nearby-popover">
                            <div className="mb-1.5 flex items-center justify-between px-1 text-[10.5px] text-white/50">
                              <span>附近人物</span>
                              <button
                                type="button"
                                className="text-[10px] text-[#e8c77a]/80 hover:text-[#e8c77a]"
                                onClick={() => {
                                  setRightNearbyOpen(false);
                                  setSceneMapOpen(true);
                                }}
                              >
                                去地图找
                              </button>
                            </div>
                            <div className="space-y-1">
                              {nearby.map((character) => {
                                const avatar = resolvePresenceCharacterAvatar(character);
                                return (
                                  <div
                                    key={character.id}
                                    className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1 text-[11px] text-white/75"
                                    data-testid="scene-presence-character-passive"
                                  >
                                    <span className="wg-right-dock-person-ava !h-5 !w-5">
                                      {avatar ? (
                                        <img src={avatar} alt={character.name} draggable={false} />
                                      ) : (
                                        <UserRound className="h-3 w-3" />
                                      )}
                                    </span>
                                    <span className="min-w-0 flex-1 truncate">{character.name}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })()}
            </>
          ) : (
          <EditableHudPanel
              id="streamPanel"
              label={breachEnabled ? "越界/状态栏" : "状态栏"}
              layout={streamPanelLayout}
              editMode={canEditHudLayout}
              frameRef={gameFrameRef}
              onChange={updateHudPanelLayout}
              className={`wg-stream-layout-shell ${streamCollapsed ? "is-collapsed" : ""} ${
                followHudHidden || (focusHotspot && focusHotspot.type === "dialogue")
                  ? "invisible pointer-events-none opacity-0"
                  : ""
              }`}
            >
              <AnimatePresence mode="wait">
                {!streamCollapsed ? (
              <motion.div
                key="stream-panel"
                initial={{ opacity: 0, x: streamSide === "right" ? 24 : -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: streamSide === "right" ? 24 : -24 }}
                transition={{ duration: 0.18 }}
                className="wg-stream-panel relative h-full w-full max-h-none border shadow-[0_22px_55px_rgba(0,0,0,0.42)] pointer-events-auto overflow-visible flex flex-col rounded-[18px] lg:rounded-[20px]"
                style={{
                  backgroundColor: `rgba(8, 9, 12, ${Math.min((settings.uiOpacity ?? 0.65) * 0.48, 0.48)})`,
                  borderColor: `rgba(255, 255, 255, ${(settings.uiOpacity ?? 0.65) * 0.13})`,
                  backdropFilter: "blur(14px)",
                }}
                onClick={(event) => {
                  event.stopPropagation();
                }}
              >
                {renderStreamToggleButton(false)}
                {breachEnabled && (
                  <div className="shrink-0 px-3.5 py-2.5 lg:px-4 lg:py-3 border-b border-white/8 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[9px] text-border-gold/75 font-semibold tracking-[0.22em] uppercase">
                        越界功能台
                      </div>
                      <div className="text-xs lg:text-[13px] text-white/76 truncate">
                        当前存档的新规则
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        data-testid="breach-manager-button"
                        onClick={(event) => {
                          event.stopPropagation();
                          playUiSound("open");
                          setBreachDrawerOpen(true);
                        }}
                        onMouseEnter={() => playUiSound("hover")}
                        className="inline-flex items-center gap-1 rounded-full border border-cyan-200/16 bg-cyan-300/10 px-2 py-1 text-[10px] font-semibold text-cyan-100/72 transition-colors hover:border-cyan-100/32 hover:bg-cyan-300/16 hover:text-cyan-50"
                        title="管理越界扩展"
                      >
                        <Settings className="h-3 w-3" />
                        管理
                      </button>
                    </div>
                  </div>
                )}
                <div
                  ref={streamScrollRef}
                  onScroll={handleStreamScroll}
                  className="stream-scroll flex-1 min-h-0 overflow-y-auto px-3.5 py-3 lg:px-4 lg:py-4 space-y-3 text-[13px] lg:text-[14px] leading-relaxed select-text scroll-smooth [scrollbar-width:thin] [scrollbar-color:rgba(197,160,89,0.55)_rgba(255,255,255,0.06)]"
                >
                  <motion.div
                    key={`${streamPage.id}:status`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-3"
                  >
                    {breachEnabled ? (
                      <BreachFunctionPanel
                        setBreachDrawerOpen={setBreachDrawerOpen} playerBreachExtensions={playerBreachExtensions}
                      />
                    ) : (
                      <>
                        {renderAuthoredSceneActions()}
                        {PLAY_EXTRAS_ENABLED && <StatusGroupsSection
                          statusValues={statusValues} effectivePlayerStatus={effectivePlayerStatus}
                          statusGroups={statusGroups}
                        />}
                        {<ScenePresenceSection
                          scenePresenceSummary={scenePresenceSummary}
                          openPresenceCharacterInteraction={(character) => {
                            void openPresenceCharacterInteractionWithFocus(character, {
                              holdMs: 220,
                              alreadyAlignedHoldMs: 60,
                            });
                          }}
                          resolvePresenceCharacterAvatar={resolvePresenceCharacterAvatar}
                          isPromotableWorldCharacter={isPromotableWorldCharacter}
                          promotePresenceCharacter={promotePresenceCharacter}
                        />}
                        {PLAY_EXTRAS_ENABLED && <WorldStateSection
                          worldState={worldState} setWorldPanelOpen={setWorldPanelOpen}
                          worldCharacterEntries={worldCharacterEntries}
                        />}
                      </>
                    )}


                  </motion.div>
                  {!breachEnabled && isGenerating && !canShowActions && (
                    <div className="flex items-center gap-1.5 pl-3 text-[11px] text-border-gold/72">
                      <span className="h-1.5 w-1.5 rounded-full bg-border-gold/70 animate-pulse" />
                      <span>
                        {generationPhase === "region_submit"
                          ? "正在提交入口..."
                          : generationPhase === "region"
                          ? "正在分析框选区域..."
                          : generationPhase === "dialogue"
                            ? "正在生成互动..."
                            : "正在生成内容..."}
                      </span>
                    </div>
                  )}

                </div>
              </motion.div>
                ) : (
                  <motion.div
                    key="stream-collapsed"
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    transition={{ duration: 0.16 }}
                    className="relative h-full w-full"
                  >
                    {renderStreamToggleButton(true)}
                  </motion.div>
                )}
              </AnimatePresence>
            </EditableHudPanel>
          )}

          <QuickCharacterCreatorDrawer
            open={quickCreatorOpen}
            editingCharacter={quickCreatorEditId ? worldCharacters[quickCreatorEditId] || null : null}
            scenario={activeScenario}
            settings={settings}
            currentScene={currentScene}
            scenesById={scenesById}
            worldCharacters={worldCharacters}
            worldExtensions={worldExtensions}
            reusableCharacterProfiles={quickCreatorOpen && !quickCreatorEditId ? getReusableCharacterProfiles?.() : undefined}
            canSyncToWorld={Boolean(writeCharacterDossierToScenario)}
            onClose={() => {
              setQuickCreatorOpen(false);
              setQuickCreatorEditId(null);
            }}
            onSaveCharacter={(characterId, nextState, options) => {
              const existing = worldCharacters[characterId];
              updateWorldCharacterDossier(characterId, (current) => ({
                ...(current || {}),
                ...nextState,
              }));
              if (options.syncToWorld && writeCharacterDossierToScenario) {
                const mergedForScenario: WorldCharacterState = {
                  ...(existing || {}),
                  ...nextState,
                  id: characterId,
                  name: nextState.name || existing?.name || "",
                  updatedAt: nextState.updatedAt || Date.now(),
                } as WorldCharacterState;
                writeCharacterDossierToScenario(mergedForScenario);
              }
              if (!options.keepOpen) {
                setQuickCreatorOpen(false);
                setQuickCreatorEditId(null);
                playUiSound("confirm");
              }
            }}
            onPlaceInPanorama={async (characterId, sceneId) => {
              await new Promise((resolve) => window.setTimeout(resolve, 120));
              return placeCreationCharacter(characterId, sceneId);
            }}
            onRemoveFromScene={(characterId) => {
              updateWorldCharacterDossier(characterId, (current) => ({
                ...(current || {}),
                presence: "away",
                companion: false,
                mobilityMode: "fixed",
                currentSceneId: null,
                currentLocationKey: null,
                followRestore: undefined,
                updatedAt: Date.now(),
              }));
              setQuickCreatorOpen(false);
              setQuickCreatorEditId(null);
              playUiSound("close");
            }}
          />

          <AnimatePresence>
            {actionPanelOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.55 }}
                  exit={{ opacity: 0 }}
                  className="wg-action-sheet-backdrop absolute inset-0 bg-black/55 backdrop-blur-[0.5px] z-30 pointer-events-auto cursor-pointer"
                  onClick={(event) => {
                    event.stopPropagation();
                    setActionPanelOpen(false);
                  }}
                />
                <motion.div
                  initial={{ y: 15, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: 10, opacity: 0 }}
                  transition={{ type: "spring", damping: 25, stiffness: 240 }}
                  className="wg-action-sheet absolute bottom-[118px] left-4 right-4 border z-35 shadow-[0_-10px_35px_rgba(0,0,0,0.7)] p-4 flex flex-col rounded-2xl transition-all duration-300 overflow-hidden"
                  style={{
                    backgroundColor: `rgba(12, 13, 18, ${(settings.uiOpacity ?? 0.65) * 1.35})`,
                    borderColor: `rgba(255, 255, 255, ${(settings.uiOpacity ?? 0.65) * 0.15})`,
                  }}
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="flex flex-col space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2 shrink-0">
                      <div className="flex items-center gap-2">
                        <Compass className="w-4 h-4 text-border-gold" />
                        <span className="text-[11px] font-black text-slate-100 tracking-wider uppercase">
                          场景行动
                        </span>
                      </div>
                      <button
                        onClick={() => setActionPanelOpen(false)}
                        className="wg-modal-close p-1 hover:bg-white/10 rounded-full text-white/50 hover:text-white transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1.5 shrink-0">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                          你的行动
                        </span>
                      </div>
                      {choiceFeedback && (
                        <div className="rounded-lg border border-border-gold/20 bg-border-gold/10 px-3 py-2 text-[11px] leading-relaxed text-border-gold/90">
                          {choiceFeedback}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[180px] overflow-hidden">
                        {visibleActionOptions.map((option, index) => {
                          const IconComponent =
                            actionIconMap[option.iconName] || actionIconMap.PenLine;
                          return (
                            <button
                              key={option.id}
                              onMouseEnter={() => playUiSound("hover")}
                              onClick={() => {
                                playUiSound("confirm");
                                void Promise.resolve(handleOptionAction(option));
                                setActionPanelOpen(false);
                              }}
                              disabled={isGenerating}
                              style={{
                                "--wg-action-delay": `${Math.min(index, 8) * 34}ms`,
                              } as CSSProperties}
                              className="wg-action-button w-full text-left flex items-center gap-2.5 bg-white/[0.03] hover:bg-border-gold/15 border border-white/5 hover:border-border-gold/30 rounded-lg p-2 text-xs text-white/90 hover:text-white transition-all outline-none disabled:opacity-50 group shadow-sm cursor-pointer overflow-hidden"
                            >
                              <IconComponent className="w-3.5 h-3.5 shrink-0 text-border-gold p-0.5 bg-border-gold/10 rounded group-hover:scale-110 transition-transform" />
                              <span className="leading-snug font-medium truncate">{option.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {sceneActionObjects.length > 0 && (
                      <div className="border-t border-white/10 pt-2">
                        <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block mb-1.5">
                          可交互对象
                        </span>
                        <div className="flex gap-1.5 overflow-x-auto pb-1">
                          {sceneActionObjects.map((object, index) => (
                            <button
                              key={object.id}
                              onClick={() => setInputValue(`检查${object.name}`)}
                              onMouseEnter={() => playUiSound("hover")}
                              style={{
                                "--wg-action-delay": `${Math.min(index, 8) * 30}ms`,
                              } as CSSProperties}
                              className="wg-action-button shrink-0 rounded-full border border-white/10 bg-white/[0.035] px-2.5 py-1 text-[10px] text-white/65 hover:text-white hover:bg-white/10"
                              title={object.description}
                            >
                              {object.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="border-t border-white/15 pt-2.5 space-y-1.5 shrink-0">
                      <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                        自由输入行动
                      </span>
                      <div className="wg-free-input-shell relative flex items-center">
                        <input
                          type="text"
                          placeholder="例如：回到铁门口、检查桌上的文件、询问她的来历"
                          value={inputValue}
                          onChange={(event) => setInputValue(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
                            if (event.key === "Enter") submitInput();
                          }}
                          disabled={isGenerating}
                          className="wg-input w-full bg-[#131418]/90 border border-white/10 hover:border-white/15 focus:border-border-gold/30 rounded-lg py-1.5 pl-3 pr-9 text-xs text-slate-100 placeholder:text-white/30 outline-none transition-all disabled:opacity-50"
                        />
                        <button
                          onClick={submitInput}
                          disabled={!inputValue.trim() || isGenerating}
                          onMouseEnter={() => playUiSound("hover")}
                          className="wg-tool-button absolute right-2 text-border-gold hover:text-yellow-400 disabled:opacity-30 disabled:text-white/20 transition-colors p-1 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
    </>
  )}</ScreenView>;
}
