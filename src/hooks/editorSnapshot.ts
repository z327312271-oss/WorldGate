import type {
  RoundData, Scenario, ScenarioCharacterProfile, ScenarioCharacterReferenceImage, ScenarioCharacterRosterEntry,
  ScenarioConceptImage, ScenarioCreatorSession, ScenarioEquipmentSlot, ScenarioGameplayLoop, ScenarioItemDefinition,
  ScenarioMapRegion, ScenarioMapPortalBlueprint, ScenarioMapSpaceBlueprint, ScenarioOpeningSceneBlueprint,
  ScenarioOpeningFirstMomentEvent, ScenarioPresetLocation, ScenarioStatusPanel, ScenarioWorldSourceMode,
} from "../types/game";
import type { CreatorWorldDesignTarget } from "../../shared/creatorWorldDesignTarget";
import { normalizeOpeningSceneScript, type ScenarioOpeningSceneScript } from "../../shared/worldOpening";
import { normalizeParagraphCount, normalizeSeedLocations } from "./useScenarioEditor";
import { buildInitialWorldState } from "../lib/creatorInitialState";
import { normalizeCreativeBrief } from "../lib/creatorCreativeBrief";
import { mergeOpeningSceneSnapshots, orderGeneratedRegionOpenings } from "../lib/creatorOpeningStage";
import { getCharacterReferenceDisplayImage } from "../lib/characterDossiers";
import { normalizeScenarioMapPortals } from "../lib/illustratedMapBlueprint";
import { deriveMapRegionsFromLocations, deriveScenarioLocationFieldsFromBlueprint, ensureLocationRegionIds } from "../lib/presetLocationBlueprint";
import { normalizeStyleReferenceImages, prepareScenarioForPlayOrSave } from "../lib/scenarioDefaults";

export const SINGLE_IMAGE_POSITION: Scenario["imagePosition"] = "interleaved";

export type EditorFields = {
  viewingScenario: Scenario | null;
  editCreativeWish: string;
  editWorldSourceMode: ScenarioWorldSourceMode;
  editWorldSourceName: string;
  editWorldSpaceStructure: string;
  editWorldCharacterStructure: string;
  editRegionCount: number;
  editCharacterCount: number;
  editCharacterRoster: ScenarioCharacterRosterEntry[];
  editCreativePlanText: string;
  editCreativeRevision: string;
  editGameplayLoops: ScenarioGameplayLoop[];
  editSelectedGameplayLoopId: string;
  editTitle: string;
  editDesc: string;
  editPlayerIdentity: string;
  editStartingLocation: string;
  editSeedLocationsText: string;
  editMapRegions: ScenarioMapRegion[];
  editPresetLocations: ScenarioPresetLocation[];
  editMainObjective: string;
  editEconomyGuide: string;
  editCurrencyName: string;
  editStartingMoney: number;
  editLocationDesignGuide: string;
  editDialogueStyleGuide: string;
  editPrompt: string;
  editImage: string;
  editImagePrompt: string;
  editIllustratedMapArtGuide: string;
  editIllustratedMapArtReferenceImage: string;
  editIllustratedMapStyleReferenceImage: string;
  editCharacterArtGuide: string;
  editSceneConceptPrompt: string;
  editCharacterConceptPrompt: string;
  editSceneStyleReferenceImage: ScenarioConceptImage | undefined;
  editCharacterStyleReferenceImage: ScenarioConceptImage | undefined;
  editSceneConceptImage: ScenarioConceptImage | undefined;
  editCharacterConceptImage: ScenarioConceptImage | undefined;
  editCharacterArtStyleReferences: ScenarioCharacterReferenceImage[];
  editStyleReferenceImages: string[];
  editCharacterProfiles: ScenarioCharacterProfile[];
  editParagraphCount: string | undefined;
  editOpening: string;
  editOpeningSceneBlueprint: ScenarioOpeningSceneBlueprint;
  editOpeningFirstMomentEvent: ScenarioOpeningFirstMomentEvent;
  editCustomRound: RoundData;
  editStatusPanel: ScenarioStatusPanel;
  editEquipmentSlots: ScenarioEquipmentSlot[];
  editItemDefinitions: ScenarioItemDefinition[];
  editInitialInventoryText: string;
  editInitialQuestsText: string;
  editInitialCluesText: string;
};

export type EditorDraft = EditorFields & {
  latestSavedScenario: Scenario | undefined;
  mapSpaces: ScenarioMapSpaceBlueprint[];
  mapPortals: ScenarioMapPortalBlueprint[];
  openingSceneScript: ScenarioOpeningSceneScript | undefined;
  creatorSession: ScenarioCreatorSession;
  creatorMode: boolean;
  mapBlueprintBrief: string;
  regionCountTarget: number | null;
  worldDesignTarget: CreatorWorldDesignTarget;
  editRegionLocationCountMin: number;
  editRegionLocationCountMax: number;
  characterDesignInstruction: string;
  characterReferenceResearchGuide: string;
  creatorWebSearchEnabled: boolean;
};

// No editor refs here. The caller supplies a complete set of values from a
// single render or takes a fresh reading immediately before a save/action.
export function buildEditorSnapshot(input: EditorDraft): Scenario | null {
  const {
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
    editInitialCluesText, latestSavedScenario, mapSpaces, mapPortals,
    openingSceneScript, creatorSession, creatorMode, mapBlueprintBrief,
    regionCountTarget, worldDesignTarget, editRegionLocationCountMin, editRegionLocationCountMax,
    characterDesignInstruction, characterReferenceResearchGuide, creatorWebSearchEnabled,
  } = input;
  if (!viewingScenario) return null;
  const fallbackSeedLocations = normalizeSeedLocations(editSeedLocationsText);
  const locationFields = deriveScenarioLocationFieldsFromBlueprint(editPresetLocations, {
    startingLocation: editStartingLocation,
    seedLocations: fallbackSeedLocations,
  });
  const isEmptyCreatorDraft =
    viewingScenario.creativeBrief?.creatorDraft === true &&
    editMapRegions.length === 0 &&
    editPresetLocations.length === 0;
  const mapRegions = isEmptyCreatorDraft
    ? []
    : deriveMapRegionsFromLocations(editPresetLocations, editMapRegions);
  const presetLocations = isEmptyCreatorDraft
    ? []
    : ensureLocationRegionIds(editPresetLocations, mapRegions);
  const styleReferenceImages = normalizeStyleReferenceImages(editStyleReferenceImages);
  const selectedSceneStyleReferenceImage = styleReferenceImages[0]
    ? editSceneStyleReferenceImage?.image === styleReferenceImages[0]
      ? editSceneStyleReferenceImage
      : { image: styleReferenceImages[0] }
    : undefined;
  const selectedCharacterStyleReference = editCharacterArtStyleReferences[0];
  const selectedCharacterStyleReferenceImage = selectedCharacterStyleReference
    ? editCharacterStyleReferenceImage?.image === getCharacterReferenceDisplayImage(selectedCharacterStyleReference)
      ? editCharacterStyleReferenceImage
      : {
          image: selectedCharacterStyleReference.image || selectedCharacterStyleReference.cutoutImage || "",
          prompt: selectedCharacterStyleReference.prompt,
          createdAt: selectedCharacterStyleReference.createdAt,
        }
    : undefined;
  const characterArtStyle =
    editCharacterArtGuide.trim() || editCharacterArtStyleReferences.length > 0
      ? {
          prompt: editCharacterArtGuide.trim() || undefined,
          referenceImages: editCharacterArtStyleReferences.slice(0, 12),
          updatedAt: viewingScenario.characterArtStyle?.updatedAt || Date.now(),
        }
      : undefined;
  const mergedOpeningScenes = mergeOpeningSceneSnapshots(
    latestSavedScenario?.openingScenes,
    viewingScenario.openingScenes,
  );
  const normalizedCreativeBrief = normalizeCreativeBrief(
    editCreativeWish,
    editCreativePlanText,
    editCreativeRevision,
    editGameplayLoops,
    editSelectedGameplayLoopId,
    mapRegions.length || editRegionCount,
    editCharacterCount,
    editCharacterRoster,
    {
      ...viewingScenario.creativeBrief,
      regionPlanInstruction: mapBlueprintBrief,
      worldDesignTarget,
      regionCountTarget,
      regionLocationCountMin: editRegionLocationCountMin,
      regionLocationCountMax: editRegionLocationCountMax,
      sceneConceptPrompt: editSceneConceptPrompt,
      characterConceptPrompt: editCharacterConceptPrompt,
      characterDesignInstruction,
      characterReferenceResearchGuide,
      sceneStyleReferenceImage: selectedSceneStyleReferenceImage,
      characterStyleReferenceImage: selectedCharacterStyleReferenceImage,
      sceneConceptImage: editSceneConceptImage,
      characterConceptImage: editCharacterConceptImage,
      allowWebSearch: creatorWebSearchEnabled,
      worldSourceMode: editWorldSourceMode,
      worldSourceName: editWorldSourceName,
      worldSpaceStructure: editWorldSpaceStructure,
      worldCharacterStructure: editWorldCharacterStructure,
    },
  );
  return prepareScenarioForPlayOrSave({
    ...viewingScenario,
    title: editTitle,
    description: editDesc,
    playerIdentity: editPlayerIdentity,
    startingLocation: locationFields.startingLocation,
    seedLocations: locationFields.seedLocations,
    mapRegions,
    presetLocations,
    mapSpaces,
    mapPortals: normalizeScenarioMapPortals(
      mapPortals,
      mapSpaces,
      presetLocations,
    ),
    mainObjective: editMainObjective,
    economyGuide: editEconomyGuide,
    locationDesignGuide: editLocationDesignGuide,
    dialogueStyleGuide: editDialogueStyleGuide.trim() || undefined,
    systemPrompt: editPrompt,
    coverImage: editImage,
    imagePrompt: editImagePrompt,
    illustratedMapArtGuide: editIllustratedMapArtGuide,
    illustratedMapArtReferenceImage: editIllustratedMapArtReferenceImage || undefined,
    illustratedMapStyleReferenceImage: editIllustratedMapStyleReferenceImage || undefined,
    characterArtGuide: editCharacterArtGuide,
    characterArtStyle,
    styleReferenceImages,
    referenceImage: styleReferenceImages[0] || "",
    characterRefImage: "",
    characterProfiles: editCharacterProfiles,
    openingScenes: creatorMode
      ? orderGeneratedRegionOpenings(mergedOpeningScenes, mapRegions)
      : mergedOpeningScenes,
    creativeBrief: normalizedCreativeBrief
      ? { ...normalizedCreativeBrief, creatorSession }
      : undefined,
    paragraphCount: normalizeParagraphCount(editParagraphCount),
    imageCount: "1",
    imagePosition: SINGLE_IMAGE_POSITION,
    puzzleModeEnabled: false,
    customOpening: editOpening,
    openingSceneScript: normalizeOpeningSceneScript(openingSceneScript),
    openingSceneBlueprint: editOpeningSceneBlueprint,
    openingFirstMomentEvent: editOpeningFirstMomentEvent,
    customRoundEnabled: false,
    customRound: editCustomRound,
    statusPanel: editStatusPanel,
    equipmentSlots: editEquipmentSlots,
    itemDefinitions: editItemDefinitions,
    initialWorldState: buildInitialWorldState(
      editInitialInventoryText,
      editInitialQuestsText,
      editInitialCluesText,
      editCurrencyName,
      editStartingMoney,
    ),
  } satisfies Scenario);
}
