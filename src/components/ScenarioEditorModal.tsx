import { readTabView, rememberTabView } from "../lib/viewPreferences";
import { ScreenView } from "./ScreenView";
import { EditorNavigation, creatorSections, type CreatorSectionId } from "./scenarioEditor/EditorNavigation";
import { OpeningStageEditor } from "./scenarioEditor/OpeningStageEditor";
import { StatusRulesEditor } from "./scenarioEditor/StatusRulesEditor";
import { ItemRulesEditor } from "./scenarioEditor/ItemRulesEditor";
import { CharacterDossierEditor } from "./scenarioEditor/CharacterDossierEditor";
import { CharacterReferenceEditor } from "./scenarioEditor/CharacterReferenceEditor";
import { CharacterPortraitEditor } from "./scenarioEditor/CharacterPortraitEditor";
import type { CharacterVisualGeneration, EditorImagePreview } from "./scenarioEditor/profileEditorTypes";
import { EditorSection } from "./scenarioEditor/EditorSection";
import { buildEditorSnapshot, SINGLE_IMAGE_POSITION, type EditorDraft, type EditorFields } from "../hooks/editorSnapshot";
import { normalizeCreativeBrief } from "../lib/creatorCreativeBrief";
import { indexStudioTopology } from "../../shared/creatorStudioTopology";
import { indexSceneNeighbors, indexRegionScenes } from "./creatorStudio/sceneIndex";
import {
  formatPlayerEntryText,
  parsePlayerEntryText,
  buildInitialWorldState,
  formatInventoryEditorText,
  formatQuestsEditorText,
  formatCluesEditorText
} from "../lib/creatorInitialState";
import {
  mergeOpeningSceneSnapshots,
  orderGeneratedRegionOpenings,
  splitOpeningPerformanceLines,
  getOpeningPerformanceText,
  applyOpeningStageBlueprintToScenario
} from "../lib/creatorOpeningStage";
import { creatorSampleKeys } from "../lib/creatorStyleSamples";
import {
  creatorCharacterResearch, characterResearchReceipt,
  getScenarioCharacterSelectedReferenceId,
  getScenarioCharacterReferenceVariants,
  countScenarioCharacterReferenceVariants,
  getScenarioCharacterPortraitActionGroups,
  type ScenarioCharacterPortraitActionGroup,
  setScenarioCharacterSelectedReference,
  removeScenarioCharacterDesignReference,
  removeScenarioCharacterPortraitVariant,
  replaceScenarioCharacterPortraitVariants,
  removeScenarioCharacterReference,
  getScenarioCharacterAvatarImage
} from "../lib/creatorCharacterArt";
import { worldLayers, interviewPlan, spaceLabel, layerNumber } from "../../shared/worldLayers";
import { normalizeOpeningSceneScript, type ScenarioOpeningSceneScript } from "../../shared/worldOpening";
import React from "react";
import { createPortal, flushSync } from "react-dom";
import { CreatorDirectorySettings } from "./CreatorDirectorySettings";
import { CreatorResearchPanel } from "./scenarioEditor/CreatorResearchPanel";
import { CreatorArtStylePanel, CreatorArtStyleShortcut, CreatorArtStyleDialog, type ArtStyleTab, type ArtStyleSection } from "./scenarioEditor/CreatorArtStylePanel";
import { CreatorRegionCatalogPanel } from "./scenarioEditor/CreatorRegionCatalogPanel";
import { CreatorWorldDesignProgress } from "./scenarioEditor/CreatorWorldDesignProgress";

import { createEditorValue, createStudioSelection, StudioSelection } from "./scenarioEditor/editorInteraction";
import { CreatorStudio } from "./creatorStudio/CreatorStudio";
import type { StudioRegion, StudioRegionDraft, StudioScene, StudioSceneDraft } from "./creatorStudio/studioTypes";
import type { StudioAddLayerInput } from "./creatorStudio/StudioBuildBar";
import type { StudioMapControls } from "./gameScreen/studioMap3D";
import {
  addStudioSpace, applyStudioLinks, insertStudioGeneratedRegion, moveStudioRegion, placeStudioRegion,
  planStudioLinks, regionSpaceId, relocateStudioRegionContent, studioSpaceOffset, replaceStudioRegionContent, setStudioRegionMeta, stowStudioRegion,
  studioLinkedRegionIds, studioMisplacement, studioRegionCell, studioState,
  studioUnreachableSelection, creatorBriefRegionIds, creatorStartRegionId,
  studioVerticalTarget, unlinkStudioRegion, type StudioGeneratedRegion,
} from "../../shared/creatorStudioLayout";
import { CreatorInterview, type CreatorInterviewHandle } from "./scenarioEditor/CreatorInterview";
import { recoverCreatorPlanningDraft } from "./scenarioEditor/creatorPlanningRecovery";
import { confirmCreatorInterview, creatorInterviewWish, creatorInterviewContext, creatorPlanningStylePreview, creatorPlanningStyleSamples, upgradeCreatorInterview, type CreatorInterview as CreatorInterviewState } from "../../shared/creatorInterview";
import { deriveCharacterArtGuideFromSceneStyle } from "../../shared/creatorSetupFields";
import { applyFinalizedPlanningWorld, creatorPlanningSourceKey } from "../../shared/creatorPlanningFinalization";
import { applyDeepWorldOverview } from "../../shared/creatorWorldOverview";
import { CreatorTextPlan } from "./scenarioEditor/CreatorTextPlan";
import { CreatorConfirmedPlan, creatorConfirmedPlanText } from "./scenarioEditor/CreatorConfirmedPlan";
import { WorldReportWorkspace } from "./scenarioEditor/WorldReportWorkspace";
import { approveWorldReport, applyReportStartingLocation, assertApprovedReport, assertReportEditable,
  type WorldReport } from "../../shared/worldReport";
import { prepareCreatorConnectionReplacement } from "../lib/creatorConnectionReplacement";
import { sceneRedesignInput, prepareSceneRedesign } from "../lib/creatorStageRegeneration";
import { CreatorEntranceInspector, creatorEntranceOptions } from "./scenarioEditor/CreatorEntranceInspector";
import { CreatorSceneRedraw } from "./scenarioEditor/CreatorSceneRedraw";
import { prepareCreatorEntranceRepair, applyCreatorEntranceRepair } from "../lib/creatorEntranceRepair";
import { LayeredIllustratedMapView } from "./gameScreen/LayeredIllustratedMapView";
import { extractScenarioRegionLightModes } from "../lib/mapDayNightLighting";
import { worldStartMinutesForTimeOfDay } from "../lib/worldRuntime";
import { inspectCreatorScenes } from "../lib/creatorSceneInspection";
import { creatorCharacterAssignmentsReady, getCreatorBuildIssues, hasCreatorImageUrl } from "../lib/creatorBuildReadiness";
import { RegionAtlas } from "./creatorStudio/RegionAtlas";
import { CreatorToolDialog } from "./scenarioEditor/CreatorToolDialog";
import { useCreatorResearchBinding } from "../hooks/useCreatorResearchBinding";
import { mergeCreatorResearch } from "../lib/creatorResearch";
import { knowledgeEntriesOf, mergeCreatorKnowledge } from "../../shared/creatorKnowledge";
import { startCreatorRunTiming } from "../lib/creatorRunTiming";
import { mergeCreatorRegionalScenes, collectCreatorRegionalSceneLinks, describeCreatorRegionFailures, mergeCreatorRegionalPlanningNotes, mergeCreatorRegionPlanReview, mergeTopologyRegion, completeTopologyLocations } from "../lib/creatorRegionalScenePlanning";
import { PROGRAM_TOPOLOGY, BALANCED_TOPOLOGY, isProgramTopology, assertTopologyMatches } from "../../shared/creatorTopologyFirst";
import { getCreatorRegionCountTarget, buildCreatorRegionPlanInput, creatorRegionPlanInputKey, creatorRegionPlanInputHash, type CreatorRegionCatalog } from "../../shared/creatorRegionPlan";
import { connectedSceneInputKey, validateConnectedRegion } from "../../shared/creatorConnectedScenes";
import { jointPlanRegions, jointPlanRoster } from "../../shared/creatorJointPlanning";
import {
  ArrowRight,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Copy,
  DoorOpen,
  Eye,
  ImageIcon,
  LayoutDashboard,
  Map,
  MapPin,
  Maximize2,
  MessageSquareText,
  MoreHorizontal,
  Globe2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  applyCreativeWorldPlan,
  compactSharedContext,
  completeScenario,
  expandMapRegionLocations,
  prepareCreatorTopology,
  generateCharacterDesignImage,
  generateCharacterDesignImages,
  generateCharacterStatePackages,
  fetchGenerateWorldOpening,
  generateCharacterDossier,
  generateCharacterDossiers,
  generateCharacterLocationPlan,
  generateCharacterRoster,
  generateJointWorldPlanning,
  CharacterRosterGenerationError,
  CharacterLocationPlanGenerationError,
  generateCreatorConceptImage,
  generateCreativeWorldPlan,
  generateWorldReport,
  generateLocationVisualBriefs,
  generateMapBlueprintDraft,
  generateMapRegionPlan,
  generateMapRegionCatalog,
  generateConnectedRegionPlan,
  generateConnectedWorldScenes,
  buildConnectedSceneInput,
  generateScenarioFromImage,
  getProviderRequestTrace,
  persistClientImage,
  placeOpeningHotspots,
  planCreatorRegionCharacterActions,
  previewCreatorPrompts,
  reviseCreativeWorldPlan,
  sendCreatorAssistantMessage,
  editCreatorWorld,
  generateCreatorStudioRegion,
  decideCreatorRegionLighting,
  type CreatorAssistantAction,
  type CreatorAssistantImageInput,
  type CreatorPromptPreviewResult,
  type CharacterDesignImageResult,
  type OpeningHotspotPlacement,
} from "../lib/api";
import {
  groupEditableCharacterRosterByRegion,
  normalizeParagraphCount,
  normalizeSeedLocations,
} from "../hooks/useScenarioEditor";
import { downloadInitialWorldPackage } from "../lib/generatedWorldShare";
import { buildCreatorDossierRequest, mergeRosterCoreSchedulesIntoProfiles } from "../../shared/creatorDossierRequests";
import { ensureSingleStartLocationForWizard } from "../lib/creatorRegionalScenePlanning";
import { useCreatorDeepAgent } from "../hooks/useCreatorDeepAgent";
import { copyCard, guardLibraryPublication } from "../lib/scenarioCardSnapshot";
import { sameDrawingSnapshot, mergeDrawingProgress, sameStudioMapInputs } from "../lib/creatorDrawingSnapshot";
import { sameCreatorProject, sameProjectForPlay } from "../lib/creatorProjectComparison";
import { useCreatorProjectFile } from "../hooks/useCreatorProjectFile";
import { LOCAL_SCENARIO_LIBRARY_CONFLICT_EVENT, isLocalScenarioLibraryConflictError, waitForLocalScenarioLibrarySave } from "../lib/localProjectStorage";
import {
  isAutoOpeningScene,
  normalizeStyleReferenceImages,
  prepareScenarioForPlayOrSave,
} from "../lib/scenarioDefaults";
import { inspectCreatorWorld } from "../lib/openingWorld/creatorReadiness";
import { normalizeWorldState } from "../lib/worldState";
import {
  applyCreatorStatePackagesToScenario,
  applyCreatorVisualAssetResults,
  buildCreatorCharacterStatesByLocationId,
  collectCreatorOpeningSceneImagesByLocationId,
  collectCreatorReusableSceneAssets,
  creatorCharacterStatePlanMatches,
  creatorCharacterActionInputSignature,
  generateCreatorIllustratedMapsOnly,
  getCreatorCharacterStateCoverage,
  buildIncrementalCreatorOpeningScenario,
  generateOpeningWorldPackage,
  mergeWorldExtensionsForCreatorOpenings,
  markCreatorVisualsPending,
  prepareCreatorSceneImages,
  validateCreatorPlayableScenario,
  validateCreatorRegionPanoramaPreview,
  validateCreatorRegionScenePreview,
  validateCreatorScenePreview,
  creatorConnectorBatchStatus,
  creatorWaitingConnectorTargets,
  type OpeningWorldPackageProgress,
} from "../lib/openingWorldBuilder";
import {
  addCreatorLocation,
  duplicateCreatorLocationInScenario,
  findCreatorConnectionChangeLocationIds,
  removeCreatorLocation,
  removeCreatorMapContent,
  updateCreatorLocation,
  type CreatorLocationEditDraft,
} from "../lib/creatorLocationEditing";
import {
  applyCreatorCharacterDossier,
  getCharacterReferenceDisplayImage,
  isCompleteCharacterDossier,
  normalizeActivityLocations,
} from "../lib/characterDossiers";
import { findWorldCharacterEntryForHotspot } from "../lib/worldCharacters";
import {
  generateCharacterPortraitLibrary,
  regenerateCharacterPortraitStatePair,
} from "../services/characterPortraitLibraryService";
import {
  CHARACTER_PORTRAIT_LIBRARY_DEFAULT_TARGET,
  CHARACTER_PORTRAIT_LIBRARY_TARGET_OPTIONS,
  buildCharacterPortraitWorldContext,
  normalizeCharacterPortraitLibraryTarget,
} from "../../shared/characterPortraitLibrary";
import {
  createPresetLocationsFromSeeds,
  deriveMapRegionsFromLocations,
  deriveScenarioLocationFieldsFromBlueprint,
  ensureLocationRegionIds,
  assertNonDestructiveMapRevisionPreserved,
  normalizeMapRegions,
  normalizePresetLocationBlueprint,
  MAX_PRESET_LOCATIONS,
} from "../lib/presetLocationBlueprint";
import { IllustratedMapBlueprintEditor } from "./scenarioEditor/IllustratedMapBlueprintEditor";
import { CreatorAssistantPanel } from "./scenarioEditor/CreatorAssistantPanel";
import { CreatorWorldContentEditor } from "./scenarioEditor/CreatorWorldContentEditor";
import { CharacterActivityPlaceComposer } from "./CharacterActivityPlaceComposer";
import { CharacterDossierComposer } from "./CharacterDossierComposer";
import { CharacterAnimationStudio } from "./CharacterAnimationStudio";
import { animationPortraits } from "../lib/characterAnimationAssets";
import { saveCreatorCharacterDraft, studioMemberForProfile } from "../lib/creatorCharacterDraft";
import { confirmCreatorCharacterDesign, isCreatorCharacterDesignConfirmed } from "../lib/creatorCharacterApproval";
import {
  cloneReusableCharacterToStudio,
  studioImportCatalog,
  planStudioBatchScenePacking,
  syncStudioCharactersToOpeningWorld,
} from "../lib/studioBatchCharacters";
import { creatorCharacterResults } from "../lib/creatorCharacterResults";
import { createCreatorPortraitAnimationBatch, creatorPortraitAnimationTargets, isCreatorPortraitAnimationReady, readyAnimationCounts } from "../lib/creatorPortraitProduction";
import type { GameSettings } from "../config/defaultSettings";
import type {
  CharacterStatePackageResult,
  Scenario,
  ScenarioCharacterPortraitVariant,
  ScenarioCharacterProfile,
  ScenarioCharacterReferenceImage,
  ScenarioCharacterRosterEntry,
  ScenarioConceptImage,
  ScenarioCreatorSession,
  ScenarioCreativeBrief,
  ScenarioWorldSourceMode,
  ScenarioEquipmentSlot,
  ScenarioGameplayLoop,
  ScenarioItemDefinition,
  ScenarioMapRegion,
  ScenarioMapPortalBlueprint,
  ScenarioMapSpaceBlueprint,
  ScenarioOpeningSceneBlueprint,
  ScenarioOpeningFirstMomentEvent,
  ScenarioPresetLocation,
  SceneHotspot,
  SceneImageVariant,
  ScenarioStatusPanel,
  WorldCharacterActivityLocation,
  WorldState,
} from "../types/game";
import type { CharacterStateCandidatePlan, SceneSnapshot } from "../types/game";

type CreatorMapRevisionScope = "map" | "characters" | "both";
import {
  appendCreatorSessionMessage,
  createSharedContextMessage,
  mergeCreatorSessionIntoScenario,
  normalizeCreatorSession,
  planContextCompaction,
} from "../lib/contextCompaction";
import {
  ensureIllustratedBlueprintPlacement,
  normalizeScenarioMapPortals,
  normalizeScenarioMapSpaces,
} from "../lib/illustratedMapBlueprint";
import {
  MAX_CREATOR_REGION_LOCATION_COUNT,
  describeWorldRegionCount,
  MAX_WORLD_CHARACTER_COUNT,
  MAX_WORLD_REGION_COUNT,
  MIN_CREATOR_REGION_LOCATION_COUNT,
  MIN_WORLD_CHARACTER_COUNT,
  MIN_CREATOR_WORLD_REGION_COUNT,
  normalizeCreatorRegionLocationCountRange,
  normalizeCreatorWorldRegionCount,
  normalizeWorldCharacterCount,
  normalizeWorldRegionCount,
  recommendWorldCharacterCount,
} from "../lib/creativeWorldSize";
import {
  normalizeScenarioGameplayLoops,
  normalizeSelectedGameplayLoopId,
} from "../lib/creativeGameplay";
import {
  normalizeScenarioEquipmentSlots,
} from "../lib/gameplayItems";
import { summarizeCreatorStepChanges } from "../lib/creatorAssistantChanges";
import { applyCreatorWorldEdit, creatorWorldEditRevision, restoreCreatorWorldEdit } from "../../shared/creatorWorldEdits";
import { creatorParallelRevision, creatorStyleRevision } from "../lib/creatorParallelState";
import { groupCreatorRegions } from "../../shared/creatorRegionRequests";
import { creatorWorldDesignTargets, getCreatorWorldDesignTarget, isCreatorWorldDesignTargetComplete, type CreatorWorldDesignTarget } from "../../shared/creatorWorldDesignTarget";
import { CreatorWorldDesignTargetSelect } from "./scenarioEditor/CreatorWorldDesignTargetSelect";
import { isCreatorRegionOnlyDraft } from "../../shared/creatorRegionOnlyDraft";
import { PERSON_ROSTER_CHARACTER_PLANNING, isProfileFirstPlanning, isCoordinatedCharacterPlanning, creatorSceneCharacterLimit, recommendCreatorCharacterCount } from "../../shared/creatorCharacterPlanning";
import { validateCreatorWorldEditStructure } from "../../shared/creatorWorldEditValidation";
import {
  describeCreatorLocationGraphIssue,
  isCurrentCreatorIllustratedMapTile,
  validateCreatorLocationGraph,
} from "../lib/creatorWorldPlan";


// Where the creator was when it entered a scene preview, so 「返回创作界面」 reopens that region.
const creatorPreviewPlaceKey = (scenarioId: string) => `world-gate:creator-preview-place:${scenarioId}`;
function readPreviewPlace(scenarioId?: string) {
  if (!scenarioId) return null;
  try {
    const place = JSON.parse(readTabView(creatorPreviewPlaceKey(scenarioId)) || "null");
    if (place?.regionId && Date.now() - Number(place.at || 0) < 10 * 60 * 1000) {
      return { regionId: String(place.regionId), locationId: String(place.locationId || "") };
    }
  } catch { /* No remembered view. */ }
  return null;
}
const creatorPreviewResumeKey = (scenarioId: string) =>
  `world-gate.creator-preview-resume.${scenarioId}`;

function clearCreatorRecordingSearchParams() {
  if (!import.meta.env.DEV) return;
  const url = new URL(window.location.href);
  const previousSearch = url.search;
  url.searchParams.delete("recordingScenario");
  url.searchParams.delete("recordingCreator");
  url.searchParams.delete("recordingCharacter");
  url.searchParams.delete("creatorSection");
  if (url.search !== previousSearch) {
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }
}

function setCreatorScenePreviewSearchParam(enabled: boolean) {
  if (!import.meta.env.DEV) return;
  const url = new URL(window.location.href);
  if (enabled) {
    url.searchParams.set("creatorScenePreview", "1");
  } else {
    url.searchParams.delete("creatorScenePreview");
  }
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

function parseCreatorImageSize(size?: string) {
  const match = String(size || "").match(/^(\d+)x(\d+)$/i);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return width > 0 && height > 0 ? { width, height } : null;
}

function createCreatorPatchSourceCrop(
  imageUrl: string,
  rect: NonNullable<SceneHotspot["patchTextureRect"]>,
  referenceSize?: { width: number; height: number } | null,
) {
  return new Promise<string>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const referenceWidth = referenceSize?.width || image.naturalWidth;
      const referenceHeight = referenceSize?.height || image.naturalHeight;
      const scaleX = image.naturalWidth / referenceWidth;
      const scaleY = image.naturalHeight / referenceHeight;
      const cropWidth = Math.max(1, Math.min(referenceWidth, Math.round(rect.width)));
      const cropHeight = Math.max(
        1,
        Math.min(referenceHeight - Math.max(0, Math.round(rect.y)), Math.round(rect.height)),
      );
      const sourceX = ((Math.round(rect.x) % referenceWidth) + referenceWidth) % referenceWidth;
      const sourceY = Math.max(0, Math.min(referenceHeight - cropHeight, Math.round(rect.y)));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(cropWidth * scaleX));
      canvas.height = Math.max(1, Math.round(cropHeight * scaleY));
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("浏览器无法建立图片裁切画布。"));
        return;
      }
      const drawSlice = (sliceX: number, sliceWidth: number, targetX: number) => {
        context.drawImage(
          image,
          sliceX * scaleX,
          sourceY * scaleY,
          sliceWidth * scaleX,
          cropHeight * scaleY,
          targetX * scaleX,
          0,
          sliceWidth * scaleX,
          cropHeight * scaleY,
        );
      };
      const wraps = Boolean(rect.wraps) || sourceX + cropWidth > referenceWidth;
      if (wraps) {
        const rightWidth = Math.min(cropWidth, referenceWidth - sourceX);
        drawSlice(sourceX, rightWidth, 0);
        if (rightWidth < cropWidth) drawSlice(0, cropWidth - rightWidth, rightWidth);
      } else {
        drawSlice(sourceX, cropWidth, 0);
      }
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = () => reject(new Error("源人物母图读取失败。"));
    image.src = imageUrl;
  });
}

function findCreatorOriginalEmptySceneImage(
  images: SceneImageVariant[] | undefined,
  patch: SceneHotspot,
) {
  const variants = images || [];
  const populatedImage = variants.find((image) => image.id === patch.patchImageId);
  const baseImage = variants.find((image) => image.id === patch.baseImageId)
    || variants.find((image) => image.id === populatedImage?.sourceImageId);
  if (baseImage && !baseImage.id.startsWith("character_clean_background")) return baseImage;
  const explicitOriginal = variants.find((image) => image.id === baseImage?.sourceImageId);
  if (explicitOriginal) return explicitOriginal;
  const cutoffIndex = baseImage
    ? variants.findIndex((image) => image.id === baseImage.id)
    : variants.findIndex((image) => image.id === populatedImage?.id);
  return variants
    .slice(0, cutoffIndex >= 0 ? cutoffIndex : variants.length)
    .reverse()
    .find((image) => Boolean(image.url) && !image.error && !image.transient && !image.patchOfHotspotId);
}

function isLocationVisualBriefReady(location: ScenarioPresetLocation) {
  const prompt = String(location.imagePromptHint || "").trim();
  return Boolean(prompt);
}

function getCreatorSceneBatchMode(scenario: Scenario, regionIds: string[], resumeOnly = false) {
  const allRegionsSelected = (scenario.mapRegions || [])
    .every((region) => regionIds.includes(region.id));
  const mapUpgradeRegionIds = !resumeOnly && allRegionsSelected
    ? (mergeWorldExtensionsForCreatorOpenings(scenario).illustratedRegionMaps || [])
        .filter((tile) => regionIds.includes(tile.regionId) && !isCurrentCreatorIllustratedMapTile(tile))
        .map((tile) => tile.regionId)
    : [];
  const resumePartialAssets = regionIds.some(
    (regionId) => validateCreatorRegionScenePreview(scenario, regionId).length > 0,
  ) || (allRegionsSelected && validateCreatorScenePreview(scenario).length > 0);
  const mode = mapUpgradeRegionIds.length ? "upgrade"
    : resumeOnly || resumePartialAssets ? "resume" : "redraw";
  return {
    mode,
    mapUpgradeRegionIds,
    resumePartialAssets,
    label: mode === "upgrade" ? "升级绘卷并补齐素材"
      : mode === "resume" ? "补齐所选区域素材" : "重新生成所选区域图片",
    description: mode === "upgrade"
      ? "升级旧绘卷，复用仍有效的成功素材；缺失或待更新项继续补齐。"
      : mode === "resume"
        ? "复用仍有效的成功素材，只补齐本批缺失或待更新的全景、绘卷与入口。"
        : "所选区域素材已齐全；本次重新生成所选区域图片，成功后替换旧图。",
  };
}

type ScenarioCardReference = {
  id: string;
  image: string;
  useStyle: boolean;
  useElements: boolean;
  note: string;
};

const CreatorWorkspace = React.lazy(() => import("./scenarioEditor/CreatorWorkspace").then(module => ({ default: module.CreatorWorkspace })));

function withCharacterDesignReferenceRequest(
  profile: ScenarioCharacterProfile,
  referenceRequest: string,
) {
  return referenceRequest
    ? {
        ...profile,
        visualPrompt: [profile.visualPrompt, profile.artProfile?.visualPrompt, referenceRequest]
          .filter(Boolean)
          .join("\n"),
        artProfile: {
          ...(profile.artProfile || {}),
          visualPrompt: [profile.artProfile?.visualPrompt, referenceRequest]
            .filter(Boolean)
            .join("\n"),
        },
      }
    : profile;
}

async function runCreatorTasksConcurrently<T>(
  items: T[],
  worker: (item: T, index: number) => Promise<void>,
) {
  if (!items.length) return;
  await Promise.all(items.map((item, index) => worker(item, index)));
}

function findCreatorRosterProfile(
  entry: ScenarioCharacterRosterEntry,
  profiles: ScenarioCharacterProfile[],
) {
  const nameKey = entry.name.trim().toLocaleLowerCase();
  return profiles.find(
    (profile) =>
      profile.id === entry.id || profile.name.trim().toLocaleLowerCase() === nameKey,
  );
}

function hasCharacterIdentityReference(profile?: ScenarioCharacterProfile) {
  return Boolean(
    profile?.referenceImages?.some((reference) => String(reference.image || "").trim()),
  );
}

function normalizeWizardKey(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

function makeCharacterLocationKey(value: unknown) {
  const safeId = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 54) || "character_home";
  return `preset_${safeId}`;
}

function mergePresetLocationsForWizard(
  currentLocations: ScenarioPresetLocation[],
  nextLocations: ScenarioPresetLocation[],
  regions: ScenarioMapRegion[],
) {
  const additions = ensureLocationRegionIds(
    normalizePresetLocationBlueprint(nextLocations),
    regions,
  );
  const used = new Set<string>();
  const merged: ScenarioPresetLocation[] = [];
  [...currentLocations, ...additions].forEach((location) => {
    const key = `${location.regionId || ""}::${location.id || location.name}::${normalizeWizardKey(location.name)}`;
    if (used.has(key)) return;
    used.add(key);
    merged.push(location);
  });
  return ensureLocationRegionIds(merged, regions);
}

/**
 * For a single-person redraw, everyone except the target keeps the action they
 * already have in this scene: the saved action plan when there is one, otherwise
 * what their current painted patch shows (label text and position). The target
 * keeps only identity fields so the planner gives them a fresh action.
 */
function withKeptCharacterActions(
  states: CharacterStateCandidatePlan[],
  scene: SceneSnapshot,
  targetCharacterId: string,
  savedPlan: CharacterStateCandidatePlan[] | undefined,
): CharacterStateCandidatePlan[] {
  const patchPoint = (state: CharacterStateCandidatePlan) => {
    const patch = (scene.hotspots || []).find((hotspot) => hotspot.type === "visual_patch"
      && hotspot.entityKind === "character"
      && (hotspot.characterId === state.characterId || hotspot.characterName === state.characterName));
    const point = (value: unknown) => Math.max(0, Math.min(1000, Math.round(Number(value) * 1000)));
    return patch && Number.isFinite(Number(patch.x)) && Number.isFinite(Number(patch.y))
      ? [point(patch.x), point(patch.y)] as [number, number] : undefined;
  };
  return states.map((state) => {
    // The redrawn person keeps the spot they already stand on; only the picture changes.
    if (state.characterId === targetCharacterId) {
      return state.placementPoint2d ? state : { ...state, placementPoint2d: patchPoint(state) };
    }
    if (state.stateLabel && state.visualDescription && state.placementPoint2d) return state;
    const saved = savedPlan?.find((item) => item.id === state.id || item.characterId === state.characterId);
    if (saved?.stateLabel && saved.visualDescription && saved.placementPoint2d) {
      return { ...state, stateLabel: saved.stateLabel, visualDescription: saved.visualDescription,
        preferredZone: saved.preferredZone, placementPoint2d: saved.placementPoint2d };
    }
    const patch = (scene.hotspots || []).find((hotspot) => hotspot.type === "visual_patch"
      && hotspot.entityKind === "character"
      && (hotspot.characterId === state.characterId || hotspot.characterName === state.characterName));
    if (!patch) return state;
    const action = String(patch.content || patch.label?.replace(/^[^：:]+[：:]/, "") || "").replace(/[。.]$/, "").trim();
    const point = (value: unknown) => Math.max(0, Math.min(1000, Math.round(Number(value) * 1000)));
    return {
      ...state,
      stateLabel: state.stateLabel || action.slice(0, 40),
      visualDescription: state.visualDescription || action,
      placementPoint2d: state.placementPoint2d
        || (Number.isFinite(Number(patch.x)) && Number.isFinite(Number(patch.y))
          ? [point(patch.x), point(patch.y)] as [number, number] : undefined),
    };
  });
}

function mergeRegeneratedCreatorLocations(
  currentLocations: ScenarioPresetLocation[],
  regeneratedLocations: ScenarioPresetLocation[],
  regions: ScenarioMapRegion[],
) {
  const currentById = new globalThis.Map(currentLocations.map((location) => [location.id, location]));
  const currentByName = new globalThis.Map(
    currentLocations.map((location) => [
      `${location.regionId || ""}::${normalizeWizardKey(location.name)}`,
      location,
    ]),
  );
  const consumed = new Set<string>();
  const merged = regeneratedLocations.map((location) => {
    const existing =
      currentById.get(location.id) ||
      currentByName.get(`${location.regionId || ""}::${normalizeWizardKey(location.name)}`);
    if (!existing) return location;
    consumed.add(existing.id);
    return {
      ...existing,
      ...location,
      // Keep stable ids and already generated assets so editing/replanning
      // cannot orphan the saved panorama, map tile, or character bindings.
      id: existing.id,
      visualFacts: existing.visualFacts || location.visualFacts,
      imagePromptHint: location.imagePromptHint || existing.imagePromptHint,
      connections: location.connections?.length ? location.connections : existing.connections,
      characterProfileId: location.characterProfileId || existing.characterProfileId,
      openingMode: location.openingMode || existing.openingMode,
      openingPriority: location.openingPriority || existing.openingPriority,
    } satisfies ScenarioPresetLocation;
  });
  const retained = currentLocations.filter((location) => !consumed.has(location.id));
  return ensureLocationRegionIds([...retained, ...merged], regions);
}

function CountInput({
  id,
  value,
  min,
  max,
  onChange,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = React.useState(String(value));

  React.useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(draft);
    const next = Number.isFinite(parsed)
      ? Math.max(min, Math.min(max, Math.round(parsed)))
      : value;
    setDraft(String(next));
    if (next !== value) onChange(next);
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      maxLength={String(max).length}
      value={draft}
      onChange={(event) => {
        const nextDraft = event.target.value.replace(/\D/g, "").slice(0, String(max).length);
        setDraft(nextDraft);
        const parsed = Number(nextDraft);
        if (nextDraft && parsed >= min && parsed <= max) onChange(parsed);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      className="h-10 w-24 rounded border border-white/12 bg-[#0a0b0d] px-3 text-sm font-semibold text-white outline-none focus:border-border-gold/50"
    />
  );
}

function RegionCountInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="mt-3">
      <label htmlFor="world-region-count" className="mb-1.5 block text-[11px] font-medium text-white/56">
        整个世界计划有多少个区域
      </label>
      <div className="flex items-center gap-3">
        <CountInput
          id="world-region-count"
          min={MIN_CREATOR_WORLD_REGION_COUNT}
          max={MAX_WORLD_REGION_COUNT}
          value={value}
          onChange={(nextValue) => onChange(normalizeCreatorWorldRegionCount(nextValue))}
        />
        <span className="text-[11px] leading-5 text-white/46">{describeWorldRegionCount(value)}</span>
      </div>
      <p className="mt-1.5 text-[10px] leading-4 text-white/32">
        5-9 个是小型世界；10-19 个是中型世界；20-39 个是大型世界；40 个以上适合拥有许多城市、聚居地和特殊区域的超大型世界，建议分批完善。这里只决定完整蓝图，之后可以只生成你选中的几个区域。
      </p>
    </div>
  );
}

function CharacterCountInput({
  value,
  regionCount,
  sceneCount,
  onChange,
  target = false,
}: {
  value: number;
  regionCount: number;
  sceneCount: number;
  onChange: (value: number) => void;
  target?: boolean;
}) {
  return (
    <div className="mt-3">
      <label htmlFor="world-character-count" className="mb-1.5 block text-[11px] font-medium text-white/56">
        有名字人物的{target ? "目标" : "最低"}数量
      </label>
      <div className="flex items-center gap-3">
        <CountInput
          id="world-character-count"
          min={MIN_WORLD_CHARACTER_COUNT}
          max={MAX_WORLD_CHARACTER_COUNT}
          value={value}
          onChange={(nextValue) => onChange(normalizeWorldCharacterCount(nextValue, regionCount))}
        />
        <span className="text-[11px] leading-5 text-white/46">
          {target ? `${sceneCount} 个场景，参考约 ${recommendCreatorCharacterCount(sceneCount)} 人（人物与场景约 1:3）。`
            : `建议最低约 ${recommendWorldCharacterCount(regionCount)} 人。模型会结合世界、区域和场景决定实际名单，可以合理超过这个数字；不包括路人。`}
        </span>
      </div>
    </div>
  );
}

type ScenarioEditorModalProps = EditorFields & {
  setViewingScenario: React.Dispatch<React.SetStateAction<Scenario | null>>;
  scenarios: Scenario[];
  latestScenariosRef: React.MutableRefObject<Scenario[]>;
  editingProjectIdRef: React.RefObject<string | undefined>;
  setScenarios: React.Dispatch<React.SetStateAction<Scenario[]>>;
  selectedScenarioId: string;
  setSelectedScenarioId: React.Dispatch<React.SetStateAction<string>>;
  setEditCreativeWish: React.Dispatch<React.SetStateAction<string>>;
  setEditWorldSourceMode: React.Dispatch<React.SetStateAction<ScenarioWorldSourceMode>>;
  setEditWorldSourceName: React.Dispatch<React.SetStateAction<string>>;
  setEditWorldSpaceStructure: React.Dispatch<React.SetStateAction<string>>;
  setEditWorldCharacterStructure: React.Dispatch<React.SetStateAction<string>>;
  setEditRegionCount: React.Dispatch<React.SetStateAction<number>>;
  setEditCharacterCount: React.Dispatch<React.SetStateAction<number>>;
  setEditCharacterRoster: React.Dispatch<React.SetStateAction<ScenarioCharacterRosterEntry[]>>;
  setEditCreativePlanText: React.Dispatch<React.SetStateAction<string>>;
  setEditCreativeRevision: React.Dispatch<React.SetStateAction<string>>;
  setEditGameplayLoops: React.Dispatch<React.SetStateAction<ScenarioGameplayLoop[]>>;
  setEditSelectedGameplayLoopId: React.Dispatch<React.SetStateAction<string>>;
  setEditTitle: React.Dispatch<React.SetStateAction<string>>;
  setEditDesc: React.Dispatch<React.SetStateAction<string>>;
  setEditPlayerIdentity: React.Dispatch<React.SetStateAction<string>>;
  setEditStartingLocation: React.Dispatch<React.SetStateAction<string>>;
  setEditSeedLocationsText: React.Dispatch<React.SetStateAction<string>>;
  setEditMapRegions: React.Dispatch<React.SetStateAction<ScenarioMapRegion[]>>;
  setEditPresetLocations: React.Dispatch<React.SetStateAction<ScenarioPresetLocation[]>>;
  setEditMainObjective: React.Dispatch<React.SetStateAction<string>>;
  setEditEconomyGuide: React.Dispatch<React.SetStateAction<string>>;
  setEditCurrencyName: React.Dispatch<React.SetStateAction<string>>;
  setEditStartingMoney: React.Dispatch<React.SetStateAction<number>>;
  setEditLocationDesignGuide: React.Dispatch<React.SetStateAction<string>>;
  setEditDialogueStyleGuide: React.Dispatch<React.SetStateAction<string>>;
  setEditPrompt: React.Dispatch<React.SetStateAction<string>>;
  setEditImage: React.Dispatch<React.SetStateAction<string>>;
  setEditImagePrompt: React.Dispatch<React.SetStateAction<string>>;
  setEditIllustratedMapArtGuide: React.Dispatch<React.SetStateAction<string>>;
  setEditIllustratedMapArtReferenceImage: React.Dispatch<React.SetStateAction<string>>;
  setEditIllustratedMapStyleReferenceImage: React.Dispatch<React.SetStateAction<string>>;
  setEditCharacterArtGuide: React.Dispatch<React.SetStateAction<string>>;
  setEditSceneConceptPrompt: React.Dispatch<React.SetStateAction<string>>;
  setEditCharacterConceptPrompt: React.Dispatch<React.SetStateAction<string>>;
  setEditSceneStyleReferenceImage: React.Dispatch<React.SetStateAction<ScenarioConceptImage | undefined>>;
  setEditCharacterStyleReferenceImage: React.Dispatch<React.SetStateAction<ScenarioConceptImage | undefined>>;
  setEditSceneConceptImage: React.Dispatch<React.SetStateAction<ScenarioConceptImage | undefined>>;
  setEditCharacterConceptImage: React.Dispatch<React.SetStateAction<ScenarioConceptImage | undefined>>;
  setEditCharacterArtStyleReferences: React.Dispatch<
    React.SetStateAction<ScenarioCharacterReferenceImage[]>
  >;
  setEditStyleReferenceImages: React.Dispatch<React.SetStateAction<string[]>>;
  setEditCharacterProfiles: React.Dispatch<React.SetStateAction<ScenarioCharacterProfile[]>>;
  setEditOpeningSceneBlueprint: React.Dispatch<React.SetStateAction<ScenarioOpeningSceneBlueprint>>;
  setEditOpeningFirstMomentEvent: React.Dispatch<
    React.SetStateAction<ScenarioOpeningFirstMomentEvent>
  >;
  setEditStatusPanel: React.Dispatch<React.SetStateAction<ScenarioStatusPanel>>;
  setEditEquipmentSlots: React.Dispatch<React.SetStateAction<ScenarioEquipmentSlot[]>>;
  setEditItemDefinitions: React.Dispatch<React.SetStateAction<ScenarioItemDefinition[]>>;
  setEditInitialInventoryText: React.Dispatch<React.SetStateAction<string>>;
  setEditInitialQuestsText: React.Dispatch<React.SetStateAction<string>>;
  setEditInitialCluesText: React.Dispatch<React.SetStateAction<string>>;
  isCompletingScenario: boolean;
  setIsCompletingScenario: React.Dispatch<React.SetStateAction<boolean>>;
  saveScenarios: (scenarios: Scenario[], changedId?: string) => void;
  handleAction: (action: string, isInitial?: boolean, forceScenario?: Scenario) => void;
  preloadGameScreen?: () => void;
  startOpeningScene: (scenario: Scenario, openingSceneId: string) => void;
  settings: GameSettings;
  /** Opens 引擎与 API 设置 above the editor. */
  onOpenSettings?: () => void;
};

export function ScenarioEditorModal({
  viewingScenario,
  setViewingScenario,
  scenarios,
  latestScenariosRef,
  editingProjectIdRef,
  setScenarios,
  selectedScenarioId,
  setSelectedScenarioId,
  editCreativeWish,
  setEditCreativeWish,
  editWorldSourceMode,
  setEditWorldSourceMode,
  editWorldSourceName,
  setEditWorldSourceName,
  editWorldSpaceStructure,
  setEditWorldSpaceStructure,
  editWorldCharacterStructure,
  setEditWorldCharacterStructure,
  editRegionCount,
  setEditRegionCount,
  editCharacterCount,
  setEditCharacterCount,
  editCharacterRoster,
  setEditCharacterRoster,
  editCreativePlanText,
  setEditCreativePlanText,
  editCreativeRevision,
  setEditCreativeRevision,
  editGameplayLoops,
  setEditGameplayLoops,
  editSelectedGameplayLoopId,
  setEditSelectedGameplayLoopId,
  editTitle,
  setEditTitle,
  editDesc,
  setEditDesc,
  editPlayerIdentity,
  setEditPlayerIdentity,
  editStartingLocation,
  setEditStartingLocation,
  editSeedLocationsText,
  setEditSeedLocationsText,
  editMapRegions,
  setEditMapRegions,
  editPresetLocations,
  setEditPresetLocations,
  editMainObjective,
  setEditMainObjective,
  editEconomyGuide,
  setEditEconomyGuide,
  editCurrencyName,
  setEditCurrencyName,
  editStartingMoney,
  setEditStartingMoney,
  editLocationDesignGuide,
  setEditLocationDesignGuide,
  editDialogueStyleGuide,
  setEditDialogueStyleGuide,
  editPrompt,
  setEditPrompt,
  editImage,
  setEditImage,
  editImagePrompt,
  setEditImagePrompt,
  editIllustratedMapArtGuide,
  setEditIllustratedMapArtGuide,
  editIllustratedMapArtReferenceImage,
  setEditIllustratedMapArtReferenceImage,
  editIllustratedMapStyleReferenceImage,
  setEditIllustratedMapStyleReferenceImage,
  editCharacterArtGuide,
  setEditCharacterArtGuide,
  editSceneConceptPrompt,
  setEditSceneConceptPrompt,
  editCharacterConceptPrompt,
  setEditCharacterConceptPrompt,
  editSceneStyleReferenceImage,
  setEditSceneStyleReferenceImage,
  editCharacterStyleReferenceImage,
  setEditCharacterStyleReferenceImage,
  editSceneConceptImage,
  setEditSceneConceptImage,
  editCharacterConceptImage,
  setEditCharacterConceptImage,
  editCharacterArtStyleReferences,
  setEditCharacterArtStyleReferences,
  editStyleReferenceImages,
  setEditStyleReferenceImages,
  editCharacterProfiles,
  setEditCharacterProfiles,
  editParagraphCount,
  editOpening,
  editOpeningSceneBlueprint,
  setEditOpeningSceneBlueprint,
  editOpeningFirstMomentEvent,
  setEditOpeningFirstMomentEvent,
  editCustomRound,
  editStatusPanel,
  setEditStatusPanel,
  editEquipmentSlots,
  setEditEquipmentSlots,
  editItemDefinitions,
  setEditItemDefinitions,
  editInitialInventoryText,
  setEditInitialInventoryText,
  editInitialQuestsText,
  setEditInitialQuestsText,
  editInitialCluesText,
  setEditInitialCluesText,
  isCompletingScenario,
  setIsCompletingScenario,
  saveScenarios,
  handleAction,
  preloadGameScreen,
  startOpeningScene,
  settings,
  onOpenSettings,
}: ScenarioEditorModalProps) {
  const recordingCreatorMode =
    import.meta.env.DEV && new URLSearchParams(window.location.search).get("recordingCreator") === "1";
  const topologyFirstExperiment =
    import.meta.env.DEV && new URLSearchParams(window.location.search).get("creatorTopologyFirst") === "1";
  const balancedTopologyExperiment =
    import.meta.env.DEV && new URLSearchParams(window.location.search).get("creatorTopologyFirst") === "2";
  const deepAgentEnabled =
    import.meta.env.DEV && (Boolean(viewingScenario?.creativeBrief?.creatorInterview)
      || new URLSearchParams(window.location.search).get("creatorDeepAgents") === "1");
  const creatorInterviewActive = Boolean(viewingScenario?.creativeBrief?.creatorInterview
    && viewingScenario.creativeBrief.creatorInterview.phase !== "submitted"
    && !viewingScenario.mapRegions?.length);
  const jointPlannerExperiment =
    import.meta.env.DEV && new URLSearchParams(window.location.search).get("creatorJointPlanner") === "1";
  // Every entry already opens the studio. Do not build the retired detail
  // sheet for one frame before the project effect switches modes.
  const [creatorMode, setCreatorMode] = React.useState(true);
  const [selectedCreatorSectionId, setSelectedCreatorSectionId] =
    React.useState<CreatorSectionId>(() => {
      const requested = new URLSearchParams(window.location.search).get("creatorSection");
      return creatorSections.some((section) => section.id === requested)
        ? requested as CreatorSectionId
        : "guide";
    });
  const [creatorGuideStep, setCreatorGuideStep] = React.useState(1);
  const [creatorDetailedMode, setCreatorDetailedMode] = React.useState(false);
  const [pendingInterviewGeneration, setPendingInterviewGeneration] = React.useState<string | null>(null);
  const [pendingStartDraw, setPendingStartDraw] = React.useState<string | null>(null);
  const studioDrawRef = React.useRef<((regionIds: string[], base?: Scenario) => Promise<void>) | null>(null);
  const creatorInterviewRef = React.useRef<CreatorInterviewHandle>(null);
  const interviewClosingRef = React.useRef(false);
  const [interviewRecovery, setInterviewRecovery] = React.useState<{ id: string; copied: boolean; resume: boolean } | null>(null);
  const [creatorManualEditorOpen, setCreatorManualEditorOpen] = React.useState(false);
  const [studioSelection] = React.useState(createStudioSelection);
  const { select: setCreatorResultRegionId, setFocus: setCreatorChatFocus } = studioSelection;
  const [creatorResultSceneId, setCreatorResultSceneId] = React.useState("");
  // RULES G25: the one-screen studio; the old workspace stays as fallback.
  const [creatorLegacyUi, setCreatorLegacyUi] = React.useState(false);
  const [studioReturnRegionId, setStudioReturnRegionId] = React.useState(
    () => readPreviewPlace(viewingScenario?.id)?.regionId || "",
  );
  // Display-only: scenes whose painting brief came back in this run but is not saved yet,
  // so regions light up one batch at a time (RULES G25). Saving stays one step at the end.
  const [liveBriefLocationIds, setLiveBriefLocationIds] = React.useState<ReadonlySet<string>>(() => new Set());
  // RULES G27: studio region generation / linking in progress.
  const [studioBusy, setStudioBusy] = React.useState("");
  const [creatorBuildPhase, setCreatorBuildPhase] = React.useState<
    "briefs" | "scenes" | "characters" | "designs" | "portraits" | "interaction" | null
  >(null);
  const [creatorBuildError, setCreatorBuildError] = React.useState("");
  const [creatorBuildMessage, setCreatorBuildMessage] = React.useState("");
  const [reportBusy, setReportBusy] = React.useState(false);
  const [reportProgress, setReportProgress] = React.useState("");
  const [reportError, setReportError] = React.useState("");
  const reportRunRef = React.useRef(false);
  const reportAutoRunRef = React.useRef<string | null>(null);
  const reportActionsRef = React.useRef<{
    finish: (source: Scenario, includeScenes: boolean) => Promise<boolean>;
    build: (source?: Scenario, fromReport?: boolean) => Promise<boolean | undefined>;
    buildText: (source?: Scenario) => Promise<boolean | undefined>;
  } | null>(null);
  const creatorBuildRunRef = React.useRef(false);
  const creatorBuildStopRef = React.useRef(false);
  const [creatorAnimationMessage, setCreatorAnimationMessage] = React.useState("");
  const creatorAnimationRunRef = React.useRef<AbortController | null>(null);
  const creatorAnimationSessionRef = React.useRef<object | null>(null);
  React.useLayoutEffect(() => {
    creatorAnimationSessionRef.current = viewingScenario ? {} : null;
    setCreatorAnimationMessage("");
    return () => {
      creatorAnimationSessionRef.current = null;
      creatorAnimationRunRef.current?.abort();
      creatorAnimationRunRef.current = null;
    };
  }, [viewingScenario?.id]);
  const [worldDesignBusy, setWorldDesignBusy] = React.useState(false);
  const worldDesignRunRef = React.useRef(false);
  const worldDesignErrorRef = React.useRef("");
  const regionResearchRunRef = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => { regionResearchRunRef.current?.abort(); }, [viewingScenario?.id]);
  const [creatorChatOpen, setCreatorChatOpen] = React.useState(false);
  const [creatorToolsOpen, setCreatorToolsOpen] = React.useState(false);
  const [creatorResearchOpen, setCreatorResearchOpen] = React.useState(false);
  const [creatorRegionSettingsOpen, setCreatorRegionSettingsOpen] = React.useState(false);
  const [creatorRegionCatalogOpen, setCreatorRegionCatalogOpen] = React.useState(false);
  const [selectedRegionIds, setSelectedRegionIds] = React.useState<Set<string>>(new Set());
  const [selectedCharacterDesignIds, setSelectedCharacterDesignIds] =
    React.useState<Set<string>>(new Set());
  const [isGeneratingSelectedRegions, setIsGeneratingSelectedRegions] = React.useState(false);
  const [isGeneratingIllustratedMapsOnly, setIsGeneratingIllustratedMapsOnly] = React.useState(false);
  const [creativePlanStatus, setCreativePlanStatus] = React.useState<
    "idle" | "generating" | "revising" | "applying"
  >("idle");
  const [creativePlanMessage, setCreativePlanMessage] = React.useState("");
  const [creativePlanError, setCreativePlanError] = React.useState("");
  const [creativeRegionRecommendation, setCreativeRegionRecommendation] = React.useState("");
  const [regionCountTargetDraft, setRegionCountTargetDraft] = React.useState(() =>
    String(viewingScenario?.creativeBrief?.regionCountTarget ?? ""));
  const [characterCountTargetDraft, setCharacterCountTargetDraft] = React.useState(() =>
    viewingScenario?.creativeBrief?.characterCountManual ? String(viewingScenario.creativeBrief.characterCount) : "");
  const characterCountTargetError = characterCountTargetDraft !== ""
    && (!/^\d+$/.test(characterCountTargetDraft) || Number(characterCountTargetDraft) < 1 || Number(characterCountTargetDraft) > 99)
    ? "人物数量请输入 1–99 的整数。" : "";
  let regionCountTarget = viewingScenario?.creativeBrief?.regionCountTarget ?? null;
  let regionCountInputError = "";
  try {
    regionCountTarget = getCreatorRegionCountTarget({ regionCountTarget: regionCountTargetDraft });
  } catch (error) {
    regionCountInputError = (error as Error).message;
  }
  const regionCountPlanError = regionCountInputError ||
    (regionCountTarget !== null && regionCountTarget < editMapRegions.length
      ? `当前已有${editMapRegions.length}个区域。减少数量前，请先手动删除不需要的区域。`
      : "");
  const [creatorPromptPreview, setCreatorPromptPreview] = React.useState<CreatorPromptPreviewResult | null>(null);
  const [creatorPromptPreviewLoading, setCreatorPromptPreviewLoading] = React.useState(false);
  const [creatorPromptPreviewError, setCreatorPromptPreviewError] = React.useState("");
  const [isGeneratingCharacterRoster, setIsGeneratingCharacterRoster] = React.useState(false);
  const [isGeneratingCharacterProfiles, setIsGeneratingCharacterProfiles] = React.useState(false);
  const [isGeneratingCharacterTextStage, setIsGeneratingCharacterTextStage] = React.useState(false);
  const [characterGenerationMessage, setCharacterGenerationMessage] = React.useState("");
  const [characterGenerationError, setCharacterGenerationError] = React.useState("");
  const [pendingCreatorAdvance, setPendingCreatorAdvance] = React.useState<{
    title: string;
    message: string;
    nextStep: number;
    nextLabel: string;
    action?: "generateWorldMap" | "enterWorld";
    worldMapScenario?: Scenario;
  } | null>(null);
  const [isGeneratingFromImage, setIsGeneratingFromImage] = React.useState(false);
  const [imageGenerationError, setImageGenerationError] = React.useState("");
  const [scenarioCardReferences, setScenarioCardReferences] = React.useState<ScenarioCardReference[]>([]);
  const [isGeneratingOpeningWorldPackage, setIsGeneratingOpeningWorldPackage] =
    React.useState(false);
  const [openingWorldGenerationMessage, setOpeningWorldGenerationMessage] =
    React.useState("");
  const [openingWorldGenerationError, setOpeningWorldGenerationError] =
    React.useState("");
  const [mapBlueprintBrief, setMapBlueprintBrief] = React.useState(() =>
    viewingScenario?.creativeBrief?.regionPlanInstruction || "");
  const [isGeneratingMapBlueprint, setIsGeneratingMapBlueprint] = React.useState(false);
  const [isGeneratingMapRegionPlan, setIsGeneratingMapRegionPlan] = React.useState(false);
  const worldDesignTarget = getCreatorWorldDesignTarget(viewingScenario);
  const confirmRegionCatalog = worldDesignTarget !== "scenes";
  const [regionGenerationStage, setRegionGenerationStage] = React.useState<"catalog" | "map" | "locations" | "connections" | null>(null);
  const [regionInputHash, setRegionInputHash] = React.useState("");
  const regionInstructionRef = React.useRef(mapBlueprintBrief);
  regionInstructionRef.current = mapBlueprintBrief;
  const [isExpandingMapRegion, setIsExpandingMapRegion] = React.useState(false);
  const [creatorMapOperation, setCreatorMapOperation] = React.useState<
    "all" | "locations" | "connections" | null
  >(null);
  const [editRegionLocationCountMin, setEditRegionLocationCountMin] = React.useState(() =>
    normalizeCreatorRegionLocationCountRange(
      viewingScenario?.creativeBrief?.regionLocationCountMin,
      viewingScenario?.creativeBrief?.regionLocationCountMax,
    ).min,
  );
  const [editRegionLocationCountMax, setEditRegionLocationCountMax] = React.useState(() =>
    normalizeCreatorRegionLocationCountRange(
      viewingScenario?.creativeBrief?.regionLocationCountMin,
      viewingScenario?.creativeBrief?.regionLocationCountMax,
    ).max,
  );
  const [visualBriefRegionId, setVisualBriefRegionId] = React.useState<string | null>(null);
  const [mapBlueprintMessage, setMapBlueprintMessage] = React.useState("");
  const [mapBlueprintError, setMapBlueprintError] = React.useState("");
  const [creatorLocationEditor, setCreatorLocationEditor] = React.useState<{
    mode: "add" | "edit";
    regionId: string;
    locationId?: string;
    draft: CreatorLocationEditDraft;
  } | null>(null);
  const [creatorLocationChangeIds, setCreatorLocationChangeIds] = React.useState<string[]>([]);
  const [isRefreshingCreatorLocationChanges, setIsRefreshingCreatorLocationChanges] = React.useState(false);
  const [creatorConnectionReview, setCreatorConnectionReview] = React.useState<{
    sourceId: string;
    revision: string;
    result: ReturnType<typeof prepareCreatorConnectionReplacement>;
  } | null>(null);
  const creatorStageDraftRef = React.useRef<{
    sourceId: string; revision: string;
    draft: NonNullable<Scenario["creativeBrief"]>["worldDesignConnectedDraft"];
  } | null>(null);
  const creatorReconnectDraftRef = React.useRef<{
    sourceId: string;
    revision: string;
    draft: NonNullable<Scenario["creativeBrief"]>["worldDesignConnectionDraft"];
  } | null>(null);
  const [editMapSpaces, setEditMapSpaces] = React.useState<ScenarioMapSpaceBlueprint[]>(() =>
    worldLayers(normalizeScenarioMapSpaces(viewingScenario?.mapSpaces), interviewPlan(viewingScenario?.creativeBrief?.creatorInterview)),
  );
  const [editMapPortals, setEditMapPortals] = React.useState<ScenarioMapPortalBlueprint[]>(() =>
    normalizeScenarioMapPortals(
      viewingScenario?.mapPortals,
      editMapSpaces,
      normalizePresetLocationBlueprint(viewingScenario?.presetLocations),
    ),
  );
  const [characterVisualGeneration, setCharacterVisualGeneration] = React.useState<CharacterVisualGeneration | null>(null);
  const [characterVisualGenerationError, setCharacterVisualGenerationError] =
    React.useState("");
  const [characterDesignBatchProgress, setCharacterDesignBatchProgress] = React.useState<{
    completed: number;
    total: number;
    activeProfileIds: string[];
  } | null>(null);
  const [characterPortraitBatchProgress, setCharacterPortraitBatchProgress] = React.useState<{
    completed: number;
    total: number;
    activeProfileIds: string[];
  } | null>(null);
  const [selectedCreatorStateLocationIds, setSelectedCreatorStateLocationIds] =
    React.useState<Set<string>>(new Set());
  const [selectedCreatorInspectionLocationId, setSelectedCreatorInspectionLocationId] =
    React.useState("");
  const creatorInspectionPanelRef = React.useRef<HTMLElement | null>(null);
  const creatorStepFiveAutoExpandedKeyRef = React.useRef("");
  const inspectCreatorStateLocation = React.useCallback((locationId: string) => {
    setSelectedCreatorInspectionLocationId(locationId);
    window.requestAnimationFrame(() => {
      creatorInspectionPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);
  const [creatorStateBatchProgress, setCreatorStateBatchProgress] = React.useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [creatorWizardMessage, setCreatorWizardMessage] = React.useState("");
  const [creatorWizardError, setCreatorWizardError] = React.useState("");
  const [studioCharBatchTask, setStudioCharBatchTask] = React.useState<"idle" | "import" | "plan" | "paint">("idle");
  const [studioCharBatchProgress, setStudioCharBatchProgress] = React.useState<{ completed: number; total: number } | null>(null);
  const [studioCharBatchStatus, setStudioCharBatchStatus] = React.useState("");
  const [studioCharBatchError, setStudioCharBatchError] = React.useState("");
  React.useEffect(() => {
    const handleSaveConflict = () => {
      setCreatorWizardError(
        "检测到另一个创作者标签页已经保存了更新版本。当前页面内容仍保留在内存中，但旧页面不会再覆盖本地存档；请先保留需要的结果，再只使用一个标签页继续。",
      );
    };
    window.addEventListener(LOCAL_SCENARIO_LIBRARY_CONFLICT_EVENT, handleSaveConflict);
    return () => window.removeEventListener(LOCAL_SCENARIO_LIBRARY_CONFLICT_EVENT, handleSaveConflict);
  }, []);
  const [creatorSession, setCreatorSession] = React.useState<ScenarioCreatorSession>(() =>
    normalizeCreatorSession(
      viewingScenario?.creativeBrief?.creatorWorkflowVersion === 2
        ? viewingScenario.creativeBrief.creatorSession
        : undefined,
    ),
  );
  const [creatorWebSearchEnabled, setCreatorWebSearchEnabled] = React.useState(
    viewingScenario?.creativeBrief?.allowWebSearch !== false,
  );
  const [creatorChatDraft] = React.useState(() => createEditorValue(""));
  const [creatorChatImages, setCreatorChatImages] = React.useState<CreatorAssistantImageInput[]>([]);
  const [creatorEditStatus, setCreatorEditStatus] = React.useState("");
  const [creatorEditUndo, setCreatorEditUndo] = React.useState<{
    before: Scenario; afterRevision: string; previousDirtyIds: string[];
  } | null>(null);
  const [creatorChatBusy, setCreatorChatBusy] = React.useState(false);
  const [entranceRepairBusy, setEntranceRepairBusy] = React.useState(false);
  const [sceneRedrawBusy, setSceneRedrawBusy] = React.useState(false);
  const entranceRepairRunRef = React.useRef(false);
  const [entranceRepairFeedback, setEntranceRepairFeedback] = React.useState({ locationId: "", message: "", error: "" });
  const [creatorChatError, setCreatorChatError] = React.useState("");
  const [creatorContextStatus, setCreatorContextStatus] = React.useState("");
  const [isGeneratingCreatorConcepts, setIsGeneratingCreatorConcepts] =
    React.useState(false);
  const [creatorConceptTarget, setCreatorConceptTarget] = React.useState<
    | "scene-style"
    | "character-style"
    | "all"
    | null
  >(null);
  const [artStyleTab, setArtStyleTab] = React.useState<ArtStyleTab>("scene");
  const [artStyleDialogOpen, setArtStyleDialogOpen] = React.useState(false);
  const [artStyleUploadBusy, setArtStyleUploadBusy] = React.useState(false);
  const [isProducingPlayableCard, setIsProducingPlayableCard] = React.useState(false);
  const [portraitVariantCountByProfile, setPortraitVariantCountByProfile] =
    React.useState<Record<string, number>>({});
  const [portraitVariantRequestByProfile, setPortraitVariantRequestByProfile] =
    React.useState<Record<string, string>>({});
  const [selectedCharacterPortraitIds, setSelectedCharacterPortraitIds] =
    React.useState<Set<string>>(new Set());
  const [characterReferencePromptByProfile, setCharacterReferencePromptByProfile] =
    React.useState<Record<string, string>>({});
  const [characterDesignInstruction, setCharacterDesignInstruction] = React.useState(
    viewingScenario?.creativeBrief?.characterDesignInstruction || "",
  );
  const latestCharacterDesignInstructionRef = React.useRef(characterDesignInstruction);
  const [characterReferenceResearchGuide, setCharacterReferenceResearchGuide] = React.useState(
    viewingScenario?.creativeBrief?.characterReferenceResearchGuide || "",
  );
  const latestCharacterReferenceResearchGuideRef = React.useRef(characterReferenceResearchGuide);
  const [animationSource, setAnimationSource] = React.useState<import("./CharacterAnimationStudio").AnimationSource | null>(null);
  const [imagePreview, setImagePreview] = React.useState<EditorImagePreview | null>(null);
  const [creatorPatchComparisonBusyId, setCreatorPatchComparisonBusyId] = React.useState("");
  const inspectCreatorPatchComparison = React.useCallback(async (
    patch: SceneHotspot,
    emptySceneImage: SceneImageVariant | undefined,
    populatedSceneImage: SceneImageVariant | undefined,
    locationName: string,
  ) => {
    const patchTitle = patch.label || patch.characterName || patch.entityName || "人物贴片";
    if (!emptySceneImage?.url || !populatedSceneImage?.url || !patch.patchTextureRect) {
      setImagePreview({
        src: patch.patchImageUrl || populatedSceneImage?.url || emptySceneImage?.url || "",
        title: patchTitle,
        description: `${locationName} · 这张旧结果缺少原空场景、有人场景母图或裁切坐标，无法还原场景前后对比。`,
      });
      return;
    }
    setCreatorPatchComparisonBusyId(patch.id);
    try {
      const [emptySceneCrop, populatedSceneCrop] = await Promise.all([
        createCreatorPatchSourceCrop(
          emptySceneImage.url,
          patch.patchTextureRect,
          parseCreatorImageSize(emptySceneImage.size || emptySceneImage.sourceSize),
        ),
        createCreatorPatchSourceCrop(
          populatedSceneImage.url,
          patch.patchTextureRect,
          parseCreatorImageSize(populatedSceneImage.size || populatedSceneImage.sourceSize),
        ),
      ]);
      setImagePreview({
        src: emptySceneCrop,
        comparisonSrc: populatedSceneCrop,
        title: `${patchTitle} · 场景前后对比`,
        description: [locationName, patch.content].filter(Boolean).join(" · "),
        srcLabel: "原本空场景同位置",
        comparisonLabel: "有人场景同位置",
      });
    } catch (error) {
      setImagePreview({
        src: patch.patchImageUrl,
        title: patchTitle,
        description: `${locationName} · ${error instanceof Error ? error.message : "源图对比生成失败。"}`,
      });
    } finally {
      setCreatorPatchComparisonBusyId("");
    }
  }, []);
  const [selectedCharacterProfileId, setSelectedCharacterProfileId] =
    React.useState(() => editCharacterProfiles[0]?.id || "");
  const [expandedCreatorRegionIds, setExpandedCreatorRegionIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [characterComposerTargetId, setCharacterComposerTargetState] =
    React.useState<string | null>(null);
  const [characterComposerScenario, setCharacterComposerScenario] =
    React.useState<Scenario | null>(null);
  const [characterActivityPlaceTargetId, setCharacterActivityPlaceTargetId] =
    React.useState<string | null>(null);
  const [creatorClosePromptOpen, setCreatorClosePromptOpen] = React.useState(false);
  const [expandedEditorSections, setExpandedEditorSections] = React.useState<Set<string>>(
    () => {
      if (!recordingCreatorMode) return new Set();
      const requested = new URLSearchParams(window.location.search).get("creatorSection");
      const section = creatorSections.find((item) => item.id === requested);
      return new Set<string>(section?.editorSectionIds || []);
    },
  );
  const latestCharacterProfilesRef = React.useRef(editCharacterProfiles);
  const latestCharacterRosterRef = React.useRef(editCharacterRoster);
  const latestMapRegionsRef = React.useRef(editMapRegions);
  const latestMapSpacesRef = React.useRef(editMapSpaces);
  const latestMapPortalsRef = React.useRef(editMapPortals);
  const latestStyleReferenceImagesRef = React.useRef(editStyleReferenceImages);
  const latestCharacterArtStyleReferencesRef = React.useRef(editCharacterArtStyleReferences);
  const latestViewingScenarioRef = React.useRef(viewingScenario);
  const creatorSessionBaselineRef = React.useRef<Scenario | null>(null);
  const creatorSessionScenarioIdRef = React.useRef<string | null>(null);
  const creatorConversationRef = React.useRef(creatorSession);
  const creatorConversationScenarioIdRef = React.useRef(viewingScenario?.id || "");
  const currentEditorSnapshotRef = React.useRef<Scenario | null>(null);
  const isStudioCanvasActiveRef = React.useRef(false);
  const { researchState, researchPending, researchRef, knowledgeRef, persistResearchSnapshotRef } =
    useCreatorResearchBinding(creatorMode, viewingScenario, currentEditorSnapshotRef);
  const [studioReadyPreviewScene, setStudioReadyPreviewScene] = React.useState<{
    scenarioId: string;
    regionId: string;
    locationId: string;
    locationName: string;
    readyCount: number;
    totalCount: number;
  } | null>(null);

  React.useEffect(() => {
    creatorConversationRef.current = creatorSession;
  }, [creatorSession]);

  React.useEffect(() => {
    const validRegionIds = new Set(editMapRegions.map((region) => region.id));
    setSelectedRegionIds((current) => {
      const next = new Set([...current].filter((regionId) => validRegionIds.has(regionId)));
      return next.size === current.size ? current : next;
    });
  }, [editMapRegions]);

  React.useEffect(() => {
    const scenarioId = viewingScenario?.id || "";
    if (creatorConversationScenarioIdRef.current === scenarioId) return;
    creatorConversationScenarioIdRef.current = scenarioId;
    const nextSession = normalizeCreatorSession(
      viewingScenario?.creativeBrief?.creatorWorkflowVersion === 2
        ? viewingScenario.creativeBrief.creatorSession
        : undefined,
    );
    creatorConversationRef.current = nextSession;
    setCreatorSession(nextSession);
    creatorChatDraft.set("");
    setCreatorChatImages([]);
    setCreatorChatError("");
    setArtStyleDialogOpen(false);
    setArtStyleTab("scene");
    setCreatorContextStatus("");
    setCreatorWebSearchEnabled(viewingScenario?.creativeBrief?.allowWebSearch !== false);
    const locationCountRange = normalizeCreatorRegionLocationCountRange(
      viewingScenario?.creativeBrief?.regionLocationCountMin,
      viewingScenario?.creativeBrief?.regionLocationCountMax,
    );
    setEditRegionLocationCountMin(locationCountRange.min);
    setEditRegionLocationCountMax(locationCountRange.max);
    const nextCharacterDesignInstruction = viewingScenario?.creativeBrief?.characterDesignInstruction || "";
    latestCharacterDesignInstructionRef.current = nextCharacterDesignInstruction;
    setCharacterDesignInstruction(nextCharacterDesignInstruction);
    const nextCharacterReferenceResearchGuide =
      viewingScenario?.creativeBrief?.characterReferenceResearchGuide || "";
    latestCharacterReferenceResearchGuideRef.current = nextCharacterReferenceResearchGuide;
    setCharacterReferenceResearchGuide(nextCharacterReferenceResearchGuide);
    setSelectedCharacterDesignIds(new Set());
    setSelectedCharacterPortraitIds(new Set());
    setPortraitVariantCountByProfile({});
    setPortraitVariantRequestByProfile({});
    setCharacterReferencePromptByProfile({});
    setExpandedCreatorRegionIds(new Set());
  }, [viewingScenario?.id]);

  React.useEffect(() => {
    latestCharacterProfilesRef.current = editCharacterProfiles;
    const validProfileIds = new Set(editCharacterProfiles.map((profile) => profile.id));
    setSelectedCharacterDesignIds((current) => {
      const next = new Set([...current].filter((id) => validProfileIds.has(id)));
      return next.size === current.size ? current : next;
    });
    setSelectedCharacterPortraitIds((current) => {
      const next = new Set([...current].filter((id) => validProfileIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [editCharacterProfiles]);

  React.useEffect(() => {
    latestCharacterRosterRef.current = editCharacterRoster;
  }, [editCharacterRoster]);

  React.useEffect(() => {
    if (!editCharacterProfiles.length) {
      if (selectedCharacterProfileId) setSelectedCharacterProfileId("");
      return;
    }
    if (!editCharacterProfiles.some((profile) => profile.id === selectedCharacterProfileId)) {
      setSelectedCharacterProfileId(editCharacterProfiles[0].id);
    }
  }, [editCharacterProfiles, selectedCharacterProfileId]);

  React.useEffect(() => {
    if (!recordingCreatorMode) return;
    const requestedProfileId = new URLSearchParams(window.location.search).get("recordingCharacter");
    if (requestedProfileId && editCharacterProfiles.some((profile) => profile.id === requestedProfileId)) {
      setSelectedCharacterProfileId(requestedProfileId);
    }
  }, [editCharacterProfiles, recordingCreatorMode]);

  React.useEffect(() => {
    latestMapRegionsRef.current = editMapRegions;
  }, [editMapRegions]);

  const updateEditMapSpaces = React.useCallback<React.Dispatch<React.SetStateAction<ScenarioMapSpaceBlueprint[]>>>(
    (action) => {
      setEditMapSpaces((current) => {
        const next = typeof action === "function" ? action(current) : action;
        latestMapSpacesRef.current = next;
        return next;
      });
    },
    [],
  );

  const updateEditMapPortals = React.useCallback<React.Dispatch<React.SetStateAction<ScenarioMapPortalBlueprint[]>>>(
    (action) => {
      setEditMapPortals((current) => {
        const next = typeof action === "function" ? action(current) : action;
        latestMapPortalsRef.current = next;
        return next;
      });
    },
    [],
  );

  // The first map is already initialized above. Only rebuild on project switches.
  const mapProjectId = React.useRef(viewingScenario?.id);
  React.useEffect(() => {
    if (mapProjectId.current === viewingScenario?.id) return;
    mapProjectId.current = viewingScenario?.id;
    const spaces = worldLayers(normalizeScenarioMapSpaces(viewingScenario?.mapSpaces), interviewPlan(viewingScenario?.creativeBrief?.creatorInterview));
    const portals = normalizeScenarioMapPortals(
      viewingScenario?.mapPortals,
      spaces,
      normalizePresetLocationBlueprint(viewingScenario?.presetLocations),
    );
    latestMapSpacesRef.current = spaces;
    latestMapPortalsRef.current = portals;
    setEditMapSpaces(spaces);
    setEditMapPortals(portals);
  }, [viewingScenario?.id]);

  React.useEffect(() => {
    latestStyleReferenceImagesRef.current = editStyleReferenceImages;
  }, [editStyleReferenceImages]);

  React.useEffect(() => {
    latestCharacterArtStyleReferencesRef.current = editCharacterArtStyleReferences;
  }, [editCharacterArtStyleReferences]);

  React.useLayoutEffect(() => {
    latestViewingScenarioRef.current = viewingScenario;
    // An old job must never reopen this editor after entering preview.
    return () => { latestViewingScenarioRef.current = null; };
  }, [viewingScenario]);

  const isEditorSectionOpen = React.useCallback(
    (id: string) => expandedEditorSections.has(id),
    [expandedEditorSections],
  );

  const toggleEditorSection = React.useCallback((id: string) => {
    setExpandedEditorSections((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const openEditorSection = React.useCallback((id: string) => {
    setExpandedEditorSections((current) => {
      if (current.has(id)) return current;
      const next = new Set(current);
      next.add(id);
      return next;
    });
  }, []);

  const selectCreatorSection = React.useCallback((id: CreatorSectionId) => {
    setSelectedCreatorSectionId(id);
    if (id !== "guide") setCreatorPromptPreview(null);
    const section = creatorSections.find((item) => item.id === id);
    if (!section?.editorSectionIds.length) return;
    setExpandedEditorSections((current) => {
      const next = new Set(current);
      section.editorSectionIds.forEach((sectionId) => next.add(sectionId));
      return next;
    });
  }, []);

  const jumpToOpeningStageDesigner = React.useCallback(() => {
    setCreatorMode(true);
    selectCreatorSection("entry");
    openEditorSection("opening-stage");
    const scrollToOpeningStage = () => {
      document
        .querySelector('[data-editor-section="opening-stage"]')
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.setTimeout(scrollToOpeningStage, 120);
    window.setTimeout(scrollToOpeningStage, 360);
  }, [openEditorSection, selectCreatorSection]);

  const [editOpeningSceneScript, setEditOpeningSceneScript] = React.useState<
    ScenarioOpeningSceneScript | undefined
  >(() => normalizeOpeningSceneScript(viewingScenario?.openingSceneScript));
  const editOpeningSceneScriptRef = React.useRef<ScenarioOpeningSceneScript | undefined>(
    editOpeningSceneScript,
  );
  editOpeningSceneScriptRef.current = editOpeningSceneScript;
  const [studioOpeningGenerating, setStudioOpeningGenerating] = React.useState(false);
  const [studioOpeningStatus, setStudioOpeningStatus] = React.useState("");
  const [studioOpeningError, setStudioOpeningError] = React.useState("");

  React.useEffect(() => {
    const normalized = normalizeOpeningSceneScript(viewingScenario?.openingSceneScript);
    editOpeningSceneScriptRef.current = normalized;
    setEditOpeningSceneScript(normalized);
    setStudioOpeningStatus("");
    setStudioOpeningError("");
  }, [viewingScenario?.id, viewingScenario?.openingSceneScript]);

  const updateOpeningFirstMomentEvent = React.useCallback(
    (patch: Partial<ScenarioOpeningFirstMomentEvent>) => {
      setEditOpeningFirstMomentEvent((current) => ({
        ...current,
        ...patch,
      }));
    },
    [setEditOpeningFirstMomentEvent],
  );

  // Keep a fixed set of keys. React compares their values, including current
  // refs, so UI-only renders can reuse the preview without caching actions.
  const readEditorDraft = (): EditorDraft => ({
    viewingScenario, editCreativeWish, editWorldSourceMode, editWorldSourceName,
    editWorldSpaceStructure, editWorldCharacterStructure, editRegionCount, editCharacterCount,
    editCharacterRoster, editCreativePlanText, editCreativeRevision, editGameplayLoops,
    editSelectedGameplayLoopId, editTitle, editDesc, editPlayerIdentity,
    editStartingLocation, editSeedLocationsText, editMapRegions, editPresetLocations,
    editMainObjective, editEconomyGuide, editCurrencyName, editStartingMoney,
    editLocationDesignGuide, editDialogueStyleGuide, editPrompt, editImage,
    editImagePrompt, editIllustratedMapArtGuide, editIllustratedMapArtReferenceImage, editIllustratedMapStyleReferenceImage,
    editCharacterArtGuide, editSceneConceptPrompt, editCharacterConceptPrompt, editSceneStyleReferenceImage,
    editCharacterStyleReferenceImage, editSceneConceptImage, editCharacterConceptImage, editCharacterArtStyleReferences,
    editStyleReferenceImages, editCharacterProfiles, editParagraphCount, editOpening,
    editOpeningSceneBlueprint, editOpeningFirstMomentEvent, editCustomRound, editStatusPanel,
    editEquipmentSlots, editItemDefinitions, editInitialInventoryText, editInitialQuestsText,
    editInitialCluesText,
    latestSavedScenario: !viewingScenario ? undefined
      : latestViewingScenarioRef.current?.id === viewingScenario.id
        ? latestViewingScenarioRef.current
        : latestScenariosRef.current.find(scenario => scenario.id === viewingScenario.id),
    mapSpaces: latestMapSpacesRef.current,
    mapPortals: latestMapPortalsRef.current,
    openingSceneScript: editOpeningSceneScriptRef.current,
    creatorSession: creatorConversationRef.current,
    creatorMode, mapBlueprintBrief, regionCountTarget, worldDesignTarget,
    editRegionLocationCountMin, editRegionLocationCountMax, characterDesignInstruction, characterReferenceResearchGuide,
    creatorWebSearchEnabled,
  });
  const buildEditedScenario = () => buildEditorSnapshot(readEditorDraft());

  const setCharacterComposerTargetId = (targetId: string | null) => {
    // Keep the modal's input snapshot stable while autosave rerenders the editor.
    setCharacterComposerScenario(targetId ? buildEditedScenario() || viewingScenario : null);
    setCharacterComposerTargetState(targetId);
  };

  const draft = readEditorDraft();
  const effectiveScenario: Scenario | null = React.useMemo(() => buildEditorSnapshot(draft), Object.values(draft));
  const savedRegionCatalog = viewingScenario?.creativeBrief?.regionCatalog;
  // The digest is only used for resuming unfinished region planning.
  const regionInput = effectiveScenario && savedRegionCatalog && !savedRegionCatalog.completedAt
    ? buildCreatorRegionPlanInput(effectiveScenario, mapBlueprintBrief) : null;
  const regionInputKey = regionInput ? creatorRegionPlanInputKey(regionInput) : "";
  React.useEffect(() => {
    let active = true;
    setRegionInputHash("");
    if (regionInput) void creatorRegionPlanInputHash(regionInput)
      .then(hash => { if (active) setRegionInputHash(hash); });
    return () => { active = false; };
  }, [regionInputKey]);
  const canResumeRegionCatalog = Boolean(savedRegionCatalog && !savedRegionCatalog.completedAt && savedRegionCatalog.inputHash === regionInputHash);
  const worldDesignCheckpoint = viewingScenario?.creativeBrief?.worldDesign;
  const canResumeWorldDesign = Boolean(worldDesignCheckpoint
    && worldDesignCheckpoint.wish === editCreativeWish.trim() && worldDesignCheckpoint.phase !== "complete");
  const worldDesignTargetLabel = creatorWorldDesignTargets.find(item => item.value === worldDesignTarget)!.label;
  const worldDesignSnapshot = effectiveScenario;
  const completedWorldDesignTargets = creatorWorldDesignTargets.filter(item =>
    worldDesignSnapshot && isCreatorWorldDesignTargetComplete(worldDesignSnapshot, item.value)).map(item => item.value);
  const worldDesignTargetComplete = completedWorldDesignTargets.includes(worldDesignTarget);

  const openCreatorPromptPreview = React.useCallback(async (
    actionId?: string,
    options: { phase?: "locations" | "connections"; instruction?: string; targetRegionId?: string } = {},
  ) => {
    const scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot || creatorPromptPreviewLoading) return;
    setCreatorPromptPreviewLoading(true);
    setCreatorPromptPreviewError("");
    try {
      const result = await previewCreatorPrompts({
        scenario: scenarioSnapshot,
        settings,
        step: creatorGuideStep,
        actionId,
        phase: options.phase,
        instruction: options.instruction ?? (creatorGuideStep === 2 ? mapBlueprintBrief : undefined),
        targetRegionId: options.targetRegionId,
      });
      setCreatorPromptPreview(result);
    } catch (error) {
      setCreatorPromptPreviewError((error as Error).message || "提示词预览失败。");
    } finally {
      setCreatorPromptPreviewLoading(false);
    }
  }, [
    buildEditedScenario,
    creatorGuideStep,
    creatorPromptPreviewLoading,
    mapBlueprintBrief,
    settings,
  ]);

  React.useLayoutEffect(() => {
    if (!reportRunRef.current && !creatorBuildRunRef.current && !worldDesignRunRef.current && !creatorAnimationRunRef.current) {
      currentEditorSnapshotRef.current = effectiveScenario;
    }
  }, [effectiveScenario]);
  const projectFile = useCreatorProjectFile(effectiveScenario, creatorMode && Boolean(viewingScenario));
  const creatorCharacterGroups = groupEditableCharacterRosterByRegion(
    editMapRegions,
    editCharacterRoster,
  );
  const creatorOccupiedCharacterLocationCount = new Set(
    editCharacterRoster.flatMap((entry) => [
      entry.primaryLocationId,
      ...(entry.frequentLocationIds || []),
    ].filter(Boolean)),
  ).size;
  const creatorCharacterActivityAverage = editCharacterRoster.length
    ? editCharacterRoster.reduce(
        (sum, entry) => sum + new Set([
          entry.primaryLocationId,
          ...(entry.frequentLocationIds || []),
        ].filter(Boolean)).size,
        0,
      ) / editCharacterRoster.length
    : 0;
  const creatorReview: ReturnType<typeof inspectCreatorWorld> | null = React.useMemo(
    () => effectiveScenario ? inspectCreatorWorld(effectiveScenario, editMapRegions) : null,
    [effectiveScenario, editMapRegions],
  );
  const {
    openingScenes, creatorWizardGeneratedSceneCount,
    creatorWizardPlayableCharacters, creatorWizardCharacterPatchCount, creatorWizardScheduledCharacterCount,
    creatorWorldExtensions, creatorIllustratedMaps, creatorIllustratedRegionIds, creatorWizardIllustratedMapCount,
    creatorGeneratedSceneImagesByLocationId, creatorCharacterStatesByLocationId, creatorGeneratedSceneByLocationId,
    creatorStaleCharactersByLocationId, creatorStatePackageLocationIds, creatorStateCoverageByLocationId,
    creatorCompletedStateLocationIds, creatorPendingStatePackageLocationIds, creatorStatePackageRegions,
    creatorStateInspectionRows, creatorResultMapConnections,
  } = React.useMemo(
    () => inspectCreatorScenes(effectiveScenario, editPresetLocations, editMapRegions, creatorReview),
    [effectiveScenario, editPresetLocations, editMapRegions, creatorReview],
  );
  const creatorRegionReadiness = creatorReview?.readiness;
  const generatedRegionIds = new Set(
    editMapRegions
      .filter((region) => creatorRegionReadiness?.get(region.id)?.sceneReady)
      .map((region) => region.id),
  );
  const completedRegionIds = new Set(
    editMapRegions
      .filter((region) => creatorRegionReadiness?.get(region.id)?.complete)
      .map((region) => region.id),
  );
  const recommendedOpening = openingScenes[0];
  const recommendedSceneCount = recommendedOpening
    ? 1 + (recommendedOpening.scenes?.length || 0)
    : 0;
  const recommendedHotspotCount = recommendedOpening
    ? [recommendedOpening.scene, ...(recommendedOpening.scenes || [])].reduce(
        (sum, scene) => sum + (scene.hotspots?.length || 0),
        0,
      )
    : 0;
  const hasRecommendedOpening = Boolean(recommendedOpening);
  const creatorActiveInspection = creatorStateInspectionRows.find(
    (item) => item.location.id === selectedCreatorInspectionLocationId,
  ) || creatorStateInspectionRows[0];
  React.useEffect(() => {
    const regionId = creatorActiveInspection?.region?.id;
    if (creatorGuideStep !== 5 || !regionId) return;
    const autoExpandKey = `${viewingScenario?.id || "draft"}:${regionId}`;
    if (creatorStepFiveAutoExpandedKeyRef.current === autoExpandKey) return;
    creatorStepFiveAutoExpandedKeyRef.current = autoExpandKey;
    setExpandedCreatorRegionIds((current) => {
      if (current.has(regionId)) return current;
      return new Set([...current, regionId]);
    });
  }, [creatorActiveInspection?.region?.id, creatorGuideStep, viewingScenario?.id]);
  const selectedCreatorSceneRegions = editMapRegions.filter((region) =>
    selectedRegionIds.has(region.id),
  );
  const selectedCreatorSceneLocationCount = editPresetLocations.filter((location) =>
    location.regionId && selectedRegionIds.has(location.regionId),
  ).length;
  const selectedCreatorSceneBatch = effectiveScenario && selectedCreatorSceneRegions.length
    ? getCreatorSceneBatchMode(effectiveScenario, Array.from(selectedRegionIds))
    : null;
  const creatorReviewProfiles = React.useMemo(
    () => editCharacterRoster.map(entry => findCreatorRosterProfile(entry, editCharacterProfiles)),
    [editCharacterRoster, editCharacterProfiles],
  );
  const creatorCharacterDesignSelectableIds = Array.from(new Set(
    creatorReviewProfiles
      .filter((profile): profile is ScenarioCharacterProfile => Boolean(profile && isCompleteCharacterDossier(profile)))
      .map((profile) => profile.id),
  ));
  const researchesCharacter = (profile: ScenarioCharacterProfile) => creatorCharacterResearch(effectiveScenario, profile).webResearch;
  const creatorCharacterWebResearchProfiles = creatorReviewProfiles
    .filter((profile): profile is ScenarioCharacterProfile => Boolean(profile && researchesCharacter(profile)));
  const creatorAllWebResearchUseReferenceOnly =
    creatorCharacterWebResearchProfiles.length > 0
    && creatorCharacterWebResearchProfiles.every(
      (profile) => profile.characterDesignResearchMode !== "reference_and_design_notes",
    );
  const creatorAllWebResearchUseDesignNotes =
    creatorCharacterWebResearchProfiles.length > 0
    && creatorCharacterWebResearchProfiles.every(
      (profile) => profile.characterDesignResearchMode === "reference_and_design_notes",
    );
  const creatorCharacterPortraitSelectableIds = Array.from(new Set(
    editCharacterProfiles
      .filter((profile) => Boolean(getScenarioCharacterSelectedReferenceId(profile)))
      .map((profile) => profile.id),
  ));
  const creatorPlayableIssues = creatorReview?.playableIssues ?? ["当前没有世界卡草稿"];
  const creatorScenePreviewIssues = creatorReview?.sceneIssues ?? ["当前没有世界卡草稿"];
  const creatorScenePreviewReady = creatorScenePreviewIssues.length === 0;
  const creatorRegionScenePreviewIssues = creatorReview?.panorama;
  const creatorPreviewableRegionIds = editMapRegions
    .filter((region) => creatorRegionScenePreviewIssues?.get(region.id)?.length === 0)
    .map((region) => region.id);
  const preferredCreatorPreviewRegionId = selectedCreatorSceneRegions.find(
    (region) => creatorPreviewableRegionIds.includes(region.id),
  )?.id || creatorPreviewableRegionIds[0] || "";
  const creatorWorldReady = Boolean(
    effectiveScenario?.creativeBrief?.creatorDraft === false && creatorPlayableIssues.length === 0,
  );
  const selectedCreatorSection =
    creatorSections.find((section) => section.id === selectedCreatorSectionId) || creatorSections[0];
  const getLatestSavedScenario = React.useCallback(() => {
    const scenarioId = latestViewingScenarioRef.current?.id || viewingScenario?.id;
    if (!scenarioId) return latestViewingScenarioRef.current || viewingScenario;
    return (
      latestScenariosRef.current.find((scenario) => scenario.id === scenarioId) ||
      latestViewingScenarioRef.current ||
      viewingScenario
    );
  }, [viewingScenario]);

  const persistScenarioSnapshot = React.useCallback(
    (
      scenarioSnapshot: Scenario | null,
      options: { updateViewing?: boolean; throwOnError?: boolean; startPlay?: boolean } = {},
    ) => {
      if (!scenarioSnapshot || !latestViewingScenarioRef.current) return null;
      const preparedSnapshot = prepareScenarioForPlayOrSave({
        ...scenarioSnapshot,
        creativeBrief: scenarioSnapshot.creativeBrief
          ? {
              ...scenarioSnapshot.creativeBrief,
              researchRecords: mergeCreatorResearch(
                scenarioSnapshot.creativeBrief.researchRecords,
                researchRef.current.projectId === scenarioSnapshot.id ? researchRef.current.records : [],
              ),
              creatorKnowledge: knowledgeRef.current.projectId === scenarioSnapshot.id
                ? mergeCreatorKnowledge(scenarioSnapshot.creativeBrief.creatorKnowledge, knowledgeRef.current.entries)
                : knowledgeEntriesOf(scenarioSnapshot.creativeBrief.creatorKnowledge),
              updatedAt: Date.now(),
            }
          : scenarioSnapshot.creativeBrief,
      });
      const scenarioId =
        preparedSnapshot.id ||
        latestViewingScenarioRef.current?.id ||
        viewingScenario?.id;
      if (!scenarioId) return null;
      const sourceScenarios = latestScenariosRef.current;
      const previousSaved = sourceScenarios.find((scenario) => scenario.id === scenarioId);
      if (previousSaved) {
        const incomingRoster = preparedSnapshot.creativeBrief?.characterRoster || [];
        const savedRoster = previousSaved.creativeBrief?.characterRoster || [];
        const locationIds = new Set((preparedSnapshot.presetLocations || []).map((location) => location.id));
        const savedRosterStillValid = savedRoster.map((entry) => ({
          ...entry,
          primaryLocationId: entry.primaryLocationId && locationIds.has(entry.primaryLocationId)
            ? entry.primaryLocationId
            : undefined,
          frequentLocationIds: (entry.frequentLocationIds || []).filter((locationId) => locationIds.has(locationId)),
          activityLocationWeights: entry.activityLocationWeights
            ? Object.fromEntries(Object.entries(entry.activityLocationWeights).filter(([locationId]) => locationIds.has(locationId)))
            : undefined,
        }));
        const incomingAssignmentCount = incomingRoster.reduce((total, entry) => total + new Set([
          entry.primaryLocationId,
          ...(entry.frequentLocationIds || []),
        ].filter(Boolean)).size, 0);
        const savedAssignmentCount = savedRosterStillValid.reduce((total, entry) => total + new Set([
          entry.primaryLocationId,
          ...(entry.frequentLocationIds || []),
        ].filter(Boolean)).size, 0);
        const sameRoster = incomingRoster.length > 0 && incomingRoster.length === savedRosterStillValid.length
          && incomingRoster.every((entry, index) => entry.id === savedRosterStillValid[index]?.id);
        if (sameRoster && savedAssignmentCount > incomingAssignmentCount) {
          preparedSnapshot.creativeBrief = {
            ...(preparedSnapshot.creativeBrief || {}),
            characterRoster: savedRosterStillValid,
          };
        }
        const incomingProfiles = preparedSnapshot.characterProfiles || [];
        const savedProfiles = previousSaved.characterProfiles || [];
        if (sameRoster && savedProfiles.length > incomingProfiles.length) {
          preparedSnapshot.characterProfiles = savedProfiles;
        }
      }
      // Keep the queue and revision check even when nothing changed: a prior
      // write may still be pending or may have failed since this view opened.
      const reuse = options.startPlay && previousSaved && sameProjectForPlay(previousSaved, preparedSnapshot);
      const updated = reuse ? sourceScenarios : sourceScenarios.map((scenario) =>
        scenario.id === scenarioId ? preparedSnapshot : scenario,
      );
      if (!reuse) {
        latestScenariosRef.current = updated;
        latestViewingScenarioRef.current = preparedSnapshot;
        currentEditorSnapshotRef.current = preparedSnapshot;
        setScenarios(updated);
      }
      try {
        saveScenarios(updated, scenarioId);
      } catch (error) {
        console.warn("Creator progress is kept in memory but could not be persisted:", error);
        setCreatorWizardError(
          "浏览器存储空间不足；本次创作进度仍保留在当前页面，但不会持久保存。请完成后及时导出创作工程。",
        );
        if (options.throwOnError) throw error;
      }
      if (reuse) return previousSaved;
      if (options.updateViewing !== false) {
        setViewingScenario(preparedSnapshot);
      }
      return preparedSnapshot;
    },
    [saveScenarios, latestScenariosRef, setScenarios, setViewingScenario, viewingScenario?.id],
  );

  const saveScenarioSnapshot = (scenarioSnapshot: Scenario | null = buildEditedScenario()) => {
    return persistScenarioSnapshot(scenarioSnapshot);
  };
  const isDrawingVisualsRef = React.useRef(false);
  isDrawingVisualsRef.current = Boolean(
    isGeneratingOpeningWorldPackage || isGeneratingSelectedRegions || studioBusy,
  );
  const deepAgent = useCreatorDeepAgent({
    // Status recovery is safe for every local creator page; only active in dev where the route is mounted.
    enabled: import.meta.env.DEV && creatorMode && (!viewingScenario?.creativeBrief?.creatorInterview || viewingScenario.creativeBrief.creatorInterview.phase === "submitted"),
    projectId: viewingScenario?.id, settings,
    current: () => currentEditorSnapshotRef.current,
    saved: () => latestViewingScenarioRef.current,
    deferApply: () => isDrawingVisualsRef.current,
    apply: snapshot => {
      // Record the fully hydrated editor version, including derived roster fields,
      // so its next autosave is not mistaken for a user edit.
      flushSync(() => {
        const saved = saveScenarioSnapshot({ ...snapshot, mapSpaces: normalizeScenarioMapSpaces(snapshot.mapSpaces) });
        if (saved) {
          currentEditorSnapshotRef.current = saved;
          updateEditMapSpaces(normalizeScenarioMapSpaces(saved.mapSpaces));
          updateEditMapPortals(normalizeScenarioMapPortals(saved.mapPortals, saved.mapSpaces || [], saved.presetLocations || []));
        }
      });
      return saveScenarioSnapshot(currentEditorSnapshotRef.current);
    },
  });

  persistResearchSnapshotRef.current = persistScenarioSnapshot;

  const commitCreatorLocationScenario = React.useCallback(
    (scenarioSnapshot: Scenario, affectedLocationIds: string[], message: string, editBaseline?: Scenario) => {
      const nextRegions = normalizeMapRegions(scenarioSnapshot.mapRegions || editMapRegions);
      const nextLocations = ensureLocationRegionIds(
        scenarioSnapshot.presetLocations || [],
        nextRegions,
      );
      const nextSpaces = normalizeScenarioMapSpaces(
        scenarioSnapshot.mapSpaces || latestMapSpacesRef.current,
      );
      const nextPortals = normalizeScenarioMapPortals(
        scenarioSnapshot.mapPortals || latestMapPortalsRef.current,
        nextSpaces,
        nextLocations,
      );
      const locationFields = deriveScenarioLocationFieldsFromBlueprint(nextLocations, {
        startingLocation: scenarioSnapshot.startingLocation || editStartingLocation,
        seedLocations: scenarioSnapshot.seedLocations || normalizeSeedLocations(editSeedLocationsText),
      });
      const prepared = prepareScenarioForPlayOrSave({
        ...scenarioSnapshot,
        startingLocation: locationFields.startingLocation,
        seedLocations: locationFields.seedLocations,
        mapRegions: nextRegions,
        presetLocations: nextLocations,
        mapSpaces: nextSpaces,
        mapPortals: nextPortals,
        creativeBrief: scenarioSnapshot.creativeBrief
          ? {
              ...scenarioSnapshot.creativeBrief,
              regionCount: normalizeWorldRegionCount(nextRegions.length),
            }
          : scenarioSnapshot.creativeBrief,
      });
      if (editBaseline) {
        const errors = validateCreatorWorldEditStructure(editBaseline, prepared);
        if (errors.length) throw new Error(`保存前检查未通过，原工程未改变：${errors.slice(0, 4).join("；")}`);
      }
      latestMapRegionsRef.current = nextRegions;
      latestMapSpacesRef.current = nextSpaces;
      latestMapPortalsRef.current = nextPortals;
      setEditStartingLocation(locationFields.startingLocation);
      setEditSeedLocationsText(locationFields.seedLocations.join("\n"));
      setEditMapRegions(nextRegions);
      setEditPresetLocations(nextLocations);
      setEditMapSpaces(nextSpaces);
      setEditMapPortals(nextPortals);
      setCreatorLocationChangeIds((current) =>
        Array.from(new Set([...current, ...affectedLocationIds])),
      );
      saveScenarioSnapshot(prepared);
      setViewingScenario(prepared);
      setMapBlueprintError("");
      setMapBlueprintMessage(message);
      return prepared;
    },
    [
      editMapRegions,
      editSeedLocationsText,
      editStartingLocation,
      saveScenarioSnapshot,
      setEditMapPortals,
      setEditMapRegions,
      setEditMapSpaces,
      setEditPresetLocations,
      setEditSeedLocationsText,
      setEditStartingLocation,
      setViewingScenario,
    ],
  );

  const openCreatorLocationEditor = React.useCallback(
    (regionId: string, location?: ScenarioPresetLocation) => {
      setCreatorLocationEditor({
        mode: location ? "edit" : "add",
        regionId,
        locationId: location?.id,
        draft: {
          name: location?.name || "",
          description: location?.description || "",
          imagePromptHint: location?.imagePromptHint || "",
          connectionCandidateRegionIds: location?.connectionCandidateRegionIds || [],
        },
      });
    },
    [],
  );

  const commitCreatorLocationEditor = React.useCallback(() => {
    const editor = creatorLocationEditor;
    const scenarioSnapshot = buildEditedScenario();
    if (!editor || !scenarioSnapshot) return;
    const draft = {
      name: editor.draft.name.trim(),
      description: editor.draft.description.trim(),
      imagePromptHint: editor.draft.imagePromptHint.trim(),
      connectionCandidateRegionIds: Array.from(new Set<string>(editor.draft.connectionCandidateRegionIds || [])),
    };
    if (!draft.name) {
      setMapBlueprintError("地点名称不能为空。");
      return;
    }
    if (editor.mode === "edit" && editor.locationId) {
      const result = updateCreatorLocation(scenarioSnapshot, editor.locationId, draft);
      commitCreatorLocationScenario(
        result.scenario,
        result.affectedLocationIds,
        result.affectedLocationIds.length
          ? `“${draft.name}”已保存。已有全景、绘卷和人物结果保留；需要时再主动重新整理受影响连接。`
          : `“${draft.name}”画面说明已保存，原连接不变。旧图片保留，生成时只更新图片句已变化的场景。`,
      );
    } else {
      const result = addCreatorLocation(scenarioSnapshot, editor.regionId, draft);
      commitCreatorLocationScenario(
        result.scenario,
        result.affectedLocationIds,
        `已添加“${result.location.name}”。已有区域、地点和图片结果保留；需要时再主动整理新地点的连接。`,
      );
    }
    setCreatorLocationEditor(null);
  }, [
    buildEditedScenario,
    commitCreatorLocationScenario,
    creatorLocationEditor,
  ]);

  const duplicateCreatorLocationFromCard = React.useCallback(
    (location: ScenarioPresetLocation) => {
      const scenarioSnapshot = buildEditedScenario();
      if (!scenarioSnapshot) return;
      const result = duplicateCreatorLocationInScenario(scenarioSnapshot, location.id);
      if (!result.location) return;
      commitCreatorLocationScenario(
        result.scenario,
        result.affectedLocationIds,
        `已复制“${location.name}”为“${result.location.name}”。原地点的连接和图片保留；新地点等待你主动整理。`,
      );
    },
    [buildEditedScenario, commitCreatorLocationScenario],
  );

  const removeCreatorLocationFromCard = React.useCallback(
    (location: ScenarioPresetLocation) => {
      if (!window.confirm(`确定删除地点“${location.name}”？它的连接、跨空间入口和已生成全景会一起移除。`)) return;
      const scenarioSnapshot = buildEditedScenario();
      if (!scenarioSnapshot) return;
      const result = removeCreatorLocation(scenarioSnapshot, location.id);
      commitCreatorLocationScenario(
        result.scenario,
        result.affectedLocationIds,
        `已删除“${location.name}”。未受影响的地点和图片保留；请重新整理受影响连接。`,
      );
    },
    [buildEditedScenario, commitCreatorLocationScenario],
  );

  const completeCreatorVisualBriefs = React.useCallback(async (snapshot: Scenario, onlyRegionIds?: ReadonlySet<string>) => {
    let expectedRevision = creatorWorldEditRevision(snapshot);
    if (currentEditorSnapshotRef.current?.id !== snapshot.id
      || creatorWorldEditRevision(currentEditorSnapshotRef.current) !== expectedRevision) {
      throw new Error("工程已改变，请按当前内容继续生成作画说明。");
    }
    // RULES G27: the studio writes briefs only for linked regions.
    const targets = (snapshot.presetLocations || []).filter(location => !isLocationVisualBriefReady(location)
      && (!onlyRegionIds || onlyRegionIds.has(location.regionId || "")));
    const regions = (snapshot.mapRegions || []).filter(region =>
      targets.some(location => location.regionId === region.id));
    const failures: string[] = [];
    let completed = 0;
    setMapBlueprintError("");
    setMapBlueprintMessage(`连接已保存，正在按当前连接生成 ${targets.length} 条作画说明...`);
    const results = await Promise.allSettled(regions.map(async region => {
      const locations = targets.filter(location => location.regionId === region.id);
      const result = await generateLocationVisualBriefs({
        scenario: snapshot, settings, targetRegion: region, locations,
        generationInstruction: "", acceptPartial: true,
      });
      const latest = currentEditorSnapshotRef.current;
      if (!latest || latest.id !== snapshot.id || creatorWorldEditRevision(latest) !== expectedRevision) {
        throw new Error("工程已有修改，本轮说明未覆盖后续编辑。");
      }
      const targetIds = new Set(locations.map(location => location.id));
      const prompts = new globalThis.Map(result.briefs
        .filter(brief => targetIds.has(brief.id) && isLocationVisualBriefReady(brief as ScenarioPresetLocation))
        .map(brief => [brief.id, brief.imagePromptHint.trim()]));
      // Persist each completed region; image invalidation remains until images are rebuilt.
      if (prompts.size) {
        const saved = commitCreatorLocationScenario({
          ...latest,
          presetLocations: (latest.presetLocations || []).map(location => prompts.has(location.id)
            ? { ...location, imagePromptHint: prompts.get(location.id)!, previousImagePromptHint: undefined }
            : location),
        }, [], `作画说明已更新 ${completed + prompts.size}/${targets.length}；旧图片仍待重画。`);
        currentEditorSnapshotRef.current = saved;
        expectedRevision = creatorWorldEditRevision(saved);
        completed += prompts.size;
      }
      for (const location of locations) {
        if (!prompts.has(location.id)) {
          const detail = result.failures?.find(failure => failure.id === location.id)?.error;
          failures.push(`${location.name}：${detail || "未返回合格作画说明"}`);
        }
      }
    }));
    results.forEach((result, index) => {
      if (result.status === "rejected") failures.push(`${regions[index].name}：${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
    });
    targets.filter(location => !regions.some(region => region.id === location.regionId))
      .forEach(location => failures.push(`${location.name}：缺少所属区域，未生成说明`));
    await waitForLocalScenarioLibrarySave();
    if (currentEditorSnapshotRef.current?.id !== snapshot.id) return false;
    if (creatorWorldEditRevision(currentEditorSnapshotRef.current) !== expectedRevision) {
      throw new Error("工程已修改，请按当前内容检查待补说明；未覆盖后续编辑。");
    }
    setMapBlueprintMessage(`当前连接已保存，作画说明本轮完成 ${completed}/${targets.length}。${failures.length ? "待补项可以继续生成，不重做连接。" : "可选择区域生成图片；旧图片仍待重画。"}尚未调用图片模型。`);
    setMapBlueprintError(failures.length ? `作画说明待补齐：${failures.join("；")}` : "");
    return failures.length === 0 && completed === targets.length;
  }, [settings, commitCreatorLocationScenario]);

  const resumeCreatorVisualBriefs = React.useCallback(async () => {
    if (isRefreshingCreatorLocationChanges) return;
    const snapshot = buildEditedScenario();
    if (!snapshot) return;
    const issues = validateCreatorLocationGraph(snapshot.mapRegions || [], snapshot.presetLocations || [], snapshot.mapPortals || []);
    if (issues.length) { setMapBlueprintError(issues.join("；")); return; }
    setIsRefreshingCreatorLocationChanges(true);
    try {
      await completeCreatorVisualBriefs(snapshot);
    } catch (error) {
      setMapBlueprintError(`作画说明未全部完成或尚未确认落盘：${error instanceof Error ? error.message : String(error)}。已应用连接不回滚。`);
    } finally {
      setIsRefreshingCreatorLocationChanges(false);
    }
  }, [buildEditedScenario, completeCreatorVisualBriefs, isRefreshingCreatorLocationChanges]);

  const reconnectCreatorLocations = React.useCallback(async () => {
    if (isRefreshingCreatorLocationChanges) return;
    const snapshot = buildEditedScenario();
    if (!snapshot) return;
    const revision = creatorWorldEditRevision(snapshot);
    const previousDraft = creatorReconnectDraftRef.current;
    const connectionDraft = previousDraft?.sourceId === snapshot.id && previousDraft.revision === revision
      ? previousDraft.draft : undefined;
    creatorReconnectDraftRef.current = null;
    setIsRefreshingCreatorLocationChanges(true);
    setCreatorConnectionReview(null);
    setMapBlueprintError("");
    setMapBlueprintMessage("正在保留全部场景，重新规划连接；优先1到2个，少数公共节点允许4个出口。");
    try {
      const result = await generateMapBlueprintDraft({
        scenario: snapshot, settings, creatorBrief: "", connectionOnly: true, reconnectOnly: true,
        connectionDraft,
      });
      const latest = currentEditorSnapshotRef.current;
      if (!latest || latest.id !== snapshot.id || creatorWorldEditRevision(latest) !== revision) {
        throw new Error("生成期间工程已有修改，本轮连接未应用，请按当前内容重新整理。");
      }
      setCreatorConnectionReview({
        sourceId: snapshot.id, revision,
        result: prepareCreatorConnectionReplacement(snapshot, result),
      });
      setMapBlueprintMessage("连接方案已生成，等待确认；原连接、描写和图片尚未改变。");
    } catch (error) {
      const draft = (error as { connectionDraft?: NonNullable<Scenario["creativeBrief"]>["worldDesignConnectionDraft"] }).connectionDraft;
      const latest = currentEditorSnapshotRef.current;
      if (draft?.plans?.length && latest?.id === snapshot.id && creatorWorldEditRevision(latest) === revision) {
        creatorReconnectDraftRef.current = { sourceId: snapshot.id, revision, draft };
        setMapBlueprintMessage(`已暂存${draft.plans.length}个通过的区域；工程未改动时，再次整理只补未通过部分。原连接尚未改变。`);
      }
      setMapBlueprintError((error as Error).message || "连接整理失败，原工程未改变。");
    } finally {
      setIsRefreshingCreatorLocationChanges(false);
    }
  }, [buildEditedScenario, settings, isRefreshingCreatorLocationChanges]);

  const applyCreatorConnectionReview = React.useCallback(async () => {
    if (!creatorConnectionReview || isRefreshingCreatorLocationChanges) return;
    const latest = buildEditedScenario();
    if (!latest || latest.id !== creatorConnectionReview.sourceId
      || creatorWorldEditRevision(latest) !== creatorConnectionReview.revision) {
      setCreatorConnectionReview(null);
      setMapBlueprintError("预览后工程已有修改，旧连接方案未应用，请重新整理。");
      return;
    }
    setIsRefreshingCreatorLocationChanges(true);
    try {
      // Recheck at application time and preserve current unrelated media/state.
      const applied = prepareCreatorConnectionReplacement(latest, {
        locations: creatorConnectionReview.result.scenario.presetLocations || [],
        mapPortals: creatorConnectionReview.result.scenario.mapPortals,
      });
      const saved = commitCreatorLocationScenario(applied.scenario, [],
        `已应用连接：${applied.beforeCount} → ${applied.afterCount} 条；${applied.affectedCount} 个场景需要更新画面描写，旧图保留，尚未生成图片。`);
      currentEditorSnapshotRef.current = saved;
      setCreatorLocationChangeIds([]);
      setCreatorConnectionReview(null);
      await waitForLocalScenarioLibrarySave();
      await completeCreatorVisualBriefs(saved);
    } catch (error) {
      setMapBlueprintError((error as Error).message);
    } finally {
      setIsRefreshingCreatorLocationChanges(false);
    }
  }, [buildEditedScenario, creatorConnectionReview, commitCreatorLocationScenario, completeCreatorVisualBriefs, isRefreshingCreatorLocationChanges]);

  const refreshCreatorLocationChanges = React.useCallback(async () => {
    if (isRefreshingCreatorLocationChanges || !creatorLocationChangeIds.length) return;
    const scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot) return;
    setIsRefreshingCreatorLocationChanges(true);
    setMapBlueprintError("");
    setMapBlueprintMessage("正在只整理受影响地点的连接，并补齐相关图片句...");
    try {
      const connected = await generateMapBlueprintDraft({
        scenario: scenarioSnapshot,
        settings,
        creatorBrief: "",
        currentRegions: scenarioSnapshot.mapRegions || [],
        currentLocations: scenarioSnapshot.presetLocations || [],
        connectionOnly: true,
        affectedLocationIds: creatorLocationChangeIds,
      });
      const currentLocations = scenarioSnapshot.presetLocations || [];
      const returnedById = new globalThis.Map(
        (connected.locations || []).map((location) => [location.id, location]),
      );
      const nextLocations = currentLocations.map((location) => {
        const returned = returnedById.get(location.id);
        return returned
          ? {
              ...location,
              connections: returned.connections || [],
              connectionRole: returned.connectionRole || location.connectionRole,
              generationMode: returned.generationMode || location.generationMode,
            }
          : location;
      });
      const nextSpaces = normalizeScenarioMapSpaces(
        connected.mapSpaces?.length ? connected.mapSpaces : scenarioSnapshot.mapSpaces,
      );
      const nextPortals = normalizeScenarioMapPortals(
        connected.mapPortals,
        nextSpaces,
        nextLocations,
      );
      const remainingConnectionIssues = validateCreatorLocationGraph(
        scenarioSnapshot.mapRegions || [],
        nextLocations,
        nextPortals,
      );
      if (remainingConnectionIssues.length > 0) {
        throw new Error(`受影响地点的连接仍未完成：${remainingConnectionIssues.slice(0, 3).join("；")}`);
      }
      const changed = new Set(creatorLocationChangeIds);
      const affected = new Set(changed);
      if (changed.size === 1) {
        nextLocations.forEach((location) => {
          if ((location.connections || []).some((targetId) => changed.has(targetId))) affected.add(location.id);
        });
        nextPortals.forEach((portal) => {
          if (changed.has(portal.sourceLocationId)) affected.add(portal.targetLocationId);
          if (changed.has(portal.targetLocationId)) affected.add(portal.sourceLocationId);
        });
      }
      const affectedRegionIds = new Set(
        nextLocations
          .filter((location) => affected.has(location.id) && location.regionId)
          .map((location) => location.regionId as string),
      );
      let nextScenario = prepareScenarioForPlayOrSave({
        ...scenarioSnapshot,
        presetLocations: nextLocations,
        mapSpaces: nextSpaces,
        mapPortals: nextPortals,
      });
      const visualResults = await Promise.allSettled(
        [...affectedRegionIds].map(async (regionId) => {
          const region = (nextScenario.mapRegions || []).find((item) => item.id === regionId);
          if (!region) return null;
          const locations = (nextScenario.presetLocations || []).filter(
            (location) => location.regionId === regionId && affected.has(location.id),
          );
          if (!locations.length) return null;
          return generateLocationVisualBriefs({
            scenario: nextScenario,
            settings,
            targetRegion: region,
            locations,
            generationInstruction: "只为这些受影响地点生成一句话的全景画面说明。",
          });
        }),
      );
      const promptById = new globalThis.Map<string, string>();
      const failedVisualResult = visualResults.find(result => result.status === "rejected");
      if (failedVisualResult?.status === "rejected") {
        throw new Error(`图片句整理未完成，受影响连接尚未提交：${failedVisualResult.reason instanceof Error
          ? failedVisualResult.reason.message : String(failedVisualResult.reason)}`);
      }
      visualResults.forEach((result) => {
        if (result.status !== "fulfilled" || !result.value) return;
        result.value.briefs.forEach((brief) => {
          if (brief.imagePromptHint.trim()) promptById.set(brief.id, brief.imagePromptHint.trim());
        });
      });
      nextScenario = prepareScenarioForPlayOrSave({
        ...nextScenario,
        presetLocations: (nextScenario.presetLocations || []).map((location) => ({
          ...location,
          imagePromptHint: promptById.get(location.id) || location.imagePromptHint,
        })),
      });
      commitCreatorLocationScenario(nextScenario, [], `已完成受影响连接整理；相关地点的图片句已更新。未受影响的区域和图片保留。`);
      setCreatorLocationChangeIds([]);
    } catch (error) {
      setMapBlueprintError((error as Error).message || "受影响连接整理失败。");
    } finally {
      setIsRefreshingCreatorLocationChanges(false);
    }
  }, [
    buildEditedScenario,
    commitCreatorLocationScenario,
    creatorLocationChangeIds,
    isRefreshingCreatorLocationChanges,
    settings,
  ]);

  const saveCharacterProfilesSnapshot = React.useCallback(
    (nextProfiles: ScenarioCharacterProfile[], roster?: ScenarioCharacterRosterEntry[]) => {
      if (!viewingScenario) return null;
      const currentSnapshot = creatorBuildRunRef.current || creatorAnimationRunRef.current
        ? currentEditorSnapshotRef.current
        : buildEditedScenario();
      const latestSavedScenario = getLatestSavedScenario();
      const latestStyleReferenceImages = normalizeStyleReferenceImages(
        latestStyleReferenceImagesRef.current.length
          ? latestStyleReferenceImagesRef.current
          : currentSnapshot?.styleReferenceImages,
      );
      const scenarioSnapshot = prepareScenarioForPlayOrSave({
        ...(latestSavedScenario || viewingScenario),
        ...(currentSnapshot || {}),
        openingScenes: mergeOpeningSceneSnapshots(
          latestSavedScenario?.openingScenes,
          currentSnapshot?.openingScenes,
          viewingScenario.openingScenes,
        ),
        characterProfiles: nextProfiles,
        ...(roster ? { creativeBrief: {
          ...(currentSnapshot?.creativeBrief || latestSavedScenario?.creativeBrief || viewingScenario.creativeBrief),
          characterRoster: roster,
        } } : {}),
        mapRegions: latestMapRegionsRef.current.length
          ? latestMapRegionsRef.current
          : currentSnapshot?.mapRegions,
        styleReferenceImages: latestStyleReferenceImages,
        referenceImage: latestStyleReferenceImages[0] || currentSnapshot?.referenceImage || "",
      });
      return persistScenarioSnapshot(scenarioSnapshot, { updateViewing: false });
    },
    [
      buildEditedScenario,
      getLatestSavedScenario,
      persistScenarioSnapshot,
      viewingScenario,
    ],
  );

  const saveStyleReferenceImagesSnapshot = React.useCallback(
    (nextImages: string[], coverImage?: string) => {
      if (!viewingScenario) return null;
      const currentSnapshot = buildEditedScenario();
      const latestSavedScenario = getLatestSavedScenario();
      const styleReferenceImages = normalizeStyleReferenceImages(nextImages);
      const selectedImage = styleReferenceImages[0] || "";
      const selectedStyleReferenceImage = selectedImage
        ? editSceneStyleReferenceImage?.image === selectedImage
          ? editSceneStyleReferenceImage
          : { image: selectedImage }
        : undefined;
      const existingBrief = currentSnapshot?.creativeBrief || viewingScenario.creativeBrief;
      const scenarioSnapshot = prepareScenarioForPlayOrSave({
        ...(latestSavedScenario || viewingScenario),
        ...(currentSnapshot || {}),
        openingScenes: mergeOpeningSceneSnapshots(
          latestSavedScenario?.openingScenes,
          currentSnapshot?.openingScenes,
          viewingScenario.openingScenes,
        ),
        coverImage: coverImage ?? editImage,
        mapRegions: latestMapRegionsRef.current.length
          ? latestMapRegionsRef.current
          : currentSnapshot?.mapRegions,
        characterProfiles: latestCharacterProfilesRef.current.length
          ? latestCharacterProfilesRef.current
          : currentSnapshot?.characterProfiles,
        styleReferenceImages,
        referenceImage: selectedImage,
        creativeBrief: existingBrief
          ? {
              ...existingBrief,
              sceneStyleReferenceImage: selectedStyleReferenceImage,
              updatedAt: Date.now(),
            }
          : undefined,
      });
      return persistScenarioSnapshot(scenarioSnapshot);
    },
    [
      buildEditedScenario,
      editImage,
      editSceneStyleReferenceImage,
      getLatestSavedScenario,
      persistScenarioSnapshot,
      viewingScenario,
    ],
  );

  const saveIllustratedMapStyleReferenceSnapshot = React.useCallback(
    (nextImage: string) => {
      if (!viewingScenario) return null;
      const currentSnapshot = buildEditedScenario();
      const latestSavedScenario = getLatestSavedScenario();
      const scenarioSnapshot = prepareScenarioForPlayOrSave({
        ...(latestSavedScenario || viewingScenario),
        ...(currentSnapshot || {}),
        openingScenes: mergeOpeningSceneSnapshots(
          latestSavedScenario?.openingScenes,
          currentSnapshot?.openingScenes,
          viewingScenario.openingScenes,
        ),
        illustratedMapStyleReferenceImage: nextImage || undefined,
      });
      return persistScenarioSnapshot(scenarioSnapshot);
    },
    [
      buildEditedScenario,
      getLatestSavedScenario,
      persistScenarioSnapshot,
      viewingScenario,
    ],
  );

  const saveCharacterArtStyleSnapshot = React.useCallback(
    (
      nextPrompt: string = editCharacterArtGuide,
      nextReferences: ScenarioCharacterReferenceImage[] = editCharacterArtStyleReferences,
    ) => {
      if (!viewingScenario) return null;
      const currentSnapshot = buildEditedScenario();
      const latestSavedScenario = getLatestSavedScenario();
      const prompt = nextPrompt.trim();
      const referenceImages = nextReferences.filter((reference) =>
        Boolean(reference.image || reference.cutoutImage),
      );
      const selectedReference = referenceImages[0];
      const selectedStyleReferenceImage = selectedReference
        ? editCharacterStyleReferenceImage?.image === getCharacterReferenceDisplayImage(selectedReference)
          ? editCharacterStyleReferenceImage
          : {
              image: selectedReference.image || selectedReference.cutoutImage || "",
              prompt: selectedReference.prompt,
              createdAt: selectedReference.createdAt,
            }
        : undefined;
      const existingBrief = currentSnapshot?.creativeBrief || viewingScenario.creativeBrief;
      const scenarioSnapshot = prepareScenarioForPlayOrSave({
        ...(latestSavedScenario || viewingScenario),
        ...(currentSnapshot || {}),
        openingScenes: mergeOpeningSceneSnapshots(
          latestSavedScenario?.openingScenes,
          currentSnapshot?.openingScenes,
          viewingScenario.openingScenes,
        ),
        mapRegions: latestMapRegionsRef.current.length
          ? latestMapRegionsRef.current
          : currentSnapshot?.mapRegions,
        characterProfiles: latestCharacterProfilesRef.current.length
          ? latestCharacterProfilesRef.current
          : currentSnapshot?.characterProfiles,
        characterArtGuide: prompt,
        characterArtStyle:
          prompt || referenceImages.length > 0
            ? {
                prompt: prompt || undefined,
                referenceImages: referenceImages.slice(0, 12),
                updatedAt: Date.now(),
              }
            : undefined,
        creativeBrief: existingBrief
          ? {
              ...existingBrief,
              characterStyleReferenceImage: selectedStyleReferenceImage,
              updatedAt: Date.now(),
            }
          : undefined,
      });
      return persistScenarioSnapshot(scenarioSnapshot, { updateViewing: false });
    },
    [
      buildEditedScenario,
      editCharacterArtGuide,
      editCharacterArtStyleReferences,
      editCharacterStyleReferenceImage,
      getLatestSavedScenario,
      persistScenarioSnapshot,
      viewingScenario,
    ],
  );

  const addCharacterArtStyleReference = React.useCallback(
    async (file: File | null | undefined) => {
      if (!file || !file.type.startsWith("image/")) return;
      const projectId = viewingScenario?.id;
      if (!projectId) return;
      setCharacterVisualGenerationError("");
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (event) => resolve(String(event.target?.result || ""));
          reader.onerror = () => reject(new Error("读取人物画风参考图失败。"));
          reader.readAsDataURL(file);
        });
        const image = await persistClientImage(dataUrl, "scenario_character_style_reference", {
          scenarioId: projectId,
          source: "scenario_character_art_style",
        });
        if (latestViewingScenarioRef.current?.id !== projectId) return;
        const reference: ScenarioCharacterReferenceImage = {
          id: `world_character_style_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          image,
          note: file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "世界人物画风参考",
          usage: "style",
          createdAt: Date.now(),
        };
        const nextReferences = [...editCharacterArtStyleReferences, reference].slice(0, 12);
        latestCharacterArtStyleReferencesRef.current = nextReferences;
        setEditCharacterArtStyleReferences(nextReferences);
        if (editCharacterArtStyleReferences.length === 0) {
          setEditCharacterStyleReferenceImage({ image });
        }
        saveCharacterArtStyleSnapshot(editCharacterArtGuide, nextReferences);
      } catch (error) {
        if (latestViewingScenarioRef.current?.id !== projectId) return;
        setCharacterVisualGenerationError(
          error instanceof Error ? error.message : "读取人物画风参考图失败。",
        );
      }
    },
    [
      editCharacterArtGuide,
      editCharacterArtStyleReferences,
      saveCharacterArtStyleSnapshot,
      setEditCharacterArtStyleReferences,
      setEditCharacterStyleReferenceImage,
      viewingScenario,
    ],
  );

  const updateCharacterProfilesAndSave = React.useCallback(
    (
      updater: (current: ScenarioCharacterProfile[]) => ScenarioCharacterProfile[],
      options: { persist?: boolean } = {},
    ) => {
      const persist = options.persist === true;
      const nextProfiles = updater(latestCharacterProfilesRef.current);
      latestCharacterProfilesRef.current = nextProfiles;
      setEditCharacterProfiles(nextProfiles);
      if (persist) {
        saveCharacterProfilesSnapshot(nextProfiles);
      }
    },
    [saveCharacterProfilesSnapshot, setEditCharacterProfiles],
  );

  const saveEditorSection = async () => {
    const projectId = viewingScenario?.id;
    const fromGuide = creatorMode && selectedCreatorSectionId === "guide";
    try {
      if (!persistScenarioSnapshot(buildEditedScenario(), { throwOnError: true })) return false;
      await waitForLocalScenarioLibrarySave();
    } catch (error) {
      if (fromGuide && currentEditorSnapshotRef.current?.id === projectId && !isLocalScenarioLibraryConflictError(error)) {
        setCreatorWizardMessage("");
        setCreatorWizardError("本地世界卡未确认保存。请保留当前页面，重试或另存工程副本。");
      }
      return false;
    }
    if (fromGuide && currentEditorSnapshotRef.current?.id === projectId) {
      setCreatorWizardError("");
      setCreatorWizardMessage(
        "当前编辑内容已保存。已有地点、连接、图片、人物和互动结果都会保留。",
      );
    }
    return true;
  };

  const saveCreativeBriefSnapshot = React.useCallback(
    (
      wish: string,
      planText: string,
      revisionInstruction: string,
      gameplayLoops = editGameplayLoops,
      selectedGameplayLoopId = editSelectedGameplayLoopId,
      regionCount = editRegionCount,
      characterCount = editCharacterCount,
      characterRoster = editCharacterRoster,
      characterCountReason = viewingScenario?.creativeBrief?.characterCountReason,
      regionLocationCountRange = {
        min: editRegionLocationCountMin,
        max: editRegionLocationCountMax,
      },
      characterCountManual = viewingScenario?.creativeBrief?.characterCountManual,
    ) => {
      if (!viewingScenario) return null;
      const currentSnapshot = buildEditedScenario();
      const latestSavedScenario = getLatestSavedScenario();
      const creativeBrief = normalizeCreativeBrief(
        wish,
        planText,
        revisionInstruction,
        gameplayLoops,
        selectedGameplayLoopId,
        currentSnapshot?.mapRegions?.length || regionCount,
        characterCount,
        characterRoster,
        {
          ...viewingScenario.creativeBrief,
          characterCountManual,
          regionCountTarget,
          regionLocationCountMin: regionLocationCountRange.min,
          regionLocationCountMax: regionLocationCountRange.max,
          sceneConceptPrompt: editSceneConceptPrompt,
          characterConceptPrompt: editCharacterConceptPrompt,
          characterDesignInstruction: latestCharacterDesignInstructionRef.current,
          characterReferenceResearchGuide: latestCharacterReferenceResearchGuideRef.current,
          allowWebSearch: creatorWebSearchEnabled,
        worldSourceMode: editWorldSourceMode,
        worldSourceName: editWorldSourceName,
        worldSpaceStructure: editWorldSpaceStructure,
        worldCharacterStructure: editWorldCharacterStructure,
        creatorSession: creatorConversationRef.current,
      },
      );
      if (creativeBrief) creativeBrief.characterCountReason = characterCountReason;
      const scenarioSnapshot = prepareScenarioForPlayOrSave({
        ...(latestSavedScenario || viewingScenario),
        ...(currentSnapshot || {}),
        mapRegions: latestMapRegionsRef.current.length
          ? latestMapRegionsRef.current
          : currentSnapshot?.mapRegions,
        characterProfiles: latestCharacterProfilesRef.current.length
          ? latestCharacterProfilesRef.current
          : currentSnapshot?.characterProfiles,
        creativeBrief: creativeBrief
          ? {
              ...creativeBrief,
              updatedAt: Date.now(),
            }
          : undefined,
      });
      saveScenarioSnapshot(scenarioSnapshot);
      setViewingScenario(scenarioSnapshot);
      return scenarioSnapshot;
    },
    [
      buildEditedScenario,
      editCharacterConceptPrompt,
      characterDesignInstruction,
      characterReferenceResearchGuide,
      editWorldSourceMode,
      editWorldSourceName,
      editWorldSpaceStructure,
      editWorldCharacterStructure,
      editGameplayLoops,
      editSceneConceptPrompt,
      editSelectedGameplayLoopId,
      editRegionCount,
      regionCountTarget,
      editRegionLocationCountMax,
      editRegionLocationCountMin,
      editCharacterCount,
      editCharacterRoster,
      getLatestSavedScenario,
      saveScenarioSnapshot,
      setViewingScenario,
      viewingScenario,
    ],
  );

  const persistCreatorConversation = React.useCallback(
    (nextSession: ScenarioCreatorSession) => {
      creatorConversationRef.current = nextSession;
      setCreatorSession(nextSession);
      const snapshot = mergeCreatorSessionIntoScenario(
        getLatestSavedScenario(),
        currentEditorSnapshotRef.current || buildEditedScenario(),
        nextSession,
        editRegionCount,
      );
      persistScenarioSnapshot(snapshot, { updateViewing: false });
    },
    [
      buildEditedScenario,
      editRegionCount,
      getLatestSavedScenario,
      persistScenarioSnapshot,
    ],
  );

  const appendCreatorConversation = React.useCallback(
    (
      role: "user" | "assistant",
      content: string,
      kind: "chat" | "action" | "result" = "chat",
    ) => {
      const message = createSharedContextMessage(role, content, {
        step: creatorGuideStep,
        kind,
      });
      const nextSession = appendCreatorSessionMessage(
        creatorConversationRef.current,
        message,
      );
      persistCreatorConversation(nextSession);
      return nextSession;
    },
    [creatorGuideStep, persistCreatorConversation],
  );

  const ensureCreatorConversationBudget = React.useCallback(async () => {
    const current = creatorConversationRef.current;
    const plan = planContextCompaction("creator", current, settings);
    if (!plan) return current;
    setCreatorContextStatus("较早的创作对话正在整理，最近内容会保留原文。");
    try {
      const result = await compactSharedContext({
        profile: "creator",
        session: current,
        settings,
      });
      const nextSession = normalizeCreatorSession(result.session);
      persistCreatorConversation(nextSession);
      setCreatorContextStatus(
        result.compacted
          ? `已整理 ${result.compactedMessageCount || plan.messagesToCompact.length} 条较早对话。`
          : "当前对话还不需要整理。",
      );
      return nextSession;
    } catch (error) {
      setCreatorContextStatus((error as Error).message || "旧对话暂时没有整理，当前内容仍已保留。");
      return current;
    }
  }, [persistCreatorConversation, settings]);

  const changeRegionCount = React.useCallback(
    (regionCount: number) => {
      setEditRegionCount(regionCount);
      saveCreativeBriefSnapshot(
        editCreativeWish,
        editCreativePlanText,
        editCreativeRevision,
        editGameplayLoops,
        editSelectedGameplayLoopId,
        regionCount,
      );
    },
    [
      editCreativePlanText,
      editCreativeRevision,
      editCreativeWish,
      editGameplayLoops,
      editSelectedGameplayLoopId,
      saveCreativeBriefSnapshot,
      setEditRegionCount,
    ],
  );

  const changeRegionCountTarget = (draft: string) => {
    setRegionCountTargetDraft(draft);
    let target: number | null;
    try {
      target = getCreatorRegionCountTarget({ regionCountTarget: draft });
    } catch {
      return;
    }
    const snapshot = buildEditedScenario();
    if (!snapshot) return;
    saveScenarioSnapshot({
      ...snapshot,
      creativeBrief: { ...snapshot.creativeBrief, regionCountTarget: target },
    });
    setMapBlueprintError("");
  };

  const changeWorldDesignTarget = (target: CreatorWorldDesignTarget) => {
    if (!creatorWorldDesignTargets.some(item => item.value === target) || worldDesignRunRef.current) return;
    const snapshot = buildEditedScenario();
    if (!snapshot) return;
    const saved = { ...snapshot, creativeBrief: { ...snapshot.creativeBrief, worldDesignTarget: target } };
    currentEditorSnapshotRef.current = saved;
    saveScenarioSnapshot(saved);
    setViewingScenario(saved);
    setCreativePlanMessage("");
    setMapBlueprintMessage("");
  };

  const changeRegionLocationCountRange = React.useCallback(
    (minValue: number, maxValue: number) => {
      const nextRange = normalizeCreatorRegionLocationCountRange(minValue, maxValue);
      setEditRegionLocationCountMin(nextRange.min);
      setEditRegionLocationCountMax(nextRange.max);
      saveCreativeBriefSnapshot(
        editCreativeWish,
        editCreativePlanText,
        editCreativeRevision,
        editGameplayLoops,
        editSelectedGameplayLoopId,
        editRegionCount,
        editCharacterCount,
        editCharacterRoster,
        viewingScenario?.creativeBrief?.characterCountReason,
        nextRange,
      );
    },
    [
      editCharacterCount,
      editCharacterRoster,
      editCreativePlanText,
      editCreativeRevision,
      editCreativeWish,
      editGameplayLoops,
      editRegionCount,
      editSelectedGameplayLoopId,
      saveCreativeBriefSnapshot,
      viewingScenario?.creativeBrief?.characterCountReason,
    ],
  );

  const changeCharacterCount = React.useCallback(
    (characterCount: number) => {
      setEditCharacterCount(characterCount);
      saveCreativeBriefSnapshot(
        editCreativeWish,
        editCreativePlanText,
        editCreativeRevision,
        editGameplayLoops,
        editSelectedGameplayLoopId,
        editRegionCount,
        characterCount,
        editCharacterRoster,
        undefined,
        undefined,
        true,
      );
    },
    [
      editCharacterRoster,
      editCreativePlanText,
      editCreativeRevision,
      editCreativeWish,
      editGameplayLoops,
      editRegionCount,
      editSelectedGameplayLoopId,
      saveCreativeBriefSnapshot,
      setEditCharacterCount,
    ],
  );

  const changeCharacterCountTarget = (draft: string) => {
    setCharacterCountTargetDraft(draft);
    if (/^\d+$/.test(draft) && Number(draft) >= 1 && Number(draft) <= 99) {
      changeCharacterCount(Number(draft));
    }
  };

  const changeCreatorScalePreset = (regionCount: number, characterCount: number) => {
    if (creatorAnyAiBusy || ![regionCount, characterCount].every(value => Number.isInteger(value) && value >= 1 && value <= 99)) return;
    const snapshot = buildEditedScenario();
    if (!snapshot) return;
    setRegionCountTargetDraft(String(regionCount));
    setCharacterCountTargetDraft(String(characterCount));
    setEditCharacterCount(characterCount);
    // Commit both controls together: their individual handlers save separate snapshots.
    saveScenarioSnapshot({ ...snapshot, creativeBrief: { ...snapshot.creativeBrief,
      regionCountTarget: regionCount, characterCount, characterCountManual: true,
    } });
    setMapBlueprintError("");
  };

  const mergeCharacterProfileAssets = React.useCallback(
    (nextProfiles: ScenarioCharacterProfile[] | undefined) => {
      if (!Array.isArray(nextProfiles) || nextProfiles.length === 0) return undefined;
      const currentById = new globalThis.Map(
        editCharacterProfiles.map((profile) => [profile.id, profile]),
      );
      const currentByName = new globalThis.Map(
        editCharacterProfiles
          .filter((profile) => profile.name)
          .map((profile) => [profile.name.trim().toLowerCase(), profile]),
      );
      return nextProfiles.map((profile) => {
        const existing =
          currentById.get(profile.id) ||
          currentByName.get(String(profile.name || "").trim().toLowerCase());
        if (!existing) return profile;
        return {
          ...profile,
          designReferenceImages:
            existing.designReferenceImages || profile.designReferenceImages || [],
          referenceImages: existing.referenceImages || profile.referenceImages || [],
          portraitVariants: existing.portraitVariants || profile.portraitVariants || [],
        };
      });
    },
    [editCharacterProfiles],
  );

  const applyCreativePlanToEditor = React.useCallback(
    (
      result:
        | Awaited<ReturnType<typeof applyCreativeWorldPlan>>
        | Awaited<ReturnType<typeof generateCreativeWorldPlan>>,
      options: {
        baseScenario?: Scenario;
        wish?: string;
        planText?: string;
        revision?: string;
        regionCount?: number;
        characterCount?: number;
        gameplayLoops?: ScenarioGameplayLoop[];
        selectedGameplayLoopId?: string;
      } = {},
    ) => {
      const baseScenario = options.baseScenario || viewingScenario;
      const nextPlanText = result.planText || options.planText || editCreativePlanText;
      const nextTitle = result.title || editTitle;
      const nextSourceMode = editWorldSourceMode === "unspecified"
        ? result.worldSourceMode || editWorldSourceMode : editWorldSourceMode;
      const nextSourceName = nextSourceMode === "fanwork"
        ? editWorldSourceName.trim() || result.worldSourceName || "" : "";
      const nextDescription = result.description || editDesc;
      const nextPlayerIdentity = result.playerIdentity || editPlayerIdentity;
      const nextMainObjective = result.mainObjective || editMainObjective;
      const nextEconomyGuide = result.economyGuide ?? editEconomyGuide;
      const nextPrompt = result.systemPrompt || editPrompt;
      const nextImagePrompt = result.imagePrompt || editImagePrompt;
      const nextLocationDesignGuide =
        result.locationDesignGuide || editLocationDesignGuide;
      const nextCharacterArtGuide =
        result.characterArtGuide || editCharacterArtGuide;
      const nextWorldSpaceStructure =
        result.worldSpaceStructure || editWorldSpaceStructure;
      const nextWorldCharacterStructure =
        result.worldCharacterStructure || editWorldCharacterStructure;
      const nextSceneConceptPrompt =
        result.sceneConceptPrompt || baseScenario?.creativeBrief?.sceneConceptPrompt;
      const nextCharacterConceptPrompt =
        result.characterConceptPrompt || baseScenario?.creativeBrief?.characterConceptPrompt;
      const nextCharacterArtStyle =
        nextCharacterArtGuide.trim() || editCharacterArtStyleReferences.length > 0
          ? {
              prompt: nextCharacterArtGuide.trim() || undefined,
              referenceImages: editCharacterArtStyleReferences.slice(0, 12),
              updatedAt: Date.now(),
            }
          : undefined;
      // World-card confirmation only updates static world and character data.
      // Region and location structure belongs to the following map-planning step.
      const nextRegions = editMapRegions;
      const nextLocations = editPresetLocations;
      const locationFields = deriveScenarioLocationFieldsFromBlueprint(nextLocations, {
        startingLocation: editStartingLocation,
        seedLocations: normalizeSeedLocations(editSeedLocationsText),
      });
      const nextProfiles =
        mergeCharacterProfileAssets(result.characterProfiles) || editCharacterProfiles;
      const nextWorldState = normalizeWorldState(
        result.initialWorldState ||
          buildInitialWorldState(
            editInitialInventoryText,
            editInitialQuestsText,
            editInitialCluesText,
            editCurrencyName,
            editStartingMoney,
          ),
      );
      const nextOpeningFirstMomentEvent =
        result.openingFirstMomentEvent || editOpeningFirstMomentEvent;
      const creativeBrief = normalizeCreativeBrief(
        options.wish ?? editCreativeWish,
        nextPlanText,
        options.revision ?? editCreativeRevision,
        options.gameplayLoops ?? editGameplayLoops,
        options.selectedGameplayLoopId ?? editSelectedGameplayLoopId,
        options.regionCount ?? editRegionCount,
        options.characterCount ?? editCharacterCount,
        editCharacterRoster,
        baseScenario?.creativeBrief || viewingScenario?.creativeBrief,
        {
          worldSpaceStructure: nextWorldSpaceStructure,
          worldCharacterStructure: nextWorldCharacterStructure,
          sceneConceptPrompt: nextSceneConceptPrompt,
          characterConceptPrompt: nextCharacterConceptPrompt,
        },
      );
      const worldResearchCheckpoint = "worldResearchCheckpoint" in result
        ? result.worldResearchCheckpoint
        : undefined;
      if (creativeBrief && worldResearchCheckpoint) {
        creativeBrief.worldResearchCheckpoint = worldResearchCheckpoint;
      }

      setEditTitle(nextTitle);
      setEditWorldSourceMode(nextSourceMode);
      setEditWorldSourceName(nextSourceName);
      setEditCreativePlanText(nextPlanText);
      setEditDesc(nextDescription);
      setEditPlayerIdentity(nextPlayerIdentity);
      setEditMainObjective(nextMainObjective);
      setEditEconomyGuide(nextEconomyGuide);
      setEditPrompt(nextPrompt);
      setEditImagePrompt(nextImagePrompt);
      setEditLocationDesignGuide(nextLocationDesignGuide);
      setEditCharacterArtGuide(nextCharacterArtGuide);
      setEditWorldSpaceStructure(nextWorldSpaceStructure);
      setEditWorldCharacterStructure(nextWorldCharacterStructure);
      setEditMapRegions(nextRegions);
      setEditPresetLocations(nextLocations);
      setEditStartingLocation(locationFields.startingLocation);
      setEditSeedLocationsText(locationFields.seedLocations.join("\n"));
      setEditCharacterProfiles(nextProfiles);
      if (result.statusPanel) setEditStatusPanel(result.statusPanel);
      if (result.equipmentSlots) setEditEquipmentSlots(normalizeScenarioEquipmentSlots(result.equipmentSlots));
      if (result.itemDefinitions) setEditItemDefinitions(result.itemDefinitions);
      setEditInitialInventoryText(formatInventoryEditorText(nextWorldState));
      setEditInitialQuestsText(formatQuestsEditorText(nextWorldState));
      setEditInitialCluesText(formatCluesEditorText(nextWorldState));
      setEditCurrencyName(nextWorldState.money.currencyName);
      setEditStartingMoney(nextWorldState.money.amount);
      setEditOpeningFirstMomentEvent(nextOpeningFirstMomentEvent);
      latestMapRegionsRef.current = nextRegions;
      latestCharacterProfilesRef.current = nextProfiles;

      if (!baseScenario) return null;
      const scenarioSnapshot = prepareScenarioForPlayOrSave({
        ...baseScenario,
        title: nextTitle,
        description: nextDescription,
        playerIdentity: nextPlayerIdentity,
        startingLocation: locationFields.startingLocation,
        seedLocations: locationFields.seedLocations,
        mapRegions: nextRegions,
        presetLocations: nextLocations,
        mainObjective: nextMainObjective,
        economyGuide: nextEconomyGuide,
        locationDesignGuide: nextLocationDesignGuide,
        systemPrompt: nextPrompt,
        coverImage: editImage,
        imagePrompt: nextImagePrompt,
        worldTimeOfDay: result.worldTimeOfDay || baseScenario.worldTimeOfDay,
        characterArtGuide: nextCharacterArtGuide,
        characterArtStyle: nextCharacterArtStyle,
        styleReferenceImages: normalizeStyleReferenceImages(editStyleReferenceImages),
        referenceImage: normalizeStyleReferenceImages(editStyleReferenceImages)[0] || "",
        characterRefImage: "",
        characterProfiles: nextProfiles,
        creativeBrief: creativeBrief
          ? {
              ...creativeBrief,
              worldSourceMode: nextSourceMode,
              worldSourceName: nextSourceName,
              updatedAt: Date.now(),
            }
          : undefined,
        paragraphCount: normalizeParagraphCount(editParagraphCount),
        imageCount: "1",
        imagePosition: SINGLE_IMAGE_POSITION,
        puzzleModeEnabled: false,
        customOpening: editOpening,
        openingSceneScript: normalizeOpeningSceneScript(editOpeningSceneScript),
        openingFirstMomentEvent: nextOpeningFirstMomentEvent,
        customRoundEnabled: false,
        customRound: editCustomRound,
        statusPanel: result.statusPanel || editStatusPanel,
        equipmentSlots: result.equipmentSlots || editEquipmentSlots,
        itemDefinitions: result.itemDefinitions || editItemDefinitions,
        initialWorldState: nextWorldState,
      } satisfies Scenario);
      saveScenarioSnapshot(scenarioSnapshot);
      currentEditorSnapshotRef.current = scenarioSnapshot;
      setViewingScenario(scenarioSnapshot);
      return scenarioSnapshot;
    },
    [
      editCharacterArtGuide,
      editWorldCharacterStructure,
      editWorldSpaceStructure,
      editCharacterProfiles,
      editCreativePlanText,
      editCreativeRevision,
      editCreativeWish,
      editRegionCount,
      editCharacterCount,
      editCharacterRoster,
      editGameplayLoops,
      editSelectedGameplayLoopId,
      editCustomRound,
      editDesc,
      editEquipmentSlots,
      editImage,
      editImagePrompt,
      editInitialCluesText,
      editInitialInventoryText,
      editInitialQuestsText,
      editItemDefinitions,
      editLocationDesignGuide,
      editMainObjective,
      editMapRegions,
      editOpening,
      editOpeningSceneScript,
      editOpeningFirstMomentEvent,
      editParagraphCount,
      editPlayerIdentity,
      editPresetLocations,
      editPrompt,
      editSeedLocationsText,
      editStartingLocation,
      editStatusPanel,
      editStartingMoney,
      editStyleReferenceImages,
      editTitle,
      editWorldSourceMode,
      editWorldSourceName,
      mapBlueprintBrief,
      mergeCharacterProfileAssets,
      saveScenarioSnapshot,
      setMapBlueprintBrief,
      setEditCharacterArtGuide,
      setEditWorldCharacterStructure,
      setEditWorldSpaceStructure,
      setEditCharacterProfiles,
      setEditCurrencyName,
      setEditDesc,
      setEditEquipmentSlots,
      setEditEconomyGuide,
      setEditImagePrompt,
      setEditInitialCluesText,
      setEditInitialInventoryText,
      setEditInitialQuestsText,
      setEditItemDefinitions,
      setEditLocationDesignGuide,
      setEditMainObjective,
      setEditMapRegions,
      setEditOpeningFirstMomentEvent,
      setEditPlayerIdentity,
      setEditPresetLocations,
      setEditPrompt,
      setEditSeedLocationsText,
      setEditStartingLocation,
      setEditStatusPanel,
      setEditStartingMoney,
      setEditTitle,
      setViewingScenario,
      viewingScenario,
    ],
  );

  const acceptGameplayLoopProposals = React.useCallback(
    (source: unknown, preferredId = editSelectedGameplayLoopId) => {
      const generated = normalizeScenarioGameplayLoops(source);
      const gameplayLoops = generated.length > 0 ? generated : editGameplayLoops;
      const selectedGameplayLoopId = normalizeSelectedGameplayLoopId(
        gameplayLoops,
        preferredId,
      );
      setEditGameplayLoops(gameplayLoops);
      setEditSelectedGameplayLoopId(selectedGameplayLoopId);
      return { gameplayLoops, selectedGameplayLoopId };
    },
    [
      editGameplayLoops,
      editSelectedGameplayLoopId,
      setEditGameplayLoops,
      setEditSelectedGameplayLoopId,
    ],
  );

  const handleGenerateCreativePlan = React.useCallback(async (wishOverride?: string, combined = false) => {
    const scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot || creativePlanStatus !== "idle") return false;
    const effectiveWish = wishOverride?.trim() || editCreativeWish;
    setCreativePlanError("");
    setCreativePlanMessage("正在核对世界资料，并在资料保存后生成世界蓝图；联网阶段可能需要几分钟...");
    setCreativePlanStatus("generating");
    try {
      const prefetched = combined ? await takePrefetchedOverview(scenarioSnapshot) : undefined;
      const result = prefetched?.planText?.trim() ? prefetched : await generateCreativeWorldPlan({
        scenario: scenarioSnapshot,
        settings,
        wish: effectiveWish,
        gameplayLoops: editGameplayLoops,
        selectedGameplayLoopId: editSelectedGameplayLoopId,
        recommendRegionCount: true,
      });
      const latest = currentEditorSnapshotRef.current;
      if (!latest || latest.id !== scenarioSnapshot.id
        || creatorRegionPlanInputKey(buildCreatorRegionPlanInput(latest)) !== creatorRegionPlanInputKey(buildCreatorRegionPlanInput(scenarioSnapshot))) {
        throw new Error("生成期间世界设定或工程已改变，本次结果未覆盖你的编辑。");
      }
      if (combined) {
        // A one-click rebuild must not replace an author's chosen art direction.
        result.imagePrompt = scenarioSnapshot.imagePrompt?.trim() || result.imagePrompt;
        result.locationDesignGuide = scenarioSnapshot.locationDesignGuide?.trim() || result.locationDesignGuide;
        result.characterArtGuide = scenarioSnapshot.characterArtStyle?.prompt?.trim()
          || scenarioSnapshot.characterArtGuide?.trim() || result.characterArtGuide;
      }
      const nextPlanText = result.planText || "";
      const nextRegionCount = normalizeCreatorWorldRegionCount(
        scenarioSnapshot.creativeBrief?.regionCountTarget ?? result.recommendedRegionCount,
        editRegionCount,
      );
      const nextCharacterCount = normalizeWorldCharacterCount(
        scenarioSnapshot.creativeBrief?.characterCountManual
          ? scenarioSnapshot.creativeBrief.characterCount
          : result.recommendedCharacterCount,
        nextRegionCount,
      );
      setEditRegionCount(nextRegionCount);
      setEditCharacterCount(nextCharacterCount);
      setCreativeRegionRecommendation(
        combined ? "" : [
          `AI 推荐 ${nextRegionCount} 个区域、${nextCharacterCount} 位有名人物。`,
          result.regionCountReason,
          result.characterCountReason,
        ].filter(Boolean).join(" "),
      );
      const nextGameplay = acceptGameplayLoopProposals(result.gameplayLoops);
      setEditCreativeWish(effectiveWish);
      setEditCreativePlanText(nextPlanText);
      const appliedScenario = applyCreativePlanToEditor(result, {
        baseScenario: scenarioSnapshot,
        wish: effectiveWish,
        planText: nextPlanText,
        revision: editCreativeRevision,
        regionCount: nextRegionCount,
        characterCount: nextCharacterCount,
        gameplayLoops: nextGameplay.gameplayLoops,
        selectedGameplayLoopId: nextGameplay.selectedGameplayLoopId,
      });
      if (!appliedScenario) {
        throw new Error("世界基础卡没有成功保存。");
      }
      setCreativePlanMessage(
        [
          combined ? "世界基础已保存。" : "世界基础已保存，区域数量以实际规划为准。",
          result.notes?.length ? result.notes.slice(0, 2).join("；") : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      if (nextPlanText.trim() && !combined) {
      setPendingCreatorAdvance({
        title: "世界基础卡已生成",
        message: "世界基础已保存。可在区域地图视图继续设计区域；人物数量在人物步骤确认。",
        nextStep: 1,
        nextLabel: "检查世界基础",
        });
      }
      return true;
    } catch (error) {
      const checkpoint = (error as Error & {
        worldResearchCheckpoint?: ScenarioCreativeBrief["worldResearchCheckpoint"];
      }).worldResearchCheckpoint;
      if (checkpoint) {
        const recoveryScenario = buildEditedScenario();
        if (recoveryScenario) {
          const savedRecoveryScenario = {
            ...recoveryScenario,
            creativeBrief: {
              ...recoveryScenario.creativeBrief,
              worldResearchCheckpoint: checkpoint,
            },
          } satisfies Scenario;
          saveScenarioSnapshot(savedRecoveryScenario);
          currentEditorSnapshotRef.current = savedRecoveryScenario;
          setViewingScenario(savedRecoveryScenario);
        }
      }
      worldDesignErrorRef.current = (error as Error).message || "世界卡设定生成失败。";
      setCreativePlanError(worldDesignErrorRef.current);
      return false;
    } finally {
      setCreativePlanStatus("idle");
    }
  }, [
    acceptGameplayLoopProposals,
    buildEditedScenario,
    creativePlanStatus,
    editGameplayLoops,
    editCreativeRevision,
    editCreativeWish,
    editCharacterRoster,
    editSelectedGameplayLoopId,
    saveCreativeBriefSnapshot,
    applyCreativePlanToEditor,
    setEditCreativeWish,
    setEditCreativePlanText,
    setEditRegionCount,
    setEditCharacterCount,
    settings,
  ]);

  const handleReviseCreativePlan = React.useCallback(async (
    revisionOverride?: string,
    rewriteOverview = false,
  ) => {
    const scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot || creativePlanStatus !== "idle") return false;
    setCreativePlanError("");
    setCreativePlanMessage("正在按你的要求重新整理世界设定...");
    setCreativePlanStatus("revising");
    try {
      const result = await reviseCreativeWorldPlan({
        scenario: scenarioSnapshot,
        settings,
        wish: editCreativeWish,
        planText: editCreativePlanText,
        revision: revisionOverride?.trim() || editCreativeRevision,
        gameplayLoops: editGameplayLoops,
        selectedGameplayLoopId: editSelectedGameplayLoopId,
        regionCount: editRegionCount,
        characterCount: editCharacterCount,
        rewriteOverview,
      });
      const nextPlanText = result.planText || editCreativePlanText;
      const nextGameplay = acceptGameplayLoopProposals(result.gameplayLoops);
      setEditCreativePlanText(nextPlanText);
      saveCreativeBriefSnapshot(
        editCreativeWish,
        nextPlanText,
        editCreativeRevision,
        nextGameplay.gameplayLoops,
        nextGameplay.selectedGameplayLoopId,
        editRegionCount,
        editCharacterCount,
        editCharacterRoster,
      );
      setCreativePlanMessage(
        [
          "世界设定已重新整理。",
          result.notes?.length ? result.notes.slice(0, 2).join("；") : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      return true;
    } catch (error) {
      setCreativePlanError((error as Error).message || "世界卡设定修改失败。");
      return false;
    } finally {
      setCreativePlanStatus("idle");
    }
  }, [
    acceptGameplayLoopProposals,
    buildEditedScenario,
    creativePlanStatus,
    editGameplayLoops,
    editCreativePlanText,
    editCreativeRevision,
    editCreativeWish,
    editRegionCount,
    editCharacterCount,
    editCharacterRoster,
    editSelectedGameplayLoopId,
    saveCreativeBriefSnapshot,
    setEditCreativePlanText,
    settings,
  ]);

  const handleApplyCreativePlan = React.useCallback(async (revisionOverride = "") => {
    const scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot || creativePlanStatus !== "idle") return false;
    setCreativePlanError("");
    setCreativePlanMessage("正在把世界概览登记到世界卡...");
    setCreativePlanStatus("applying");
    try {
      const result = await applyCreativeWorldPlan({
        scenario: scenarioSnapshot,
        settings,
        wish: editCreativeWish,
        planText: editCreativePlanText,
        revision: revisionOverride.trim() || undefined,
        gameplayLoops: editGameplayLoops,
        selectedGameplayLoopId: editSelectedGameplayLoopId,
        regionCount: editRegionCount,
        characterCount: editCharacterCount,
      });
      const appliedScenario = applyCreativePlanToEditor(result, {
        baseScenario: scenarioSnapshot,
        wish: editCreativeWish,
        planText: editCreativePlanText,
        revision: editCreativeRevision,
        gameplayLoops: editGameplayLoops,
        selectedGameplayLoopId: editSelectedGameplayLoopId,
      });
      if (!appliedScenario) throw new Error("没有可保存的世界概览。");
      setCreativePlanMessage(
        revisionOverride.trim()
          ? "世界基础已按要求更新。请检查未点名的内容是否保持不变。"
          : "文字企划已登记。画风与参考已保留，已有图片不会自动重画。",
      );
      return true;
    } catch (error) {
      setCreativePlanError((error as Error).message || "世界卡设定应用失败。");
      return false;
    } finally {
      setCreativePlanStatus("idle");
    }
  }, [
    buildEditedScenario,
    creativePlanStatus,
    applyCreativePlanToEditor,
    editGameplayLoops,
    editCreativePlanText,
    editCreativeWish,
    editRegionCount,
    editCharacterCount,
    editMapRegions.length,
    editCharacterRoster,
    editCreativeRevision,
    editSelectedGameplayLoopId,
    settings,
  ]);

  const saveProject = async (saveAs = false, closeAfter = false) => {
    if (regionCountInputError) {
      setCreatorWizardError(regionCountInputError);
      return;
    }
    const snapshot = currentEditorSnapshotRef.current;
    if (!snapshot) return;
    const result = await projectFile.save(snapshot, saveAs);
    if (result?.kind !== "saved" || latestViewingScenarioRef.current?.id !== snapshot.id) return;
    creatorSessionBaselineRef.current = copyCard(result.file.snapshot);
    // A generation or edit can finish while the picker/write is in progress.
    // Only close or checkpoint when the editor still matches what was actually written.
    if (!sameCreatorProject(currentEditorSnapshotRef.current, result.file.snapshot)) {
      setCreatorWizardMessage("工程文件已保存；保存期间新增的修改尚未写入，请再次保存。");
      return;
    }
    persistScenarioSnapshot(snapshot, { updateViewing: false });
    if (closeAfter) {
      setCreatorClosePromptOpen(false);
      clearCreatorRecordingSearchParams();
      setViewingScenario(null);
    }
  };

  const isPristineCreatorDraft = (scenario: Scenario | null) =>
    Boolean(
      scenario?.creativeBrief?.creatorDraft === true &&
        (!scenario.title.trim() || scenario.title.trim() === "未命名世界") &&
        !scenario.description?.trim() &&
        !scenario.playerIdentity?.trim() &&
        !scenario.systemPrompt?.trim() &&
        !scenario.coverImage &&
        !scenario.creativeBrief?.wish?.trim() &&
        !scenario.creativeBrief?.planText?.trim() &&
        !scenario.creativeBrief?.worldReport?.wish?.trim() &&
        !scenario.creativeBrief?.worldReport?.referenceImage &&
        !scenario.creativeBrief?.worldReport?.content &&
        !(scenario.mapRegions || []).length &&
        !(scenario.presetLocations || []).length &&
        !(scenario.characterProfiles || []).length &&
        !(scenario.openingScenes || []).length,
    );

  const closeCreatorWithoutSaving = React.useCallback(() => {
    if (projectFile.busy) return;
    clearCreatorRecordingSearchParams();
    const baseline = projectFile.file?.snapshot || creatorSessionBaselineRef.current;
    const scenarioId = baseline?.id || viewingScenario?.id;
    if (!scenarioId) {
      setViewingScenario(null);
      return;
    }

    const updated = isPristineCreatorDraft(baseline)
      ? latestScenariosRef.current.filter((scenario) => scenario.id !== scenarioId)
      : latestScenariosRef.current.map((scenario) =>
          scenario.id === scenarioId && baseline ? baseline : scenario,
        );
    latestScenariosRef.current = updated;
    setScenarios(updated);
    saveScenarios(updated, scenarioId);
    if (selectedScenarioId === scenarioId && isPristineCreatorDraft(baseline)) {
      setSelectedScenarioId(updated[0]?.id || "");
    }
    setCreatorClosePromptOpen(false);
    setViewingScenario(null);
  }, [
    saveScenarios,
    selectedScenarioId,
    setScenarios,
    setSelectedScenarioId,
    setViewingScenario,
    viewingScenario?.id,
    projectFile.busy,
    projectFile.file,
  ]);

  const requestCloseCreator = async () => {
    if (projectFile.busy) return;
    if (creatorInterviewActive && creatorInterviewRef.current) {
      if (interviewClosingRef.current) return;
      interviewClosingRef.current = true;
      const projectId = viewingScenario?.id;
      try {
        await creatorInterviewRef.current.flush();
        if (latestViewingScenarioRef.current?.id !== projectId) return;
        clearCreatorRecordingSearchParams();
        setCreatorClosePromptOpen(false);
        setViewingScenario(null);
      } catch { /* The interview displays the save failure and remains open. */ }
      finally { interviewClosingRef.current = false; }
      return;
    }
    if (reportRunRef.current || creatorBuildRunRef.current || worldDesignRunRef.current) {
      setCreatorBuildMessage("生成仍在进行，请等当前任务结束后关闭工程。");
      return;
    }
    if (!creatorMode) {
      clearCreatorRecordingSearchParams();
      setViewingScenario(null);
      return;
    }
    const baseline = creatorSessionBaselineRef.current;
    const current = currentEditorSnapshotRef.current || buildEditedScenario();
    const unchangedSinceOpen = Boolean(
      baseline && current && sameCreatorProject(current, baseline),
    );
    if ((!projectFile.dirty && projectFile.ready) || unchangedSinceOpen) {
      if (isPristineCreatorDraft(baseline)) {
        closeCreatorWithoutSaving();
      } else {
        clearCreatorRecordingSearchParams();
        setViewingScenario(null);
      }
      return;
    }
    setCreatorClosePromptOpen(true);
  };

  React.useEffect(() => {
    if (!creatorMode || !viewingScenario) return;
    const onSaveKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      if (creatorInterviewActive) void creatorInterviewRef.current?.save().catch(() => {});
      else void saveProject(event.shiftKey);
    };
    window.addEventListener("keydown", onSaveKey);
    return () => window.removeEventListener("keydown", onSaveKey);
  });

  const startGeneratedOpening = () => {
    const updatedScenario = buildEditedScenario();
    if (!updatedScenario) return;
    const playableScenario = applyOpeningStageBlueprintToScenario(updatedScenario);
    saveScenarioSnapshot(playableScenario);
    setSelectedScenarioId(playableScenario.id);
    handleAction("START_INITIAL_ROUND", true, playableScenario);
    setViewingScenario(null);
  };

  const startPresetOpening = (openingSceneId: string) => {
    const updatedScenario = buildEditedScenario();
    if (!updatedScenario) return;
    saveScenarioSnapshot(updatedScenario);
    setSelectedScenarioId(updatedScenario.id);
    startOpeningScene(updatedScenario, openingSceneId);
    setViewingScenario(null);
  };

  const startRecommendedOpening = () => {
    const recommendedOpening = openingScenes[0];
    if (!recommendedOpening) {
      startGeneratedOpening();
      return;
    }
    startPresetOpening(recommendedOpening.id);
  };

  const startCreatorScenePreview = (regionId?: string, locationId?: string) => {
    const updatedScenario = buildEditedScenario();
    if (!updatedScenario) return;
    const region = regionId
      ? (updatedScenario.mapRegions || []).find((item) => item.id === regionId)
      : null;
    const issues = regionId
      ? validateCreatorRegionPanoramaPreview(updatedScenario, regionId, locationId)
      : validateCreatorScenePreview(updatedScenario);
    if (issues.length) {
      setCreatorWizardError(
        `还不能检查${region?.name ? `“${region.name}”` : "空场景"}：${issues.slice(0, 4).join("；")}`,
      );
      return;
    }
    const recommendedOpening = (updatedScenario.openingScenes || []).find(
      (openingScene) =>
        !isAutoOpeningScene(openingScene) &&
        (!regionId || [openingScene.scene, ...(openingScene.scenes || [])].some(
          (scene) => scene.state?.flags?.presetRegionId === regionId
            && (!locationId || scene.state?.flags?.presetLocationId === locationId),
        )),
    );
    if (!recommendedOpening) {
      setCreatorWizardError(
        region?.name
          ? `“${region.name}”还没有可以进入的空场景。`
          : "还没有可以进入的空场景开局。",
      );
      return;
    }
    saveScenarioSnapshot(updatedScenario);
    rememberTabView(creatorPreviewResumeKey(updatedScenario.id), "3");
    if (regionId) rememberTabView(creatorPreviewPlaceKey(updatedScenario.id),
      JSON.stringify({ regionId, locationId: locationId || "", at: Date.now() }));
    clearCreatorRecordingSearchParams();
    setCreatorScenePreviewSearchParam(true);
    setSelectedScenarioId(updatedScenario.id);
    const selectedScene = locationId || regionId
      ? [recommendedOpening.scene, ...(recommendedOpening.scenes || [])].find(
          scene => locationId
            ? scene.state?.flags?.presetLocationId === locationId
            : scene.state?.flags?.presetRegionId === regionId)
      : null;
    const previewScenario = selectedScene ? {
      ...updatedScenario,
      openingScenes: (updatedScenario.openingScenes || []).map(opening =>
        opening.id === recommendedOpening.id ? { ...opening, scene: selectedScene,
          scenes: [opening.scene, ...(opening.scenes || [])].filter(scene => scene.id !== selectedScene.id),
        } : opening),
    } : updatedScenario;
    startOpeningScene(previewScenario, recommendedOpening.id);
    setViewingScenario(null);
  };

  const startCreatorInteractionPreview = (locationId: string) => {
    const updatedScenario = buildEditedScenario();
    if (!updatedScenario) return;
    const requiredStates = buildCreatorCharacterStatesByLocationId(
      updatedScenario,
      updatedScenario.presetLocations || [],
    )[locationId] || [];
    const matches = (updatedScenario.openingScenes || []).flatMap((opening) =>
      [opening.scene, ...(opening.scenes || [])].flatMap((scene) => {
        if (String(scene.state?.flags?.presetLocationId || "").trim() !== locationId) return [];
        return getCreatorCharacterStateCoverage(scene, requiredStates).patches.length > 0
          ? [{ opening, scene }]
          : [];
      }),
    );
    const match = matches.at(-1);
    if (!match) {
      setCreatorWizardError("这个场景还没有可检查的人物贴片。");
      return;
    }
    const previewHotspots = (match.scene.hotspots || []).map((hotspot) =>
      hotspot.type === "visual_patch" && hotspot.characterStatePackageId
        ? { ...hotspot, patchVisible: true, creatorPatchVisibleOverride: true }
        : hotspot,
    );
    const previewWorldCharacters = { ...(match.opening.worldCharacters || {}) };
    for (const hotspot of previewHotspots) {
      if (hotspot.type !== "visual_patch" || !hotspot.characterStatePackageId) continue;
      const characterEntry = findWorldCharacterEntryForHotspot(hotspot, previewWorldCharacters);
      if (!characterEntry?.[1]) continue;
      const [characterId, character] = characterEntry;
      previewWorldCharacters[characterId] = {
        ...character,
        currentSceneId: match.scene.id,
        currentLocationKey: match.scene.locationKey,
        presence: "present",
        currentStateId: hotspot.characterStateId || character.currentStateId,
        currentStateLabel: hotspot.label || character.currentStateLabel,
        movement: null,
        updatedAt: Date.now(),
      };
    }
    const packageScenes = [match.opening.scene, ...(match.opening.scenes || [])];
    const previewOpening = {
      ...match.opening,
      scene: { ...match.scene, hotspots: previewHotspots, createdAt: Date.now() },
      scenes: packageScenes.filter((scene) => scene.id !== match.scene.id),
      worldCharacters: previewWorldCharacters,
    };
    const previewScenario = {
      ...updatedScenario,
      openingScenes: (updatedScenario.openingScenes || []).map((opening) =>
        opening.id === match.opening.id ? previewOpening : opening,
      ),
    };
    saveScenarioSnapshot(updatedScenario);
    rememberTabView(creatorPreviewResumeKey(updatedScenario.id), "5");
    clearCreatorRecordingSearchParams();
    setCreatorScenePreviewSearchParam(true);
    setSelectedScenarioId(updatedScenario.id);
    startOpeningScene(previewScenario, previewOpening.id);
    setViewingScenario(null);
  };

  const startPlayModeFromStudio = () => {
    const updatedScenario = buildEditedScenario() || viewingScenario;
    if (!updatedScenario) return;
    const saved = persistScenarioSnapshot(updatedScenario, { startPlay: true }) || updatedScenario;
    const opening =
      (saved.openingScenes || []).find(
        (item) => !isAutoOpeningScene(item) && Boolean(item?.scene),
      ) || saved.openingScenes?.[0];
    if (!opening) {
      setCreatorWizardError("还没有画好的可游玩场景，请先画完至少一个区域。");
      return;
    }
    clearCreatorRecordingSearchParams();
    rememberTabView("worldCreationMode", null);
    setCreatorScenePreviewSearchParam(false);
    setSelectedScenarioId(saved.id);
    startOpeningScene(saved, opening.id);
    setViewingScenario(null);
  };

  const handleOpeningWorldProgress = React.useCallback(
    (progress: OpeningWorldPackageProgress) => {
      const suffix =
        progress.total > 0
          ? `（${Math.min(progress.completed, progress.total)}/${progress.total}）`
          : "";
      setOpeningWorldGenerationMessage(`${progress.message}${suffix}`);
    },
    [],
  );

  const persistBackgroundScenario = React.useCallback((nextScenario: Scenario): Scenario => {
    if (editingProjectIdRef.current === nextScenario.id) throw new Error("原工程已重新打开，未覆盖当前编辑。");
    const prepared = prepareScenarioForPlayOrSave(nextScenario);
    const sourceScenarios = latestScenariosRef.current;
    if (!sourceScenarios.some(item => item.id === prepared.id)) throw new Error("原工程已移除，未写入后台素材。");
    const updatedList = sourceScenarios.map((item) => (item.id === prepared.id ? prepared : item));
    latestScenariosRef.current = updatedList;
    setScenarios(updatedList);
    saveScenarios(updatedList, prepared.id);
    return prepared;
  }, [editingProjectIdRef, latestScenariosRef, saveScenarios, setScenarios]);

  const generateOpeningWorld = React.useCallback(async (
    scope: "recommended" | "all" = "recommended",
    regionId?: string | null,
    options: {
      throwOnError?: boolean;
      bypassBusyGuard?: boolean;
      mirrorProgressToCreatorWizard?: boolean;
      useCreatorMapAsSourceOfTruth?: boolean;
      scenarioOverride?: Scenario;
      locationImagePromptOverrides?: Record<string, string>;
      sceneOnly?: boolean;
      generateIllustratedMap?: boolean;
      reuseExistingSceneImages?: boolean;
      reuseExistingIllustratedMaps?: boolean;
      markCreatorReady?: boolean;
      regionIds?: string[];
      onWarnings?: (warnings: string[]) => void;
      /** RULES G39: map tiles drawn by the studio's background task are not an edit to this pass. */
      ignoreBackgroundMapTiles?: boolean;
    } = {},
  ) => {
    const updatedScenario = options.scenarioOverride || buildEditedScenario();
    if (!updatedScenario) {
      const message = "没有可保存的世界卡快照，无法生成开局世界包。";
      setOpeningWorldGenerationError(message);
      if (options.throwOnError) {
        throw new Error(message);
      }
      return null;
    }
    if (isGeneratingOpeningWorldPackage && !options.bypassBusyGuard) {
      const message = "开局世界包已经在生成中，请等待当前任务结束。";
      setOpeningWorldGenerationError(message);
      if (options.throwOnError) {
        throw new Error(message);
      }
      return null;
    }
    const targetRegionIds = Array.from(new Set(
      (options.regionIds?.length ? options.regionIds : regionId ? [regionId] : [])
        .filter(Boolean),
    ));
    const regionName = targetRegionIds
      .map((targetRegionId) => editMapRegions.find((region) => region.id === targetRegionId)?.name)
      .filter(Boolean)
      .join("、");
    setOpeningWorldGenerationError("");
    setOpeningWorldGenerationMessage(
      targetRegionIds.length
        ? `准备生成“${regionName}”区域地点...`
        : scope === "all"
          ? "准备生成全部地图地点..."
          : "准备生成建议开局包...",
    );
    setIsGeneratingOpeningWorldPackage(true);
    setStudioReadyPreviewScene(null);
    try {
      const startingEditor = options.sceneOnly ? updatedScenario : currentEditorSnapshotRef.current || updatedScenario;
      const savedProject = () => latestScenariosRef.current.find(item => item.id === updatedScenario.id);
      let expectedEditor = startingEditor;
      let expectedSaved = savedProject();
      // Preview closes the editor. Compare against the actual project in the library
      // then, never against another world's editor or a stale captured list.
      const drawingTarget = () => {
        const viewing = latestViewingScenarioRef.current;
        const stored = savedProject();
        if (viewing && viewing.id !== updatedScenario.id) return null;
        if (expectedSaved && (!stored || !sameDrawingSnapshot(expectedSaved, stored, options.ignoreBackgroundMapTiles))) return null;
        if (!viewing) return expectedSaved ? stored : null;
        const current = currentEditorSnapshotRef.current;
        return current && current.id === updatedScenario.id && sameDrawingSnapshot(expectedEditor, current, options.ignoreBackgroundMapTiles)
          ? current : null;
      };
      if (options.sceneOnly && !drawingTarget()) {
        throw new Error("工程已有新修改或已切换，未发起本次绘制。");
      }
      const {
        imagesByLocationId: existingSceneImagesByLocationId,
        navigationPlacementsByLocationId: existingNavigationPlacementsByLocationId,
      } = collectCreatorReusableSceneAssets(updatedScenario, options.reuseExistingSceneImages !== false);
      const incrementalImagesByLocationId: Record<string, SceneImageVariant> = {
        ...existingSceneImagesByLocationId,
      };
      const incrementalPlacementsByLocationId: Record<string, OpeningHotspotPlacement[]> = {
        ...existingNavigationPlacementsByLocationId,
      };
      const preferredStartLocationId =
        (updatedScenario.presetLocations || []).find((loc) => loc.name === updatedScenario.startingLocation)?.id ||
        (updatedScenario.presetLocations || []).find((loc) => loc.role === "start")?.id;
      const result = await generateOpeningWorldPackage({
        scenario: options.useCreatorMapAsSourceOfTruth
          ? updatedScenario
          : applyOpeningStageBlueprintToScenario(updatedScenario),
        settings,
        creatorImageMode: "panorama",
        scope,
        regionId,
        regionIds: options.regionIds,
        requireSingleConnectedComponent:
          options.useCreatorMapAsSourceOfTruth && !options.regionIds?.length,
        allowPartialConnectedCommit:
          options.sceneOnly === true && options.useCreatorMapAsSourceOfTruth === true,
        generateIllustratedMap: options.generateIllustratedMap ?? Boolean(regionId),
        reuseExistingIllustratedMaps: options.reuseExistingIllustratedMaps,
        skipAutomaticStatePackages: options.sceneOnly === true,
        requiredCharacterStatesByLocationId: options.sceneOnly ? {} : undefined,
        locationImagePromptOverrides: options.locationImagePromptOverrides,
        initialSceneImagesByLocationId: existingSceneImagesByLocationId,
        prepareInitialSceneImages: options.sceneOnly
          ? ({ drafts, activeScenario, gameSeed }) => prepareCreatorSceneImages({
              drafts,
              activeScenario,
              settings,
              gameSeed,
              creatorImageMode: "panorama",
              initialImagesByLocationId: existingSceneImagesByLocationId,
              initialNavigationPlacementsByLocationId: existingNavigationPlacementsByLocationId,
              allowDisconnected: Boolean(options.regionIds?.length),
              onScenePlayableReady: (locationId, readyImage, readyPlacements) => {
                incrementalImagesByLocationId[locationId] = readyImage;
                incrementalPlacementsByLocationId[locationId] = readyPlacements;
                const loc = drafts.find((d) => d.location.id === locationId)?.location;
                if (loc?.name) {
                  const readyMsg = `「${loc.name}」全景与出口已就绪`;
                  setCreatorWizardMessage(readyMsg);
                  setOpeningWorldGenerationMessage(readyMsg);
                }
                const baseSnapshot = drawingTarget();
                if (!baseSnapshot) return;
                const incremental = buildIncrementalCreatorOpeningScenario({
                  scenario: baseSnapshot,
                  drafts,
                  imagesByLocationId: incrementalImagesByLocationId,
                  placementsByLocationId: incrementalPlacementsByLocationId,
                  targetRegionIds,
                  preferredStartLocationId,
                });
                if (!incremental) return;
                const nextPartial: Scenario = {
                  ...incremental.scenario,
                  openingScenes: options.useCreatorMapAsSourceOfTruth
                    ? orderGeneratedRegionOpenings(
                        incremental.scenario.openingScenes || [],
                        incremental.scenario.mapRegions || [],
                      )
                    : incremental.scenario.openingScenes,
                };
                const savedPartial = latestViewingScenarioRef.current
                  ? persistScenarioSnapshot(nextPartial, { updateViewing: true })
                  : persistBackgroundScenario(nextPartial);
                if (!savedPartial) return;
                expectedEditor = savedPartial;
                expectedSaved = savedProject();
                const pickedReady =
                  (preferredStartLocationId && incremental.readyLocationIds.includes(preferredStartLocationId)
                    ? drafts.find((d) => d.location.id === preferredStartLocationId)?.location
                    : null) ||
                  loc ||
                  (incremental.primaryReadyLocation
                    ? {
                        id: incremental.primaryReadyLocation.id,
                        name: incremental.primaryReadyLocation.name,
                        regionId: incremental.primaryReadyLocation.regionId,
                      }
                    : null);
                if (pickedReady) {
                  setStudioReadyPreviewScene({
                    scenarioId: startingEditor.id,
                    regionId: pickedReady.regionId || "",
                    locationId: pickedReady.id,
                    locationName: pickedReady.name,
                    readyCount: incremental.readyLocationIds.length,
                    totalCount: drafts.length,
                  });
                }
              },
              onProgress: (message) => {
                setCreatorWizardMessage(message);
                setOpeningWorldGenerationMessage(message);
              },
            })
          : undefined,
        onProgress: (progress) => {
          handleOpeningWorldProgress(progress);
          if (options.mirrorProgressToCreatorWizard) {
            const suffix =
              progress.total > 0
                ? `（${Math.min(progress.completed, progress.total)}/${progress.total}）`
                : "";
            setCreatorWizardMessage(
              `正在生成正式可玩内容：地图场景处理中。${progress.message}${suffix}`,
            );
          }
        },
      });
      const stillViewingSameOnFinish = latestViewingScenarioRef.current?.id === updatedScenario.id;
      const latest = options.sceneOnly ? drawingTarget() : savedProject();
      if ((options.sceneOnly && !latest) || (!stillViewingSameOnFinish && latestViewingScenarioRef.current)) {
        throw new Error("生成期间工程已有新修改或已切换，本次素材未覆盖新版本，请保留当前内容后重试。");
      }
      const generated = options.sceneOnly && latest
        ? mergeDrawingProgress(result.scenario, latest, options.ignoreBackgroundMapTiles)
        : result.scenario;
      const latestStyleReferenceImages = normalizeStyleReferenceImages(
        stillViewingSameOnFinish && latestStyleReferenceImagesRef.current.length
          ? latestStyleReferenceImagesRef.current
          : generated.styleReferenceImages,
      );
      const scenarioWithLatestAssets = prepareScenarioForPlayOrSave({
        ...generated,
        creativeBrief: generated.creativeBrief
          ? {
              ...generated.creativeBrief,
              creatorWorkflowVersion: 2,
              creatorDraft: options.markCreatorReady === false ? true : false,
            }
          : {
              regionCount: editRegionCount,
              creatorWorkflowVersion: 2,
              creatorDraft: options.markCreatorReady === false ? true : false,
            },
        openingScenes: options.useCreatorMapAsSourceOfTruth
          ? orderGeneratedRegionOpenings(
              result.scenario.openingScenes || [],
              result.scenario.mapRegions || [],
            )
          : mergeOpeningSceneSnapshots(
              result.scenario.openingScenes,
              latest?.openingScenes,
              updatedScenario.openingScenes,
            ),
        mapRegions: stillViewingSameOnFinish && latestMapRegionsRef.current.length
          ? latestMapRegionsRef.current
          : result.scenario.mapRegions,
        characterProfiles: stillViewingSameOnFinish && latestCharacterProfilesRef.current.length
          ? latestCharacterProfilesRef.current
          : result.scenario.characterProfiles,
        styleReferenceImages: latestStyleReferenceImages,
        referenceImage: latestStyleReferenceImages[0] || result.scenario.referenceImage,
        coverImage: editImage || result.scenario.coverImage,
      });
      const saved = stillViewingSameOnFinish
        ? saveScenarioSnapshot(scenarioWithLatestAssets)
        : persistBackgroundScenario(scenarioWithLatestAssets);
      if (!saved) throw new Error("素材已生成，但工程快照未保存。");
      expectedEditor = saved;
      expectedSaved = savedProject();
      await waitForLocalScenarioLibrarySave();
      // A successful write can still finish after a newer edit or a map task.
      // Do not launch a second assembly on a stale snapshot.
      const committed = options.sceneOnly ? drawingTarget() : saved;
      if (!committed) throw new Error("保存期间工程已有新修改或已切换，已停止后续整理。");
      const warnings = [
        ...result.report.sceneImageFailures,
        ...result.report.statePackageFailures,
        ...result.report.illustratedMapFailures,
        ...result.report.hotspotPlacementFailures,
      ];
      setOpeningWorldGenerationError(warnings.join("；"));
      options.onWarnings?.(warnings);
      setOpeningWorldGenerationMessage(
        [
          `${
            targetRegionIds.length
              ? `已生成“${regionName}”区域`
              : scope === "all"
                ? "已生成全部地图地点"
                : "已生成建议开局包"
          }：${result.report.generatedSceneCount} 个场景、${result.report.hotspotCount} 个热点。`,
          `视觉入口识别 ${result.report.visualPlacementCount} 个，已建立 ${result.report.materializedConnectionCount} 条双向地图连接。`,
          result.report.fallbackHotspotCount > 0
            ? `${result.report.fallbackHotspotCount} 个热点使用地图方向兜底。`
            : "",
          targetRegionIds.length
            ? `人物贴片 ${result.report.generatedCharacterStateCount}/${result.report.requiredCharacterStateCount}，人物活动规则 ${result.report.scheduledCharacterCount}/${result.report.requiredScheduledCharacterCount}，区域地图 ${result.report.illustratedMapCount ? "已生成" : "待补"}。`
            : "",
          warnings.length > 0 ? `部分问题：${warnings.slice(0, 2).join("；")}` : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      return committed;
    } catch (error) {
      const message = (error as Error).message || "开局世界包生成失败。";
      setOpeningWorldGenerationError(
        message,
      );
      if (options.throwOnError) {
        throw new Error(message);
      }
    } finally {
      setIsGeneratingOpeningWorldPackage(false);
      setStudioReadyPreviewScene(null);
    }
    return null;
  }, [
    buildEditedScenario,
    editImage,
    editMapRegions,
    handleOpeningWorldProgress,
    isGeneratingOpeningWorldPackage,
    persistBackgroundScenario,
    persistScenarioSnapshot,
    saveScenarioSnapshot,
    settings,
  ]);

  const generateMapBlueprint = React.useCallback(async () => {
    const scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot || isGeneratingMapBlueprint) return;
    setMapBlueprintError("");
    setMapBlueprintMessage("正在让 AI 整理地图蓝图...");
    setIsGeneratingMapBlueprint(true);
    try {
      const result = await generateMapBlueprintDraft({
        scenario: scenarioSnapshot,
        settings,
        creatorBrief: mapBlueprintBrief,
        currentLocations: editPresetLocations,
        currentRegions: editMapRegions,
      });
      const rawRegions = deriveMapRegionsFromLocations(
        result.locations || [],
        normalizeMapRegions(result.regions || editMapRegions),
      );
      const rawLocations = ensureLocationRegionIds(
        normalizePresetLocationBlueprint(result.locations || []),
        rawRegions,
      );
      const nextSpaces = normalizeScenarioMapSpaces(result.mapSpaces);
      const placed = ensureIllustratedBlueprintPlacement(
        rawRegions,
        mergeRegeneratedCreatorLocations(editPresetLocations, rawLocations, rawRegions),
        nextSpaces,
      );
      const nextRegions = placed.regions;
      const nextLocations = placed.locations;
      const nextPortals = normalizeScenarioMapPortals(result.mapPortals, nextSpaces, nextLocations);
      if (nextLocations.length === 0) {
        throw new Error("AI 没有返回可用地点。");
      }
      setEditMapRegions(nextRegions);
      setEditPresetLocations(nextLocations);
      setEditMapSpaces(nextSpaces);
      setEditMapPortals(nextPortals);
      const locationFields = deriveScenarioLocationFieldsFromBlueprint(nextLocations, {
        startingLocation: editStartingLocation,
        seedLocations: normalizeSeedLocations(editSeedLocationsText),
      });
      setEditStartingLocation(locationFields.startingLocation);
      setEditSeedLocationsText(locationFields.seedLocations.join("\n"));
      if (viewingScenario) {
        const saved = prepareScenarioForPlayOrSave({
          ...scenarioSnapshot,
          mapRegions: nextRegions,
          presetLocations: nextLocations,
          mapSpaces: nextSpaces,
          mapPortals: nextPortals,
          startingLocation: locationFields.startingLocation,
          seedLocations: locationFields.seedLocations,
        });
        saveScenarioSnapshot(saved);
        setViewingScenario(saved);
      }
      setMapBlueprintMessage(
        [
          `已生成 ${nextRegions.length} 个区域、${nextLocations.length} 个地点。`,
          result.notes?.length ? result.notes.slice(0, 2).join("；") : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (error) {
      setMapBlueprintError((error as Error).message || "AI 地图蓝图生成失败。");
    } finally {
      setIsGeneratingMapBlueprint(false);
    }
  }, [
    buildEditedScenario,
    editMapRegions,
    editPresetLocations,
    editSeedLocationsText,
    editStartingLocation,
    isGeneratingMapBlueprint,
    mapBlueprintBrief,
    saveScenarioSnapshot,
    settings,
    setEditMapRegions,
    setEditPresetLocations,
    setEditSeedLocationsText,
    setEditStartingLocation,
    setViewingScenario,
    viewingScenario,
  ]);

  const finishWorldStructure = React.useCallback(async (snapshot: Scenario) => {
    const revision = (scenario: Scenario) => JSON.stringify([
      scenario.id, scenario.mapRegions, scenario.presetLocations, scenario.mapSpaces, scenario.mapPortals,
      scenario.systemPrompt, scenario.locationDesignGuide, scenario.creativeBrief?.wish,
      scenario.creativeBrief?.regionPlanInstruction,
      scenario.creativeBrief?.worldDesignSceneLinks,
    ]);
    const originalRevision = revision(snapshot);
    const current = () => {
      const latest = currentEditorSnapshotRef.current;
      if (!latest || revision(latest) !== originalRevision) throw new Error("连接生成期间地图或场景已修改，本轮结果未覆盖你的编辑。");
      return latest;
    };
    setRegionGenerationStage("connections");
    setIsGeneratingMapRegionPlan(true);
    setMapBlueprintError("");
    setMapBlueprintMessage("区域与场景已保存，正在分别连接各区域内部地点...");
    try {
      await waitForLocalScenarioLibrarySave();
      const topology = isProgramTopology(snapshot.creativeBrief?.connectionPlanningVersion)
        ? snapshot.creativeBrief.worldDesignTopology : undefined;
      if (isProgramTopology(snapshot.creativeBrief?.connectionPlanningVersion) && !topology) {
        throw new Error("固定场景结构尚未建立，不能用旧连接流程替代。");
      }
      if (topology) assertTopologyMatches(topology, snapshot.mapRegions || []);
      const result = topology ? {
        locations: completeTopologyLocations(topology, snapshot.presetLocations || []),
        mapSpaces: snapshot.mapSpaces, mapPortals: topology.mapPortals,
      } : await generateMapBlueprintDraft({
        scenario: snapshot, settings, creatorBrief: snapshot.creativeBrief?.regionPlanInstruction || "",
        connectionOnly: true, structureOnly: true,
        regionalScenePlanning: snapshot.creativeBrief?.worldDesign?.planningMode === "regional",
      });
      const latest = current();
      const locations = ensureSingleStartLocationForWizard(result.locations);
      const spaces = normalizeScenarioMapSpaces(result.mapSpaces || snapshot.mapSpaces);
      const portals = normalizeScenarioMapPortals(result.mapPortals, spaces, locations);
      const issues = validateCreatorLocationGraph(snapshot.mapRegions || [], locations, portals);
      if (issues.length) throw new Error(`场景连接未通过验收：${issues.slice(0,3).join("；")}`);
      const fields = deriveScenarioLocationFieldsFromBlueprint(locations, snapshot);
      const saved = prepareScenarioForPlayOrSave({
        ...latest, presetLocations: locations, mapSpaces: spaces, mapPortals: portals, ...fields,
        creativeBrief: { ...latest.creativeBrief, worldDesignConnectionDraft: undefined,
          worldDesignSceneLinks: collectCreatorRegionalSceneLinks(locations, portals),
          worldDesign: { ...latest.creativeBrief?.worldDesign, wish: latest.creativeBrief?.wish || "", phase: "complete", error: undefined } },
      });
      setEditPresetLocations(locations);
      setEditMapSpaces(spaces);
      setEditMapPortals(portals);
      setEditStartingLocation(fields.startingLocation);
      setEditSeedLocationsText(fields.seedLocations.join("\n"));
      latestMapRegionsRef.current = saved.mapRegions || [];
      latestMapSpacesRef.current = spaces;
      latestMapPortalsRef.current = portals;
      saveScenarioSnapshot(saved);
      currentEditorSnapshotRef.current = saved;
      setViewingScenario(saved);
      await waitForLocalScenarioLibrarySave();
      setMapBlueprintMessage(`世界结构已完成：${saved.mapRegions?.length} 个区域、${locations.length} 个场景、${portals.length} 处跨空间入口。尚未生成美术。`);
      return true;
    } catch (error) {
      worldDesignErrorRef.current = (error as Error).message;
      try {
        const latest = current();
        const draft = (error as Error & { connectionDraft?: NonNullable<Scenario["creativeBrief"]>["worldDesignConnectionDraft"] }).connectionDraft;
        const saved = { ...latest, creativeBrief: { ...latest.creativeBrief,
          worldDesignConnectionDraft: draft || latest.creativeBrief?.worldDesignConnectionDraft,
          worldDesign: { ...latest.creativeBrief?.worldDesign, wish: latest.creativeBrief?.wish || "", phase: "connections" as const, error: worldDesignErrorRef.current } } };
        saveScenarioSnapshot(saved);
        currentEditorSnapshotRef.current = saved;
        setViewingScenario(saved);
      } catch { /* Edits during the request take precedence. */ }
      setMapBlueprintError(`${worldDesignErrorRef.current} 区域、场景和已完成的连接草稿已保留，可继续连接。`);
      return false;
    } finally {
      setIsGeneratingMapRegionPlan(false);
      setRegionGenerationStage(null);
    }
  }, [settings, saveScenarioSnapshot, setEditPresetLocations, setEditStartingLocation, setEditSeedLocationsText, setViewingScenario]);

  const finishRegionalSceneDesign = React.useCallback(async (snapshot: Scenario) => {
    const revision = (scenario: Scenario) => JSON.stringify([
      scenario.id, scenario.mapRegions, scenario.presetLocations, scenario.mapSpaces, scenario.mapPortals,
      scenario.systemPrompt, scenario.locationDesignGuide, scenario.creativeBrief?.wish,
      scenario.imagePrompt,
      scenario.creativeBrief?.regionPlanInstruction,
      scenario.creativeBrief?.worldDesignTopology,
    ]);
    let expectedRevision = revision(snapshot);
    const current = () => {
      const latest = currentEditorSnapshotRef.current;
      if (!latest || revision(latest) !== expectedRevision) {
        throw new Error("场景生成期间工程已有修改，本轮结果未覆盖你的编辑。");
      }
      return latest;
    };
    const save = (next: Scenario) => {
      const saved = prepareScenarioForPlayOrSave(next);
      expectedRevision = revision(saved);
      currentEditorSnapshotRef.current = saved;
      latestMapRegionsRef.current = saved.mapRegions || [];
      setEditMapRegions(saved.mapRegions || []);
      setEditPresetLocations(saved.presetLocations || []);
      setEditMapPortals(saved.mapPortals || []);
      latestMapPortalsRef.current = saved.mapPortals || [];
      setEditStartingLocation(saved.startingLocation || "");
      setEditSeedLocationsText((saved.seedLocations || []).join("\n"));
      saveScenarioSnapshot(saved);
      setViewingScenario(saved);
      return saved;
    };
    const regions = snapshot.mapRegions || [];
    const missing = regions.filter(region => !(snapshot.presetLocations || []).some(location => location.regionId === region.id));
    setRegionGenerationStage("locations");
    setIsGeneratingMapRegionPlan(true);
    setMapBlueprintError("");
    setMapBlueprintMessage(`正在分别设计 ${missing.length} 个区域的具体场景，已完成区域会逐个保存...`);
    try {
      await waitForLocalScenarioLibrarySave();
      let topology = isProgramTopology(snapshot.creativeBrief?.connectionPlanningVersion)
        ? snapshot.creativeBrief.worldDesignTopology : undefined;
      if (isProgramTopology(snapshot.creativeBrief?.connectionPlanningVersion)) {
        if (!topology) {
          if (snapshot.presetLocations?.length) throw new Error("已有场景不自动迁移到新实验，请从新世界开始。");
          topology = await prepareCreatorTopology(snapshot);
          snapshot = save({ ...current(), creativeBrief: { ...current().creativeBrief, worldDesignTopology: topology } });
          await waitForLocalScenarioLibrarySave();
        }
        assertTopologyMatches(topology, regions);
        for (const region of regions) {
          const savedCount = (snapshot.presetLocations || []).filter(place => place.regionId === region.id).length;
          if (savedCount && savedCount !== topology.locations.filter(place => place.regionId === region.id).length) {
            throw new Error(`${region.name}的已存场景与固定结构不一致，未重写你的编辑。`);
          }
        }
      }
      const batches = topology ? groupCreatorRegions(missing) : missing.map(region => [region]);
      setMapBlueprintMessage(`正在同时生成 ${batches.length} 批区域内容，共 ${missing.length} 个区域；完成后逐区保存...`);
      const results = await Promise.allSettled(batches.map(async batch => {
        const result = await expandMapRegionLocations({
          scenario: snapshot, settings, creatorBrief: snapshot.creativeBrief?.regionPlanInstruction || "",
          targetRegion: batch[0], ...(topology ? { targetRegions: batch } : {}),
          currentRegions: regions, currentLocations: snapshot.presetLocations || [],
          automaticSceneCount: true, allowWebSearch: creatorWebSearchEnabled, parallelTransport: true,
        });
        const rows = topology ? result.regionalResults
          : [{ regionId: batch[0].id, locations: result.locations || [], notes: result.notes || [], error: undefined }];
        if (!rows || rows.length !== batch.length || new Set(rows.map(row => row.regionId)).size !== batch.length
          || rows.some(row => !batch.some(region => region.id === row.regionId))) {
          throw new Error("联合生成返回的区域不完整或重复，本批结果未写入。");
        }
        const failures: string[] = [];
        for (const row of rows) {
          const region = batch.find(region => region.id === row.regionId)!;
          if (row.error) { failures.push(`${region.name}：${row.error}`); continue; }
          const latest = current();
          const merged = topology ? mergeTopologyRegion(topology, latest.presetLocations || [], row.locations || [], region.id)
            : mergeCreatorRegionalScenes(
              latest.presetLocations || [], row.locations || [], region.id,
              Boolean(snapshot.creativeBrief?.jointPlanningDraft?.result),
            );
          if (merged.length > MAX_PRESET_LOCATIONS) throw new Error("工程场景总数超过安全上限，未裁切或保存本区结果。");
          // Completion order must not choose the world's first region or start.
          const locations = normalizePresetLocationBlueprint(merged.sort((a, b) =>
            regions.findIndex(item => item.id === a.regionId) - regions.findIndex(item => item.id === b.regionId)));
          save({
            ...latest, presetLocations: locations,
            mapRegions: (latest.mapRegions || []).map(item => item.id === region.id
              ? { ...item, plannedLocationCount: locations.filter(location => location.regionId === region.id).length } : item),
            ...deriveScenarioLocationFieldsFromBlueprint(locations, latest),
            creativeBrief: { ...latest.creativeBrief,
              regionPlanReview: mergeCreatorRegionalPlanningNotes(
                latest.creativeBrief?.regionPlanReview, region.id, row.notes || []) },
          });
          await waitForLocalScenarioLibrarySave();
          const savedLocations = current().presetLocations || [];
          const completed = regions.filter(item => savedLocations.some(location => location.regionId === item.id)).length;
          setMapBlueprintMessage(`具体场景已保存 ${completed}/${regions.length} 个区域，共 ${savedLocations.length} 个场景。`);
        }
        if (failures.length) throw new Error(failures.join("；"));
      }));
      const failures = results.flatMap((result, index) => result.status === "rejected"
        ? [{ regionName: batches[index].map(region => region.name).join("、"), message: result.reason instanceof Error ? result.reason.message : String(result.reason) }] : []);
      if (failures.length) throw new Error(describeCreatorRegionFailures(failures));
      const latest = current();
      const saved = save({ ...latest, ...(topology ? { mapPortals: topology.mapPortals } : {}), creativeBrief: { ...latest.creativeBrief,
        worldDesign: { ...latest.creativeBrief?.worldDesign, wish: latest.creativeBrief?.wish || "",
          planningMode: "regional", phase: "connections", error: undefined } } });
      await waitForLocalScenarioLibrarySave();
      const visualBriefsComplete = await completeCreatorVisualBriefs(saved);
      if (!visualBriefsComplete) {
        throw new Error("场景正文已保存，但作画说明尚未全部完成；连接尚未进入最终完成状态。");
      }
      const withVisualBriefs = currentEditorSnapshotRef.current;
      if (!withVisualBriefs) throw new Error("作画说明完成后没有找到当前工程快照。");
      expectedRevision = revision(withVisualBriefs);
      return await finishWorldStructure(withVisualBriefs);
    } catch (error) {
      worldDesignErrorRef.current = (error as Error).message;
      try {
        const latest = current();
        save({ ...latest, creativeBrief: { ...latest.creativeBrief,
          worldDesign: { ...latest.creativeBrief?.worldDesign, wish: latest.creativeBrief?.wish || "",
            planningMode: "regional", phase: "locations", error: worldDesignErrorRef.current } } });
      } catch { /* A concurrent edit owns the new revision. */ }
      setMapBlueprintError(`${worldDesignErrorRef.current} 已完成区域保持不变，继续时只补缺少场景的区域。`);
      return false;
    } finally {
      setIsGeneratingMapRegionPlan(false);
      setRegionGenerationStage(null);
    }
  }, [settings, saveScenarioSnapshot, setEditMapRegions, setEditPresetLocations,
     setEditStartingLocation, setEditSeedLocationsText, setViewingScenario, finishWorldStructure,
     completeCreatorVisualBriefs]);

  const generateRegionPlan = React.useCallback(async (scenarioOverride?: Scenario, restartCatalog = false, combined = false) => {
    if (regionCountPlanError) {
      setMapBlueprintError(regionCountPlanError);
      return false;
    }
    const scenarioSnapshot = scenarioOverride || buildEditedScenario();
    if (!scenarioSnapshot || isGeneratingMapRegionPlan) return;
    const startingInput = buildCreatorRegionPlanInput(scenarioSnapshot, mapBlueprintBrief);
    const startingKey = creatorRegionPlanInputKey(startingInput);
    const mapRevision = (scenario: Scenario) => JSON.stringify([
      scenario.mapRegions, scenario.mapSpaces, scenario.presetLocations, scenario.mapPortals,
    ]);
    const startingMapRevision = mapRevision(scenarioSnapshot);
    let requestedCatalogKey: string | undefined;
    const catalogKey = (catalog: CreatorRegionCatalog | undefined) => JSON.stringify([catalog?.regions, catalog?.mapSpaces, catalog?.locations]);
    const assertStillCurrent = () => {
      const latest = currentEditorSnapshotRef.current;
      if (!latest || latest.id !== scenarioSnapshot.id
        || mapRevision(latest) !== startingMapRevision
        || creatorRegionPlanInputKey(buildCreatorRegionPlanInput(latest, regionInstructionRef.current)) !== startingKey
        || requestedCatalogKey !== undefined && catalogKey(latest.creativeBrief?.regionCatalog) !== requestedCatalogKey) {
        throw new Error("生成期间工程、世界设定或地图已有修改，本次结果未覆盖你的编辑。请确认当前内容后重新规划。");
      }
      return latest;
    };
    setMapBlueprintError("");
    setMapBlueprintMessage("正在规划区域清单与覆盖范围...");
    worldDesignErrorRef.current = "";
    if (scenarioSnapshot.creativeBrief?.worldDesign) {
      const pending = { ...scenarioSnapshot, creativeBrief: { ...scenarioSnapshot.creativeBrief,
        worldDesign: { ...scenarioSnapshot.creativeBrief.worldDesign, phase: "regions" as const, error: undefined } } };
      saveScenarioSnapshot(pending);
      currentEditorSnapshotRef.current = pending;
      setViewingScenario(pending);
    }
    setIsGeneratingMapRegionPlan(true);
    try {
      const inputHash = await creatorRegionPlanInputHash(startingInput);
      let catalog = scenarioSnapshot.creativeBrief?.regionCatalog;
      const reuse = !restartCatalog && catalog?.inputHash === inputHash && !catalog.completedAt;
      if (!reuse) {
        setRegionGenerationStage("catalog");
        const controller = new AbortController();
        regionResearchRunRef.current = controller;
        catalog = await generateMapRegionCatalog({
          scenario: restartCatalog ? { ...scenarioSnapshot, creativeBrief: {
            ...scenarioSnapshot.creativeBrief, regionResearchCheckpoint: undefined,
          } } : scenarioSnapshot,
          settings, creatorBrief: mapBlueprintBrief, signal: controller.signal,
          onEvent: event => {
            const latest = assertStillCurrent();
            if (event.type === "progress") setMapBlueprintMessage(event.message);
            else {
              const saved = { ...latest, creativeBrief: {
                ...latest.creativeBrief, regionResearchCheckpoint: event.checkpoint,
              } };
              currentEditorSnapshotRef.current = saved;
              saveScenarioSnapshot(saved);
              setViewingScenario(saved);
            }
          },
        });
        controller.signal.throwIfAborted();
        regionResearchRunRef.current = null;
        const latest = assertStillCurrent();
        if (!catalog || catalog.inputHash !== inputHash) throw new Error("区域清单未对应本次输入，原工程未改变。");
        const saved = prepareScenarioForPlayOrSave({
          ...latest, creativeBrief: { ...latest.creativeBrief, regionCatalog: catalog,
            regionResearchCheckpoint: undefined, regionPlanInstruction: mapBlueprintBrief },
        });
        saveScenarioSnapshot(saved);
        currentEditorSnapshotRef.current = saved;
        setViewingScenario(saved);
      }
      setRegionGenerationStage("map");
      requestedCatalogKey = catalogKey(catalog);
      setMapBlueprintMessage(catalog?.mapDraft
        ? `已复用 ${catalog.regions.length} 个区域的风貌与布局，正在只修正连接...`
        : `清单已保存：${catalog!.regions.length} 个区域。正在安排区域关系和白模...`);
      assertStillCurrent();
      const result = await generateMapRegionPlan({
        scenario: scenarioSnapshot,
        settings,
        creatorBrief: mapBlueprintBrief,
        currentLocations: scenarioSnapshot.presetLocations || [],
        currentRegions: scenarioSnapshot.mapRegions || [],
        regionCatalog: catalog,
      });
      const latestSnapshot = assertStillCurrent();
      const nextRegions = normalizeMapRegions(result.regions || []);
      if (nextRegions.length === 0) {
        throw new Error("AI 没有返回可用区域。");
      }
      const requestedCount = getCreatorRegionCountTarget({
        regionCountTarget: scenarioSnapshot.creativeBrief?.regionCountTarget,
      });
      if (requestedCount !== null && nextRegions.length !== requestedCount) {
        throw new Error(`你指定了${requestedCount}个区域，但模型返回${nextRegions.length}个。原地图未改变。`);
      }
      const nextSpaces = normalizeScenarioMapSpaces(result.mapSpaces);
      const nextLocations = result.locations?.length
        ? ensureSingleStartLocationForWizard(result.locations) : latestSnapshot.presetLocations || [];
      const locationFields = deriveScenarioLocationFieldsFromBlueprint(nextLocations, latestSnapshot);
      setEditMapRegions(nextRegions);
      setEditRegionCount(nextRegions.length);
      updateEditMapSpaces(nextSpaces);
      if (result.locations?.length) {
        setEditPresetLocations(nextLocations);
        setEditStartingLocation(locationFields.startingLocation);
        setEditSeedLocationsText(locationFields.seedLocations.join("\n"));
      }
      let structuralSnapshot: Scenario | undefined;
      if (viewingScenario) {
        const saved = prepareScenarioForPlayOrSave({
          ...latestSnapshot,
          mapRegions: nextRegions,
          mapSpaces: nextSpaces,
          ...(result.locations?.length ? { presetLocations: nextLocations, ...locationFields } : {}),
          creativeBrief: {
            ...(latestSnapshot.creativeBrief || {}),
            regionCount: nextRegions.length,
            regionPlanReview: mergeCreatorRegionPlanReview(
              latestSnapshot.creativeBrief?.regionPlanReview, result.planningReview),
            regionCatalog: result.regionCatalog || { ...catalog!, completedAt: Date.now() },
            worldDesignSceneLinks: result.sceneLinks,
            worldDesignConnectionDraft: undefined,
            worldDesign: {
              wish: latestSnapshot.creativeBrief?.wish || "",
              planningMode: result.locations?.length ? undefined : "regional",
              phase: result.locations?.length ? "connections" : "locations", error: undefined,
            },
            creatorWorkflowVersion: 2,
            creatorDraft: true,
          },
        });
        saveScenarioSnapshot(saved);
        currentEditorSnapshotRef.current = saved;
        setViewingScenario(saved);
        structuralSnapshot = saved;
      }
      if (structuralSnapshot && confirmRegionCatalog) {
        setCreatorGuideStep(2);
        setMapBlueprintMessage("区域规划已保存，尚未生成后续场景与连接。");
        return false;
      }
      if (structuralSnapshot && result.locations?.length) return await finishWorldStructure(structuralSnapshot);
      if (structuralSnapshot) return await finishRegionalSceneDesign(structuralSnapshot);
      setMapBlueprintMessage(
        [
          `已规划 ${nextRegions.length} 个区域、${nextSpaces.length} 个空间${result.planningReview?.status === "needs_review" ? "，含待核实内容。" : "。"}`,
          result.notes?.length ? result.notes.slice(0, 2).join("；") : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      if (!combined) setPendingCreatorAdvance({
        title: "区域规划已生成",
        message: `已保存 ${nextRegions.length} 个区域及其粗略空间关系。${result.planningReview?.status === "needs_review" ? "本次有待核实或游戏化安排，建议先检查区域地图。" : "下一步再设计具体地点与入口。"}`,
        nextStep: 3,
        nextLabel: "设计地点与场景",
      });
      return true;
    } catch (error) {
      worldDesignErrorRef.current = (error as Error).message || "区域规划未完成。";
      let latest: Scenario | undefined;
      try { latest = assertStillCurrent(); } catch { /* Keep edits made while the request was pending. */ }
      const recovered = (error as Error & { regionCatalog?: CreatorRegionCatalog }).regionCatalog;
      if (latest && recovered?.version === 1 && !recovered.completedAt
        && recovered.inputHash === await creatorRegionPlanInputHash(startingInput)
        && catalogKey(recovered) === requestedCatalogKey) {
        latest = { ...latest, creativeBrief: { ...latest.creativeBrief, regionCatalog: recovered } };
        currentEditorSnapshotRef.current = latest;
        saveScenarioSnapshot(latest);
        setViewingScenario(latest);
      }
      if (latest?.id === scenarioSnapshot.id && latest.creativeBrief?.worldDesign?.phase === "regions") {
        const failed = { ...latest, creativeBrief: { ...latest.creativeBrief,
          worldDesign: { ...latest.creativeBrief.worldDesign, error: worldDesignErrorRef.current } } };
        currentEditorSnapshotRef.current = failed;
        saveScenarioSnapshot(failed);
        setViewingScenario(failed);
      }
      const saved = currentEditorSnapshotRef.current?.creativeBrief?.regionCatalog;
      setMapBlueprintMessage("区域规划本轮未完成；已完成的内容和已收到的资料保留，再次点击会从缺失阶段继续。");
      setMapBlueprintError(`${(error as Error).message || "AI 区域规划生成失败。"}${saved && !saved.completedAt
        ? saved.mapDraft ? " 风貌与布局草稿已保留，可继续修正连接。" : " 区域清单仍已保存，输入未变时可继续生成地图。" : ""}`);
      return false;
    } finally {
      regionResearchRunRef.current?.abort();
      regionResearchRunRef.current = null;
      setIsGeneratingMapRegionPlan(false);
      setRegionGenerationStage(null);
    }
  }, [
    buildEditedScenario,
    isGeneratingMapRegionPlan,
    mapBlueprintBrief,
    regionCountPlanError,
    saveScenarioSnapshot,
    settings,
    setEditMapRegions,
    setEditRegionCount,
    setViewingScenario,
    updateEditMapSpaces,
    viewingScenario,
    confirmRegionCatalog,
    finishWorldStructure,
    finishRegionalSceneDesign,
  ]);

  const finishConnectedWorld = React.useCallback(async (initial: Scenario, includeScenes = !confirmRegionCatalog) => {
    const revision = (s: Scenario) => JSON.stringify([
      s.id, buildConnectedSceneInput(s), s.presetLocations, s.mapPortals,
    ]);
    let expected = revision(initial);
    const current = () => {
      const latest = currentEditorSnapshotRef.current;
      if (!latest || revision(latest) !== expected) throw new Error("生成期间你已修改工程，本轮结果没有覆盖你的编辑。");
      return latest;
    };
    const save = (next: Scenario) => {
      const saved = prepareScenarioForPlayOrSave(next);
      expected = revision(saved);
      currentEditorSnapshotRef.current = saved;
      latestMapRegionsRef.current = saved.mapRegions || [];
      latestMapSpacesRef.current = saved.mapSpaces || [];
      latestMapPortalsRef.current = saved.mapPortals || [];
      setEditMapRegions(saved.mapRegions || []);
      setEditPresetLocations(saved.presetLocations || []);
      setEditMapSpaces(saved.mapSpaces || []);
      setEditMapPortals(saved.mapPortals || []);
      setEditRegionCount(saved.mapRegions?.length || 0);
      setEditStartingLocation(saved.startingLocation || "");
      setEditSeedLocationsText((saved.seedLocations || []).join("\n"));
      saveScenarioSnapshot(saved);
      setViewingScenario(saved);
      return saved;
    };
    setIsGeneratingMapRegionPlan(true);
    setMapBlueprintError("");
    try {
      let snapshot = initial;
      if (!snapshot.mapRegions?.length) {
        setRegionGenerationStage("catalog");
        setMapBlueprintMessage("1/2 正在确定区域清单与所属空间...");
        const controller = new AbortController();
        regionResearchRunRef.current = controller;
        const result = await generateConnectedRegionPlan(snapshot, settings, snapshot.creativeBrief?.regionPlanInstruction || mapBlueprintBrief,
          event => {
            const latest = current();
            if (event.type === "progress") setMapBlueprintMessage(event.message);
            else save({ ...latest, creativeBrief: { ...latest.creativeBrief, regionResearchCheckpoint: event.checkpoint } });
          }, controller.signal);
        controller.signal.throwIfAborted();
        regionResearchRunRef.current = null;
        const latest = current();
        snapshot = save({
          ...latest, mapRegions: result.regions, mapSpaces: result.mapSpaces,
          creativeBrief: { ...latest.creativeBrief,
            regionResearchCheckpoint: undefined,
            regionCount: result.regions.length, regionCatalog: result.regionCatalog,
            regionPlanReview: result.planningReview, regionPlanInstruction: snapshot.creativeBrief?.regionPlanInstruction || mapBlueprintBrief,
            worldDesignPassages: result.passages, worldDesignConnectedDraft: undefined,
            worldDesignConnectionDraft: undefined, worldDesignSceneLinks: undefined,
            worldDesign: { wish: latest.creativeBrief?.wish || "", phase: "locations", planningMode: "connected" },
          },
        });
      }
      if (!includeScenes) {
        setCreatorGuideStep(2);
        setMapBlueprintMessage("区域规划已保存，尚未生成具体场景。");
        return false;
      }
      setRegionGenerationStage("locations");
      const inputKey = connectedSceneInputKey(buildConnectedSceneInput(snapshot));
      await generateConnectedWorldScenes(snapshot, settings, event => {
        if (event.type === "heartbeat") return;
        const latest = current();
        if (event.type === "progress") {
          const name = snapshot.mapRegions?.find(r => r.id === event.regionId)?.name || "";
          const completed = latest.creativeBrief?.worldDesignConnectedDraft?.plans.length || 0;
          setMapBlueprintMessage(`已完成 ${completed}/${snapshot.mapRegions?.length} 个区域。${event.phase === "retrying" ? `正在补试${name}，已完成区域保留` : event.phase === "repairing" ? `正在局部修正${name}的场景与连接` : "各区域正在后台并发设计"}...`);
        } else if (event.type === "region") {
          const region = snapshot.mapRegions!.find(r => r.id === event.plan.regionId);
          if (!region) throw new Error("进度返回了不属于本工程的区域。");
          const plan = validateConnectedRegion(event.plan, region, snapshot.creativeBrief?.worldDesignPassages || [], {
            requireCirculationPlan: snapshot.creativeBrief?.worldDesignConnectedStrategy === "circulation-backbone-v1",
          });
          const plans = [...(latest.creativeBrief?.worldDesignConnectedDraft?.plans || []).filter(p => p.regionId !== region.id), plan];
          const locations = [...(latest.presetLocations || []).filter(l => l.regionId !== region.id), ...plan.locations]
            .sort((a, b) => snapshot.mapRegions!.findIndex(r => r.id === a.regionId) - snapshot.mapRegions!.findIndex(r => r.id === b.regionId));
          save({
            ...latest, presetLocations: locations, ...deriveScenarioLocationFieldsFromBlueprint(locations, latest),
            creativeBrief: { ...latest.creativeBrief,
              regionPlanReview: mergeCreatorRegionalPlanningNotes(latest.creativeBrief?.regionPlanReview, region.id, plan.notes),
              worldDesignConnectedDraft: { inputKey, plans },
              worldDesign: { wish: latest.creativeBrief?.wish || "", phase: "locations", planningMode: "connected" },
            },
          });
          setMapBlueprintMessage(`场景与连接已保存 ${plans.length}/${snapshot.mapRegions?.length} 个区域，共 ${locations.length} 个场景。`);
        } else if (event.type === "complete") {
          const locations = ensureSingleStartLocationForWizard(event.locations);
          const issues = validateCreatorLocationGraph(latest.mapRegions || [], locations, event.mapPortals);
          if (issues.length) throw new Error(issues.join("；"));
          save({
            ...latest, presetLocations: locations, mapPortals: event.mapPortals,
            ...deriveScenarioLocationFieldsFromBlueprint(locations, latest),
            creativeBrief: { ...latest.creativeBrief, worldDesignConnectedDraft: undefined,
              worldDesignSceneLinks: collectCreatorRegionalSceneLinks(locations, event.mapPortals),
              worldDesign: { wish: latest.creativeBrief?.wish || "", phase: "complete", planningMode: "connected" },
            },
          });
          setMapBlueprintMessage(`世界结构已完成：${latest.mapRegions?.length} 个区域、${locations.length} 个场景，连接检查通过。尚未生成美术。`);
        }
      });
      return true;
    } catch (error) {
      worldDesignErrorRef.current = regionResearchRunRef.current?.signal.aborted
        ? "已停止本次等待，已收到的资料保留。"
        : error instanceof Error ? error.message : String(error);
      try {
        const latest = current();
        save({ ...latest, creativeBrief: { ...latest.creativeBrief,
          worldDesign: { wish: latest.creativeBrief?.wish || "", planningMode: "connected",
            phase: latest.mapRegions?.length ? "locations" : "regions", error: worldDesignErrorRef.current },
        } });
      } catch { /* User edits take precedence over the in-flight generation. */ }
      setMapBlueprintError(`${worldDesignErrorRef.current} 已完成区域保留，继续时只补未完成部分。`);
      setMapBlueprintMessage("");
      return false;
    } finally {
      regionResearchRunRef.current?.abort();
      regionResearchRunRef.current = null;
      setIsGeneratingMapRegionPlan(false);
      setRegionGenerationStage(null);
    }
  }, [settings, mapBlueprintBrief, confirmRegionCatalog, saveScenarioSnapshot, setViewingScenario,
    setEditMapRegions, setEditPresetLocations, setEditStartingLocation, setEditSeedLocationsText]);

  const generateWorldStructure = React.useCallback(async () => {
    if (worldDesignRunRef.current || !editCreativeWish.trim() || regionCountPlanError) return;
    const original = buildEditedScenario();
    if (!original) return;
    if (isCreatorWorldDesignTargetComplete(original, worldDesignTarget)) {
      setCreatorGuideStep(worldDesignTarget === "foundation" ? 1 : 2);
      return;
    }
    worldDesignRunRef.current = true;
    worldDesignErrorRef.current = "";
    setWorldDesignBusy(true);
    setCreativePlanError("");
    setMapBlueprintError("");
    setPendingCreatorAdvance(null);
    const wish = editCreativeWish.trim();
    const saveProgress = (phase: "foundation" | "regions" | "locations" | "connections" | "complete", error?: string) => {
      const latest = currentEditorSnapshotRef.current;
      if (!latest || latest.id !== original.id || latest.creativeBrief?.wish?.trim() !== wish) return null;
      const saved = { ...latest, creativeBrief: { ...latest.creativeBrief,
        worldDesign: { ...latest.creativeBrief?.worldDesign, wish, phase, error,
          ...(phase === "foundation" || phase === "regions" ? { planningMode: "regional" as const } : {}) } } };
      currentEditorSnapshotRef.current = saved;
      saveScenarioSnapshot(saved);
      setViewingScenario(saved);
      return saved;
    };
    let phase: "foundation" | "regions" | "locations" | "connections" = "foundation";
    try {
      let snapshot = original;
      const resume = original.creativeBrief?.worldDesign;
      if (resume?.wish === wish && (resume.phase === "connections" || resume.phase === "locations")) {
        phase = resume.phase;
        const succeeded = resume.planningMode === "connected"
          ? await finishConnectedWorld(original)
          : resume.phase === "locations"
          ? await finishRegionalSceneDesign(original) : await finishWorldStructure(original);
        if (succeeded) {
          setCreatorGuideStep(2);
          setCreativePlanMessage("世界结构已完成。");
        }
        return;
      }
      if (resume?.wish === wish && resume.phase === "regions" && original.creativeBrief?.planText?.trim()) {
        phase = "regions";
      } else {
        saveProgress("foundation");
        const succeeded = await handleGenerateCreativePlan(undefined, true);
        if (!succeeded) return;
        phase = "regions";
        const saved = saveProgress("regions");
        if (!saved) return;
        snapshot = saved;
        if (worldDesignTarget === "foundation") {
          setCreativePlanMessage("世界概览已保存，尚未生成区域。");
          return;
        }
      }
      const saved = saveProgress("regions");
      if (!saved) return;
      snapshot = saved;
      const succeeded = !snapshot.mapRegions?.length || snapshot.creativeBrief?.worldDesign?.planningMode === "connected"
        ? await finishConnectedWorld(snapshot)
        : await generateRegionPlan(snapshot, false, true);
      if (succeeded) {
        saveProgress("complete");
        setCreatorGuideStep(2);
        setCreativePlanMessage("世界设计已完成。");
      }
    } finally {
      if (worldDesignErrorRef.current) {
        const currentPhase = currentEditorSnapshotRef.current?.creativeBrief?.worldDesign?.phase;
        saveProgress(currentPhase === "connections" || currentPhase === "locations" ? currentPhase : phase,
          worldDesignErrorRef.current);
      }
      worldDesignRunRef.current = false;
      setWorldDesignBusy(false);
    }
  }, [editCreativeWish, regionCountPlanError, buildEditedScenario, handleGenerateCreativePlan,
    generateRegionPlan, finishWorldStructure, finishRegionalSceneDesign, finishConnectedWorld, worldDesignTarget, saveScenarioSnapshot, setViewingScenario]);

  const saveRegionCatalogEdit = (catalog: CreatorRegionCatalog) => {
    const snapshot = buildEditedScenario();
    if (!snapshot || isGeneratingMapRegionPlan || !canResumeRegionCatalog) return;
    const before = snapshot.creativeBrief?.regionCatalog;
    const changed = JSON.stringify([before?.regions, before?.mapSpaces, before?.locations]) !== JSON.stringify([catalog.regions, catalog.mapSpaces, catalog.locations]);
    const saved = { ...snapshot, creativeBrief: { ...snapshot.creativeBrief,
      regionCatalog: changed ? { ...catalog, mapDraft: undefined } : catalog } };
    saveScenarioSnapshot(saved);
    setViewingScenario(saved);
  };

  const generateRosterPlan = React.useCallback(async (revisionInstruction = "") => {
    const scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot || isGeneratingCharacterRoster || editMapRegions.length === 0) return false;
    setCharacterGenerationError("");
    setCharacterGenerationMessage("正在确定人物名单...");
    setIsGeneratingCharacterRoster(true);
    try {
      const identityResult = await generateCharacterRoster({
        scenario: scenarioSnapshot,
        settings,
        regions: editMapRegions,
        locations: editPresetLocations,
        characterCount: editCharacterCount,
        currentRoster: editCharacterRoster,
        revisionInstruction,
        allowWebSearch: creatorWebSearchEnabled,
      });
      latestCharacterRosterRef.current = identityResult.roster;
      setEditCharacterRoster(identityResult.roster);
      saveCreativeBriefSnapshot(
        editCreativeWish,
        editCreativePlanText,
        editCreativeRevision,
        editGameplayLoops,
        editSelectedGameplayLoopId,
        editRegionCount,
        editCharacterCount,
        identityResult.roster,
      );
      setCharacterGenerationMessage(
        [
          `A 已保存 ${identityResult.roster.length} 位人物；创作者设置的最低人数仍为 ${editCharacterCount}。`,
          "下一步可执行 B，统一安排活动地点、权重和必要的核心作息。",
          identityResult.notes?.slice(0, 2).join("；"),
        ].filter(Boolean).join(" "),
      );
      return true;
    } catch (error) {
      setCharacterGenerationError((error as Error).message || "人物名单生成失败。");
      return false;
    } finally {
      setIsGeneratingCharacterRoster(false);
    }
  }, [
    buildEditedScenario,
    editCharacterCount,
    editCharacterRoster,
    editCreativePlanText,
    editCreativeRevision,
    editCreativeWish,
    editGameplayLoops,
    editMapRegions,
    editPresetLocations,
    editRegionCount,
    editSelectedGameplayLoopId,
    isGeneratingCharacterRoster,
    creatorWebSearchEnabled,
    saveCreativeBriefSnapshot,
    settings,
    setEditCharacterRoster,
  ]);

  const replanCharacterLocations = React.useCallback(async (revisionInstruction = "") => {
    const scenarioSnapshot = buildEditedScenario();
    const roster = latestCharacterRosterRef.current.length
      ? latestCharacterRosterRef.current
      : editCharacterRoster;
    if (
      !scenarioSnapshot ||
      isGeneratingCharacterRoster ||
      roster.length === 0 ||
      editPresetLocations.length === 0
    ) return false;
    setCharacterGenerationError("");
    setCharacterGenerationMessage(
      `正在为 ${roster.length} 位人物安排活动场景、权重和必要作息；名单和其他档案保持不变...`,
    );
    setIsGeneratingCharacterRoster(true);
    try {
      const placementResult = await generateCharacterLocationPlan({
        scenario: scenarioSnapshot,
        settings,
        regions: editMapRegions,
        locations: editPresetLocations,
        roster,
        revisionInstruction,
        allowWebSearch: creatorWebSearchEnabled,
      });
      latestCharacterRosterRef.current = placementResult.roster;
      setEditCharacterRoster(placementResult.roster);
      const nextProfiles = mergeRosterCoreSchedulesIntoProfiles(
        placementResult.roster,
        latestCharacterProfilesRef.current,
      );
      latestCharacterProfilesRef.current = nextProfiles;
      setEditCharacterProfiles(nextProfiles);
      saveCreativeBriefSnapshot(
        editCreativeWish,
        editCreativePlanText,
        editCreativeRevision,
        editGameplayLoops,
        editSelectedGameplayLoopId,
        editRegionCount,
        editCharacterCount,
        placementResult.roster,
      );
      saveCharacterProfilesSnapshot(nextProfiles);
      const scheduledCount = placementResult.roster.filter((entry) => entry.coreSchedule?.length).length;
      setCharacterGenerationMessage(
        `B 已安排 ${placementResult.roster.length} 位人物，使用 ${placementResult.sceneGroups.length} 个场景${Number.isFinite(placementResult.coveragePercent) ? `（占全部地点 ${placementResult.coveragePercent}%）` : ""}；${scheduledCount} 人有必要的核心作息，其余时间自由活动。`,
      );
      return true;
    } catch (error) {
      setCharacterGenerationError((error as Error).message || "人物活动场景重新安排失败。");
      return false;
    } finally {
      setIsGeneratingCharacterRoster(false);
    }
  }, [
    buildEditedScenario,
    editCharacterRoster,
    editCharacterCount,
    editCreativePlanText,
    editCreativeRevision,
    editCreativeWish,
    editGameplayLoops,
    editMapRegions,
    editPresetLocations,
    editRegionCount,
    editSelectedGameplayLoopId,
    isGeneratingCharacterRoster,
    saveCreativeBriefSnapshot,
    saveCharacterProfilesSnapshot,
    settings,
    setEditCharacterRoster,
  ]);

  const generateFullWorldBlueprint = React.useCallback(async (
    confirmedScenario?: Scenario,
    instructionOverride?: string,
    requestedScope: CreatorMapRevisionScope = "both",
  ) => {
    const scenarioSnapshot = confirmedScenario || buildEditedScenario();
    if (!scenarioSnapshot || isGeneratingMapBlueprint || isGeneratingCharacterRoster) return false;
    if (requestedScope === "characters") {
      return generateRosterPlan(instructionOverride || "");
    }
    const confirmedBrief = scenarioSnapshot.creativeBrief;
    const confirmedPlanText = confirmedBrief?.planText || editCreativePlanText;
    const confirmedRegionCount = normalizeCreatorWorldRegionCount(
      confirmedBrief?.regionCount,
      editRegionCount,
    );
    const confirmedCharacterCount = normalizeWorldCharacterCount(
      confirmedBrief?.characterCount,
      confirmedRegionCount,
    );
    const confirmedRoster = confirmedBrief?.characterRoster || editCharacterRoster;
    setMapBlueprintError("");
    setCharacterGenerationError("");
    setMapBlueprintMessage(
      requestedScope === "map"
        ? "正在重新规划区域、场景、位置和连接；人物名单会保持不变..."
        : "正在规划整个世界的区域、场景、位置和连接...",
    );
    setIsGeneratingMapBlueprint(true);
    try {
      const creatorInstruction =
        instructionOverride !== undefined
          ? instructionOverride.trim()
          : mapBlueprintBrief.trim();
      const result = await generateMapBlueprintDraft({
        scenario: scenarioSnapshot,
        settings,
        creatorBrief: creatorInstruction
          ? [`请按这句话重新安排地图：${creatorInstruction}`, confirmedPlanText].filter(Boolean).join("\n\n")
          : confirmedPlanText || scenarioSnapshot.description,
        currentLocations: editPresetLocations,
        currentRegions: editMapRegions,
        fullWorld: true,
      });
      const rawRegions = deriveMapRegionsFromLocations(
        result.locations || [],
        normalizeMapRegions(result.regions || []),
      );
      const rawLocations = ensureLocationRegionIds(
        normalizePresetLocationBlueprint(result.locations || []),
        rawRegions,
      );
      const nextSpaces = normalizeScenarioMapSpaces(result.mapSpaces);
      const placed = ensureIllustratedBlueprintPlacement(
        rawRegions,
        mergeRegeneratedCreatorLocations(editPresetLocations, rawLocations, rawRegions),
        nextSpaces,
      );
      const nextRegions = placed.regions;
      const nextLocations = placed.locations;
      const nextPortals = normalizeScenarioMapPortals(result.mapPortals, nextSpaces, nextLocations);
      if (nextRegions.length === 0 || nextLocations.length === 0) {
        throw new Error("AI 没有返回可用的世界地图。");
      }
      if (requestedScope === "map") {
        assertNonDestructiveMapRevisionPreserved({
          instruction: creatorInstruction,
          previousRegions: editMapRegions,
          previousLocations: editPresetLocations,
          nextRegions,
          nextLocations,
        });
      }
      const locationFields = deriveScenarioLocationFieldsFromBlueprint(nextLocations, {
        startingLocation: editStartingLocation,
        seedLocations: normalizeSeedLocations(editSeedLocationsText),
      });
      latestMapRegionsRef.current = nextRegions;
      setEditMapRegions(nextRegions);
      setEditPresetLocations(nextLocations);
      setEditMapSpaces(nextSpaces);
      setEditMapPortals(nextPortals);
      setEditStartingLocation(locationFields.startingLocation);
      setEditSeedLocationsText(locationFields.seedLocations.join("\n"));

      let savedScenario = prepareScenarioForPlayOrSave({
        ...scenarioSnapshot,
        mapRegions: nextRegions,
        presetLocations: nextLocations,
        mapSpaces: nextSpaces,
        mapPortals: nextPortals,
        startingLocation: locationFields.startingLocation,
        seedLocations: locationFields.seedLocations,
      });
      saveScenarioSnapshot(savedScenario);
      if (requestedScope === "map") {
        const nextLocationIds = new Set(nextLocations.map((location) => location.id));
        const needsReassignment = confirmedRoster.filter(
          (entry) => !entry.primaryLocationId || !nextLocationIds.has(entry.primaryLocationId),
        ).length;
        setMapBlueprintMessage(
          [
            `区域与地点已更新：${nextRegions.length} 个区域、${nextLocations.length} 个场景。人物名单没有改动。`,
            needsReassignment > 0
              ? `${needsReassignment} 位人物原来的主要场景已不存在或尚未安排；请切到“人物与分布”重新安排。`
              : "现有人物的主要场景仍然有效。",
          ].join(" "),
        );
        return true;
      }
      setMapBlueprintMessage(
        `地图已经建立：${nextRegions.length} 个区域、${nextLocations.length} 个场景。正在安排人物...`,
      );

      setIsGeneratingCharacterRoster(true);
      setCharacterGenerationMessage("正在把人物安排到具体场景...");
      try {
        const identityResult = await generateCharacterRoster({
          scenario: savedScenario,
          settings,
          regions: nextRegions,
          locations: nextLocations,
          characterCount: confirmedCharacterCount,
          currentRoster: confirmedRoster,
          revisionInstruction: creatorInstruction,
          allowWebSearch: creatorWebSearchEnabled,
        });
        const nextCharacterCount = identityResult.roster.length;
        let creativeBrief = normalizeCreativeBrief(
          editCreativeWish,
          confirmedPlanText,
          editCreativeRevision,
          editGameplayLoops,
          editSelectedGameplayLoopId,
          confirmedRegionCount,
          nextCharacterCount,
          identityResult.roster,
          savedScenario.creativeBrief,
        );
        savedScenario = prepareScenarioForPlayOrSave({
          ...savedScenario,
          creativeBrief: creativeBrief ? { ...creativeBrief, updatedAt: Date.now() } : undefined,
        });
        latestCharacterRosterRef.current = identityResult.roster;
        setEditCharacterRoster(identityResult.roster);
        setEditCharacterCount(nextCharacterCount);
        saveScenarioSnapshot(savedScenario);
        setCharacterGenerationMessage(`已保存 ${identityResult.roster.length} 人名单，正在统一安排活动场景...`);
        const placementResult = await generateCharacterLocationPlan({
          scenario: savedScenario,
          settings,
          regions: nextRegions,
          locations: nextLocations,
          roster: identityResult.roster,
          revisionInstruction: creatorInstruction,
        });
        creativeBrief = normalizeCreativeBrief(
          editCreativeWish,
          confirmedPlanText,
          editCreativeRevision,
          editGameplayLoops,
          editSelectedGameplayLoopId,
          confirmedRegionCount,
          placementResult.roster.length,
          placementResult.roster,
          savedScenario.creativeBrief,
        );
        savedScenario = prepareScenarioForPlayOrSave({
          ...savedScenario,
          creativeBrief: creativeBrief ? { ...creativeBrief, updatedAt: Date.now() } : undefined,
        });
        latestCharacterRosterRef.current = placementResult.roster;
        setEditCharacterRoster(placementResult.roster);
        saveScenarioSnapshot(savedScenario);
        setCharacterGenerationMessage(
          `已把 ${placementResult.roster.length} 位人物安排到 ${placementResult.sceneGroups.length} 个地图场景。`,
        );
        setMapBlueprintMessage(
          `第三步已完成：${nextRegions.length} 个区域、${nextLocations.length} 个场景、${placementResult.roster.length} 位人物。`,
        );
      } catch (error) {
        setCharacterGenerationError(
          `地图已经保存，但人物安排没有完成：${(error as Error).message || "文字模型连接失败。"}`,
        );
        return false;
      } finally {
        setIsGeneratingCharacterRoster(false);
      }
      return true;
    } catch (error) {
      setMapBlueprintError((error as Error).message || "完整世界地图生成失败。");
      return false;
    } finally {
      setIsGeneratingMapBlueprint(false);
    }
  }, [
    buildEditedScenario,
    editCharacterCount,
    editCharacterRoster,
    editCreativePlanText,
    editCreativeRevision,
    editCreativeWish,
    editGameplayLoops,
    editMapRegions,
    editPresetLocations,
    editRegionCount,
    editSeedLocationsText,
    editSelectedGameplayLoopId,
    editStartingLocation,
    generateRosterPlan,
    isGeneratingCharacterRoster,
    isGeneratingMapBlueprint,
    mapBlueprintBrief,
    saveScenarioSnapshot,
    settings,
    setEditCharacterCount,
    setEditCharacterRoster,
    setEditMapRegions,
    setEditPresetLocations,
    setEditSeedLocationsText,
    setEditStartingLocation,
  ]);

  const saveWorldMapBlueprint = React.useCallback(() => {
    const scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot) return;
    const nextRegions = normalizeMapRegions(editMapRegions);
    const nextLocations = ensureLocationRegionIds(
      normalizePresetLocationBlueprint(editPresetLocations),
      nextRegions,
    );
    const locationFields = deriveScenarioLocationFieldsFromBlueprint(nextLocations, {
      startingLocation: editStartingLocation,
      seedLocations: normalizeSeedLocations(editSeedLocationsText),
    });
    const creativeBrief = normalizeCreativeBrief(
      editCreativeWish,
      editCreativePlanText,
      editCreativeRevision,
      editGameplayLoops,
      editSelectedGameplayLoopId,
      editRegionCount,
      editCharacterCount,
      editCharacterRoster,
      scenarioSnapshot.creativeBrief,
    );
    const nextSpaces = normalizeScenarioMapSpaces(latestMapSpacesRef.current);
    latestMapRegionsRef.current = nextRegions;
    saveScenarioSnapshot(prepareScenarioForPlayOrSave({
      ...scenarioSnapshot,
      mapRegions: nextRegions,
      presetLocations: nextLocations,
      mapSpaces: nextSpaces,
      mapPortals: normalizeScenarioMapPortals(
        latestMapPortalsRef.current,
        nextSpaces,
        nextLocations,
      ),
      startingLocation: locationFields.startingLocation,
      seedLocations: locationFields.seedLocations,
      creativeBrief: creativeBrief ? { ...creativeBrief, updatedAt: Date.now() } : undefined,
    }));
    setMapBlueprintMessage("地图、连接和人物场景安排已经保存。");
  }, [
    buildEditedScenario,
    editCharacterCount,
    editCharacterRoster,
    editCreativePlanText,
    editCreativeRevision,
    editCreativeWish,
    editGameplayLoops,
    editMapRegions,
    editPresetLocations,
    editRegionCount,
    editSeedLocationsText,
    editSelectedGameplayLoopId,
    editStartingLocation,
    saveScenarioSnapshot,
  ]);

  const generateRosterProfiles = React.useCallback(async (
    regionId?: string,
    onlyId?: string,
    instructionOverride?: string,
  ) => {
    const scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot || isGeneratingCharacterProfiles) return false;
    const completedProfiles = editCharacterProfiles.filter(isCompleteCharacterDossier);
    const existingIds = new Set(completedProfiles.map((profile) => profile.id));
    const existingNames = new Set(completedProfiles.map((profile) => profile.name.trim().toLowerCase()));
    const targets = editCharacterRoster.filter((entry) => {
      if (onlyId && entry.id !== onlyId) return false;
      if (regionId && entry.primaryRegionId !== regionId) return false;
      return onlyId || (!existingIds.has(entry.id) && !existingNames.has(entry.name.trim().toLowerCase()));
    });
    if (targets.length === 0) {
      setCharacterGenerationMessage("这组人物的档案已经完成。");
      return true;
    }
    setCharacterGenerationError("");
    setIsGeneratingCharacterProfiles(true);
    let profiles = [...editCharacterProfiles];
    let completed = 0;
    const failures: string[] = [];
    try {
      await runCreatorTasksConcurrently(targets, async (entry) => {
        try {
          const primaryLocation = editPresetLocations.find(
            (location) => location.id === entry.primaryLocationId,
          );
          const primaryRegion = editMapRegions.find(
            (region) => region.id === (primaryLocation?.regionId || entry.primaryRegionId),
          );
          const frequentLocations = editPresetLocations
            .filter((location) => entry.frequentLocationIds?.includes(location.id))
            .map((location) => location.name);
          const request = [
            `请为${entry.name}整理完整人物档案。`,
            entry.role ? `这个人的身份是${entry.role}。` : "",
            primaryLocation
              ? `主要生活或活动在${primaryLocation.name}${primaryRegion ? `（属于${primaryRegion.name}）` : ""}。`
              : primaryRegion
                ? `主要生活或活动在${primaryRegion.name}。`
                : "",
            frequentLocations.length ? `也经常去${frequentLocations.join("、")}。` : "",
            instructionOverride?.trim() ? `创作者补充：${instructionOverride.trim()}` : "",
            "人物要符合已经确认的世界设定，不要安排未来故事。",
          ].filter(Boolean).join("");
          const existingProfile = profiles.find(
            (profile) =>
              profile.id === entry.id ||
              profile.name.trim().toLowerCase() === entry.name.trim().toLowerCase(),
          );
          const result = await generateCharacterDossier({
            settings,
            activeScenario: { ...scenarioSnapshot, characterProfiles: profiles },
            request,
            currentProfile: {
              ...(existingProfile || {}),
              id: entry.id,
              name: entry.name,
              role: entry.role || existingProfile?.role,
              identity: existingProfile?.identity || entry.role,
            },
          });
          if (!isCompleteCharacterDossier(result.profile)) {
            throw new Error(`“${entry.name}”返回的人物档案不完整，请单独重试。`);
          }
          const generatedProfile: ScenarioCharacterProfile = {
            ...result.profile,
            id: entry.id,
            name: result.profile.name || entry.name,
            designReferenceImages:
              existingProfile?.designReferenceImages || result.profile.designReferenceImages || [],
            referenceImages: existingProfile?.referenceImages || result.profile.referenceImages || [],
            portraitVariants: existingProfile?.portraitVariants || result.profile.portraitVariants || [],
            artProfile: existingProfile?.artProfile || result.profile.artProfile,
            coreSchedule: entry.coreSchedule || existingProfile?.coreSchedule || [],
            mobilityMode: "mobile",
          };
          const index = profiles.findIndex((profile) => profile.id === entry.id || profile.name === entry.name);
          profiles = index >= 0
            ? profiles.map((profile, profileIndex) => profileIndex === index ? generatedProfile : profile)
            : [...profiles, generatedProfile];
          latestCharacterProfilesRef.current = profiles;
          setEditCharacterProfiles(profiles);
          saveCharacterProfilesSnapshot(profiles);
        } catch (error) {
          failures.push(`${entry.name}：${error instanceof Error ? error.message : String(error)}`);
        } finally {
          completed += 1;
          setCharacterGenerationMessage(`正在并发生成人物档案 ${completed}/${targets.length}...`);
        }
      });
      const completeProfiles = profiles.filter(isCompleteCharacterDossier);
      const completedIds = new Set(completeProfiles.map((profile) => profile.id));
      const completedNames = new Set(completeProfiles.map((profile) => profile.name.trim().toLowerCase()));
      const nextRoster = editCharacterRoster.map((entry) => ({
        ...entry,
        profileStatus: completedIds.has(entry.id) || completedNames.has(entry.name.trim().toLowerCase())
          ? "completed" as const
          : "planned" as const,
      }));
      setEditCharacterRoster(nextRoster);
      saveCreativeBriefSnapshot(
        editCreativeWish,
        editCreativePlanText,
        editCreativeRevision,
        editGameplayLoops,
        editSelectedGameplayLoopId,
        editRegionCount,
        editCharacterCount,
        nextRoster,
      );
      setCharacterGenerationMessage(
        failures.length
          ? `本次完成 ${targets.length - failures.length}/${targets.length} 份人物档案，成功结果已经保存。`
          : `本次已完成 ${targets.length} 份人物档案。`,
      );
      if (failures.length) setCharacterGenerationError(failures.join("；"));
      return failures.length === 0;
    } catch (error) {
      setCharacterGenerationError(
        `已完成 ${completed} 份，随后停止：${(error as Error).message || "文字模型连接失败。"}`,
      );
      return false;
    } finally {
      setIsGeneratingCharacterProfiles(false);
    }
  }, [
    buildEditedScenario,
    editCharacterCount,
    editCharacterProfiles,
    editCharacterRoster,
    editCreativePlanText,
    editCreativeRevision,
    editCreativeWish,
    editGameplayLoops,
    editMapRegions,
    editPresetLocations,
    editRegionCount,
    editSelectedGameplayLoopId,
    isGeneratingCharacterProfiles,
    saveCharacterProfilesSnapshot,
    saveCreativeBriefSnapshot,
    settings,
    setEditCharacterProfiles,
    setEditCharacterRoster,
  ]);

  const expandRegionLocations = React.useCallback(
    async (region: ScenarioMapRegion, replaceExisting = false) => {
      const scenarioSnapshot = buildEditedScenario();
      if (!scenarioSnapshot || isExpandingMapRegion) return null;
      let expandedScenario = scenarioSnapshot;
      setMapBlueprintError("");
      setMapBlueprintMessage(
        replaceExisting
          ? `正在重新设计“${region.name}”的地点...`
          : `正在展开“${region.name}”区域地点...`,
      );
      setCreatorMapOperation("locations");
      setIsExpandingMapRegion(true);
      try {
        const result = await expandMapRegionLocations({
          scenario: scenarioSnapshot,
          settings,
          creatorBrief: "",
          targetRegion: region,
          currentLocations: editPresetLocations,
          currentRegions: editMapRegions,
          replaceExisting,
        });
        let nextRegions = normalizeMapRegions(editMapRegions);
        const normalizedNewLocations = ensureLocationRegionIds(
          normalizePresetLocationBlueprint(result.locations || []).map((location) => ({
            ...location,
            regionId: region.id,
            connections: [],
            generationMode: "text" as const,
          })),
          nextRegions,
        );
        if (replaceExisting && normalizedNewLocations.length === 0) {
          throw new Error("AI 没有返回可用地点，原有设计已保留。");
        }
        const nextLocations = replaceExisting
          ? mergeRegeneratedCreatorLocations(editPresetLocations, normalizedNewLocations, nextRegions)
          : mergePresetLocationsForWizard(editPresetLocations, normalizedNewLocations, nextRegions);
        const actualRegionLocationCount = nextLocations.filter(
          (location) => location.regionId === region.id,
        ).length;
        nextRegions = nextRegions.map((item) => item.id === region.id
          ? { ...item, plannedLocationCount: actualRegionLocationCount }
          : item);
        const additions = nextLocations.filter(
          (location) => !editPresetLocations.some((existing) => existing.id === location.id),
        );
        setEditMapRegions(nextRegions);
        setEditPresetLocations(nextLocations);
        const locationFields = deriveScenarioLocationFieldsFromBlueprint(nextLocations, {
          startingLocation: editStartingLocation,
          seedLocations: normalizeSeedLocations(editSeedLocationsText),
        });
        setEditStartingLocation(locationFields.startingLocation);
        setEditSeedLocationsText(locationFields.seedLocations.join("\n"));
        if (viewingScenario) {
          const saved = prepareScenarioForPlayOrSave({
            ...scenarioSnapshot,
            mapRegions: nextRegions,
            presetLocations: nextLocations,
            startingLocation: locationFields.startingLocation,
            seedLocations: locationFields.seedLocations,
          });
          saveScenarioSnapshot(saved);
          setViewingScenario(saved);
          expandedScenario = saved;
        }
        setMapBlueprintMessage(
          [
            replaceExisting
              ? `“${region.name}”已生成新的地点版本；原有地点、连接和图片结果保留，请先检查文字，再决定是否重新生成画面。`
              : `“${region.name}”已补充 ${additions.length} 个新地点。`,
            result.notes?.length ? result.notes.slice(0, 2).join("；") : "",
          ]
            .filter(Boolean)
            .join(" "),
        );
        return expandedScenario;
      } catch (error) {
        setMapBlueprintError((error as Error).message || "AI 区域地点展开失败。");
        return null;
      } finally {
        setIsExpandingMapRegion(false);
        setCreatorMapOperation(null);
      }
    },
    [
      buildEditedScenario,
      editMapRegions,
      editPresetLocations,
      editSeedLocationsText,
      editStartingLocation,
      isExpandingMapRegion,
      saveScenarioSnapshot,
      settings,
      setEditMapRegions,
      setEditPresetLocations,
      setEditSeedLocationsText,
      setEditStartingLocation,
      setViewingScenario,
      viewingScenario,
    ],
  );

  const generateRegionVisualBriefs = React.useCallback(
      async (region: ScenarioMapRegion, generationInstruction = "") => {
        if (visualBriefRegionId) return false;
        const scenarioSnapshot = buildEditedScenario();
        if (!scenarioSnapshot) return false;
        const regionLocations = (scenarioSnapshot.presetLocations || editPresetLocations).filter(
          (location) => location.regionId === region.id,
        );
        if (!regionLocations.length) {
          setMapBlueprintError(`“${region.name}”还没有地点，请先设计地点。`);
          return false;
        }
        const missingLocations = regionLocations.filter(location => !isLocationVisualBriefReady(location));
        const completingMissing = !generationInstruction.trim() && missingLocations.length > 0;
        const startingEditor = currentEditorSnapshotRef.current;
        const startingRevision = startingEditor && creatorWorldEditRevision(startingEditor);
        setMapBlueprintError("");
        setMapBlueprintMessage(`正在整理“${region.name}”的图片句...`);
        setVisualBriefRegionId(region.id);
        try {
          const result = await generateLocationVisualBriefs({
            scenario: scenarioSnapshot,
            settings,
            targetRegion: region,
            locations: completingMissing ? missingLocations : regionLocations,
            generationInstruction,
            acceptPartial: completingMissing,
          });
          const latest = currentEditorSnapshotRef.current;
          if (!latest || latest.id !== scenarioSnapshot.id
            || startingRevision && creatorWorldEditRevision(latest) !== startingRevision) {
            throw new Error("等待期间工程已有修改，本轮图片句未覆盖新内容，请按当前内容继续。");
          }
          const promptById = new globalThis.Map(
            result.briefs.map((brief) => [brief.id, brief.imagePromptHint.trim()]),
          );
          const nextLocations = (latest.presetLocations || []).map((location) => {
            const imagePromptHint = promptById.get(location.id);
            return imagePromptHint ? { ...location, imagePromptHint } : location;
          });
          setEditPresetLocations(nextLocations);
          const saved = prepareScenarioForPlayOrSave({
            ...latest,
            presetLocations: nextLocations,
          });
          saveScenarioSnapshot(saved);
          setViewingScenario(saved);
          const savedRevision = creatorWorldEditRevision(currentEditorSnapshotRef.current || saved);
          try {
            await waitForLocalScenarioLibrarySave();
          } catch (error) {
            throw new Error(`图片句保留在当前页面，但尚未确认保存到本机工程库：${(error as Error).message}`);
          }
          if (!currentEditorSnapshotRef.current
            || creatorWorldEditRevision(currentEditorSnapshotRef.current) !== savedRevision) {
            return false;
          }
          setMapBlueprintMessage(
            [
              `“${region.name}”的 ${result.briefs.length} 条图片句已保存。`,
              result.notes?.length ? result.notes.slice(0, 2).join("；") : "",
            ].filter(Boolean).join(" "),
          );
          if (result.failures?.length) {
            setMapBlueprintError(`还需补齐：${result.failures.map(failure => `${failure.name}：${failure.error}`).join("；")}`);
            return false;
          }
          return true;
        } catch (error) {
          if (currentEditorSnapshotRef.current?.id === scenarioSnapshot.id) {
            setMapBlueprintError((error as Error).message || "地点图片句生成失败。");
          }
          return false;
        } finally {
          setVisualBriefRegionId(null);
        }
      },
      [
        buildEditedScenario,
        editPresetLocations,
        saveScenarioSnapshot,
        settings,
        setEditPresetLocations,
        setViewingScenario,
        visualBriefRegionId,
      ],
    );

  const prepareCreatorLocationsAndRoutes = React.useCallback(async (
    instruction = "",
    phase: "all" | "connections" = "all",
    options: {
      scenarioOverride?: Scenario;
      forceRegenerate?: boolean;
      throwOnFailure?: boolean;
      parallel?: boolean;
    } = {},
  ) => {
    let scenarioSnapshot = options.scenarioOverride || buildEditedScenario();
    if (!scenarioSnapshot || isExpandingMapRegion || isGeneratingMapBlueprint
      || (scenarioSnapshot.mapRegions || editMapRegions).length === 0) return null;
    const editorSnapshotAtStart = currentEditorSnapshotRef.current;
    setMapBlueprintError("");
    setMapBlueprintMessage(
      phase === "all"
        ? "正在设计具体地点、各区域自然动线和全景画面说明..."
        : "正在按区域整理具体地点之间的路线与跨空间入口...",
    );
    setCreatorMapOperation(phase);
    setIsExpandingMapRegion(true);
    try {
      const forceRegenerate = options.forceRegenerate === true;
      const inheritedStructure = Array.isArray(scenarioSnapshot.creativeBrief?.worldDesignSceneLinks);
      let nextRegions = normalizeMapRegions(scenarioSnapshot.mapRegions || editMapRegions);
      let nextLocations = ensureSingleStartLocationForWizard(
            ensureLocationRegionIds(scenarioSnapshot.presetLocations || editPresetLocations, nextRegions),
          );
      const currentMapSpaces = scenarioSnapshot.mapSpaces || editMapSpaces;
      const currentMapPortals = scenarioSnapshot.mapPortals || editMapPortals;
      if (
        phase === "connections"
        && nextRegions.some((region) => !nextLocations.some((location) => location.regionId === region.id))
      ) {
        throw new Error("请先完成每个区域的地点文字设计，再整理地点连接。");
      }
      const locationCountRange = normalizeCreatorRegionLocationCountRange(
        scenarioSnapshot.creativeBrief?.regionLocationCountMin,
        scenarioSnapshot.creativeBrief?.regionLocationCountMax,
      );
      const expansionTargets = phase === "all" && !inheritedStructure
        ? nextRegions.filter((region) =>
            nextLocations.filter((location) => location.regionId === region.id).length
              < locationCountRange.min,
          )
        : [];
      const expansionFailures: string[] = [];
      let expandedRegionCount = 0;
      if (expansionTargets.length > 0) {
        setMapBlueprintMessage(
          `正在并发补齐 ${expansionTargets.length} 个区域的地点文字与内部连接，每个区域单独请求...`,
        );
        const expansionResults = await Promise.allSettled(
          expansionTargets.map(async (region) => ({
            region,
              result: await expandMapRegionLocations({
                scenario: {
                  ...scenarioSnapshot,
                  mapRegions: nextRegions,
                  presetLocations: nextLocations,
                },
                settings,
                creatorBrief: instruction.trim(),
                targetRegion: region,
                currentLocations: nextLocations,
                currentRegions: nextRegions,
                allowWebSearch: creatorWebSearchEnabled,
              }),
          })),
        );
        const latest = currentEditorSnapshotRef.current;
        if (editorSnapshotAtStart && (
          latest?.id !== editorSnapshotAtStart.id
          || JSON.stringify([
            latest?.mapRegions, latest?.presetLocations, latest?.mapSpaces, latest?.mapPortals,
            latest?.creativeBrief?.regionLocationCountMin, latest?.creativeBrief?.regionLocationCountMax,
          ]) !== JSON.stringify([
            editorSnapshotAtStart.mapRegions, editorSnapshotAtStart.presetLocations,
            editorSnapshotAtStart.mapSpaces, editorSnapshotAtStart.mapPortals,
            editorSnapshotAtStart.creativeBrief?.regionLocationCountMin,
            editorSnapshotAtStart.creativeBrief?.regionLocationCountMax,
          ])
        )) {
          throw new Error("等待期间工程、地图或地点数量要求已修改，本轮结果未写入；请按当前内容继续。");
        }
        if (latest && !options.scenarioOverride) scenarioSnapshot = latest;
        const expandedRegionIds = new Set<string>();
        expansionResults.forEach((settled, index) => {
          if (settled.status === "rejected") {
            expansionFailures.push(`${expansionTargets[index].name}：${settled.reason instanceof Error ? settled.reason.message : String(settled.reason)}`);
            return;
          }
          const { region, result } = settled.value;
          try {
            const existingById = new globalThis.Map(nextLocations.map((location) => [location.id, location]));
            const additions = (result.locations || []).filter((location) =>
              !existingById.has(location.id)
              && !nextLocations.some((existing) => existing.regionId === region.id
                && normalizeWizardKey(existing.name) === normalizeWizardKey(location.name)),
            );
            const additionIds = new Set(additions.map((location) => location.id));
            if (additionIds.size !== additions.length
              || new Set(additions.map((location) => normalizeWizardKey(location.name))).size !== additions.length) {
              throw new Error("返回的新增地点有重复编号或名称，已保留原地点");
            }
            const merged = mergePresetLocationsForWizard(
              nextLocations,
              additions.map((location) => ({
                ...location,
                regionId: region.id,
                connections: (location.connections || []).filter((id) => additionIds.has(id)),
                generationMode: "text" as const,
              })),
              nextRegions,
            ).map((location) => existingById.get(location.id) || location);
            const actual = merged.filter((location) => location.regionId === region.id).length;
            if (actual < locationCountRange.min || actual > locationCountRange.max) {
              expansionFailures.push(`${region.name}：返回后共 ${actual} 个地点，不在 ${locationCountRange.min}～${locationCountRange.max} 个范围内，已保留原地点`);
              return;
            }
            nextLocations = merged;
            expandedRegionIds.add(region.id);
          } catch (error) {
            expansionFailures.push(`${region.name}：${error instanceof Error ? error.message : String(error)}`);
          }
        });
        expandedRegionCount = expandedRegionIds.size;
        nextRegions = nextRegions.map((region) => expandedRegionIds.has(region.id)
          ? {
              ...region,
              plannedLocationCount: nextLocations.filter(
                (location) => location.regionId === region.id,
              ).length,
            }
          : region);
        if (expansionFailures.length > 0 && expandedRegionCount === 0) {
          setMapBlueprintMessage("本轮没有可保存的合格地点，原工程内容全部保留。");
          throw new Error(`地点设计有 ${expansionFailures.length} 个区域失败：${expansionFailures.join("；")}`);
        }
      }

      const expandedLocationFields = deriveScenarioLocationFieldsFromBlueprint(nextLocations, {
        startingLocation: scenarioSnapshot.startingLocation,
        seedLocations: scenarioSnapshot.seedLocations,
      });
      const expandedScenario = prepareScenarioForPlayOrSave({
        ...scenarioSnapshot,
        ...(expandedRegionCount > 0 ? {
          creativeBrief: { ...scenarioSnapshot.creativeBrief, creatorDraft: true },
        } : {}),
        mapRegions: nextRegions,
        presetLocations: nextLocations,
        startingLocation: expandedLocationFields.startingLocation,
        seedLocations: expandedLocationFields.seedLocations,
      });
      latestMapRegionsRef.current = nextRegions;
      setEditMapRegions(nextRegions);
      setEditPresetLocations(nextLocations);
      setEditStartingLocation(expandedLocationFields.startingLocation);
      setEditSeedLocationsText(expandedLocationFields.seedLocations.join("\n"));
      saveScenarioSnapshot(expandedScenario);
      setViewingScenario(expandedScenario);
      scenarioSnapshot = expandedScenario;
      if (expansionFailures.length > 0) {
        setMapBlueprintMessage(`已保存 ${expandedRegionCount} 个区域的合格地点为工作草稿；再次点击只补地点数不足的区域，暂不生成连接和画面说明。`);
        throw new Error(`地点设计有 ${expansionFailures.length} 个区域失败：${expansionFailures.join("；")}`);
      }

      const existingGraphIssues = validateCreatorLocationGraph(
        nextRegions,
        nextLocations,
        currentMapPortals,
      );
      if (inheritedStructure && existingGraphIssues.length) {
        throw new Error("世界结构的连接尚未完成，请回到世界设计继续连接；场景制作不会重写区域或场景名单。");
      }
      const existingBriefsReady = nextLocations.every(isLocationVisualBriefReady);
      if (!forceRegenerate && existingGraphIssues.length === 0 && existingBriefsReady) {
        setMapBlueprintMessage(`已保留 ${nextRegions.length} 个区域、${nextLocations.length} 个地点和现有连接，没有重复调用模型。`);
        return expandedScenario;
      }

      const routeEditorAtStart = currentEditorSnapshotRef.current;
      const revision = options.parallel
        ? (value: Scenario) => creatorParallelRevision(value, "briefs") : creatorWorldEditRevision;
      const routeEditorRevision = routeEditorAtStart && revision(routeEditorAtStart);
      const assertRouteEditorUnchanged = () => {
        const latest = currentEditorSnapshotRef.current;
        if (!latest || latest.id !== scenarioSnapshot.id
          || routeEditorRevision && revision(latest) !== routeEditorRevision) {
          throw new Error("等待期间工程已有修改，本轮连接和图片句未覆盖新内容，请按当前内容继续。");
        }
        return latest;
      };
      let nextSpaces = normalizeScenarioMapSpaces(currentMapSpaces);
      let nextPortals = normalizeScenarioMapPortals(currentMapPortals, nextSpaces, nextLocations);
      let connectionWarning = "";
      if (existingGraphIssues.length > 0 || forceRegenerate && !inheritedStructure) {
        setMapBlueprintMessage("全部区域地点已经准备完成，正在让各区域分别规划自然动线，再配对区域入口...");
        const connected = await generateMapBlueprintDraft({
              scenario: {
                ...scenarioSnapshot,
                mapRegions: nextRegions,
                presetLocations: nextLocations,
                mapSpaces: currentMapSpaces,
                mapPortals: currentMapPortals,
              },
              settings,
              creatorBrief: instruction.trim(),
              currentRegions: nextRegions,
              currentLocations: nextLocations,
              connectionOnly: true,
            });
        assertRouteEditorUnchanged();
        const connectedLocationById = new globalThis.Map(
          (connected.locations || []).map((location) => [location.id, location]),
        );
        nextLocations = ensureSingleStartLocationForWizard(nextLocations.map((location) => {
          const returned = connectedLocationById.get(location.id);
          return returned
            ? {
                ...location,
                connections: returned.connections || [],
                connectionRole: returned.connectionRole || location.connectionRole,
                generationMode: returned.generationMode || location.generationMode,
              }
            : location;
        }));
        nextSpaces = normalizeScenarioMapSpaces(
          connected.mapSpaces?.length ? connected.mapSpaces : currentMapSpaces,
        );
        nextPortals = normalizeScenarioMapPortals(
          connected.mapPortals,
          nextSpaces,
          nextLocations,
        );
        const remainingConnectionIssues = validateCreatorLocationGraph(
          nextRegions,
          nextLocations,
          nextPortals,
        );
        if (remainingConnectionIssues.length > 0) {
          connectionWarning = `连接验收暂未覆盖全部地点，但已保存当前路线；先继续生成图片，之后可单独补齐连接。${remainingConnectionIssues.slice(0, 2).join("；")}`;
          setMapBlueprintMessage(`${connectionWarning} 正在并发补齐各区域的全景画面说明...`);
        }
      }

      const visualTargetLocationIds = new Set(nextLocations
        .filter(location => forceRegenerate || !isLocationVisualBriefReady(location))
        .map(location => location.id));
      const visualTargets = nextRegions.filter((region) =>
        nextLocations.some((location) =>
          location.regionId === region.id &&
          visualTargetLocationIds.has(location.id),
        ),
      );
      setMapBlueprintMessage(
        visualTargets.length
          ? `路线已经建立，正在并发补齐 ${visualTargets.length} 个区域的全景画面说明...`
          : "路线已经建立，已有全景画面说明全部保留。",
      );
      const visualBatches = groupCreatorRegions(visualTargets);
      setLiveBriefLocationIds(new Set());
      const visualResults = await Promise.allSettled(visualBatches.map(async (regions) => {
        const result = await generateLocationVisualBriefs({
          scenario: {
            ...scenarioSnapshot,
            mapRegions: nextRegions,
            presetLocations: nextLocations,
            mapSpaces: nextSpaces,
            mapPortals: nextPortals,
          },
          settings,
          targetRegion: regions[0],
          targetRegions: regions,
          locations: nextLocations.filter((location) => regions.some(region => location.regionId === region.id)
            && visualTargetLocationIds.has(location.id)),
          generationInstruction: instruction,
          acceptPartial: !forceRegenerate && !instruction.trim(),
          parallelTransport: true,
        });
        const written = result.briefs.filter(brief => visualTargetLocationIds.has(brief.id) && brief.imagePromptHint.trim()).map(brief => brief.id);
        setLiveBriefLocationIds(current => new Set([...current, ...written]));
        return { regions, result };
      }));
      scenarioSnapshot = assertRouteEditorUnchanged();
      const visualFailures: string[] = [];
      const promptById = new globalThis.Map<string, string>();
      visualResults.forEach((settled, index) => {
        if (settled.status === "rejected") {
          visualFailures.push(`${visualBatches[index].map(region => region.name).join("、")}：${settled.reason instanceof Error ? settled.reason.message : String(settled.reason)}`);
          return;
        }
        settled.value.result.briefs.forEach((brief) => {
          if (visualTargetLocationIds.has(brief.id) && brief.imagePromptHint.trim()) {
            promptById.set(brief.id, brief.imagePromptHint.trim());
          }
        });
        visualFailures.push(...(settled.value.result.failures || []).map(
          failure => `${failure.name}：${failure.error}`,
        ));
      });
      nextLocations = nextLocations.map((location) => ({
        ...location,
        imagePromptHint: promptById.get(location.id) || location.imagePromptHint,
      }));
      const locationFields = deriveScenarioLocationFieldsFromBlueprint(nextLocations, {
        startingLocation: scenarioSnapshot.startingLocation,
        seedLocations: scenarioSnapshot.seedLocations,
      });
      const routeChangedLocationIds = findCreatorConnectionChangeLocationIds(
        scenarioSnapshot.presetLocations || [],
        nextLocations,
        scenarioSnapshot.mapPortals || [],
        nextPortals,
      );
      const prepared = prepareScenarioForPlayOrSave({
        ...scenarioSnapshot,
        mapRegions: nextRegions,
        presetLocations: nextLocations,
        mapSpaces: nextSpaces,
        mapPortals: nextPortals,
        startingLocation: locationFields.startingLocation,
        seedLocations: locationFields.seedLocations,
      });
      const saved = prepared;
      latestMapRegionsRef.current = nextRegions;
      latestMapSpacesRef.current = nextSpaces;
      latestMapPortalsRef.current = nextPortals;
      setEditMapRegions(nextRegions);
      setEditPresetLocations(nextLocations);
      setEditMapSpaces(nextSpaces);
      setEditMapPortals(nextPortals);
      setEditStartingLocation(locationFields.startingLocation);
      setEditSeedLocationsText(locationFields.seedLocations.join("\n"));
      saveScenarioSnapshot(saved);
      setLiveBriefLocationIds(new Set());
      setViewingScenario(saved);
      setExpandedCreatorRegionIds(new Set(nextRegions.map((region) => region.id)));
      const savedRevision = revision(currentEditorSnapshotRef.current || saved);
      try {
        await waitForLocalScenarioLibrarySave();
      } catch (error) {
        throw new Error(`成功内容保留在当前页面，但尚未确认保存到本机工程库：${(error as Error).message}`);
      }
      if (!currentEditorSnapshotRef.current
        || revision(currentEditorSnapshotRef.current) !== savedRevision) {
        return null;
      }
      if (visualFailures.length) {
        setMapBlueprintMessage(`本轮已保存 ${promptById.size} 条图片句；未完成的地点保留原内容。`);
        throw new Error(`成功内容已经保存；这些区域的画面说明需重试：${visualFailures.join("；")}`);
      }
      setMapBlueprintMessage(
        [
          connectionWarning,
          routeChangedLocationIds.length
            ? `已完成 ${nextRegions.length} 个区域、${nextLocations.length} 个地点；${routeChangedLocationIds.length} 个连接端点的连接已更新，已有场景和图片保留。`
            : `已完成 ${nextRegions.length} 个区域、${nextLocations.length} 个地点。`,
        ].filter(Boolean).join(" "),
      );
      return currentEditorSnapshotRef.current;
    } catch (error) {
      if (currentEditorSnapshotRef.current?.id === scenarioSnapshot.id) {
        setMapBlueprintError((error as Error).message || "地点与路线设计失败。");
      }
      if (options.throwOnFailure) throw error;
      return null;
    } finally {
      setIsExpandingMapRegion(false);
      setCreatorMapOperation(null);
    }
  }, [
    buildEditedScenario,
    creatorWebSearchEnabled,
    editMapPortals,
    editMapRegions,
    editMapSpaces,
    editPresetLocations,
    isExpandingMapRegion,
    isGeneratingMapBlueprint,
    saveScenarioSnapshot,
    settings,
    setEditMapRegions,
    setEditPresetLocations,
    setEditSeedLocationsText,
    setEditStartingLocation,
    setViewingScenario,
  ]);

  const regenerateCreatorStage = async (target: CreatorWorldDesignTarget) => {
    if (worldDesignRunRef.current || creatorMapOperation) return;
    const source = buildEditedScenario();
    if (!source) return;
    const revision = creatorWorldEditRevision(source);
    const unchanged = () => {
      const latest = currentEditorSnapshotRef.current;
      if (!latest || latest.id !== source.id || creatorWorldEditRevision(latest) !== revision) {
        throw new Error("生成期间工程已改变，本轮候选没有覆盖你的编辑。");
      }
    };
    worldDesignRunRef.current = true;
    setWorldDesignBusy(true);
    setMapBlueprintError("");
    setMapBlueprintMessage("正在重新生成，通过检查后自动更新；生成失败不替换原内容...");
    let applied = false;
    let persisted = false;
    try {
      let candidate: Scenario = source;
      if (target === "scenes") {
        const input = sceneRedesignInput(source);
        const previous = creatorStageDraftRef.current;
        const draft = previous?.sourceId === source.id && previous.revision === revision ? previous.draft : undefined;
        input.creativeBrief = { ...input.creativeBrief, worldDesignConnectedDraft: draft };
        input.presetLocations = draft?.plans.flatMap(plan => plan.locations) || [];
        const plans = new globalThis.Map((draft?.plans || []).map(plan => [plan.regionId, plan]));
        const inputKey = connectedSceneInputKey(buildConnectedSceneInput(input));
        let completed = 0;
        let received = false;
        await generateConnectedWorldScenes(input, settings, event => {
          unchanged();
          if (event.type === "region") {
            plans.set(event.plan.regionId, event.plan);
            creatorStageDraftRef.current = { sourceId: source.id, revision,
              draft: { inputKey, plans: [...plans.values()] } };
            completed++;
            setMapBlueprintMessage(`场景与连接：已完成 ${completed}/${source.mapRegions?.length} 个区域，全部通过后自动更新。`);
          } else if (event.type === "progress") {
            const name = source.mapRegions?.find(r => r.id === event.regionId)?.name || "";
            setMapBlueprintMessage(`已完成 ${completed}/${source.mapRegions?.length}；${name}${event.phase === "repairing" ? "正在修正" : event.phase === "retrying" ? "正在重试" : "正在设计"}...`);
          } else if (event.type === "complete") {
            candidate = prepareSceneRedesign(source, event);
            received = true;
          }
        });
        if (!received) throw new Error("未收到完整候选，原工程未改变。");
      } else if (target === "foundation") {
        const result = await generateCreativeWorldPlan({
          scenario: source, settings, wish: source.creativeBrief?.wish || editCreativeWish,
          gameplayLoops: editGameplayLoops, selectedGameplayLoopId: editSelectedGameplayLoopId,
          recommendRegionCount: false,
        });
        candidate = {
          ...source,
          description: result.description || source.description,
          systemPrompt: result.systemPrompt || source.systemPrompt,
          creativeBrief: { ...source.creativeBrief,
            planText: result.planText,
            worldSpaceStructure: result.worldSpaceStructure || source.creativeBrief?.worldSpaceStructure,
            worldCharacterStructure: result.worldCharacterStructure || source.creativeBrief?.worldCharacterStructure,
            worldEditPendingVisuals: { regionIds: (source.mapRegions || []).map(r => r.id),
              locationIds: (source.presetLocations || []).map(l => l.id) },
          },
        };
      } else {
        const result = await generateConnectedRegionPlan({
          ...source, creativeBrief: { ...source.creativeBrief, regionResearchCheckpoint: undefined },
        }, settings, source.creativeBrief?.regionPlanInstruction || mapBlueprintBrief, event => {
          if (event.type === "progress") setMapBlueprintMessage(event.message);
        });
        // Existing scene ownership must survive a regional replan.
        const regionIds = new globalThis.Map(result.regions.map(r => [r.id,
          source.mapRegions?.find(old => old.name === r.name)?.id || r.id]));
        const spaceIds = new globalThis.Map(result.mapSpaces.map(s => [s.id,
          source.mapSpaces?.find(old => old.name === s.name)?.id || s.id]));
        const regions = result.regions.map(r => ({ ...r, id: regionIds.get(r.id)!,
          conceptImages: source.mapRegions?.find(old => old.id === regionIds.get(r.id))?.conceptImages || r.conceptImages,
          mapSpaceId: r.mapSpaceId ? spaceIds.get(r.mapSpaceId) || r.mapSpaceId : r.mapSpaceId,
          parentRegionId: r.parentRegionId ? regionIds.get(r.parentRegionId) || r.parentRegionId : undefined,
          parentRegionIds: r.parentRegionIds?.map(id => regionIds.get(id) || id),
          connectedRegionIds: r.connectedRegionIds?.map(id => regionIds.get(id) || id),
        }));
        if ((source.presetLocations || []).some(l => !regions.some(r => r.id === l.regionId))) {
          throw new Error("新区域名单无法承接部分已有场景。为避免丢失素材，本次未替换；请先在文字编辑中明确处理这些场景的归属。");
        }
        candidate = { ...source, mapRegions: regions,
          mapSpaces: result.mapSpaces.map(s => ({ ...s, id: spaceIds.get(s.id)!,
            parentSpaceId: s.parentSpaceId ? spaceIds.get(s.parentSpaceId) || s.parentSpaceId : undefined,
            parentLocationId: source.mapSpaces?.find(old => old.id === spaceIds.get(s.id))?.parentLocationId,
          })),
          creativeBrief: { ...source.creativeBrief, regionResearchCheckpoint: undefined,
            regionCatalog: result.regionCatalog ? { ...result.regionCatalog,
              regions: result.regionCatalog.regions.map(r => ({ ...r, id: regionIds.get(r.id) || r.id,
                mapSpaceId: spaceIds.get(r.mapSpaceId) || r.mapSpaceId })),
              mapSpaces: result.regionCatalog.mapSpaces.map(s => ({ ...s, id: spaceIds.get(s.id) || s.id,
                parentSpaceId: s.parentSpaceId ? spaceIds.get(s.parentSpaceId) || s.parentSpaceId : undefined })),
            } : undefined, regionPlanReview: result.planningReview,
            regionCount: regions.length,
            worldDesignPassages: result.passages.map(p => ({ ...p,
              sourceRegionId: regionIds.get(p.sourceRegionId)!,
              targetRegionId: regionIds.get(p.targetRegionId)! })),
            worldDesignConnectedDraft: undefined, worldDesignConnectionDraft: undefined,
            worldEditPendingVisuals: { regionIds: regions.map(r => r.id),
              locationIds: (source.presetLocations || []).map(l => l.id) },
          },
        };
        const issues = validateCreatorLocationGraph(regions, candidate.presetLocations || [], candidate.mapPortals || []);
        if (candidate.presetLocations?.length && issues.length) throw new Error(`新区域与已有场景不兼容，未替换：${issues.join("；")}`);
        const structureIssues = validateCreatorWorldEditStructure(source, candidate);
        if (structureIssues.length) throw new Error(`新区域存在结构引用问题，未替换：${structureIssues.join("；")}`);
      }
      unchanged();
      if (target === "foundation") {
        setEditDesc(candidate.description || "");
        setEditPrompt(candidate.systemPrompt || "");
        setEditCreativePlanText(candidate.creativeBrief?.planText || "");
        setEditWorldSpaceStructure(candidate.creativeBrief?.worldSpaceStructure || "");
        setEditWorldCharacterStructure(candidate.creativeBrief?.worldCharacterStructure || "");
      }
      setEditRegionCount(candidate.mapRegions?.length || 0);
      const updated = commitCreatorLocationScenario(candidate, [], target === "scenes"
        ? "场景与连接已更新，正在保存并生成新版作画说明；旧图片待更新。"
        : "重新生成已应用，相关图片已标记待更新，人物未重新生成。");
      applied = true;
      await waitForLocalScenarioLibrarySave();
      persisted = true;
      creatorStageDraftRef.current = null;
      if (target === "scenes") await completeCreatorVisualBriefs(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (applied) {
        setMapBlueprintError(`${message} ${persisted
          ? "新内容已保存，作画说明尚未完成；请继续生成作画说明。"
          : "新内容已更新到当前页面，但未确认保存成功；尚未生成作画说明，请先保存工程。"}`);
        setMapBlueprintMessage("本次没有生成图片，旧图片仍待更新。");
      } else {
        setMapBlueprintError(`${message} 原工程和已有素材保留。`);
        const retained = target === "scenes" ? creatorStageDraftRef.current?.draft?.plans.length || 0 : 0;
        setMapBlueprintMessage(retained ? `本页保留 ${retained} 个成功区域；同一工程再次点击只补失败区域，原工程未替换。` : "");
      }
    } finally {
      worldDesignRunRef.current = false;
      setWorldDesignBusy(false);
    }
  };

  const generateWorldDesign = React.useCallback(async (restartScenes = false) => {
    if (worldDesignRunRef.current || creatorMapOperation) return;
    const original = buildEditedScenario();
    if (!original) return;
    if (restartScenes) {
      if (Object.keys(collectCreatorOpeningSceneImagesByLocationId(original)).length
        || original.characterProfiles?.length || original.creativeBrief?.characterRoster?.length
        || original.creativeBrief?.worldDesign?.planningMode !== "connected") {
        setMapBlueprintError("已有图片或旧版工程请使用局部修改，未重置场景。");
        return;
      }
      const restarted: Scenario = { ...original, presetLocations: [], mapPortals: [],
        startingLocation: "", seedLocations: [], openingScenes: [],
        creativeBrief: { ...original.creativeBrief, creatorDraft: true, worldDesignTarget: "scenes", worldDesignSceneLinks: undefined,
          worldDesignConnectedDraft: undefined, worldDesignConnectionDraft: undefined,
          worldDesign: { wish: original.creativeBrief?.wish || "", phase: "locations", planningMode: "connected" } } };
      worldDesignRunRef.current = true;
      setWorldDesignBusy(true);
      try {
        setEditPresetLocations([]);
        setEditMapPortals([]);
        setEditStartingLocation("");
        setEditSeedLocationsText("");
        latestMapPortalsRef.current = [];
        const saved = persistScenarioSnapshot(restarted);
        await waitForLocalScenarioLibrarySave();
        if (!saved || currentEditorSnapshotRef.current?.id !== original.id) return;
        await finishConnectedWorld(saved, true);
      }
      catch (error) {
        setMapBlueprintError(error instanceof Error ? error.message : String(error));
        return;
      }
      finally { worldDesignRunRef.current = false; setWorldDesignBusy(false); }
    }
    const structureReady = original.creativeBrief?.worldDesign?.phase === "complete"
      && original.creativeBrief.worldDesign.wish.trim() === (original.creativeBrief.wish || "").trim()
      && validateCreatorLocationGraph(original.mapRegions || [], original.presetLocations || [], original.mapPortals || []).length === 0;
    if (!restartScenes && !structureReady) await generateWorldStructure();
    if (!restartScenes && worldDesignTarget !== "scenes") return;
    const latest = currentEditorSnapshotRef.current;
    if (latest?.id !== original.id || latest.creativeBrief?.worldDesign?.phase !== "complete"
      || latest.creativeBrief.worldDesign.wish.trim() !== (latest.creativeBrief.wish || "").trim()) return;
    if (isCreatorWorldDesignTargetComplete(latest, "scenes")) return;
    worldDesignRunRef.current = true;
    setWorldDesignBusy(true);
    try {
      setCreativePlanMessage("场景和连接已保存，正在完成作画说明...");
      const prepared = await prepareCreatorLocationsAndRoutes("", "all", { scenarioOverride: latest });
      if (prepared && isCreatorWorldDesignTargetComplete(prepared, "scenes")) {
        setCreativePlanMessage("场景文字规划已完成：介绍、连接与作画说明均已保存。");
        setMapBlueprintMessage("场景文字规划已完成，可以选择区域生成图片。");
        setCreatorGuideStep(2);
      }
    } finally {
      worldDesignRunRef.current = false;
      setWorldDesignBusy(false);
    }
  }, [buildEditedScenario, creatorMapOperation, generateWorldStructure, prepareCreatorLocationsAndRoutes, worldDesignTarget, persistScenarioSnapshot, finishConnectedWorld]);

  // RULES G39 (owner 2026-11-07: "地图块可以是后台任务"): in the studio, map tiles are drawn
  // alongside the scene panoramas instead of after them. Tiles only need the place list, so
  // they start at once; results are merged field by field into whatever the latest project is.
  const [studioMapsMessage, setStudioMapsMessage] = React.useState("");
  const studioMapsRunningRef = React.useRef<Set<string>>(new Set());
  const drawStudioMapsInBackground = React.useCallback(async (requestedRegionIds: string[], base: Scenario) => {
    const jobKey = (id: string) => JSON.stringify([base.id, id]);
    const regionIds = requestedRegionIds.filter(id => !studioMapsRunningRef.current.has(jobKey(id)));
    if (!regionIds.length) return;
    regionIds.forEach(id => studioMapsRunningRef.current.add(jobKey(id)));
    setStudioMapsMessage(`地图块在后台画（${studioMapsRunningRef.current.size} 块），场景画好就能先看`);
    try {
      const result = await generateCreatorIllustratedMapsOnly({
        scenario: base, settings, regionIds, reuseExistingIllustratedMaps: true,
        onProgress: (progress) => setStudioMapsMessage(`地图块：${progress.message}`),
      });
      const done = result.report.generatedIllustratedMapRegionIds;
      if (done.length) {
        const viewing = latestViewingScenarioRef.current;
        const stored = latestScenariosRef.current.find(item => item.id === base.id);
        const latest = viewing ? currentEditorSnapshotRef.current : stored;
        if ((viewing && viewing.id !== base.id) || !stored || !latest || !sameStudioMapInputs(base, latest)) {
          throw new Error("工程或地图已改变，未覆盖新版本");
        }
        const merged = applyCreatorVisualAssetResults(latest, result.report, result.illustratedRegionMaps);
        if (viewing) persistScenarioSnapshot(merged, { throwOnError: true });
        else persistBackgroundScenario(merged);
        await waitForLocalScenarioLibrarySave();
      }
      if (result.report.illustratedMapFailures.length) {
        setMapBlueprintMessage(`有地图块没画好：${result.report.illustratedMapFailures.slice(0, 2).join("；")}。再点「画」只补没画好的。`);
      }
    } catch (error) {
      setMapBlueprintMessage(`地图块没画好：${error instanceof Error ? error.message : String(error)}。再点「画」只补没画好的。`);
    } finally {
      regionIds.forEach(id => studioMapsRunningRef.current.delete(jobKey(id)));
      setStudioMapsMessage(studioMapsRunningRef.current.size ? `地图块在后台画（${studioMapsRunningRef.current.size} 块）` : "");
    }
  }, [persistBackgroundScenario, persistScenarioSnapshot, settings]);

  const generateCreatorScenesAndMaps = React.useCallback(async (
    requestedRegionIds: string[],
    scenarioOverride?: Scenario,
    resumeOnly = false,
    mapsInBackground = false,
  ) => {
    let scenarioSnapshot = scenarioOverride || buildEditedScenario();
    if (!scenarioSnapshot) return false;
    // RULES S5/G35: a region whose connector waited for this batch is completed in the same click.
    const connectorStatus = creatorConnectorBatchStatus(scenarioSnapshot, requestedRegionIds);
    const regionIds = [...new Set([...requestedRegionIds, ...connectorStatus.catchUpRegionIds])];
    if (isGeneratingSelectedRegions || !regionIds.length) {
      if (!regionIds.length) setMapBlueprintError("请先勾选至少一个要生成的区域。");
      return false;
    }
    const graphIssues = validateCreatorLocationGraph(
      scenarioSnapshot.mapRegions || [],
      scenarioSnapshot.presetLocations || [],
      scenarioSnapshot.mapPortals || [],
    );
    if (resumeOnly && graphIssues.length) {
      setMapBlueprintError(`请先修正世界方案的连接：${graphIssues[0]}`);
      return false;
    }
    const connectionWarning = graphIssues.length
      ? `连接仍有待补齐，但不阻断本次生图：${graphIssues[0]}`
      : "";
    // Only the regions the player ticked must be written. Other regions may
    // still be names on the map (RULES: one place at a time).
    const missingBriefs = (scenarioSnapshot.presetLocations || []).filter(
      (location) => regionIds.includes(location.regionId || "")
        && !isLocationVisualBriefReady(location),
    );
    if (missingBriefs.length) {
      setMapBlueprintError(`本次选中的区域还有 ${missingBriefs.length} 个地点缺少全景画面说明。`);
      return false;
    }
    setIsGeneratingSelectedRegions(true);
    setMapBlueprintError("");
    setOpeningWorldGenerationError("");
    if (connectionWarning) setMapBlueprintMessage(connectionWarning);
    const failures: string[] = [];
    const selectedRegions = regionIds
      .map((regionId) => scenarioSnapshot?.mapRegions?.find((item) => item.id === regionId))
      .filter(Boolean);
    try {
      const missingRegionIds = regionIds.filter(
        (regionId) => !scenarioSnapshot.mapRegions?.some((item) => item.id === regionId),
      );
      if (missingRegionIds.length) {
        throw new Error(`区域不存在：${missingRegionIds.join("、")}`);
      }
      const selectedLocationIds = new Set(
        (scenarioSnapshot.presetLocations || [])
          .filter((location) => regionIds.includes(location.regionId || ""))
          .map((location) => location.id),
      );
      const batch = getCreatorSceneBatchMode(scenarioSnapshot, regionIds, resumeOnly);
      const { mapUpgradeRegionIds, resumePartialAssets } = batch;
      setOpeningWorldGenerationMessage(`正在${batch.label}...`);
      // The same button resumes partial work; full legacy-map selection upgrades maps only.
      if (mapUpgradeRegionIds.length || (!resumeOnly && !resumePartialAssets)) {
        scenarioSnapshot = saveScenarioSnapshot(markCreatorVisualsPending(
          scenarioSnapshot,
          mapUpgradeRegionIds.length ? [] : [...selectedLocationIds],
          // Studio reuses complete tiles. Do not mark those pending on a panorama redraw.
          mapUpgradeRegionIds.length ? mapUpgradeRegionIds : mapsInBackground ? [] : regionIds,
        )) || scenarioSnapshot;
        await waitForLocalScenarioLibrarySave();
      }
      if (mapsInBackground) {
        const latest = latestViewingScenarioRef.current ? currentEditorSnapshotRef.current
          : latestScenariosRef.current.find(item => item.id === scenarioSnapshot.id);
        if (!latest || !sameDrawingSnapshot(scenarioSnapshot, latest, true)) {
          throw new Error("准备绘制时工程已有新修改，请确认后重试。");
        }
        void drawStudioMapsInBackground(requestedRegionIds, latest);
      }
      const generated = await generateOpeningWorld("all", null, {
        throwOnError: true,
        bypassBusyGuard: true,
        mirrorProgressToCreatorWizard: true,
        useCreatorMapAsSourceOfTruth: true,
        scenarioOverride: scenarioSnapshot,
        sceneOnly: true,
        generateIllustratedMap: !mapsInBackground,
        ignoreBackgroundMapTiles: mapsInBackground,
        reuseExistingSceneImages: batch.mode !== "redraw",
        reuseExistingIllustratedMaps: true,
        markCreatorReady: false,
        regionIds,
        onWarnings: (warnings) => failures.push(...warnings),
      });
      if (!generated) throw new Error("所选区域没有返回可保存结果。");
      scenarioSnapshot = generated;
      const generatedImages = collectCreatorOpeningSceneImagesByLocationId(scenarioSnapshot);
      const illustratedRegionIds = new Set(
        (mergeWorldExtensionsForCreatorOpenings(scenarioSnapshot).illustratedRegionMaps || [])
          .filter((tile) => Boolean(tile.imageUrl))
          .map((tile) => tile.regionId),
      );
      const allSceneAssetsReady = (scenarioSnapshot.presetLocations || []).every(
        (location) => Boolean(generatedImages[location.id]?.url),
      );
      const allMapsReady = (scenarioSnapshot.mapRegions || []).every(
        (region) => illustratedRegionIds.has(region.id),
      );
      const pendingVisuals = scenarioSnapshot.creativeBrief?.worldEditPendingVisuals;
      const hasPendingVisuals = Boolean(pendingVisuals?.locationIds.length || pendingVisuals?.regionIds.length);

      const pendingBlocksAssembly = mapsInBackground ? Boolean(pendingVisuals?.locationIds.length) : hasPendingVisuals;
      if (allSceneAssetsReady && (allMapsReady || mapsInBackground) && !pendingBlocksAssembly) {
        setOpeningWorldGenerationMessage("所有区域图片已经齐全，正在整理全世界的双向入口...");
        try {
          const assembled = await generateOpeningWorld("all", null, {
            throwOnError: true,
            bypassBusyGuard: true,
            mirrorProgressToCreatorWizard: true,
            useCreatorMapAsSourceOfTruth: true,
            scenarioOverride: scenarioSnapshot,
            sceneOnly: true,
            generateIllustratedMap: !mapsInBackground,
            ignoreBackgroundMapTiles: mapsInBackground,
            reuseExistingSceneImages: true,
            reuseExistingIllustratedMaps: true,
            markCreatorReady: false,
            onWarnings: (warnings) => failures.push(...warnings),
          });
          if (assembled) scenarioSnapshot = assembled;
        } catch (error) {
          failures.push(`跨区域入口：${(error as Error).message || "整理失败"}`);
        }
      }

      const previewIssues = validateCreatorScenePreview(scenarioSnapshot);
      // A connector still waiting for the other end's region is expected, not an error.
      const waitingNames = creatorConnectorBatchStatus(scenarioSnapshot, regionIds).waiting
        .map(id => scenarioSnapshot.presetLocations?.find(location => location.id === id)?.name || "")
        .filter(Boolean);
      const selectedIssues = regionIds.flatMap((regionId) =>
        validateCreatorRegionScenePreview(scenarioSnapshot, regionId),
      ).filter(issue => !waitingNames.some(name => issue === `${name}还没有可预览的全景`));
      if (selectedIssues.length && !failures.length) failures.push(...selectedIssues);
      if (waitingNames.length) {
        setMapBlueprintMessage(`连接场景“${waitingNames.join("、")}”要等另一头的区域画好后再画，到时点「画」会一起补上。`);
      }
      // The one-screen studio has no "next step"; the old step prompt only belongs to the classic editor.
      const inStudio = !creatorDetailedMode && !creatorLegacyUi;
      if (!previewIssues.length && !failures.length && !resumeOnly && !inStudio) {
        setPendingCreatorAdvance({
          title: "地点、场景与地图已经生成",
          message: "空场景、双向入口和绘卷地图已经保存。可以留在本步骤进入空场景检查，也可以继续按这些真实地点设计人物。",
          nextStep: 4,
          nextLabel: "设计人物",
        });
      }
      const completionMessage = failures.length
        ? "已保存本批成功素材，所选区域仍有未完成项；再次生成只补缺项。"
        : previewIssues.length
          ? `${connectionWarning ? `${connectionWarning} ` : ""}本批已保存 ${selectedRegions.length} 个区域；继续勾选其余区域即可补齐。`
          : `${connectionWarning ? `${connectionWarning} ` : ""}全部场景和绘卷已经完成。`;
      setOpeningWorldGenerationMessage(completionMessage);
      setCreatorWizardMessage(completionMessage);
      setOpeningWorldGenerationError([...new Set(failures)].join("；"));
      return failures.length === 0 && (!resumeOnly || previewIssues.length === 0);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setOpeningWorldGenerationError(message);
      setOpeningWorldGenerationMessage("本批未完成，已保存的素材保留。");
      setCreatorWizardMessage("本批未完成，已保存的素材保留。");
      return false;
    } finally {
      setIsGeneratingSelectedRegions(false);
    }
  }, [
    buildEditedScenario,
    creatorDetailedMode,
    creatorLegacyUi,
    drawStudioMapsInBackground,
    generateOpeningWorld,
    isGeneratingSelectedRegions,
    saveScenarioSnapshot,
  ]);

  const regenerateCreatorIllustratedMapsOnly = React.useCallback(async () => {
    let scenarioSnapshot = buildEditedScenario();
    if (!scenarioSnapshot || isGeneratingSelectedRegions) return false;
    const allRegions = scenarioSnapshot.mapRegions || [];
    const selectedMapSpaceIds = new Set(
      allRegions
        .filter((region) => selectedRegionIds.has(region.id))
        .map((region) => region.mapSpaceId || "map_space_surface"),
    );
    const regionIds = allRegions
      .filter((region) =>
        !selectedMapSpaceIds.size ||
        selectedMapSpaceIds.has(region.mapSpaceId || "map_space_surface"),
      )
      .map((region) => region.id);
    if (!regionIds.length) {
      setMapBlueprintError("当前还没有可以绘制的区域。");
      return false;
    }
    if (!(scenarioSnapshot.presetLocations || []).length) {
      setMapBlueprintError("当前还没有可以放进绘卷的地点。");
      return false;
    }

    setIsGeneratingSelectedRegions(true);
    setIsGeneratingIllustratedMapsOnly(true);
    setMapBlueprintError("");
    setOpeningWorldGenerationError("");
    setOpeningWorldGenerationMessage(
      `正在只重画${selectedMapSpaceIds.size ? ` ${selectedMapSpaceIds.size} 个地图层的` : ""} ${regionIds.length} 张区域绘卷；不会生成全景或入口...`,
    );
    try {
      scenarioSnapshot = saveScenarioSnapshot(markCreatorVisualsPending(scenarioSnapshot, [], regionIds))
        || scenarioSnapshot;
      await waitForLocalScenarioLibrarySave();
      const startingRevision = creatorWorldEditRevision(scenarioSnapshot);
      const result = await generateCreatorIllustratedMapsOnly({
        scenario: scenarioSnapshot,
        settings,
        regionIds,
        reuseExistingIllustratedMaps: false,
        onProgress: (progress) => {
          setOpeningWorldGenerationMessage(progress.message);
        },
      });
      if (!currentEditorSnapshotRef.current
        || creatorWorldEditRevision(currentEditorSnapshotRef.current) !== startingRevision) {
        throw new Error("生成期间工程已有新修改，本次绘卷未覆盖新版本。");
      }
      const prepared = prepareScenarioForPlayOrSave({
        ...result.scenario,
        illustratedRegionMaps: result.illustratedRegionMaps,
      });
      saveScenarioSnapshot(prepared);
      await waitForLocalScenarioLibrarySave();
      setViewingScenario(prepared);

      const tileByRegionId = new globalThis.Map(
        (prepared.illustratedRegionMaps || []).map((tile) => [tile.regionId, tile]),
      );
      const incompleteRegions = (prepared.mapRegions || []).filter((region) => {
        if (!regionIds.includes(region.id)) return false;
        const tile = tileByRegionId.get(region.id);
        return !tile?.imageUrl ||
          prepared.creativeBrief?.worldEditPendingVisuals?.regionIds.includes(region.id) ||
          !isCurrentCreatorIllustratedMapTile(tile);
      });
      if (incompleteRegions.length || result.report.illustratedMapFailures.length) {
        setOpeningWorldGenerationError(
          [
            incompleteRegions.length
              ? `还有 ${incompleteRegions.length} 张绘卷未完成：${incompleteRegions.map((region) => region.name).join("、")}`
              : "",
            ...result.report.illustratedMapFailures,
          ].filter(Boolean).join("；"),
        );
        setOpeningWorldGenerationMessage(
          `已保存 ${result.report.illustratedMapCount} 张成功绘卷；全景、入口和人物内容没有变化。`,
        );
        return false;
      }
      setOpeningWorldGenerationMessage(
        `已重画 ${result.report.illustratedMapCount} 张绘卷；每个地图层独立拼接，全景、入口和人物内容没有变化。`,
      );
      return true;
    } catch (error) {
      setOpeningWorldGenerationError((error as Error).message || "绘卷地图重画失败。");
      return false;
    } finally {
      setIsGeneratingIllustratedMapsOnly(false);
      setIsGeneratingSelectedRegions(false);
    }
  }, [
    buildEditedScenario,
    isGeneratingSelectedRegions,
    saveScenarioSnapshot,
    selectedRegionIds,
    settings,
    setViewingScenario,
  ]);

  const updateCharacterProfile = React.useCallback(
    (id: string, patch: Partial<ScenarioCharacterProfile>) => {
      updateCharacterProfilesAndSave((current) =>
        current.map((profile) =>
          profile.id === id ? { ...profile, ...patch } : profile,
        ),
        { persist: true },
      );
    },
    [updateCharacterProfilesAndSave],
  );

  const uploadCharacterDesignReference = React.useCallback(
    async (
      entry: Pick<ScenarioCharacterRosterEntry, "id" | "name" | "role">,
      file: File | null | undefined,
    ) => {
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        setCharacterVisualGenerationError("请选择图片文件作为人物人设图。");
        return;
      }
      setCharacterVisualGenerationError("");
      try {
        const image = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (event) => resolve(String(event.target?.result || ""));
          reader.onerror = () => reject(new Error("读取人物人设图失败。"));
          reader.readAsDataURL(file);
        });
        if (!image.startsWith("data:image/")) throw new Error("没有读到有效的图片内容。");
        const referenceId = `ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const reference: ScenarioCharacterReferenceImage = {
          id: referenceId,
          image,
          usage: "identity",
          note: file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "玩家上传的人设图",
          createdAt: Date.now(),
        };
        const previousProfile = latestCharacterProfilesRef.current.find(
          (profile) =>
            profile.id === entry.id ||
            profile.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase(),
        );
        const hadSelectedReference = Boolean(
          previousProfile && getScenarioCharacterSelectedReferenceId(previousProfile),
        );
        updateCharacterProfilesAndSave((current) => {
          const profileIndex = current.findIndex(
            (profile) =>
              profile.id === entry.id ||
              profile.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase(),
          );
          const existing = profileIndex >= 0 ? current[profileIndex] : undefined;
          const selectedReferenceId = existing
            ? getScenarioCharacterSelectedReferenceId(existing)
            : "";
          const nextProfile = setScenarioCharacterSelectedReference(
            {
              ...(existing || {
                id: entry.id,
                name: entry.name,
                identity: entry.role,
                role: entry.role,
                importance: "preset" as const,
              }),
              referenceImages: [reference, ...(existing?.referenceImages || [])],
            },
            selectedReferenceId || referenceId,
          );
          return profileIndex >= 0
            ? current.map((profile, index) => (index === profileIndex ? nextProfile : profile))
            : [...current, nextProfile];
        }, { persist: true });
        setSelectedCharacterProfileId(entry.id);
        setCharacterGenerationMessage(
          `已把“${entry.name}”的上传图片加入人设候选。${hadSelectedReference ? "当前选择保持不变。" : "已作为当前人设图。"}`,
        );
      } catch (error) {
        setCharacterVisualGenerationError(
          error instanceof Error ? error.message : "读取人物人设图失败。",
        );
      }
    },
    [updateCharacterProfilesAndSave],
  );

  const uploadCharacterDesignSourceReferences = React.useCallback(
    async (
      entry: Pick<ScenarioCharacterRosterEntry, "id" | "name" | "role">,
      files: File[],
    ) => {
      const existingProfile = latestCharacterProfilesRef.current.find(
        (profile) =>
          profile.id === entry.id ||
          profile.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase(),
      );
      const availableSlots = Math.max(0, 3 - (existingProfile?.designReferenceImages || []).length);
      if (!availableSlots) {
        setCharacterVisualGenerationError("每个人物最多保存 3 张人物设计参考图，请先删除一张再上传。");
        return;
      }
      const imageFiles = files
        .filter((file) => file.type.startsWith("image/"))
        .slice(0, availableSlots);
      if (!imageFiles.length) {
        setCharacterVisualGenerationError("请选择图片文件作为人物设计参考图。");
        return;
      }
      setCharacterVisualGenerationError("");
      try {
        const references = await Promise.all(imageFiles.map(async (file, index) => {
          const image = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (event) => resolve(String(event.target?.result || ""));
            reader.onerror = () => reject(new Error("读取人物设计参考图失败。"));
            reader.readAsDataURL(file);
          });
          if (!image.startsWith("data:image/")) throw new Error("没有读到有效的图片内容。");
          return {
            id: `design_source_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 8)}`,
            image,
            usage: "identity" as const,
            note: file.name.replace(/\.[^.]+$/, "").slice(0, 60) || `人物设计参考 ${index + 1}`,
            createdAt: Date.now(),
          } satisfies ScenarioCharacterReferenceImage;
        }));
        updateCharacterProfilesAndSave((current) => {
          const profileIndex = current.findIndex(
            (profile) =>
              profile.id === entry.id ||
              profile.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase(),
          );
          const existing = profileIndex >= 0 ? current[profileIndex] : undefined;
          const nextProfile: ScenarioCharacterProfile = {
            ...(existing || {
              id: entry.id,
              name: entry.name,
              identity: entry.role,
              role: entry.role,
              importance: "preset" as const,
            }),
            designReferenceImages: [
              ...(existing?.designReferenceImages || []),
              ...references,
            ].slice(0, 3),
          };
          return profileIndex >= 0
            ? current.map((profile, index) => (index === profileIndex ? nextProfile : profile))
            : [...current, nextProfile];
        }, { persist: true });
        setSelectedCharacterProfileId(entry.id);
        setCharacterGenerationMessage(
          `已为“${entry.name}”保存 ${references.length} 张人物设计参考图，只在生成人设时使用。${files.length > references.length ? ` 每个人物最多 3 张，本次只读取了剩余的 ${references.length} 个名额。` : ""}`,
        );
      } catch (error) {
        setCharacterVisualGenerationError(
          error instanceof Error ? error.message : "读取人物设计参考图失败。",
        );
      }
    },
    [updateCharacterProfilesAndSave],
  );

  const saveComposedCharacterProfile = React.useCallback(
    (draft: ScenarioCharacterProfile, approveId?: string) => {
      const original = characterComposerScenario?.characterProfiles?.find(item => item.id === characterComposerTargetId);
      if (!original && characterComposerTargetId !== "__new__") throw new Error("未找到原人物，请重新打开名单。");
      const next = saveCreatorCharacterDraft({ draft, original, approveId,
        profiles: latestCharacterProfilesRef.current, roster: latestCharacterRosterRef.current });
      saveCharacterProfilesSnapshot(next.profiles, next.roster);
      latestCharacterProfilesRef.current = next.profiles;
      latestCharacterRosterRef.current = next.roster;
      setEditCharacterProfiles(next.profiles);
      setEditCharacterRoster(next.roster);
      setSelectedCharacterProfileId(next.id);
      setCharacterComposerTargetId(null);
    },
    [characterComposerTargetId, characterComposerScenario, saveCharacterProfilesSnapshot, setEditCharacterProfiles, setEditCharacterRoster],
  );

  const createScenarioCharacterActivityPlace = React.useCallback(
    (profile: ScenarioCharacterProfile, instruction = "") => {
      const existingLocation = editPresetLocations.find(
        (location) => location.characterProfileId === profile.id,
      );
      const anchor =
        editPresetLocations.find((location) => location.role === "start") ||
        editPresetLocations[0] ||
        null;
      const profileIndex = Math.max(
        0,
        latestCharacterProfilesRef.current.findIndex((item) => item.id === profile.id),
      );
      const angle = (profileIndex + 1) * 2.399963229728653;
      const id = existingLocation?.id || `character_home_${profile.id}`;
      const locationName = existingLocation?.name || `${profile.name}的主要活动场所`;
      const locationDescription = [
        instruction.trim(),
        `这是“${profile.name}”长期生活、工作或频繁出现的主要活动地点。`,
        profile.identity || profile.role ? `人物身份：${profile.identity || profile.role}。` : "",
        profile.description ? `人物设定：${profile.description}` : "",
        "地点本身要有独立的空间身份和生活痕迹；场景人物分层只安排这个人物，不新增其他人物。",
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 500);
      const nextLocation: ScenarioPresetLocation = {
        ...(existingLocation || {}),
        id,
        name: locationName,
        description: locationDescription,
        role: "home",
        regionId: existingLocation?.regionId || anchor?.regionId || editMapRegions[0]?.id,
        x: existingLocation?.x ?? Number(((anchor?.x || 0) + Math.cos(angle) * 1.45).toFixed(2)),
        y: existingLocation?.y ?? Number(((anchor?.y || 0) + Math.sin(angle) * 1.45).toFixed(2)),
        z: existingLocation?.z ?? anchor?.z ?? 0,
        floorLabel: existingLocation?.floorLabel || anchor?.floorLabel || "",
        openingMode: "state_package",
        openingPriority: "core",
        interactionFocus: `只为角色档案“${profile.name}”生成重互动人物状态，不增加其他人物。`,
        navigationHint: existingLocation?.navigationHint || "保留一个能返回相邻地点的清楚通路。",
        characterProfileId: profile.id,
        connections: existingLocation?.connections?.length
          ? existingLocation.connections
          : anchor
            ? [anchor.id]
            : [],
      };
      const nextLocations = ensureLocationRegionIds(
        normalizePresetLocationBlueprint([
          ...editPresetLocations.filter((location) => location.id !== id),
          nextLocation,
        ]),
        editMapRegions,
      );
      const activityLocation: WorldCharacterActivityLocation = {
        sceneId: null,
        locationKey: makeCharacterLocationKey(id),
        title: locationName,
        weight: 100,
        source: "home",
        updatedAt: Date.now(),
      };
      setEditPresetLocations(nextLocations);
      updateCharacterProfilesAndSave(
        (current) =>
          current.map((item) =>
            item.id === profile.id
              ? {
                  ...item,
                  activityLocations: normalizeActivityLocations(
                    [activityLocation],
                    item.activityLocations,
                  ),
                }
              : item,
          ),
        { persist: true },
      );
      setMapBlueprintMessage(
        existingLocation
          ? `已更新“${locationName}”的人物专属地点设想。`
          : `已把“${locationName}”加入世界地图；生成开局世界包时会制作专属重互动场景。`,
      );
      setCharacterActivityPlaceTargetId(null);
    },
    [
      editMapRegions,
      editPresetLocations,
      setEditPresetLocations,
      updateCharacterProfilesAndSave,
    ],
  );

  const removeCharacterProfile = React.useCallback(
    (id: string) => {
      updateCharacterProfilesAndSave((current) => current.filter((profile) => profile.id !== id), {
        persist: true,
      });
    },
    [updateCharacterProfilesAndSave],
  );

  const removeCharacterPortraitVariant = React.useCallback(
    (profileId: string, variantId: string) => {
      updateCharacterProfilesAndSave((current) =>
        current.map((profile) =>
          profile.id === profileId ? removeScenarioCharacterPortraitVariant(profile, variantId) : profile,
        ),
        { persist: true },
      );
    },
    [updateCharacterProfilesAndSave],
  );

  const removeCharacterPortraitActionGroup = React.useCallback(
    (profileId: string, group: ScenarioCharacterPortraitActionGroup) => {
      updateCharacterProfilesAndSave((current) =>
        current.map((profile) => {
          if (profile.id !== profileId) return profile;
          return group.variants.reduce(
            (nextProfile, variant) => removeScenarioCharacterPortraitVariant(nextProfile, variant.id),
            profile,
          );
        }),
        { persist: true },
      );
    },
    [updateCharacterProfilesAndSave],
  );

  const generateAndSaveCharacterDesign = React.useCallback(
    async (profile: ScenarioCharacterProfile, scenarioSnapshot: Scenario) => {
      const startedAt = Date.now();
      console.info("[creator-character-design:request]", {
        profileId: profile.id,
        name: profile.name,
        startedAt,
        startedAtIso: new Date(startedAt).toISOString(),
      });
      try {
        const referenceRequest = characterReferencePromptByProfile[profile.id]?.trim() || "";
        const characterProfile = withCharacterDesignReferenceRequest(profile, referenceRequest);
        const result = await generateCharacterDesignImage({
          settings,
          activeScenario: scenarioSnapshot,
          characterProfile,
          ...creatorCharacterResearch(scenarioSnapshot, profile),
        });
        updateCharacterProfilesAndSave((current) =>
          current.map((item) =>
            item.id === profile.id
              ? {
                  ...item,
                  artProfile: {
                    ...(item.artProfile || {}),
                    selectedReferenceId:
                      getScenarioCharacterSelectedReferenceId(item) || result.referenceImage.id,
                    visualPrompt: item.artProfile?.visualPrompt || item.visualPrompt || item.appearanceRules,
                    updatedAt: Date.now(),
                  },
                  referenceImages: [
                    ...(item.referenceImages || []),
                    {
                      ...result.referenceImage,
                      note: result.referenceImage.note || referenceRequest || "AI 生成人设参考图",
                      prompt: result.referenceImage.prompt || referenceRequest,
                    },
                  ],
                }
              : item,
          ),
          { persist: true },
        );
        const completedAt = Date.now();
        const timing = {
          profileId: profile.id,
          name: profile.name,
          startedAt,
          completedAt,
          startedAtIso: new Date(startedAt).toISOString(),
          completedAtIso: new Date(completedAt).toISOString(),
          elapsedMs: completedAt - startedAt,
          providerTrace: getProviderRequestTrace(result),
        };
        console.info("[creator-character-design:complete]", timing);
        return timing;
      } catch (error) {
        const completedAt = Date.now();
        console.error("[creator-character-design:failed]", {
          profileId: profile.id,
          name: profile.name,
          startedAt,
          completedAt,
          startedAtIso: new Date(startedAt).toISOString(),
          completedAtIso: new Date(completedAt).toISOString(),
          elapsedMs: completedAt - startedAt,
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },
    [
      characterReferencePromptByProfile,
      settings,
      updateCharacterProfilesAndSave,
    ],
  );

  const handleGenerateCharacterDesign = React.useCallback(
    async (profile: ScenarioCharacterProfile) => {
      if (characterVisualGeneration || characterDesignBatchProgress) return;
      const scenarioSnapshot = buildEditedScenario();
      if (!scenarioSnapshot) return;
      setCharacterVisualGeneration({ profileId: profile.id, kind: "design" });
      setCharacterVisualGenerationError("");
      try {
        await generateAndSaveCharacterDesign(profile, scenarioSnapshot);
      } catch (error) {
        setCharacterVisualGenerationError(
          (error as Error).message || "角色设计图生成失败。",
        );
      } finally {
        setCharacterVisualGeneration(null);
      }
    },
    [
      buildEditedScenario,
      characterDesignBatchProgress,
      characterVisualGeneration,
      generateAndSaveCharacterDesign,
    ],
  );

  const handleGenerateSelectedCharacterDesigns = React.useCallback(async (
    scenarioOverride?: Scenario,
    targetIds?: string[],
  ) => {
    if (characterVisualGeneration || characterDesignBatchProgress) return false;
    const scenarioSnapshot = scenarioOverride || buildEditedScenario();
    if (!scenarioSnapshot) return false;
    const selectedIds = targetIds || [...selectedCharacterDesignIds];
    const targets = selectedIds
      .map((id) => latestCharacterProfilesRef.current.find((profile) => profile.id === id))
      .filter((profile): profile is ScenarioCharacterProfile =>
        Boolean(profile && isCompleteCharacterDossier(profile)),
      );
    const skippedCount = selectedIds.length - targets.length;
    if (!targets.length) {
      setCharacterVisualGenerationError("请先勾选已经完成档案的人物。");
      return false;
    }

    const batchStartedAt = Date.now();
    let completed = 0;
    const results: Array<Awaited<ReturnType<typeof generateAndSaveCharacterDesign>>> = [];
    const failures: Array<{ profileId: string; name: string; error: string }> = [];
    const completedProfileIds = new Set<string>();
    const startedAtByProfileId = new globalThis.Map<string, number>();
    setCharacterVisualGenerationError("");
    setCharacterGenerationMessage(`正在生成人设图 0/${targets.length}。`);
    setCharacterDesignBatchProgress({
      completed: 0,
      total: targets.length,
      activeProfileIds: targets.map((profile) => profile.id),
    });

    try {
      const requests = targets.map((profile) => {
        const startedAt = Date.now();
        startedAtByProfileId.set(profile.id, startedAt);
        console.info("[creator-character-design:request]", {
          profileId: profile.id,
          name: profile.name,
          startedAt,
          startedAtIso: new Date(startedAt).toISOString(),
          batch: true,
        });
        const referenceRequest = characterReferencePromptByProfile[profile.id]?.trim() || "";
        return {
          profileId: profile.id,
          characterProfile: withCharacterDesignReferenceRequest(profile, referenceRequest),
          ...creatorCharacterResearch(scenarioSnapshot, profile),
        };
      });
      await generateCharacterDesignImages({
        settings,
        activeScenario: scenarioSnapshot,
        requests,
        onResult: (event) => {
          const profile = targets.find((candidate) => candidate.id === event.profileId);
          if (!profile || completedProfileIds.has(profile.id)) return;
          completedProfileIds.add(profile.id);
          const completedAt = Date.now();
          const startedAt = startedAtByProfileId.get(profile.id) || batchStartedAt;
          if (event.ok && event.result) {
            const result: CharacterDesignImageResult = event.result;
            const referenceRequest = characterReferencePromptByProfile[profile.id]?.trim() || "";
            updateCharacterProfilesAndSave((current) =>
              current.map((item) =>
                item.id === profile.id
                  ? {
                      ...item,
                      artProfile: {
                        ...(item.artProfile || {}),
                        selectedReferenceId:
                          item.referenceImages?.some(image => image.id === getScenarioCharacterSelectedReferenceId(item)
                            && hasCreatorImageUrl(image.image))
                            ? getScenarioCharacterSelectedReferenceId(item) : result.referenceImage.id,
                        visualPrompt: item.artProfile?.visualPrompt || item.visualPrompt || item.appearanceRules,
                        updatedAt: Date.now(),
                      },
                      referenceImages: [
                        ...(item.referenceImages || []),
                        {
                          ...result.referenceImage,
                          note: result.referenceImage.note || referenceRequest || "AI 生成人设参考图",
                          prompt: result.referenceImage.prompt || referenceRequest,
                        },
                      ],
                    }
                  : item,
              ),
              { persist: true },
            );
            const timing = {
              profileId: profile.id,
              name: profile.name,
              startedAt,
              completedAt,
              startedAtIso: new Date(startedAt).toISOString(),
              completedAtIso: new Date(completedAt).toISOString(),
              elapsedMs: completedAt - startedAt,
              providerTrace: getProviderRequestTrace(result),
            };
            results.push(timing);
            console.info("[creator-character-design:complete]", timing);
          } else {
            failures.push({
              profileId: profile.id,
              name: profile.name || event.name || "未命名角色",
              error: event.error || "人物设计图生成失败。",
            });
            console.error("[creator-character-design:failed]", {
              profileId: profile.id,
              name: profile.name,
              startedAt,
              completedAt,
              elapsedMs: completedAt - startedAt,
              error: event.error || "人物设计图生成失败。",
            });
          }
          completed += 1;
          setCharacterDesignBatchProgress((current) => current
            ? {
                ...current,
                completed,
                activeProfileIds: current.activeProfileIds.filter((id) => id !== profile.id),
              }
            : current);
          setCharacterGenerationMessage(`正在生成人设图 ${completed}/${targets.length}。`);
        },
      });
    } catch (error) {
      for (const profile of targets) {
        if (completedProfileIds.has(profile.id)) continue;
        completedProfileIds.add(profile.id);
        failures.push({
          profileId: profile.id,
          name: profile.name || "未命名角色",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      const batchCompletedAt = Date.now();
      const summary = {
        startedAt: batchStartedAt,
        completedAt: batchCompletedAt,
        startedAtIso: new Date(batchStartedAt).toISOString(),
        completedAtIso: new Date(batchCompletedAt).toISOString(),
        elapsedMs: batchCompletedAt - batchStartedAt,
        requested: targets.length,
        succeeded: results.length,
        failed: failures.length,
        skipped: skippedCount,
        results,
        failures,
      };
      console.info("[creator-character-design-batch]", summary);
      setCharacterDesignBatchProgress(null);
      setCharacterGenerationMessage(
        failures.length
          ? `批量人设已完成 ${results.length}/${targets.length}，成功结果已经保存。`
          : `已生成并保存 ${results.length} 张人设图，共用时 ${Math.round(summary.elapsedMs / 1000)} 秒。`,
      );
      if (failures.length) {
        setCharacterVisualGenerationError(
          failures.map((failure) => `${failure.name}：${failure.error}`).join("；"),
        );
      }
    }
    return failures.length === 0 && results.length === targets.length;
  }, [
    buildEditedScenario,
    characterDesignBatchProgress,
    characterVisualGeneration,
    generateAndSaveCharacterDesign,
    characterReferencePromptByProfile,
    selectedCharacterDesignIds,
    settings,
    updateCharacterProfilesAndSave,
  ]);

  const handleGenerateSelectedCharacterPortraits = React.useCallback(async (
    scenarioOverride?: Scenario,
    targetIds?: string[],
  ) => {
    if (characterVisualGeneration || characterPortraitBatchProgress) return false;
    const worldContext = buildCharacterPortraitWorldContext(scenarioOverride || buildEditedScenario() || viewingScenario);
    const selectedIds = targetIds || [...selectedCharacterPortraitIds];
    const unconfirmed = selectedIds.map(id => latestCharacterProfilesRef.current.find(profile => profile.id === id))
      .filter(profile => !profile || !isCreatorCharacterDesignConfirmed(profile));
    if (unconfirmed.length) {
      setCharacterVisualGenerationError("请先逐人选定并确认人设图，再制作差分与动态。");
      return false;
    }
    const jobs = selectedIds
      .map((id) => latestCharacterProfilesRef.current.find((profile) => profile.id === id))
      .map((profile) => {
        if (!profile) return null;
        const referenceId = getScenarioCharacterSelectedReferenceId(profile);
        if (!referenceId) return null;
        const targetCount = normalizeCharacterPortraitLibraryTarget(
          (scenarioOverride ? undefined : portraitVariantCountByProfile[profile.id]) || profile.portraitVariantTargetCount,
        );
        const validVariants = new globalThis.Map(
          (profile.portraitVariants || []).filter(variant => variant.id?.trim() && hasCreatorImageUrl(variant.image))
            .map(variant => [variant.id, variant]),
        );
        return {
          profile: scenarioOverride ? { ...profile, portraitVariants: [...validVariants.values()] } : profile,
          referenceId,
          targetCount,
        };
      })
      .filter((job): job is {
        profile: ScenarioCharacterProfile;
        referenceId: string;
        targetCount: number;
      } => Boolean(job));
    if (!jobs.length) {
      setCharacterVisualGenerationError("请先勾选有人设图的人物。");
      return false;
    }

    const startedAt = Date.now();
    const failures: string[] = [];
    let completed = 0;
    setCharacterVisualGenerationError("");
    setCharacterPortraitBatchProgress({ completed: 0, total: jobs.length, activeProfileIds: jobs.map((job) => job.profile.id) });
    setCharacterGenerationMessage(`正在并发生成互动立绘 0/${jobs.length} 人...`);
    const initial = scenarioOverride || currentEditorSnapshotRef.current;
    if (!initial) { setCharacterPortraitBatchProgress(null); return false; }
    const controller = new AbortController();
    creatorAnimationRunRef.current = controller;
    const animationBatch = createCreatorPortraitAnimationBatch({
      scenarioId: initial.id, characterIds: jobs.map(job => job.profile.id), settings, signal: controller.signal,
      current: () => {
        const latest = currentEditorSnapshotRef.current;
        if (!latest || latest.id !== initial.id) throw new Error("当前工程已切换。");
        return latest;
      },
      save: async scenario => {
        persistScenarioSnapshot(scenario);
        await waitForLocalScenarioLibrarySave();
      },
      progress: message => {
        if (!controller.signal.aborted && currentEditorSnapshotRef.current?.id === initial.id) setCreatorAnimationMessage(message);
      },
    });
    animationBatch.enqueue(initial);
    try {
      await Promise.all(jobs.map(async (job) => {
        const reference = (job.profile.referenceImages || []).find((item) => item.id === job.referenceId);
        if (!reference) {
          failures.push(`${job.profile.name}：找不到当前人设参考图`);
          return;
        }
        try {
          await generateCharacterPortraitLibrary({
            settings,
            characterProfile: setScenarioCharacterSelectedReference(job.profile, job.referenceId),
            reference,
            targetCount: job.targetCount,
            stageHeightCm: job.profile.portraitStageSettings?.heightCm || job.profile.heightCm,
            instruction: portraitVariantRequestByProfile[job.profile.id]?.trim(),
            worldContext,
            onProgress: (progress) => {
              setCharacterGenerationMessage(
                `${job.profile.name}：${progress.message}（${progress.completedCalls}/${progress.totalCalls}）`,
              );
            },
            onVariants: (nextVariants, options) => {
              if (controller.signal.aborted || currentEditorSnapshotRef.current?.id !== initial.id) return;
              const latestProfile = latestCharacterProfilesRef.current.find(profile => profile.id === job.profile.id);
              if (!latestProfile || !isCreatorCharacterDesignConfirmed(latestProfile, job.referenceId)) return;
              updateCharacterProfilesAndSave((current) => current.map((profile) => {
                if (profile.id !== job.profile.id) return profile;
                const existingVariants = options.resetGeneratedLibrary
                  ? (profile.portraitVariants || []).filter((variant) =>
                      !variant.portraitLibraryId || Boolean(variant.sourceReferenceImageId
                        && variant.sourceReferenceImageId !== job.referenceId))
                  : (profile.portraitVariants || []);
                return {
                  ...profile,
                  portraitVariantTargetCount: job.targetCount,
                  artProfile: {
                    ...(profile.artProfile || {}),
                    selectedReferenceId: getScenarioCharacterSelectedReferenceId(profile) || job.referenceId,
                    updatedAt: Date.now(),
                  },
                  portraitVariants: [...nextVariants, ...existingVariants],
                };
              }), { persist: true });
              if (currentEditorSnapshotRef.current) animationBatch.enqueue(currentEditorSnapshotRef.current);
            },
          }).then((result) => {
            if (result.failures.length) failures.push(`${job.profile.name}：${result.failures.join("；")}`);
          });
        } catch (error) {
          failures.push(`${job.profile.name}：${(error as Error).message}`);
        } finally {
          completed += 1;
          setCharacterPortraitBatchProgress((current) => current
            ? {
                ...current,
                completed,
                activeProfileIds: current.activeProfileIds.filter((id) => id !== job.profile.id),
              }
            : current);
          setCharacterGenerationMessage(`正在并发生成互动立绘 ${completed}/${jobs.length} 人...`);
        }
      }));
      failures.push(...await animationBatch.finish());
      const elapsedSeconds = Math.round((Date.now() - startedAt) / 1000);
      setCharacterGenerationMessage(failures.length
        ? `已结束 ${completed}/${jobs.length} 位人物的制作，仍有 ${failures.length} 项待补。`
        : `已保存所选人物的立绘差分与动态，共用时 ${elapsedSeconds} 秒。`);
      if (failures.length) setCharacterVisualGenerationError(failures.join("；"));
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
      setCharacterVisualGenerationError(error instanceof Error ? error.message : String(error));
    } finally {
      if (creatorAnimationRunRef.current === controller) creatorAnimationRunRef.current = null;
      setCharacterPortraitBatchProgress(null);
    }
    return failures.length === 0;
  }, [
    buildEditedScenario,
    characterPortraitBatchProgress,
    characterVisualGeneration,
    portraitVariantCountByProfile,
    portraitVariantRequestByProfile,
    selectedCharacterPortraitIds,
    settings,
    persistScenarioSnapshot,
    updateCharacterProfilesAndSave,
    viewingScenario,
  ]);

  const handleGenerateCharacterPortraitLibrary = React.useCallback(
    async (profile: ScenarioCharacterProfile, referenceImageId: string) => {
      if (characterVisualGeneration) return;
      const reference = (profile.referenceImages || []).find((item) => item.id === referenceImageId);
      if (!reference) {
        setCharacterVisualGenerationError("一键生成差分前，需要先上传或生成一张当前人设参考图。");
        return;
      }
      if (!isCreatorCharacterDesignConfirmed(profile, referenceImageId)) {
        setCharacterVisualGenerationError("请先选定并确认这张人设图。");
        return;
      }
      const targetCount = normalizeCharacterPortraitLibraryTarget(
        portraitVariantCountByProfile[profile.id] || profile.portraitVariantTargetCount,
      );
      setCharacterVisualGenerationError("");
      setCharacterVisualGeneration({
        profileId: profile.id,
        kind: "portrait-library",
        completed: 0,
        total: 1,
      });
      try {
        const worldContext = buildCharacterPortraitWorldContext(buildEditedScenario() || viewingScenario);
        const result = await generateCharacterPortraitLibrary({
          settings,
          characterProfile: setScenarioCharacterSelectedReference(profile, referenceImageId),
          reference,
          stageHeightCm: profile.portraitStageSettings?.heightCm || profile.heightCm,
          targetCount,
          instruction: portraitVariantRequestByProfile[profile.id]?.trim(),
          worldContext,
          onProgress: (progress) => {
            setCharacterVisualGeneration((current) =>
              current?.profileId === profile.id && current.kind === "portrait-library"
                ? {
                    ...current,
                    completed: progress.completedCalls,
                    total: progress.totalCalls,
                  }
                : current,
            );
          },
          onVariants: (nextVariants, options) => {
            updateCharacterProfilesAndSave((current) =>
              current.map((item) => {
                if (item.id !== profile.id) return item;
                const existingVariants = options.resetGeneratedLibrary
                  ? (item.portraitVariants || []).filter((variant) => !variant.portraitLibraryId)
                  : (item.portraitVariants || []);
                const seen = new Set<string>();
                const portraitVariants = [...nextVariants, ...existingVariants].filter((variant) => {
                  const key = variant.id || variant.image;
                  if (!key || seen.has(key)) return false;
                  seen.add(key);
                  return true;
                });
                return {
                  ...item,
                  artProfile: {
                    ...(item.artProfile || {}),
                    selectedReferenceId: referenceImageId,
                    visualPrompt: item.artProfile?.visualPrompt || item.visualPrompt || item.appearanceRules,
                    updatedAt: Date.now(),
                  },
                  portraitVariants,
                };
              }),
              { persist: true },
            );
          },
        });
        if (result.failures.length) {
          setCharacterVisualGenerationError(
            `已保存 ${result.variants.length}/${result.targetCount} 张立绘；${result.failures.join("；")}`,
          );
        }
      } catch (error) {
        setCharacterVisualGenerationError((error as Error).message || "一键人物差分生成失败。");
      } finally {
        setCharacterVisualGeneration(null);
      }
    },
    [
      buildEditedScenario,
      characterVisualGeneration,
      portraitVariantCountByProfile,
      portraitVariantRequestByProfile,
      settings,
      updateCharacterProfilesAndSave,
      viewingScenario,
    ],
  );

  const handleRegenerateCharacterPortraitStatePair = React.useCallback(
    async (
      profile: ScenarioCharacterProfile,
      referenceImageId: string,
      group: ScenarioCharacterPortraitActionGroup,
    ) => {
      if (characterVisualGeneration) return;
      const reference = (profile.referenceImages || []).find((item) => item.id === referenceImageId);
      if (!reference) {
        setCharacterVisualGenerationError("找不到这个状态组绑定的人设图。");
        return;
      }
      setCharacterVisualGenerationError("");
      setCharacterVisualGeneration({
        profileId: profile.id,
        kind: "portrait-action-group",
        completed: 0,
        total: 1,
      });
      try {
        const result = await regenerateCharacterPortraitStatePair({
          settings,
          characterProfile: setScenarioCharacterSelectedReference(profile, referenceImageId),
          reference,
          variants: group.variants,
          stageHeightCm: profile.portraitStageSettings?.heightCm || profile.heightCm,
          onProgress: (progress) => {
            setCharacterVisualGeneration((current) =>
              current?.profileId === profile.id && current.kind === "portrait-action-group"
                ? { ...current, completed: progress.completedCalls, total: progress.totalCalls }
                : current,
            );
          },
        });
        updateCharacterProfilesAndSave((current) =>
          current.map((item) =>
            item.id === profile.id
              ? replaceScenarioCharacterPortraitVariants(
                  item,
                  result.replacedVariantIds,
                  result.variants,
                )
              : item,
          ),
          { persist: true },
        );
      } catch (error) {
        setCharacterVisualGenerationError(
          (error as Error).message || "状态组重做失败。",
        );
      } finally {
        setCharacterVisualGeneration(null);
      }
    },
    [characterVisualGeneration, settings, updateCharacterProfilesAndSave],
  );

  const completeCreatorCharacterStep = React.useCallback(async (
    instruction = "",
    scenarioOverride?: Scenario,
    resumeOnly = false,
    parallel = false,
  ) => {
    if (isGeneratingCharacterTextStage) return false;
    let scenarioSnapshot = scenarioOverride || buildEditedScenario();
    if (!scenarioSnapshot || !(scenarioSnapshot.presetLocations || []).length) {
      setCharacterGenerationError("请先完成第三步的具体地点和场景。");
      return false;
    }
    if ((scenarioSnapshot.creativeBrief?.worldDesign && !isCreatorWorldDesignTargetComplete(scenarioSnapshot, "scenes",
      { requireVisualBriefs: !parallel }))
      || !parallel && scenarioSnapshot.presetLocations!.some(location => !isLocationVisualBriefReady(location))
      || validateCreatorLocationGraph(scenarioSnapshot.mapRegions || [], scenarioSnapshot.presetLocations || [], scenarioSnapshot.mapPortals || []).length) {
      setCharacterGenerationError("请先完成世界栏目中的场景文字规划，包括连接和作画说明。");
      return false;
    }
    if (new Set(scenarioSnapshot.presetLocations?.map(location => location.id)).size < 3) {
      setCharacterGenerationError("人物活动规划至少需要 3 个不同场景，请先补全世界方案。");
      return false;
    }
    setIsGeneratingCharacterTextStage(true);
    setCharacterGenerationError("");
    setCharacterGenerationMessage("");
    const failures: string[] = [];
    const savedCharacterDraft = typeof scenarioSnapshot.creativeBrief?.characterTextDraft?.instruction === "string"
      ? scenarioSnapshot.creativeBrief.characterTextDraft : undefined;
    const savePartialProgress = resumeOnly
      || Boolean(savedCharacterDraft)
      || (!(scenarioSnapshot.creativeBrief?.characterRoster || []).length
        && !(scenarioSnapshot.characterProfiles || []).length);
    const revision = parallel
      ? (value: Scenario) => creatorParallelRevision(value, "characters") : creatorWorldEditRevision;
    let expectedRevision = revision(scenarioSnapshot);
    const authorInstruction = resumeOnly && savedCharacterDraft
      ? savedCharacterDraft.instruction
      : [...new Set([
      savedCharacterDraft?.instruction.trim(),
      savedCharacterDraft && characterDesignInstruction.trim() === (scenarioSnapshot.creativeBrief?.characterDesignInstruction || "").trim()
        ? "" : characterDesignInstruction.trim(),
      instruction.trim(),
    ])]
      .filter(Boolean)
      .join("\n").slice(-8000);
    const changedRequirements = Boolean(savedCharacterDraft)
      && authorInstruction !== savedCharacterDraft!.instruction;
    // Existing casts/checkpoints keep their original contract; empty casts opt in.
    if (!scenarioSnapshot.creativeBrief?.characterPlanningVersion
      && !scenarioSnapshot.creativeBrief?.characterRoster?.length && !savedCharacterDraft
      && !scenarioSnapshot.characterProfiles?.length) {
      const characterCount = scenarioSnapshot.creativeBrief?.characterCountManual
        ? scenarioSnapshot.creativeBrief.characterCount || editCharacterCount
        : recommendCreatorCharacterCount(new Set(scenarioSnapshot.presetLocations!.map(location => location.id)).size);
      scenarioSnapshot = {
        ...scenarioSnapshot,
        creativeBrief: { ...scenarioSnapshot.creativeBrief, characterCount, characterPlanningVersion:
          PERSON_ROSTER_CHARACTER_PLANNING },
      };
      setEditCharacterCount(characterCount);
    }
    let rosterDraft = savedCharacterDraft?.rosterDraft;
    let locationDraft = savedCharacterDraft?.locationDraft;
    try {
      // Regenerating a completed cast stays atomic; first creation and retries
      // retain each completed stage instead of paying for the roster again.
      scenarioSnapshot = savePartialProgress && !changedRequirements ? scenarioSnapshot : {
        ...scenarioSnapshot,
        characterProfiles: [],
        creativeBrief: scenarioSnapshot.creativeBrief
          ? { ...scenarioSnapshot.creativeBrief, characterRoster: [] }
          : scenarioSnapshot.creativeBrief,
      };
      let roster: ScenarioCharacterRosterEntry[] = [...(scenarioSnapshot.creativeBrief?.characterRoster || [])];
      let profiles: ScenarioCharacterProfile[] = [...(scenarioSnapshot.characterProfiles || [])];
      const persistCharacters = async (complete = false) => {
        const latest = currentEditorSnapshotRef.current;
        if (!latest || revision(latest) !== expectedRevision) {
          throw new Error("人物生成期间工程已有新修改，本次结果没有覆盖你的编辑；请从当前工程继续。");
        }
        const briefSource = scenarioSnapshot?.creativeBrief || latest.creativeBrief;
        const regionCount = scenarioSnapshot?.mapRegions?.length
          || briefSource?.regionCount
          || editRegionCount;
        const characterCount = roster.length
          || briefSource?.characterCount
          || editCharacterCount;
        const brief = normalizeCreativeBrief(
          briefSource?.wish || editCreativeWish,
          briefSource?.planText || editCreativePlanText,
          briefSource?.revisionInstruction || editCreativeRevision,
          briefSource?.gameplayLoops || editGameplayLoops,
          briefSource?.selectedGameplayLoopId || editSelectedGameplayLoopId,
          regionCount,
          characterCount,
          roster,
          {
            ...latest.creativeBrief,
            characterPlanningVersion: scenarioSnapshot.creativeBrief?.characterPlanningVersion,
            characterDesignInstruction,
            creatorSession: creatorConversationRef.current,
          },
        );
        scenarioSnapshot = prepareScenarioForPlayOrSave({
          ...latest,
          characterProfiles: profiles,
          creativeBrief: brief
            ? {
                ...brief,
                creatorDraft: true,
                characterTextDraft: savePartialProgress && !complete
                  ? { instruction: authorInstruction, rosterDraft, locationDraft } : undefined,
                creatorSession: creatorConversationRef.current,
                updatedAt: Date.now(),
              }
            : undefined,
        });
        // Requests and continuation hashes must use the same persisted defaults.
        roster = [...(scenarioSnapshot.creativeBrief?.characterRoster || roster)];
        latestCharacterRosterRef.current = roster;
        setEditCharacterRoster(roster);
        latestCharacterProfilesRef.current = profiles;
        setEditCharacterProfiles(profiles);
        scenarioSnapshot = saveScenarioSnapshot(scenarioSnapshot) || scenarioSnapshot;
        expectedRevision = revision(scenarioSnapshot);
        setViewingScenario(scenarioSnapshot);
        await waitForLocalScenarioLibrarySave();
      };

      if (!roster.length) {
        setCharacterGenerationMessage(
        isCoordinatedCharacterPlanning(scenarioSnapshot.creativeBrief?.characterPlanningVersion)
          ? "正在结合世界规模和真实场景确定人物名单..."
          : `正在重新确定不少于 ${editCharacterCount} 位人物的名单...`,
      );
        let rosterResult;
        try {
          rosterResult = await generateCharacterRoster({
        scenario: scenarioSnapshot,
        settings,
        regions: scenarioSnapshot.mapRegions || [],
        locations: scenarioSnapshot.presetLocations || [],
        characterCount: scenarioSnapshot.creativeBrief?.characterCount || editCharacterCount,
        currentRoster: [],
        revisionInstruction: authorInstruction,
        rosterDraft,
        allowWebSearch: creatorWebSearchEnabled,
      });
        } catch (error) {
          if (savePartialProgress && error instanceof CharacterRosterGenerationError && error.rosterDraft) {
            rosterDraft = error.rosterDraft;
            await persistCharacters();
          }
          throw error;
        }
        roster = (rosterResult.roster || []) as ScenarioCharacterRosterEntry[];
        if (!roster.length) throw new Error("文字模型没有返回可用人物名单。");
        rosterDraft = undefined;
        if (savePartialProgress) await persistCharacters();
      }

      const profileFirst = isProfileFirstPlanning(scenarioSnapshot.creativeBrief?.characterPlanningVersion);
      const arrangeLocations = async () => {
      if (!creatorCharacterAssignmentsReady({
        ...scenarioSnapshot,
        creativeBrief: { ...scenarioSnapshot.creativeBrief, characterRoster: roster },
      })) {
        setCharacterGenerationMessage(
        profileFirst
          ? `${roster.length} 位人物档案已完成，正在结合全部人物设定和场景统一安排活动...`
          : `新人物名单已生成：${roster.length} 位，正在让每位人物查看完整世界并选择活动场景...`,
      );
        let placementResult;
        try {
          placementResult = await generateCharacterLocationPlan({
            scenario: { ...scenarioSnapshot, characterProfiles: profiles },
            settings,
            regions: scenarioSnapshot.mapRegions || [],
            locations: scenarioSnapshot.presetLocations || [],
            roster,
            locationDraft,
            revisionInstruction: authorInstruction,
          });
        } catch (error) {
          if (profileFirst) throw new Error(`${savePartialProgress ? "人物档案已保留" : "原人物结果仍保留，本次新档案未提交"}，统一活动安排尚未通过：${error instanceof Error ? error.message : String(error)}`);
          if (savePartialProgress && error instanceof CharacterLocationPlanGenerationError && error.locationDraft) {
            locationDraft = error.locationDraft;
            await persistCharacters();
            const savedIds = new Set(locationDraft.characters.map(entry => entry.characterId));
            const missingNames = roster.filter(entry => !savedIds.has(entry.id)).map(entry => entry.name);
            throw new Error(
              `已保存 ${roster.length} 人名单及 ${savedIds.size}/${roster.length} 人的选点草稿，尚未提交最终活动安排。` +
              (missingNames.length ? `未完成选点：${missingNames.join("、")}。` : "个人选点已齐，容量或区域整理尚未通过。") +
              (error.code === "CHARACTER_CORE_CAPACITY_CONFLICT" || error.code === "CHARACTER_TOTAL_CAPACITY_EXCEEDED" || error.code === "CHARACTER_ALLOCATION_CONFLICT"
                ? "这是安排冲突，不是网络故障。需要先调整人物地点安排，直接继续不会解决。\n"
                : "可以继续未完成部分。\n") + error.message,
            );
          }
          throw error;
        }
        if (!creatorCharacterAssignmentsReady({
          ...scenarioSnapshot,
          creativeBrief: { ...scenarioSnapshot.creativeBrief, characterRoster: placementResult.roster },
        })) {
          const limit = creatorSceneCharacterLimit(scenarioSnapshot.creativeBrief?.characterPlanningVersion);
          throw new Error(`人物活动安排未通过校验，需要保证每人 3–12 个真实、不同的地点${Number.isFinite(limit) ? `、单场最多 ${limit} 人` : ""}。`);
        }
        roster = placementResult.roster;
        if (profileFirst) {
          profiles = profiles.map(profile => ({
            ...profile,
            presenceRules: placementResult.presenceRulesByCharacterId?.[profile.id] || profile.presenceRules,
          }));
        }
        locationDraft = undefined;
        if (savePartialProgress) await persistCharacters();
      }
      };
      if (!profileFirst) await arrangeLocations();
      profiles = mergeRosterCoreSchedulesIntoProfiles(roster, profiles);
      const dossierScenario: Scenario = {
        ...scenarioSnapshot,
        characterProfiles: profiles,
        creativeBrief: scenarioSnapshot.creativeBrief
          ? { ...scenarioSnapshot.creativeBrief, characterRoster: roster }
          : scenarioSnapshot.creativeBrief,
      };
      setCharacterGenerationMessage(
        profileFirst ? `正在先完成 ${roster.length} 位人物的完整设定...`
          : `人物活动安排已完成：${roster.length} 位人物，正在准备完整人物档案...`,
      );
      const dossierTargets = roster.filter((entry) =>
        !isCompleteCharacterDossier(findCreatorRosterProfile(entry, profiles)),
      );
      setCharacterGenerationMessage(
        dossierTargets.length
          ? `正在并发设计人物档案 0/${dossierTargets.length}...`
          : "人物文字已经完成，可以继续确认人物或生成所选人设图。",
      );

      const dossierRequests = dossierTargets.map((entry) => {
        const currentProfile = findCreatorRosterProfile(entry, profiles);
        return buildCreatorDossierRequest(entry, currentProfile, profileFirst, authorInstruction);
      });
      const dossierBatch = dossierRequests.length
        ? await generateCharacterDossiers({
            settings,
            activeScenario: dossierScenario,
            requests: dossierRequests,
          })
        : { results: [] };
      const dossierResults = dossierBatch.results;
      dossierResults.forEach((item, index) => {
        const entry = dossierTargets[item.index ?? index];
        if (!entry) return;
        const currentProfile = findCreatorRosterProfile(entry, profiles);
        const result = item.result;
        if (!item.ok || !result || result.fallback === true || !isCompleteCharacterDossier(result.profile)) {
          failures.push(`${entry.name}档案：${item.error || result?.warning || "返回的人物档案不完整"}`);
          return;
        }
        const generatedProfile: ScenarioCharacterProfile = {
          ...result.profile,
          id: entry.id,
          name: result.profile.name || entry.name,
          designReferenceImages:
            currentProfile?.designReferenceImages || result.profile.designReferenceImages || [],
          referenceImages: currentProfile?.referenceImages || result.profile.referenceImages || [],
          portraitVariants: currentProfile?.portraitVariants || result.profile.portraitVariants || [],
          artProfile: currentProfile?.artProfile || result.profile.artProfile,
          portraitVariantTargetCount: normalizeCharacterPortraitLibraryTarget(
            currentProfile?.portraitVariantTargetCount || result.profile.portraitVariantTargetCount,
          ),
          coreSchedule: entry.coreSchedule || currentProfile?.coreSchedule || [],
          mobilityMode: "mobile",
        };
        const profileIndex = profiles.findIndex((profile) => profile.id === generatedProfile.id);
        profiles = profileIndex >= 0
          ? profiles.map((profile, profileIndexValue) => profileIndexValue === profileIndex ? generatedProfile : profile)
          : [...profiles, generatedProfile];
      });
      setCharacterGenerationMessage(
        `正在并发设计人物档案 ${dossierResults.length}/${dossierTargets.length}...`,
      );
      if (savePartialProgress) await persistCharacters();

      const incompleteCount = roster.filter((entry) =>
        !isCompleteCharacterDossier(findCreatorRosterProfile(entry, profiles)),
      ).length;
      if (failures.length || incompleteCount) {
        setCharacterGenerationError(
          [savePartialProgress ? "已保存成功结果，继续时只补未完成档案" : "本次一键生成未提交，原人物结果仍然保留", ...failures.slice(0, 5), incompleteCount ? `${incompleteCount} 位人物仍未完成档案` : ""]
            .filter(Boolean)
            .join("；"),
        );
        setCharacterGenerationMessage("可以单独重试未完成的人物档案。");
        return false;
      }

      if (profileFirst) {
        await arrangeLocations();
        profiles = mergeRosterCoreSchedulesIntoProfiles(roster, profiles);
      }
      await persistCharacters(true);

      setCharacterGenerationMessage(
        `已完成 ${roster.length} 位人物的名单、活动安排和文字档案。现在可以确认人物，再分批生成所选人设图。`,
      );
      if (!resumeOnly) setPendingCreatorAdvance({
        title: "人物文字与活动安排已保存",
        message:
          "人物名单、活动地点和文字档案已经保存。可以继续生成人设图与互动立绘，或进入互动步骤完成最终校验。",
        nextStep: 5,
        nextLabel: "进入互动与完成",
      });
      return true;
    } catch (error) {
      setCharacterGenerationError(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setIsGeneratingCharacterTextStage(false);
    }
  }, [
    buildEditedScenario,
    characterDesignInstruction,
    editCharacterCount,
    editCharacterProfiles,
    editCharacterRoster,
    editCreativePlanText,
    editCreativeRevision,
    editCreativeWish,
    editGameplayLoops,
    editRegionCount,
    editSelectedGameplayLoopId,
    isGeneratingCharacterTextStage,
    creatorWebSearchEnabled,
    saveScenarioSnapshot,
    settings,
  ]);

  const completeCreatorFinalStep = React.useCallback(async (scenarioOverride?: Scenario, resumeOnly = false, edit?: {
    locationIds: string[];
    message: string;
    instruction: string;
    targetCharacterId?: string;
    resumeOnly?: boolean;
  }, explicitLocationIds?: string[]) => {
    if (isProducingPlayableCard) return false;
    const explicitIds = Array.isArray(explicitLocationIds) && explicitLocationIds.length
      ? [...new Set(explicitLocationIds)]
      : null;
    if (!edit && !resumeOnly && !explicitIds && selectedCreatorStateLocationIds.size === 0) {
      setCreatorWizardError("请先勾选要制作的场景；未选择时不会自动重画整个世界。");
      return false;
    }
    const scenarioSnapshot = scenarioOverride || buildEditedScenario();
    if (!scenarioSnapshot) return false;
    const isCurrentProject = () => currentEditorSnapshotRef.current?.id === scenarioSnapshot.id;
    if (edit && (!Array.isArray(edit.locationIds) || !edit.locationIds.length || edit.locationIds.length > 12
      || edit.locationIds.some(id => typeof id !== "string" || !scenarioSnapshot.presetLocations?.some(location => location.id === id))
      || !edit.message.trim() || edit.message.length > 4000 || !edit.instruction.trim() || edit.instruction.length > 2400
      || (edit.resumeOnly && edit.locationIds.some(id =>
        !scenarioSnapshot.creativeBrief?.creatorCharacterActionEditsByLocationId?.[id]?.pendingVisual)))) {
      setCreatorWizardError("入景修改范围或原话无效，未调用模型；请明确要修改的场景。");
      return false;
    }
    const statesByLocationId = buildCreatorCharacterStatesByLocationId(
      scenarioSnapshot,
      scenarioSnapshot.presetLocations || [],
    );
    const scenes = (scenarioSnapshot.openingScenes || []).flatMap((opening) => [
      opening.scene,
      ...(opening.scenes || []),
    ]);
    const sceneByLocationId = new globalThis.Map<string, typeof scenes[number]>();
    scenes.forEach((scene) => {
      const locationId = String(scene.state?.flags?.presetLocationId || "").trim();
      if (locationId && !sceneByLocationId.has(locationId)) sceneByLocationId.set(locationId, scene);
    });
    const selectedIds = edit
      ? [...new Set(edit.locationIds)]
      : explicitIds
        ? explicitIds
        : !resumeOnly && selectedCreatorStateLocationIds.size
          ? [...selectedCreatorStateLocationIds]
          : Object.keys(statesByLocationId);
    const locationsById = new globalThis.Map(
      (scenarioSnapshot.presetLocations || []).map((location) => [location.id, location]),
    );
    const allJobs = Object.keys(statesByLocationId).flatMap((locationId) => {
      const currentScene = sceneByLocationId.get(locationId);
      const requiredCharacterStates = statesByLocationId[locationId] || [];
      const baseImage = currentScene?.imageVariants?.find((image) => image.id === currentScene.activeImageId)
        || currentScene?.imageVariants?.find((image) => Boolean(image.url) && !image.error);
      if (!currentScene || !requiredCharacterStates.length || !baseImage?.url) return [];
      const location = locationsById.get(locationId);
      return [{
        locationId,
        name: location?.name || currentScene.title,
        regionId: String(location?.regionId || "unassigned"),
        currentScene,
        requiredCharacterStates: edit?.targetCharacterId
          ? withKeptCharacterActions(requiredCharacterStates, currentScene, edit.targetCharacterId,
            scenarioSnapshot.creativeBrief?.creatorCharacterActionsByLocationId?.[locationId])
          : requiredCharacterStates,
        baseImageUrl: baseImage.url,
      }];
    });
    const selectedIdSet = new Set(selectedIds);
    const jobs = allJobs.filter((job) => selectedIdSet.has(job.locationId)
      && (!resumeOnly || !getCreatorCharacterStateCoverage({
        ...job.currentScene,
        hotspots: (job.currentScene.hotspots || []).filter(hotspot =>
          hotspot.type !== "visual_patch" || hasCreatorImageUrl(hotspot.patchImageUrl)),
      }, job.requiredCharacterStates).complete));
    if (edit && (jobs.length !== selectedIdSet.size || jobs.some(job =>
      (edit.targetCharacterId && !job.requiredCharacterStates.some(state => state.characterId === edit.targetCharacterId))
      || scenarioSnapshot.creativeBrief?.worldEditPendingVisuals?.locationIds.includes(job.locationId)))) {
      setCreatorWizardError("指定场景缺少可用空景或固定人物，或空景本身待更新；没有扩大范围或重排人物。");
      return false;
    }
    if (!jobs.length) {
      if (resumeOnly) {
        const scheduled = applyCreatorStatePackagesToScenario({ scenario: scenarioSnapshot, resultsBySceneId: {} });
        const issues = getCreatorBuildIssues(scheduled);
        if (issues.length) {
          setCreatorWizardError(issues.slice(0, 5).join("；"));
          return false;
        }
        saveScenarioSnapshot({ ...scheduled,
          creativeBrief: { ...scheduled.creativeBrief, creatorWorkflowVersion: 2, creatorDraft: false } });
        return true;
      }
      setCreatorWizardError("请先勾选至少一个已有空全景、并且安排了人物的场景。");
      return false;
    }
    // A single-person redraw only paints the target, so only the target's design must be confirmed.
    const unconfirmedCharacters = jobs.flatMap(job => job.requiredCharacterStates).filter(state =>
      !edit?.targetCharacterId || state.characterId === edit.targetCharacterId).filter(state => {
      const profile = scenarioSnapshot.characterProfiles?.find(profile => profile.id === state.characterId || profile.name === state.characterName);
      return !profile || !isCreatorCharacterDesignConfirmed(profile);
    });
    if (unconfirmedCharacters.length) {
      setCreatorWizardError(`请先确认这些人物的人设图：${[...new Set(unconfirmedCharacters.map(state => state.characterName))].join("、")}`);
      return false;
    }
    const batchStartedAt = Date.now();
    console.info("[creator-state-batch:start]", {
      startedAt: batchStartedAt,
      startedAtIso: new Date(batchStartedAt).toISOString(),
      locations: jobs.map((job) => ({ locationId: job.locationId, name: job.name })),
    });
    setIsProducingPlayableCard(true);
    setCreatorStateBatchProgress({ completed: 0, total: jobs.length });
    setCreatorWizardError("");
    setCreatorWizardMessage(`正在并发生成 ${jobs.length} 个场景的局部人物场景贴片和热点...`);
    try {
      const worldCharacters = Object.assign(
        {},
        ...(scenarioSnapshot.openingScenes || []).slice().reverse().map((opening) => opening.worldCharacters || {}),
      );
      let expectedRevision = creatorWorldEditRevision(scenarioSnapshot);
      let commitQueue = Promise.resolve();
      const assertCurrentRevision = () => {
        const latest = currentEditorSnapshotRef.current;
        if (!latest || latest.id !== scenarioSnapshot.id || creatorWorldEditRevision(latest) !== expectedRevision) {
          throw new Error("入景生成期间工程已有新修改或已切换，本次结果没有覆盖你的编辑。");
        }
        return latest;
      };
      const saveProgress = (update: (current: Scenario) => Scenario) => {
        commitQueue = commitQueue.then(async () => {
          const latest = assertCurrentRevision();
          const next = update(latest);
          const saved = saveScenarioSnapshot(next) || next;
          expectedRevision = creatorWorldEditRevision(saved);
          await waitForLocalScenarioLibrarySave();
          assertCurrentRevision();
        });
        return commitQueue;
      };
      const resultsBySceneId: Record<string, CharacterStatePackageResult> = {};
      const failures: string[] = [];
      let completed = 0;
      const completedLocationIds = new Set<string>();
      const regionsById = new globalThis.Map(
        (scenarioSnapshot.mapRegions || []).map((region) => [region.id, region]),
      );
      const selectedRegionIds = Array.from(new Set(jobs.map((job) => job.regionId)));
      const savedActionsByLocationId =
        scenarioSnapshot.creativeBrief?.creatorCharacterActionsByLocationId || {};
      const mergePlannedStates = (
        requiredStates: typeof jobs[number]["requiredCharacterStates"],
        plannedStates: typeof jobs[number]["requiredCharacterStates"],
      ) => {
        if (!creatorCharacterStatePlanMatches(requiredStates, plannedStates)) {
          throw new Error("动作规划与固定人物名单或落点不一致，原计划未改变。");
        }
        const plannedById = new globalThis.Map(plannedStates.map((state) => [state.id, state]));
        return requiredStates.map((required) => {
          const planned = plannedById.get(required.id);
          if (!planned) throw new Error(`${required.characterName}缺少区域动作规划。`);
          return {
            ...required,
            stateLabel: planned.stateLabel,
            visualDescription: planned.visualDescription,
            preferredZone: planned.preferredZone,
            placementPoint2d: planned.placementPoint2d,
          };
        });
      };
      const markCompleted = (locationId: string) => {
        if (!isCurrentProject()) return;
        if (completedLocationIds.has(locationId)) return;
        completedLocationIds.add(locationId);
        completed = completedLocationIds.size;
        setCreatorStateBatchProgress({ completed, total: jobs.length });
        setCreatorWizardMessage(`区域规划、人物生图与裁切正在并行 ${completed}/${jobs.length}...`);
      };

      await Promise.all(selectedRegionIds.map(async (regionId, regionIndex) => {
        const regionJobs = jobs.filter((job) => job.regionId === regionId);
        const scoped = Boolean(edit || regionJobs.some(job =>
          scenarioSnapshot.creativeBrief?.creatorCharacterActionEditsByLocationId?.[job.locationId]));
        const planningJobs = scoped ? regionJobs : allJobs.filter((job) => job.regionId === regionId);
        const regionName = regionsById.get(regionId)?.name || "未分区区域";
        try {
          const actionsByLocationId: Record<string, typeof jobs[number]["requiredCharacterStates"]> = {};
          const planningGroups = new globalThis.Map<string, typeof planningJobs>();
          for (const job of planningJobs) {
            const savedEdit = scenarioSnapshot.creativeBrief?.creatorCharacterActionEditsByLocationId?.[job.locationId];
            const context = edit && !edit.resumeOnly ? {
              message: edit.message, instruction: edit.instruction, targetCharacterId: edit.targetCharacterId,
            } : savedEdit ? { message: savedEdit.message, instruction: savedEdit.instruction,
              targetCharacterId: savedEdit.targetCharacterId } : undefined;
            const directRoutineReady =
              !(edit && !edit.resumeOnly)
              && !savedEdit
              && job.requiredCharacterStates.length > 0
              && job.requiredCharacterStates.every((state) => state.actionSource === "routine");
            if (directRoutineReady) {
              // RULES P4 (2026-12-21): explicit routine goes straight to the image model
              // without an empty-scene LLM planner call or placementPoint2d foot guide.
              actionsByLocationId[job.locationId] = job.requiredCharacterStates.map(
                ({ placementPoint2d: _ignoredPoint, preferredZone: _ignoredZone, ...state }) => state,
              );
              continue;
            }
            const canReuse = !(edit && !edit.resumeOnly)
              // The state builder drops saved placements when the underlying routine changed.
              && job.requiredCharacterStates.every((state) => state.placementPoint2d)
              && creatorCharacterStatePlanMatches(job.requiredCharacterStates, savedActionsByLocationId[job.locationId])
              && (!savedEdit || savedEdit.inputSignature === creatorCharacterActionInputSignature(scenarioSnapshot, job.locationId, savedEdit));
            if (canReuse) {
              actionsByLocationId[job.locationId] = mergePlannedStates(job.requiredCharacterStates,
                savedActionsByLocationId[job.locationId] || []);
              continue;
            }
            const key = JSON.stringify(context || null);
            planningGroups.set(key, [...(planningGroups.get(key) || []), job]);
          }
          await Promise.all([...planningGroups].map(async ([key, group]) => {
            const context = JSON.parse(key) as { message: string; instruction: string; targetCharacterId?: string } | null;
            assertCurrentRevision();
            const planned = await planCreatorRegionCharacterActions({
              settings,
              activeScenario: scenarioSnapshot,
              region: { id: regionId, name: regionName },
              edit: context ? { ...context, locationIds: group.map(job => job.locationId),
                creatorSession: scenarioSnapshot.creativeBrief?.creatorSession } : undefined,
              scenes: group.map((job) => ({
                locationId: job.locationId,
                name: job.name,
                baseImageUrl: job.baseImageUrl,
                requiredCharacterStates: job.requiredCharacterStates,
                currentMaterialImageUrl: context ? job.currentScene.imageVariants.find(image =>
                  image.id === (job.currentScene.hotspots || []).filter(hotspot =>
                    hotspot.type === "visual_patch" && hotspot.characterStatePackageId).at(-1)?.characterStatePackageId)?.url : undefined,
              })),
            });
            if (Object.keys(planned.actionsByLocationId).length !== group.length
              || Object.keys(planned.actionsByLocationId).some(id => !group.some(job => job.locationId === id))) {
              throw new Error("动作规划返回了目标范围之外的场景，原内容未改变。");
            }
            const newActions = Object.fromEntries(
              group.map((job) => [
                job.locationId,
                mergePlannedStates(
                  job.requiredCharacterStates,
                  planned.actionsByLocationId[job.locationId] || [],
                ),
              ]),
            );
            Object.assign(actionsByLocationId, newActions);
            await saveProgress(current => ({
              ...current,
              creativeBrief: {
                ...(current.creativeBrief || {}),
                creatorCharacterActionsByLocationId: {
                  ...(current.creativeBrief?.creatorCharacterActionsByLocationId || {}),
                  ...newActions,
                },
                ...(context ? { creatorCharacterActionEditsByLocationId: {
                  ...current.creativeBrief?.creatorCharacterActionEditsByLocationId,
                  ...Object.fromEntries(group.map(job => [job.locationId, {
                    ...context,
                    inputSignature: creatorCharacterActionInputSignature(current, job.locationId, context),
                    revision: `${batchStartedAt}:${job.locationId}`,
                    pendingVisual: true,
                  }])),
                } } : {}),
                creatorDraft: true,
              },
            }));
          }));

          await generateCharacterStatePackages({
            settings,
            activeScenario: assertCurrentRevision(),
            statusValues: scenarioSnapshot.openingScenes?.[0]?.statusValues,
            worldCharacters,
            sceneHistory: scenes,
            requests: regionJobs
              .map((job, sceneIndex) => {
                // Single-person redraw: only the target is painted again; the
                // others keep their current artwork (RULES.md P14).
                const onlyTarget = edit?.targetCharacterId;
                const requiredCharacterStates = onlyTarget
                  ? actionsByLocationId[job.locationId].filter((state) => state.characterId === onlyTarget)
                  : actionsByLocationId[job.locationId];
                return {
                  ...job,
                  requiredCharacterStates,
                  targetCharacterId: requiredCharacterStates.length === 1
                    ? requiredCharacterStates[0].characterId
                    : undefined,
                  gameSeed: Date.now() + regionIndex * 100 + sceneIndex,
                  directorEventType: "first_enter_scene" as const,
                  creatorOwnedSceneIslandCrop: true,
                };
              })
              .filter((request) => {
                // Skip locations that don't contain the target character when doing single-person redraws.
                if (edit?.targetCharacterId && !request.requiredCharacterStates.length) {
                  console.info("[creator-single-person:skip-location]", {
                    locationId: request.locationId,
                    targetCharacterId: edit.targetCharacterId,
                    reason: "target character not at this location",
                  });
                  return false;
                }
                return true;
              }),
            onResult: async (event) => {
              markCompleted(event.locationId);
              console.info("[creator-state-batch:scene-complete]", {
                regionId,
                regionName,
                locationId: event.locationId,
                sceneId: event.sceneId,
                name: event.name,
                ok: event.ok,
                elapsedMs: event.elapsedMs,
                completed,
                total: jobs.length,
                error: event.error,
              });
              if (event.ok && event.result) {
                if (!regionJobs.some(job => job.currentScene.id === event.sceneId && job.locationId === event.locationId)) {
                  throw new Error("返回了未请求的场景结果，原内容未改变。");
                }
                await saveProgress(current => {
                  const updated = applyCreatorStatePackagesToScenario({
                    scenario: current,
                    resultsBySceneId: { [event.sceneId]: event.result! },
                    preserveCharacterAssignments: scoped,
                    onlyCharacterId: edit?.targetCharacterId,
                  });
                  return { ...updated, creativeBrief: { ...updated.creativeBrief, creatorDraft: true } };
                });
                resultsBySceneId[event.sceneId] = event.result;
                assertCurrentRevision();
                setSelectedCreatorInspectionLocationId(event.locationId);
              } else {
                failures.push(`${event.name}：${event.error || "生成失败"}`);
              }
            },
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          failures.push(`${regionName}：${message}`);
          regionJobs.forEach((job) => markCompleted(job.locationId));
        }
      }));
      if (!Object.keys(resultsBySceneId).length) {
        throw new Error(failures.join("；") || "所选场景都没有生成人物状态贴图。");
      }
      // A scoped action edit (including a retry) must not reset existing
      // character visits from the roster when the final draft is saved.
      const keepAssignments = Boolean(edit || jobs.some(job =>
        scenarioSnapshot.creativeBrief?.creatorCharacterActionEditsByLocationId?.[job.locationId]));
      const finalize = (scenario: Scenario) => prepareScenarioForPlayOrSave(
        keepAssignments ? scenario : syncStudioCharactersToOpeningWorld(scenario),
      );
      const generated = assertCurrentRevision();
      const issues = resumeOnly ? getCreatorBuildIssues(generated) : validateCreatorPlayableScenario(generated);
      if (issues.length || failures.length) {
        await saveProgress(current => finalize({
          ...current,
          creativeBrief: current.creativeBrief
            ? { ...current.creativeBrief, creatorDraft: true }
            : current.creativeBrief,
        }));
        setViewingScenario(assertCurrentRevision());
        if (failures.length) {
          setSelectedCreatorStateLocationIds(new Set(
            jobs
              .filter((job) => !resultsBySceneId[job.currentScene.id])
              .map((job) => job.locationId),
          ));
          setCreatorWizardError(failures.join("；"));
          setCreatorWizardMessage("成功场景已经保存；失败场景仍保持勾选，可以直接重试。");
          return false;
        }
        setSelectedCreatorStateLocationIds(new Set());
        setCreatorWizardMessage(
          `已保存 ${Object.keys(resultsBySceneId).length} 个场景的人物互动；可以进入已完成场景检查，也可以继续勾选下一批。`,
        );
        if (resumeOnly) setCreatorWizardError(issues.slice(0, 5).join("；"));
        return !resumeOnly;
      }
      await saveProgress(current => finalize({
        ...current,
        creativeBrief: current.creativeBrief
          ? { ...current.creativeBrief, creatorWorkflowVersion: 2, creatorDraft: false }
          : current.creativeBrief,
      }));
      setViewingScenario(assertCurrentRevision());
      setSelectedCreatorStateLocationIds(new Set());
      setCreatorWizardMessage("最终校验通过。场景、双向入口、地图、人物状态、抠图热点和作息已经齐全。");
      if (!resumeOnly) setPendingCreatorAdvance({
        title: "世界卡已经可以探索",
        message: "全部可玩内容已保存并通过校验。现在可以进入世界测试路线、人物和互动。",
        nextStep: 5,
        nextLabel: "进入世界",
        action: "enterWorld",
      });
      return true;
    } catch (error) {
      if (!isCurrentProject()) return false;
      setCreatorWizardError(error instanceof Error ? error.message : String(error));
      const pending = currentEditorSnapshotRef.current?.creativeBrief?.creatorCharacterActionEditsByLocationId || {};
      const pendingIds = jobs.filter(job => pending[job.locationId]?.pendingVisual).map(job => job.locationId);
      if (pendingIds.length) {
        setSelectedCreatorStateLocationIds(new Set(pendingIds));
        setCreatorWizardMessage(`已保存 ${pendingIds.length} 个场景的新动作计划，图片待更新；旧图保留，可继续补做。`);
      } else {
        setCreatorWizardMessage("本次入景已停止；此前保存的成果保留，请查看错误后再试。");
      }
      return false;
    } finally {
      const batchCompletedAt = Date.now();
      console.info("[creator-state-batch:complete]", {
        completedAt: batchCompletedAt,
        completedAtIso: new Date(batchCompletedAt).toISOString(),
        elapsedMs: batchCompletedAt - batchStartedAt,
        total: jobs.length,
      });
      setIsProducingPlayableCard(false);
      setCreatorStateBatchProgress(null);
    }
  }, [
    buildEditedScenario,
    isProducingPlayableCard,
    saveScenarioSnapshot,
    selectedCreatorStateLocationIds,
    settings,
  ]);

  const handleGenerateCreatorStyleConcepts = React.useCallback(async (
    target:
      | "scene-style"
      | "character-style"
      | "all",
    scenarioOverride?: Scenario,
  ) => {
    const scenarioSnapshot = scenarioOverride || buildEditedScenario();
    if (!scenarioSnapshot || isGeneratingCreatorConcepts) return;
    const styleRevision = creatorStyleRevision(scenarioSnapshot);
    const wantsSceneStyle = target === "scene-style" || target === "all";
    const wantsCharacterStyle = target === "character-style" || target === "all";
    const sceneStylePrompt = scenarioSnapshot.imagePrompt?.trim() || editImagePrompt.trim();
    const characterStylePrompt =
      scenarioSnapshot.characterArtGuide?.trim() || editCharacterArtGuide.trim();
    const missing = [
      wantsSceneStyle && !sceneStylePrompt ? "场景画风文字" : "",
      wantsCharacterStyle && !characterStylePrompt ? "人物画风文字" : "",
    ].filter(Boolean);
    if (missing.length > 0) {
      setCreatorWizardError(`请先完成${missing.join("和")}。`);
      return false;
    }

    const generationStartedAt = performance.now();
    setCreatorWizardError("");
    setCreatorWizardMessage("正在生成场景和人物画风参考图。人物画风会保存为候选，当前采用图将用于后续人设图。");
    setCreatorConceptTarget(target);
    setIsGeneratingCreatorConcepts(true);
    try {
      const [sceneStyleResult, characterStyleResult] =
        await Promise.allSettled([
        wantsSceneStyle
          ? generateCreatorConceptImage({
              settings,
              activeScenario: scenarioSnapshot,
              kind: "scene-style-reference",
            })
          : Promise.resolve(null),
        wantsCharacterStyle
          ? generateCreatorConceptImage({
              settings,
              activeScenario: scenarioSnapshot,
              kind: "character-style-reference",
            })
          : Promise.resolve(null),
      ]);

      const failures: string[] = [];
      let completed = 0;
      let nextSceneStyleReferenceImage = editSceneStyleReferenceImage;
      let nextCharacterStyleReferenceImage = editCharacterStyleReferenceImage;
      let nextSceneReferences = editStyleReferenceImages;
      let nextCharacterReferences = editCharacterArtStyleReferences;

      if (wantsSceneStyle) {
        if (sceneStyleResult.status === "fulfilled" && sceneStyleResult.value?.image) {
          const retainedSceneReferences = editStyleReferenceImages.length >= 12
            ? [editStyleReferenceImages[0], ...editStyleReferenceImages.slice(-10)]
            : editStyleReferenceImages;
          nextSceneReferences = normalizeStyleReferenceImages([
            ...retainedSceneReferences,
            sceneStyleResult.value.image,
          ]);
          nextSceneStyleReferenceImage = editStyleReferenceImages.length > 0
            ? editSceneStyleReferenceImage || { image: nextSceneReferences[0] }
            : sceneStyleResult.value;
          completed += 1;
        } else {
          failures.push(
            `场景画风参考图：${sceneStyleResult.status === "rejected" ? sceneStyleResult.reason?.message || "生成失败" : "没有返回图片"}`,
          );
        }
      }

      if (wantsCharacterStyle) {
        if (characterStyleResult.status === "fulfilled" && characterStyleResult.value?.image) {
          const generatedReference: ScenarioCharacterReferenceImage = {
            id: `world_character_style_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            image: characterStyleResult.value.image,
            prompt: characterStyleResult.value.prompt,
            note: "AI 生成人物画风参考",
            usage: "style",
            createdAt: characterStyleResult.value.createdAt || Date.now(),
          };
          const retainedCharacterReferences = editCharacterArtStyleReferences.length >= 12
            ? [editCharacterArtStyleReferences[0], ...editCharacterArtStyleReferences.slice(-10)]
            : editCharacterArtStyleReferences;
          nextCharacterReferences = [
            ...retainedCharacterReferences,
            generatedReference,
          ];
          nextCharacterStyleReferenceImage = editCharacterArtStyleReferences.length > 0
            ? editCharacterStyleReferenceImage || {
                image: nextCharacterReferences[0].image,
                prompt: nextCharacterReferences[0].prompt,
                createdAt: nextCharacterReferences[0].createdAt,
              }
            : characterStyleResult.value;
          completed += 1;
        } else {
          failures.push(
            `人物画风参考图：${characterStyleResult.status === "rejected" ? characterStyleResult.reason?.message || "生成失败" : "没有返回图片"}`,
          );
        }
      }

      if (completed > 0) {
        const currentSnapshot = currentEditorSnapshotRef.current;
        if (!currentSnapshot || creatorStyleRevision(currentSnapshot) !== styleRevision) {
          throw new Error("画风生成期间工程或画风已修改，本轮图片未覆盖当前编辑。");
        }
        latestStyleReferenceImagesRef.current = nextSceneReferences;
        latestCharacterArtStyleReferencesRef.current = nextCharacterReferences;
        setEditSceneStyleReferenceImage(nextSceneStyleReferenceImage);
        setEditCharacterStyleReferenceImage(nextCharacterStyleReferenceImage);
        setEditStyleReferenceImages(nextSceneReferences);
        setEditCharacterArtStyleReferences(nextCharacterReferences);
        const savedCharacterArtGuide =
          scenarioSnapshot.characterArtGuide?.trim() || editCharacterArtGuide.trim();
        persistScenarioSnapshot(prepareScenarioForPlayOrSave({
          ...currentSnapshot,
          styleReferenceImages: nextSceneReferences,
          referenceImage: nextSceneReferences[0] || "",
          characterArtGuide: savedCharacterArtGuide,
          characterArtStyle:
            savedCharacterArtGuide || nextCharacterReferences.length > 0
              ? {
                  prompt: savedCharacterArtGuide || undefined,
                  referenceImages: nextCharacterReferences,
                  updatedAt: Date.now(),
                }
              : undefined,
          creativeBrief: {
            ...(currentSnapshot.creativeBrief || scenarioSnapshot.creativeBrief || {}),
            sceneStyleReferenceImage: nextSceneStyleReferenceImage,
            characterStyleReferenceImage: nextCharacterStyleReferenceImage,
            updatedAt: Date.now(),
          },
        }));
      }
      const elapsedSeconds = ((performance.now() - generationStartedAt) / 1000).toFixed(1);
      setCreatorWizardMessage(
        failures.length > 0
          ? `画风参考部分完成，成功 ${completed} 项，用时 ${elapsedSeconds} 秒。失败的部分可以单独重试。`
          : target === "all"
            ? `两张画风参考图已经加入候选；当前采用的人物画风会用于后续人设图。用时 ${elapsedSeconds} 秒。`
            : wantsCharacterStyle
              ? `人物画风参考图已经加入候选；当前采用图会用于后续人设图。用时 ${elapsedSeconds} 秒。`
              : `这张画风参考图已经加入候选，用时 ${elapsedSeconds} 秒。`,
      );
      if (failures.length > 0) setCreatorWizardError(failures.join("；"));
      return failures.length === 0;
    } finally {
      setCreatorConceptTarget(null);
      setIsGeneratingCreatorConcepts(false);
    }
  }, [
    buildEditedScenario,
    editCharacterArtGuide,
    editCharacterArtStyleReferences,
    editCharacterStyleReferenceImage,
    editImagePrompt,
    editSceneStyleReferenceImage,
    editStyleReferenceImages,
    getLatestSavedScenario,
    isGeneratingCreatorConcepts,
    persistScenarioSnapshot,
    setEditCharacterArtStyleReferences,
    setEditCharacterStyleReferenceImage,
    setEditSceneStyleReferenceImage,
    setEditStyleReferenceImages,
    settings,
  ]);

  const playerNumericStatusItems = React.useMemo(() => (editStatusPanel.items || []).filter(
    (item) => item.type === "number" && item.group === "player",
  ), [editStatusPanel.items]);
  const readScenarioCardReference = React.useCallback(
    (file: File) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(String(ev.target?.result || ""));
        reader.onerror = () => reject(new Error("读取图片失败，请换一张图片重试。"));
        reader.readAsDataURL(file);
      }),
    [],
  );

  const addCreatorChatImages = React.useCallback(async (files: FileList | null) => {
    const room = Math.max(0, 3 - creatorChatImages.length);
    const candidates = Array.from(files || [])
      .filter((file) => file.type.startsWith("image/"))
      .slice(0, room);
    if (!candidates.length) return;
    const oversized = candidates.find((file) => file.size > 8 * 1024 * 1024);
    if (oversized) {
      setCreatorChatError(`“${oversized.name}”超过 8MB，请换一张较小的图片。`);
      return;
    }
    try {
      const images = await Promise.all(candidates.map(async (file) => ({
        id: `creator_chat_image_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        name: file.name || "上传图片",
        image: await readScenarioCardReference(file),
      })));
      setCreatorChatImages((current) => [...current, ...images].slice(0, 3));
      setCreatorChatError("");
    } catch (error) {
      setCreatorChatError((error as Error).message || "读取图片失败，请换一张图片重试。");
    }
  }, [creatorChatImages.length, readScenarioCardReference]);

  const addWorldStyleReferences = React.useCallback(
    async (files: FileList | null) => {
      const projectId = latestViewingScenarioRef.current?.id;
      const imageFiles = Array.from(files || []).filter((file) =>
        file.type.startsWith("image/"),
      );
      if (imageFiles.length === 0) return;
      setCreatorWizardError("");
      try {
        const images = await Promise.all(imageFiles.map(readScenarioCardReference));
        if (latestViewingScenarioRef.current?.id !== projectId) return;
        const nextImages = normalizeStyleReferenceImages([
          ...latestStyleReferenceImagesRef.current,
          ...images,
        ]);
        latestStyleReferenceImagesRef.current = nextImages;
        setEditStyleReferenceImages(nextImages);
        saveStyleReferenceImagesSnapshot(nextImages);
      } catch (error) {
        if (latestViewingScenarioRef.current?.id !== projectId) return;
        setCreatorWizardError(
          error instanceof Error ? error.message : "读取场景画风参考图失败。",
        );
      }
    },
    [readScenarioCardReference, saveStyleReferenceImagesSnapshot, setEditStyleReferenceImages],
  );

  const addIllustratedMapStyleReference = React.useCallback(
    async (file: File | null | undefined) => {
      if (!file || !file.type.startsWith("image/")) return;
      setCreatorWizardError("");
      try {
        const dataUrl = await readScenarioCardReference(file);
        const image = await persistClientImage(dataUrl, "scenario_illustrated_map_anchor", {
          scenarioId: viewingScenario?.id,
          source: "illustrated_map_anchor",
        });
        setEditIllustratedMapStyleReferenceImage(image);
        saveIllustratedMapStyleReferenceSnapshot(image);
      } catch (error) {
        setCreatorWizardError(
          error instanceof Error ? error.message : "读取绘卷锚图失败。",
        );
      }
    },
    [
      readScenarioCardReference,
      saveIllustratedMapStyleReferenceSnapshot,
      setEditIllustratedMapStyleReferenceImage,
      viewingScenario?.id,
    ],
  );

  const addScenarioCardReferences = React.useCallback(
    async (files: FileList | null) => {
      const imageFiles = Array.from(files || []).filter((file) =>
        file.type.startsWith("image/"),
      );
      if (imageFiles.length === 0) return;
      setImageGenerationError("");
      try {
        const images = await Promise.all(imageFiles.map(readScenarioCardReference));
        setScenarioCardReferences((current) => [
          ...current,
          ...images.map((image) => ({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            image,
            useStyle: true,
            useElements: true,
            note: "",
          })),
        ]);
      } catch (err) {
        setImageGenerationError(
          err instanceof Error ? err.message : "读取图片失败，请换一张图片重试。",
        );
      }
    },
    [readScenarioCardReference],
  );

  const updateScenarioCardReference = React.useCallback(
    (id: string, patch: Partial<ScenarioCardReference>) => {
      setScenarioCardReferences((current) =>
        current.map((reference) =>
          reference.id === id ? { ...reference, ...patch } : reference,
        ),
      );
    },
    [],
  );

  const removeScenarioCardReference = React.useCallback((id: string) => {
    setScenarioCardReferences((current) =>
      current.filter((reference) => reference.id !== id),
    );
  }, []);

  const canGenerateScenarioFromReferences =
    scenarioCardReferences.length > 0 &&
    scenarioCardReferences.some(
      (reference) => reference.useStyle || reference.useElements,
    );

  const generateScenarioFromReferences = React.useCallback(async () => {
    if (!canGenerateScenarioFromReferences || isGeneratingFromImage) return;
    setImageGenerationError("");
    setIsGeneratingFromImage(true);
    try {
      const activeReferences = scenarioCardReferences
        .filter((reference) => reference.useStyle || reference.useElements)
        .map((reference) => ({
          image: reference.image,
          useStyle: reference.useStyle,
          useElements: reference.useElements,
          note: reference.note,
        }));
      const data = await generateScenarioFromImage({
        references: activeReferences,
        title: editTitle,
        description: editDesc,
        settings,
      });
      setEditTitle(data.title);
      setEditDesc(data.description);
      setEditPlayerIdentity(data.playerIdentity || "");
      setEditStartingLocation(data.startingLocation || "");
      setEditSeedLocationsText((data.seedLocations || []).join("\n"));
      setEditPresetLocations(
        createPresetLocationsFromSeeds(data.startingLocation || "", data.seedLocations || []),
      );
      setEditMainObjective(data.mainObjective || "");
      setEditPrompt(data.systemPrompt);
      setEditImagePrompt(data.imagePrompt);
      setEditImage(activeReferences[0]?.image || "");
      setEditStyleReferenceImages(
        normalizeStyleReferenceImages(
          activeReferences
            .filter((reference) => reference.useStyle)
            .map((reference) => reference.image),
          activeReferences[0]?.image,
        ),
      );
    } catch (err) {
      setImageGenerationError(
        err instanceof Error ? err.message : "图片生成角色/场景卡失败",
      );
    } finally {
      setIsGeneratingFromImage(false);
    }
  }, [
    canGenerateScenarioFromReferences,
    editDesc,
    editTitle,
    isGeneratingFromImage,
    scenarioCardReferences,
    setEditDesc,
    setEditImage,
    setEditImagePrompt,
    setEditMainObjective,
    setEditPlayerIdentity,
    setEditPrompt,
    setEditStyleReferenceImages,
    setEditPresetLocations,
    setEditSeedLocationsText,
    setEditStartingLocation,
    setEditTitle,
    settings,
  ]);

  const creatorActionLabels = [
    "",
    "生成或更新世界企划",
    "生成区域与空间",
    "设计地点与连接",
    "一键生成与安排人物",
    "生成互动并完成世界",
  ];
  const creatorAnyAiBusy =
    deepAgent.busy ||
    reportBusy ||
    Boolean(creatorBuildPhase) ||
    entranceRepairBusy ||
    sceneRedrawBusy ||
    worldDesignBusy ||
    creatorChatBusy ||
    creativePlanStatus !== "idle" ||
    isGeneratingCreatorConcepts ||
    isProducingPlayableCard ||
    isGeneratingFromImage ||
    Boolean(characterVisualGeneration) ||
    Boolean(characterDesignBatchProgress) ||
    Boolean(characterPortraitBatchProgress) ||
    isGeneratingMapBlueprint ||
    isGeneratingMapRegionPlan ||
    isGeneratingCharacterRoster ||
    isGeneratingCharacterProfiles ||
    isGeneratingCharacterTextStage ||
    isExpandingMapRegion ||
    Boolean(visualBriefRegionId) ||
    isGeneratingSelectedRegions ||
    isGeneratingOpeningWorldPackage ||
    isRefreshingCreatorLocationChanges ||
    Boolean(studioBusy);
  // A failed run leaves nothing saved, so drop the display-only markers once work stops.
  React.useEffect(() => {
    if (!creatorAnyAiBusy && liveBriefLocationIds.size) setLiveBriefLocationIds(new Set());
  }, [creatorAnyAiBusy]);

  // The old handlers remain the source of truth. This only chains their
  // existing calls so the player does not have to press every stage button.
  const generateOriginalTextWorld = React.useCallback(async () => {
    if (worldDesignRunRef.current || creatorAnyAiBusy || !editCreativeWish.trim() || regionCountPlanError) return false;
    const original = buildEditedScenario();
    if (!original) return false;
    if (deepAgentEnabled) {
      const prefetched = !original.creativeBrief?.planText?.trim() ? await takePrefetchedOverview(original) : undefined;
      const withOverview = prefetched?.planText?.trim() ? applyDeepWorldOverview(original, prefetched) : original;
      const snapshot = saveScenarioSnapshot({
        ...withOverview,
        creativeBrief: { ...withOverview.creativeBrief, creatorDraft: true,
          ...(!original.mapRegions?.length ? { connectionPlanningVersion:
            balancedTopologyExperiment || original.creativeBrief?.creatorInterview ? BALANCED_TOPOLOGY : topologyFirstExperiment ? PROGRAM_TOPOLOGY
              : original.creativeBrief?.connectionPlanningVersion || "candidate-constraints-v1" } : {}) },
      });
      if (!snapshot) return false;
      currentEditorSnapshotRef.current = snapshot;
      await deepAgent.start(snapshot);
      return true;
    }
    const timing = startCreatorRunTiming(original.id);
    let timingPassed = false;
    let styleTask: Promise<boolean | undefined> | undefined;
    let styleError: unknown;
    worldDesignRunRef.current = true;
    worldDesignErrorRef.current = "";
    creatorBuildStopRef.current = false;
    setWorldDesignBusy(true);
    setCreativePlanError("");
    setMapBlueprintError("");
    setCharacterGenerationError("");
    setCreatorBuildError("");
    setCreatorBuildMessage("");
    setCreativePlanMessage("正在按原流程生成世界文字规划...");
    const snapshot = () => {
      if (creatorBuildStopRef.current) throw new Error("已在本阶段结束后暂停，成功结果已保留。");
      const latest = currentEditorSnapshotRef.current;
      if (!latest || latest.id !== original.id) throw new Error("当前工程已切换，已停止后续生成。");
      return latest;
    };
    try {
      let current = original;
      if (!current.creativeBrief?.planText?.trim()) {
        if (!await timing.stage("world-overview", () => handleGenerateCreativePlan(undefined, true))) {
          throw new Error(worldDesignErrorRef.current || "世界概览生成失败。");
        }
        current = snapshot();
      }
      if (jointPlannerExperiment && !current.mapRegions?.length
        && !current.creativeBrief?.jointPlanningDraft?.result) {
        setCreativePlanMessage("正在把世界概览扩展为联网总策划蓝图；完成后再展开具体场景...");
        const jointResult = await timing.stage("joint-planning", () => generateJointWorldPlanning(
          current,
          settings,
          mapBlueprintBrief,
          event => {
            const latest = currentEditorSnapshotRef.current;
            if (!latest || latest.id !== current.id) throw new Error("当前工程已切换，已停止总策划生成。");
            if (event.type !== "checkpoint" && event.type !== "result") return;
            const saved = saveScenarioSnapshot({
              ...latest,
              creativeBrief: {
                ...latest.creativeBrief,
                jointPlanningDraft: event.draft,
                ...(event.type === "result" ? { regionCatalog: event.regionCatalog } : {}),
              },
            });
            if (saved) {
              currentEditorSnapshotRef.current = saved;
              setViewingScenario(saved);
            }
          },
        ));
        const latest = snapshot();
        const plan = jointResult.draft.result;
        if (!plan) throw new Error("总策划没有返回可继续展开的定稿蓝图。");
        const regions = jointPlanRegions(plan);
        const roster = jointPlanRoster(plan);
        current = saveScenarioSnapshot({
          ...latest,
          mapRegions: regions,
          mapSpaces: plan.mapSpaces,
          creativeBrief: {
            ...latest.creativeBrief,
            regionCount: regions.length,
            regionCountTarget: regions.length,
            characterCount: roster.length,
            characterCountManual: false,
            characterRoster: roster,
            researchRecords: mergeCreatorResearch(
              latest.creativeBrief?.researchRecords,
              [{
                id: `joint-world-${latest.id}-${latest.creativeBrief?.jointPlanningDraft?.inputHash?.slice(0, 16) || "current"}`,
                task: "联网总策划",
                createdAt: Date.now(),
                status: "completed",
                sources: latest.creativeBrief?.jointPlanningDraft?.research?.sources || [],
                excerpt: latest.creativeBrief?.jointPlanningDraft?.research?.text?.slice(0, 1600),
              }],
            ),
            regionPlanInstruction: [
              "本区域与场景名单来自联网总策划蓝图,后续只补全场景正文和真实连接，不重新决定区域或场景名单。",
              ...plan.notes,
            ].join("\n"),
            regionCatalog: jointResult.regionCatalog,
            worldDesign: {
              ...latest.creativeBrief?.worldDesign,
              wish: latest.creativeBrief?.wish || "",
              planningMode: "regional",
              phase: "regions",
              error: undefined,
            },
          },
        }) || latest;
        currentEditorSnapshotRef.current = current;
        setViewingScenario(current);
        setEditRegionCount(regions.length);
        setEditCharacterCount(roster.length);
      }
      const needsSceneStyleReference = !current.creativeBrief?.sceneStyleReferenceImage?.image;
      const needsCharacterStyleReference = !current.creativeBrief?.characterStyleReferenceImage?.image;
      if (!current.creativeBrief?.creatorInterview && (needsSceneStyleReference || needsCharacterStyleReference)) {
        const styleTarget = needsSceneStyleReference && needsCharacterStyleReference
          ? "all" : needsSceneStyleReference ? "scene-style" : "character-style";
        styleTask = timing.stage("style-examples", async () => Boolean(await handleGenerateCreatorStyleConcepts(styleTarget, current)))
          .catch(error => { styleError = error; return false; });
      }
      if (!current.mapRegions?.length) {
        current = saveScenarioSnapshot({
          ...current,
          creativeBrief: { ...current.creativeBrief,
            connectionPlanningVersion: balancedTopologyExperiment || current.creativeBrief?.creatorInterview
              ? BALANCED_TOPOLOGY : topologyFirstExperiment ? PROGRAM_TOPOLOGY : "candidate-constraints-v1" },
        }) || current;
        const generatedRegions = await timing.stage("regions-and-spaces", () => generateRegionPlan(current, false, true));
        current = snapshot();
        if (!generatedRegions) {
          throw new Error(worldDesignErrorRef.current || "区域规划生成失败。");
        }
      }
      if (!current.mapRegions?.length) {
        throw new Error("区域规划没有返回可用区域。");
      }
      const allRegionsHaveLocations = current.mapRegions.every(region =>
        (current.presetLocations || []).some(location => location.regionId === region.id),
      );
      if (!allRegionsHaveLocations) {
        if (!await timing.stage("regional-scenes", () => finishRegionalSceneDesign(current))) {
          throw new Error(worldDesignErrorRef.current || "各区域地点生成失败。");
        }
        current = snapshot();
      }
      if (!current.presetLocations?.length) {
        throw new Error("具体地点规划没有返回可用场景。");
      }
      if (
        current.mapRegions?.length &&
        (current.creativeBrief?.worldDesign?.phase !== "complete" ||
          validateCreatorLocationGraph(current.mapRegions || [], current.presetLocations || [], current.mapPortals || []).length)
      ) {
        if (!await timing.stage("connections", () => finishWorldStructure(current))) {
          throw new Error(worldDesignErrorRef.current || "场景连接生成失败。");
        }
        current = snapshot();
      }
      setCreatorBuildPhase("briefs");
      // RULES G30 (owner 2026-11-05: "不用人物名单……现在第一步就是，先生成场景"): worlds built from
      // the new-world idea stop after scenes and painting briefs; characters come later in their own flow.
      const scenesOnly = Boolean(current.creativeBrief?.creatorInterview);
      setCreativePlanMessage(scenesOnly ? "场景与连接已完成，正在写全景作画说明..."
        : "场景与连接已完成，正在并行生成全景画面说明和完整人物文字...");
      const results = await Promise.allSettled([
        timing.stage("scene-visual-briefs", async () => {
          const latest = snapshot();
          // RULES G62: after 「先画起点区域」 no briefs are written here; drawing the start region
          // writes its own (studioDraw), and every other region gets them when the player draws it.
          if (creatorBriefRegionIds(latest)) return latest;
          if (!(latest.presetLocations || []).some(location => !isLocationVisualBriefReady(location))) return latest;
          const prepared = await prepareCreatorLocationsAndRoutes("", "all", {
            scenarioOverride: latest, throwOnFailure: true, parallel: true,
          });
          if (!prepared) throw new Error("场景作画说明生成失败。");
          return prepared;
        }),
        scenesOnly ? Promise.resolve(true) : timing.stage("characters", async () => {
          if (!await completeCreatorCharacterStep("", snapshot(), true, true)) {
            throw new Error("人物名单、活动安排或人物档案生成失败；成功部分已保存，详细原因见人物栏目。");
          }
          return true;
        }),
      ]);
      const failed = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
      if (failed.length) throw new Error(failed.map(result =>
        result.reason instanceof Error ? result.reason.message : String(result.reason)).join("\n"));
      current = snapshot();
      if (!creatorBriefRegionIds(current) && (current.presetLocations || []).some(location => !isLocationVisualBriefReady(location))) {
        throw new Error("仍有场景缺少全景画面说明。");
      }
      if (styleTask && !await styleTask) throw styleError || new Error("画风图片实例生成失败。");
      current = snapshot();
      saveScenarioSnapshot({
        ...current,
        creativeBrief: { ...current.creativeBrief, creatorDraft: true },
      });
      await waitForLocalScenarioLibrarySave();
      setCreatorGuideStep(2);
      setCreativePlanMessage(
        scenesOnly
          ? `场景已写好：${current.mapRegions?.length || 0} 个区域、${current.presetLocations?.length || 0} 个场景，连接和作画说明已保存。人物之后单独做。`
          : `原流程文字规划已完成：${current.mapRegions?.length || 0} 个区域、${current.presetLocations?.length || 0} 个地点，连接、作画说明和人物文字已保存。图片素材仍在原来的后续入口生成。`,
      );
      timingPassed = true;
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      worldDesignErrorRef.current = message;
      setMapBlueprintError(message);
      setCreativePlanMessage("已完成的旧流程结果保留；再次点击会从缺失阶段继续。");
      return false;
    } finally {
      // Settle independent work before releasing the run lock or stopping timing.
      await styleTask;
      await timing.finish(timingPassed);
      worldDesignRunRef.current = false;
      setWorldDesignBusy(false);
      setCreatorBuildPhase(null);
    }
  }, [
    buildEditedScenario,
    completeCreatorCharacterStep,
    creatorAnyAiBusy,
    editCreativeWish,
    finishRegionalSceneDesign,
    finishWorldStructure,
    generateRegionPlan,
    generateJointWorldPlanning,
    handleGenerateCreatorStyleConcepts,
    handleGenerateCreativePlan,
    mapBlueprintBrief,
    prepareCreatorLocationsAndRoutes,
    regionCountPlanError,
    saveScenarioSnapshot,
    setEditCharacterCount,
    setEditRegionCount,
    setViewingScenario,
    topologyFirstExperiment,
    balancedTopologyExperiment,
    deepAgentEnabled,
    jointPlannerExperiment,
    deepAgent.start,
  ]);

  const saveInterview = (interview: CreatorInterviewState) => {
    const snapshot = currentEditorSnapshotRef.current || buildEditedScenario();
    if (!snapshot || snapshot.id !== viewingScenario?.id) throw new Error("当前草稿已改变，未覆盖新内容。请重新打开草稿。");
    const title = interview.suggestion?.title.trim() || snapshot.title;
    setEditTitle(title);
    setCreatorWebSearchEnabled(upgradeCreatorInterview(interview).allowWebSearch);
    const saved = persistScenarioSnapshot({ ...snapshot, title, creativeBrief: { ...snapshot.creativeBrief, allowWebSearch: upgradeCreatorInterview(interview).allowWebSearch, creatorInterview: interview } },
      { throwOnError: true });
    void waitForLocalScenarioLibrarySave().then(() => {
      if (saved && creatorSessionScenarioIdRef.current === saved.id) creatorSessionBaselineRef.current = copyCard(saved);
    }, () => {});
  };
  const recoverInterview = async (interview: CreatorInterviewState, forceCopy = false) => {
    const original = currentEditorSnapshotRef.current || buildEditedScenario();
    if (!original || original.id !== latestViewingScenarioRef.current?.id) throw new Error("请重新打开当前草稿。");
    const snapshot = { ...original, title: interview.suggestion?.title.trim() || original.title,
      creativeBrief: { ...original.creativeBrief, allowWebSearch: upgradeCreatorInterview(interview).allowWebSearch, creatorInterview: interview } };
    const recovered = await recoverCreatorPlanningDraft(creatorSessionBaselineRef.current, snapshot,
      () => latestViewingScenarioRef.current?.id === original.id, forceCopy);
    if (latestViewingScenarioRef.current?.id !== original.id) return true;
    flushSync(() => {
      setCreatorWebSearchEnabled(recovered.scenario.creativeBrief?.allowWebSearch !== false);
      latestScenariosRef.current = recovered.scenarios;
      latestViewingScenarioRef.current = recovered.scenario;
      currentEditorSnapshotRef.current = recovered.scenario;
      creatorSessionBaselineRef.current = copyCard(recovered.scenario);
      setScenarios(recovered.scenarios); setViewingScenario(recovered.scenario);
      setSelectedScenarioId(recovered.scenario.id); setEditTitle(recovered.scenario.title);
      setCreatorWizardError("");
      setInterviewRecovery({ id: recovered.scenario.id, copied: recovered.copied, resume: recovered.copied && interview.version === 2 && Boolean(interview.pendingMessageId) });
    });
    return recovered.copied;
  };
  React.useEffect(() => {
    if (!pendingInterviewGeneration) return;
    if (pendingInterviewGeneration !== viewingScenario?.id) { setPendingInterviewGeneration(null); return; }
    if (creatorAnyAiBusy) return;
    setPendingInterviewGeneration(null);
    setPendingStartDraw(pendingInterviewGeneration);
    void generateOriginalTextWorld();
  }, [pendingInterviewGeneration, viewingScenario?.id, creatorAnyAiBusy, generateOriginalTextWorld]);
  // RULES G30/G49/G62: once the text world is idle, draw what the player chose at the end of step 1:
  // 「先画起点区域」 (default) or 「全部画出来」. Drawing goes through studioDraw, which first decides the
  // regions' light (T22) and writes any missing painting briefs, then draws panoramas and map tiles.
  React.useEffect(() => {
    if (!pendingStartDraw) return;
    if (pendingStartDraw !== viewingScenario?.id) { setPendingStartDraw(null); return; }
    if (creatorAnyAiBusy || worldDesignRunRef.current) return;
    // Start drawing as soon as deterministic text stages are complete and synced;
    // do not block image generation behind the background review agent loop.
    if (deepAgentEnabled && !deepAgent.textWorkflowReady && (deepAgent.busy || !deepAgent.settled)) return;
    const base = buildEditedScenario();
    if (!base) return;
    const allRegionIds = [...new Set(editPresetLocations.map(location => location.regionId || "").filter(Boolean))];
    if (!allRegionIds.length || base.creativeBrief?.worldDesign?.phase !== "complete") return;
    const briefRegions = creatorBriefRegionIds(base);
    if (editPresetLocations.some(location => (!briefRegions || briefRegions.has(location.regionId || ""))
      && !isLocationVisualBriefReady(location))) return;
    setPendingStartDraw(null);
    const drawAll = (base.creativeBrief?.creatorInterview as { drawScope?: string } | undefined)?.drawScope === "all";
    const startRegionId = creatorStartRegionId(base);
    const regionIds = drawAll ? allRegionIds : [allRegionIds.includes(startRegionId) ? startRegionId : allRegionIds[0]];
    const scenes = editPresetLocations.filter(location => regionIds.includes(location.regionId || "")).length;
    const rest = allRegionIds.length - regionIds.length;
    const drawingNotice = drawAll
      ? `文字写好了，正在画全部 ${regionIds.length} 个区域的 ${scenes} 个场景（图片模型）。`
      : `文字写好了，正在画起点区域“${editMapRegions.find(region => region.id === regionIds[0])?.name || "起点"}”的 ${scenes} 个场景（图片模型）。${rest ? `其余 ${rest} 个区域点开后按「画出来」再画。` : ""}`;
    setMapBlueprintMessage(drawingNotice);
    // The notice describes work in progress; drop it once that drawing is over.
    void Promise.resolve(studioDrawRef.current?.(regionIds, base))
      .finally(() => setMapBlueprintMessage(current => current === drawingNotice ? "" : current));
  }, [pendingStartDraw, viewingScenario?.id, creatorAnyAiBusy, deepAgentEnabled, deepAgent.busy, deepAgent.settled,
    deepAgent.textWorkflowReady, editPresetLocations, editMapRegions, buildEditedScenario]);
  // RULES G39 (owner 2026-11-07): the world-settings call does not need the organized list for a
  // finished scenes-only draft (the list is the draft), so it starts with the build, alongside organizing.
  const prefetchedOverviewRef = React.useRef<{ scenarioId: string; key: string;
    result: Promise<Awaited<ReturnType<typeof generateCreativeWorldPlan>> | undefined> }>();
  const prefetchInterviewOverview = (interview: CreatorInterviewState) => {
    const original = buildEditedScenario();
    if (!original) return;
    let confirmed: ReturnType<typeof confirmCreatorInterview>;
    try { confirmed = confirmCreatorInterview(interview); } catch { return; }
    const setup = confirmed.suggestion!;
    if (setup.characterCount !== 0) return; // older drafts still let organizing add scenes and people
    const key = creatorPlanningSourceKey(confirmed);
    if (prefetchedOverviewRef.current?.scenarioId === original.id && prefetchedOverviewRef.current.key === key) return;
    const wish = creatorInterviewWish(confirmed);
    const derivedCharArt = deriveCharacterArtGuideFromSceneStyle(setup.artGuide);
    const scenario: Scenario = { ...original, title: setup.title, imagePrompt: setup.artGuide, characterArtGuide: derivedCharArt,
      creativeBrief: { ...original.creativeBrief, wish, allowWebSearch: confirmed.allowWebSearch, creatorInterview: confirmed, creatorDraft: true,
        regionCount: setup.regionCount, regionCountTarget: setup.regionCount,
        characterCount: setup.characterCount, characterCountManual: true,
        worldSourceMode: setup.worldSourceMode, worldSourceName: setup.worldSourceName } };
    prefetchedOverviewRef.current = { scenarioId: original.id, key,
      result: generateCreativeWorldPlan({ scenario, settings, wish, recommendRegionCount: true }).catch(() => undefined) };
  };
  const takePrefetchedOverview = (scenario: Scenario) => {
    const entry = prefetchedOverviewRef.current;
    const interview = scenario.creativeBrief?.creatorInterview;
    if (!entry || entry.scenarioId !== scenario.id || !interview) return undefined;
    try { if (creatorPlanningSourceKey(upgradeCreatorInterview(interview)) !== entry.key) return undefined; }
    catch { return undefined; }
    prefetchedOverviewRef.current = undefined;
    return entry.result;
  };
  const confirmInterview = async (interview: CreatorInterviewState) => {
    const confirmed = confirmCreatorInterview(interview);
    const setup = confirmed.suggestion!;
    const original = buildEditedScenario();
    if (!original || original.mapRegions?.length || original.presetLocations?.length) {
      throw new Error("这个工程已有文字方案，请在原方案中修改。");
    }
    const wish = creatorInterviewWish(confirmed);
    const approvedContext = creatorInterviewContext(confirmed);
    // RULES G33: the auto-drawn style sample is the world's scene style preview when there is no older manual one.
    // (Display only: style reference inputs are off in image generation, IMAGE_STYLE_REFERENCE_INPUTS_ENABLED.)
    const styleSamples = creatorPlanningStyleSamples(confirmed, creatorSampleKeys(confirmed, original, settings));
    const styleSample = styleSamples?.panorama;
    // RULES G33/G39: the auto-drawn map tile sample becomes the map style reference (the first tile is drawn from it).
    const mapStyleSample = !original.illustratedMapArtReferenceImage ? styleSamples?.map?.image : undefined;
    const stylePreview = creatorPlanningStylePreview(confirmed) || (styleSample
      ? { artGuide: setup.artGuide, image: styleSample.image, prompt: styleSample.prompt, createdAt: confirmed.styleSamples!.createdAt }
      : undefined);
    const sceneReferences = stylePreview
      ? normalizeStyleReferenceImages([stylePreview.image, ...(original.styleReferenceImages || [])])
      : original.styleReferenceImages;
    const derivedCharArt = deriveCharacterArtGuideFromSceneStyle(setup.artGuide);
    const snapshot: Scenario = applyFinalizedPlanningWorld({ ...original, title: setup.title,
      imagePrompt: setup.artGuide, characterArtGuide: derivedCharArt,
      // RULES T10/T15: the one world time lives on the scenario (scene light and the studio read it there).
      ...(setup.worldTimeOfDay?.trim() ? { worldTimeOfDay: setup.worldTimeOfDay.trim() } : {}),
      ...(stylePreview ? { styleReferenceImages: sceneReferences, referenceImage: stylePreview.image } : {}),
      ...(mapStyleSample ? { illustratedMapArtReferenceImage: mapStyleSample } : {}),
      creativeBrief: { ...original.creativeBrief, wish, allowWebSearch: confirmed.allowWebSearch, creatorInterview: confirmed, creatorSession: approvedContext,
        creatorWorkflowVersion: 2, creatorDraft: true, worldDesignTarget: "scenes",
        ...(stylePreview ? { sceneStyleReferenceImage: { image: stylePreview.image, prompt: stylePreview.prompt, createdAt: stylePreview.createdAt } } : {}),
        regionCount: setup.regionCount, regionCountTarget: setup.regionCount,
        characterCount: setup.characterCount, characterCountManual: true,
        worldSourceMode: setup.worldSourceMode, worldSourceName: setup.worldSourceName,
        connectionPlanningVersion: BALANCED_TOPOLOGY },
    }, confirmed);
    // Commit one snapshot and synchronize the existing form before its normal autosave can run.
    flushSync(() => {
      setCreatorWebSearchEnabled(confirmed.allowWebSearch);
      creatorConversationRef.current = approvedContext; setCreatorSession(approvedContext);
      setEditTitle(setup.title); setEditCreativeWish(wish);
      setEditCreativePlanText("");
      setEditImagePrompt(setup.artGuide); setEditCharacterArtGuide(derivedCharArt);
      if (stylePreview) {
        latestStyleReferenceImagesRef.current = sceneReferences!;
        setEditStyleReferenceImages(sceneReferences!);
        setEditSceneStyleReferenceImage({ image: stylePreview.image, prompt: stylePreview.prompt, createdAt: stylePreview.createdAt });
      }
      if (mapStyleSample) setEditIllustratedMapArtReferenceImage(mapStyleSample);
      setEditRegionCount(setup.regionCount); setRegionCountTargetDraft(String(setup.regionCount));
      setEditCharacterCount(snapshot.creativeBrief!.characterCount!); setCharacterCountTargetDraft(String(snapshot.creativeBrief!.characterCount));
      latestMapRegionsRef.current = snapshot.mapRegions || [];
      latestMapSpacesRef.current = snapshot.mapSpaces || [];
      latestMapPortalsRef.current = snapshot.mapPortals || [];
      setEditMapRegions(snapshot.mapRegions || []); setEditPresetLocations(snapshot.presetLocations || []);
      setEditMapSpaces(snapshot.mapSpaces || []); setEditMapPortals(snapshot.mapPortals || []);
      setEditCharacterRoster(snapshot.creativeBrief!.characterRoster || []);
      setEditStartingLocation(snapshot.startingLocation || "");
      setEditSeedLocationsText((snapshot.seedLocations || []).join("\n"));
      setEditWorldSourceMode(setup.worldSourceMode); setEditWorldSourceName(setup.worldSourceName);
      setCreatorGuideStep(2); setCreatorDetailedMode(false);
      saveScenarioSnapshot(snapshot);
    });
    await waitForLocalScenarioLibrarySave();
    setPendingInterviewGeneration(snapshot.id);
  };
  const reopenInterview = async () => {
    if (creatorAnyAiBusy) return;
    const snapshot = currentEditorSnapshotRef.current || buildEditedScenario();
    if (!snapshot?.creativeBrief?.creatorInterview || snapshot.mapRegions?.length || snapshot.presetLocations?.length) return;
    const interview = upgradeCreatorInterview(snapshot.creativeBrief.creatorInterview);
    try {
      saveInterview({ ...interview, phase: "discuss" });
      await waitForLocalScenarioLibrarySave();
      setCreatorWizardError("");
    } catch (error) {
      setCreatorWizardError(error instanceof Error ? error.message : "返回讨论时保存失败，当前方案仍保留。");
    }
  };

  // RULES G19: one place at a time. A region can be drawn as soon as its own
  // scenes have written briefs, without waiting for every other region.
  const creatorImageReadyRegionIds = React.useMemo(() => {
    const ready = new Set<string>();
    for (const region of editMapRegions) {
      const scenes = editPresetLocations.filter((location) => location.regionId === region.id);
      if (scenes.length && scenes.every((location) => isLocationVisualBriefReady(location))) {
        ready.add(region.id);
      }
    }
    return ready;
  }, [editMapRegions, editPresetLocations]);
  const creatorSceneDesignIssues = React.useMemo(() => {
    const issues: string[] = [];
    const missingBriefCount = editPresetLocations.filter(
      (location) => !isLocationVisualBriefReady(location),
    ).length;
    if (missingBriefCount) issues.push(`还有 ${missingBriefCount} 个地点缺少全景画面说明`);
    return issues;
  }, [editMapPortals, editMapRegions, editPresetLocations]);
  const creatorLocationDesignIssues = React.useMemo(
    () => editMapRegions
      .flatMap((region) => {
        const count = editPresetLocations.filter((location) => location.regionId === region.id).length;
        return count < (viewingScenario?.creativeBrief?.worldDesignSceneLinks ? 1 : editRegionLocationCountMin)
          ? [count === 0 ? `“${region.name}”还没有具体地点` : `“${region.name}”只有 ${count} 个地点，至少需要 ${editRegionLocationCountMin} 个`]
          : [];
      }),
    [editMapRegions, editPresetLocations, editRegionLocationCountMin, viewingScenario?.creativeBrief?.worldDesignSceneLinks],
  );
  const creatorLocationsReady = editMapRegions.length > 0 && creatorLocationDesignIssues.length === 0;
  const creatorConnectionIssues = React.useMemo(
    () => validateCreatorLocationGraph(editMapRegions, editPresetLocations, editMapPortals),
    [editMapPortals, editMapRegions, editPresetLocations],
  );
  const creatorConnectionsReady = creatorLocationsReady
    && (!viewingScenario?.creativeBrief?.worldDesign || viewingScenario.creativeBrief.worldDesign.phase === "complete")
    && creatorConnectionIssues.length === 0
    && creatorLocationChangeIds.length === 0;
  const creatorSceneDesignReady = creatorLocationsReady
    && editPresetLocations.length > 0
    && creatorSceneDesignIssues.length === 0
    && (!viewingScenario?.creativeBrief?.worldDesignSceneLinks || creatorConnectionsReady)
    && creatorLocationChangeIds.length === 0;
  // Text-only Deep Agent runs intentionally defer the two visual style
  // examples to the player-confirmed image stage. They must not make an
  // otherwise complete text plan appear unfinished.
  const creatorStyleExamplesRequired = !viewingScenario?.creativeBrief?.creatorInterview && deepAgent.job?.styleExamples !== false;
  const creatorTextWorldReady = Boolean(
    effectiveScenario
      && creatorConnectionsReady
      && creatorSceneDesignReady
      && creatorCharacterAssignmentsReady(effectiveScenario)
      && editCharacterRoster.length > 0
      && editCharacterRoster.every((entry) => {
        const profile = findCreatorRosterProfile(entry, editCharacterProfiles);
        return Boolean(profile && isCompleteCharacterDossier(profile));
      })
      && (!creatorStyleExamplesRequired
        || effectiveScenario.creativeBrief?.sceneStyleReferenceImage?.image
        && effectiveScenario.creativeBrief?.characterStyleReferenceImage?.image),
  );
  const confirmedPlanText = creatorConfirmedPlanText(viewingScenario?.creativeBrief?.creatorInterview,
    Boolean(editMapRegions.length || editPresetLocations.length || editCharacterRoster.length));
  const creatorWorkspaceError = [
    deepAgentEnabled ? deepAgent.error : "", creatorBuildError, creativePlanError,
    mapBlueprintError || (!creatorAnyAiBusy && canResumeWorldDesign ? worldDesignCheckpoint?.error : ""),
    openingWorldGenerationError, characterGenerationError, characterVisualGenerationError, creatorWizardError,
  ].filter(Boolean).join(" ");
  const creatorConnectionIssueDisplay = React.useMemo(
    () => describeCreatorLocationGraphIssue(creatorConnectionIssues[0] || ""),
    [creatorConnectionIssues],
  );
  const buildCreatorTextWorld = async (scenarioOverride?: Scenario) => {
    if (creatorBuildRunRef.current) return false;
    const initial = scenarioOverride || buildEditedScenario();
    if (!initial) return false;
    assertApprovedReport(initial);
    if (
      initial.creativeBrief?.worldDesign?.phase !== "complete" ||
      validateCreatorLocationGraph(initial.mapRegions || [], initial.presetLocations || [], initial.mapPortals || []).length
    ) {
      setCreatorBuildError("请先完成世界方案，并修正未完成的连接。");
      return false;
    }
    creatorBuildRunRef.current = true;
    creatorBuildStopRef.current = false;
    currentEditorSnapshotRef.current = initial;
    setCreatorBuildError("");
    setCreatorBuildMessage("");
    setCharacterGenerationError("");
    setMapBlueprintError("");
    try {
      let current = initial;
      setCreatorBuildPhase("briefs");
      if ((current.presetLocations || []).some(location => !isLocationVisualBriefReady(location))) {
        const prepared = await prepareCreatorLocationsAndRoutes("", "all", { scenarioOverride: current });
        if (!prepared) throw new Error("场景作画说明尚未完成。");
        current = currentEditorSnapshotRef.current || current;
      }
      if ((current.presetLocations || []).some(location => !isLocationVisualBriefReady(location))) {
        throw new Error("仍有场景缺少作画说明。");
      }
      setCreatorBuildPhase("characters");
      if (!await completeCreatorCharacterStep("", current, true)) {
        throw new Error("人物名单、活动安排或人物档案尚未完成。");
      }
      current = currentEditorSnapshotRef.current || current;
      const report = current.creativeBrief?.worldReport;
      if (!report) throw new Error("世界报告已丢失，未写入文字世界结果。");
      saveReportSnapshot({
        ...current,
        creativeBrief: {
          ...current.creativeBrief,
          creatorDraft: true,
          worldReport: { ...report, status: "complete", textPlanReady: true, error: undefined },
        },
      });
      setCreatorBuildMessage("文字世界已完成：区域、场景、连接、人物与作画说明已保存，图片素材尚未生成。");
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setCreatorBuildError(message);
      setCreatorBuildMessage("已完成的文字结果保留，继续时只补缺失部分。");
      return false;
    } finally {
      creatorBuildRunRef.current = false;
      setCreatorBuildPhase(null);
    }
  };

  const buildCreatorPlayableWorld = async (scenarioOverride?: Scenario, fromReport = false, stopAfterBaseImages = false) => {
    if ((!fromReport && creatorAnyAiBusy) || creatorBuildRunRef.current) return false;
    const initial = scenarioOverride || buildEditedScenario();
    if (!initial) return;
    if (fromReport) assertApprovedReport(initial);
    if (fromReport
      ? initial.creativeBrief?.worldDesign?.phase !== "complete"
        || validateCreatorLocationGraph(initial.mapRegions || [], initial.presetLocations || [], initial.mapPortals || []).length > 0
      : !creatorConnectionsReady) {
      setCreatorBuildError("请先完成世界方案，并修正未完成的连接。");
      return false;
    }
    if (new Set(initial.presetLocations?.map(location => location.id)).size < 3) {
      setCreatorBuildError("完整人物活动规划至少需要 3 个不同场景，请先补全世界方案。");
      return;
    }
    creatorAnimationRunRef.current?.abort();
    setCreatorAnimationMessage("");
    creatorBuildRunRef.current = true;
    creatorBuildStopRef.current = false;
    currentEditorSnapshotRef.current = initial;
    if (getCreatorBuildIssues(initial).length) {
      saveScenarioSnapshot({
        ...initial,
        creativeBrief: { ...initial.creativeBrief, creatorDraft: true },
      });
    }
    setCreatorBuildError("");
    setCreatorBuildMessage("");
    setMapBlueprintError("");
    setOpeningWorldGenerationError("");
    setCharacterGenerationError("");
    setCharacterVisualGenerationError("");
    setCreatorWizardError("");
    setPendingCreatorAdvance(null);
    const snapshot = () => {
      if (creatorBuildStopRef.current) throw new Error("已在本阶段结束后暂停，成功结果已保留。");
      const current = currentEditorSnapshotRef.current;
      if (!current || current.id !== initial.id) throw new Error("当前工程已切换，已停止后续生成。");
      if (fromReport) assertApprovedReport(current);
      return current;
    };
    let stage = "场景画面说明";
    try {
      setCreatorBuildPhase("briefs");
      let current = snapshot();
      if ((current.presetLocations || []).some(location => !isLocationVisualBriefReady(location))) {
        const prepared = await prepareCreatorLocationsAndRoutes("", "all", { scenarioOverride: current });
        if (!prepared) throw new Error("场景画面说明尚未完成。");
      }
      current = snapshot();
      stage = "场景、入口与地图";
      setCreatorBuildPhase("scenes");
      if (validateCreatorScenePreview(current).length) {
        const succeeded = await generateCreatorScenesAndMaps(
          (current.mapRegions || []).map(region => region.id), current, true,
        );
        if (!succeeded) throw new Error("场景、入口或地图仍有未完成内容。");
      }
      current = snapshot();
      if (validateCreatorScenePreview(current).length) throw new Error("场景校验未通过。");
      stage = "人物名单、活动与档案";
      setCreatorBuildPhase("characters");
      if (!await completeCreatorCharacterStep("", current, true)) {
        throw new Error("人物文字尚未完成。");
      }
      current = snapshot();
      stage = "人物设计图";
      setCreatorBuildPhase("designs");
      const normalizedProfiles = (current.characterProfiles || []).map(profile => {
        if (profile.referenceImages?.some(image => image.id === profile.artProfile?.selectedReferenceId)) return profile;
        const reference = profile.referenceImages?.find(image => hasCreatorImageUrl(image.image));
        return reference ? setScenarioCharacterSelectedReference(profile, reference.id) : profile;
      });
      if (normalizedProfiles.some((profile, index) => profile !== current.characterProfiles?.[index])) {
        latestCharacterProfilesRef.current = normalizedProfiles;
        setEditCharacterProfiles(normalizedProfiles);
        saveCharacterProfilesSnapshot(normalizedProfiles);
        current = snapshot();
      }
      const rosterProfiles = (source: Scenario) => (source.creativeBrief?.characterRoster || [])
        .flatMap(entry => {
          const profile = findCreatorRosterProfile(entry, source.characterProfiles || []);
          return profile ? [profile] : [];
        });
      const needsDesign = (profile: ScenarioCharacterProfile) => {
        const selected = getScenarioCharacterSelectedReferenceId(profile);
        return !profile.referenceImages?.some(image =>
          image.id === selected && hasCreatorImageUrl(image.image));
      };
      const designIds = rosterProfiles(current).filter(needsDesign).map(profile => profile.id);
      if (designIds.length && !await handleGenerateSelectedCharacterDesigns(current, designIds)) {
        throw new Error("部分人物设计图尚未完成。");
      }
      current = snapshot();
      if (rosterProfiles(current).some(needsDesign)) throw new Error("人物设计图缺少有效原图，已停止后续生图。");
      if (stopAfterBaseImages) {
        setCreatorBuildMessage("基础图片已保存，等待确认。人物差分、THA3 动态与人物入景尚未启动。");
        setCreatorGuideStep(4);
        return true;
      }
      if (fromReport) {
        const profiles = (current.characterProfiles || []).map(profile =>
          isCreatorCharacterDesignConfirmed(profile) ? profile :
            confirmCreatorCharacterDesign(profile, getScenarioCharacterSelectedReferenceId(profile)));
        latestCharacterProfilesRef.current = profiles;
        setEditCharacterProfiles(profiles);
        saveScenarioSnapshot({ ...current, characterProfiles: profiles });
        current = snapshot();
      }
      if (rosterProfiles(current).some(profile => !isCreatorCharacterDesignConfirmed(profile))) {
        setCreatorBuildMessage("人设图已保存，请在人物栏目选定人设，再继续制作差分与动态。");
        setCreatorGuideStep(4);
        return;
      }
      stage = "人物互动立绘";
      setCreatorBuildPhase("portraits");
      const portraitIds = rosterProfiles(current).filter(profile => {
        const referenceId = getScenarioCharacterSelectedReferenceId(profile);
        const count = new Set(getScenarioCharacterReferenceVariants(profile, referenceId)
          .filter(variant => variant.id?.trim() && hasCreatorImageUrl(variant.image))
          .map(variant => variant.id)).size;
        return count < normalizeCharacterPortraitLibraryTarget(profile.portraitVariantTargetCount)
          || creatorPortraitAnimationTargets(current, [profile.id]).some(target => !isCreatorPortraitAnimationReady(current, target));
      }).map(profile => profile.id);
      if (portraitIds.length && !await handleGenerateSelectedCharacterPortraits(current, portraitIds)) {
        throw new Error("部分人物立绘尚未完成。");
      }
      current = snapshot();
      stage = "人物入景与最终校验";
      setCreatorBuildPhase("interaction");
      if (!await completeCreatorFinalStep(current, true)) throw new Error("人物入景或最终校验尚未完成。");
      const issues = getCreatorBuildIssues(snapshot());
      if (issues.length) throw new Error(issues.slice(0, 4).join("；"));
      if (fromReport && creatorPortraitAnimationTargets(snapshot(), (snapshot().characterProfiles || []).map(p => p.id))
        .some(target => !isCreatorPortraitAnimationReady(snapshot(), target))) {
        throw new Error("部分人物动态尚未完成，静态成果已保存，可继续补齐。");
      }
      setCreatorBuildMessage("可玩世界已完成，工程进度已保留。");
      setCreatorGuideStep(5);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setCreatorBuildError(`${stage}：${message}`);
      setCreatorBuildMessage("已完成的内容保留，继续时补齐缺失部分。");
      if (fromReport) throw new Error(`${stage}：${message}`);
      return false;
    } finally {
      creatorBuildRunRef.current = false;
      setCreatorBuildPhase(null);
    }
  };
  reportActionsRef.current = {
    finish: finishConnectedWorld,
    build: buildCreatorPlayableWorld,
    buildText: buildCreatorTextWorld,
  };

  const saveReportSnapshot = (snapshot: Scenario) => {
    let saved: Scenario | null = null;
    flushSync(() => { saved = saveScenarioSnapshot(snapshot); });
    return saved!;
  };
  const runReportTextProduction = async (source: Scenario) => {
    let current = saveReportSnapshot(approveWorldReport(source));
    await waitForLocalScenarioLibrarySave();
    assertApprovedReport(current);
    if (current.creativeBrief?.worldDesign?.phase !== "complete") {
      setReportProgress("正在生成区域、地点与连接…");
      if (!await finishConnectedWorld(current, true)) {
        throw new Error(worldDesignErrorRef.current || "区域、地点与连接尚未完成。");
      }
      const latest = currentEditorSnapshotRef.current;
      if (latest?.id !== source.id) throw new Error("工程已切换，自动准备已停止。");
      current = saveReportSnapshot(applyReportStartingLocation(latest));
    }
    const latestAfterDesign = currentEditorSnapshotRef.current;
    if (latestAfterDesign?.id !== source.id) throw new Error("工程已切换，自动准备已停止。");
    current = saveReportSnapshot(applyReportStartingLocation(latestAfterDesign));
    await waitForLocalScenarioLibrarySave();
    setReportProgress("正在生成场景作画说明、人物活动与人物档案…");
    if (!await buildCreatorTextWorld(current)) {
      throw new Error("文字世界尚有未完成内容。");
    }
    const latest = currentEditorSnapshotRef.current;
    if (latest?.id !== source.id || !latest.creativeBrief?.worldReport) {
      throw new Error("工程已切换，自动准备结果未能写回当前世界。");
    }
    return saveReportSnapshot({
      ...latest,
      creativeBrief: {
        ...latest.creativeBrief,
        creatorDraft: true,
        worldReport: {
          ...latest.creativeBrief.worldReport,
          status: "complete",
          textPlanReady: true,
          error: undefined,
        },
      },
    });
  };
  const updateReportInput = (wish: string, referenceImage?: string) => {
    const current = currentEditorSnapshotRef.current;
    const report = current?.creativeBrief?.worldReport;
    if (!current || !report || reportRunRef.current || report.content || report.approvedRevision !== undefined) return;
    saveReportSnapshot({ ...current, creativeBrief: { ...current.creativeBrief,
      worldReport: { ...report, wish, referenceImage } } });
  };
  const generateReport = async (wish: string, referenceImage?: string, revision?: string) => {
    const source = currentEditorSnapshotRef.current;
    const previous = source?.creativeBrief?.worldReport;
    if (!source || !previous || reportRunRef.current || creatorAnyAiBusy) return;
    reportRunRef.current = true;
    setReportBusy(true); setReportError(""); setReportProgress("正在整理世界、地域与人物…");
    try {
      assertReportEditable(previous);
      const pending = { ...previous, wish, referenceImage, error: undefined };
      saveReportSnapshot({ ...source, creativeBrief: { ...source.creativeBrief, worldReport: pending } });
      await waitForLocalScenarioLibrarySave();
      const result = await generateWorldReport({ wish, referenceImage, revision, current: previous.content, settings });
      const latest = currentEditorSnapshotRef.current;
      if (latest?.id !== source.id || latest.creativeBrief?.worldReport?.revision !== previous.revision) {
        throw new Error("工程或报告已变化，本次结果没有覆盖新内容。");
      }
      const next: WorldReport = { ...pending, workflowVersion: "auto-text-world-v1",
        revision: previous.revision + 1, content: result.content,
        illustration: undefined, textPlanReady: false,
        messages: [...previous.messages, { role: "user", text: revision || wish || "根据参考图建立世界" },
          { role: "assistant", text: result.reply }].slice(-80) };
      const reportDraft = saveReportSnapshot({ ...latest, title: result.content.title,
        creativeBrief: { ...latest.creativeBrief, worldReport: next } });
      await waitForLocalScenarioLibrarySave();
      setReportProgress("报告已完成，正在自动写入游戏世界…");
      await runReportTextProduction(reportDraft);
    } catch (error) {
      const message = (error as Error).message;
      setReportError(message);
      const latest = currentEditorSnapshotRef.current;
      if (latest?.id === source.id && latest.creativeBrief?.worldReport) saveReportSnapshot({
        ...latest, creativeBrief: { ...latest.creativeBrief, worldReport: { ...latest.creativeBrief.worldReport, error: message } },
      });
    } finally { reportRunRef.current = false; setReportBusy(false); setReportProgress(""); }
  };
  React.useEffect(() => {
    const report = viewingScenario?.creativeBrief?.worldReport;
    if (!viewingScenario || !report?.wish.trim() || report.content || report.approvedRevision !== undefined
      || reportRunRef.current || reportAutoRunRef.current === viewingScenario.id) return;
    reportAutoRunRef.current = viewingScenario.id;
    void generateReport(report.wish, report.referenceImage);
  }, [
    viewingScenario?.id,
    viewingScenario?.creativeBrief?.worldReport?.wish,
    viewingScenario?.creativeBrief?.worldReport?.referenceImage,
  ]);
  const confirmAndBuildReport = async () => {
    const source = currentEditorSnapshotRef.current;
    if (!source?.creativeBrief?.worldReport || reportRunRef.current || creatorAnyAiBusy) return;
    reportRunRef.current = true; creatorBuildStopRef.current = false;
    setReportBusy(true); setReportError(""); setReportProgress("正在按已确认报告设计场景与连接…");
    try {
      let current = saveReportSnapshot(approveWorldReport(source));
      await waitForLocalScenarioLibrarySave();
      assertApprovedReport(current);
      if (current.creativeBrief?.worldDesign?.phase !== "complete") {
        if (!await reportActionsRef.current!.finish(current, true)) {
          throw new Error(worldDesignErrorRef.current || "场景与连接尚未完成。");
        }
        const latest = currentEditorSnapshotRef.current;
        if (latest?.id !== source.id) throw new Error("工程已切换，后续制作已停止。");
        current = saveReportSnapshot(applyReportStartingLocation(latest));
      }
      const latestAfterDesign = currentEditorSnapshotRef.current;
      if (latestAfterDesign?.id !== source.id) throw new Error("工程已切换，后续制作已停止。");
      current = saveReportSnapshot(applyReportStartingLocation(latestAfterDesign));
      await waitForLocalScenarioLibrarySave();
      if (creatorBuildStopRef.current) throw new Error("已按要求暂停，场景与连接进度已保存。");
      if (current.creativeBrief?.worldReport?.textPlanReady) {
        setReportProgress("正在生成图片素材…");
        if (!await reportActionsRef.current!.build(current, true)) throw new Error("世界图片尚有未完成内容。");
        const latest = currentEditorSnapshotRef.current;
        if (latest?.id !== source.id || !latest.creativeBrief?.worldReport) throw new Error("工程已切换。");
        saveReportSnapshot({ ...latest, creativeBrief: { ...latest.creativeBrief, creatorDraft: false,
          worldReport: { ...latest.creativeBrief.worldReport, status: "complete", textPlanReady: true, error: undefined } } });
      } else {
        setReportProgress("正在准备场景说明、连接与人物文字…");
        if (!await reportActionsRef.current!.buildText(current)) throw new Error("文字世界尚有未完成内容。");
        const latest = currentEditorSnapshotRef.current;
        if (latest?.id !== source.id || !latest.creativeBrief?.worldReport) throw new Error("工程已切换。");
        saveReportSnapshot({ ...latest, creativeBrief: { ...latest.creativeBrief, creatorDraft: true,
          worldReport: { ...latest.creativeBrief.worldReport, status: "complete", textPlanReady: true, error: undefined } } });
      }
      await waitForLocalScenarioLibrarySave();
    } catch (error) {
      const message = (error as Error).message;
      setReportError(message);
      const latest = currentEditorSnapshotRef.current;
      if (latest?.id === source.id && latest.creativeBrief?.worldReport) saveReportSnapshot({
        ...latest, creativeBrief: { ...latest.creativeBrief, creatorDraft: true,
          worldReport: {
            ...latest.creativeBrief.worldReport,
            status: latest.creativeBrief.worldReport.approvedRevision !== undefined ? "paused" : "draft",
            error: message,
          } },
      });
    } finally { reportRunRef.current = false; setReportBusy(false); setReportProgress(""); }
  };
  React.useEffect(() => {
    const report = viewingScenario?.creativeBrief?.worldReport;
    if (!viewingScenario || !report?.content || report.textPlanReady
      || report.approvedRevision !== undefined || report.status !== "draft"
      || reportAutoRunRef.current === viewingScenario.id || reportRunRef.current) return;
    reportAutoRunRef.current = viewingScenario.id;
    void confirmAndBuildReport();
  }, [
    viewingScenario?.id,
    viewingScenario?.creativeBrief?.worldReport?.revision,
    viewingScenario?.creativeBrief?.worldReport?.status,
    viewingScenario?.creativeBrief?.worldReport?.textPlanReady,
  ]);
  const creatorSceneDesignIssueDisplay = React.useMemo(
    () => describeCreatorLocationGraphIssue(creatorSceneDesignIssues[0] || ""),
    [creatorSceneDesignIssues],
  );
  const creatorActionDisabled = (draft: string) =>
    (creatorGuideStep === 1 && !editCreativeWish.trim() && !draft.trim()) ||
    (creatorGuideStep === 2 && (!editCreativePlanText.trim() || Boolean(regionCountPlanError))) ||
    (creatorGuideStep === 3 && editMapRegions.length === 0) ||
    (creatorGuideStep === 4 && editPresetLocations.length === 0) ||
    (creatorGuideStep === 5 && editCharacterProfiles.length === 0);

  const runCreatorScopedAction = React.useCallback(async (
    instruction: string,
    action: CreatorAssistantAction | null = null,
  ) => {
    const actionLabel = creatorActionLabels[creatorGuideStep];
    const effectiveInstruction = action?.instruction?.trim() || instruction;
    const beforeSnapshot = structuredClone(
      currentEditorSnapshotRef.current || buildEditedScenario(),
    );
    const isOriginalProject = () => Boolean(beforeSnapshot
      && currentEditorSnapshotRef.current?.id === beforeSnapshot.id);
    try {
      const studioActive = isStudioCanvasActiveRef.current;
      if (action?.targetRegionId !== undefined || action?.regionIds !== undefined
        || (action?.locationIds !== undefined && creatorGuideStep !== 5)
        || (action?.targetId !== undefined && ![4, 5].includes(creatorGuideStep) && !studioActive)) {
        throw new Error("本次局部操作还不能由当前步骤执行，原工程未改变。区域、场景和通路请通过世界局部修改处理，不会替你重做整个步骤。");
      }
      if (action?.targetId && (creatorGuideStep === 4 || studioActive)) {
        const profile = beforeSnapshot?.characterProfiles?.find(item => item.id === action.targetId);
        if (!profile) throw new Error("没有找到要修改的人物档案，原人物名单未改变。");
        const revision = creatorWorldEditRevision(beforeSnapshot);
        setCreatorEditStatus(`正在修改${profile.name}的人物档案...`);
        const result = await generateCharacterDossier({
          settings, activeScenario: beforeSnapshot, currentProfile: profile,
          request: [
            `只修改${profile.name}的已有档案文字，不改姓名、身份编号、其他人物、活动安排和图片。保留未要求修改的设定。`,
            "外观正文appearance和外观规则appearanceRules是同一份设定；本次若修正外观，两处须保持一致，不能保留与新外观矛盾的旧特征。修改其他内容时不要顺带改外观。",
            `玩家原话：${instruction}`,
          ].join("\n"),
          revision: effectiveInstruction,
        });
        const latest = currentEditorSnapshotRef.current;
        if (!latest || creatorWorldEditRevision(latest) !== revision) {
          throw new Error("生成人物修改期间工程已被编辑，本次没有覆盖你的修改。");
        }
        const updated = applyCreatorCharacterDossier(profile, result.profile);
        updateCharacterProfilesAndSave(profiles =>
          profiles.map(item => item.id === profile.id ? updated : item), { persist: true });
        await waitForLocalScenarioLibrarySave();
        if (!isOriginalProject()) return;
        appendCreatorConversation("assistant",
          `已更新${profile.name}的档案文字。其他人物、活动地点、作息和已有图片保持不变。`, "result");
        await waitForLocalScenarioLibrarySave();
        return;
      }
      let succeeded = false;
      if (creatorGuideStep === 1) {
        if (!editCreativePlanText.trim()) {
          const wish = action
            ? action.replacementWish?.trim() || ""
            : [editCreativeWish.trim(), instruction.trim()].filter(Boolean).join("\n");
          succeeded = await handleGenerateCreativePlan(wish);
        } else {
          succeeded = await handleApplyCreativePlan(effectiveInstruction);
        }
      } else if (creatorGuideStep === 2) {
        succeeded = await generateRegionPlan();
      } else if (creatorGuideStep === 3) {
        succeeded = Boolean(await prepareCreatorLocationsAndRoutes(effectiveInstruction));
      } else if (creatorGuideStep === 4) {
        succeeded = await completeCreatorCharacterStep(effectiveInstruction, undefined, action?.resumeOnly);
      } else if (creatorGuideStep === 5) {
        succeeded = await completeCreatorFinalStep(undefined, false,
          action || instruction.trim() ? {
            locationIds: action ? action.locationIds || [] : [...selectedCreatorStateLocationIds],
            message: instruction,
            instruction: effectiveInstruction,
            targetCharacterId: action?.targetId,
            resumeOnly: action?.resumeOnly,
          } : undefined);
      }
      if (!isOriginalProject()) return;
      if (!succeeded) {
        const latestScenario = currentEditorSnapshotRef.current || buildEditedScenario();
        const partialCharacters = creatorGuideStep === 4
          && latestScenario?.creativeBrief?.characterTextDraft;
        const pendingActionNames = creatorGuideStep === 5
          ? (action?.locationIds || [...selectedCreatorStateLocationIds]).filter(id =>
            latestScenario?.creativeBrief?.creatorCharacterActionEditsByLocationId?.[id]?.pendingVisual)
            .map(id => latestScenario?.presetLocations?.find(location => location.id === id)?.name || id)
          : [];
        appendCreatorConversation(
          "assistant",
          partialCharacters
            ? "人物设计还没全部完成。已保存的名单、活动安排和成功档案会保留，继续时只补未完成阶段；请查看左侧具体错误。"
            : pendingActionNames.length
              ? `已保存${pendingActionNames.join("、")}的新动作计划，图片仍待更新。旧图保留，可以继续补做；请查看左侧具体错误。`
            : `${actionLabel}没有完成。左侧保留了原有内容，请查看错误提示后再试。`,
          "result",
        );
        return;
      }
      const afterSnapshot = currentEditorSnapshotRef.current || buildEditedScenario();
      if (creatorGuideStep === 5) {
        const ids = action?.locationIds || [...selectedCreatorStateLocationIds];
        const names = ids.map(id => afterSnapshot?.presetLocations?.find(location => location.id === id)?.name || id);
        appendCreatorConversation("assistant",
          `已保存这些场景的入景结果：${names.join("、")}。名单、活动安排、连接和动画未改；请检查实际动作，不满意可以继续说明。`, "result");
        await waitForLocalScenarioLibrarySave();
        return;
      }
      const changeSummary = summarizeCreatorStepChanges(
        beforeSnapshot,
        afterSnapshot,
        creatorGuideStep,
        action?.scope,
      );
      appendCreatorConversation(
        "assistant",
        `${actionLabel}已经结束。${changeSummary.message} 请直接检查左侧成果；不满意的地方可以继续在这里说明。`,
        "result",
      );
    } catch (error) {
      if (!isOriginalProject()) return;
      const message = (error as Error).message || `${actionLabel}失败。`;
      setCreatorChatError(message);
      appendCreatorConversation("assistant", `没有完成：${message}`, "result");
    }
  }, [
    appendCreatorConversation,
    buildEditedScenario,
    creatorGuideStep,
    completeCreatorCharacterStep,
    completeCreatorFinalStep,
    editCharacterProfiles,
    editCharacterRoster,
    editCreativePlanText,
    editCreativeWish,
    editMapRegions,
    editPresetLocations,
    generateRegionPlan,
    handleGenerateCreativePlan,
    handleApplyCreativePlan,
    prepareCreatorLocationsAndRoutes,
    settings,
    updateCharacterProfilesAndSave,
    selectedCreatorStateLocationIds,
  ]);

  const handleCreatorChatSend = React.useCallback(async () => {
    // Freeze the target before any await: the player can keep browsing while the reply streams.
    const creatorChatFocus = studioSelection.focus();
    const message = creatorChatDraft.read().trim() || (creatorChatImages.length ? "[附图]" : "");
    if (!message || creatorAnyAiBusy) return;
    const uploadedImages = creatorChatImages;
    setCreatorChatBusy(true);
    setCreatorEditStatus("正在理解这次修改...");
    setCreatorChatError("");
    creatorChatDraft.set("");
    appendCreatorConversation(
      "user",
      uploadedImages.length
        ? `${message}\n[附图：${uploadedImages.map((image) => image.name).join("、")}]`
        : message,
      "chat",
    );
    try {
      const session = await ensureCreatorConversationBudget();
      const scenario = buildEditedScenario();
      if (!scenario) throw new Error("当前没有可以讨论的世界卡草稿。");
      const startingRevision = creatorWorldEditRevision(scenario);
      const result = await sendCreatorAssistantMessage({
        message,
        activeStep: creatorGuideStep,
        creatorSession: session,
        scenario,
        settings,
        allowWebSearch: creatorWebSearchEnabled,
        images: uploadedImages,
        visualContext: {
          ...creatorChatFocus,
          workspaceMode: isStudioCanvasActiveRef.current ? "studio" : undefined,
          selectedCharacterId: creatorChatFocus.selectedCharacterId
            || (creatorDetailedMode || isStudioCanvasActiveRef.current ? selectedCharacterProfileId || undefined : undefined),
          selectedRegionIds: Array.from(selectedRegionIds),
        },
      });
      setCreatorChatImages([]);
      if (result.actionError) {
        appendCreatorConversation("assistant", `本次未执行：${result.actionError}`, "result");
        await waitForLocalScenarioLibrarySave();
        return;
      }
      appendCreatorConversation("assistant", result.reply, "chat");
      if (result.action?.type === "edit_world") {
        const current = currentEditorSnapshotRef.current;
        if (!current || creatorWorldEditRevision(current) !== startingRevision) {
          throw new Error("讨论期间工程已被修改，本次没有覆盖你的编辑。请按当前内容再试。");
        }
        const regionOnly = isCreatorRegionOnlyDraft(current);
        setCreatorEditStatus(regionOnly ? "正在修改区域规划并检查区域通路..." : "正在设计局部修改并检查连接...");
        const edited = await editCreatorWorld({
          scenario: current, instruction: result.action.instruction || message, settings,
          context: { ...creatorChatFocus, message, creatorSession: session },
        });
        const latest = currentEditorSnapshotRef.current;
        if (!latest || creatorWorldEditRevision(latest) !== startingRevision) {
          throw new Error("生成期间工程已被修改，本次没有覆盖你的编辑。请按当前内容再试。");
        }
        const applied = applyCreatorWorldEdit(latest, edited.patch, message);
        const saved = commitCreatorLocationScenario(applied.scenario, [], "", latest);
        setEditRegionCount(saved.mapRegions?.length || 0);
        setEditCharacterRoster(saved.creativeBrief?.characterRoster || []);
        setRegionCountTargetDraft(saved.creativeBrief?.regionCountTarget == null ? "" : String(saved.creativeBrief.regionCountTarget));
        setCharacterCountTargetDraft(saved.creativeBrief?.characterCountManual ? String(saved.creativeBrief.characterCount) : "");
        setCreatorEditUndo({ before: latest, afterRevision: creatorWorldEditRevision(saved),
          previousDirtyIds: creatorLocationChangeIds });
        setSelectedRegionIds(new Set(applied.changedRegionIds.filter(key => saved.mapRegions?.some(region => region.id === key))));
        const focusedRegionId = applied.changedRegionIds.find(key => saved.mapRegions?.some(region => region.id === key)) || "";
        setCreatorResultRegionId(focusedRegionId);
        setCreatorChatFocus({ focusedRegionId: focusedRegionId || undefined });
        setCreatorLocationChangeIds([]);
        setMapBlueprintError("");
        setMapBlueprintMessage(applied.patch.summary);
        setCreatorEditStatus("正在保存本机工程...");
        try {
          await waitForLocalScenarioLibrarySave();
        } catch (error) {
          throw new Error(`修改已保留在当前页面，但本机工程库未保存成功，请先保存工程文件。${error instanceof Error ? error.message : ""}`);
        }
        appendCreatorConversation("assistant",
          `${applied.patch.summary}\n${applied.messages.join("；")}${applied.warnings.length
            ? `\n仍有原有连接待处理：${applied.warnings.join("；")}`
            : regionOnly ? "\n区域通路检查通过。具体场景尚未生成。" : "\n连接检查通过。"}${regionOnly
              ? "" : "\n已有图片和人物保留，受影响画面待更新。"}`, "result");
        await waitForLocalScenarioLibrarySave();
      } else if (result.action?.type === "update_current_step") {
        const current = currentEditorSnapshotRef.current;
        if (!current || creatorWorldEditRevision(current) !== startingRevision) {
          throw new Error("讨论期间工程已被修改，本次没有覆盖你的编辑。请按当前内容再试。");
        }
        await runCreatorScopedAction(message, result.action);
      }
    } catch (error) {
      const failure = (error as Error).message || "创作对话失败。";
      setCreatorChatError(failure);
      appendCreatorConversation("assistant", `本次执行未完成：${failure}`, "result");
    } finally {
      setCreatorChatBusy(false);
      setCreatorEditStatus("");
    }
  }, [
    appendCreatorConversation,
    buildEditedScenario,
    creatorAnyAiBusy,
    creatorChatDraft,
    creatorChatImages,
    creatorWebSearchEnabled,
    creatorGuideStep,
    ensureCreatorConversationBudget,
    runCreatorScopedAction,
    selectedCharacterProfileId,
    selectedRegionIds,
    settings,
    commitCreatorLocationScenario,
    creatorLocationChangeIds,
    studioSelection,
    creatorDetailedMode,
  ]);

  const undoCreatorWorldEdit = async () => {
    const current = buildEditedScenario();
    if (!current || !creatorEditUndo || creatorAnyAiBusy) return;
    if (creatorWorldEditRevision(current) !== creatorEditUndo.afterRevision) {
      setCreatorChatError("修改后工程又有新变化，不能直接撤销以免覆盖新成果。");
      return;
    }
    const restored = restoreCreatorWorldEdit(current, creatorEditUndo.before, creatorEditUndo.afterRevision);
    const saved = commitCreatorLocationScenario(restored, [], "已撤销上次对话修改。");
    setEditRegionCount(saved.mapRegions?.length || 0);
    setEditCharacterRoster(saved.creativeBrief?.characterRoster || []);
    setRegionCountTargetDraft(saved.creativeBrief?.regionCountTarget == null ? "" : String(saved.creativeBrief.regionCountTarget));
    setCharacterCountTargetDraft(saved.creativeBrief?.characterCountManual ? String(saved.creativeBrief.characterCount) : "");
    setCreatorLocationChangeIds(creatorEditUndo.previousDirtyIds);
    setCreatorEditUndo(null);
    setCreatorChatError("");
    try {
      await waitForLocalScenarioLibrarySave();
      appendCreatorConversation("assistant", "已撤销上次对话修改，恢复修改前的世界。", "result");
      await waitForLocalScenarioLibrarySave();
    } catch {
      setCreatorChatError("当前页面已撤销，但本机工程库未保存成功，请保存工程文件。");
    }
  };

  const handleCreatorScopedAction = React.useCallback(async () => {
    const instruction = creatorChatDraft.read().trim();
    if (creatorAnyAiBusy || creatorActionDisabled(instruction)) return;
    const actionLabel = creatorActionLabels[creatorGuideStep];
    setCreatorChatBusy(true);
    setCreatorChatError("");
    if (instruction) creatorChatDraft.set("");
    appendCreatorConversation("user", instruction || `请${actionLabel}。`, "action");
    try {
      await ensureCreatorConversationBudget();
      await runCreatorScopedAction(instruction);
    } finally {
      setCreatorChatBusy(false);
    }
  }, [
    appendCreatorConversation,
    creatorActionDisabled,
    creatorAnyAiBusy,
    creatorChatDraft,
    creatorGuideStep,
    ensureCreatorConversationBudget,
    runCreatorScopedAction,
  ]);

  React.useEffect(() => {
    const recordingParams = new URLSearchParams(window.location.search);
    const recordingCreator = import.meta.env.DEV && recordingParams.get("recordingCreator") === "1";
    const recordingSection = recordingParams.get("creatorSection");
    setCreatorMode(true);
    setSelectedCreatorSectionId(
      recordingCreator && creatorSections.some((section) => section.id === recordingSection)
        ? recordingSection as CreatorSectionId
        : "guide",
    );
    setScenarioCardReferences(current => current.length ? [] : current);
    setCreativePlanStatus("idle");
    setCreativePlanMessage("");
    setCreativePlanError("");
    setCreatorPromptPreview(null);
    setCreatorPromptPreviewError("");
    setCreatorChatFocus({});
    reportAutoRunRef.current = null;
    setCreativeRegionRecommendation("");
    setRegionCountTargetDraft(
      viewingScenario?.creativeBrief?.regionCountTarget == null
        ? ""
        : String(viewingScenario.creativeBrief.regionCountTarget),
    );
    setCharacterCountTargetDraft(viewingScenario?.creativeBrief?.characterCountManual
      ? String(viewingScenario.creativeBrief.characterCount) : "");
      setPendingCreatorAdvance(null);
      setMapBlueprintBrief(viewingScenario?.creativeBrief?.regionPlanInstruction || "");
    setMapBlueprintMessage("");
    setMapBlueprintError("");
    setCreatorWizardMessage("");
    setCreatorWizardError("");
    setOpeningWorldGenerationMessage("");
    setOpeningWorldGenerationError("");
    setImageGenerationError("");
    setImagePreview(null);
    setAnimationSource(null);
    const resumeStep = viewingScenario
      ? Number(readTabView(creatorPreviewResumeKey(viewingScenario.id)))
      : 1;
    if (viewingScenario && (resumeStep === 3 || resumeStep === 5)) {
      rememberTabView(creatorPreviewResumeKey(viewingScenario.id), null);
    }
    setCreatorGuideStep(resumeStep === 3 || resumeStep === 5 ? resumeStep : 1);
    setCreatorChatOpen(false);
    setCreatorEditUndo(null);
    setCreatorDetailedMode(false);
    setCreatorManualEditorOpen(false);
    setCreatorResultRegionId("");
    setCreatorResultSceneId("");
    // The note stays until the player picks another region (this reset can run twice on return).
    const returnPlace = readPreviewPlace(viewingScenario?.id);
    if (returnPlace) studioSelection.select(returnPlace.regionId, returnPlace.locationId);
    setStudioReturnRegionId(returnPlace?.regionId || "");
    setCreatorBuildError("");
    setCreatorBuildMessage("");
    setReportError("");
    setReportProgress("");
    setSelectedRegionIds(current => current.size ? new Set() : current);
    setSelectedCharacterDesignIds(current => current.size ? new Set() : current);
    setCharacterDesignBatchProgress(null);
    setCreatorClosePromptOpen(false);
    if (!viewingScenario) {
      creatorSessionBaselineRef.current = null;
      creatorSessionScenarioIdRef.current = null;
      return;
    }
    if (creatorSessionScenarioIdRef.current !== viewingScenario.id) {
      creatorSessionScenarioIdRef.current = viewingScenario.id;
      creatorSessionBaselineRef.current = copyCard(viewingScenario);
      window.setTimeout(() => {
        if (creatorSessionScenarioIdRef.current !== viewingScenario.id) return;
        if (currentEditorSnapshotRef.current?.id === viewingScenario.id) {
          creatorSessionBaselineRef.current = copyCard(currentEditorSnapshotRef.current);
        }
      }, 0);
    }
  }, [viewingScenario?.id]);

  const updateArtStyleReferences = (references: ScenarioCharacterReferenceImage[]) => {
    latestCharacterArtStyleReferencesRef.current = references;
    const selected = references[0];
    setEditCharacterStyleReferenceImage(selected ? {
      image: selected.image || selected.cutoutImage || "",
      prompt: selected.prompt,
      createdAt: selected.createdAt,
    } : undefined);
    setEditCharacterArtStyleReferences(references);
    saveCharacterArtStyleSnapshot(editCharacterArtGuide, references);
  };
  const saveMapArtReference = (image: string) => {
    const snapshot = currentEditorSnapshotRef.current || buildEditedScenario();
    if (!snapshot) return;
    setEditIllustratedMapArtReferenceImage(image);
    persistScenarioSnapshot({
      ...snapshot,
      illustratedMapArtReferenceImage: image || undefined,
    }, { updateViewing: false });
  };
  const uploadArtReference = async (upload: () => Promise<void>) => {
    setArtStyleUploadBusy(true);
    setCreatorWizardError("");
    setCharacterVisualGenerationError("");
    try {
      await upload();
    } catch (error) {
      setCreatorWizardError(error instanceof Error ? error.message : "图片保存失败。");
    } finally {
      setArtStyleUploadBusy(false);
    }
  };
  const openArtStyleEditor = (tab: ArtStyleTab) => {
    setArtStyleTab(tab);
    setArtStyleDialogOpen(true);
  };
  const artStyleSections: Record<ArtStyleTab, ArtStyleSection> = {
    scene: {
      prompt: editImagePrompt,
      onPromptChange: setEditImagePrompt,
      onSave: () => { saveScenarioSnapshot(); },
      images: editStyleReferenceImages.map((image, index) => ({ id: image, image, name: `场景预览 ${index + 1}` })),
      onUpload: (files) => { void uploadArtReference(() => addWorldStyleReferences(files)); },
      onGenerate: () => { void handleGenerateCreatorStyleConcepts("scene-style"); },
      generating: creatorConceptTarget === "scene-style" || creatorConceptTarget === "all",
      onRemove: (image) => {
        const next = editStyleReferenceImages.filter((item) => item !== image);
        latestStyleReferenceImagesRef.current = next;
        setEditStyleReferenceImages(next);
        setEditSceneStyleReferenceImage(next[0] ? { image: next[0] } : undefined);
        saveStyleReferenceImagesSnapshot(next);
      },
    },
    character: {
      prompt: editCharacterArtGuide,
      onPromptChange: setEditCharacterArtGuide,
      onSave: () => { saveCharacterArtStyleSnapshot(); },
      images: editCharacterArtStyleReferences.map((ref) => ({
        id: ref.id, image: getCharacterReferenceDisplayImage(ref), name: ref.note || "人物画风参考",
      })),
      onUpload: (files) => {
        const file = files?.[0];
        if (editCharacterArtStyleReferences.length >= 12) {
          setCharacterVisualGenerationError("最多保留 12 张人物画风候选，请先移除不需要的图片。");
          return;
        }
        void uploadArtReference(() => addCharacterArtStyleReference(file));
      },
      onGenerate: () => { void handleGenerateCreatorStyleConcepts("character-style"); },
      generating: creatorConceptTarget === "character-style" || creatorConceptTarget === "all",
      onSelect: (id) => {
        const ref = editCharacterArtStyleReferences.find((item) => item.id === id);
        if (ref) updateArtStyleReferences([ref, ...editCharacterArtStyleReferences.filter((item) => item.id !== id)]);
      },
      onRemove: (id) => updateArtStyleReferences(editCharacterArtStyleReferences.filter((item) => item.id !== id)),
    },
    map: {
      prompt: editIllustratedMapArtGuide,
      onPromptChange: setEditIllustratedMapArtGuide,
      onSave: () => { saveScenarioSnapshot(); },
      images: editIllustratedMapArtReferenceImage
        ? [{ id: editIllustratedMapArtReferenceImage, image: editIllustratedMapArtReferenceImage, name: "大地图画风参考" }]
        : [],
      onUpload: (files) => {
        const file = files?.[0];
        const projectId = viewingScenario?.id;
        if (!file || !file.type.startsWith("image/")) return;
        void uploadArtReference(async () => {
          const data = await readScenarioCardReference(file);
          const image = await persistClientImage(data, "scenario_map_art_reference", { scenarioId: projectId, source: "map_art_reference" });
          if (latestViewingScenarioRef.current?.id !== projectId) return;
          saveMapArtReference(image);
        });
      },
      onRemove: () => saveMapArtReference(""),
    },
  };
  const artStylePanel = (
    <CreatorArtStylePanel
      tab={artStyleTab}
      onTabChange={setArtStyleTab}
      sections={artStyleSections}
      busy={creatorAnyAiBusy || artStyleUploadBusy}
      error={creatorWizardError || characterVisualGenerationError}
      onPreview={(preview) => {
        setArtStyleDialogOpen(false);
        setImagePreview(preview);
      }}
    />
  );
  const characterArtStyleShortcut = <CreatorArtStyleShortcut
    label="人物画风"
    prompt={editCharacterArtGuide}
    image={editCharacterArtStyleReferences[0] ? getCharacterReferenceDisplayImage(editCharacterArtStyleReferences[0]) : undefined}
    onOpen={() => openArtStyleEditor("character")}
  />;
  const creatorResultView = creatorGuideStep <= 2 ? "world"
    : creatorGuideStep === 3 ? "scenes" : creatorGuideStep === 4 ? "characters" : "interaction";
  // RULES G27: one view of the live editor state for the layout rules.
  const studioLayoutScenario = React.useMemo<Scenario>(() => ({
    ...(viewingScenario || {} as Scenario),
    mapRegions: editMapRegions, presetLocations: editPresetLocations,
    mapSpaces: editMapSpaces.length ? editMapSpaces : viewingScenario?.mapSpaces,
    mapPortals: editMapPortals,
  }), [viewingScenario, editMapRegions, editPresetLocations, editMapSpaces, editMapPortals]);
  const studioStowed = (studioState(studioLayoutScenario).stowed || []).map(item => ({
    regionId: item.region.id, name: item.region.name, sceneCount: item.locations.length,
  }));
  const isStudioCanvasActive = Boolean(
    creatorMode &&
    !creatorInterviewActive &&
    !viewingScenario?.creativeBrief?.worldReport &&
    selectedCreatorSectionId === "guide" &&
    !creatorDetailedMode &&
    !creatorLegacyUi &&
    (editMapRegions.length || studioStowed.length),
  );
  isStudioCanvasActiveRef.current = isStudioCanvasActive;

  // Only fallback views use the outer modal's selection. Studio subscribes below.
  const creatorResultRegionId = React.useSyncExternalStore(studioSelection.subscribe,
    () => isStudioCanvasActive ? "" : studioSelection.read().regionId, () => "");
  const creatorResultRegion = editMapRegions.find(region => region.id === creatorResultRegionId);
  const reportMapContent = viewingScenario?.creativeBrief?.worldReport?.content;
  const reportMapSpaces = React.useMemo(() => worldLayers<ScenarioMapSpaceBlueprint>(editMapSpaces.length
    ? editMapSpaces
    : (reportMapContent?.mapSpaces || []).map((space, index) => ({
        ...space,
        depth: 0,
        createdAt: index,
      })), interviewPlan(viewingScenario?.creativeBrief?.creatorInterview)),
    [editMapSpaces, reportMapContent?.mapSpaces, viewingScenario?.creativeBrief?.creatorInterview]);
  const reportMapRegions = editMapRegions.length ? editMapRegions : (reportMapContent?.regions || []);
  const creatorResultNeighborIds = React.useMemo(() => indexSceneNeighbors(editMapPortals), [editMapPortals]);
  const creatorResultScenes = editPresetLocations.map(location => ({
    id: location.id,
    name: location.name,
    regionId: location.regionId,
    regionName: editMapRegions.find(region => region.id === location.regionId)?.name || "未分区",
    imageUrl: creatorGeneratedSceneImagesByLocationId[location.id]?.url,
    outdated: Boolean(effectiveScenario?.creativeBrief?.worldEditPendingVisuals?.locationIds.includes(location.id)
      || creatorResultView === "interaction" && effectiveScenario?.creativeBrief?.creatorCharacterActionEditsByLocationId?.[location.id]?.pendingVisual),
    ready: !effectiveScenario?.creativeBrief?.worldEditPendingVisuals?.locationIds.includes(location.id) && (creatorResultView === "interaction"
      ? Boolean(creatorStateCoverageByLocationId.get(location.id)?.complete)
      : Boolean(creatorGeneratedSceneImagesByLocationId[location.id]?.url)),
    hasInteraction: Boolean(creatorStateCoverageByLocationId.get(location.id)?.patches.length),
    staleCharacters: creatorStaleCharactersByLocationId.get(location.id),
    connections: creatorResultNeighborIds(location),
  }));
  const creatorResultRegions = editMapRegions.map(region => {
    const tile = creatorIllustratedMaps.find(item => item.regionId === region.id && !item.hidden
      && (item.mapSpaceId || "map_space_surface") === (region.mapSpaceId || "map_space_surface"));
    return {
      id: region.id, name: region.name,
      mapReady: Boolean(tile?.imageUrl),
      depthReady: Boolean(tile?.imageUrl && tile.depth?.imageUrl && tile.depth.sourceImageUrl === tile.imageUrl),
    };
  });
  const animationCounts = React.useMemo(() => effectiveScenario
    ? readyAnimationCounts(effectiveScenario, editCharacterProfiles.map(profile => profile.id))
    : undefined, [effectiveScenario?.characterProfiles, effectiveScenario?.characterAnimations, editCharacterProfiles]);
  const creatorResultCharacters = React.useMemo(() => creatorCharacterResults({
    profiles: editCharacterProfiles, roster: editCharacterRoster, locations: editPresetLocations,
    rosterProfiles: creatorReviewProfiles, portraitVariantCountByProfile, animationCounts,
  }), [editCharacterProfiles, editCharacterRoster, editPresetLocations, creatorReviewProfiles, portraitVariantCountByProfile, animationCounts]);
  const creatorBaseImagesReady = Boolean(effectiveScenario && creatorTextWorldReady
    && creatorScenePreviewReady
    && creatorReviewProfiles.length
    && creatorReviewProfiles.every(profile => {
      if (!profile) return false;
      const selected = getScenarioCharacterSelectedReferenceId(profile);
      return profile.referenceImages?.some(image => image.id === selected && hasCreatorImageUrl(image.image));
    }));
  const creatorReviewReferencesConfirmed = creatorReviewProfiles.length > 0
    && creatorReviewProfiles.every(profile => profile && isCreatorCharacterDesignConfirmed(profile));
  const creatorResultPreview = creatorResultScenes.find(scene => scene.id === creatorResultSceneId);
  const creatorResultEntrances = effectiveScenario && creatorResultPreview?.imageUrl
    ? creatorEntranceOptions(effectiveScenario, creatorResultPreview.id, creatorResultPreview.imageUrl) : [];
  const saveCreatorSceneRedraw = async (snapshot: Scenario, expectedRevision: string) => {
    const before = currentEditorSnapshotRef.current;
    if (!before || before.id !== snapshot.id || creatorWorldEditRevision(before) !== expectedRevision) {
      throw new Error("工程已切换或修改，新图片没有替换当前工程。");
    }
    const saved = prepareScenarioForPlayOrSave(snapshot);
    const library = latestScenariosRef.current;
    if (!library.some(item => item.id === saved.id)) throw new Error("工程已不在项目库中。");
    const canPublish = guardLibraryPublication(library);
    const updated = library.map(item => item.id === saved.id ? saved : item);
    saveScenarios(updated, saved.id);
    await waitForLocalScenarioLibrarySave();
    if (currentEditorSnapshotRef.current?.id !== saved.id
      || creatorWorldEditRevision(currentEditorSnapshotRef.current) !== expectedRevision
      || !canPublish(latestScenariosRef.current)) {
      throw new Error("图片版本已保存，但页面或项目库随后有新变化。请重新打开工程核对。");
    }
    latestScenariosRef.current = updated;
    latestViewingScenarioRef.current = saved;
    currentEditorSnapshotRef.current = saved;
    setScenarios(updated);
    setViewingScenario(saved);
  };
  const repairCreatorEntrance = async (destinationId: string, instruction = "") => {
    if (creatorAnyAiBusy || entranceRepairRunRef.current || !creatorResultPreview?.imageUrl) return;
    const locationId = creatorResultPreview.id;
    entranceRepairRunRef.current = true;
    setEntranceRepairBusy(true);
    setEntranceRepairFeedback({ locationId, message: "正在查看当前图片并识别入口...", error: "" });
    try {
      const before = currentEditorSnapshotRef.current;
      if (!before) throw new Error("当前工程已关闭。");
      const choice = creatorEntranceOptions(before, locationId, creatorResultPreview.imageUrl)
        .find(entrance => entrance.id === destinationId);
      if (!choice?.selection || choice.issue) throw new Error(choice?.issue || "找不到当前画面的指定入口。");
      const snapshot = prepareCreatorEntranceRepair(before, choice.selection);
      const placements = await placeOpeningHotspots({
        scene: snapshot.scene, settings, activeScenario: before,
        imageUrl: snapshot.image.url, sourceLocation: snapshot.sourceLocation,
        destinations: [snapshot.destination], allowProgramConfirmedRouteFallback: false,
        placementInstruction: instruction.trim().slice(0, 600),
        placementMode: "calibrate",
      });
      if (placements.length !== 1) throw new Error("没有识别到唯一、可通行的入口，原定位保留。");
      const current = currentEditorSnapshotRef.current;
      if (!current) throw new Error("工程已关闭，本次没有替换入口。");
      const candidate = prepareScenarioForPlayOrSave(applyCreatorEntranceRepair(current, snapshot, placements[0]));
      const library = latestScenariosRef.current;
      if (!library.some(item => item.id === candidate.id)) throw new Error("当前工程已不在项目库中。");
      const canPublish = guardLibraryPublication(library);
      const updated = library.map(item => item.id === candidate.id ? candidate : item);
      setEntranceRepairFeedback({ locationId, message: "正在保存入口定位...", error: "" });
      saveScenarios(updated, candidate.id);
      await waitForLocalScenarioLibrarySave();
      if (currentEditorSnapshotRef.current?.id !== candidate.id
        || creatorWorldEditRevision(currentEditorSnapshotRef.current) !== snapshot.revision) {
        throw new Error("入口定位已保存，但当前页面已切换或更新，请重新打开该工程核对。");
      }
      if (!canPublish(latestScenariosRef.current)) {
        throw new Error("入口定位已保存，但项目库已有新变化，未覆盖当前列表，请重新打开工程核对。");
      }
      latestScenariosRef.current = updated;
      latestViewingScenarioRef.current = candidate;
      currentEditorSnapshotRef.current = candidate;
      setScenarios(updated);
      setViewingScenario(candidate);
      setEntranceRepairFeedback({ locationId, message: "入口定位已保存。", error: "" });
    } catch (error) {
      setEntranceRepairFeedback({ locationId, message: "", error: error instanceof Error ? error.message : "入口定位未完成。" });
    } finally {
      entranceRepairRunRef.current = false;
      setEntranceRepairBusy(false);
    }
  };
  const creatorResultStatus = worldDesignBusy && isGeneratingCreatorConcepts
    ? `画风实例 · ${creatorWizardMessage || "生成场景与人物画风实例"}`
    : creatorBuildPhase
    ? worldDesignBusy
      ? creatorBuildPhase === "briefs"
        ? `全景作画说明 · ${mapBlueprintMessage || "整理场景画面说明"}`
        : `人物文字 · ${characterGenerationMessage || "生成人物名单、活动与档案"}`
      : ({
        briefs: `1/6 · ${mapBlueprintMessage || "整理场景画面说明"}`,
        scenes: `2/6 · ${openingWorldGenerationMessage || "生成场景、入口与地图"}`,
        characters: `3/6 · ${characterGenerationMessage || "生成人物名单、活动与档案"}`,
        designs: `4/6 · ${characterGenerationMessage || "生成人物设计图"}`,
        portraits: `5/6 · ${characterGenerationMessage || "生成人物互动立绘"}`,
        interaction: `6/6 · ${creatorWizardMessage || "人物入景与最终校验"}`,
      }[creatorBuildPhase])
    : worldDesignBusy
      ? ((!editMapRegions.length || viewingScenario?.creativeBrief?.worldDesign?.planningMode === "connected")
        ? (creativePlanStatus === "generating" ? "1/3 · 整理世界基础"
          : regionGenerationStage === "locations"
            ? `3/3 · ${mapBlueprintMessage || "各区域并发设计场景与连接"}`
            : `2/3 · ${mapBlueprintMessage || "设计区域与共同通路"}`)
        : creativePlanStatus === "generating" ? "1/5 · 整理世界基础"
        : { catalog: "2/5 · 规划区域清单", map: "3/5 · 整理区域风貌与地图",
          locations: "4/5 · 分区域设计场景", connections: "5/5 · 校验场景连接" }[regionGenerationStage || "catalog"]
          || "正在整理世界方案")
      : isGeneratingCharacterTextStage
        ? characterGenerationMessage
        : isGeneratingSelectedRegions || isGeneratingOpeningWorldPackage
          ? openingWorldGenerationMessage
          : isExpandingMapRegion || isGeneratingMapBlueprint || visualBriefRegionId
            ? mapBlueprintMessage
        : creatorResultView === "characters" && characterGenerationMessage
          ? characterGenerationMessage
          : creatorBuildMessage || mapBlueprintMessage || creativePlanMessage
            || (worldDesignTargetComplete
              ? worldDesignTarget === "regions" && !editPresetLocations.length
                ? `已规划 ${editMapRegions.length} 个区域 · 具体场景未生成`
                : `${worldDesignTargetLabel}已完成`
              : "");
  const creatorResultMap = (
    <div className="relative flex h-full min-h-0 w-full flex-col" data-testid="creator-result-map">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <LayeredIllustratedMapView
          planningMode
          worldTimeMinutes={worldStartMinutesForTimeOfDay(effectiveScenario?.worldTimeOfDay || viewingScenario?.worldTimeOfDay)}
          regionLightModes={extractScenarioRegionLightModes(effectiveScenario || viewingScenario)}
          mapSpaces={reportMapSpaces}
          mapPortals={creatorWorldExtensions?.mapPortals}
          planningRegions={reportMapRegions}
          tiles={creatorIllustratedMaps}
          connections={creatorResultMapConnections}
          onSelectMapSpace={() => {
            setCreatorResultRegionId("");
            setCreatorChatFocus({});
          }}
          onSelectRegion={regionId => {
            setCreatorResultRegionId(regionId);
            setCreatorChatFocus({ focusedRegionId: regionId || undefined });
          }}
          onVisitScene={sceneId => {
            if (creatorAnyAiBusy) return;
            const location = editPresetLocations.find(item => creatorGeneratedSceneByLocationId.get(item.id)?.id === sceneId);
            if (location) {
              setCreatorResultSceneId(location.id);
              setCreatorChatFocus({ focusedLocationId: location.id, focusedRegionId: location.regionId });
            }
          }}
        />
      </div>
      {creatorResultRegion && <section
        aria-label={`${creatorResultRegion.name}的场景`}
        className="flex max-h-52 min-h-0 shrink-0 flex-col border-t border-white/10 bg-[#141517] px-3 py-2">
        <div className="flex shrink-0 items-center justify-between gap-2">
          <h3 className="min-w-0 truncate text-sm font-medium text-white" title={creatorResultRegion.name}>{creatorResultRegion.name}
            <span className="ml-2 text-xs font-normal text-white/45">
              {creatorResultScenes.filter(scene => scene.regionId === creatorResultRegion.id).length} 个场景
            </span>
          </h3>
          <button type="button" title="关闭区域详情" aria-label="关闭区域详情"
            onClick={() => { setCreatorResultRegionId(""); setCreatorChatFocus({}); }} className="flex h-11 w-11 shrink-0 items-center justify-center text-white/55"><X size={16} /></button>
        </div>
        <p className="mb-2 text-xs text-neutral-400">点场景查看画面或修改内容</p>
        <div className="grid min-h-0 grid-cols-2 items-start gap-2 overflow-y-auto pb-1 sm:grid-cols-3">
          {creatorResultScenes.filter(scene => scene.regionId === creatorResultRegion.id).map(scene =>
            <button key={scene.id} type="button"
              aria-label={`${scene.imageUrl ? "预览" : "编辑"}场景：${scene.name}`}
              className={`${scene.imageUrl ? "w-full" : "flex min-h-11 items-center gap-2 px-2 py-2"} min-w-0 overflow-hidden rounded-md border border-white/10 text-left text-xs text-neutral-200 enabled:hover:border-sky-300/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-300 disabled:opacity-50`}
              disabled={creatorAnyAiBusy}
              onClick={() => {
                setCreatorChatFocus({ focusedLocationId: scene.id, focusedRegionId: scene.regionId });
                if (scene.imageUrl) setCreatorResultSceneId(scene.id);
                else {
                  const location = editPresetLocations.find(item => item.id === scene.id);
                  if (location) openCreatorLocationEditor(location.regionId || "", location);
                }
              }}>
              {scene.imageUrl ? <span className="relative flex aspect-video w-full items-center justify-center bg-[#1b1d1e]">
                <ImageIcon aria-hidden="true" size={18} className="text-neutral-500" />
                <img src={scene.imageUrl} alt={scene.name} loading="lazy" decoding="async"
                  className="absolute inset-0 h-full w-full object-contain" />
              </span> : <MapPin aria-hidden="true" size={16} className="shrink-0 text-emerald-200/65" />}
              <span className={`block min-w-0 break-words leading-5 ${scene.imageUrl ? "px-2 py-1.5" : ""}`} title={scene.name}>{scene.name}</span>
            </button>)}
          {!creatorResultScenes.some(scene => scene.regionId === creatorResultRegion.id)
            && <p className="py-2 text-xs text-neutral-400">场景待设计</p>}
        </div>
      </section>}
    </div>
  );

  // RULES G25: data for the one-screen studio, derived from the same editor state.
  const studioDrawingRegionIds = isGeneratingSelectedRegions ? selectedRegionIds : new Set<string>();
  const studioTopology = React.useMemo(() => indexStudioTopology(studioLayoutScenario), [studioLayoutScenario]);
  const studioLinkedIds = studioTopology.linkedIds;
  const studioMeta = studioState(studioLayoutScenario).regionMeta || {};
  const studioWaitingTargets = React.useMemo(() => creatorWaitingConnectorTargets(studioLayoutScenario), [studioLayoutScenario]);
  const studioWaitingConnectors = new Set<string>(studioWaitingTargets.keys());
  const studioScenes: (StudioScene & Pick<ScenarioPresetLocation, "markerX" | "markerY">)[] = editPresetLocations.map(location => ({
    id: location.id, regionId: location.regionId || "", name: location.name,
    description: location.description || "", imagePromptHint: location.imagePromptHint || "",
    briefReady: isLocationVisualBriefReady(location) || liveBriefLocationIds.has(location.id),
    imageUrl: creatorGeneratedSceneImagesByLocationId[location.id]?.url,
    outdated: Boolean(effectiveScenario?.creativeBrief?.worldEditPendingVisuals?.locationIds.includes(location.id)),
    markerX: location.markerX, markerY: location.markerY,
    neighborIds: creatorResultNeighborIds(location),
    lightMode: location.lightMode,
    fixedLight: location.fixedLight,
    // RULES S5/G35: a connector that waits for a neighbor region names that region.
    waitingFor: (studioWaitingTargets.get(location.id) || []).map(id => editMapRegions.find(region => region.id === id)?.name || id).join("、") || undefined,
  }));
  const scenesByRegion = indexRegionScenes(studioScenes);
  const studioRegions: StudioRegion[] = editMapRegions.map(region => {
    const own = scenesByRegion.get(region.id) || [];
    const writtenCount = own.filter(scene => scene.briefReady).length;
    // A connector waiting for the next region counts as done here (RULES S5/G35). A scene whose
    // picture is marked for redraw (renamed, description changed, a failed redraw) does not, so
    // 「画出来」 stays available for it.
    const drawnCount = own.filter(scene => (scene.imageUrl && !scene.outdated) || studioWaitingConnectors.has(scene.id)).length;
    const waitingCount = own.filter(scene => !scene.imageUrl && studioWaitingConnectors.has(scene.id)).length;
    return {
      id: region.id, name: region.name, description: region.description || "",
      layerName: spaceLabel(reportMapSpaces.find(space => space.id === (region.mapSpaceId || "map_space_surface")) || {id:"",name:"地表",kind:"surface",layer:0,layerName:"地表"}),
      sceneIds: own.map(scene => scene.id), writtenCount, drawnCount, waitingCount,
      idea: studioMeta[region.id]?.idea || "",
      lightMode: studioMeta[region.id]?.lightMode === "fixed" ? "fixed" : "world",
      fixedLight: studioMeta[region.id]?.fixedLight || "",
      linked: studioLinkedIds.has(region.id),
      warning: studioMisplacement(studioLayoutScenario, region),
      status: studioDrawingRegionIds.has(region.id) ? "drawing"
        : own.length && drawnCount === own.length ? "drawn"
          : own.length && writtenCount === own.length ? "text" : "white",
    };
  });
  const getStudioImports = React.useMemo(() => studioImportCatalog({
    scenarios,
    currentScenarioId: viewingScenario?.id || effectiveScenario?.id,
    profiles: editCharacterProfiles,
    roster: editCharacterRoster,
  }), [scenarios, viewingScenario?.id, effectiveScenario?.id, editCharacterProfiles, editCharacterRoster]);

  const handleStudioImportReusableCharacters = React.useCallback((keys: string[]) => {
    if (!keys.length) return;
    const keySet = new Set(keys);
    const chosen = getStudioImports().filter((entry) => keySet.has(entry.key) && !entry.alreadyInCurrentWorld);
    if (!chosen.length) return;
    setStudioCharBatchError("");
    const existingIds = new Set([
      ...latestCharacterProfilesRef.current.map((p) => p.id),
      ...latestCharacterRosterRef.current.map((r) => r.id),
    ]);
    const addedProfiles: ScenarioCharacterProfile[] = [];
    const addedRoster: ScenarioCharacterRosterEntry[] = [];
    for (const entry of chosen) {
      const cloned = cloneReusableCharacterToStudio(entry, existingIds);
      existingIds.add(cloned.profile.id);
      addedProfiles.push(cloned.profile);
      addedRoster.push(cloned.rosterEntry);
    }
    const nextProfiles = [...latestCharacterProfilesRef.current, ...addedProfiles];
    const nextRoster = [...latestCharacterRosterRef.current, ...addedRoster];
    latestCharacterProfilesRef.current = nextProfiles;
    latestCharacterRosterRef.current = nextRoster;
    setEditCharacterProfiles(nextProfiles);
    setEditCharacterRoster(nextRoster);
    const base = buildEditedScenario();
    if (base) {
      const nextScenario = syncStudioCharactersToOpeningWorld({
        ...base,
        characterProfiles: nextProfiles,
        creativeBrief: {
          ...(base.creativeBrief || {}),
          characterRoster: nextRoster,
          characterPlanningVersion: PERSON_ROSTER_CHARACTER_PLANNING,
        },
      });
      const saved = saveScenarioSnapshot(nextScenario) || nextScenario;
      setViewingScenario(saved);
    }
    setStudioCharBatchStatus(
      `已从已有世界导入 ${addedProfiles.length} 位人物（${addedProfiles.map((p) => p.name).join("、")}），原立绘已保留；点击「角色视角排去处」即可为全员安排活动地点。`,
    );
  }, [buildEditedScenario, saveScenarioSnapshot, setViewingScenario, getStudioImports]);

  const handleStudioPlanCharacterLocations = React.useCallback(async () => {
    if (studioCharBatchTask !== "idle" || creatorAnyAiBusy) return;
    const base = buildEditedScenario();
    if (!base) return;
    if ((editPresetLocations || []).length < 3) {
      setStudioCharBatchError("至少需要 3 个已规划地点才能按角色视角排去处。");
      return;
    }
    setStudioCharBatchTask("plan");
    setStudioCharBatchError("");
    setStudioCharBatchStatus("正在从每位角色自身视角查看全图并安排真实去处（RULES C3）…");
    try {
      // Auto-confirm profiles that already have valid reference art and ensure every profile has a roster entry.
      const normalizedProfiles = latestCharacterProfilesRef.current.map((profile) => {
        if (isCreatorCharacterDesignConfirmed(profile)) return profile;
        const selectedId =
          profile.artProfile?.selectedReferenceId ||
          profile.referenceImages?.find((item) => Boolean(item?.image))?.id ||
          "";
        if (selectedId && profile.referenceImages?.some((item) => item.id === selectedId && item.image)) {
          try {
            return confirmCreatorCharacterDesign(profile, selectedId);
          } catch {
            return profile;
          }
        }
        return profile;
      });
      const existingRosterById = new globalThis.Map<string, ScenarioCharacterRosterEntry>(
        latestCharacterRosterRef.current.map((entry) => [entry.id, entry] as [string, ScenarioCharacterRosterEntry]),
      );
      const existingRosterByName = new globalThis.Map<string, ScenarioCharacterRosterEntry>(
        latestCharacterRosterRef.current.map((entry) => [entry.name.trim().toLowerCase(), entry] as [string, ScenarioCharacterRosterEntry]),
      );
      const rosterForPlan: ScenarioCharacterRosterEntry[] = normalizedProfiles.map((profile) => {
        const matched =
          existingRosterById.get(profile.id) ||
          existingRosterByName.get(profile.name.trim().toLowerCase());
        return studioMemberForProfile(profile, matched);
      });
      if (!rosterForPlan.length) {
        throw new Error("当前世界还没有人物，请先导入或新增角色。");
      }

      const planningScenario: Scenario = {
        ...base,
        characterProfiles: normalizedProfiles,
        creativeBrief: {
          ...(base.creativeBrief || {}),
          characterRoster: rosterForPlan,
          characterPlanningVersion: PERSON_ROSTER_CHARACTER_PLANNING,
        },
      };

      const placementResult = await generateCharacterLocationPlan({
        scenario: planningScenario,
        settings,
        regions: editMapRegions,
        locations: editPresetLocations,
        roster: rosterForPlan,
      });

      const nextProfiles = mergeRosterCoreSchedulesIntoProfiles(
        placementResult.roster,
        normalizedProfiles,
      );
      latestCharacterRosterRef.current = placementResult.roster;
      latestCharacterProfilesRef.current = nextProfiles;
      setEditCharacterRoster(placementResult.roster);
      setEditCharacterProfiles(nextProfiles);

      const syncedScenario = syncStudioCharactersToOpeningWorld({
        ...planningScenario,
        characterProfiles: nextProfiles,
        creativeBrief: {
          ...(planningScenario.creativeBrief || {}),
          characterRoster: placementResult.roster,
          characterPlanningVersion: PERSON_ROSTER_CHARACTER_PLANNING,
        },
      });
      const saved = saveScenarioSnapshot(syncedScenario) || syncedScenario;
      setViewingScenario(saved);

      const packed = planStudioBatchScenePacking({ scenario: saved, mode: "smart_pack" });
      const recCalls = packed.scenePlans
        .filter((p) => packed.recommendedLocationIds.includes(p.locationId))
        .reduce((sum, p) => sum + p.estimatedImageCalls, 0);
      setStudioCharBatchStatus(
        `已为 ${placementResult.roster.length} 位人物按自身视角安排去处（覆盖 ${placementResult.sceneGroups.length} 个场景），并同步日常走动表；推荐批量入景 ${packed.recommendedLocationIds.length} 景（约 ${recCalls} 张 max 图），其余次要地点自动走前景路过立绘。`,
      );
    } catch (error) {
      setStudioCharBatchError(error instanceof Error ? error.message : "角色视角排去处失败，请重试。");
    } finally {
      setStudioCharBatchTask("idle");
    }
  }, [
    buildEditedScenario,
    creatorAnyAiBusy,
    editMapRegions,
    editPresetLocations,
    saveScenarioSnapshot,
    setViewingScenario,
    settings,
    studioCharBatchTask,
  ]);

  const handleStudioBatchPaintScenes = React.useCallback(async (locationIds: string[]) => {
    if (!locationIds.length || studioCharBatchTask !== "idle" || creatorAnyAiBusy) return;
    setStudioCharBatchTask("paint");
    setStudioCharBatchError("");
    setStudioCharBatchStatus(`正在按 3 人合画省图模式批量入景（共 ${locationIds.length} 个场景）…`);
    try {
      const ok = await completeCreatorFinalStep(undefined, false, undefined, locationIds);
      if (ok) {
        setStudioCharBatchStatus(`已完成 ${locationIds.length} 个场景的批量入景抠贴片，并已同步日常作息。`);
      } else {
        setStudioCharBatchError(creatorWizardError || "部分或全部场景批量入景未完成，已完成场景已保存。");
      }
    } catch (error) {
      setStudioCharBatchError(error instanceof Error ? error.message : "批量入景失败，请重试。");
    } finally {
      setStudioCharBatchTask("idle");
    }
  }, [completeCreatorFinalStep, creatorAnyAiBusy, creatorWizardError, studioCharBatchTask]);

  const handleStudioGenerateOpeningScript = React.useCallback(
    async (options: { characterId?: string; userIdea?: string }) => {
      if (studioOpeningGenerating) return;
      const startLocName = editStartingLocation.trim() || editPresetLocations[0]?.name || "";
      const startLoc = editPresetLocations.find(
        (loc) => loc.name === startLocName || loc.id === startLocName,
      ) || editPresetLocations[0];
      const chosenProfile =
        (options.characterId
          ? editCharacterProfiles.find((p) => p.id === options.characterId)
          : undefined) ||
        editCharacterProfiles.find((p) =>
          Boolean(
            startLoc &&
              (p.activityLocations || []).some(
                (loc) => loc.sceneId === startLoc.id || loc.title === startLoc.name,
              ),
          ),
        ) ||
        editCharacterProfiles[0];
      if (!chosenProfile) {
        setStudioOpeningError("请先在「名单」里添加至少一位角色，再生成开局开场白。");
        return;
      }
      setStudioOpeningGenerating(true);
      setStudioOpeningError("");
      setStudioOpeningStatus(`正在为「${chosenProfile.name}」编写开局旁白与开场白…`);
      try {
        const availableMoods = (chosenProfile.portraitVariants || [])
          .map((v) => String(v.mood || v.label || "").trim())
          .filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx)
          .slice(0, 8);
        const generated = await fetchGenerateWorldOpening({
          settings,
          scenarioTitle: editTitle || viewingScenario?.title || "新世界",
          worldBrief: String(editPrompt || editDesc || "").slice(0, 650) || undefined,
          playerIdentity: editPlayerIdentity.trim() || undefined,
          dialogueStyleGuide: editDialogueStyleGuide.trim() || undefined,
          startingLocationName: startLoc?.name || startLocName || undefined,
          startingSceneSummary: startLoc?.description || undefined,
          userIdea: options.userIdea,
          character: {
            id: chosenProfile.id,
            name: chosenProfile.name,
            characterSetting:
              String(chosenProfile.characterSetting || chosenProfile.description || "").slice(0, 900) ||
              undefined,
            availableMoods: availableMoods.length ? availableMoods : undefined,
          },
        });
        if (!generated) {
          setStudioOpeningError("模型未返回有效开场白，请重试。");
          setStudioOpeningStatus("");
          return;
        }
        setEditOpeningSceneScript(generated);
        setStudioOpeningStatus(`已为「${chosenProfile.name}」生成开局第一幕，可继续手改后点「保存到世界」。`);
      } catch (error) {
        setStudioOpeningError(error instanceof Error ? error.message : "生成开局开场白失败");
        setStudioOpeningStatus("");
      } finally {
        setStudioOpeningGenerating(false);
      }
    },
    [
      editCharacterProfiles,
      editDesc,
      editDialogueStyleGuide,
      editPlayerIdentity,
      editPresetLocations,
      editPrompt,
      editStartingLocation,
      editTitle,
      settings,
      studioOpeningGenerating,
      viewingScenario?.title,
    ],
  );

  const handleStudioSaveOpeningScript = React.useCallback(() => {
    const updated = buildEditedScenario();
    if (!updated) return;
    const saved = saveScenarioSnapshot(updated) || updated;
    creatorSessionBaselineRef.current = copyCard(saved);
    setViewingScenario(saved);
    setStudioOpeningError("");
    setStudioOpeningStatus(
      editOpeningSceneScriptRef.current
        ? "开局第一幕已保存到世界（新开局进入时生效）。"
        : "已清空开局第一幕并保存。",
    );
  }, [buildEditedScenario, saveScenarioSnapshot, setViewingScenario]);

  const studioOpeningControls = React.useMemo(() => {
    const startLocName = editStartingLocation.trim() || editPresetLocations[0]?.name || "";
    const startLoc =
      editPresetLocations.find((loc) => loc.name === startLocName || loc.id === startLocName) ||
      editPresetLocations[0];
    return {
      script: editOpeningSceneScript,
      characters: editCharacterProfiles.map((p) => {
        const atStartingScene = Boolean(
          startLoc &&
            (p.activityLocations || []).some(
              (loc) => loc.sceneId === startLoc.id || loc.title === startLoc.name,
            ),
        );
        return {
          id: p.id,
          name: p.name,
          atStartingScene,
        };
      }),
      generating: studioOpeningGenerating,
      statusMessage: studioOpeningStatus,
      errorMessage: studioOpeningError,
      onChange: (nextScript: ScenarioOpeningSceneScript | undefined) => {
        editOpeningSceneScriptRef.current = nextScript;
        setEditOpeningSceneScript(nextScript);
        setStudioOpeningStatus("");
        setStudioOpeningError("");
      },
      onGenerate: (opts: { characterId?: string; userIdea?: string }) => {
        void handleStudioGenerateOpeningScript(opts);
      },
      onSave: handleStudioSaveOpeningScript,
    };
  }, [
    editCharacterProfiles,
    editOpeningSceneScript,
    editPresetLocations,
    editStartingLocation,
    handleStudioGenerateOpeningScript,
    handleStudioSaveOpeningScript,
    studioOpeningError,
    studioOpeningGenerating,
    studioOpeningStatus,
  ]);

  const getStudioCharacterBatch = React.useCallback(() => {
    const base = effectiveScenario || viewingScenario;
    if (!base) return undefined;
    const { scenePlans, roamOnlyDrawnCount, unconfirmedCharacterNames } = planStudioBatchScenePacking({
      scenario: {
        ...base,
        mapRegions: editMapRegions,
        presetLocations: editPresetLocations,
        characterProfiles: editCharacterProfiles,
        creativeBrief: { ...base.creativeBrief, characterRoster: editCharacterRoster },
      },
      mode: "smart_pack",
    });
    return {
      reusableCharacters: getStudioImports(),
      scenePlans, roamOnlyDrawnCount, unconfirmedCharacterNames,
      busy: creatorAnyAiBusy || studioCharBatchTask !== "idle",
      activeTask: studioCharBatchTask,
      progress: studioCharBatchTask === "paint" ? creatorStateBatchProgress : studioCharBatchProgress,
      statusMessage: studioCharBatchStatus || (studioCharBatchTask === "paint" ? creatorWizardMessage : ""),
      errorMessage: studioCharBatchError || (studioCharBatchTask === "paint" ? creatorWizardError : ""),
      onImportCharacters: handleStudioImportReusableCharacters,
      onPlanLocations: () => { void handleStudioPlanCharacterLocations(); },
      onBatchPaintScenes: (ids: string[]) => { void handleStudioBatchPaintScenes(ids); },
    };
  }, [
    effectiveScenario, viewingScenario, editMapRegions, editPresetLocations,
    editCharacterProfiles, editCharacterRoster, getStudioImports,
    creatorAnyAiBusy,
    creatorStateBatchProgress,
    creatorWizardError,
    creatorWizardMessage,
    handleStudioBatchPaintScenes,
    handleStudioImportReusableCharacters,
    handleStudioPlanCharacterLocations,
    studioCharBatchError,
    studioCharBatchProgress,
    studioCharBatchStatus,
    studioCharBatchTask,
  ]);

  const studioSelectRegion = (regionId: string) => {
    if (viewingScenario && regionId !== studioReturnRegionId) rememberTabView(creatorPreviewPlaceKey(viewingScenario.id), null);
    studioSelection.select(regionId);
  };
  const studioSelectScene = (locationId: string) => {
    const location = editPresetLocations.find(item => item.id === locationId);
    studioSelection.select(location?.regionId ?? studioSelection.read().regionId, location?.id || "");
  };
  const renderStudioMap = (studio: StudioMapControls, studioSceneId: string) => (
    <LayeredIllustratedMapView
      planningMode
      worldTimeMinutes={worldStartMinutesForTimeOfDay(studioLayoutScenario?.worldTimeOfDay || effectiveScenario?.worldTimeOfDay)}
      regionLightModes={extractScenarioRegionLightModes(studioLayoutScenario || effectiveScenario)}
      onRenameLayer={(layer, name) => applyStudio(snapshot => ({ ...snapshot,
        mapSpaces: worldLayers(snapshot.mapSpaces || [], interviewPlan(snapshot.creativeBrief?.creatorInterview)).map(space => space.layer === layer
          ? {...space, layerName: name, name: space.kind === "interior" ? space.name : name || layerNumber(layer)} : space),
      }), "层名已保存。")}
      studio={studio}
      studioScenes={studioScenes}
      studioActiveScene={studioSceneId} onStudioScene={studioSelectScene}
      initialFocusRegionId={studioReturnRegionId || undefined}
      mapSpaces={reportMapSpaces}
      mapPortals={creatorWorldExtensions?.mapPortals}
      planningRegions={reportMapRegions}
      tiles={creatorIllustratedMaps}
      connections={creatorResultMapConnections}
      onSelectMapSpace={() => studioSelectRegion("")}
      onSelectRegion={studioSelectRegion}
      onVisitScene={sceneId => {
        const location = editPresetLocations.find(item => creatorGeneratedSceneByLocationId.get(item.id)?.id === sceneId);
        if (location) studioSelectScene(location.id);
      }}
    />
  );
  const saveStudioRegion = (regionId: string, draft: StudioRegionDraft) => {
    const snapshot = buildEditedScenario();
    if (!snapshot || creatorAnyAiBusy) return;
    const name = draft.name.trim();
    if (!name) return;
    commitCreatorLocationScenario(setStudioRegionMeta({
      ...snapshot,
      mapRegions: (snapshot.mapRegions || []).map(region => region.id === regionId
        ? { ...region, name, description: draft.description.trim() } : region),
    }, regionId, {
      idea: draft.idea.trim().slice(0, 2000),
      lightMode: draft.lightMode === "fixed" && draft.fixedLight.trim() ? "fixed" : "world",
      fixedLight: draft.lightMode === "fixed" ? draft.fixedLight.trim().slice(0, 300) : "",
    }), [], `“${name}”的区域文字已保存。已有场景和图片不变。`);
  };
  const saveStudioScene = (locationId: string, draft: StudioSceneDraft) => {
    const snapshot = buildEditedScenario();
    if (!snapshot || creatorAnyAiBusy || !draft.name.trim()) return;
    const location = snapshot.presetLocations?.find(item => item.id === locationId);
    if (!location) return;
    const result = updateCreatorLocation(snapshot, locationId, {
      name: draft.name, description: draft.description, imagePromptHint: draft.imagePromptHint,
      connectionCandidateRegionIds: location.connectionCandidateRegionIds || [],
      lightMode: draft.lightMode === "world" || draft.lightMode === "fixed" ? draft.lightMode : undefined,
      fixedLight: draft.lightMode === "fixed" ? draft.fixedLight : undefined,
    });
    commitCreatorLocationScenario(result.scenario, result.affectedLocationIds,
      `“${draft.name.trim()}”的场景文字已保存。已画的图不会自动重画。`);
  };
  // Legacy studio time-of-day selector removed (RULES T26 2026-12-10 rev): creators no longer pick a fixed world time.

  const studioRegionName = (id: string) => editMapRegions.find(region => region.id === id)?.name || "";
  // The 3D map works in each layer's own grid; the layout rules use cells shared by stacked layers.
  const studioAbsoluteCell = (scenario: Scenario, spaceId: string, cell: { x: number; y: number }) => {
    const offset = studioSpaceOffset(scenario, spaceId);
    return { x: cell.x + offset.x, y: cell.y + offset.y };
  };
  const studioUnreachable = React.useMemo(() => studioTopology.unreachable().map(studioRegionName),
    [studioTopology, editMapRegions]);

  // One synchronous layout change: build from the current editor, commit, report.
  // `from` lets a multi-step action (studioDraw) chain its own saves; the editor state captured
  // by this render is stale after the first save, so rebuilding from it would undo that save.
  const applyStudio = (change: (scenario: Scenario) => Scenario, message: string, from?: Scenario) => {
    const snapshot = from || buildEditedScenario();
    if (!snapshot || (creatorAnyAiBusy && !from)) return null;
    try {
      const saved = commitCreatorLocationScenario(change(snapshot), [], message);
      currentEditorSnapshotRef.current = saved;
      return saved;
    } catch (error) {
      setMapBlueprintError(error instanceof Error ? error.message : String(error));
      return null;
    }
  };
  // One text-model call; the result is applied to the snapshot taken before it.
  // The editor is locked while studioBusy is set, so no edit can happen in between.
  const runStudioAi = async (label: string, work: (snapshot: Scenario) => Promise<Scenario>, message: string) => {
    const snapshot = buildEditedScenario();
    if (!snapshot || creatorAnyAiBusy) return null;
    setStudioBusy(label);
    setMapBlueprintError("");
    setMapBlueprintMessage(`${label}…`);
    try {
      const next = await work(snapshot);
      if (latestViewingScenarioRef.current?.id !== snapshot.id) throw new Error("已切换到别的工程，本次结果未写入。");
      const saved = commitCreatorLocationScenario(next, [], message);
      currentEditorSnapshotRef.current = saved;
      await waitForLocalScenarioLibrarySave();
      return saved;
    } catch (error) {
      setMapBlueprintError(error instanceof Error ? error.message : String(error));
      setMapBlueprintMessage("");
      return null;
    } finally {
      setStudioBusy("");
    }
  };
  const addStudioRegion = (spaceId: string, cell: { x: number; y: number }, name: string, idea: string) => {
    const regionId = `studio_${Date.now().toString(36)}`;
    void runStudioAi(`正在生成“${name}”`, async snapshot => {
      const generated = await generateCreatorStudioRegion({
        scenario: snapshot, settings, mode: "generate", regionName: name, idea, currentIntro: "", spaceId,
      });
      return insertStudioGeneratedRegion(snapshot, { regionId, name, spaceId, cell, idea, generated });
    }, `“${name}”已生成：区域介绍、场景和区域里的路都写好了，可以点开改。还没和别的区域连接。`).then(saved => {
      if (saved?.mapRegions?.some(region => region.id === regionId)) studioSelectRegion(regionId);
    });
  };
  const regenerateStudioRegion = (regionId: string, draft: StudioRegionDraft) => {
    const region = editMapRegions.find(item => item.id === regionId);
    if (!region) return;
    const name = draft.name.trim() || region.name;
    const again = editPresetLocations.some(location => location.regionId === regionId);
    void runStudioAi(`正在${again ? "重新" : ""}生成“${name}”`, async snapshot => {
      const generated = await generateCreatorStudioRegion({
        scenario: snapshot, settings, mode: "generate", regionName: name, idea: draft.idea.trim(),
        currentIntro: draft.description.trim(), spaceId: regionSpaceId(region), excludeRegionId: regionId,
        currentScenes: (snapshot.presetLocations || []).filter(location => location.regionId === regionId),
      });
      // The player's explicit fixed light wins over the model's choice.
      const light: StudioGeneratedRegion = draft.lightMode === "fixed" && draft.fixedLight.trim()
        ? { ...generated, lightMode: "fixed", fixedLight: draft.fixedLight.trim() } : generated;
      const renamed = { ...snapshot, mapRegions: (snapshot.mapRegions || []).map(item => item.id === regionId ? { ...item, name } : item) };
      return setStudioRegionMeta(replaceStudioRegionContent(renamed, regionId, light), regionId, { idea: draft.idea.trim().slice(0, 2000) });
    }, again ? `“${name}”已重新生成，原来的场景换成了新的。` : `“${name}”已生成场景和区域里的路。`);
  };
  const relocateStudioRegion = (regionId: string) => {
    const region = editMapRegions.find(item => item.id === regionId);
    if (!region) return;
    const from = studioMeta[regionId]?.authoredSpaceName || "原来那一层";
    void runStudioAi(`正在按新位置改写“${region.name}”`, async snapshot => {
      const generated = await generateCreatorStudioRegion({
        scenario: snapshot, settings, mode: "relocate", regionName: region.name, idea: studioMeta[regionId]?.idea || "",
        currentIntro: region.description || "", spaceId: regionSpaceId(region), fromLayerName: from, excludeRegionId: regionId,
        currentScenes: (snapshot.presetLocations || []).filter(location => location.regionId === regionId),
      });
      return relocateStudioRegionContent(snapshot, regionId, generated);
    }, `“${region.name}”已按新位置改写，场景和路没变；作画说明在连接后重新写。`);
  };
  const linkStudioRegions = (regionIds: string[]) => {
    const snapshot = buildEditedScenario();
    if (!snapshot || creatorAnyAiBusy) return;
    const { plan, groups, blocked, full } = planStudioLinks(snapshot, regionIds);
    const notes = [
      groups.length > 1 ? `还有 ${groups.length} 块互相走不到（${groups.map(group => group.slice(0, 2).join("、")).join(" / ")}），要挨着或上下对齐才能连` : "",
      blocked.length ? blocked.slice(0, 2).map(item => `${item.left}—${item.right}：${item.reason}`).join("；") : "",
      full.length ? `这些区域的场景出入口已满：${full.slice(0, 3).join("、")}` : "",
    ].filter(Boolean).join("。");
    const linked = plan.length ? applyStudio(scenario => applyStudioLinks(scenario, plan),
      `连好了 ${plan.length} 条：${plan.map(item => `${studioRegionName(item.leftRegionId)}—${studioRegionName(item.rightRegionId)}`).join("、")}。${notes}`) : snapshot;
    if (!linked) return;
    if (!plan.length) setMapBlueprintMessage(notes || "选中的区域已经都连好了。");
    // RULES G27 C: only linked regions get painting briefs, because a brief needs to know its doors.
    const linkedNow = studioLinkedRegionIds(linked);
    const targets = new Set(regionIds.filter(id => linkedNow.has(id)));
    if (![...targets].some(id => (linked.presetLocations || []).some(location => location.regionId === id && !isLocationVisualBriefReady(location)))) return;
    setStudioBusy("正在写作画说明");
    void completeCreatorVisualBriefs(linked, targets).catch(error => {
      setMapBlueprintError(`连接已保存，作画说明没写完：${error instanceof Error ? error.message : String(error)}`);
    }).finally(() => setStudioBusy(""));
  };
  const addStudioLayer = (input: StudioAddLayerInput) => {
    const anchor = editMapRegions.find(region => region.id === input.anchorRegionId);
    if (!anchor) return;
    void runStudioAi(`正在目标层生成“${input.regionName}”`, async snapshot => {
      const vertical = input.kind === "upper" || input.kind === "underground";
      const spaces = worldLayers(snapshot.mapSpaces || [], interviewPlan(snapshot.creativeBrief?.creatorInterview));
      const parent = spaces.find(s => s.id === regionSpaceId(anchor));
      const layer = (parent?.layer ?? 0) + (input.kind === "upper" ? 1 : input.kind === "underground" ? -1 : 0);
      const existing = vertical && spaces.find(s => s.kind !== "interior" && s.layer === layer);
      const added = existing ? {scenario: snapshot, spaceId: existing.id} : addStudioSpace(snapshot, {
        name: input.name || (vertical ? layerNumber(layer) : input.regionName), kind: input.kind, parentSpaceId: regionSpaceId(anchor),
      });
      const cell = vertical ? studioRegionCell(added.scenario, anchor) : { x: 0, y: 0 };
      if (added.scenario.mapRegions?.some(region => regionSpaceId(region) === added.spaceId && (() => {
        const at = studioRegionCell(added.scenario, region); return at.x === cell.x && at.y === cell.y;
      })())) throw new Error("这一层的对应位置已有区域，请在地图上选择空格。");
      const generated = await generateCreatorStudioRegion({
        scenario: added.scenario, settings, mode: "generate", suggestLayerName: vertical && !existing && !input.name.trim(), regionName: input.regionName, idea: input.idea, currentIntro: "", spaceId: added.spaceId,
      });
      const regionId = `studio_${Date.now().toString(36)}`;
      const inserted = insertStudioGeneratedRegion(added.scenario, {
        regionId, name: input.regionName, spaceId: added.spaceId, cell, idea: input.idea, generated,
      });
      const layerName = vertical ? input.name.trim() || generated.suggestedLayerName || "" : parent?.layerName || "";
      const mapSpaces = existing ? inserted.mapSpaces : inserted.mapSpaces?.map(s => s.id === added.spaceId
        ? { ...s, layer, layerName, name: vertical ? layerName || layerNumber(layer) : s.name } : s);
      return { ...inserted, mapSpaces, mapRegions: (inserted.mapRegions || []).map(region => region.id === regionId ? { ...region, parentRegionId: anchor.id } : region) };
    }, `“${input.regionName}”已放入目标层。连接它和“${anchor.name}”即可通行。`);
  };
  // What 「画」 will do before the image model runs, so nothing is a silent precondition.
  const studioDrawHint = (regionIds: string[]) => {
    const ids = new Set(regionIds);
    if (!ids.size) return "";
    const unlinked = editMapRegions.length > 1 ? regionIds.filter(id => !studioLinkedIds.has(id)).length : 0;
    const missing = editPresetLocations.filter(location => ids.has(location.regionId || "") && !isLocationVisualBriefReady(location)).length;
    const steps = [unlinked && `先把 ${unlinked} 个没连接的区域和旁边的区域连上`,
      missing && `再写 ${missing} 个场景的作画说明（文字模型）`].filter(Boolean);
    return steps.length ? `画之前会自动：${steps.join("，")}。` : "";
  };
  // 「画」: link the ticked regions to their neighbors, write missing briefs, then draw.
  const studioDraw = async (regionIds: string[], base?: Scenario) => {
    if (!regionIds.length || creatorAnyAiBusy) return;
    let snapshot = base || buildEditedScenario();
    if (!snapshot) return;
    // RULES G54: every ticked region must be reachable ring by ring from what is drawn.
    const unreachable = studioUnreachableSelection(snapshot, studioDrawnRegionIds, regionIds, studioStartRegionId);
    if (unreachable.length) {
      setMapBlueprintError(`${unreachable.map(studioRegionName).join("、")}还够不着：要先画和它们挨着的区域，世界从已画好的地方一圈圈往外长。`);
      return;
    }
    const ids = new Set(regionIds);
    const linkedBefore = studioLinkedRegionIds(snapshot);
    const unlinked = (snapshot.mapRegions || []).length > 1 ? regionIds.filter(id => !linkedBefore.has(id)) : [];
    // Neighbors whose doors change with a new link need their briefs rewritten too.
    const doorChanged = new Set<string>();
    if (unlinked.length) {
      const { plan } = planStudioLinks(snapshot, (snapshot.mapRegions || []).map(region => region.id));
      const touching = plan.filter(item => unlinked.includes(item.leftRegionId) || unlinked.includes(item.rightRegionId));
      touching.forEach(item => { doorChanged.add(item.leftRegionId); doorChanged.add(item.rightRegionId); });
      const linked = touching.length ? applyStudio(scenario => applyStudioLinks(scenario, touching),
        `画之前先连好了 ${touching.length} 条：${touching.map(item => `${studioRegionName(item.leftRegionId)}—${studioRegionName(item.rightRegionId)}`).join("、")}。`, snapshot) : snapshot;
      if (!linked) return;
      snapshot = linked;
      const linkedAfter = studioLinkedRegionIds(snapshot);
      const stillAlone = unlinked.filter(id => !linkedAfter.has(id));
      if (stillAlone.length) {
        setMapBlueprintError(`${stillAlone.map(studioRegionName).join("、")}旁边没有能连的区域（同层要挨着，跨层要正上下方），先在搭建里把它挪到别的区域旁边。`);
        return;
      }
    }
    // Briefs for the ticked regions, plus neighbors whose doors just changed.
    const briefTargets = new Set((snapshot.presetLocations || []).filter(location => !isLocationVisualBriefReady(location)
      && (ids.has(location.regionId || "") || doorChanged.has(location.regionId || ""))).map(location => location.regionId || ""));
    // RULES T22: a region being drawn with no light answer yet gets one before its briefs are written.
    // Only block before drawing when briefs actually still need to be written; if briefs are already ready, skip the serial wait.
    const unlit = (snapshot.mapRegions || []).filter(region => ids.has(region.id)
      && !studioState(snapshot!).regionMeta?.[region.id]?.lightMode).map(region => region.id);
    if (unlit.length && briefTargets.size > 0) {
      setStudioBusy("正在判断各区域的光");
      try {
        const lighting = await decideCreatorRegionLighting({ settings, scenario: snapshot, regionIds: unlit });
        const lit = applyStudio(scenario => lighting.reduce((next, item) => setStudioRegionMeta(next, item.id,
          { lightMode: item.lightMode, fixedLight: item.fixedLight }), scenario),
          `已判断 ${lighting.length} 个区域的光：${lighting.filter(item => item.lightMode === "fixed").length} 个不跟世界时间。`, snapshot);
        if (!lit) { setMapBlueprintError("区域的光没保存下来，还没开始画。"); return; }
        snapshot = lit;
      } catch (error) {
        setMapBlueprintError(`区域的光没判断出来，还没开始画：${error instanceof Error ? error.message : String(error)}`);
        return;
      } finally {
        setStudioBusy("");
      }
    }
    if (briefTargets.size) {
      setStudioBusy("正在写作画说明");
      try {
        const done = await completeCreatorVisualBriefs(snapshot, briefTargets);
        if (!done) return;
      } catch (error) {
        setMapBlueprintError(`作画说明没写完，还没开始画：${error instanceof Error ? error.message : String(error)}`);
        return;
      } finally {
        setStudioBusy("");
      }
      snapshot = currentEditorSnapshotRef.current || snapshot;
    }
    await generateCreatorScenesAndMaps(regionIds, snapshot, false, true);
  };
  // The auto-draw after step 1 (RULES G62) runs in an effect declared above this function.
  studioDrawRef.current = studioDraw;
  // RULES G54: the white world grows from what is drawn, like placing blocks.
  const studioDrawnRegionIds = new Set([...creatorIllustratedRegionIds,
    ...studioScenes.filter(scene => scene.imageUrl).map(scene => scene.regionId)]);
  const studioStartRegionId = editPresetLocations.find(location => location.name === editStartingLocation)?.regionId
    || editMapRegions[0]?.id || "";
  const studioDrawableIds = studioTopology.drawable(studioDrawnRegionIds, studioStartRegionId);
  const studioBuild = {
    drawableRegionIds: studioDrawableIds,
    linkedRegionIds: studioLinkedIds,
    warningRegionIds: new Set(studioRegions.filter(region => region.warning).map(region => region.id)),
    stowed: studioStowed, unreachableNames: studioUnreachable,
    regionCount: editMapRegions.length, regionIds: editMapRegions.map(region => region.id),
    onPlace: (regionId: string, spaceId: string, cell: { x: number; y: number }) => {
      applyStudio(scenario => placeStudioRegion(scenario, regionId, spaceId, studioAbsoluteCell(scenario, spaceId, cell)),
        `“${studioStowed.find(item => item.regionId === regionId)?.name || "区域"}”放回地图了。`); },
    onMove: (regionId: string, spaceId: string, cell: { x: number; y: number }) => {
      applyStudio(scenario => moveStudioRegion(scenario, regionId, spaceId, studioAbsoluteCell(scenario, spaceId, cell)),
        `“${studioRegionName(regionId)}”换了位置。原来在那一格的没连接区域会进格子栏。`); },
    onStow: (regionId: string) => { if (applyStudio(scenario => stowStudioRegion(scenario, regionId),
      `“${studioRegionName(regionId)}”收进格子栏了，暂时不在世界里。`)) studioSelectRegion(""); },
    onAddRegion: (spaceId: string, cell: { x: number; y: number }, name: string, idea: string) => {
      const snapshot = buildEditedScenario();
      if (snapshot) addStudioRegion(spaceId, studioAbsoluteCell(snapshot, spaceId, cell), name, idea);
    },
    onAddLayer: addStudioLayer,
    onLink: linkStudioRegions,
    onError: (message: string) => setMapBlueprintError(message),
    // RULES G28 (2026-11-05): the "+" right above / below a region. Taken cells get no "+".
    verticalSlots: (regionId: string) => {
      const name = studioRegionName(regionId);
      return (["up", "down"] as const).flatMap(direction => {
        const target = studioVerticalTarget(studioLayoutScenario, regionId, direction);
        const where = direction === "up" ? "上" : "下";
        if (!target || target.kind === "taken") return [];
        if (target.kind === "new-layer") {
          return [{ direction, label: `+ ${where}一层`, title: `在“${name}”正${where}方新加一层，它的第一个区域就是上下层之间的入口` }];
        }
        const offset = studioSpaceOffset(studioLayoutScenario, target.spaceId);
        return [{ direction, label: `+ ${target.spaceName}`, title: `在“${target.spaceName}”这一层、“${name}”正${where}方加一个区域`,
          spaceId: target.spaceId, cell: { x: target.cell.x - offset.x, y: target.cell.y - offset.y } }];
      });
    },
  };
  const studioRegionActions = (regionId: string) => ({
    generating: Boolean(studioBusy) && studioBusy.includes(studioRegionName(regionId)),
    onDraw: () => { void studioDraw([regionId]); },
    // Redraw a drawn region from scratch: briefs are rewritten with the current rules
    // (no old sentence carried over), every scene and the map tile are marked pending,
    // then the normal draw runs; pending images keep showing until the new ones land.
    onRedrawAll: () => {
      const name = studioRegionName(regionId);
      const ids = editPresetLocations.filter(location => location.regionId === regionId).map(location => location.id);
      if (!ids.length || !window.confirm(`全部重画“${name}”？会重写 ${ids.length} 条作画说明，再画 ${ids.length} 张场景全景和 1 张地图块。`)) return;
      const cleared = applyStudio(scenario => markCreatorVisualsPending({
        ...scenario,
        presetLocations: (scenario.presetLocations || []).map(location => ids.includes(location.id)
          ? { ...location, imagePromptHint: "", previousImagePromptHint: undefined }
          : location),
      }, ids, [regionId]), `“${name}”的作画说明已清空，开始按现在的规则重写并重画。`);
      if (cleared) void studioDraw([regionId], cleared);
    },
    drawHint: studioDrawHint([regionId]),
    canDraw: studioDrawnRegionIds.has(regionId) || studioDrawableIds.has(regionId),
    blockedHint: (() => {
      const region = editMapRegions.find(item => item.id === regionId);
      const cell = region && studioTopology.cellOf(region);
      const neighbors = region && cell ? editMapRegions.filter(other => other.id !== regionId
        && regionSpaceId(other) === regionSpaceId(region)
        && Math.abs(studioTopology.cellOf(other).x - cell.x) + Math.abs(studioTopology.cellOf(other).y - cell.y) === 1)
        .map(other => other.name) : [];
      return neighbors.length
        ? `先画和它挨着的区域（${neighbors.join("、")}），画好一块，这里就能画了。`
        : "这一层还没有画好的区域，先画和别的层连着的那一块。";
    })(),
    onRegenerate: (draft: StudioRegionDraft) => regenerateStudioRegion(regionId, draft),
    onRelocate: () => relocateStudioRegion(regionId),
    onStow: () => studioBuild.onStow(regionId),
    onUnlink: () => {
      if (!window.confirm(`解除“${studioRegionName(regionId)}”和别的区域的连接？两边的门会去掉，相关场景的作画说明要重写，已画的图会标成需要重画。`)) return;
      applyStudio(scenario => unlinkStudioRegion(scenario, regionId), `“${studioRegionName(regionId)}”已解除连接，可以移动、收起或重新生成了。`);
    },
  });

  return <ScreenView>{() => (
    <>
    {artStyleDialogOpen && <CreatorArtStyleDialog onClose={() => { saveScenarioSnapshot(); setArtStyleDialogOpen(false); }}>{artStylePanel}</CreatorArtStyleDialog>}
    <AnimatePresence>
      {viewingScenario && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={`wg-game-modal-overlay fixed inset-0 z-50 ${
            creatorMode
              ? "bg-[#07080a]"
              : "flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
          }`}
        >
          <div
            className={`wg-game-modal-panel flex w-full flex-col overflow-hidden ${
              creatorMode
                ? "h-[100dvh] max-w-none border-0 bg-[#07080a] shadow-none"
                : "wg-home-v2__detail h-[min(900px,94dvh)] max-w-5xl rounded-lg border border-white/12 bg-[#101116] shadow-2xl"
            }`}
          >
              {!isStudioCanvasActive && <header data-testid="creator-topbar" className={`flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#0b0d11] px-3 sm:px-4 ${creatorMode ? "h-12" : "py-4"}`}>
                <div className="min-w-0">
                  <h2 aria-label={creatorMode ? "创作者模式" : undefined} className={`flex min-w-0 items-center gap-2 font-semibold ${creatorMode ? "text-sm text-white/85" : "font-serif text-xl text-border-gold"}`}>
                    <BookOpen className="h-4 w-4 shrink-0 text-border-gold" />
                    <span className="truncate">
                      {creatorInterviewActive ? "新建世界" : editTitle || (creatorMode ? "未命名世界" : "世界卡")}
                    </span>
                    {creatorMode && !creatorInterviewActive && <span className="hidden shrink-0 border-l border-white/15 pl-3 text-[11px] font-normal text-white/35 sm:inline">创作者模式</span>}
                  </h2>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {creatorMode && !creatorInterviewActive && !creatorLegacyUi && selectedCreatorSectionId === "guide" && studioRegions.length > 0 &&
                    <RegionAtlas key={viewingScenario.id} regions={studioRegions} scenes={studioScenes} tiles={creatorIllustratedMaps}
                      selectedId={creatorResultRegionId} waiting={studioWaitingConnectors} onEnter={startCreatorScenePreview} />}
                  {creatorMode && creatorLegacyUi && (editMapRegions.length > 0 || creatorInterviewActive) && selectedCreatorSectionId === "guide" && (
                    <button type="button" data-testid="creator-back-to-studio"
                      onClick={() => { setCreatorLegacyUi(false); setCreatorDetailedMode(false); }}
                      className="flex h-8 items-center rounded border border-border-gold/40 px-2 text-xs text-border-gold">新版创作</button>
                  )}
                  {creatorMode && !creatorLegacyUi && creatorInterviewActive && !editMapRegions.length && (
                    <button type="button" data-testid="creator-interview-legacy" onClick={() => setCreatorLegacyUi(true)}
                      className="flex h-8 items-center px-2 text-[11px] text-white/40 hover:text-white/70">旧版</button>
                  )}
                  {creatorMode && !creatorInterviewActive && !viewingScenario.creativeBrief?.worldReport && selectedCreatorSectionId === "guide" && (!creatorDetailedMode || creatorGuideStep !== 5)
                    && (creatorLegacyUi || creatorDetailedMode || !editMapRegions.length) && (
                    <button type="button" onClick={() => setCreatorChatOpen(open => !open)}
                      aria-label="创作对话" aria-expanded={creatorChatOpen} aria-controls="creator-assistant"
                      title={creatorChatOpen ? "收起创作对话" : "展开创作对话"}
                      className={`flex h-8 items-center gap-1.5 rounded px-2 text-xs ${creatorChatOpen ? "bg-border-gold/12 text-border-gold" : "text-white/60 hover:bg-white/8"}`}>
                      <MessageSquareText size={16} /><span className="hidden sm:inline">对话</span>
                    </button>
                  )}
                  {creatorMode && !creatorInterviewActive && !viewingScenario.creativeBrief?.worldReport && <button type="button" onClick={() => setCreatorToolsOpen(true)} disabled={creatorAnyAiBusy}
                    title="工程与工具" aria-label="工程与工具" className="flex h-8 w-8 items-center justify-center rounded text-white/60 hover:bg-white/8 disabled:opacity-40">
                    <MoreHorizontal size={18} />
                  </button>}
                  {(!creatorMode || selectedCreatorSectionId !== "guide") && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!creatorMode) {
                        setCreatorMode(true);
                        return;
                      }
                      if (selectedCreatorSectionId === "guide") {
                        setCreatorChatOpen(false);
                        setSelectedCreatorSectionId("basic");
                        return;
                      }
                      setSelectedCreatorSectionId("guide");
                    }}
                    className="wg-command-button inline-flex h-8 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-medium text-white/65 transition hover:border-border-gold/35 hover:text-border-gold"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {!creatorMode
                      ? "创作者模式"
                      : selectedCreatorSectionId === "guide"
                        ? "高级编辑"
                        : "返回创作向导"}
                  </button>
                  )}
                  <button
                    onClick={requestCloseCreator}
                    className="wg-modal-close flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-white/50 hover:border-white/25 hover:text-white"
                    title="关闭"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </header>}

              {!creatorMode ? (
                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
                  <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
                    <div className="overflow-hidden rounded-xl border border-white/10 bg-black/22">
                      <div className="relative min-h-[320px]">
                        {editImage ? (
                          <img
                            src={editImage}
                            alt={editTitle}
                            className="absolute inset-0 h-full w-full object-cover opacity-85"
                          />
                        ) : (
                          <div className="absolute inset-0 bg-gradient-to-br from-white/[0.04] via-black/35 to-border-gold/[0.10]" />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                        <div className="relative z-10 flex min-h-[320px] flex-col justify-end p-6">
                          <div className="mb-3 flex flex-wrap gap-2">
                            {viewingScenario?.isBuiltin && (
                              <span className="rounded border border-border-gold/25 bg-black/45 px-2 py-1 text-[10px] text-border-gold">
                                内置世界卡
                              </span>
                            )}
                            <span
                              className={`rounded border px-2 py-1 text-[10px] ${
                                hasRecommendedOpening
                                  ? "border-emerald-300/30 bg-emerald-400/12 text-emerald-100/88"
                                  : "border-amber-300/28 bg-amber-400/12 text-amber-100/86"
                              }`}
                            >
                              {hasRecommendedOpening
                                ? `已生成作者推荐开局：${openingScenes.length} 个`
                                : "未生成作者推荐开局"}
                            </span>
                            <span className="rounded border border-white/12 bg-black/38 px-2 py-1 text-[10px] text-white/58">
                              {effectiveScenario?.presetLocations?.length || 0} 个地图地点
                            </span>
                          </div>
                          <h3 className="font-serif text-3xl font-semibold text-border-gold drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
                            {editTitle || "未命名世界卡"}
                          </h3>
                          {editDesc && (
                            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/74">
                              {editDesc}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div
                        className={`rounded-xl border p-4 ${
                          hasRecommendedOpening
                            ? "border-emerald-300/20 bg-emerald-400/[0.07]"
                            : "border-amber-300/24 bg-amber-400/[0.08]"
                        }`}
                      >
                        <div
                          className={`flex items-center gap-2 text-sm font-semibold ${
                            hasRecommendedOpening ? "text-emerald-100" : "text-amber-100"
                          }`}
                        >
                          <DoorOpen className="h-4 w-4" />
                          进入方式
                        </div>
                        <div
                          className={`mt-3 rounded-lg border px-3 py-2 text-xs font-semibold ${
                            hasRecommendedOpening
                              ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-100"
                              : "border-amber-300/28 bg-amber-400/10 text-amber-100"
                          }`}
                        >
                          {hasRecommendedOpening
                            ? "已生成作者推荐开局"
                            : "未生成作者推荐开局"}
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-white/54">
                          {recommendedOpening
                            ? `作者推荐开局已准备 ${recommendedSceneCount} 个场景、${recommendedHotspotCount} 个热点，点击后直接进入作者准备好的第一幕。`
                            : "这张卡还没有作者推荐开局。可以先设计第一幕舞台，也可以让 AI 直接生成一个全新第一幕。"}
                        </p>
                        {!recommendedOpening && (
                          <button
                            type="button"
                            onClick={jumpToOpeningStageDesigner}
                            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-amber-300/30 bg-amber-300/12 px-4 py-3 text-sm font-semibold text-amber-100 transition hover:border-amber-200/55 hover:bg-amber-300/18"
                          >
                            <Pencil className="h-4 w-4" />
                            设计作者推荐开局
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={recommendedOpening ? startRecommendedOpening : startGeneratedOpening}
                          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-border-gold px-4 py-3 font-bold text-black shadow-[0_4px_20px_rgba(234,179,8,0.22)] transition hover:bg-yellow-500"
                        >
                          <DoorOpen className="h-4 w-4" />
                          {recommendedOpening ? "进入作者推荐开局" : "AI 生成全新开局"}
                        </button>
                        {recommendedOpening && (
                          <button
                            type="button"
                            onClick={startGeneratedOpening}
                            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-medium text-white/62 transition hover:border-border-gold/25 hover:text-border-gold"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            AI 生成全新开局
                          </button>
                        )}
                      </div>

                      <div className="rounded-xl border border-white/10 bg-black/22 p-4">
                        <div className="mb-3 text-xs font-semibold text-white/72">
                          这张卡会让玩家扮演
                        </div>
                        <div className="space-y-3">
                          <div className="flex gap-3">
                            <User className="mt-0.5 h-4 w-4 shrink-0 text-border-gold/80" />
                            <p className="text-xs leading-relaxed text-white/62">
                              {editPlayerIdentity || "未填写玩家身份。"}
                            </p>
                          </div>
                          <div className="flex gap-3">
                            <Target className="mt-0.5 h-4 w-4 shrink-0 text-border-gold/80" />
                            <p className="text-xs leading-relaxed text-white/62">
                              {editMainObjective || "未填写主目标。"}
                            </p>
                          </div>
                          <div className="flex gap-3">
                            <Map className="mt-0.5 h-4 w-4 shrink-0 text-border-gold/80" />
                            <p className="text-xs leading-relaxed text-white/62">
                              开局地点：{editStartingLocation || "未设置"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {openingScenes.length > 1 && (
                    <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                      <div className="mb-3 text-sm font-semibold text-white/76">
                        其他开局
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {openingScenes.slice(1).map((openingScene) => (
                          <button
                            key={openingScene.id}
                            type="button"
                            onClick={() => startPresetOpening(openingScene.id)}
                            className="group flex min-h-[72px] items-start gap-3 rounded-lg border border-white/10 bg-white/[0.035] p-3 text-left transition hover:border-border-gold/35 hover:bg-border-gold/10"
                          >
                            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border-gold/25 bg-border-gold/12 text-border-gold">
                              <DoorOpen className="h-4 w-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-white group-hover:text-border-gold">
                                {openingScene.title}
                              </span>
                              {openingScene.description && (
                                <span className="mt-1 block max-h-[2.8em] overflow-hidden text-xs leading-relaxed text-white/48">
                                  {openingScene.description}
                                </span>
                              )}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className={`grid min-h-0 flex-1 grid-cols-1 ${selectedCreatorSectionId === "guide" ? "" : "md:grid-cols-[220px_minmax(0,1fr)]"}`}>
                  {selectedCreatorSectionId !== "guide" && (
                    <EditorNavigation
                      selectedCreatorSectionId={selectedCreatorSectionId}
                      selectCreatorSection={selectCreatorSection}
                      hasPlan={Boolean(editCreativePlanText.trim())}
                      hasTitle={Boolean(editTitle.trim())}
                      hasPrompt={Boolean(editPrompt.trim())}
                      openings={openingScenes.length}
                      references={editStyleReferenceImages.length}
                      profiles={editCharacterProfiles.length}
                      locations={editPresetLocations.length}
                      statusItems={editStatusPanel.enabled ? editStatusPanel.items.length : null}
                    />
                  )}

                  <main
                    className={`min-h-0 min-w-0 ${
                      selectedCreatorSectionId === "guide" ? "overflow-hidden" : "overflow-y-auto px-4 py-5 sm:px-6 sm:py-6"
                    }`}
                  >
                    <div className={`mx-auto ${selectedCreatorSectionId === "guide" ? "flex h-full min-h-0 flex-col" : "max-w-5xl"}`}>
                      {selectedCreatorSectionId !== "guide" && <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 pb-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            {React.createElement(selectedCreatorSection.icon, { className: "h-5 w-5 text-border-gold" })}
                            <h3 className="text-lg font-semibold text-white">{selectedCreatorSection.title}</h3>
                          </div>
                          <p className="mt-2 text-sm leading-6 text-white/56">{selectedCreatorSection.description}</p>
                        </div>
                      </div>}

                {selectedCreatorSectionId === "guide" && (
                <>
                  {deepAgent.canRecover && <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-amber-300/20 bg-amber-300/5 px-5 py-3 text-sm text-white/75">
                    <span>后台成果尚未同步。可以先保留当前工程副本，再载入已经生成的内容。</span>
                    <button type="button" disabled={deepAgent.busy} className="rounded-lg border border-amber-200/40 px-3 py-2 text-amber-100 disabled:opacity-50"
                      onClick={() => void deepAgent.recover(async current => {
                        const backup = { ...structuredClone(current), id: `custom_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
                          title: `${current.title} · 恢复前副本` };
                        const next = [backup, ...latestScenariosRef.current];
                        latestScenariosRef.current = next;
                        setScenarios(next);
                        saveScenarios(next, backup.id);
                        await waitForLocalScenarioLibrarySave();
                      })}>保留副本并载入后台成果</button>
                  </div>}
                  {viewingScenario.creativeBrief?.creatorInterview
                    && viewingScenario.creativeBrief.creatorInterview.phase !== "submitted"
                    && !editMapRegions.length ? <div key={viewingScenario.id} className="h-full min-h-0"><CreatorInterview
                      ref={creatorInterviewRef} scenario={viewingScenario} settings={settings}
                      layout={creatorLegacyUi ? "classic" : "studio"}
                      onSave={saveInterview} onConfirm={confirmInterview} onRecover={recoverInterview}
                      onBuildStart={prefetchInterviewOverview}
                      recoveryNotice={interviewRecovery?.id === viewingScenario.id ? (interviewRecovery.copied ? "已另存当前草稿，另一份修改也保留着。" : "草稿已保存，可以继续构思。") : undefined}
                      resumeAfterRecovery={interviewRecovery?.id === viewingScenario.id && interviewRecovery.resume}
                      onRecoveryResumed={() => setInterviewRecovery(current => current ? { ...current, resume: false } : null)}
                    /></div> : viewingScenario.creativeBrief?.worldReport ? <WorldReportWorkspace
                    projectId={viewingScenario.id}
                    report={viewingScenario.creativeBrief.worldReport}
                    busy={creatorAnyAiBusy}
                    progress={reportProgress || creatorResultStatus}
                    error={reportError || viewingScenario.creativeBrief.worldReport.error || creatorWizardError}
                    playable={viewingScenario.creativeBrief.worldReport.status === "complete" && creatorWorldReady}
                    textReady={Boolean(viewingScenario.creativeBrief.worldReport.textPlanReady)}
                    onInput={updateReportInput}
                    onGenerate={(wish, image, revision) => void generateReport(wish, image, revision)}
                    map={creatorResultMap}
                    onConfirm={() => void confirmAndBuildReport()}
                    onEnter={startRecommendedOpening}
                  /> : !creatorDetailedMode && !creatorLegacyUi && (editMapRegions.length || studioStowed.length) ? <div key={viewingScenario.id} className="flex min-h-0 flex-1">
                  <StudioSelection selection={studioSelection}>{({ regionId, sceneId }) => <CreatorStudio
                    title={editTitle}
                    onOpenSettings={onOpenSettings}
                    // A dropped text call left the world unwritten: resume it, then draw everything as usual.
                    onRetryText={creatorTextWorldReady ? undefined : () => {
                      setCreativePlanError(""); setCreatorBuildError("");
                      if (viewingScenario?.id) setPendingStartDraw(viewingScenario.id);
                      void generateOriginalTextWorld();
                    }}
                    styles={[
                      { label: "场景画风", prompt: editImagePrompt, image: editStyleReferenceImages[0] || studioScenes.find(s => s.imageUrl)?.imageUrl, onOpen: () => openArtStyleEditor("scene") },
                      { label: "地图画风", prompt: editIllustratedMapArtGuide, emptyText: "跟随场景画风",
                        image: editIllustratedMapArtReferenceImage || creatorIllustratedMaps.find(m => m.imageUrl)?.imageUrl || undefined, onOpen: () => openArtStyleEditor("map") },
                      { label: "人物画风", prompt: editCharacterArtGuide,
                        image: (editCharacterArtStyleReferences[0] ? getCharacterReferenceDisplayImage(editCharacterArtStyleReferences[0]) : undefined) || creatorResultCharacters.find(c => c.imageUrl)?.imageUrl,
                        onOpen: () => openArtStyleEditor("character") },
                    ]}
                    renderMap={studio => renderStudioMap(studio, sceneId)}
                    layerName={spaceId => { const space = reportMapSpaces.find(s => s.id === spaceId); return space ? spaceLabel(space) : layerNumber(0); }}
                    regions={studioRegions}
                    scenes={studioScenes}
                    characters={creatorResultCharacters.map(character => {
                      const matchedProfile = editCharacterProfiles.find(p => p.id === character.id);
                      return {
                        id: character.id,
                        name: character.name,
                        role: character.role,
                        imageUrl: character.imageUrl,
                        locationNames: character.locationNames || [],
                        designConfirmed: character.confirmed,
                      };
                    })}
                    getCharacterBatch={getStudioCharacterBatch}
                    openingControls={studioOpeningControls}
                    overview={editCreativePlanText}
                    selectedRegionId={regionId}
                    selectedSceneId={sceneId}
                    onSelectRegion={studioSelectRegion}
                    onSelectScene={studioSelectScene}
                    onEnterScene={(sceneId) => {
                      // Same path as the old creator's 「进入空场景检查」: the real game view with its entrances.
                      const location = editPresetLocations.find(item => item.id === sceneId);
                      if (location?.regionId) startCreatorScenePreview(location.regionId, location.id);
                    }}
                    onSaveRegion={saveStudioRegion}
                    onSaveScene={saveStudioScene}
                    onEditCharacter={id => { if (id !== "__new__") setCreatorChatFocus({ selectedCharacterId: id }); setCharacterComposerTargetId(id); }}
                    drawTool={{
                      selectedRegionIds,
                      onSelectionChange: setSelectedRegionIds,
                      // 2026-11-05 (owner agreed): any region with scenes can be ticked; drawing
                      // links it to its neighbors and writes missing briefs first (RULES G27 B/C revised).
                      readyRegionIds: new Set(editMapRegions.filter(region => editPresetLocations.some(location => location.regionId === region.id)).map(region => region.id)),
                      generating: isGeneratingOpeningWorldPackage || isGeneratingSelectedRegions || Boolean(studioBusy),
                      label: selectedCreatorSceneBatch?.mode === "redraw" ? "重新画所选区域" : "画所选区域",
                      hint: studioDrawHint(Array.from(selectedRegionIds)) || selectedCreatorSceneBatch?.description,
                      onGenerate: () => { void studioDraw(Array.from(selectedRegionIds)); },
                    }}
                    status={[creatorResultStatus, studioMapsMessage, projectFile.message].filter(Boolean).join(" · ")}
                    readyScene={
                      studioReadyPreviewScene?.scenarioId === viewingScenario.id
                        ? studioReadyPreviewScene
                        : null
                    }
                    error={creatorWorkspaceError || projectFile.error || ""}
                    busy={creatorAnyAiBusy}
                    onUndo={creatorEditUndo ? undoCreatorWorldEdit : undefined}
                    onLegacy={() => setCreatorLegacyUi(true)}
                    build={studioBuild}
                    regionActions={studioRegionActions}
                    topbarRight={<>
                      {studioScenes.some(scene => Boolean(scene.imageUrl)) && (
                        <button
                          type="button"
                          onPointerEnter={preloadGameScreen}
                          onFocus={preloadGameScreen}
                          onClick={startPlayModeFromStudio}
                          disabled={creatorAnyAiBusy}
                          data-testid="studio-start-play"
                          title="直接进入正式游玩模式（无需先点预览）"
                          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border-gold/55 bg-border-gold/18 px-2.5 text-xs font-semibold text-border-gold transition hover:bg-border-gold/28 disabled:opacity-40"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>开始游玩</span>
                        </button>
                      )}
                      {studioRegions.length > 0 && (
                        <RegionAtlas
                          key={viewingScenario.id}
                          regions={studioRegions}
                          scenes={studioScenes}
                          tiles={creatorIllustratedMaps}
                          selectedId={regionId}
                          waiting={studioWaitingConnectors}
                          onEnter={startCreatorScenePreview}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => { void saveProject(); }}
                        disabled={!projectFile.ready || projectFile.busy}
                        data-testid="studio-save-project"
                        title={
                          `${projectFile.file?.handle.name || "未命名工程文件"} · ` +
                          (!projectFile.ready ? "正在读取文件关联"
                            : projectFile.busy ? "正在保存工程"
                            : projectFile.dirty ? (projectFile.file ? "有未保存的修改" : "尚未保存为工程文件")
                            : "已保存到工程文件")
                        }
                        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-white/10 bg-[#11141a] px-2.5 text-xs text-white/75 transition hover:border-border-gold/45 hover:text-border-gold disabled:opacity-40"
                      >
                        <Save className="h-3.5 w-3.5 text-border-gold/85" />
                        <span className="hidden md:inline">{projectFile.busy ? "保存中" : projectFile.supported ? "保存" : "下载"}</span>
                        {projectFile.ready && projectFile.dirty && !projectFile.busy && Boolean(projectFile.file) && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-label="有未保存修改" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreatorToolsOpen(true)}
                        disabled={creatorAnyAiBusy}
                        title="工程与工具（含高级编辑、另存为、导出等）"
                        aria-label="工程与工具"
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[#11141a] text-white/60 transition hover:border-white/25 hover:text-white disabled:opacity-40"
                      >
                        <MoreHorizontal size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={requestCloseCreator}
                        className="wg-modal-close flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[#11141a] text-white/55 transition hover:border-white/25 hover:text-white"
                        title="关闭"
                        aria-label="关闭"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </>}
                    chat={<CreatorAssistantPanel
                      activeStep={creatorGuideStep} session={creatorSession}
                      draftStore={creatorChatDraft}
                      onSend={() => void handleCreatorChatSend()}
                      images={creatorChatImages} onAddImages={files => void addCreatorChatImages(files)}
                      onRemoveImage={id => setCreatorChatImages(current => current.filter(image => image.id !== id))}
                      onAction={() => void handleCreatorScopedAction()} actionLabel={creatorActionLabels[creatorGuideStep]}
                      showAction={false}
                      webSearchEnabled={creatorWebSearchEnabled} onWebSearchChange={setCreatorWebSearchEnabled}
                      busy={creatorAnyAiBusy} error={creatorChatError} contextStatus={creatorContextStatus}
                      progressText={isGeneratingCharacterTextStage ? characterGenerationMessage : creatorEditStatus}
                      earlierMessages={(viewingScenario.creativeBrief?.creatorInterview as { messages?: Array<{ id: string; role: "user" | "assistant"; content: string }> } | undefined)?.messages || []}
                      mobileOpen
                    />}
                  />}</StudioSelection></div> : !creatorDetailedMode ? <div className={`grid min-h-0 flex-1 grid-cols-1 ${creatorChatOpen ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
                  <div key={viewingScenario.id} className={`min-h-0 min-w-0 ${creatorChatOpen ? "hidden lg:flex" : "flex"}`}>
                  <React.Suspense fallback={<div>正在打开旧版创作台…</div>}>
                  <CreatorWorkspace
                    reviewFlow={{
                      textReady: creatorTextWorldReady,
                      regionImagesReady: creatorImageReadyRegionIds.size > 0,
                      styleExamplesRequired: creatorStyleExamplesRequired,
                      baseImagesReady: creatorBaseImagesReady,
                      referencesConfirmed: creatorReviewReferencesConfirmed,
                      onGenerateBase: () => {
                        if (creatorTextWorldReady) void buildCreatorPlayableWorld(undefined, false, true);
                      },
                      content: confirmedPlanText ? <CreatorConfirmedPlan
                        plan={confirmedPlanText} overview={editCreativePlanText}
                        busy={creatorAnyAiBusy} failed={Boolean(creatorWorkspaceError)}
                        onDiscuss={() => void reopenInterview()}
                      /> : effectiveScenario ? <CreatorTextPlan
                        scenario={effectiveScenario}
                        map={creatorResultMap}
                        busy={creatorAnyAiBusy}
                        onSceneEdit={id => {
                          const location = editPresetLocations.find(item => item.id === id);
                          if (location) {
                            setCreatorChatFocus({ focusedLocationId: id, focusedRegionId: location.regionId });
                            openCreatorLocationEditor(location.regionId || "", location);
                          }
                        }}
                        onCharacterEdit={id => { setCreatorChatFocus({ selectedCharacterId: id }); setCharacterComposerTargetId(id); }}
                        onPreview={(image, title) => setImagePreview({ image, title })}
                        progress={[
                          { label: "世界概览", detail: editCreativePlanText.trim() ? "原始全文已保存" : "尚未生成", ready: Boolean(editCreativePlanText.trim()) },
                          { label: "区域与场景", detail: `${editMapRegions.length} 个区域 · ${editPresetLocations.length} 个场景`, ready: creatorLocationsReady },
                          { label: "场景连接", detail: creatorConnectionsReady ? "已通过原连接检查" : creatorConnectionIssueDisplay.summary || "尚未完成", ready: creatorConnectionsReady },
                          { label: "全景作画说明", detail: `${editPresetLocations.filter(isLocationVisualBriefReady).length}/${editPresetLocations.length}`, ready: creatorSceneDesignReady },
                          { label: "人物活动安排", detail: effectiveScenario && creatorCharacterAssignmentsReady(effectiveScenario) ? `${editCharacterRoster.length} 人已登记` : `${editCharacterRoster.length} 人在名单中 · 最终安排未完成`, ready: Boolean(effectiveScenario && creatorCharacterAssignmentsReady(effectiveScenario)) },
                          { label: "完整人物档案", detail: `${creatorReviewProfiles.filter(profile => profile && isCompleteCharacterDossier(profile)).length}/${editCharacterRoster.length}`, ready: editCharacterRoster.length > 0 && creatorReviewProfiles.every(profile => profile && isCompleteCharacterDossier(profile)) },
                          { label: "画风图片实例", detail: creatorStyleExamplesRequired
                            ? `${Number(Boolean(effectiveScenario?.creativeBrief?.sceneStyleReferenceImage?.image)) + Number(Boolean(effectiveScenario?.creativeBrief?.characterStyleReferenceImage?.image))}/2`
                            : "本轮未执行", ready: !creatorStyleExamplesRequired || Boolean(effectiveScenario?.creativeBrief?.sceneStyleReferenceImage?.image && effectiveScenario?.creativeBrief?.characterStyleReferenceImage?.image) },
                        ]}
                      /> : null,
                    }}
                    view={creatorResultView}
                    onViewChange={view => setCreatorGuideStep(view === "world" ? 2 : view === "scenes" ? 3 : view === "characters" ? 4 : 5)}
                    title={editTitle}
                    wish={editCreativeWish}
                    onWishChange={setEditCreativeWish}
                    regionCountTarget={regionCountTargetDraft}
                    onRegionCountTargetChange={changeRegionCountTarget}
                    regionCountTargetError={regionCountPlanError}
                    characterCountTarget={characterCountTargetDraft}
                    onCharacterCountTargetChange={changeCharacterCountTarget}
                    onScalePreset={changeCreatorScalePreset}
                    characterCountTargetError={characterCountTargetError}
                    designTarget={worldDesignTarget}
                    completedDesignTargets={completedWorldDesignTargets}
                    onDesignTargetChange={changeWorldDesignTarget}
                    busy={creatorAnyAiBusy}
                    hasPlan={Boolean(confirmedPlanText || editCreativePlanText.trim() || editMapRegions.length || editPresetLocations.length || editCharacterRoster.length)}
                    playable={creatorWorldReady && Boolean(effectiveScenario && getCreatorBuildIssues(effectiveScenario).length === 0)}
                    planLabel={deepAgentEnabled && deepAgent.job && !deepAgent.busy
                      && ["needs_attention", "interrupted", "review_incomplete"].includes(deepAgent.job.status)
                      ? "继续后台文字任务" : creatorLocationChangeIds.length
                      ? "更新世界方案"
                      : worldDesignTarget === "scenes"
                        ? creatorTextWorldReady ? "完整文字规划已完成"
                          : editCreativePlanText.trim() || editMapRegions.length ? "继续生成完整文字规划" : "生成完整文字规划"
                        : worldDesignTargetComplete
                            ? `${worldDesignTargetLabel}已完成`
                            : canResumeWorldDesign ? `继续生成${worldDesignTargetLabel}` : `生成${worldDesignTargetLabel}`}
                    planDisabled={Boolean(regionCountPlanError || characterCountTargetError)
                      || (!editCreativePlanText.trim() && !editMapRegions.length
                        && (!regionCountTargetDraft.trim() || !characterCountTargetDraft.trim()))
                      || (creatorTextWorldReady && !creatorLocationChangeIds.length
                        && !(deepAgentEnabled && deepAgent.job && ["needs_attention", "interrupted", "review_incomplete"].includes(deepAgent.job.status)))}
                    buildLabel={creatorWorldReady ? "检查可玩世界" : openingScenes.length || editCharacterProfiles.length ? "继续生成可玩世界" : "生成可玩世界"}
                    buildDisabled={!creatorConnectionsReady}
                    status={deepAgentEnabled && deepAgent.status || `${creatorBuildPhase && creatorBuildStopRef.current ? "本阶段后暂停 · " : ""}${creatorResultStatus}${creatorAnimationMessage ? ` · ${creatorAnimationMessage}` : ""}`}
                    error={creatorWorkspaceError}
                    onPlan={() => {
                      setCreatorBuildError("");
                      setCreatorBuildMessage("");
                      if (creatorLocationChangeIds.length) void refreshCreatorLocationChanges();
                      else void generateOriginalTextWorld();
                    }}
                    onBuild={() => { void buildCreatorPlayableWorld(); }}
                    connectionReview={creatorConnectionReview?.sourceId === viewingScenario?.id ? {
                      ...creatorConnectionReview.result,
                      onApply: () => { void applyCreatorConnectionReview(); },
                      onCancel: () => {
                        setCreatorConnectionReview(null);
                        setMapBlueprintMessage("已取消连接方案，原工程未改变。");
                      },
                    } : undefined}
                    onRegenerateStage={target => { void regenerateCreatorStage(target); }}
                    onCancelPlan={regionResearchRunRef.current ? () => regionResearchRunRef.current?.abort() : undefined}
                    onPause={deepAgent.busy ? () => { void deepAgent.pause(); } : creatorBuildPhase ? () => {
                      creatorBuildStopRef.current = true;
                      setCreatorBuildMessage("当前阶段完成后暂停。");
                    } : undefined}
                    pauseLabel={deepAgent.busy ? "暂停后台任务" : undefined}
                    onDetails={() => setCreatorDetailedMode(true)}
                    onManualEdit={() => setCreatorManualEditorOpen(true)}
                    onStyles={() => openArtStyleEditor("scene")}
                    onEnter={startRecommendedOpening}
                    map={creatorResultMap}
                    regions={creatorResultRegions}
                    scenes={creatorResultScenes}
                    imageProduction={{
                      selectedRegionIds,
                      onSelectionChange: setSelectedRegionIds,
                      briefCount: editPresetLocations.filter(isLocationVisualBriefReady).length,
                      generating: isGeneratingOpeningWorldPackage || isGeneratingSelectedRegions,
                      // Per region: only regions whose own scenes are written can be drawn.
                      canGenerate: creatorImageReadyRegionIds.size > 0,
                      readyRegionIds: creatorImageReadyRegionIds,
                      generateLabel: selectedCreatorSceneBatch?.mode === "redraw"
                        ? "重新生成所选区域图片"
                        : selectedCreatorSceneBatch?.mode === "upgrade"
                          ? "升级地图并补齐图片" : "生成所选区域图片",
                      generateHint: selectedCreatorSceneBatch?.description,
                      onGenerate: () => { void generateCreatorScenesAndMaps(Array.from(selectedRegionIds)); },
                    }}
                    characters={creatorResultCharacters}
                    characterProduction={{
                      canPlan: creatorSceneDesignReady,
                      selectedIds: selectedCharacterDesignIds,
                      onSelectionChange: ids => { setSelectedCharacterDesignIds(ids); setSelectedCharacterPortraitIds(new Set(ids)); },
                      onDesign: () => { void handleGenerateSelectedCharacterDesigns(); },
                      onPortraits: () => { void handleGenerateSelectedCharacterPortraits(undefined, [...selectedCharacterDesignIds]); },
                      onConfirm: (id, referenceId) => {
                        const profile = latestCharacterProfilesRef.current.find(profile => profile.id === id);
                        if (profile) updateCharacterProfile(id, confirmCreatorCharacterDesign(profile, referenceId));
                      },
                      onOptions: () => { setCreatorGuideStep(4); setCreatorDetailedMode(true); },
                    }}
                    interactionProduction={{
                      selectedIds: selectedCreatorStateLocationIds,
                      onSelectionChange: setSelectedCreatorStateLocationIds,
                      onGenerate: () => { void completeCreatorFinalStep(); },
                      locations: editPresetLocations.map(location => ({
                        id: location.id, name: location.name,
                        regionName: editMapRegions.find(region => region.id === location.regionId)?.name || "未分区",
                        ready: creatorStatePackageLocationIds.includes(location.id)
                          && !effectiveScenario?.creativeBrief?.worldEditPendingVisuals?.locationIds.includes(location.id)
                          && (creatorCharacterStatesByLocationId[location.id] || []).every(state => {
                            const profile = editCharacterProfiles.find(profile => profile.id === state.characterId || profile.name === state.characterName);
                            return profile && isCreatorCharacterDesignConfirmed(profile);
                          }),
                      })),
                    }}
                    onGenerateCharacters={() => { void completeCreatorCharacterStep("", undefined, true); }}
                    onRedrawCharacter={(locationId, characterId, characterName) => {
                      const sceneName = editPresetLocations.find(item => item.id === locationId)?.name || "当前场景";
                      const instruction = `重画${characterName}在${sceneName}中的入景画面。`;
                      void completeCreatorFinalStep(undefined, false, {
                        locationIds: [locationId], message: instruction, instruction, targetCharacterId: characterId,
                      });
                    }}
                    onFocus={setCreatorChatFocus}
                    onScenePreview={id => creatorResultView === "interaction"
                      ? startCreatorInteractionPreview(id) : setCreatorResultSceneId(id)}
                    onSceneEdit={id => {
                      const location = editPresetLocations.find(item => item.id === id);
                      if (location) openCreatorLocationEditor(location.regionId || "", location);
                    }}
                    onCharacterEdit={setCharacterComposerTargetId}
                    onImagePreview={(image, title) => setImagePreview({ image, title })}
                  />
                  </React.Suspense>
                  </div>
                  {creatorChatOpen && <CreatorAssistantPanel
                    activeStep={creatorGuideStep} session={creatorSession}
                    draftStore={creatorChatDraft}
                    onSend={() => void handleCreatorChatSend()}
                    images={creatorChatImages} onAddImages={files => void addCreatorChatImages(files)}
                    onRemoveImage={id => setCreatorChatImages(current => current.filter(image => image.id !== id))}
                    onAction={() => void handleCreatorScopedAction()} actionLabel={creatorActionLabels[creatorGuideStep]}
                    showAction={false}
                    webSearchEnabled={creatorWebSearchEnabled} onWebSearchChange={setCreatorWebSearchEnabled}
                    busy={creatorAnyAiBusy} error={creatorChatError} contextStatus={creatorContextStatus}
                    progressText={isGeneratingCharacterTextStage ? characterGenerationMessage : creatorEditStatus} onUndo={creatorEditUndo ? undoCreatorWorldEdit : undefined}
                    mobileOpen onMobileClose={() => setCreatorChatOpen(false)}
                  />}
                  </div> : <>
                  <div className="flex shrink-0 border-b border-white/10 px-3 py-1">
                    <button type="button" onClick={() => setCreatorDetailedMode(false)}
                      className="flex min-h-8 items-center gap-2 text-xs text-sky-200"
                      data-testid="creator-back-to-results"><ArrowLeft size={14} />返回创作总览</button>
                  </div>
                  {creatorPromptPreviewError && <div className="border border-red-300/20 bg-red-500/10 px-3 py-2 text-[11px] leading-5 text-red-100/80">{creatorPromptPreviewError}</div>}
                  <nav aria-label="创作步骤" data-testid="creator-step-nav" className="grid shrink-0 grid-cols-4 border-b border-white/10 px-2">
                    {[
                      "世界设计",
                      "地点、场景与地图",
                      "人物与立绘",
                      "互动与完成",
                    ].map((label, index) => {
                      const step = index === 0 ? 1 : index + 2;
                      const active = creatorGuideStep === step || index === 0 && creatorGuideStep === 2;
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => setCreatorGuideStep(step)}
                          aria-label={`第 ${index + 1} 步 ${label}`}
                          aria-current={active ? "step" : undefined}
                          title={label}
                          className={`flex min-h-10 min-w-0 items-center justify-center gap-1 border-b-2 px-1 text-[11px] transition sm:gap-2 sm:text-xs ${
                            active
                              ? "border-border-gold bg-border-gold/8 text-border-gold"
                              : "border-transparent text-white/42 hover:bg-white/[0.03] hover:text-white/72"
                          }`}
                        >
                          <span className="shrink-0 text-[10px] opacity-55">{index + 1}</span>
                          <span>{["世界设计", "场景", "人物", "互动"][index]}</span>
                        </button>
                      );
                    })}
                  </nav>
                  {creatorGuideStep <= 2 && <>
                    <div role="tablist" aria-label="世界设计视图" className="flex shrink-0 gap-4 border-b border-white/10 px-3">
                      {["世界设定", "区域地图"].map((label,index) => <button key={label} type="button" role="tab"
                        aria-selected={creatorGuideStep === index + 1} onClick={() => setCreatorGuideStep(index + 1)}
                        className={`min-h-9 border-b-2 px-1 text-xs ${creatorGuideStep === index + 1 ? "border-sky-300 text-sky-200" : "border-transparent text-white/50"}`}>{label}</button>)}
                    </div>
                    <CreatorWorldDesignProgress
                      connectedPlanning={!editMapRegions.length || worldDesignCheckpoint?.planningMode === "connected"}
                      active={worldDesignBusy && creativePlanStatus === "generating" ? "foundation" : regionGenerationStage}
                      mapDone={Boolean(savedRegionCatalog?.completedAt)}
                      locationsDone={worldDesignCheckpoint?.phase === "connections" || worldDesignCheckpoint?.phase === "complete"}
                      completedSceneRegions={editMapRegions.filter(region => editPresetLocations.some(location => location.regionId === region.id)).length}
                      foundationDone={Boolean(editCreativePlanText.trim()) && creativePlanStatus !== "generating"
                        && !(canResumeWorldDesign && worldDesignCheckpoint?.phase === "foundation")}
                      catalogDone={Boolean(savedRegionCatalog && (canResumeRegionCatalog || savedRegionCatalog.completedAt))
                        && !(canResumeWorldDesign && worldDesignCheckpoint?.phase === "foundation")}
                      complete={Boolean(editMapRegions.length && savedRegionCatalog?.completedAt
                        && (!worldDesignCheckpoint || worldDesignCheckpoint.phase === "complete"))}
                      busy={worldDesignBusy || isGeneratingMapRegionPlan}
                      disabled={creatorAnyAiBusy || !editCreativeWish.trim() || Boolean(regionCountPlanError) || worldDesignTargetComplete}
                      buttonLabel={worldDesignTargetComplete ? `${worldDesignTargetLabel}已完成` : `${canResumeWorldDesign ? "继续生成" : "生成"}${worldDesignTargetLabel}`}
                      error={!creatorAnyAiBusy ? mapBlueprintError || worldDesignCheckpoint?.error : undefined}
                      resume={canResumeWorldDesign}
                      regionCount={savedRegionCatalog?.regions.length || 0}
                      mapDraftSaved={canResumeRegionCatalog && Boolean(savedRegionCatalog?.mapDraft)}
                      onGenerate={() => { void generateWorldDesign(); }}
                    />
                  </>}
                <div data-testid="creator-workspace" className={`grid min-h-0 min-w-0 flex-1 grid-cols-1 ${creatorGuideStep === 5 || creatorChatOpen ? "lg:grid-cols-[minmax(0,1fr)_320px]" : ""} ${creatorGuideStep === 5 ? "overflow-y-auto lg:overflow-hidden" : "overflow-hidden"}`}>
                  <div data-testid="creator-main-editor" className={`min-h-0 min-w-0 ${creatorGuideStep === 2
                    ? `${creatorChatOpen ? "hidden lg:flex" : "flex"} flex-col overflow-hidden`
                    : `${creatorChatOpen && creatorGuideStep !== 5 ? "hidden lg:block" : ""} space-y-4 overflow-y-auto p-3 sm:p-4`}`}>

                  {creatorGuideStep === 1 && (
                    <section className="space-y-4">
                      <div>
                        <h4 className="text-base font-semibold text-white">世界想法</h4>
                      </div>
                      <textarea
                        rows={7}
                        aria-label="世界想法"
                        disabled={creatorAnyAiBusy}
                        value={editCreativeWish}
                        onChange={(event) => setEditCreativeWish(event.target.value)}
                        className="w-full resize-y rounded border border-white/12 bg-[#0a0b0d] px-4 py-3 text-sm leading-7 text-white outline-none focus:border-border-gold/50"
                        placeholder="例如：我想做一个建在许多漂浮岛屿上的世界，玩家是刚搬来的普通居民，可以自由认识这里的人和探索不同地方。"
                      />
                      <fieldset className="border border-white/10 bg-black/16 p-3">
                        <legend className="px-1 text-xs font-semibold text-white/72">世界来源（可选）</legend>
                        <div className="mt-2 grid gap-2 sm:grid-cols-3">
                          {([
                            ["original", "原创世界"],
                            ["fanwork", "同人作品"],
                            ["unspecified", "自动识别"],
                          ] as const).map(([value, label]) => (
                            <label key={value} className="flex cursor-pointer items-center gap-2 border border-white/10 px-2.5 py-2 text-xs text-white/68 hover:border-border-gold/35">
                              <input
                                type="radio"
                                disabled={creatorAnyAiBusy}
                                name="creator-world-source-mode"
                                value={value}
                                checked={editWorldSourceMode === value}
                                onChange={() => setEditWorldSourceMode(value)}
                                data-testid="creator-world-source-mode"
                              />
                              {label}
                            </label>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={editWorldSourceName}
                          onChange={(event) => setEditWorldSourceName(event.target.value)}
                          disabled={creatorAnyAiBusy || editWorldSourceMode !== "fanwork"}
                          className="mt-2 w-full border border-white/12 bg-[#0a0b0d] px-3 py-2 text-xs text-white outline-none focus:border-border-gold/50 disabled:cursor-not-allowed disabled:opacity-40"
                          placeholder="作品名称，例如：东方Project"
                          data-testid="creator-world-source-name"
                        />
                      </fieldset>
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="flex items-center gap-2 text-xs text-white/65">
                          区域数量（可选）
                          <input aria-label="区域数量（可选）" inputMode="numeric" value={regionCountTargetDraft}
                            onChange={event => changeRegionCountTarget(event.target.value)} disabled={creatorAnyAiBusy}
                            placeholder="自动规划" className="h-8 w-24 rounded border border-white/12 bg-[#0a0b0d] px-2 text-xs" />
                        </label>
                        <CreatorWorldDesignTargetSelect value={worldDesignTarget} onChange={changeWorldDesignTarget}
                          completedTargets={completedWorldDesignTargets} disabled={creatorAnyAiBusy} />
                      </div>
                      {regionCountPlanError && <p role="alert" className="text-xs text-red-200">{regionCountPlanError}</p>}
                      {(creativePlanMessage || creativePlanError) && (
                        <div
                          className={`border px-3 py-2 text-[11px] leading-5 ${
                            creativePlanError
                              ? "border-red-300/20 bg-red-500/10 text-red-100/82"
                              : "border-border-gold/18 bg-border-gold/8 text-border-gold/82"
                          }`}
                        >
                          {creativePlanError || creativePlanMessage}
                        </div>
                      )}
                    </section>
                  )}

                  {creatorGuideStep === 1 && (
                    <section className="space-y-6" data-testid="creator-step-one-result">
                      <div>
                        <h4 className="text-base font-semibold text-white">世界基础卡</h4>
                      </div>

                      <section className="border-y border-white/10 py-4">
                        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="text-[10px] font-semibold text-border-gold/75">核心内容</div>
                            <h5 className="mt-1 text-sm font-semibold text-white/82">世界概览</h5>
                            <p className="mt-1 text-[11px] leading-5 text-white/42">
                              生成后可以直接修改；保存不会重新生成模型内容。
                            </p>
                          </div>
                        </div>
                        {creativeRegionRecommendation && (
                          <p className="mb-3 border-l-2 border-border-gold/35 pl-3 text-xs leading-5 text-border-gold/82">
                            {creativeRegionRecommendation}
                          </p>
                        )}
                        <label className="block space-y-1.5">
                          <span className="text-xs font-semibold text-white/58">世界名称</span>
                          <input
                            value={editTitle}
                            onChange={(event) => setEditTitle(event.target.value)}
                            placeholder="给这个世界起一个名字"
                            className="h-10 w-full border border-white/12 bg-[#0a0b0d] px-3 text-sm text-white outline-none focus:border-border-gold/50"
                          />
                        </label>
                        {creativeRegionRecommendation && (
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <div className="border border-white/10 bg-black/16 px-3 py-2.5">
                              <div className="text-[10px] text-white/38">初步规模参考</div>
                              <div className="mt-1 text-sm text-white/78">
                                约 {editRegionCount} 个区域
                              </div>
                              <div className="mt-1 text-[10px] leading-4 text-white/35">
                                不限制实际区域规划
                              </div>
                            </div>
                            <div className="border border-white/10 bg-black/16 px-3 py-2.5">
                              <div className="text-[10px] text-white/38">人物规模建议</div>
                              <div className="mt-1 text-sm text-white/78">
                                约 {editCharacterCount} 位有名人物
                              </div>
                              <div className="mt-1 text-[10px] leading-4 text-white/35">
                                人物设计时再确认
                              </div>
                            </div>
                          </div>
                        )}
                        <label className="mt-3 block">
                          <span className="mb-1.5 block text-xs font-semibold text-white/58">世界概览</span>
                          <textarea
                            rows={12}
                            value={editCreativePlanText}
                            onChange={(event) => setEditCreativePlanText(event.target.value)}
                            className="w-full resize-y border border-white/12 bg-[#0a0b0d] px-4 py-3 text-sm leading-7 text-white outline-none focus:border-border-gold/50"
                            placeholder="先在第一步整理世界设定。"
                          />
                        </label>
                        <div className="mt-4 grid gap-3 lg:grid-cols-2">
                          <label className="block space-y-1.5">
                            <span className="text-xs font-semibold text-white/58">
                              空间与地图层级概括
                            </span>
                            <span className="block text-[10px] leading-4 text-white/35">
                              世界的主要空间与区域类型
                            </span>
                            <textarea
                              rows={7}
                              value={editWorldSpaceStructure}
                              onChange={(event) => setEditWorldSpaceStructure(event.target.value)}
                              className="w-full resize-y border border-white/12 bg-[#0a0b0d] px-3 py-2.5 text-xs leading-6 text-white outline-none focus:border-border-gold/50"
                              placeholder="例如：世界由地表主地图、若干特殊空间和可进入地点组成；区域承载地貌与生活圈，地点是玩家实际进入的场景。"
                              data-testid="creator-world-space-structure"
                            />
                          </label>
                          <label className="block space-y-1.5">
                            <span className="text-xs font-semibold text-white/58">
                              人物构成概括
                            </span>
                            <span className="block text-[10px] leading-4 text-white/35">
                              主要人物群体与身份层次
                            </span>
                            <textarea
                              rows={7}
                              value={editWorldCharacterStructure}
                              onChange={(event) => setEditWorldCharacterStructure(event.target.value)}
                              className="w-full resize-y border border-white/12 bg-[#0a0b0d] px-3 py-2.5 text-xs leading-6 text-white outline-none focus:border-border-gold/50"
                              placeholder="例如：人物包括核心居民、各区域生活者、跨区域行动者，以及维持世界规则和组织关系的重要角色。"
                              data-testid="creator-world-character-structure"
                            />
                          </label>
                        </div>
                      </section>
                      {!artStyleDialogOpen && artStylePanel}
                      <section className="flex flex-wrap items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setCreatorGuideStep(2)}
                          disabled={creatorAnyAiBusy || !editCreativePlanText.trim()}
                          className="inline-flex min-h-10 items-center gap-2 border border-border-gold/35 bg-border-gold/12 px-4 text-sm font-semibold text-border-gold disabled:opacity-40"
                          data-testid="creator-confirm-preproduction"
                        >
                          <Map className="h-4 w-4" />查看区域地图
                        </button>
                      </section>
                    </section>
                  )}

                  {creatorGuideStep === 2 && (
                    <section aria-label="规划区域地图" className="flex min-h-0 flex-1 flex-col" data-testid="creator-step-two-regions">
                      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-white/10 px-3 py-2">
                          <div className="text-xs text-white/45" data-testid="creator-region-count-status">
                            已规划 {editMapRegions.length} 个区域
                          </div>
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <label className="flex items-center gap-2" htmlFor="creator-region-count-target">
                          <span className="text-xs text-white/50">数量<span className="sr-only">（可选）</span></span>
                          <input
                            id="creator-region-count-target"
                            aria-label="区域数量（可选）"
                            type="text"
                            inputMode="numeric"
                            value={regionCountTargetDraft}
                            onChange={(event) => changeRegionCountTarget(event.target.value)}
                            disabled={creatorAnyAiBusy}
                            aria-invalid={Boolean(regionCountPlanError)}
                            aria-describedby={regionCountPlanError ? "creator-region-count-error" : undefined}
                            placeholder="自动规划"
                            className="h-8 w-24 rounded border border-white/12 bg-[#0a0b0d] px-2 text-xs text-white outline-none focus:border-border-gold/50 disabled:opacity-40"
                            data-testid="creator-region-count-target"
                          />
                        </label>
                        <button type="button" onClick={() => setCreatorRegionSettingsOpen(true)}
                          aria-label="区域生成设置" title="区域生成设置：补充要求、确认清单"
                          className={`flex h-8 w-8 items-center justify-center rounded hover:bg-white/8 ${mapBlueprintBrief.trim() || confirmRegionCatalog ? "text-border-gold" : "text-white/55"}`}>
                          <SlidersHorizontal size={16} />
                        </button>
                        {savedRegionCatalog && <button type="button" onClick={() => setCreatorRegionCatalogOpen(true)}
                          className={`h-8 rounded px-2 text-xs hover:bg-white/8 ${canResumeRegionCatalog ? "text-sky-200" : "text-white/55"}`}>
                          区域清单{!savedRegionCatalog.completedAt ? " · 待完成" : ""}
                        </button>}
                        <button
                          type="button"
                          onClick={() => {
                            void generateRegionPlan();
                          }}
                          disabled={creatorAnyAiBusy || !editCreativePlanText.trim() || Boolean(regionCountPlanError)}
                          aria-label={isGeneratingMapRegionPlan ? undefined : canResumeRegionCatalog
                            ? savedRegionCatalog?.mapDraft ? "继续修正连接" : "按清单继续生成地图"
                            : editMapRegions.length ? "重新规划区域与空间" : "生成区域与空间"}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded border border-border-gold/35 bg-border-gold/12 px-2.5 text-xs font-semibold text-border-gold disabled:opacity-40"
                          data-testid="creator-generate-region-plan"
                        >
                          <Sparkles className={`h-4 w-4 ${isGeneratingMapRegionPlan ? "animate-pulse" : ""}`} />
                          {isGeneratingMapRegionPlan ? regionGenerationStage === "map" ? "生成地图中..." : "规划清单中..." : canResumeRegionCatalog ? savedRegionCatalog?.mapDraft ? "继续修正连接" : "继续生成地图" : editMapRegions.length ? "重新规划" : "生成区域与空间"}
                        </button>
                        </div>
                      </div>
                      {creatorRegionSettingsOpen && <CreatorToolDialog title="区域生成设置" onClose={() => setCreatorRegionSettingsOpen(false)}>
                      <div className="mb-4">
                        <CreatorWorldDesignTargetSelect value={worldDesignTarget} onChange={changeWorldDesignTarget}
                          completedTargets={completedWorldDesignTargets} disabled={creatorAnyAiBusy} />
                      </div>
                      <label className="block" htmlFor="creator-region-instruction">
                        <span className="mb-1.5 block text-xs font-semibold text-white/58">补充要求（可不填）</span>
                        <textarea
                          id="creator-region-instruction"
                          aria-label="补充要求（可不填）"
                          rows={4}
                          value={mapBlueprintBrief}
                          disabled={creatorAnyAiBusy}
                          onChange={(event) => setMapBlueprintBrief(event.target.value)}
                          className="w-full resize-y border border-white/12 bg-[#0a0b0d] px-3 py-2 text-sm leading-6 text-white outline-none focus:border-border-gold/50"
                          placeholder="例如：高塔位于居住区上方；地下维修层只能从中枢区域进入。"
                        />
                      </label>
                      </CreatorToolDialog>}
                      {regionCountPlanError && (
                        <p id="creator-region-count-error" role="alert" className="shrink-0 px-3 py-2 text-xs text-red-200">
                          {regionCountPlanError}
                        </p>
                      )}
                      {mapBlueprintError ? (
                        <div role="alert" className="max-h-24 shrink-0 overflow-y-auto border-b border-red-300/20 bg-red-500/10 px-3 py-2 text-xs leading-5 text-red-100/82">
                          {mapBlueprintError}
                        </div>
                      ) : mapBlueprintMessage ? (
                        <details className="shrink-0 border-b border-white/10 px-3 py-1.5 text-xs leading-5 text-white/55">
                          <summary className="cursor-pointer">规划记录{viewingScenario?.creativeBrief?.regionPlanReview?.status === "needs_review" ? " · 含待核实内容" : ""}</summary>
                          <p role="status" className="max-h-24 overflow-y-auto pt-1">{mapBlueprintMessage}</p>
                        </details>
                      ) : null}
                      {savedRegionCatalog && creatorRegionCatalogOpen && <CreatorToolDialog title="区域清单" onClose={() => setCreatorRegionCatalogOpen(false)}><CreatorRegionCatalogPanel
                        catalog={savedRegionCatalog} current={canResumeRegionCatalog}
                        busy={creatorAnyAiBusy} onChange={saveRegionCatalogEdit}
                        onRestart={() => { setCreatorRegionCatalogOpen(false); void generateRegionPlan(undefined, true); }}
                      />
                      {canResumeRegionCatalog && <button type="button" disabled={creatorAnyAiBusy}
                        onClick={() => { setCreatorRegionCatalogOpen(false); void generateRegionPlan(); }}
                        className="mt-4 inline-flex min-h-9 items-center gap-2 rounded border border-border-gold/30 bg-border-gold/10 px-3 text-xs text-border-gold disabled:opacity-40">
                        <Sparkles size={14} />按清单继续生成地图
                      </button>}
                      </CreatorToolDialog>}
                      <IllustratedMapBlueprintEditor
                        regionPlanningOnly
                        planningReview={viewingScenario?.creativeBrief?.regionPlanReview}
                        tiles={creatorIllustratedMaps}
                        onRemoveContent={(regionIds, locationIds, spaceIds) => {
                          const snapshot = buildEditedScenario();
                          if (!snapshot) return;
                          const result = removeCreatorMapContent(snapshot, regionIds, locationIds, spaceIds);
                          setEditCharacterRoster(result.scenario.creativeBrief?.characterRoster || []);
                          setEditCharacterProfiles(result.scenario.characterProfiles || []);
                          commitCreatorLocationScenario(result.scenario, result.affectedLocationIds, "已删除选定内容，其他区域和素材保留。");
                        }}
                        regions={editMapRegions}
                        setRegions={setEditMapRegions}
                        locations={editPresetLocations}
                        setLocations={setEditPresetLocations}
                        spaces={editMapSpaces}
                        setSpaces={updateEditMapSpaces}
                        portals={editMapPortals}
                        setPortals={updateEditMapPortals}
                        characterRoster={editCharacterRoster}
                        setCharacterRoster={setEditCharacterRoster}
                        itemDefinitions={editItemDefinitions}
                        playerStatusItems={playerNumericStatusItems}
                      />
                    </section>
                  )}

                  {creatorGuideStep === 4 && (
                    <section className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h4 className="text-base font-semibold text-white">人物、活动分布与立绘</h4>
                          <p className="mt-1 text-xs leading-5 text-white/45">
                            {isCoordinatedCharacterPlanning(viewingScenario?.creativeBrief?.characterPlanningVersion) ? "目标约" : "最低"} {editCharacterCount} 人，当前名单 {editCharacterRoster.length} 人；人物活动场景 {creatorOccupiedCharacterLocationCount}/{editPresetLocations.length}，人均活动地点 {creatorCharacterActivityAverage ? creatorCharacterActivityAverage.toFixed(1) : "0.0"} 个；档案完成 {editCharacterProfiles.filter(isCompleteCharacterDossier).length} 人，人设完成 {editCharacterProfiles.filter(hasCharacterIdentityReference).length} 人。
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void completeCreatorCharacterStep();
                          }}
                          disabled={creatorAnyAiBusy || editPresetLocations.length === 0}
                          className="inline-flex min-h-10 items-center gap-2 border border-border-gold/35 bg-border-gold/12 px-4 text-sm font-semibold text-border-gold disabled:opacity-40"
                          data-testid="creator-complete-character-step"
                        >
                          <Sparkles className={`h-4 w-4 ${isGeneratingCharacterTextStage ? "animate-pulse" : ""}`} />
                          {isGeneratingCharacterTextStage
                            ? "正在生成并安排人物..."
                            : "一键生成与安排人物"}
                        </button>
                      </div>
                      <p className="-mt-2 text-[11px] leading-5 text-white/42">
                        {isCoordinatedCharacterPlanning(viewingScenario?.creativeBrief?.characterPlanningVersion)
                          ? "名单 → 个人候选 → 全局活动安排 → 完整人物档案"
                          : "一键执行：统一确定人物名单 → 每位人物查看全图选择 3～12 个活动场景 → 按区域整理为尽可能多的三人场景 → 并发生成文字档案。不会生成图片，也不会改动第三步地图。"}
                      </p>
                      <div className="border border-white/10 bg-black/18 px-3 pb-3 pt-1">
                        <CharacterCountInput
                          value={editCharacterCount}
                          regionCount={editRegionCount}
                          sceneCount={new Set(editPresetLocations.map(location => location.id)).size}
                          onChange={changeCharacterCount}
                          target={isCoordinatedCharacterPlanning(viewingScenario?.creativeBrief?.characterPlanningVersion)}
                        />
                        <p className="mt-2 text-[10px] leading-4 text-white/38">
                          {isCoordinatedCharacterPlanning(viewingScenario?.creativeBrief?.characterPlanningVersion)
                            ? "每人至少 3 个活动地点，每场最多 3 位候选人物。"
                            : "最低人数可以在第四步直接修改。A 会结合当前世界自行决定实际人数；不会修改前面的区域、地点、连接或场景图片。"}
                        </p>
                        {!isCoordinatedCharacterPlanning(viewingScenario?.creativeBrief?.characterPlanningVersion) && editCharacterRoster.length > 0 && editCharacterRoster.length < editCharacterCount && (
                          <p className="mt-2 text-[10px] leading-4 text-amber-100/65">
                            当前名单有 {editCharacterRoster.length} 人，低于最低 {editCharacterCount} 人。执行 A 或自动完成后会补足；未被改动的人物档案继续保留。
                          </p>
                        )}
                        <details className="mt-3 border-t border-white/8 pt-3">
                          <summary className="cursor-pointer list-none text-[11px] font-semibold text-white/58">
                            单独重做人物名单或活动安排
                          </summary>
                          <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void generateRosterPlan(characterDesignInstruction.trim())}
                            disabled={creatorAnyAiBusy || editPresetLocations.length === 0}
                            className="inline-flex min-h-8 items-center gap-1.5 border border-border-gold/28 bg-border-gold/[0.07] px-3 text-[11px] text-border-gold/82 hover:border-border-gold/45 disabled:opacity-40"
                            data-testid="creator-generate-character-roster-a"
                          >
                            <Sparkles className="h-3.5 w-3.5" />A 确定人物名单
                          </button>
                          <button
                            type="button"
                            onClick={() => void replanCharacterLocations(characterDesignInstruction.trim())}
                            disabled={creatorAnyAiBusy || editPresetLocations.length === 0 || editCharacterRoster.length === 0}
                            className="inline-flex min-h-8 items-center gap-1.5 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/68 hover:border-white/24 disabled:opacity-40"
                            data-testid="creator-replan-character-locations"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />B 安排地点与核心作息
                          </button>
                          {editCharacterRoster.length > 0 && (
                            <button
                              type="button"
                              onClick={() => void generateRosterPlan([
                                "请重新检查现有人物是否真正适合当前地图。优先保留核心居所或工作地点已存在的人物；核心生活圈没有被当前地图表现的人物，可以换成更贴合现有地点的人物。",
                                characterDesignInstruction.trim(),
                              ].filter(Boolean).join("\n"))}
                              disabled={creatorAnyAiBusy || editPresetLocations.length === 0}
                              className="inline-flex min-h-8 items-center gap-1.5 border border-amber-200/18 bg-amber-300/[0.06] px-3 text-[11px] text-amber-100/72 hover:border-amber-200/32 disabled:opacity-40"
                              data-testid="creator-redesign-character-roster"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />按地图重做 A
                            </button>
                          )}
                          <span className="self-center text-[10px] leading-4 text-white/32">A 只确定人物名单；B 只安排已经确定的人物出现在哪些场景、权重和少量核心作息。这些操作都不会重做地图或图片。</span>
                          </div>
                        </details>
                      </div>
                      <label className="block border border-white/10 bg-black/18 p-3">
                        <span className="mb-1.5 block text-xs font-semibold text-white/62">本次人物设计要求（可不填）</span>
                        <textarea
                          rows={3}
                          value={characterDesignInstruction}
                          onChange={(event) => {
                            latestCharacterDesignInstructionRef.current = event.target.value;
                            setCharacterDesignInstruction(event.target.value);
                          }}
                          onBlur={() => saveCreativeBriefSnapshot(
                            editCreativeWish,
                            editCreativePlanText,
                            editCreativeRevision,
                            editGameplayLoops,
                            editSelectedGameplayLoopId,
                            editRegionCount,
                            editCharacterCount,
                            editCharacterRoster,
                          )}
                          className="w-full resize-y border border-white/12 bg-[#0a0b0d] px-3 py-2 text-xs leading-5 text-white outline-none focus:border-border-gold/45"
                          placeholder="例如：人物要和已确认的地点有具体关系，活动习惯各不相同；不要安排整天固定作息。"
                          data-testid="creator-character-design-instruction"
                        />
                        <p className="mt-1 text-[10px] leading-4 text-white/35">这里只影响人物文字设计、活动地点和少量固定作息，不会修改第三步地图。</p>
                      </label>
                      <div className="grid gap-2 border-y border-white/10 py-3 text-[11px] text-white/45 sm:grid-cols-4">
                        <div><span className="text-white/70">1</span> 设计人物文字</div>
                        <div><span className="text-white/70">2</span> 确认人物资料</div>
                        <div><span className="text-white/70">3</span> 批量生成人设图</div>
                        <div><span className="text-white/70">4</span> 批量生成互动立绘</div>
                      </div>
                      {characterArtStyleShortcut}
                      <label className="block border-y border-white/10 py-3">
                        <span className="text-xs font-semibold text-white/72">联网找图补充要求（可不填）</span>
                        <textarea
                          rows={2}
                          value={characterReferenceResearchGuide}
                          onChange={(event) => {
                            latestCharacterReferenceResearchGuideRef.current = event.target.value;
                            setCharacterReferenceResearchGuide(event.target.value);
                          }}
                          onBlur={() => saveCreativeBriefSnapshot(
                            editCreativeWish,
                            editCreativePlanText,
                            editCreativeRevision,
                            editGameplayLoops,
                            editSelectedGameplayLoopId,
                            editRegionCount,
                            editCharacterCount,
                            editCharacterRoster,
                          )}
                          className="mt-2 min-h-[58px] w-full resize-y border border-white/10 bg-black/24 px-3 py-2 text-xs leading-6 text-white outline-none placeholder:text-white/28 focus:border-border-gold/40"
                          placeholder="例如：参考图尽可能从某个资料站寻找，优先使用通常形态的清晰单人立绘。"
                          data-testid="creator-character-reference-research-guide"
                        />
                        <p className="mt-1 text-[10px] leading-4 text-white/35">
                          只交给联网寻找人物参考图的文字模型，不进入人物档案、人物统一画风或图片模型提示词。
                        </p>
                      </label>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-white/10 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedCharacterDesignIds(new Set(
                              creatorCharacterDesignSelectableIds,
                            ))}
                            disabled={creatorAnyAiBusy || creatorCharacterDesignSelectableIds.length === 0}
                            className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/68 hover:border-white/24 disabled:opacity-40"
                            title="选择所有已完成人物档案，批量生成人设图"
                            data-testid="creator-select-all-character-designs"
                          >
                            全选人物
                          </button>
                          <button
                            type="button"
                            onClick={() => updateCharacterProfilesAndSave(
                              (current) => current.map((profile) => ({
                                ...profile,
                                characterDesignWebResearch: true,
                              })),
                              { persist: true },
                            )}
                            disabled={creatorAnyAiBusy || editCharacterRoster.length === 0}
                            className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/68 hover:border-white/24 disabled:opacity-40"
                            title="为所有人物勾选生成前联网核对角色设定"
                            data-testid="creator-select-all-character-web-research"
                          >
                            全选联网核对
                          </button>
                          <div
                            className="inline-grid min-h-8 grid-cols-2 border border-white/12 bg-white/[0.025]"
                            role="group"
                            aria-label="统一联网核对人物的人设图方案"
                          >
                            <button
                              type="button"
                              onClick={() => updateCharacterProfilesAndSave(
                                (current) => current.map((profile) =>
                                  researchesCharacter(profile)
                                    ? { ...profile, characterDesignResearchMode: "reference_only" }
                                    : profile,
                                ),
                                { persist: true },
                              )}
                              disabled={creatorAnyAiBusy || creatorCharacterWebResearchProfiles.length === 0}
                              className={`border-r border-white/10 px-2.5 text-[11px] transition disabled:opacity-40 ${
                                creatorAllWebResearchUseReferenceOnly
                                  ? "bg-border-gold/14 text-border-gold"
                                  : "text-white/58 hover:bg-white/[0.04] hover:text-white/78"
                              }`}
                              title="把所有已开启联网核对的人物统一设为 A；不改变联网开关或人设生成勾选"
                              data-testid="creator-set-all-web-research-reference-only"
                            >
                              全设 A 设定优先
                            </button>
                            <button
                              type="button"
                              onClick={() => updateCharacterProfilesAndSave(
                                (current) => current.map((profile) =>
                                  researchesCharacter(profile)
                                    ? { ...profile, characterDesignResearchMode: "reference_and_design_notes" }
                                    : profile,
                                ),
                                { persist: true },
                              )}
                              disabled={creatorAnyAiBusy || creatorCharacterWebResearchProfiles.length === 0}
                              className={`px-2.5 text-[11px] transition disabled:opacity-40 ${
                                creatorAllWebResearchUseDesignNotes
                                  ? "bg-border-gold/14 text-border-gold"
                                  : "text-white/58 hover:bg-white/[0.04] hover:text-white/78"
                              }`}
                              title="把所有已开启联网核对的人物统一设为 B；不改变联网开关或人设生成勾选"
                              data-testid="creator-set-all-web-research-design-notes"
                            >
                              全设 B 画风优先
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedCharacterDesignIds(new Set(
                              editCharacterRoster
                                .map((entry) => findCreatorRosterProfile(entry, editCharacterProfiles))
                                .filter((profile): profile is ScenarioCharacterProfile =>
                                  Boolean(
                                    profile &&
                                    isCompleteCharacterDossier(profile) &&
                                    !hasCharacterIdentityReference(profile),
                                  ),
                                )
                                .map((profile) => profile.id),
                            ))}
                            disabled={creatorAnyAiBusy || creatorCharacterDesignSelectableIds.length === 0}
                            className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/68 hover:border-white/24 disabled:opacity-40"
                          >
                            选择缺失人设
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedCharacterDesignIds(new Set())}
                            disabled={creatorAnyAiBusy || selectedCharacterDesignIds.size === 0}
                            className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/48 hover:border-white/24 hover:text-white/76 disabled:opacity-35"
                            data-testid="creator-clear-character-design-selection"
                          >
                            清空
                          </button>
                          <span className="text-xs text-white/42">
                            已选择 {selectedCharacterDesignIds.size} 人
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleGenerateSelectedCharacterDesigns()}
                          disabled={creatorAnyAiBusy || selectedCharacterDesignIds.size === 0}
                          className="inline-flex min-h-9 items-center gap-2 border border-border-gold/28 bg-border-gold/10 px-3 text-xs font-semibold text-border-gold disabled:opacity-40"
                          data-testid="creator-generate-selected-character-designs"
                        >
                          {characterDesignBatchProgress
                            ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            : <Sparkles className="h-3.5 w-3.5" />}
                          {characterDesignBatchProgress
                            ? `生成人设 ${characterDesignBatchProgress.completed}/${characterDesignBatchProgress.total}`
                            : "生成所选人设图"}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedCharacterPortraitIds(new Set(
                              creatorCharacterPortraitSelectableIds,
                            ))}
                            disabled={creatorAnyAiBusy || creatorCharacterPortraitSelectableIds.length === 0}
                            className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/68 hover:border-white/24 disabled:opacity-40"
                            title="选择所有已有当前人设图的人物，批量生成互动立绘"
                            data-testid="creator-select-all-character-portraits"
                          >
                            全选
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedCharacterPortraitIds(new Set())}
                            disabled={creatorAnyAiBusy || selectedCharacterPortraitIds.size === 0}
                            className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/48 hover:border-white/24 hover:text-white/76 disabled:opacity-35"
                            data-testid="creator-clear-character-portrait-selection"
                          >
                            清空
                          </button>
                          <span className="text-xs text-white/42">已选择 {selectedCharacterPortraitIds.size} 人</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleGenerateSelectedCharacterPortraits()}
                          disabled={creatorAnyAiBusy || selectedCharacterPortraitIds.size === 0}
                          className="inline-flex min-h-9 items-center gap-2 border border-sky-300/25 bg-sky-400/10 px-3 text-xs font-semibold text-sky-100 disabled:opacity-40"
                          data-testid="creator-generate-selected-character-portraits"
                        >
                          {characterPortraitBatchProgress
                            ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            : <ImageIcon className="h-3.5 w-3.5" />}
                          {characterPortraitBatchProgress
                            ? `生成互动立绘 ${characterPortraitBatchProgress.completed}/${characterPortraitBatchProgress.total}`
                            : "一键生成所选互动立绘"}
                        </button>
                      </div>
                      <div className="space-y-3">
                        {creatorCharacterGroups.map((group) => {
                          const { members } = group;
                          const completedCount = members.filter((entry) =>
                            isCompleteCharacterDossier(
                              findCreatorRosterProfile(entry, editCharacterProfiles),
                            ),
                          ).length;
                          const designCount = members.filter((entry) =>
                            hasCharacterIdentityReference(
                              findCreatorRosterProfile(entry, editCharacterProfiles),
                            ),
                          ).length;
                          return (
                            <section key={group.id} className="border border-white/10 bg-white/[0.02] p-3">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <div className="text-sm font-semibold text-white/82">{group.name}</div>
                                  <div className="text-[10px] text-white/36">
                                    档案 {completedCount}/{members.length} · 人设 {designCount}/{members.length}
                                  </div>
                                </div>
                                {group.regionId && (
                                  <button
                                    type="button"
                                    onClick={() => void generateRosterProfiles(group.regionId)}
                                    disabled={creatorAnyAiBusy}
                                    className="text-[11px] text-border-gold/78 disabled:opacity-40"
                                  >
                                    生成本区待完成档案
                                  </button>
                                )}
                              </div>
                              <div className="mt-3 grid gap-2 xl:grid-cols-2">
                                {members.map((entry) => {
                                  const profile = findCreatorRosterProfile(entry, editCharacterProfiles);
                                  const isComplete = isCompleteCharacterDossier(profile);
                                  const selectedReferenceId = profile
                                    ? getScenarioCharacterSelectedReferenceId(profile)
                                    : "";
                                  const selectedReference = profile?.referenceImages?.find(
                                    (reference) => reference.id === selectedReferenceId,
                                  );
                                  const designImage = getCharacterReferenceDisplayImage(selectedReference);
                                  const portraitCount = profile
                                    ? countScenarioCharacterReferenceVariants(profile, selectedReferenceId)
                                    : 0;
                                  const portraitTargetCount = profile
                                    ? normalizeCharacterPortraitLibraryTarget(
                                        portraitVariantCountByProfile[profile.id] ||
                                        profile.portraitVariantTargetCount,
                                      )
                                    : CHARACTER_PORTRAIT_LIBRARY_DEFAULT_TARGET;
                                  const isGeneratingDesign =
                                    (characterVisualGeneration?.profileId === profile?.id &&
                                      characterVisualGeneration?.kind === "design") ||
                                    Boolean(
                                      profile &&
                                      characterDesignBatchProgress?.activeProfileIds.includes(profile.id),
                                    );
                                  const isGeneratingPortraits = Boolean(
                                    characterVisualGeneration &&
                                    profile &&
                                    characterVisualGeneration.profileId === profile.id &&
                                    characterVisualGeneration.kind.startsWith("portrait"),
                                  );
                                  const characterDesignResearchMode =
                                    profile?.characterDesignResearchMode === "reference_and_design_notes"
                                      ? "reference_and_design_notes"
                                      : "reference_only";
                                  return (
                                    <article key={entry.id} className="grid min-w-0 grid-cols-[18px_76px_minmax(0,1fr)] gap-2.5 border border-white/8 p-2.5">
                                      <label className={`flex justify-center pt-1 ${isComplete && profile ? "cursor-pointer" : "cursor-not-allowed opacity-35"}`} title={isComplete ? "选择生成或重做人设图" : "先完成人物档案"}>
                                        <input
                                          type="checkbox"
                                          checked={Boolean(profile && selectedCharacterDesignIds.has(profile.id))}
                                          onChange={(event) => {
                                            if (!profile) return;
                                            setSelectedCharacterDesignIds((current) => {
                                              const next = new Set(current);
                                              if (event.target.checked) next.add(profile.id);
                                              else next.delete(profile.id);
                                              return next;
                                            });
                                          }}
                                          disabled={creatorAnyAiBusy || !isComplete || !profile}
                                          className="h-4 w-4 accent-amber-400"
                                          data-testid={`creator-character-design-select-${entry.id}`}
                                        />
                                      </label>
                                      <div className="aspect-[3/4] overflow-hidden border border-white/10 bg-black/25">
                                        {designImage ? (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (profile) setSelectedCharacterProfileId(profile.id);
                                              setImagePreview({
                                                src: designImage,
                                                title: `${entry.name}人设图`,
                                              });
                                            }}
                                            className="h-full w-full cursor-zoom-in"
                                            title="查看人设图"
                                          >
                                            <img src={designImage} alt={`${entry.name}人设图`} className="h-full w-full object-cover object-top" />
                                          </button>
                                        ) : (
                                          <div className="flex h-full flex-col items-center justify-center gap-1 text-white/25">
                                            <User className="h-5 w-5" />
                                            <span className="text-[9px]">尚无人设</span>
                                          </div>
                                        )}
                                      </div>
                                      <div className="min-w-0">
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0">
                                            <div className="truncate text-sm text-white/80">{entry.name}</div>
                                            <div className="truncate text-[10px] text-white/42">{entry.role || "身份待补充"}</div>
                                          </div>
                                          <div className="flex shrink-0 gap-2">
                                            {profile && (
                                              <button
                                                type="button"
                                                onClick={() => setCharacterComposerTargetId(profile.id)}
                                                className="text-[10px] text-white/52 hover:text-white/80"
                                              >
                                                编辑
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => void generateRosterProfiles(undefined, entry.id)}
                                              disabled={creatorAnyAiBusy}
                                              className="text-[10px] text-border-gold/70 disabled:opacity-40"
                                            >
                                              {isComplete ? "重做档案" : profile ? "补全档案" : "生成档案"}
                                            </button>
                                          </div>
                                        </div>
                                        <p className="mt-1 line-clamp-2 text-[10px] leading-5 text-white/42">
                                          {profile?.dossierNotes || profile?.personality || profile?.description || "人物档案还没有完成。"}
                                        </p>
                                        <p className="mt-1 text-[10px] text-white/32">
                                          {profile?.coreSchedule?.length ? `核心作息 ${profile.coreSchedule.length} 段，其余时间自由活动` : "没有固定安排，全天自由活动"}
                                        </p>
                                        <label className="mt-2 flex cursor-pointer items-start gap-2 text-[10px] leading-4 text-white/52">
                                          <input
                                            type="checkbox"
                                            checked={Boolean(profile && researchesCharacter(profile))}
                                            onChange={(event) => {
                                              if (!profile) return;
                                              updateCharacterProfile(profile.id, {
                                                characterDesignWebResearch: event.target.checked,
                                              });
                                            }}
                                            disabled={!creatorWebSearchEnabled || creatorAnyAiBusy || !profile}
                                            className="mt-0.5 h-3.5 w-3.5 accent-amber-300"
                                            data-testid={`creator-character-web-research-${entry.id}`}
                                          />
                                          <span>生成前联网核对角色设定</span>
                                        </label>
                                        <p className="mt-0.5 text-[9px] leading-4 text-white/32">
                                          同人角色可开启。模型会先搜索该角色的现有设计，再生成人设图。
                                        </p>
                                        {Boolean(profile && researchesCharacter(profile)) && (
                                          <div
                                            className="mt-2 grid grid-cols-2 border border-white/10 bg-black/20 p-0.5"
                                            data-testid={`creator-character-research-mode-${entry.id}`}
                                          >
                                            <button
                                              type="button"
                                              onClick={() => updateCharacterProfile(profile.id, {
                                                characterDesignResearchMode: "reference_only",
                                              })}
                                              disabled={creatorAnyAiBusy}
                                              className={`min-w-0 px-2 py-1.5 text-left transition disabled:opacity-40 ${
                                                characterDesignResearchMode === "reference_only"
                                                  ? "bg-border-gold/14 text-border-gold"
                                                  : "text-white/46 hover:bg-white/[0.04] hover:text-white/70"
                                              }`}
                                              data-testid={`creator-character-research-mode-reference-only-${entry.id}`}
                                            >
                                              <span className="block text-[10px] font-semibold">设定优先</span>
                                              <span className="mt-0.5 block text-[9px] leading-4 opacity-70">
                                                人物设定更符合，但画风可能偏移
                                              </span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => updateCharacterProfile(profile.id, {
                                                characterDesignResearchMode: "reference_and_design_notes",
                                              })}
                                              disabled={creatorAnyAiBusy}
                                              className={`min-w-0 px-2 py-1.5 text-left transition disabled:opacity-40 ${
                                                characterDesignResearchMode === "reference_and_design_notes"
                                                  ? "bg-border-gold/14 text-border-gold"
                                                  : "text-white/46 hover:bg-white/[0.04] hover:text-white/70"
                                              }`}
                                              data-testid={`creator-character-research-mode-design-notes-${entry.id}`}
                                            >
                                              <span className="block text-[10px] font-semibold">画风优先</span>
                                              <span className="mt-0.5 block text-[9px] leading-4 opacity-70">
                                                画风一致性更好，但人物设定可能偏移
                                              </span>
                                            </button>
                                          </div>
                                        )}
                                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                          <label
                                            className={`inline-flex min-h-7 items-center gap-1 border border-white/12 bg-white/[0.04] px-2 text-[10px] text-white/68 ${creatorAnyAiBusy ? "cursor-not-allowed opacity-40" : "cursor-pointer hover:border-white/24"}`}
                                            onClick={(event) => {
                                              if (creatorAnyAiBusy) event.preventDefault();
                                            }}
                                          >
                                            <Upload className="h-3 w-3" />上传人设图
                                            <input
                                              type="file"
                                              accept="image/*"
                                              className="hidden"
                                              onChange={(event) => {
                                                const file = event.currentTarget.files?.[0];
                                                event.currentTarget.value = "";
                                                if (!creatorAnyAiBusy) {
                                                  void uploadCharacterDesignReference(entry, file);
                                                }
                                              }}
                                            />
                                          </label>
                                          <label
                                            className={`inline-flex min-h-7 items-center gap-1 border border-sky-300/18 bg-sky-400/[0.06] px-2 text-[10px] text-sky-100/78 ${creatorAnyAiBusy ? "cursor-not-allowed opacity-40" : "cursor-pointer hover:border-sky-200/35"}`}
                                            title="只在 AI 生成人设图时作为人物设计参考，不会成为人设候选或立绘来源"
                                            onClick={(event) => {
                                              if (creatorAnyAiBusy) event.preventDefault();
                                            }}
                                          >
                                            <ImageIcon className="h-3 w-3" />上传设计参考
                                            <input
                                              type="file"
                                              accept="image/*"
                                              multiple
                                              className="hidden"
                                              data-testid={`creator-character-design-source-upload-${entry.id}`}
                                              onChange={(event) => {
                                                const files = Array.from(event.currentTarget.files || []);
                                                event.currentTarget.value = "";
                                                if (!creatorAnyAiBusy) {
                                                  void uploadCharacterDesignSourceReferences(entry, files);
                                                }
                                              }}
                                            />
                                          </label>
                                          <button
                                            type="button"
                                            onClick={() => profile && void handleGenerateCharacterDesign(profile)}
                                            disabled={creatorAnyAiBusy || !isComplete || !profile}
                                            title={isComplete ? "根据人物档案生成人设图" : "先完成人物档案"}
                                            className="inline-flex min-h-7 items-center gap-1 border border-border-gold/24 bg-border-gold/8 px-2 text-[10px] text-border-gold disabled:opacity-35"
                                          >
                                            {isGeneratingDesign ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                                            {designImage ? "再生成人设" : "AI 生成人设"}
                                          </button>
                                          {profile && (
                                            <label
                                              className={`inline-flex min-h-7 items-center gap-1 border border-white/12 bg-white/[0.04] px-2 text-[10px] text-white/60 ${selectedReferenceId ? "cursor-pointer" : "cursor-not-allowed opacity-40"}`}
                                              title={selectedReferenceId ? "选择后批量生成这个人物的互动立绘" : "先上传或生成人设图"}
                                            >
                                              <input
                                                type="checkbox"
                                                checked={selectedCharacterPortraitIds.has(profile.id)}
                                                onChange={(event) => setSelectedCharacterPortraitIds((current) => {
                                                  const next = new Set(current);
                                                  if (event.target.checked) next.add(profile.id);
                                                  else next.delete(profile.id);
                                                  return next;
                                                })}
                                                disabled={creatorAnyAiBusy || !selectedReferenceId}
                                                className="h-3.5 w-3.5 accent-sky-300"
                                                aria-label={`${entry.name}选择互动立绘`}
                                              />
                                              批量立绘
                                            </label>
                                          )}
                                          {profile && selectedReference && (import.meta.env.DEV || effectiveScenario?.characterAnimations?.some(b => b.characterId === profile.id)) && (
                                            <button type="button"
                                              onClick={() => setAnimationSource({
                                                image: selectedReference.cutoutImage || selectedReference.image, name: profile.name,
                                                characterId: profile.id, portraitId: selectedReference.id, portraitKind: "reference",
                                                binding: effectiveScenario?.characterAnimations?.find(b => b.characterId === profile.id && b.portraitId === selectedReference.id && b.portraitKind === "reference"),
                                              })}
                                              disabled={creatorAnyAiBusy}
                                              className="inline-flex min-h-7 items-center gap-1 border border-sky-300/20 bg-sky-400/8 px-2 text-[10px] text-sky-100 disabled:opacity-35"
                                              data-testid={`creator-character-animation-${profile.id}`}>
                                              <Sparkles className="h-3 w-3" />动态立绘
                                            </button>
                                          )}
                                          {profile && (
                                              <label className="inline-flex min-h-7 items-center gap-1 border border-white/12 bg-white/[0.04] px-2 text-[10px] text-white/60">
                                                差分目标
                                                <select
                                                  value={portraitTargetCount}
                                                  onChange={(event) => {
                                                    const nextCount = normalizeCharacterPortraitLibraryTarget(event.target.value);
                                                    setPortraitVariantCountByProfile((current) => ({ ...current, [profile.id]: nextCount }));
                                                    updateCharacterProfile(profile.id, { portraitVariantTargetCount: nextCount });
                                                  }}
                                                  disabled={creatorAnyAiBusy}
                                                  className="h-5 bg-black/35 text-center text-[10px] text-white outline-none"
                                                  aria-label={`${entry.name}差分目标数量`}
                                                >
                                                  {CHARACTER_PORTRAIT_LIBRARY_TARGET_OPTIONS.map((option) => (
                                                    <option key={option} value={option}>{option}</option>
                                                  ))}
                                                </select>
                                              </label>
                                          )}
                                          <button
                                            type="button"
                                             onClick={() => profile && void handleGenerateCharacterPortraitLibrary(profile, selectedReferenceId)}
                                            disabled={creatorAnyAiBusy || !profile || !selectedReferenceId}
                                            title={selectedReferenceId ? `补齐到 ${portraitTargetCount} 张差分；加上人设平静图共 ${portraitTargetCount + 1} 张` : "先上传或生成人设图"}
                                            className="inline-flex min-h-7 items-center gap-1 border border-sky-300/20 bg-sky-400/8 px-2 text-[10px] text-sky-100 disabled:opacity-35"
                                          >
                                            {isGeneratingPortraits ? <RefreshCw className="h-3 w-3 animate-spin" /> : <ImageIcon className="h-3 w-3" />}
                                            {isGeneratingPortraits
                                               ? `${characterVisualGeneration?.completed || 0}/${characterVisualGeneration?.total || 1}`
                                              : portraitCount
                                                ? `补齐差分（${portraitCount}/${portraitTargetCount}）`
                                                : `生成 ${portraitTargetCount} 张差分`}
                                          </button>
                                        </div>
                                        {profile && (profile.designReferenceImages || []).length > 0 && (
                                          <div
                                            className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1"
                                            data-testid={`creator-character-design-source-list-${profile.id}`}
                                          >
                                            <span className="shrink-0 text-[9px] text-sky-100/45">生成人设用</span>
                                            {(profile.designReferenceImages || []).map((reference) => (
                                              <div key={reference.id} className="relative h-12 w-9 shrink-0">
                                                <button
                                                  type="button"
                                                  onClick={() => setImagePreview({
                                                    src: reference.image,
                                                    title: `${entry.name}的人物设计参考图`,
                                                    description: "只在 AI 生成人设时使用，不会进入立绘库。",
                                                  })}
                                                  disabled={creatorAnyAiBusy}
                                                  className="h-12 w-9 overflow-hidden border border-sky-200/24 bg-black/25 opacity-80 hover:opacity-100 disabled:opacity-35"
                                                  title="查看人物设计参考图"
                                                >
                                                  <img
                                                    src={reference.image}
                                                    alt={reference.note || `${entry.name}人物设计参考`}
                                                    className="h-full w-full object-cover object-top"
                                                    draggable={false}
                                                  />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => updateCharacterProfile(
                                                    profile.id,
                                                    removeScenarioCharacterDesignReference(profile, reference.id),
                                                  )}
                                                  disabled={creatorAnyAiBusy}
                                                  className="absolute -right-1 -top-1 bg-black/80 p-0.5 text-white/60 hover:bg-red-700 hover:text-white disabled:opacity-35"
                                                  title="删除这张人物设计参考图"
                                                >
                                                  <X className="h-2.5 w-2.5" />
                                                </button>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                        {profile && (
                                          <label className="mt-2 block">
                                            <span className="mb-1 block text-[10px] text-white/42">状态偏好（可不填）</span>
                                            <textarea
                                              rows={2}
                                              value={portraitVariantRequestByProfile[profile.id] || ""}
                                              onChange={(event) => setPortraitVariantRequestByProfile((current) => ({
                                                ...current,
                                                [profile.id]: event.target.value,
                                              }))}
                                              disabled={creatorAnyAiBusy}
                                              className="w-full resize-y border border-white/10 bg-black/24 px-2 py-1.5 text-[10px] leading-4 text-white outline-none placeholder:text-white/22 focus:border-border-gold/40 disabled:opacity-45"
                                              placeholder="例如：优先日常交流和恋爱氛围；状态名称使用简短通用词。"
                                              data-testid={`creator-character-portrait-drafts-${profile.id}`}
                                            />
                                          </label>
                                        )}
                                        {profile && (profile.referenceImages || []).length > 0 && (
                                          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" data-testid={`creator-character-reference-candidates-${profile.id}`}>
                                            {(profile.referenceImages || []).map((reference) => {
                                              const selected = reference.id === selectedReferenceId;
                                              return (
                                                <div key={reference.id} className="relative h-12 w-9 shrink-0">
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      updateCharacterProfile(
                                                        profile.id,
                                                        confirmCreatorCharacterDesign(profile, reference.id),
                                                      )
                                                    }
                                                    disabled={creatorAnyAiBusy}
                                                    className={`h-12 w-9 overflow-hidden border bg-black/25 ${
                                                      selected
                                                        ? "border-border-gold/70"
                                                        : "border-white/10 opacity-65 hover:border-border-gold/35 hover:opacity-100"
                                                    }`}
                                                    title={selected ? "当前采用的人设图" : "设为当前人设图"}
                                                  >
                                                    <img
                                                      src={getCharacterReferenceDisplayImage(reference)}
                                                      alt={reference.note || `${entry.name}人设候选`}
                                                      className="h-full w-full object-cover object-top"
                                                      draggable={false}
                                                    />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      updateCharacterProfile(
                                                        profile.id,
                                                        removeScenarioCharacterReference(profile, reference.id),
                                                      )
                                                    }
                                                    disabled={creatorAnyAiBusy}
                                                    className="absolute -right-1 -top-1 bg-black/80 p-0.5 text-white/60 hover:bg-red-700 hover:text-white disabled:opacity-35"
                                                    title="删除这张人设图"
                                                  >
                                                    <X className="h-2.5 w-2.5" />
                                                  </button>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                        {profile && (profile.referenceImages || []).length > 0 && (
                                          <details
                                            className="group/portrait-library mt-2 border-t border-white/8 pt-2"
                                            data-testid={`creator-character-portrait-library-${profile.id}`}
                                          >
                                            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1 text-[10px] text-white/58 [&::-webkit-details-marker]:hidden">
                                              <span className="inline-flex items-center gap-1.5">
                                                <ChevronDown className="h-3 w-3 transition-transform group-open/portrait-library:rotate-180" />
                                                立绘差分库
                                              </span>
                                              <span className="text-white/34">
                                                {(profile.portraitVariants || []).length} 张差分 · 每套人设另含 1 张平静立绘
                                              </span>
                                            </summary>
                                            <div className="mt-2 space-y-2" data-testid="creator-character-portrait-reference-groups">
                                              {(profile.referenceImages || []).map((reference, referenceIndex) => {
                                                const referenceVariants = getScenarioCharacterReferenceVariants(profile, reference.id);
                                                const actionGroups = getScenarioCharacterPortraitActionGroups(referenceVariants);
                                                const isCurrentReference = reference.id === selectedReferenceId;
                                                return (
                                                  <details
                                                    key={reference.id}
                                                    defaultOpen={isCurrentReference}
                                                    className="group/reference border border-white/10 bg-black/18"
                                                    data-testid="creator-character-portrait-reference-group"
                                                  >
                                                    <summary className="flex cursor-pointer list-none items-center gap-2 p-2 [&::-webkit-details-marker]:hidden">
                                                      <img
                                                        src={getCharacterReferenceDisplayImage(reference)}
                                                        alt={reference.note || `${entry.name}人设 ${referenceIndex + 1}`}
                                                        className="h-10 w-8 shrink-0 border border-white/10 object-cover object-top"
                                                        draggable={false}
                                                      />
                                                      <span className="min-w-0 flex-1">
                                                        <span className="block break-words text-[10px] font-semibold leading-4 text-white/72">
                                                          {reference.note?.trim() || `人设 ${referenceIndex + 1}`}
                                                        </span>
                                                        <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[9px] text-white/34">
                                                          {isCurrentReference && <span className="text-border-gold/78">当前人设</span>}
                                                          <span>{referenceVariants.length} 张差分 · 共 {referenceVariants.length + 1} 张立绘</span>
                                                        </span>
                                                      </span>
                                                      <ChevronDown className="h-3 w-3 shrink-0 text-white/32 transition-transform group-open/reference:rotate-180" />
                                                    </summary>
                                                    <div className="space-y-3 border-t border-white/8 p-2">
                                                      {actionGroups.length > 0 ? actionGroups.map((actionGroup) => {
                                                        const canRegenerate = Boolean(actionGroup.statePairId && actionGroup.variants.length >= 1 && actionGroup.variants.length <= 2);
                                                        return (
                                                        <section key={actionGroup.id} data-testid="creator-character-portrait-action-group">
                                                          <div className="mb-1.5 flex items-center justify-between gap-2">
                                                            <h5 className="min-w-0 break-words text-[10px] font-semibold leading-4 text-white/58">
                                                              {actionGroup.label}
                                                            </h5>
                                                            <div className="flex shrink-0 items-center gap-1">
                                                              <span className="text-[9px] text-white/28">{actionGroup.variants.length} 张</span>
                                                              {canRegenerate && (
                                                                <button
                                                                  type="button"
                                                                  onClick={() => void handleRegenerateCharacterPortraitStatePair(profile, reference.id, actionGroup)}
                                                                  disabled={creatorAnyAiBusy}
                                                                  className="inline-flex h-5 items-center gap-0.5 border border-sky-200/16 px-1 text-[8px] text-sky-100/60 hover:border-sky-200/34 hover:text-sky-50 disabled:opacity-35"
                                                                  title="直接根据当前人设重做这两张状态"
                                                                  data-testid="creator-character-redo-state-pair"
                                                                >
                                                                  <RefreshCw className="h-2.5 w-2.5" />重做
                                                                </button>
                                                              )}
                                                              <button
                                                                type="button"
                                                                onClick={() => removeCharacterPortraitActionGroup(profile.id, actionGroup)}
                                                                disabled={creatorAnyAiBusy}
                                                                className="inline-flex h-5 w-5 items-center justify-center border border-red-200/12 text-red-100/48 hover:border-red-200/30 hover:text-red-100 disabled:opacity-35"
                                                                title="删除整个状态组"
                                                              >
                                                                <Trash2 className="h-2.5 w-2.5" />
                                                              </button>
                                                            </div>
                                                          </div>
                                                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                                                            {actionGroup.variants.map((variant) => (
                                                              <div key={variant.id} className="group/portrait-variant relative min-w-0">
                                                              <button
                                                                type="button"
                                                                onClick={() => setImagePreview({
                                                                  src: getCharacterReferenceDisplayImage(variant),
                                                                  title: `${entry.name}：${variant.label || variant.mood || "立绘"}`,
                                                                  description: variant.note || variant.mood,
                                                                })}
                                                                className="w-full min-w-0 border border-white/10 bg-white/[0.025] p-1.5 text-left transition hover:border-border-gold/32 hover:bg-white/[0.045]"
                                                                title="查看立绘大图"
                                                                data-testid="creator-character-portrait-variant"
                                                              >
                                                                <span className="block aspect-[3/4] overflow-hidden bg-black/24">
                                                                  <img
                                                                    src={getCharacterReferenceDisplayImage(variant)}
                                                                    alt={variant.label || variant.mood || "立绘差分"}
                                                                    className="h-full w-full object-contain object-bottom"
                                                                    loading="lazy"
                                                                    decoding="async"
                                                                    draggable={false}
                                                                  />
                                                                </span>
                                                                <span className="mt-1.5 flex items-start gap-1">
                                                                  <span className={`shrink-0 border px-1 py-0.5 text-[8px] leading-none ${
                                                                    variant.variantRole === "state"
                                                                      ? "border-sky-300/24 text-sky-100/70"
                                                                      : "border-white/12 text-white/42"
                                                                  }`}>
                                                                    {variant.variantRole === "state" ? "状态" : "旧差分"}
                                                                  </span>
                                                                  <span className="min-w-0 break-words text-[9px] leading-4 text-white/64">
                                                                    {variant.label || variant.mood || "未命名"}
                                                                  </span>
                                                                </span>
                                                              </button>
                                                              <button
                                                                type="button"
                                                                onClick={() => removeCharacterPortraitVariant(profile.id, variant.id)}
                                                                disabled={creatorAnyAiBusy}
                                                                className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center bg-red-950/80 text-red-100/72 opacity-0 transition hover:bg-red-700 group-hover/portrait-variant:opacity-100 disabled:opacity-35"
                                                                title="删除这张立绘"
                                                              >
                                                                <X className="h-2.5 w-2.5" />
                                                              </button>
                                                              </div>
                                                            ))}
                                                          </div>
                                                        </section>
                                                        );
                                                      }) : (
                                                        <div className="py-4 text-center text-[10px] text-white/32">
                                                          这张人设下还没有立绘差分。
                                                        </div>
                                                      )}
                                                    </div>
                                                  </details>
                                                );
                                              })}
                                            </div>
                                          </details>
                                        )}
                                        {selectedReference?.researchSources?.length ? (
                                          <details className="mt-2 text-[9px] leading-4 text-white/38">
                                            <summary className="cursor-pointer text-white/48">
                                              联网参考 {selectedReference.researchSources.length} 个来源
                                              {typeof selectedReference.researchImageCount === "number"
                                                ? ` · ${selectedReference.researchImageCount} 张图片已送入模型`
                                                : ""}
                                            </summary>
                                            <div className="mt-1 space-y-1">
                                              {selectedReference.researchSources.map((source) => (
                                                <a
                                                  key={source.url}
                                                  href={source.url}
                                                  target="_blank"
                                                  rel="noreferrer"
                                                  className="block truncate text-sky-200/65 hover:text-sky-100"
                                                >
                                                  {source.title || source.url}
                                                </a>
                                              ))}
                                            </div>
                                          </details>
                                        ) : null}
                                        {selectedReference?.researchReferenceDiagnostics?.length ? (
                                          <details className="mt-2 text-[9px] leading-4 text-amber-100/45">
                                            <summary className="cursor-pointer text-amber-100/58">
                                              另有 {selectedReference.researchReferenceDiagnostics.length} 个联网图片候选下载失败
                                            </summary>
                                            <div className="mt-1 space-y-1">
                                              {selectedReference.researchReferenceDiagnostics.map((item, index) => (
                                                <div key={`${item.attempt}-${item.url}-${index}`} className="break-all">
                                                  第 {item.attempt} 轮 · {item.url} · {item.reason}
                                                </div>
                                              ))}
                                            </div>
                                          </details>
                                        ) : null}
                                        {selectedReference?.researchFallbackToTextOnly ? (
                                          <p className="mt-2 text-[9px] leading-4 text-amber-100/58">
                                            {characterResearchReceipt(selectedReference)}
                                          </p>
                                        ) : null}
                                      </div>
                                    </article>
                                  );
                                })}
                              </div>
                            </section>
                          );
                        })}
                      </div>
                      {!editCharacterRoster.length && <div className="border border-dashed border-white/12 px-4 py-8 text-center text-sm text-white/36">点击上方“设计人物与活动安排”，系统会先根据第三步的真实地点建立人物名单和活动分布。</div>}
                      {characterVisualGenerationError && (
                        <div className="border border-red-300/20 bg-red-500/10 px-3 py-2 text-[11px] leading-5 text-red-100/82">
                          {characterVisualGenerationError}
                        </div>
                      )}
                    </section>
                  )}

                  {creatorGuideStep === 3 && (
                    <section className="space-y-4">
                      <div>
                        <h4 className="text-base font-semibold text-white">{viewingScenario?.creativeBrief?.worldDesignSceneLinks ? "场景与地图美术" : "具体地点、连接与场景图片"}</h4>
                        {!viewingScenario?.creativeBrief?.worldDesignSceneLinks && <p className="mt-1 text-xs leading-5 text-white/45">按顺序完成地点与连接、场景生成和空世界检查；后一段会在前一段完成后解锁。</p>}
                      </div>
                      <label className="block border-y border-white/10 py-3" data-testid="creator-location-design-requirement">
                        <span className="block text-sm font-semibold text-white/82">作者的地点设计要求（可不填）</span>
                        <span className="mt-1 block text-[11px] leading-5 text-white/42">已确认的区域位置与空间关系保持不变。</span>
                        <textarea
                          rows={3}
                          value={editLocationDesignGuide}
                          onChange={(event) => setEditLocationDesignGuide(event.target.value)}
                          disabled={creatorAnyAiBusy}
                          className="mt-3 w-full resize-y border border-white/10 bg-[#0a0b0d] px-3 py-2 text-xs leading-5 text-white outline-none placeholder:text-white/24 focus:border-border-gold/45 disabled:opacity-45"
                          placeholder="例如：地点要符合区域本来的作用；优先设计居民会实际使用的空间；不要为了凑数量重复相似地点；连接要自然合理。"
                        />
                      </label>
                      {!viewingScenario?.creativeBrief?.worldDesignSceneLinks && <div className="flex flex-col gap-3 border-b border-white/10 pb-3 sm:flex-row sm:items-end sm:justify-between" data-testid="creator-region-location-count-range">
                        <div>
                          <div className="text-sm font-semibold text-white/82">每个区域希望有多少个场景</div>
                          <p className="mt-1 text-[11px] leading-5 text-white/42">文字模型会按区域实际内容，在这个范围内选择合适数量。已有地点不会因为修改范围而被删除。</p>
                        </div>
                        <div className="flex shrink-0 items-end gap-2">
                          <label>
                            <span className="mb-1 block text-[10px] text-white/38">最少</span>
                            <CountInput
                              id="creator-region-location-count-min"
                              min={MIN_CREATOR_REGION_LOCATION_COUNT}
                              max={MAX_CREATOR_REGION_LOCATION_COUNT}
                              value={editRegionLocationCountMin}
                              onChange={(value) => changeRegionLocationCountRange(
                                value,
                                Math.max(value, editRegionLocationCountMax),
                              )}
                            />
                          </label>
                          <span className="pb-2.5 text-xs text-white/30">到</span>
                          <label>
                            <span className="mb-1 block text-[10px] text-white/38">最多</span>
                            <CountInput
                              id="creator-region-location-count-max"
                              min={MIN_CREATOR_REGION_LOCATION_COUNT}
                              max={MAX_CREATOR_REGION_LOCATION_COUNT}
                              value={editRegionLocationCountMax}
                              onChange={(value) => changeRegionLocationCountRange(
                                Math.min(editRegionLocationCountMin, value),
                                value,
                              )}
                            />
                          </label>
                        </div>
                      </div>}
                      <div data-testid="creator-illustrated-map-art-guide">
                        <CreatorArtStyleShortcut label="场景画风" prompt={editImagePrompt} onOpen={() => openArtStyleEditor("scene")} />
                        <CreatorArtStyleShortcut label="大地图画风" prompt={editIllustratedMapArtGuide} image={editIllustratedMapArtReferenceImage || undefined} onOpen={() => openArtStyleEditor("map")} />
                        <h5 className="mt-4 text-xs font-semibold text-white/70">指定首块地图</h5>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border border-white/12 bg-white/[0.035] px-3 text-xs text-white/64 hover:text-white">
                            <Upload className="h-3.5 w-3.5" />上传绘卷锚图
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              disabled={creatorAnyAiBusy}
                              onChange={(event) => {
                                void addIllustratedMapStyleReference(event.currentTarget.files?.[0]);
                                event.currentTarget.value = "";
                              }}
                              data-testid="creator-illustrated-map-style-reference-upload"
                            />
                          </label>
                          {editIllustratedMapStyleReferenceImage && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditIllustratedMapStyleReferenceImage("");
                                saveIllustratedMapStyleReferenceSnapshot("");
                              }}
                              disabled={creatorAnyAiBusy}
                              className="inline-flex min-h-9 items-center gap-1.5 border border-red-200/18 bg-red-400/[0.06] px-3 text-xs text-red-100/75 hover:text-red-50 disabled:opacity-40"
                            >
                              <X className="h-3.5 w-3.5" />移除锚图
                            </button>
                          )}
                        </div>
                        {editIllustratedMapStyleReferenceImage ? (
                          <div className="mt-3 flex items-start gap-3 border border-white/10 bg-black/20 p-2">
                            <button
                              type="button"
                              onClick={() => setImagePreview({
                                src: editIllustratedMapStyleReferenceImage,
                                title: "绘卷锚图",
                              })}
                              className="h-28 w-44 shrink-0 overflow-hidden border border-cyan-200/35 bg-black/30"
                              title="查看绘卷锚图大图"
                            >
                              <img
                                src={editIllustratedMapStyleReferenceImage}
                                alt="绘卷锚图"
                                className="h-full w-full object-cover"
                                draggable={false}
                              />
                            </button>
                            <div className="min-w-0 pt-1 text-[11px] leading-5 text-white/48">
                              这张图只会直接成为选定锚点区域的第一张地图。后续区域只读取真实邻边，不会再把锚图作为第二张画风参考提交给图片模型。
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3 border border-dashed border-white/10 px-3 py-2 text-[11px] leading-5 text-white/30">
                            尚未设置绘卷锚图；没有锚图时，各地图层会从文字画风生成自己的第一张地图。
                          </div>
                        )}
                      </div>
                      <ol className="divide-y divide-white/8 border-y border-white/10" data-testid="creator-scene-build-sequence">
                        <li className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 py-4 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto]">
                          <span className={`flex h-9 w-9 items-center justify-center border text-sm font-bold ${creatorConnectionsReady ? "border-emerald-300/35 bg-emerald-400/10 text-emerald-200" : "border-border-gold/30 bg-border-gold/8 text-border-gold"}`}>1</span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-semibold text-white">
                              {viewingScenario?.creativeBrief?.worldDesignSceneLinks ? "场景画面说明" : "地点与连接"}
                              {creatorConnectionsReady && <CheckCircle2 className="h-4 w-4 text-emerald-300" />}
                            </div>
                            {!viewingScenario?.creativeBrief?.worldDesignSceneLinks && <p className="mt-1 text-xs leading-5 text-white/45">已有地点文字会直接保留；每个区域分别按地点语义规划内部动线和邻区入口，程序只验收并配对区域端点，不重铺模型已经安排的内部路线。</p>}
                            <p className={`mt-1 text-[11px] leading-5 ${creatorConnectionsReady ? "text-emerald-200/70" : creatorLocationsReady ? "text-white/35" : "text-white/30"}`}>
                              {creatorMapOperation === "all" || creatorMapOperation === "connections"
                                ? viewingScenario?.creativeBrief?.worldDesignSceneLinks ? "正在准备画面说明..." : "正在设计地点并整理连接..."
                                : creatorConnectionsReady
                                  ? creatorSceneDesignReady
                                    ? "具体地点路线和全景画面说明已经就绪"
                                    : "具体地点与路线已经就绪，还需补齐全景画面说明"
                                  : creatorLocationDesignIssues[0] || creatorConnectionIssueDisplay.summary || "等待设计地点与连接"}
                            </p>
                            {!creatorConnectionsReady && creatorConnectionIssueDisplay.detail && (
                              <p className="mt-1 text-[10px] leading-5 text-white/28">{creatorConnectionIssueDisplay.detail}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void prepareCreatorLocationsAndRoutes("", "all", {
                                forceRegenerate: !viewingScenario?.creativeBrief?.worldDesignSceneLinks,
                              });
                            }}
                            disabled={creatorAnyAiBusy || editMapRegions.length === 0}
                            title={viewingScenario?.creativeBrief?.worldDesignSceneLinks ? "准备已确认场景的画面说明" : "各区域并发规划自然动线，程序只配对区域入口"}
                            className="col-start-2 inline-flex min-h-10 w-full items-center justify-center gap-2 border border-border-gold/30 bg-border-gold/10 px-4 text-sm font-semibold text-border-gold disabled:opacity-40 sm:col-start-3 sm:min-w-[190px]"
                            data-testid="creator-design-locations-and-routes"
                          >
                            <Sparkles className={`h-4 w-4 ${creatorMapOperation === "all" || creatorMapOperation === "connections" ? "animate-pulse" : ""}`} />
                            {creatorMapOperation === "all" || creatorMapOperation === "connections"
                              ? viewingScenario?.creativeBrief?.worldDesignSceneLinks ? "正在准备画面说明..." : "正在设计地点与连接..."
                              : viewingScenario?.creativeBrief?.worldDesignSceneLinks ? "准备画面说明" : "设计地点与连接"}
                          </button>
                        </li>
                        <li className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 py-4 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto]">
                          <span className={`flex h-9 w-9 items-center justify-center border text-sm font-bold ${creatorScenePreviewReady ? "border-emerald-300/35 bg-emerald-400/10 text-emerald-200" : creatorSceneDesignReady ? "border-sky-300/35 bg-sky-400/10 text-sky-100" : "border-white/12 bg-white/[0.03] text-white/30"}`}>2</span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-semibold text-white">
                              全景、绘卷与入口
                              {creatorScenePreviewReady && <CheckCircle2 className="h-4 w-4 text-emerald-300" />}
                            </div>
                             <p className="mt-1 text-xs leading-5 text-white/45">地点与连接确认后，按已勾选区域生成 360 全景、区域绘卷和双向入口热点。</p>
                            <p className={`mt-1 text-[11px] leading-5 ${creatorScenePreviewReady ? "text-emerald-200/70" : creatorSceneDesignReady ? "text-sky-100/60" : "text-white/30"}`}>
                              {isGeneratingOpeningWorldPackage || isGeneratingSelectedRegions
                                ? openingWorldGenerationMessage || "正在生成场景与地图..."
                                : creatorScenePreviewReady
                                  ? `已完成 ${creatorWizardGeneratedSceneCount} 个场景和 ${creatorWizardIllustratedMapCount} 张区域绘卷`
                                    : creatorSceneDesignReady
                                    ? creatorConnectionIssues.length
                                      ? "连接仍有待补齐，但已具备生图所需内容，可以开始生成"
                                      : "地点连接已确认，可以开始生成"
                                    : creatorConnectionsReady
                                      ? creatorSceneDesignIssueDisplay.summary || "等待全景画面说明"
                                      : "等待第 1 段完成"}
                            </p>
                          </div>
                          <div className="col-start-2 flex w-full flex-col gap-2 sm:col-start-3 sm:min-w-[190px]">
                            <button
                              type="button"
                              onClick={() => void generateCreatorScenesAndMaps(Array.from(selectedRegionIds))}
                              disabled={creatorAnyAiBusy || !creatorSceneDesignReady || selectedCreatorSceneRegions.length === 0}
                              title={creatorSceneDesignReady
                                ? creatorConnectionIssues.length
                                  ? "连接仍有待补齐，但可以先生成已勾选区域的全景与绘卷地图"
                                  : selectedCreatorSceneBatch?.description
                                : creatorSceneDesignIssueDisplay.summary}
                              className="inline-flex min-h-10 w-full items-center justify-center gap-2 border border-sky-300/30 bg-sky-400/10 px-4 text-sm font-semibold text-sky-100 disabled:opacity-40"
                              data-testid="creator-generate-scenes-maps"
                            >
                              <ImageIcon className={`h-4 w-4 ${isGeneratingOpeningWorldPackage || (isGeneratingSelectedRegions && !isGeneratingIllustratedMapsOnly) ? "animate-pulse" : ""}`} />
                              {isGeneratingOpeningWorldPackage || (isGeneratingSelectedRegions && !isGeneratingIllustratedMapsOnly)
                                ? "正在处理所选区域素材..."
                                : selectedCreatorSceneBatch?.label || "生成所选区域素材"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void regenerateCreatorIllustratedMapsOnly()}
                              disabled={creatorAnyAiBusy || editMapRegions.length === 0 || editPresetLocations.length === 0}
                              title={selectedRegionIds.size
                                ? "重画已勾选区域所在的完整地图层；保留全景、入口、连接、人物和互动"
                                : "只重画全部区域绘卷；保留全景、入口、连接、人物和互动"}
                              className="inline-flex min-h-9 w-full items-center justify-center gap-2 border border-border-gold/28 bg-border-gold/[0.07] px-4 text-xs font-semibold text-border-gold disabled:opacity-40"
                              data-testid="creator-regenerate-illustrated-maps-only"
                            >
                              <Map className={`h-3.5 w-3.5 ${isGeneratingIllustratedMapsOnly ? "animate-pulse" : ""}`} />
                              {isGeneratingIllustratedMapsOnly
                                ? "正在只重画绘卷..."
                                : selectedRegionIds.size
                                  ? "只重画所选地图层"
                                  : "只重画全部绘卷"}
                            </button>
                          </div>
                        </li>
                        <li className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 py-4 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto]">
                          <span className={`flex h-9 w-9 items-center justify-center border text-sm font-bold ${creatorScenePreviewReady ? "border-emerald-300/35 bg-emerald-400/10 text-emerald-200" : "border-white/12 bg-white/[0.03] text-white/30"}`}>3</span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-semibold text-white">空场景检查</div>
                            <p className="mt-1 text-xs leading-5 text-white/45">全部图片和入口通过检查后，进入没有人物的世界实际行走。</p>
                            <p className={`mt-1 text-[11px] leading-5 ${creatorScenePreviewReady || creatorPreviewableRegionIds.length > 0 ? "text-emerald-200/70" : "text-white/30"}`}>
                              {creatorScenePreviewReady
                                ? "场景与双向入口已经就绪，可以进入检查"
                                : creatorPreviewableRegionIds.length > 0
                                  ? `已有 ${creatorPreviewableRegionIds.length} 个区域可以单独进入检查`
                                : creatorSceneDesignReady
                                  ? creatorScenePreviewIssues[0] || "等待第 3 段完成"
                                  : "等待前 3 段完成"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => startCreatorScenePreview(
                              creatorScenePreviewReady ? undefined : preferredCreatorPreviewRegionId,
                            )}
                            disabled={creatorAnyAiBusy || (!creatorScenePreviewReady && !preferredCreatorPreviewRegionId)}
                            title={creatorScenePreviewReady
                              ? "进入全世界空场景检查地图与入口"
                              : preferredCreatorPreviewRegionId
                                ? "进入一个已经完成的区域检查"
                                : creatorScenePreviewIssues[0] || "请先完成至少一个区域"}
                            className="col-start-2 inline-flex min-h-10 w-full items-center justify-center gap-2 border border-emerald-300/30 bg-emerald-400/10 px-4 text-sm font-semibold text-emerald-100 disabled:opacity-30 sm:col-start-3 sm:min-w-[190px]"
                            data-testid="creator-preview-empty-scenes"
                          >
                            <DoorOpen className="h-4 w-4" />
                            {creatorScenePreviewReady ? "进入空场景检查" : "进入已完成区域"}
                          </button>
                        </li>
                      </ol>
                      <div className="text-[11px] leading-5 text-white/42">成功素材会保存；失败项可继续补齐，旧图保留到替换成功。</div>
                      {(mapBlueprintMessage || mapBlueprintError) && (
                        <div className={`border px-3 py-2 text-xs leading-5 ${mapBlueprintError ? "border-red-300/20 bg-red-500/10 text-red-100/82" : "border-border-gold/18 bg-border-gold/8 text-border-gold/82"}`}>
                          {mapBlueprintError || mapBlueprintMessage}
                        </div>
                      )}
                      {creatorLocationChangeIds.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border border-amber-300/20 bg-amber-400/[0.06] px-3 py-3 text-xs leading-5 text-amber-100/78">
                          <span>地点列表刚刚发生修改。区域关系没有变化；只需重新整理受影响连接和相关图片句。</span>
                          <button
                            type="button"
                            onClick={() => void refreshCreatorLocationChanges()}
                            disabled={creatorAnyAiBusy}
                            className="inline-flex min-h-8 items-center gap-1.5 border border-amber-200/30 bg-amber-300/10 px-3 text-[11px] font-semibold text-amber-100 disabled:opacity-40"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingCreatorLocationChanges ? "animate-spin" : ""}`} />
                            {isRefreshingCreatorLocationChanges ? "正在整理受影响内容..." : "重新整理受影响连接"}
                          </button>
                        </div>
                      )}
                      <div className="flex flex-col gap-3 border-y border-white/10 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid="creator-scene-region-selection">
                        <div className="text-xs leading-5 text-white/58">
                          已勾选 <strong className="text-white">{selectedCreatorSceneRegions.length}</strong> 个区域，共 {selectedCreatorSceneLocationCount} 个地点。
                          {isGeneratingOpeningWorldPackage || (isGeneratingSelectedRegions && !isGeneratingIllustratedMapsOnly)
                            ? "本批素材处理中，成功结果会保存。"
                            : selectedCreatorSceneBatch?.description}
                        </div>
                        <div className="flex shrink-0 items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => setSelectedRegionIds(new Set(editMapRegions.map((region) => region.id)))}
                            disabled={creatorAnyAiBusy || editMapRegions.length === 0}
                            title="选择全部区域"
                            data-testid="creator-select-all-regions"
                            className="text-sky-200/78 hover:text-sky-100 disabled:opacity-35"
                          >
                            全选
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedRegionIds(new Set())}
                            disabled={creatorAnyAiBusy || selectedCreatorSceneRegions.length === 0}
                            title="取消全部区域选择"
                            data-testid="creator-clear-region-selection"
                            className="text-white/48 hover:text-white/80 disabled:opacity-35"
                          >
                            清空
                          </button>
                        </div>
                      </div>
                      <div className="divide-y divide-white/8 border-y border-white/10" data-testid="creator-step-three-regions">
                        {editMapRegions.map((region) => {
                          const regionLocations = editPresetLocations.filter(
                            (location) => location.regionId === region.id,
                          );
                          const visualBriefCount = regionLocations.filter(
                            isLocationVisualBriefReady,
                          ).length;
                          const isGeneratingBriefs = visualBriefRegionId === region.id;
                          const isExpanded = expandedCreatorRegionIds.has(region.id);
                          const isSelectedForSceneGeneration = selectedRegionIds.has(region.id);
                          const regionSceneReady = Boolean(creatorRegionReadiness?.get(region.id)?.sceneReady);
                          const regionMapReady = creatorIllustratedRegionIds.has(region.id);
                          const regionPreviewReady = creatorRegionScenePreviewIssues?.get(region.id)?.length === 0;
                          return (
                            <section key={region.id} data-testid={`creator-step-three-region-${region.id}`}>
                              <div className="flex min-h-14 w-full items-center gap-3 px-1 py-3">
                                <input
                                  type="checkbox"
                                  checked={isSelectedForSceneGeneration}
                                  onChange={(event) => setSelectedRegionIds((current) => {
                                    const next = new Set(current);
                                    if (event.target.checked) next.add(region.id);
                                    else next.delete(region.id);
                                    return next;
                                  })}
                                  disabled={creatorAnyAiBusy}
                                  aria-label={`选择生成${region.name}`}
                                  className="h-4 w-4 shrink-0 accent-sky-300"
                                  data-testid={`creator-scene-region-select-${region.id}`}
                                />
                                <button
                                  type="button"
                                  onClick={() => setExpandedCreatorRegionIds((current) => {
                                    const next = new Set(current);
                                    if (next.has(region.id)) next.delete(region.id);
                                    else next.add(region.id);
                                    return next;
                                  })}
                                  aria-expanded={isExpanded}
                                  className="flex min-w-0 flex-1 items-center justify-between gap-4 text-left"
                                >
                                  <span className="min-w-0">
                                    <span className="flex items-center gap-2 truncate text-sm font-semibold text-white/82">
                                      {region.name}
                                      {regionSceneReady && regionMapReady && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" />}
                                    </span>
                                    <span className="mt-1 block text-[10px] text-white/38">
                                      {regionLocations.length
                                        ? `${regionLocations.length} 个地点 · ${visualBriefCount}/${regionLocations.length} 条图片句${regionSceneReady && regionMapReady ? " · 图片已保存" : ""}`
                                        : "尚未设计地点"}
                                    </span>
                                  </span>
                                  <span className="flex shrink-0 items-center gap-2">
                                    {!regionSceneReady && regionLocations.length > 0 && visualBriefCount === regionLocations.length && (
                                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-200/60" />
                                    )}
                                    <ChevronDown className={`h-4 w-4 text-white/40 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                                  </span>
                                </button>
                                {regionPreviewReady && (
                                  <button
                                    type="button"
                                    onClick={() => startCreatorScenePreview(region.id)}
                                    disabled={creatorAnyAiBusy}
                                    className="inline-flex min-h-8 shrink-0 items-center gap-1 border border-emerald-300/24 bg-emerald-400/8 px-2 text-[11px] font-semibold text-emerald-100 disabled:opacity-35"
                                    data-testid={`creator-preview-region-${region.id}`}
                                  >
                                    <DoorOpen className="h-3.5 w-3.5" />
                                    进入检查
                                  </button>
                                )}
                              </div>
                              {isExpanded && (
                                <div className="pb-4">
                                  <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-white/6 px-1 py-3">
                                    <button type="button" onClick={() => void expandRegionLocations(region)} disabled={creatorAnyAiBusy} className="text-[11px] text-border-gold/78 disabled:opacity-40">{regionLocations.length ? "补充地点" : "设计地点"}</button>
                                    <button type="button" onClick={() => openCreatorLocationEditor(region.id)} disabled={creatorAnyAiBusy} className="inline-flex items-center gap-1 text-[11px] text-emerald-200/78 disabled:opacity-40"><Plus className="h-3 w-3" />添加地点</button>
                                    {regionLocations.length > 0 && <button type="button" onClick={() => void expandRegionLocations(region, true)} disabled={creatorAnyAiBusy} className="text-[11px] text-white/48 disabled:opacity-40">重新设计</button>}
                                    {regionLocations.length > 0 && (
                                      <button type="button" onClick={() => void generateRegionVisualBriefs(region)} disabled={creatorAnyAiBusy} className="inline-flex items-center gap-1 text-[11px] text-sky-200/78 disabled:opacity-40">
                                        {isGeneratingBriefs && <RefreshCw className="h-3 w-3 animate-spin" />}
                                        {visualBriefCount === regionLocations.length ? "重新生成图片句" : visualBriefCount ? "补齐图片句" : "生成图片句"}
                                      </button>
                                    )}
                                  </div>
                                  {creatorLocationEditor?.regionId === region.id && (
                                    <div className="grid gap-3 border-t border-emerald-300/15 bg-emerald-400/[0.035] px-1 py-3 lg:grid-cols-3">
                                      <label className="block">
                                        <span className="mb-1 block text-[10px] text-white/42">地点名称</span>
                                        <input
                                          value={creatorLocationEditor.draft.name}
                                          onChange={(event) => setCreatorLocationEditor((current) => current ? { ...current, draft: { ...current.draft, name: event.target.value } } : current)}
                                          className="h-9 w-full border border-white/10 bg-[#0a0b0d] px-3 text-xs text-white outline-none focus:border-emerald-300/45"
                                          placeholder="例如：山脚鸟居"
                                          autoFocus
                                        />
                                      </label>
                                      <label className="block">
                                        <span className="mb-1 block text-[10px] text-white/42">场景用途</span>
                                        <textarea
                                          rows={2}
                                          value={creatorLocationEditor.draft.description}
                                          onChange={(event) => setCreatorLocationEditor((current) => current ? { ...current, draft: { ...current.draft, description: event.target.value } } : current)}
                                          className="w-full resize-y border border-white/10 bg-[#0a0b0d] px-3 py-2 text-xs leading-5 text-white outline-none focus:border-emerald-300/45"
                                          placeholder="一句话说明这里是什么地方、平时怎么使用。"
                                        />
                                      </label>
                                      <label className="block">
                                        <span className="mb-1 block text-[10px] text-white/42">全景画面说明（可稍后生成）</span>
                                        <textarea
                                          rows={2}
                                          value={creatorLocationEditor.draft.imagePromptHint}
                                          onChange={(event) => setCreatorLocationEditor((current) => current ? { ...current, draft: { ...current.draft, imagePromptHint: event.target.value } } : current)}
                                          className="w-full resize-y border border-white/10 bg-[#0a0b0d] px-3 py-2 text-xs leading-5 text-white outline-none focus:border-emerald-300/45"
                                          placeholder="留空则在整理受影响连接后生成。"
                                        />
                                      </label>
                                      {(region.connectedRegionIds || []).length > 0 && (
                                        <fieldset className="space-y-2 border-t border-white/8 pt-3 lg:col-span-3">
                                          <legend className="text-[10px] text-white/42">可作为入口候选的邻区</legend>
                                          <div className="flex flex-wrap gap-x-4 gap-y-2">
                                            {(region.connectedRegionIds || []).map((neighborId) => {
                                              const neighbor = editMapRegions.find((item) => item.id === neighborId);
                                              if (!neighbor) return null;
                                              const checked = creatorLocationEditor.draft.connectionCandidateRegionIds?.includes(neighbor.id) || false;
                                              return (
                                                <label key={neighbor.id} className="inline-flex items-center gap-2 text-[11px] text-white/58">
                                                  <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={(event) => setCreatorLocationEditor((current) => {
                                                      if (!current) return current;
                                                      const next = new Set(current.draft.connectionCandidateRegionIds || []);
                                                      if (event.target.checked) next.add(neighbor.id);
                                                      else next.delete(neighbor.id);
                                                      return { ...current, draft: { ...current.draft, connectionCandidateRegionIds: [...next].slice(0, 4) } };
                                                    })}
                                                    disabled={creatorAnyAiBusy}
                                                    className="h-3.5 w-3.5 accent-emerald-300"
                                                  />
                                                  <span>可作为通往“{neighbor.name}”的入口</span>
                                                </label>
                                              );
                                            })}
                                          </div>
                                          <p className="text-[10px] leading-5 text-white/30">这里只登记入口候选，不会直接建立路线；点击“整理地点与连接”后由程序统一决定。</p>
                                        </fieldset>
                                      )}
                                      <div className="flex items-center gap-2 lg:col-span-3">
                                        <button type="button" onClick={commitCreatorLocationEditor} disabled={creatorAnyAiBusy} className="inline-flex min-h-8 items-center gap-1 border border-emerald-300/30 bg-emerald-400/10 px-3 text-[11px] font-semibold text-emerald-100 disabled:opacity-40"><Save className="h-3 w-3" />保存地点</button>
                                        <button type="button" onClick={() => setCreatorLocationEditor(null)} disabled={creatorAnyAiBusy} className="min-h-8 px-2 text-[11px] text-white/48 hover:text-white/78 disabled:opacity-40">取消</button>
                                      </div>
                                    </div>
                                  )}
                                  {regionLocations.length === 0 ? (
                                    <div className="border-t border-dashed border-white/8 px-1 py-5 text-xs text-white/32">这个区域还没有具体地点。</div>
                                  ) : (
                                    <div className="divide-y divide-white/8 border-t border-white/8">
                                      {regionLocations.map((location) => {
                                        const directTargets = (location.connections || [])
                                          .map((targetId) => editPresetLocations.find((item) => item.id === targetId))
                                          .filter(Boolean) as ScenarioPresetLocation[];
                                        const portalTargets = editMapPortals.flatMap((portal) => {
                                          if (portal.sourceLocationId === location.id) {
                                            const target = editPresetLocations.find((item) => item.id === portal.targetLocationId);
                                            return target ? [{ portal, target }] : [];
                                          }
                                          if (portal.targetLocationId === location.id) {
                                            const target = editPresetLocations.find((item) => item.id === portal.sourceLocationId);
                                            return target ? [{ portal, target }] : [];
                                          }
                                          return [];
                                        });
                                        return (
                                          <article key={location.id} className="grid gap-3 px-1 py-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                                            <div className="min-w-0">
                                              <div className="flex flex-wrap items-center gap-2">
                                                <h5 className="text-sm font-semibold text-white/78">{location.name}</h5>
                                                <span className="border border-white/10 px-1.5 py-0.5 text-[9px] text-white/42">
                                                  {location.generationMode === "connector" ? "连接场景" : "普通场景"}
                                                </span>
                                                <span className="ml-auto flex items-center gap-2 text-[10px]">
                                                  <button type="button" onClick={() => openCreatorLocationEditor(region.id, location)} disabled={creatorAnyAiBusy} title="编辑地点" className="inline-flex items-center gap-1 text-white/48 hover:text-white/85 disabled:opacity-40"><Pencil className="h-3 w-3" />编辑</button>
                                                  <button type="button" onClick={() => duplicateCreatorLocationFromCard(location)} disabled={creatorAnyAiBusy} title="复制为新地点" className="inline-flex items-center gap-1 text-sky-200/68 hover:text-sky-100 disabled:opacity-40"><Copy className="h-3 w-3" />复制</button>
                                                  <button type="button" onClick={() => removeCreatorLocationFromCard(location)} disabled={creatorAnyAiBusy} title="删除地点" className="inline-flex items-center gap-1 text-red-200/65 hover:text-red-100 disabled:opacity-40"><Trash2 className="h-3 w-3" />删除</button>
                                                </span>
                                              </div>
                                              <div className="mt-2 text-[10px] text-white/34">场景用途</div>
                                              <p className="mt-1 text-xs leading-5 text-white/58">{location.description || "尚未填写说明。"}</p>
                                              <div className="mt-3 text-[10px] text-white/34">通往</div>
                                              <div className="mt-1 text-xs leading-5 text-white/52">
                                                {directTargets.length
                                                  ? directTargets.map((target) => {
                                                      const targetRegion = editMapRegions.find((item) => item.id === target.regionId);
                                                      return `${target.name}${target.regionId !== region.id && targetRegion ? `（${targetRegion.name}）` : ""}`;
                                                    }).join("、")
                                                  : "暂无普通路线"}
                                              </div>
                                              {portalTargets.length > 0 && (
                                                <div className="mt-2 space-y-1 text-[11px] leading-5 text-sky-100/62">
                                                  {portalTargets.map(({ portal, target }) => {
                                                    const targetRegion = editMapRegions.find((item) => item.id === target.regionId);
                                                    return (
                                                      <div key={portal.id}>
                                                        {portal.label || "跨空间入口"} → {target.name}{targetRegion ? `（${targetRegion.name}）` : ""}
                                                      </div>
                                                    );
                                                  })}
                                                </div>
                                              )}
                                              {(location.connectionCandidateRegionIds || []).length > 0 && (
                                                <div className="mt-2 text-[10px] leading-5 text-emerald-200/55">
                                                  入口候选：{location.connectionCandidateRegionIds
                                                    .map((id) => editMapRegions.find((item) => item.id === id)?.name || id)
                                                    .join("、")}
                                                </div>
                                              )}
                                            </div>
                                            <label className="block min-w-0">
                                              <span className="mb-1 block text-[10px] text-white/38">全景画面说明</span>
                                              <textarea
                                                rows={5}
                                                value={location.imagePromptHint || ""}
                                                onChange={(event) => setEditPresetLocations((current) => current.map((item) => item.id === location.id ? { ...item, imagePromptHint: event.target.value } : item))}
                                                className="w-full resize-y border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm leading-6 text-white outline-none focus:border-border-gold/50"
                                                placeholder="画一张……内部的360度室内全景图。……"
                                              />
                                            </label>
                                          </article>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </section>
                          );
                        })}
                      </div>
                      <button type="button" onClick={saveEditorSection} className="inline-flex min-h-9 items-center gap-1.5 rounded border border-border-gold/30 bg-border-gold/10 px-3 text-xs font-semibold text-border-gold"><Save className="h-3.5 w-3.5" />保存地点与画面</button>
                    </section>
                  )}

                  {creatorGuideStep === 5 && (
                    <section className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h4 className="text-base font-semibold text-white">人物互动与最终校验</h4>
                          <p className="mt-1 text-xs leading-5 text-white/45">
                            复用第三步生成的空全景，补齐人物状态、抠图、热点与作息，并检查所有地点和双向入口。
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void completeCreatorFinalStep();
                          }}
                          disabled={creatorAnyAiBusy || selectedCreatorStateLocationIds.size === 0}
                          className="inline-flex min-h-10 items-center gap-2 border border-border-gold/35 bg-border-gold/12 px-4 text-sm font-semibold text-border-gold disabled:opacity-40"
                          data-testid="creator-complete-final-step"
                        >
                          <Sparkles className={`h-4 w-4 ${isProducingPlayableCard || isGeneratingOpeningWorldPackage ? "animate-pulse" : ""}`} />
                          {creatorStateBatchProgress
                            ? `生成人物贴图 ${creatorStateBatchProgress.completed}/${creatorStateBatchProgress.total}`
                            : "一键生成所选场景"}
                        </button>
                      </div>
                      <div className="border-y border-white/10 bg-white/[0.02] py-3">
                        <div className="flex flex-wrap items-center justify-between gap-3 px-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedCreatorStateLocationIds(new Set(creatorPendingStatePackageLocationIds))}
                              disabled={creatorAnyAiBusy || creatorPendingStatePackageLocationIds.length === 0}
                              className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/68 hover:border-white/24 disabled:opacity-40"
                              data-testid="creator-select-all-state-scenes"
                            >
                              全选未生成
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedCreatorStateLocationIds(new Set())}
                              disabled={creatorAnyAiBusy || selectedCreatorStateLocationIds.size === 0}
                              className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/48 hover:border-white/24 disabled:opacity-35"
                              data-testid="creator-clear-state-scene-selection"
                            >
                              清空
                            </button>
                            <span className="text-xs text-white/42">
                              已选择 {selectedCreatorStateLocationIds.size}/{creatorStatePackageLocationIds.length} 个有人场景
                            </span>
                          </div>
                          <span className="text-[11px] text-white/38">
                            可检查 {creatorStateInspectionRows.length} · 已完整 {creatorCompletedStateLocationIds.size}/{creatorStatePackageLocationIds.length} · 无人场景不列出
                          </span>
                        </div>
                        <div className="mt-3 max-h-96 divide-y divide-white/8 overflow-y-auto border-t border-white/10 px-3" data-testid="creator-state-regions">
                          {creatorStatePackageRegions.map(({ region, locations }) => {
                            const pendingLocationIds = locations
                              .filter((location) => !creatorCompletedStateLocationIds.has(location.id))
                              .map((location) => location.id);
                            const completedLocationCount = locations.length - pendingLocationIds.length;
                            const generatedLocationCount = locations.filter(
                              (location) => Boolean(creatorStateCoverageByLocationId.get(location.id)?.patches.length),
                            ).length;
                            const selectedLocationCount = locations.filter(
                              (location) => selectedCreatorStateLocationIds.has(location.id),
                            ).length;
                            const allRegionSelected = locations.length > 0 && locations.every(
                              (location) => selectedCreatorStateLocationIds.has(location.id),
                            );
                            const isExpanded = expandedCreatorRegionIds.has(region.id);
                            return (
                              <section
                                key={region.id}
                                data-testid={`creator-state-region-${region.id}`}
                              >
                                <div className="flex min-h-14 w-full items-center gap-3 px-1 py-3">
                                  <input
                                    type="checkbox"
                                    checked={allRegionSelected}
                                    onChange={(event) => setSelectedCreatorStateLocationIds((current) => {
                                      const next = new Set(current);
                                      locations.forEach((location) => {
                                        if (event.target.checked) next.add(location.id);
                                        else next.delete(location.id);
                                      });
                                      return next;
                                    })}
                                    disabled={creatorAnyAiBusy || locations.length === 0}
                                    aria-label={`选择${region.name}全部场景`}
                                    className="h-4 w-4 shrink-0 accent-amber-300"
                                    data-testid={`creator-state-region-select-${region.id}`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setExpandedCreatorRegionIds((current) => {
                                      const next = new Set(current);
                                      if (next.has(region.id)) next.delete(region.id);
                                      else next.add(region.id);
                                      return next;
                                    })}
                                    aria-expanded={isExpanded}
                                    className="flex min-w-0 flex-1 items-center justify-between gap-4 text-left"
                                  >
                                    <span className="min-w-0">
                                      <span className="flex items-center gap-2 truncate text-sm font-semibold text-white/82">
                                        {region.name}
                                        {completedLocationCount === locations.length && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" />}
                                      </span>
                                      <span className="mt-1 block text-[10px] text-white/38">
                                        {locations.length} 个有人场景 · 可检查 {generatedLocationCount} · 已完整 {completedLocationCount}/{locations.length}
                                        {selectedLocationCount > 0 ? ` · 已选择 ${selectedLocationCount}` : ""}
                                      </span>
                                    </span>
                                    <ChevronDown className={`h-4 w-4 shrink-0 text-white/40 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                                  </button>
                                </div>
                                {isExpanded && (
                                  <div className="pb-4">
                                    <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-white/6 px-1 py-3">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedCreatorStateLocationIds((current) => {
                                          const next = new Set(current);
                                          pendingLocationIds.forEach((locationId) => next.add(locationId));
                                          return next;
                                        })}
                                        disabled={creatorAnyAiBusy || pendingLocationIds.length === 0}
                                        className="text-[11px] text-border-gold/78 disabled:opacity-40"
                                      >
                                        选择本区未生成
                                      </button>
                                    </div>
                                    <div className="grid gap-2 border-t border-white/8 pt-3 sm:grid-cols-2 xl:grid-cols-3">
                                      {locations.map((location) => {
                                        const characterNames = (creatorCharacterStatesByLocationId[location.id] || [])
                                          .map((candidate) => candidate.characterName || candidate.entityName)
                                          .filter(Boolean)
                                          .join("、");
                                        const coverage = creatorStateCoverageByLocationId.get(location.id);
                                        const interactionReady = Boolean(coverage?.complete);
                                        const hasGeneratedPatches = Boolean(coverage?.patches.length);
                                        return (
                                          <div
                                            key={location.id}
                                            className={`flex min-w-0 items-center gap-2 border px-3 py-2 text-xs ${interactionReady ? "border-emerald-300/18 bg-emerald-400/[0.035]" : hasGeneratedPatches ? "border-amber-200/18 bg-amber-200/[0.035]" : "border-white/8 bg-black/20"}`}
                                            data-testid={`creator-state-scene-${location.id}`}
                                          >
                                            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                                              <input
                                                type="checkbox"
                                                checked={selectedCreatorStateLocationIds.has(location.id)}
                                                disabled={creatorAnyAiBusy}
                                                onChange={(event) => setSelectedCreatorStateLocationIds((current) => {
                                                  const next = new Set(current);
                                                  if (event.target.checked) next.add(location.id);
                                                  else next.delete(location.id);
                                                  return next;
                                                })}
                                                className="mt-0.5 h-4 w-4 shrink-0 accent-amber-300"
                                              />
                                              <span className="min-w-0">
                                                <strong className="block truncate font-medium text-white/82">{location.name}</strong>
                                                <span className="mt-0.5 block truncate text-[10px] text-white/40">
                                                  {characterNames}
                                                </span>
                                              </span>
                                            </label>
                                            {hasGeneratedPatches ? (
                                              <div className="flex shrink-0 items-center gap-1">
                                                <button
                                                  type="button"
                                                  onClick={() => inspectCreatorStateLocation(location.id)}
                                                  aria-pressed={selectedCreatorInspectionLocationId === location.id}
                                                  className={`inline-flex min-h-8 items-center gap-1 border px-2 text-[10px] font-medium ${selectedCreatorInspectionLocationId === location.id ? "border-amber-100/55 bg-amber-200/18 text-amber-50" : interactionReady ? "border-white/14 bg-white/[0.04] text-white/66 hover:bg-white/[0.08]" : "border-amber-200/22 bg-amber-200/8 text-amber-100/82 hover:bg-amber-200/14"}`}
                                                  data-testid={`creator-preview-generated-interaction-${location.id}`}
                                                  title={`在右侧查看“${location.name}”的全景与人物贴片`}
                                                >
                                                  <Eye className="h-3.5 w-3.5" />
                                                  <span>{interactionReady ? "查看素材" : "查看未齐素材"}</span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => startCreatorInteractionPreview(location.id)}
                                                  disabled={creatorAnyAiBusy}
                                                  className="inline-flex min-h-8 items-center gap-1 border border-emerald-300/28 bg-emerald-400/10 px-2 text-[10px] font-semibold text-emerald-100 hover:bg-emerald-400/16 disabled:opacity-40"
                                                  data-testid={`creator-enter-generated-interaction-${location.id}`}
                                                  title={`直接进入“${location.name}”实机场景`}
                                                >
                                                  <DoorOpen className="h-3.5 w-3.5" />
                                                  <span>实机进入</span>
                                                </button>
                                              </div>
                                            ) : (
                                              <span className="shrink-0 text-[10px] text-white/30">待生成</span>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </section>
                            );
                          })}
                        </div>
                      </div>
                      {(generatedRegionIds.size > 0 || creatorWorldReady) && (
                        <div className={`border-y py-4 ${creatorWorldReady ? "border-emerald-300/18 bg-emerald-400/[0.035]" : "border-white/10 bg-white/[0.02]"}`}>
                          <div className="flex flex-wrap items-start justify-between gap-3 px-3">
                            <div>
                              <h4 className={`text-sm font-semibold ${creatorWorldReady ? "text-emerald-100" : "text-white/78"}`}>
                                {creatorWorldReady ? "这个世界已经可以探索" : "当前完成情况"}
                              </h4>
                              <p className="mt-1 text-xs leading-5 text-white/48">
                                {creatorWorldReady
                                  ? "场景、人物贴片、作息、区域地图和双向入口已经通过校验。"
                                  : `还需要补齐：${creatorPlayableIssues.slice(0, 4).join("；")}`}
                              </p>
                            </div>
                            {creatorWorldReady && (
                              <button
                                type="button"
                                onClick={startRecommendedOpening}
                                disabled={creatorAnyAiBusy}
                                className="inline-flex min-h-10 items-center gap-2 rounded border border-emerald-300/30 bg-emerald-400/10 px-4 text-sm font-semibold text-emerald-100 disabled:opacity-40"
                              >
                                <DoorOpen className="h-4 w-4" />
                                进入世界
                              </button>
                            )}
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-white/8 px-3 pt-3 text-xs sm:grid-cols-3">
                            <span className="text-white/42">可进入区域 <strong className="ml-1 text-white/82">{generatedRegionIds.size}/{editMapRegions.length}</strong></span>
                            <span className="text-white/42">完整区域 <strong className="ml-1 text-white/82">{completedRegionIds.size}/{editMapRegions.length}</strong></span>
                            <span className="text-white/42">正式场景 <strong className="ml-1 text-white/82">{creatorWizardGeneratedSceneCount}</strong></span>
                            <span className="text-white/42">进入世界的人物 <strong className="ml-1 text-white/82">{creatorWizardPlayableCharacters.length}</strong></span>
                            <span className="text-white/42">人物状态贴片 <strong className="ml-1 text-white/82">{creatorWizardCharacterPatchCount}</strong></span>
                            <span className="text-white/42">有活动规则的人物 <strong className="ml-1 text-white/82">{creatorWizardScheduledCharacterCount}/{creatorWizardPlayableCharacters.length}</strong></span>
                            <span className="text-white/42">区域地图 <strong className="ml-1 text-white/82">{creatorWizardIllustratedMapCount}</strong></span>
                          </div>
                        </div>
                      )}
                    </section>
                  )}

                  {creatorGuideStep !== 2 && (creativePlanMessage || creativePlanError || mapBlueprintMessage || mapBlueprintError || characterGenerationMessage || characterGenerationError || creatorWizardMessage || creatorWizardError || openingWorldGenerationMessage || openingWorldGenerationError) && (
                    <div className={`border px-3 py-2 text-[11px] leading-5 ${creativePlanError || mapBlueprintError || characterGenerationError || creatorWizardError || openingWorldGenerationError ? "border-red-300/20 bg-red-500/10 text-red-100/82" : "border-border-gold/18 bg-border-gold/8 text-border-gold/82"}`}>
                      {creativePlanError || mapBlueprintError || characterGenerationError || creatorWizardError || openingWorldGenerationError || characterGenerationMessage || creatorWizardMessage || openingWorldGenerationMessage || mapBlueprintMessage || creativePlanMessage}
                    </div>
                  )}

                  </div>
                  {creatorGuideStep === 5 ? (
                    <aside
                      ref={creatorInspectionPanelRef}
                      className="flex min-h-[28rem] flex-col overflow-hidden border border-white/10 bg-black/22 lg:min-h-0"
                      data-testid="creator-step-five-inspection"
                    >
                      <header className="shrink-0 border-b border-white/10 px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h4 className="flex items-center gap-2 text-sm font-semibold text-white/86">
                              <Eye className="h-4 w-4 text-amber-200" />
                              生成结果检查
                            </h4>
                            <p className="mt-1 text-[10px] leading-5 text-white/42">
                              生成一个就登记一个；每张人物贴片都能单独查看动作，并机械对比原空场景与有人场景的同一位置。
                            </p>
                          </div>
                          <span className="shrink-0 border border-white/10 px-2 py-1 text-[10px] text-white/48">
                            {creatorStateInspectionRows.length} 个场景
                          </span>
                        </div>
                        {creatorStateInspectionRows.length > 0 && (
                          <select
                            value={creatorActiveInspection?.location.id || ""}
                            onChange={(event) => inspectCreatorStateLocation(event.target.value)}
                            className="mt-3 h-9 w-full border border-white/12 bg-[#0a0b0d] px-3 text-xs text-white outline-none focus:border-amber-200/45"
                            aria-label="选择要检查的已生成场景"
                          >
                            {creatorStateInspectionRows.map((item) => (
                              <option key={item.location.id} value={item.location.id}>
                                {item.region?.name ? `${item.region.name} / ` : ""}{item.location.name} · {item.coverage.patches.length} 张贴片
                              </option>
                            ))}
                          </select>
                        )}
                      </header>
                      <div className="min-h-0 flex-1 overflow-y-auto p-4">
                        {!creatorActiveInspection ? (
                          <div className="flex min-h-72 flex-col items-center justify-center border border-dashed border-white/12 px-5 text-center">
                            <ImageIcon className="h-8 w-8 text-white/22" />
                            <p className="mt-3 text-sm font-medium text-white/62">还没有可检查的人物贴片</p>
                            <p className="mt-2 text-[11px] leading-5 text-white/38">
                              在左侧勾选区域或具体场景并生成。成功的场景会逐个出现在这里，不必等整个世界完成。
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            <section>
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-semibold text-white/84">{creatorActiveInspection.location.name}</div>
                                  <div className="mt-1 text-[10px] text-white/38">{creatorActiveInspection.region?.name || "未分区"}</div>
                                </div>
                                <span className={`shrink-0 border px-2 py-1 text-[10px] ${creatorActiveInspection.coverage.complete ? "border-emerald-300/24 bg-emerald-400/8 text-emerald-100" : "border-amber-200/24 bg-amber-200/8 text-amber-100"}`}>
                                  {creatorActiveInspection.coverage.complete ? "人物齐全" : "部分结果"}
                                </span>
                              </div>
                              {creatorActiveInspection.sceneImage?.url && (
                                <button
                                  type="button"
                                  onClick={() => setImagePreview({
                                    src: creatorActiveInspection.sceneImage?.url || "",
                                    title: `${creatorActiveInspection.location.name} · 场景全景`,
                                  })}
                                  className="mt-3 block w-full overflow-hidden border border-white/10 bg-black/35 text-left"
                                  title="查看场景全景大图"
                                >
                                  <img
                                    src={creatorActiveInspection.sceneImage.url}
                                    alt={`${creatorActiveInspection.location.name}场景全景`}
                                    className="aspect-[2/1] w-full object-cover"
                                    draggable={false}
                                  />
                                </button>
                              )}
                              <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]">
                                <span className="border border-white/8 px-2 py-2 text-white/42">已保存贴片 <strong className="ml-1 text-white/82">{creatorActiveInspection.coverage.patches.length}</strong></span>
                                <span className="border border-white/8 px-2 py-2 text-white/42">应有人物 <strong className="ml-1 text-white/82">{creatorActiveInspection.coverage.matchedStates.length + creatorActiveInspection.coverage.missingStates.length}</strong></span>
                              </div>
                              {creatorActiveInspection.coverage.missingStates.length > 0 && (
                                <p className="mt-2 text-[10px] leading-5 text-amber-100/65">
                                  尚缺：{creatorActiveInspection.coverage.missingStates.map((state) => state.characterName).join("、")}
                                </p>
                              )}
                            </section>
                            <section className="space-y-3 border-t border-white/10 pt-4">
                              <div className="flex items-center justify-between gap-3">
                                <h5 className="text-xs font-semibold text-white/72">人物贴片</h5>
                                <span className="text-[10px] text-white/34">保留人物周围场景，仅透明清理误入碎片；透明区域使用棋盘底显示</span>
                              </div>
                              {creatorActiveInspection.coverage.patches.map((patch, patchIndex) => {
                                const populatedSceneImage = creatorActiveInspection.scene.imageVariants?.find(
                                  (image) => image.id === patch.patchImageId,
                                );
                                const emptySceneImage = findCreatorOriginalEmptySceneImage(
                                  creatorActiveInspection.scene.imageVariants,
                                  patch,
                                );
                                return (
                                <article key={patch.id} className="border border-white/10 bg-white/[0.02]">
                                  <div
                                    className="relative flex aspect-square items-center justify-center overflow-hidden border-b border-white/10 p-2"
                                    style={{
                                      backgroundColor: "#181a1d",
                                      backgroundImage: "linear-gradient(45deg, #24272b 25%, transparent 25%), linear-gradient(-45deg, #24272b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #24272b 75%), linear-gradient(-45deg, transparent 75%, #24272b 75%)",
                                      backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
                                      backgroundSize: "16px 16px",
                                    }}
                                  >
                                    <img
                                      src={patch.patchImageUrl}
                                      alt={patch.label || "人物贴片"}
                                      className="h-full w-full object-contain object-bottom"
                                      draggable={false}
                                    />
                                  </div>
                                  <div className="space-y-2 px-3 py-3">
                                    <div className="flex items-start justify-between gap-3">
                                      <div className="min-w-0">
                                        <div className="truncate text-xs font-medium text-white/78">{patch.label || patch.characterName || patch.entityName || "人物贴片"}</div>
                                        <div className="mt-1 text-[10px] text-white/34">
                                          第 {patchIndex + 1}/{creatorActiveInspection.coverage.patches.length} 张 · {patch.patchImageSize ? `${patch.patchImageSize.width}×${patch.patchImageSize.height}` : "尺寸未记录"}
                                        </div>
                                      </div>
                                      <span className={`shrink-0 text-[9px] ${emptySceneImage?.url && populatedSceneImage?.url && patch.patchTextureRect ? "text-emerald-200/55" : "text-amber-100/55"}`}>
                                        {emptySceneImage?.url && populatedSceneImage?.url && patch.patchTextureRect ? "可对比" : "缺场景记录"}
                                      </span>
                                    </div>
                                    <p className="border-l-2 border-amber-200/25 pl-2 text-[10px] leading-5 text-white/52">
                                      动作：{patch.content || "未记录具体动作"}
                                    </p>
                                    <div className="grid grid-cols-2 gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setImagePreview({
                                          src: patch.patchImageUrl || "",
                                          title: patch.label || patch.characterName || patch.entityName || "人物贴片",
                                          description: [creatorActiveInspection.location.name, patch.content].filter(Boolean).join(" · "),
                                        })}
                                        className="inline-flex min-h-8 items-center justify-center gap-1 border border-white/12 bg-white/[0.035] px-2 text-[10px] text-white/62 hover:border-white/22 hover:text-white"
                                        data-testid={`creator-patch-preview-${patch.id}`}
                                      >
                                        <Maximize2 className="h-3.5 w-3.5" />
                                        单独查看
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void inspectCreatorPatchComparison(
                                          patch,
                                          emptySceneImage,
                                          populatedSceneImage,
                                          creatorActiveInspection.location.name,
                                        )}
                                        disabled={creatorPatchComparisonBusyId === patch.id}
                                        className="inline-flex min-h-8 items-center justify-center gap-1 border border-amber-200/22 bg-amber-200/[0.055] px-2 text-[10px] text-amber-100/78 hover:bg-amber-200/10 disabled:opacity-45"
                                        data-testid={`creator-patch-compare-${patch.id}`}
                                      >
                                        <LayoutDashboard className={`h-3.5 w-3.5 ${creatorPatchComparisonBusyId === patch.id ? "animate-pulse" : ""}`} />
                                        {creatorPatchComparisonBusyId === patch.id ? "裁切中" : "场景前后对比"}
                                      </button>
                                    </div>
                                  </div>
                                </article>
                                );
                              })}
                            </section>
                            <button
                              type="button"
                              onClick={() => startCreatorInteractionPreview(creatorActiveInspection.location.id)}
                              disabled={creatorAnyAiBusy}
                              className="inline-flex min-h-10 w-full items-center justify-center gap-2 border border-emerald-300/25 bg-emerald-400/8 px-3 text-xs font-semibold text-emerald-100 disabled:opacity-40"
                            >
                              <DoorOpen className="h-4 w-4" />
                              进入实机场景
                            </button>
                          </div>
                        )}
                      </div>
                    </aside>
                  ) : (
                    <CreatorAssistantPanel
                      activeStep={creatorGuideStep}
                      session={creatorSession}
                      draftStore={creatorChatDraft}
                      onSend={() => void handleCreatorChatSend()}
                      images={creatorChatImages}
                      onAddImages={(files) => void addCreatorChatImages(files)}
                      onRemoveImage={(id) => setCreatorChatImages((current) => current.filter((image) => image.id !== id))}
                      onAction={() => void handleCreatorScopedAction()}
                      actionLabel={creatorActionLabels[creatorGuideStep]}
                      webSearchEnabled={creatorWebSearchEnabled}
                      onWebSearchChange={setCreatorWebSearchEnabled}
                      busy={creatorAnyAiBusy}
                      actionDisabled={creatorActionDisabled}
                      error={creatorChatError}
                      contextStatus={creatorContextStatus}
                      progressText={creatorEditStatus}
                      onUndo={creatorEditUndo ? undoCreatorWorldEdit : undefined}
                      mobileOpen={creatorChatOpen}
                      onMobileClose={() => setCreatorChatOpen(false)}
                    />
                  )}
                </div>
                </>}
                </>
                )}

                {creatorResultPreview?.imageUrl && <CreatorToolDialog
                  title={creatorResultPreview.name} onClose={() => { if (!sceneRedrawBusy) setCreatorResultSceneId(""); }}>
                  {creatorResultPreview.outdated && <p role="status" className="mb-2 text-xs text-amber-200">文字方案已修改，当前显示保留的旧画面。</p>}
                  {effectiveScenario && <CreatorSceneRedraw key={`${effectiveScenario.id}:${creatorResultPreview.id}`}
                    scenario={effectiveScenario} locationId={creatorResultPreview.id} imageUrl={creatorResultPreview.imageUrl}
                    settings={settings} busy={creatorAnyAiBusy} current={() => currentEditorSnapshotRef.current}
                    onBusyChange={setSceneRedrawBusy} onSave={saveCreatorSceneRedraw} />}
                  <CreatorEntranceInspector
                    imageUrl={creatorResultPreview.imageUrl} name={creatorResultPreview.name}
                    entrances={creatorResultEntrances} busy={creatorAnyAiBusy}
                    message={entranceRepairFeedback.locationId === creatorResultPreview.id ? entranceRepairFeedback.message : ""}
                    error={entranceRepairFeedback.locationId === creatorResultPreview.id ? entranceRepairFeedback.error : ""}
                    onRepair={(destinationId, instruction) => void repairCreatorEntrance(destinationId, instruction)} />
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {creatorResultNeighborIds(editPresetLocations.find(location => location.id === creatorResultPreview.id)!).map(id => {
                      const target = creatorResultScenes.find(scene => scene.id === id);
                      return target?.imageUrl ? <button key={id} type="button" disabled={sceneRedrawBusy} onClick={() => setCreatorResultSceneId(id)}
                        className="flex min-h-8 items-center gap-1.5 text-xs text-sky-200"><DoorOpen size={14} />{target.name}</button> : null;
                    })}
                    <button type="button" className="ml-auto flex min-h-8 items-center gap-1.5 text-xs text-emerald-200 disabled:opacity-35"
                      disabled={creatorAnyAiBusy || !creatorResultPreview.imageUrl}
                      onClick={() => {
                        const location = editPresetLocations.find(item => item.id === creatorResultPreview.id);
                        if (location) startCreatorScenePreview(location.regionId, location.id);
                      }}><DoorOpen size={14} />进入场景</button>
                  </div>
                </CreatorToolDialog>}

                {!creatorDetailedMode && creatorLocationEditor && <CreatorToolDialog
                  title="编辑场景" onClose={() => setCreatorLocationEditor(null)}>
                  <fieldset disabled={creatorAnyAiBusy} className="space-y-4">
                    <label className="block text-xs text-white/65">场景名称
                      <input aria-label="场景名称" value={creatorLocationEditor.draft.name}
                        onChange={event => setCreatorLocationEditor(current => current
                          ? { ...current, draft: { ...current.draft, name: event.target.value } } : current)}
                        className="mt-1 w-full rounded border border-white/15 bg-black/25 px-3 py-2 text-sm text-white" />
                    </label>
                    <label className="block text-xs text-white/65">场景描述
                      <textarea aria-label="场景描述" rows={4} value={creatorLocationEditor.draft.description}
                        onChange={event => setCreatorLocationEditor(current => current
                          ? { ...current, draft: { ...current.draft, description: event.target.value } } : current)}
                        className="mt-1 w-full rounded border border-white/15 bg-black/25 px-3 py-2 text-sm text-white" />
                    </label>
                    <details>
                      <summary className="cursor-pointer text-xs text-white/55">图片提示词</summary>
                      <textarea aria-label="场景图片提示词" rows={5} value={creatorLocationEditor.draft.imagePromptHint}
                        onChange={event => setCreatorLocationEditor(current => current
                          ? { ...current, draft: { ...current.draft, imagePromptHint: event.target.value } } : current)}
                        className="mt-2 w-full rounded border border-white/15 bg-black/25 px-3 py-2 text-xs text-white" />
                    </details>
                    {mapBlueprintError && <p role="alert" className="text-xs text-red-200">{mapBlueprintError}</p>}
                    <button type="button" onClick={commitCreatorLocationEditor}
                      className="flex min-h-9 items-center gap-2 rounded bg-border-gold/15 px-3 text-sm text-border-gold"><Save size={15} />保存场景</button>
                  </fieldset>
                </CreatorToolDialog>}

                {creatorPromptPreview && selectedCreatorSectionId === "guide" && (
                  <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6">
                    <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden border border-sky-300/25 bg-[#0d1117] shadow-2xl">
                      <header className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 px-4 py-3 sm:px-5">
                        <div>
                          <div className="flex items-center gap-2 text-sm font-semibold text-sky-100">
                            <Eye className="h-4 w-4" />
                            第 {creatorPromptPreview.step} 步：{creatorPromptPreview.stepLabel} · 调用检查器
                          </div>
                          <p className="mt-1 text-[11px] leading-5 text-white/45">
                            只读检查，不调用任何模型，也不会写入世界卡。图片卡会把公共出口后的提示词展开；依赖真实运行结果的部分会单独标记。
                          </p>
                        </div>
                        <button type="button" onClick={() => setCreatorPromptPreview(null)} className="flex h-8 w-8 items-center justify-center border border-white/10 text-white/55 hover:border-white/25 hover:text-white" title="关闭提示词预览">
                          <X className="h-4 w-4" />
                        </button>
                      </header>
                      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
                        <div className="mb-4 border border-white/10 bg-white/[0.025] px-3 py-3">
                          <div className="mb-2 flex items-center justify-between gap-3">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">调用链</span>
                            <span className="text-[10px] text-white/35">{creatorPromptPreview.calls.length} 个动作</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            {[
                              ["玩家按钮", "border-amber-200/30 bg-amber-200/10 text-amber-100"],
                              ["文字模型：理解 / 规划 / 写图片句", "border-sky-200/25 bg-sky-200/10 text-sky-100"],
                              ["图片模型：生成 / 编辑", "border-emerald-200/25 bg-emerald-200/10 text-emerald-100"],
                              ["视觉模型：看图登记", "border-fuchsia-200/25 bg-fuchsia-200/10 text-fuchsia-100"],
                              ["程序：裁切 / 校验 / 保存", "border-white/15 bg-white/[0.04] text-white/65"],
                            ].map(([label, tone], index, items) => (
                              <React.Fragment key={label}>
                                <span className={`inline-flex min-h-7 items-center border px-2.5 ${tone}`}>{label}</span>
                                {index < items.length - 1 && <ArrowRight className="h-3 w-3 text-white/25" />}
                              </React.Fragment>
                            ))}
                          </div>
                          <p className="mt-2 text-[10px] leading-5 text-white/38">
                            同一个文字模型可以承担不同职责；这里按“这一轮要交付什么”分类，不按供应商名称分类。
                          </p>
                        </div>
                        {creatorPromptPreview.calls.length === 0 && (
                          <div className="border border-amber-200/20 bg-amber-200/[0.05] px-3 py-3 text-xs leading-5 text-amber-100/75">当前资料不足以生成这一步的调用预览。先完成上一步的文字成果或选中一个区域再查看。</div>
                        )}
                        <div className="space-y-3">
                          {creatorPromptPreview.calls.map((call, index) => {
                            const kindLabel = call.roleLabel || (call.kind === "text"
                              ? "文字模型 · 直接产出结构化资料"
                              : call.kind === "image"
                                ? "图片模型 · 按提示词与参考图生成"
                                : "视觉模型 · 看图识别并登记");
                            const kindTone = call.kind === "text"
                              ? "border-sky-200/25 bg-sky-200/10 text-sky-100"
                              : call.kind === "image"
                                ? "border-emerald-200/25 bg-emerald-200/10 text-emerald-100"
                                : "border-fuchsia-200/25 bg-fuchsia-200/10 text-fuchsia-100";
                            return (
                              <article key={call.id} className="border border-white/10 bg-black/20 p-3 sm:p-4">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="flex min-w-0 items-start gap-2.5">
                                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border border-white/12 text-[10px] text-white/45">{String(index + 1).padStart(2, "0")}</span>
                                    <div className="min-w-0">
                                      <h4 className="text-sm font-semibold text-white/88">{call.label}</h4>
                                      <p className="mt-1 text-[10px] text-white/38">{call.apiPath} · {call.promptId}</p>
                                    </div>
                                  </div>
                                  <span className={`inline-flex min-h-6 items-center border px-2 text-[10px] ${kindTone}`}>{kindLabel}</span>
                                </div>
                                {call.repeat && <p className="mt-3 border-l-2 border-amber-200/35 pl-2 text-[11px] leading-5 text-amber-100/70">{call.repeat}</p>}
                                {call.outputTarget && <p className="mt-2 text-[10px] leading-5 text-white/42">输出去向：{call.outputTarget}</p>}
                                {call.kind === "image" ? (
                                  <div className="mt-3 space-y-2 border-t border-white/8 pt-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-100/65">当前可展开的发送提示词</span>
                                      <span className="border border-emerald-200/20 bg-emerald-200/[0.06] px-2 py-1 text-[10px] text-emerald-100/70">公共图片出口已展开</span>
                                    </div>
                                    <pre className="max-h-[24rem] overflow-auto whitespace-pre-wrap break-words border border-emerald-200/15 bg-[#07100d] p-3 font-mono text-[11px] leading-5 text-emerald-50/80">{call.prompt}</pre>
                                    <div className="grid gap-2 sm:grid-cols-2">
                                      <details open className="border border-white/8 bg-white/[0.018]">
                                        <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-white/72">提示词分层</summary>
                                        <div className="space-y-2 border-t border-white/8 px-3 py-2">
                                          {(call.promptLayers || []).map((layer) => (
                                            <div key={layer.id} className="border-l-2 border-white/12 pl-2">
                                              <div className="flex items-center justify-between gap-2 text-[10px] text-white/45">
                                                <span>{layer.label}</span>
                                                <span className={layer.applied ? "text-emerald-200/70" : "text-white/25"}>{layer.applied ? "已加入" : "未启用"}</span>
                                              </div>
                                              <p className="mt-1 whitespace-pre-wrap text-[10px] leading-4 text-white/58">{layer.text}</p>
                                            </div>
                                          ))}
                                        </div>
                                      </details>
                                      <details open className="border border-white/8 bg-white/[0.018]">
                                        <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-white/72">输入图片与请求参数</summary>
                                        <div className="space-y-2 border-t border-white/8 px-3 py-2 text-[10px] leading-5 text-white/55">
                                          <div>{call.inputImages.length ? `输入图片：${call.inputImages.map((image) => image.label).join("、")}` : "输入图片：无，纯提示词生成"}</div>
                                          {call.request && (
                                            <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                                              <span className="text-white/32">传输</span><span>{call.request.transport}</span>
                                              <span className="text-white/32">模型</span><span>{call.request.model}</span>
                                              <span className="text-white/32">质量</span><span>{call.request.quality}</span>
                                              <span className="text-white/32">输出</span><span>{call.request.outputFormat.toUpperCase()} · {call.request.outputCompression}</span>
                                            </div>
                                          )}
                                        </div>
                                      </details>
                                    </div>
                                    {call.dynamicAdditions && call.dynamicAdditions.length > 0 && (
                                      <div className="border border-amber-200/20 bg-amber-200/[0.045] px-3 py-2">
                                        <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-100/70">运行时补充：现在不会伪造具体正文</div>
                                        <ul className="mt-1 space-y-1 text-[10px] leading-5 text-amber-100/65">
                                          {call.dynamicAdditions.map((item) => <li key={item}>· {item}</li>)}
                                        </ul>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <pre className="mt-3 max-h-[22rem] overflow-auto whitespace-pre-wrap break-words border border-white/8 bg-[#080a0d] p-3 font-mono text-[11px] leading-5 text-white/70">{call.prompt}</pre>
                                )}
                                {call.source && <p className="mt-3 text-[10px] text-white/28">提示词来源：{call.source}</p>}
                              </article>
                            );
                          })}
                        </div>
                        {creatorPromptPreview.notes.map((note) => <p key={note} className="mt-3 border border-sky-300/15 bg-sky-400/[0.04] px-3 py-2 text-[11px] leading-5 text-sky-100/65">{note}</p>)}
                      </div>
                    </div>
                  </div>
                )}

                {selectedCreatorSectionId !== "guide" && (
                <div
                  className="wg-creator-editor mt-5 flex flex-col gap-3"
                  data-active-section={selectedCreatorSectionId}
                >
                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="creative-brief"
                  title="0. 世界卡设定"
                  description="这里可以继续修改已经确认的世界设定。"
                  isOpen={isEditorSectionOpen("creative-brief")}
                  onToggle={() => toggleEditorSection("creative-brief")}
                  onSave={saveEditorSection}
                  style={{ order: 5 }}
                >
                  {() => (<>
                  <div className="space-y-4">
                    <div className="rounded-lg border border-border-gold/18 bg-border-gold/6 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-sm font-semibold text-border-gold">
                            <Sparkles className="h-4 w-4" />
                            世界设定
                          </div>
                          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-white/44">
                            写下你希望玩家进入怎样的世界。AI 只准备人物、地点和世界背景，不预写故事。
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleGenerateCreativePlan()}
                          disabled={creativePlanStatus !== "idle"}
                          className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-border-gold/28 bg-border-gold/12 px-3 py-1.5 text-xs font-semibold text-border-gold transition hover:border-border-gold/55 hover:bg-border-gold/18 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Sparkles className={`h-3.5 w-3.5 ${creativePlanStatus === "generating" ? "animate-pulse" : ""}`} />
                          {creativePlanStatus === "generating" ? "生成中..." : "重新生成世界设定"}
                        </button>
                      </div>
                      <textarea
                        rows={4}
                        value={editCreativeWish}
                        onChange={(event) => setEditCreativeWish(event.target.value)}
                        className="mt-3 w-full resize-none rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm leading-relaxed text-white outline-none focus:border-border-gold/50"
                        placeholder="例如：我想做一个建在许多漂浮岛屿上的世界，玩家是刚搬来的普通居民，可以自由认识这里的人和探索不同地方。"
                      />
                      <fieldset className="mt-3 border border-white/10 bg-black/16 p-3">
                        <legend className="px-1 text-xs font-semibold text-white/72">世界来源（可选）</legend>
                        <div className="mt-2 grid gap-2 sm:grid-cols-3">
                          {([
                            ["original", "原创世界"],
                            ["fanwork", "同人作品"],
                            ["unspecified", "暂不指定"],
                          ] as const).map(([value, label]) => (
                            <label key={value} className="flex cursor-pointer items-center gap-2 border border-white/10 px-2.5 py-2 text-xs text-white/68 hover:border-border-gold/35">
                              <input
                                type="radio"
                                name="editor-world-source-mode"
                                value={value}
                                checked={editWorldSourceMode === value}
                                onChange={() => setEditWorldSourceMode(value)}
                              />
                              {label}
                            </label>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={editWorldSourceName}
                          onChange={(event) => setEditWorldSourceName(event.target.value)}
                          disabled={editWorldSourceMode !== "fanwork"}
                          className="mt-2 w-full rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-xs text-white outline-none focus:border-border-gold/50 disabled:cursor-not-allowed disabled:opacity-40"
                          placeholder="同人作品时填写，例如：东方Project"
                        />
                        <p className="mt-1 text-[10px] leading-4 text-white/35">地点名始终会进入图片句；只有同人作品模式会额外加入作品名。</p>
                      </fieldset>
                      <RegionCountInput value={editRegionCount} onChange={changeRegionCount} />
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between gap-3">
                        <label className="text-xs font-semibold text-white/58">
                          世界设定正文
                        </label>
                        <button
                          type="button"
                          onClick={() => void handleApplyCreativePlan()}
                          disabled={
                            creativePlanStatus !== "idle" ||
                            !editCreativePlanText.trim()
                          }
                          className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-sky-300/22 bg-sky-400/10 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:border-sky-200/44 hover:bg-sky-400/16 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {creativePlanStatus === "applying" ? "确认中..." : "确认世界设定"}
                        </button>
                      </div>
                      <textarea
                        rows={14}
                        value={editCreativePlanText}
                        onChange={(event) => setEditCreativePlanText(event.target.value)}
                        className="w-full resize-y rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 font-mono text-xs leading-relaxed text-white outline-none focus:border-border-gold/50"
                        placeholder="这里会出现 AI 生成的世界卡设定。你可以直接改，也可以在下方用一句话要求 AI 修改。"
                      />
                    </div>

                    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
                      <textarea
                        rows={3}
                        value={editCreativeRevision}
                        onChange={(event) => setEditCreativeRevision(event.target.value)}
                        className="w-full resize-none rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm leading-relaxed text-white outline-none focus:border-border-gold/50"
                        placeholder="告诉 AI 哪些世界设定、人物或地点需要修改。"
                      />
                      <button
                        type="button"
                        onClick={() => void handleReviseCreativePlan()}
                        disabled={
                          creativePlanStatus !== "idle" ||
                          !editCreativePlanText.trim() ||
                          !editCreativeRevision.trim()
                        }
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-white/12 bg-white/[0.055] px-3 py-2 text-xs font-semibold text-white/70 transition hover:border-border-gold/35 hover:text-border-gold disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${creativePlanStatus === "revising" ? "animate-spin" : ""}`} />
                        按这句话修改
                      </button>
                    </div>

                    {(creativePlanMessage || creativePlanError) && (
                      <div
                        className={`rounded-md border px-3 py-2 text-[11px] leading-relaxed ${
                          creativePlanError
                            ? "border-red-300/20 bg-red-500/10 text-red-100/82"
                            : "border-border-gold/18 bg-border-gold/8 text-border-gold/82"
                        }`}
                      >
                        {creativePlanError || creativePlanMessage}
                      </div>
                    )}
                  </div>
                  </>)}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="basic"
                  title="基础信息"
                  description="世界卡名称、核心概念、AI 补全和多张参考图生成。"
                  isOpen={isEditorSectionOpen("basic")}
                  onToggle={() => toggleEditorSection("basic")}
                  onSave={saveEditorSection}
                  style={{ order: 10 }}
                >
                  {() => (<>
                <div className="space-y-4">
                <div>
                  <label className="text-sm text-white/50 mb-1 block">
                    1. 世界卡名称
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white font-serif"
                  />
                </div>
                <div>
                  <label className="text-sm text-white/50 mb-1 block">
                    1.1 核心概念 / 短描述
                  </label>
                  <textarea
                    rows={2}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="写一些故事大纲、主要核心特色、人设或引言描述（AI会根据此特色，一键生成契合的系统提示词与画风）"
                    className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                  />
                  <div className="flex justify-end mt-2">
                    <button
                      onClick={async () => {
                        if (!editTitle) return;
                        setIsCompletingScenario(true);
                        try {
                          const data = await completeScenario(editTitle, editDesc, settings);
                          if (data) {
                            if (data.playerIdentity) setEditPlayerIdentity(data.playerIdentity);
                            if (data.startingLocation) setEditStartingLocation(data.startingLocation);
                            if (Array.isArray(data.seedLocations)) {
                              const nextSeeds = normalizeSeedLocations(data.seedLocations);
                              const nextStartingLocation =
                                data.startingLocation || editStartingLocation;
                              setEditSeedLocationsText(nextSeeds.join("\n"));
                              setEditPresetLocations(
                                createPresetLocationsFromSeeds(nextStartingLocation, nextSeeds),
                              );
                            }
                            if (data.mainObjective) setEditMainObjective(data.mainObjective);
                            if (data.systemPrompt) setEditPrompt(data.systemPrompt);
                            if (data.imagePrompt) setEditImagePrompt(data.imagePrompt);
                          }
                        } catch (err) {
                          console.error("AI scenario generation failed:", err);
                        } finally {
                          setIsCompletingScenario(false);
                        }
                      }}
                      disabled={isCompletingScenario || !editTitle.trim()}
                      className="text-xs bg-border-gold/10 hover:bg-border-gold/20 text-border-gold border border-border-gold/30 hover:border-border-gold/60 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-1.5 rounded transition-all flex items-center gap-1.5 font-medium shadow-sm active:scale-95 cursor-pointer"
                      title={editTitle.trim() ? "点击让 AI 补全剧本的大纲、系统设定系统词及美学画风参考提示词" : "请先填写上方剧本名称以启用 AI 补全"}
                    >
                      {isCompletingScenario ? (
                        <>
                          <span className="w-3 h-3 border-2 border-border-gold border-t-transparent rounded-full animate-spin"></span>
                          <span>智慧之泉倾泻中...</span>
                        </>
                      ) : (
                        <>
                          <span>✨ AI 智能一键生成完善设定与画风</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="mt-3 rounded-lg border border-border-gold/20 bg-border-gold/5 p-3">
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      id="scenario-image-card-upload"
                      className="hidden"
                      onChange={(e) => {
                        void addScenarioCardReferences(e.target.files);
                        e.currentTarget.value = "";
                      }}
                    />
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        onClick={() =>
                          document
                            .getElementById("scenario-image-card-upload")
                            ?.click()
                        }
                        disabled={isGeneratingFromImage}
                        className="flex-1 px-4 py-2.5 bg-white/10 hover:bg-white/15 text-white border border-white/15 hover:border-white/30 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-all flex items-center justify-center gap-2 text-sm font-medium"
                        title="可以一次添加多张参考图，每张图都能选择参考画风或参考元素"
                      >
                        <Upload className="w-4 h-4" />
                        <span>添加参考图</span>
                      </button>
                      <button
                        onClick={() => void generateScenarioFromReferences()}
                        disabled={isGeneratingFromImage || !canGenerateScenarioFromReferences}
                        className="flex-1 px-4 py-2.5 bg-border-gold/10 hover:bg-border-gold/20 text-border-gold border border-border-gold/30 hover:border-border-gold/60 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-all flex items-center justify-center gap-2 text-sm font-medium"
                      >
                        {isGeneratingFromImage ? (
                          <>
                            <span className="w-4 h-4 border-2 border-border-gold border-t-transparent rounded-full animate-spin" />
                            <span>正在生成卡片...</span>
                          </>
                        ) : (
                          <span>根据参考图生成卡</span>
                        )}
                      </button>
                    </div>
                    {scenarioCardReferences.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {scenarioCardReferences.map((reference, index) => (
                          <div
                            key={reference.id}
                            className="grid grid-cols-[56px_1fr_auto] gap-2 rounded-lg border border-white/10 bg-black/25 p-2"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setImagePreview({
                                  src: reference.image,
                                  title: `参考图 ${index + 1}`,
                                  description: reference.note,
                                })
                              }
                              className="h-14 w-14 overflow-hidden rounded border border-white/10 bg-black/30 transition hover:border-border-gold/40"
                              title="查看大图"
                            >
                              <img
                                src={reference.image}
                                className="h-full w-full object-cover"
                                alt={`参考图 ${index + 1}`}
                              />
                            </button>
                            <div className="min-w-0 space-y-2">
                              <div className="flex flex-wrap gap-3 text-xs text-white/70">
                                <label className="flex items-center gap-1.5">
                                  <input
                                    type="checkbox"
                                    checked={reference.useStyle}
                                    onChange={(e) =>
                                      updateScenarioCardReference(reference.id, {
                                        useStyle: e.target.checked,
                                      })
                                    }
                                    className="accent-border-gold"
                                  />
                                  <span>参考画风</span>
                                </label>
                                <label className="flex items-center gap-1.5">
                                  <input
                                    type="checkbox"
                                    checked={reference.useElements}
                                    onChange={(e) =>
                                      updateScenarioCardReference(reference.id, {
                                        useElements: e.target.checked,
                                      })
                                    }
                                    className="accent-border-gold"
                                  />
                                  <span>参考元素</span>
                                </label>
                              </div>
                              <input
                                value={reference.note}
                                onChange={(e) =>
                                  updateScenarioCardReference(reference.id, {
                                    note: e.target.value,
                                  })
                                }
                                className="w-full rounded border border-white/10 bg-[#0a0b0d] px-2 py-1.5 text-xs text-white outline-none focus:border-border-gold/50"
                                placeholder="可选说明：例如只取这张图的上色；或只取建筑/角色元素"
                              />
                            </div>
                            <button
                              onClick={() => removeScenarioCardReference(reference.id)}
                              className="h-7 w-7 rounded text-white/40 hover:bg-white/10 hover:text-white"
                              title="移除参考图"
                            >
                              <X className="m-auto h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                      可添加任意多张图。画风只提取绘制方式；元素只提取图中具体物件、地点、角色或布局。
                    </p>
                    {imageGenerationError && (
                      <p className="mt-2 rounded border border-red-400/20 bg-red-500/10 px-2 py-1.5 text-xs leading-relaxed text-red-200">
                        {imageGenerationError}
                      </p>
                    )}
                  </div>
                </div>
                </div>
                  </>)}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="entry"
                  title="玩家入口与目标"
                  description="玩家身份、行动动机和进入世界后的第一目标。"
                  isOpen={isEditorSectionOpen("entry")}
                  onToggle={() => toggleEditorSection("entry")}
                  onSave={saveEditorSection}
                  style={{ order: 30 }}
                >
                  {() => (<>
                <div className="space-y-3">
                  <div>
                    <label className="text-sm text-white/75 font-semibold">
                      2. 玩家入口与目标
                    </label>
                    <p className="mt-1 text-[11px] leading-relaxed text-white/42">
                      先让创作者说清楚玩家是谁、为什么要进入这个世界。这里会直接影响玩家视角详情页和后续场景生成。
                    </p>
                  </div>
                  <div>
                    <label className="text-xs text-white/45 block mb-1">
                      玩家身份、动机与当前目标
                    </label>
                    <textarea
                      rows={6}
                      value={formatPlayerEntryText(editPlayerIdentity, editMainObjective)}
                      onChange={(e) => {
                        const parsed = parsePlayerEntryText(e.target.value);
                        setEditPlayerIdentity(parsed.playerIdentity);
                        setEditMainObjective(parsed.mainObjective);
                      }}
                      className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white text-sm leading-relaxed"
                      placeholder={
                        "第一段写玩家是谁、有什么身份和工具。\n\n第二段写玩家为什么行动、当前要达成什么目标。"
                      }
                    />
                    <p className="mt-1 text-[11px] leading-relaxed text-white/38">
                      第一段会作为玩家身份；第二段及之后会作为主目标 / 玩家动力。
                    </p>
                  </div>
                </div>
                  </>)}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="opening-stage"
                  title="第一幕舞台"
                  description="先设计玩家第一分钟看到的真实舞台：在哪里、谁在场、什么东西能互动、第一事件绑在哪个热点上。"
                  isOpen={isEditorSectionOpen("opening-stage")}
                  onToggle={() => toggleEditorSection("opening-stage")}
                  onSave={saveEditorSection}
                  style={{ order: 38 }}
                >
                  {() => (
                    <OpeningStageEditor
                      editOpeningSceneBlueprint={editOpeningSceneBlueprint}
                      setEditOpeningSceneBlueprint={setEditOpeningSceneBlueprint}
                      editCharacterProfiles={editCharacterProfiles}
                      isGeneratingOpeningWorldPackage={isGeneratingOpeningWorldPackage}
                      generateOpeningWorld={generateOpeningWorld}
                    />
                  )}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="visual"
                  title="封面图片"
                  description="世界卡在入口和玩家视角里显示的封面图。"
                  isOpen={isEditorSectionOpen("visual")}
                  onToggle={() => toggleEditorSection("visual")}
                  onSave={saveEditorSection}
                  style={{ order: 50 }}
                >
                  {() => (<>
                <div className="space-y-4">
                <div>
                  <label className="text-sm text-white/50 mb-1 block">
                    4. 封面图片
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={editImage}
                      onChange={(e) => setEditImage(e.target.value)}
                      className="flex-1 bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white"
                      placeholder="填入图片URL或使用右侧上传本地图片"
                    />
                    <input
                      type="file"
                      accept="image/*"
                      id="scenario-image-upload"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = (ev) =>
                            setEditImage(ev.target?.result as string);
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                    <button
                      onClick={() =>
                        document
                          .getElementById("scenario-image-upload")
                          ?.click()
                      }
                      className="px-4 bg-white/10 hover:bg-white/20 rounded text-white flex items-center justify-center transition-colors"
                      title="上传本地图片"
                    >
                      <Upload className="w-4 h-4" />
                    </button>
                  </div>
                  {editImage && (
                    <div className="mt-2 flex items-center gap-2 rounded border border-white/10 bg-black/24 p-2">
                      <button
                        type="button"
                        onClick={() =>
                          setImagePreview({
                            src: editImage,
                            title: "封面图",
                          })
                        }
                        className="h-16 w-24 overflow-hidden rounded border border-white/10 bg-black/30 transition hover:border-border-gold/35"
                        title="查看大图"
                      >
                        <img
                          src={editImage}
                          alt="封面图"
                          className="h-full w-full object-cover"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white/70">当前封面图</div>
                        <div className="mt-0.5 truncate text-[10px] text-white/34">
                          用于世界卡入口和玩家视角展示。
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                </div>
                  </>)}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="world"
                  title="世界观与规则"
                  description="AI 生成剧情、观察和行动反馈时优先读取的世界底层规则。"
                  isOpen={isEditorSectionOpen("world")}
                  onToggle={() => toggleEditorSection("world")}
                  onSave={saveEditorSection}
                  style={{ order: 40 }}
                >
                  {() => (<>
                <div>
                  <label className="text-sm text-white/50 mb-1 flex justify-between">
                    <span>3. 系统提示词 (世界观及规则)</span>
                    <span className="text-border-gold text-xs">
                      AI生成剧情的核心参考
                    </span>
                  </label>
                  <textarea
                    rows={6}
                    value={editPrompt}
                    onChange={(e) => setEditPrompt(e.target.value)}
                    className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white text-sm leading-relaxed"
                  />
                </div>
                <div className="mt-4 border-t border-white/8 pt-4">
                  <div className="mb-2 text-sm font-semibold text-white/72">经济基准</div>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <label className="space-y-1">
                      <span className="text-[11px] text-white/46">基础货币 / 资源名</span>
                      <input
                        value={editCurrencyName}
                        onChange={(event) => setEditCurrencyName(event.target.value.slice(0, 30))}
                        className="w-full rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm text-white outline-none focus:border-border-gold/50"
                        placeholder="钱 / 信用点 / 子弹"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-white/46">玩家开局持有量</span>
                      <input
                        type="number"
                        min={0}
                        max={999999}
                        step={1}
                        value={editStartingMoney}
                        onChange={(event) =>
                          setEditStartingMoney(
                            Math.max(0, Math.min(999999, Math.floor(Number(event.target.value) || 0))),
                          )
                        }
                        className="w-full rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm text-white outline-none focus:border-border-gold/50"
                      />
                    </label>
                  </div>
                  <label className="mt-2 block space-y-1">
                    <span className="text-[11px] text-white/46">收入与物价尺度</span>
                    <textarea
                      rows={4}
                      value={editEconomyGuide}
                      onChange={(event) => setEditEconomyGuide(event.target.value)}
                      className="w-full resize-y rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm leading-relaxed text-white outline-none focus:border-border-gold/50"
                      placeholder="例如：普通人工作一天约 80-120 钱，月收入约 2500-3500；一顿便饭 8-15，普通住宿一晚 40-80。所有实际收支仍使用明确数字。"
                    />
                  </label>
                  <p className="mt-2 text-[11px] leading-relaxed text-white/40">
                    这里负责约束 AI 生成价格的量级；真正的支付和奖励仍由具体数字规则结算。
                  </p>
                </div>
                  </>)}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="location-design"
                  title="地点设计规范"
                  description="定义这张卡的地点气质：统一画风，但每个区域都要有不同观感。"
                  isOpen={isEditorSectionOpen("location-design")}
                  onToggle={() => toggleEditorSection("location-design")}
                  onSave={saveEditorSection}
                  style={{ order: 45 }}
                >
                  {() => (<>
                  <div className="space-y-2">
                    <textarea
                      rows={9}
                      value={editLocationDesignGuide}
                      onChange={(e) => setEditLocationDesignGuide(e.target.value)}
                      className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white text-sm leading-relaxed"
                      placeholder={
                        "写这张卡的地点设计规范。\n\n建议包含：\n- 整张卡统一的美术气质\n- 各类地点应该有什么不同第一观感\n- 地点命名规则和生活痕迹\n- 背景人群、物品、机关、异常应该如何融入地点\n- 哪些内容容易重复，必须避免\n- 地图连接只作为空间关系，别写成入口施工清单"
                      }
                    />
                    <p className="text-[11px] leading-relaxed text-white/42">
                      这个字段不是只给当前地点用，而是这张世界卡所有新场景、轻/重互动规划和开局世界生成都会参考的地点设计规范。
                    </p>
                  </div>
                  </>)}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="dialogue-style"
                  title="世界说话基调（选填）"
                  description="放属于这个世界独有的语感、时代用词边界、整体说话氛围与称谓习惯（不必塞进全局 AI 规则书）；留空则交给模型常识与角色设定自然发挥。"
                  isOpen={isEditorSectionOpen("dialogue-style")}
                  onToggle={() => toggleEditorSection("dialogue-style")}
                  onSave={saveEditorSection}
                  style={{ order: 46 }}
                >
                  {() => (<>
                  <div className="space-y-2">
                    <textarea
                      rows={5}
                      value={editDialogueStyleGuide}
                      onChange={(e) => setEditDialogueStyleGuide(e.target.value)}
                      data-testid="scenario-dialogue-style-guide-input"
                      className="w-full bg-[#0a0b0d] border border-white/10 rounded px-3 py-2 outline-none focus:border-border-gold/50 text-white text-sm leading-relaxed"
                      placeholder={"可选：写这个世界独有的说话风味与词汇边界，例如：\n- 语感与氛围（如日轻汉化感、西幻译制感、古风武侠、冷硬科幻）\n- 时代用词边界（如原住民不懂现代外界科技词 / 允许行业黑话或外来词）\n- 称谓与表达习惯（如势力间约定俗成的称呼）\n留空则直接按模型常识与角色设定自然发挥。"}
                    />
                  </div>
                  </>)}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="status"
                  title="游戏数值"
                  description="定义主角、所有角色共用和世界数值；显示只是 HUD 选项，不影响规则生效。"
                  isOpen={isEditorSectionOpen("status")}
                  onToggle={() => toggleEditorSection("status")}
                  onSave={saveEditorSection}
                  style={{ order: 80 }}
                >
                  {() => (
                    <StatusRulesEditor editStatusPanel={editStatusPanel} setEditStatusPanel={setEditStatusPanel}>
                      <ItemRulesEditor
                        editItemDefinitions={editItemDefinitions}
                        setEditItemDefinitions={setEditItemDefinitions}
                        editInitialInventoryText={editInitialInventoryText}
                        setEditInitialInventoryText={setEditInitialInventoryText}
                        playerNumericStatusItems={playerNumericStatusItems}
                      />
                    </StatusRulesEditor>
                  )}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="image-rules"
                  title="画风与参考"
                  description=""
                  isOpen={isEditorSectionOpen("image-rules")}
                  onToggle={() => toggleEditorSection("image-rules")}
                  onSave={saveEditorSection}
                  style={{ order: 51 }}
                >
                  {() => (<>
                  {!artStyleDialogOpen && artStylePanel}
                  </>)}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="characters"
                  title="人物与角色档案"
                  description="先定义整张卡的人物整体美术规则，再填写具体角色的设定、出场规则和参考图。"
                  isOpen={isEditorSectionOpen("characters")}
                  onToggle={() => toggleEditorSection("characters")}
                  onSave={saveEditorSection}
                  style={{ order: 56 }}
                >
                  {() => (<>
                <div className="space-y-3">
                  {characterArtStyleShortcut}

                  <label className="block rounded-lg border border-white/10 bg-white/[0.025] p-3">
                    <span className="text-[11px] font-semibold text-white/65">联网找图补充要求（可不填）</span>
                    <textarea
                      rows={3}
                      value={characterReferenceResearchGuide}
                      onChange={(event) => {
                        latestCharacterReferenceResearchGuideRef.current = event.target.value;
                        setCharacterReferenceResearchGuide(event.target.value);
                      }}
                      onBlur={() => saveCreativeBriefSnapshot(
                        editCreativeWish,
                        editCreativePlanText,
                        editCreativeRevision,
                        editGameplayLoops,
                        editSelectedGameplayLoopId,
                        editRegionCount,
                        editCharacterCount,
                        editCharacterRoster,
                      )}
                      className="mt-2 min-h-[70px] w-full resize-y rounded-lg border border-white/10 bg-black/24 px-3 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/26 focus:border-border-gold/40"
                      placeholder="例如：参考图尽可能从某个资料站寻找，优先使用通常形态的清晰单人立绘。"
                      data-testid="scenario-character-reference-research-guide"
                    />
                    <p className="mt-1 text-[10px] leading-4 text-white/35">
                      只交给联网寻找人物参考图的文字模型，不进入人物档案、人物统一画风或图片模型提示词。
                    </p>
                  </label>

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <label className="text-sm text-white/65 block">
                        7.2 角色档案
                      </label>
                      <p className="text-[11px] text-white/38 leading-relaxed mt-1">
                        给 LLM 和图片模型读取的角色简历。用于判断谁该出现、怎么说话、外貌不能跑偏。
                      </p>
                    </div>
                    <button
                      onClick={() => setCharacterComposerTargetId("__new__")}
                      className="px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded text-white text-xs flex items-center gap-1 border border-white/10"
                      data-testid="scenario-add-character"
                    >
                      <Sparkles className="w-3 h-3" />
                      添加角色
                    </button>
                  </div>

                  {editCharacterProfiles.length === 0 && (
                    <p className="rounded border border-white/8 bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-white/42">
                      当前没有角色档案。剧情和场景人物分层仍会按剧本设定生成，但不会有按角色绑定的人设参考图。
                    </p>
                  )}

                  {characterVisualGenerationError && (
                    <p className="rounded border border-red-300/20 bg-red-950/25 px-3 py-2 text-[11px] leading-relaxed text-red-100/80">
                      {characterVisualGenerationError}
                    </p>
                  )}

                  {editCharacterProfiles.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-white/10 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedCharacterDesignIds(new Set(creatorCharacterDesignSelectableIds))}
                            disabled={creatorAnyAiBusy || creatorCharacterDesignSelectableIds.length === 0}
                            className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/68 hover:border-white/24 disabled:opacity-40"
                            title="选择所有已完成人物档案，批量生成人设图"
                            data-testid="scenario-select-all-character-designs"
                          >
                            全选人设
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedCharacterPortraitIds(new Set(creatorCharacterPortraitSelectableIds))}
                            disabled={creatorAnyAiBusy || creatorCharacterPortraitSelectableIds.length === 0}
                            className="min-h-8 border border-sky-300/18 bg-sky-400/[0.06] px-3 text-[11px] text-sky-100/78 hover:border-sky-200/35 disabled:opacity-40"
                            title="选择所有已有当前人设图的人物，批量生成互动立绘"
                            data-testid="scenario-select-all-character-portraits"
                          >
                            全选立绘
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCharacterDesignIds(new Set());
                              setSelectedCharacterPortraitIds(new Set());
                            }}
                            disabled={creatorAnyAiBusy || (selectedCharacterDesignIds.size === 0 && selectedCharacterPortraitIds.size === 0)}
                            className="min-h-8 border border-white/12 bg-white/[0.04] px-3 text-[11px] text-white/48 hover:border-white/24 hover:text-white/76 disabled:opacity-35"
                            data-testid="scenario-clear-character-batch-selection"
                          >
                            清空
                          </button>
                          <span className="text-[11px] text-white/42">
                            人设 {selectedCharacterDesignIds.size} 人 · 立绘 {selectedCharacterPortraitIds.size} 人
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleGenerateSelectedCharacterDesigns()}
                            disabled={creatorAnyAiBusy || selectedCharacterDesignIds.size === 0}
                            className="inline-flex min-h-9 items-center gap-1.5 border border-border-gold/28 bg-border-gold/10 px-3 text-[11px] font-semibold text-border-gold disabled:opacity-40"
                            data-testid="scenario-generate-selected-character-designs"
                          >
                            {characterDesignBatchProgress ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                            {characterDesignBatchProgress
                              ? `生成人设 ${characterDesignBatchProgress.completed}/${characterDesignBatchProgress.total}`
                              : "生成所选人设图"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleGenerateSelectedCharacterPortraits()}
                            disabled={creatorAnyAiBusy || selectedCharacterPortraitIds.size === 0}
                            className="inline-flex min-h-9 items-center gap-1.5 border border-sky-300/25 bg-sky-400/10 px-3 text-[11px] font-semibold text-sky-100 disabled:opacity-40"
                            data-testid="scenario-generate-selected-character-portraits"
                          >
                            {characterPortraitBatchProgress ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}
                            {characterPortraitBatchProgress
                              ? `生成互动立绘 ${characterPortraitBatchProgress.completed}/${characterPortraitBatchProgress.total}`
                              : "一键生成所选互动立绘"}
                          </button>
                        </div>
                      </div>
                      <div className="grid gap-4 lg:grid-cols-[180px_1fr]">
                      <aside className="rounded-lg border border-white/10 bg-white/[0.025] p-2">
                        <div className="mb-2 text-[10px] font-semibold tracking-[0.16em] text-white/46">
                          人物档案
                        </div>
                        <div className="grid grid-cols-3 gap-2 lg:grid-cols-2">
                          {editCharacterProfiles.map((profile) => {
                            const avatar = getScenarioCharacterAvatarImage(profile);
                            const selected =
                              profile.id ===
                              (selectedCharacterProfileId || editCharacterProfiles[0]?.id || "");
                            const designSelectable = isCompleteCharacterDossier(profile);
                            const portraitSelectable = Boolean(getScenarioCharacterSelectedReferenceId(profile));
                            return (
                              <div key={profile.id} className="min-w-0 rounded-lg border border-white/10 bg-black/18 p-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedCharacterProfileId(profile.id)}
                                  className={`w-full rounded border p-1 text-center transition ${
                                    selected
                                      ? "border-border-gold/62 bg-border-gold/12"
                                      : "border-transparent hover:border-border-gold/28"
                                  }`}
                                  data-testid="scenario-character-dossier-avatar"
                                  title={`编辑模板档案：${profile.name || "未命名角色"}`}
                                >
                                  <span className="mx-auto flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-white/12 bg-black/24">
                                    {avatar ? (
                                      <img
                                        src={avatar}
                                        alt={profile.name || "角色头像"}
                                        className="h-full w-full object-cover object-top"
                                        draggable={false}
                                      />
                                    ) : (
                                      <User className="h-5 w-5 text-white/40" />
                                    )}
                                  </span>
                                  <span className="mt-1 block truncate text-[10px] font-semibold text-white/72">
                                    {profile.name || "未命名"}
                                  </span>
                                </button>
                                <div className="mt-1 grid grid-cols-2 gap-1 text-[9px] text-white/52">
                                  <label className={`flex items-center justify-center gap-1 ${designSelectable ? "cursor-pointer" : "cursor-not-allowed opacity-35"}`} title={designSelectable ? "选择批量生成人设图" : "先完成人物档案"}>
                                    <input
                                      type="checkbox"
                                      checked={selectedCharacterDesignIds.has(profile.id)}
                                      onChange={(event) => setSelectedCharacterDesignIds((current) => {
                                        const next = new Set(current);
                                        if (event.target.checked) next.add(profile.id);
                                        else next.delete(profile.id);
                                        return next;
                                      })}
                                      disabled={creatorAnyAiBusy || !designSelectable}
                                      className="h-3 w-3 accent-amber-300"
                                      data-testid={`scenario-character-design-select-${profile.id}`}
                                    />
                                    人设
                                  </label>
                                  <label className={`flex items-center justify-center gap-1 ${portraitSelectable ? "cursor-pointer" : "cursor-not-allowed opacity-35"}`} title={portraitSelectable ? "选择批量生成互动立绘" : "先上传或生成人设图"}>
                                    <input
                                      type="checkbox"
                                      checked={selectedCharacterPortraitIds.has(profile.id)}
                                      onChange={(event) => setSelectedCharacterPortraitIds((current) => {
                                        const next = new Set(current);
                                        if (event.target.checked) next.add(profile.id);
                                        else next.delete(profile.id);
                                        return next;
                                      })}
                                      disabled={creatorAnyAiBusy || !portraitSelectable}
                                      className="h-3 w-3 accent-sky-300"
                                      data-testid={`scenario-character-portrait-select-${profile.id}`}
                                    />
                                    立绘
                                  </label>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </aside>

                      <div className="min-w-0 space-y-3">
                  {editCharacterProfiles
                    .filter(
                      (profile) =>
                        profile.id ===
                        (selectedCharacterProfileId || editCharacterProfiles[0]?.id || ""),
                    )
                    .map((profile, profileIndex) => {
                    const isProfileOpen = true;
                    const profileTitle =
                      String(profile.name || "").trim() || `角色 ${profileIndex + 1}`;
                    const selectedReferenceId = getScenarioCharacterSelectedReferenceId(profile);
                    const selectedReferenceVariants = getScenarioCharacterReferenceVariants(
                      profile,
                      selectedReferenceId,
                    );
                    const profileProps = { profile, updateCharacterProfile, characterVisualGeneration };
                    const dedicatedLocation = editPresetLocations.find(
                      (location) => location.characterProfileId === profile.id,
                    );
                    const referenceCount = (profile.referenceImages || []).length;
                    const portraitCount = selectedReferenceVariants.length;
                    const profileSummary = [
                      String(profile.identity || profile.role || "").trim(),
                      referenceCount ? `${referenceCount} 张人设图` : "",
                      portraitCount ? `当前参考图 ${portraitCount} 张立绘` : "",
                      profile.id || `character_${profileIndex + 1}`,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                    <div
                      key={profile.id}
                      className="overflow-hidden rounded border border-white/10 bg-[#0a0b0d]"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-white/8 px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedCharacterProfileId(profile.id)}
                          aria-expanded={isProfileOpen}
                          className="group flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-white/38 transition-transform group-hover:text-border-gold ${
                              isProfileOpen ? "rotate-180" : ""
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-white/78 group-hover:text-border-gold">
                              {profileTitle}
                            </span>
                            <span className="mt-0.5 block truncate text-[10px] text-white/35">
                              {profileSummary}
                            </span>
                          </span>
                        </button>
                        <button
                          onClick={() => removeCharacterProfile(profile.id)}
                          className="p-1 text-red-300 hover:bg-white/10 rounded"
                          title="删除角色档案"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {isProfileOpen && (
                        <div className="space-y-3 p-3">
                          <CharacterDossierEditor
                            {...profileProps}
                            dedicatedLocation={Boolean(dedicatedLocation)}
                            setCharacterComposerTargetId={setCharacterComposerTargetId}
                            handleGenerateCharacterDesign={handleGenerateCharacterDesign}
                            setCharacterActivityPlaceTargetId={setCharacterActivityPlaceTargetId}
                          />
                          <CharacterReferenceEditor
                            {...profileProps}
                            selectedReferenceId={selectedReferenceId}
                            uploadCharacterDesignReference={uploadCharacterDesignReference}
                            uploadCharacterDesignSourceReferences={uploadCharacterDesignSourceReferences}
                            handleGenerateCharacterDesign={handleGenerateCharacterDesign}
                            setImagePreview={setImagePreview}
                            researchesCharacter={researchesCharacter}
                            creatorWebSearchEnabled={creatorWebSearchEnabled}
                            prompt={characterReferencePromptByProfile[profile.id] || ""}
                            setCharacterReferencePromptByProfile={setCharacterReferencePromptByProfile}
                          />
                          <CharacterPortraitEditor
                            {...profileProps}
                            selectedReferenceId={selectedReferenceId}
                            selectedReferenceVariants={selectedReferenceVariants}
                            handleRegenerateCharacterPortraitStatePair={handleRegenerateCharacterPortraitStatePair}
                            removeCharacterPortraitActionGroup={removeCharacterPortraitActionGroup}
                            removeCharacterPortraitVariant={removeCharacterPortraitVariant}
                            setImagePreview={setImagePreview}
                            request={portraitVariantRequestByProfile[profile.id] || ""}
                            setPortraitVariantRequestByProfile={setPortraitVariantRequestByProfile}
                            characterAnimations={effectiveScenario?.characterAnimations}
                            setAnimationSource={setAnimationSource}
                            count={portraitVariantCountByProfile[profile.id]}
                            setPortraitVariantCountByProfile={setPortraitVariantCountByProfile}
                            creatorAnyAiBusy={creatorAnyAiBusy}
                            handleGenerateCharacterPortraitLibrary={handleGenerateCharacterPortraitLibrary}
                          />
                        </div>
                      )}
                    </div>
                    );
                  })}
                      </div>
                      </div>
                    </div>
                  )}
                </div>

                  </>)}
                </EditorSection>

                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="map"
                  title="世界地图与可玩内容"
                  description="安排区域、地点、路线和跨空间入口，再逐步生成区域插画与可进入场景。"
                  isOpen={isEditorSectionOpen("map")}
                  onToggle={() => toggleEditorSection("map")}
                  onSave={saveEditorSection}
                  style={{ order: 70 }}
                >
                  {() => (<>
                <div className="space-y-3">
                  <div>
                    <label className="text-sm text-white/75 font-semibold">
                      8. 世界地图与可玩内容
                    </label>
                    <p className="mt-1 text-[11px] leading-relaxed text-white/42">
                      先安排世界由哪些区域组成、每个区域里有哪些地点，以及这些地方怎样相连。确认后，再把选中的区域生成为玩家能进入的场景和地图插画。
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-gold/18 bg-border-gold/6 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-border-gold">
                          <Sparkles className="h-4 w-4" />
                          AI 安排世界地图
                        </div>
                        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-white/44">
                          写下你希望这个世界有哪些地方。AI 会安排区域图块、各区域里的地点、可直接走通的路线和跨空间入口；生成后可以逐个修改。
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void generateRegionPlan()}
                          disabled={isGeneratingMapRegionPlan || isGeneratingMapBlueprint}
                          className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-border-gold/28 bg-border-gold/12 px-3 py-1.5 text-xs font-semibold text-border-gold transition hover:border-border-gold/55 hover:bg-border-gold/18 disabled:cursor-not-allowed disabled:opacity-45"
                          title="先根据世界卡生成区域规划，不立刻生成具体地点"
                        >
                          <Sparkles className={`h-3.5 w-3.5 ${isGeneratingMapRegionPlan ? "animate-pulse" : ""}`} />
                          {isGeneratingMapRegionPlan ? "规划中..." : "生成区域规划"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void generateMapBlueprint()}
                          disabled={isGeneratingMapBlueprint || isGeneratingMapRegionPlan}
                          className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-sky-300/22 bg-sky-400/10 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:border-sky-200/44 hover:bg-sky-400/16 disabled:cursor-not-allowed disabled:opacity-45"
                          title="一次安排全部区域、地点和连接关系"
                        >
                          <Sparkles className={`h-3.5 w-3.5 ${isGeneratingMapBlueprint ? "animate-pulse" : ""}`} />
                          {isGeneratingMapBlueprint ? "设计中..." : "生成完整地图草稿"}
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={mapBlueprintBrief}
                      onChange={(event) => setMapBlueprintBrief(event.target.value)}
                      className="mt-3 w-full resize-none rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm leading-relaxed text-white outline-none focus:border-border-gold/50"
                      placeholder="例如：玩家从一个临时住处开始，附近有吃饭、工作和与人见面的地方，各处之间可以自然走通。"
                    />
                    {(mapBlueprintMessage || mapBlueprintError) && (
                      <div
                        className={`mt-2 rounded-md border px-3 py-2 text-[11px] leading-relaxed ${
                          mapBlueprintError
                            ? "border-red-300/20 bg-red-500/10 text-red-100/82"
                            : "border-border-gold/18 bg-border-gold/8 text-border-gold/82"
                        }`}
                      >
                        {mapBlueprintError || mapBlueprintMessage}
                      </div>
                    )}
                  </div>
                  <IllustratedMapBlueprintEditor
                    regions={editMapRegions}
                    setRegions={setEditMapRegions}
                    locations={editPresetLocations}
                    setLocations={setEditPresetLocations}
                    spaces={editMapSpaces}
                    setSpaces={updateEditMapSpaces}
                    portals={editMapPortals}
                    setPortals={updateEditMapPortals}
                    characterRoster={editCharacterRoster}
                    setCharacterRoster={setEditCharacterRoster}
                    itemDefinitions={editItemDefinitions}
                    playerStatusItems={playerNumericStatusItems}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-black/24 p-3">
                    <div>
                      <div className="text-sm font-semibold text-white/78">生成可玩的地图内容</div>
                      <p className="mt-1 text-[11px] leading-relaxed text-white/42">蓝图确认后，再把地点生成成全景场景和绘卷区域图块。</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => void generateOpeningWorld("recommended")} disabled={isGeneratingOpeningWorldPackage || !editPresetLocations.length} className="inline-flex h-9 items-center gap-1.5 rounded border border-border-gold/28 bg-border-gold/10 px-3 text-xs text-border-gold disabled:opacity-40"><Sparkles className="h-3.5 w-3.5" />生成推荐开局</button>
                      <button type="button" onClick={() => void generateOpeningWorld("all")} disabled={isGeneratingOpeningWorldPackage || !editPresetLocations.length} className="inline-flex h-9 items-center gap-1.5 rounded border border-sky-300/24 bg-sky-400/10 px-3 text-xs text-sky-100 disabled:opacity-40"><DoorOpen className="h-3.5 w-3.5" />生成全部地点</button>
                    </div>
                  </div>
                  {(openingWorldGenerationMessage || openingWorldGenerationError) && <div className={`border px-3 py-2 text-[11px] leading-5 ${openingWorldGenerationError ? "border-red-300/20 bg-red-500/10 text-red-100/82" : "border-border-gold/18 bg-border-gold/8 text-border-gold/82"}`}>{openingWorldGenerationError || openingWorldGenerationMessage}</div>}

                  <div className="rounded-lg border border-white/10 bg-black/24 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-white/78">
                          开局演出
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-white/42">
                          写下开局想让玩家注意到什么；生成开局世界包时，系统会把它落到开局地点里的真实角色或物件上。
                        </p>
                      </div>
                      <label className="inline-flex shrink-0 items-center gap-2 rounded border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-white/70">
                        <input
                          type="checkbox"
                          checked={editOpeningFirstMomentEvent.enabled}
                          onChange={(event) =>
                            updateOpeningFirstMomentEvent({ enabled: event.target.checked })
                          }
                          className="accent-border-gold"
                        />
                        <span>启用开局演出</span>
                      </label>
                    </div>

                    {editOpeningFirstMomentEvent.enabled && (
                      <div className="mt-3 grid gap-3">
                        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
                          <div>
                            <label className="mb-1 block text-xs text-white/48">
                              开局想强调什么 / 想说什么
                            </label>
                            <textarea
                              rows={4}
                              value={getOpeningPerformanceText(editOpeningFirstMomentEvent)}
                              onChange={(event) => {
                                const lines = splitOpeningPerformanceLines(event.target.value);
                                updateOpeningFirstMomentEvent({
                                  lines,
                                  line: lines.join("\n"),
                                  targetHotspotId: undefined,
                                  title: undefined,
                                  ...(editOpeningFirstMomentEvent.targetProfileId
                                    ? {}
                                    : {
                                        targetName: undefined,
                                        targetType: "auto",
                                        presentation: "event_prompt",
                                      }),
                                });
                              }}
                              placeholder={"例如：\n某角色（你设计的角色名）站在玩家身边，低声说：你终于醒了。\n或者：开局地点里的某个物件忽然发生变化，提醒玩家外面正在出事。"}
                              className="w-full resize-none rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm leading-relaxed text-white outline-none focus:border-border-gold/50"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-white/48">
                              由谁来说（可选）
                            </label>
                            <select
                              value={editOpeningFirstMomentEvent.targetProfileId || ""}
                              onChange={(event) => {
                                const profile = editCharacterProfiles.find(
                                  (item) => item.id === event.target.value,
                                );
                                updateOpeningFirstMomentEvent({
                                  targetProfileId: profile?.id || undefined,
                                  targetName: profile?.name || undefined,
                                  targetType: profile ? "character" : "auto",
                                  presentation: profile ? "dialogue" : "event_prompt",
                                  targetHotspotId: undefined,
                                });
                              }}
                              className="w-full rounded border border-white/10 bg-[#0a0b0d] px-3 py-2 text-sm text-white outline-none focus:border-border-gold/50"
                            >
                              <option value="">AI 自动安排</option>
                              {editCharacterProfiles.map((profile) => (
                                <option key={profile.id} value={profile.id}>
                                  {profile.name || profile.id}
                                </option>
                              ))}
                            </select>
                            <p className="mt-2 text-[11px] leading-relaxed text-white/36">
                              不选角色时，系统会根据当前世界卡，在开局场景里安排一个真实存在的物件、装置、线索或画面区域来承载这段演出。
                            </p>
                          </div>
                        </div>
                        <div className="rounded-md border border-white/8 bg-white/[0.025] px-3 py-2 text-[11px] leading-relaxed text-white/38">
                          生成开局世界包后，这段内容会自动绑定到真实热点；玩家进入开局后先看到画面，再点击开始探索触发镜头引导。
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                  </>)}
                </EditorSection>

              {openingScenes.length > 0 && (
                <EditorSection
                  activeSections={selectedCreatorSection.editorSectionIds} projectId={viewingScenario.id}
                  id="generated-openings"
                  title="作者推荐开局"
                  description="已经预生成完成的第一幕世界，玩家可从世界卡详情直接进入。"
                  isOpen={isEditorSectionOpen("generated-openings")}
                  onToggle={() => toggleEditorSection("generated-openings")}
                  onSave={saveEditorSection}
                  className="border-border-gold/20 bg-border-gold/10"
                  style={{ order: 90 }}
                >
                  {() => (<>
                <div>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-border-gold">
                        作者推荐开局
                      </div>
                      <div className="mt-1 text-xs text-white/45">
                        这些是作者准备好的第一幕场景。作者预探索出的十几个场景请通过本地存档读取，不在这里变成新开局按钮。
                      </div>
                    </div>
                    <BookOpen className="h-4 w-4 shrink-0 text-border-gold/80" />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {openingScenes.map((openingScene) => (
                      <button
                        key={openingScene.id}
                        type="button"
                        onClick={() => startPresetOpening(openingScene.id)}
                        className="group flex min-h-[76px] items-start gap-3 rounded-lg border border-white/10 bg-black/24 p-3 text-left transition hover:border-border-gold/35 hover:bg-border-gold/10"
                      >
                        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border-gold/25 bg-border-gold/12 text-border-gold">
                          <DoorOpen className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-white group-hover:text-border-gold">
                            {openingScene.title}
                          </span>
                          {openingScene.description && (
                            <span className="mt-1 block max-h-[2.8em] overflow-hidden text-xs leading-relaxed text-white/48">
                              {openingScene.description}
                            </span>
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                  </>)}
                </EditorSection>
              )}
                </div>
                )}
                    </div>
                  </main>
                </div>
              )}

              {creatorMode && !creatorInterviewActive && !viewingScenario.creativeBrief?.worldReport && <>
                {creatorResearchOpen && <CreatorToolDialog title="检索记录与来源" onClose={() => setCreatorResearchOpen(false)}>
                  <CreatorResearchPanel
                    expanded
                    records={researchState.projectId === viewingScenario?.id ? researchState.records : []}
                    pending={researchPending}
                  />
                </CreatorToolDialog>}
                {creatorToolsOpen && <CreatorToolDialog title="工程与工具" onClose={() => setCreatorToolsOpen(false)}>
                <div className="grid gap-2">
                  {selectedCreatorSectionId === "guide" && !viewingScenario.creativeBrief?.worldReport && <>
                    <button type="button" onClick={() => { setCreatorToolsOpen(false); setCreatorResearchOpen(true); }}
                      className="flex min-h-10 items-center gap-2 px-3 text-left text-sm text-white/70 hover:bg-white/5">
                      <Globe2 size={16} />检索记录与来源{researchPending > 0 ? ` · ${researchPending} 个任务处理中` : ""}
                    </button>
                    <button type="button" onClick={() => { setCreatorToolsOpen(false); void openCreatorPromptPreview(); }}
                      disabled={creatorPromptPreviewLoading} data-testid="creator-open-prompt-preview"
                      className="flex min-h-10 items-center gap-2 px-3 text-left text-sm text-white/70 hover:bg-white/5 disabled:opacity-40">
                      <Eye size={16} />{creatorPromptPreviewLoading ? "整理中..." : "查看本步骤提示词"}
                    </button>
                    <button type="button" onClick={() => { setCreatorToolsOpen(false); setCreatorChatOpen(false); setSelectedCreatorSectionId("basic"); }}
                      className="flex min-h-10 items-center gap-2 px-3 text-left text-sm text-white/70 hover:bg-white/5">
                      <Pencil size={16} />高级编辑
                    </button>
                  </>}
                <CreatorDirectorySettings scenarios={scenarios} compact getScenarios={() => {
                  const snapshot = buildEditedScenario();
                  return snapshot ? scenarios.map((item) => item.id === snapshot.id ? snapshot : item) : scenarios;
                }} />
                <button
                  type="button"
                  onClick={() => { void saveProject(true); }}
                  disabled={!projectFile.ready || projectFile.busy}
                  title="另存为新工程文件"
                  className="px-3 py-1.5 bg-white/5 text-white/70 hover:text-white rounded-lg hover:bg-white/10 transition-colors text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-40"
                >
                  <Copy className="w-4 h-4" /> 另存为
                </button>
                {viewingScenario.creativeBrief?.creatorDraft !== true && selectedCreatorSectionId !== "guide" && <button
                  onClick={() => {
                    const updatedScenario = buildEditedScenario();
                    if (!updatedScenario) return;
                    void downloadInitialWorldPackage({
                      ...updatedScenario,
                      customRoundEnabled: false,
                    }).catch((error) => {
                      setCreatorWizardError(
                        (error as Error).message || "导出世界包失败。",
                      );
                    });
                  }}
                  className="px-3 py-1.5 bg-white/5 text-white/70 hover:text-white rounded-lg hover:bg-white/10 transition-colors text-sm font-medium flex items-center justify-center gap-2"
                >
                  <Upload className="w-4 h-4" /> 导出初始世界包
                </button>}
                <button
                  disabled={projectFile.busy}
                  onClick={() => {
                    const updated = scenarios.filter(
                      (s) => s.id !== viewingScenario.id,
                    );
                    setScenarios(updated);
                    saveScenarios(updated, viewingScenario.id);
                    if (selectedScenarioId === viewingScenario.id) {
                      setSelectedScenarioId(
                        updated.length > 0 ? updated[0].id : "",
                      );
                    }
                    setViewingScenario(null);
                  }}
                  className="px-3 py-1.5 bg-red-500/10 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors text-sm font-medium disabled:opacity-40"
                  title="从恢复列表移除，不删除工程文件"
                >
                  <Trash2 className="mr-2 inline h-4 w-4" />移除记录
                </button>
                </div>
                </CreatorToolDialog>}
              </>}

              {creatorMode && !creatorInterviewActive && !viewingScenario.creativeBrief?.worldReport && !isStudioCanvasActive && (
              <footer data-testid="creator-file-toolbar" className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/10 bg-[#0b0d11] px-3 py-1.5">
                <div className="mr-auto min-w-0 flex-1" role="status" data-testid="creator-file-status">
                  <div className="truncate text-[11px] text-white/70" title={projectFile.file?.handle.name}>
                    {projectFile.file?.handle.name || "未命名工程文件"}
                  </div>
                  <div className="truncate text-[10px] text-white/40">
                    {!projectFile.ready ? "正在读取文件关联"
                      : projectFile.busy ? "正在保存工程"
                      : projectFile.file?.legacy ? "旧 JSON 工程，下次保存将转存完整工程新文件"
                      : projectFile.dirty ? projectFile.file ? "有未保存的修改" : "尚未保存为工程文件"
                      : "已保存到工程文件"}
                  </div>
                </div>
                {(projectFile.error || projectFile.message) && (
                  <div role={projectFile.error ? "alert" : "status"} className={`order-last max-h-16 w-full overflow-y-auto break-words text-[11px] ${projectFile.error ? "text-red-300" : "text-white/60"}`}>
                    {projectFile.error || projectFile.message}
                  </div>
                )}
                {selectedCreatorSectionId === "guide" && creatorDetailedMode && <div className="flex items-center border-r border-white/10 pr-2">
                  <button type="button" onClick={() => setCreatorGuideStep(step => step === 3 ? 2 : Math.max(1, step - 1))}
                    disabled={creatorGuideStep <= 2} title="上一步" aria-label="上一步"
                    className="flex h-8 w-8 items-center justify-center rounded text-white/55 hover:bg-white/8 disabled:opacity-25"><ArrowLeft size={16} /></button>
                  <button type="button" onClick={() => setCreatorGuideStep(step => step <= 2 ? 3 : Math.min(5, step + 1))}
                    disabled={creatorGuideStep === 5} title="下一步" aria-label="下一步"
                    className="flex h-8 w-8 items-center justify-center rounded text-white/75 hover:bg-white/8 disabled:opacity-25"><ArrowRight size={16} /></button>
                </div>}
                <button
                  onClick={() => { void saveProject(); }}
                  disabled={!projectFile.ready || projectFile.busy}
                  className="flex min-h-8 shrink-0 items-center gap-1.5 rounded border border-border-gold/25 bg-border-gold/10 px-2.5 text-xs font-medium text-border-gold hover:bg-border-gold/20 disabled:opacity-40"
                >
                  <Save className="h-4 w-4" /> {projectFile.supported ? "保存工程" : "下载工程副本"}
                </button>
                {selectedCreatorSectionId !== "guide" && openingScenes.length > 0 && (
                  <button
                    onClick={startGeneratedOpening}
                    className="inline-flex min-w-[156px] items-center justify-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 text-white/70 text-sm font-medium transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>AI 生成全新开局（较慢）</span>
                  </button>
                )}
                {selectedCreatorSectionId !== "guide" && viewingScenario.creativeBrief?.creatorDraft !== true && <button
                  onClick={openingScenes.length > 0 ? startRecommendedOpening : startGeneratedOpening}
                  className="inline-flex min-w-[136px] items-center justify-center gap-2 px-4 py-1.5 bg-border-gold text-black rounded-lg text-sm font-bold hover:bg-yellow-500 transition-colors shadow-[0_0_15px_rgba(197,160,89,0.3)] shadow-[0_4px_20px_rgba(234,179,8,0.25)]"
                >
                  <DoorOpen className="h-4 w-4" />
                  <span>
                    {openingScenes.length > 0 ? "进入作者推荐开局" : "AI 生成全新开局"}
                  </span>
                </button>}
              </footer>
              )}
              {characterComposerTargetId && characterComposerScenario && (
                <CharacterDossierComposer
                  key={`${characterComposerScenario.id}:${characterComposerTargetId}`}
                  open
                  creatorArt
                  scenario={characterComposerScenario}
                  settings={settings}
                  initialProfile={
                    characterComposerTargetId === "__new__"
                      ? null
                      : characterComposerScenario.characterProfiles?.find((profile) => profile.id === characterComposerTargetId) || null
                  }
                  onClose={() => setCharacterComposerTargetId(null)}
                  onSave={saveComposedCharacterProfile}
                />
              )}
              {creatorManualEditorOpen && viewingScenario && (
                <CreatorWorldContentEditor
                  source={effectiveScenario || viewingScenario}
                  onClose={() => setCreatorManualEditorOpen(false)}
                  onSave={(next, baselineRevision) => {
                    const baseline = currentEditorSnapshotRef.current;
                    if (!baseline || baseline.id !== next.id || creatorWorldEditRevision(baseline) !== baselineRevision) {
                      throw new Error("当前工程已经发生新变化，请重新打开编辑器后再保存。");
                    }
                    setEditTitle(next.title);
                    setEditCreativeWish(next.creativeBrief?.wish || "");
                    setEditCreativePlanText(next.creativeBrief?.planText || "");
                    setEditWorldSpaceStructure(next.creativeBrief?.worldSpaceStructure || "");
                    setEditWorldCharacterStructure(next.creativeBrief?.worldCharacterStructure || "");
                    setEditCharacterRoster(next.creativeBrief?.characterRoster || []);
                    setEditCharacterProfiles(next.characterProfiles || []);
                    commitCreatorLocationScenario(next, [], "玩家手动编辑已保存；下游场景、图片和人物结果保留并标记为需要复核。", baseline);
                    setCreatorManualEditorOpen(false);
                  }}
                />
              )}
              {characterActivityPlaceTargetId && (() => {
                const targetProfile = editCharacterProfiles.find(
                  (profile) => profile.id === characterActivityPlaceTargetId,
                );
                if (!targetProfile) return null;
                return (
                  <CharacterActivityPlaceComposer
                    open
                    mode="blueprint"
                    characterName={targetProfile.name}
                    onClose={() => setCharacterActivityPlaceTargetId(null)}
                    onConfirm={(instruction) =>
                      createScenarioCharacterActivityPlace(targetProfile, instruction)
                    }
                  />
                );
              })()}
              {pendingCreatorAdvance &&
                typeof document !== "undefined" &&
                createPortal(
                  <div
                    className="fixed inset-0 z-[80] flex items-center justify-center bg-black/74 p-4 backdrop-blur-sm"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="creator-advance-title"
                  >
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      className="w-full max-w-md rounded-lg border border-border-gold/28 bg-[#111217] p-5 shadow-2xl"
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border-gold/25 bg-border-gold/10 text-border-gold">
                          <CheckCircle2 className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <h3 id="creator-advance-title" className="text-base font-semibold text-white">
                            {pendingCreatorAdvance.title}
                          </h3>
                          <p className="mt-2 text-sm leading-6 text-white/58">
                            {pendingCreatorAdvance.message}
                          </p>
                        </div>
                      </div>
                      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <button
                          type="button"
                          onClick={() => setPendingCreatorAdvance(null)}
                          className="min-h-10 rounded border border-white/12 bg-white/[0.04] px-4 text-sm text-white/66 transition hover:bg-white/[0.08] hover:text-white"
                        >
                          留在当前步骤
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const action = pendingCreatorAdvance.action;
                            const worldMapScenario = pendingCreatorAdvance.worldMapScenario;
                            setCreatorGuideStep(pendingCreatorAdvance.nextStep);
                            setPendingCreatorAdvance(null);
                            if (action === "generateWorldMap") {
                              void generateFullWorldBlueprint(worldMapScenario, "");
                            } else if (action === "enterWorld") {
                              if (!worldMapScenario) {
                                startRecommendedOpening();
                                return;
                              }
                              const recommended = (worldMapScenario.openingScenes || []).find(
                                (openingScene) => !isAutoOpeningScene(openingScene),
                              );
                              saveScenarioSnapshot(worldMapScenario);
                              setSelectedScenarioId(worldMapScenario.id);
                              if (recommended) {
                                startOpeningScene(worldMapScenario, recommended.id);
                              } else {
                                handleAction("START_INITIAL_ROUND", true, worldMapScenario);
                              }
                              setViewingScenario(null);
                            }
                          }}
                          className="inline-flex min-h-10 items-center justify-center gap-2 rounded border border-border-gold/38 bg-border-gold/14 px-4 text-sm font-semibold text-border-gold transition hover:bg-border-gold/20"
                        >
                          {pendingCreatorAdvance.nextLabel}
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </motion.div>
                  </div>,
                  document.body,
                )}
              {creatorClosePromptOpen &&
                typeof document !== "undefined" &&
                createPortal(
                  <div
                    className="fixed inset-0 z-[90] flex items-center justify-center bg-black/76 p-4 backdrop-blur-sm"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="creator-close-title"
                  >
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      className="w-full max-w-md rounded-lg border border-white/12 bg-[#111217] p-5 shadow-2xl"
                    >
                      <h3 id="creator-close-title" className="text-base font-semibold text-white">
                        将修改保存到工程文件吗？
                      </h3>
                      <p className="mt-2 text-sm leading-6 text-white/58">
                        {projectFile.file
                          ? `「${projectFile.file.handle.name}」还有未保存的修改。`
                          : "这个工程还没有保存到你选择的文件。"}
                      </p>
                      {(projectFile.error || projectFile.message) && <p role="alert" className="mt-2 break-words text-sm text-amber-200">{projectFile.error || projectFile.message}</p>}
                      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
                        <button
                          type="button"
                          onClick={() => setCreatorClosePromptOpen(false)}
                          className="min-h-10 rounded border border-white/12 bg-white/[0.04] px-4 text-sm text-white/66 transition hover:bg-white/[0.08] hover:text-white"
                        >
                          继续创作
                        </button>
                        <button
                          type="button"
                          onClick={closeCreatorWithoutSaving}
                          disabled={projectFile.busy}
                          className="min-h-10 rounded border border-red-400/20 bg-red-500/[0.06] px-4 text-sm text-red-200/78 transition hover:bg-red-500/[0.12] hover:text-red-100"
                        >
                          放弃修改并退出
                        </button>
                        <button
                          type="button"
                          onClick={() => { void saveProject(false, true); }}
                          disabled={!projectFile.ready || projectFile.busy}
                          className="min-h-10 rounded bg-border-gold px-4 text-sm font-semibold text-black transition hover:bg-yellow-500"
                        >
                          {projectFile.busy ? "保存中" : projectFile.supported ? "保存并退出" : "下载工程副本"}
                        </button>
                      </div>
                    </motion.div>
                  </div>,
                  document.body,
                )}
              {imagePreview &&
                typeof document !== "undefined" &&
                createPortal(
                  (
                <div
                  className="fixed inset-0 z-[70] flex items-center justify-center bg-black/82 p-4 backdrop-blur-sm"
                  onClick={() => setImagePreview(null)}
                >
                  <div
                    className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-border-gold/25 bg-[#0f1014] shadow-2xl"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-border-gold">
                          {imagePreview.title}
                        </div>
                        {imagePreview.description && (
                          <div className="mt-0.5 truncate text-[11px] text-white/42">
                            {imagePreview.description}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setImagePreview(null)}
                        className="wg-modal-close flex h-8 w-8 shrink-0 items-center justify-center rounded border border-white/10 text-white/55 transition hover:text-white"
                        title="关闭"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto bg-black/50 p-4">
                      {imagePreview.comparisonSrc ? (
                        <div className="grid min-h-full gap-3 sm:grid-cols-2">
                          {[
                            { src: imagePreview.src, label: imagePreview.srcLabel || "源图" },
                            { src: imagePreview.comparisonSrc, label: imagePreview.comparisonLabel || "结果图" },
                          ].map((item) => (
                            <figure key={item.label} className="flex min-h-0 flex-col border border-white/10 bg-[#111317]">
                              <figcaption className="shrink-0 border-b border-white/10 px-3 py-2 text-center text-[11px] font-medium text-white/62">
                                {item.label}
                              </figcaption>
                              <div className="flex min-h-[18rem] flex-1 items-center justify-center p-3">
                                <img
                                  src={item.src}
                                  alt={`${imagePreview.title} · ${item.label}`}
                                  className="max-h-[70vh] max-w-full object-contain"
                                />
                              </div>
                            </figure>
                          ))}
                        </div>
                      ) : (
                        <div className="flex min-h-full items-center justify-center">
                          <img
                            src={imagePreview.src}
                            alt={imagePreview.title}
                            className="max-h-[78vh] max-w-full object-contain"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                  ),
                  document.body,
                )}
            </div>
        </motion.div>
      )}
    </AnimatePresence>
      {viewingScenario && animationSource && createPortal(
        <CharacterAnimationStudio source={animationSource} settings={settings} onClose={() => setAnimationSource(null)}
          portraits={effectiveScenario ? animationPortraits(effectiveScenario).filter(p => p.characterId === animationSource.characterId).map(p => ({
            image: p.source, name: p.label, characterId: p.characterId, portraitId: p.portraitId, portraitKind: p.portraitKind,
            binding: effectiveScenario.characterAnimations?.find(b => b.characterId === p.characterId && b.portraitId === p.portraitId && b.portraitKind === p.portraitKind),
          })) : []}
          onBinding={binding => {
            const snapshot = buildEditedScenario();
            if (!snapshot) return;
            const bindings = (snapshot.characterAnimations || []).filter(b =>
              !(b.characterId === binding.characterId && b.portraitId === binding.portraitId && b.portraitKind === binding.portraitKind));
            persistScenarioSnapshot({ ...snapshot, characterAnimations: [...bindings, binding] });
            setAnimationSource(current => current && current.portraitId === binding.portraitId && current.portraitKind === binding.portraitKind
              ? { ...current, binding } : current);
          }} />,
        document.body,
      )}
    </>
  )}</ScreenView>;
}
