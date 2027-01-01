import { startTransition, useLayoutEffect, useRef, useState } from "react";
import { sameJsonContent } from "../lib/jsonContent";
import type {
  RoundData,
  Scenario,
  ScenarioCharacterReferenceImage,
  ScenarioConceptImage,
  ScenarioMapRegion,
  ScenarioOpeningSceneBlueprint,
  ScenarioOpeningFirstMomentEvent,
  ScenarioCharacterProfile,
  ScenarioCharacterRosterEntry,
  ScenarioEquipmentSlot,
  ScenarioGameplayLoop,
  ScenarioItemDefinition,
  ScenarioPresetLocation,
  ScenarioStatusPanel,
  ScenarioWorldSourceMode,
  WorldState,
} from "../types/game";
import {
  DEFAULT_WORLD_REGION_COUNT,
  normalizeWorldCharacterCount,
  normalizeWorldRegionCount,
} from "../lib/creativeWorldSize";
import {
  normalizeStyleReferenceImages,
  normalizeOpeningSceneBlueprint,
  prepareScenarioForPlayOrSave,
} from "../lib/scenarioDefaults";
import {
  deriveMapRegionsFromLocations,
  makePresetLocationsEditable,
} from "../lib/presetLocationBlueprint";
import { normalizeWorldState } from "../lib/worldState";
import {
  normalizeScenarioGameplayLoops,
  normalizeSelectedGameplayLoopId,
} from "../lib/creativeGameplay";
import {
  createDefaultOpeningFirstMomentEvent,
  normalizeOpeningFirstMomentEvent,
} from "../lib/openingFirstMoment";
import { normalizeScenarioMapSpaceId } from "../lib/illustratedMapBlueprint";
import { isCompleteCharacterDossier } from "../lib/characterDossiers";

export function normalizeParagraphCount(value: string | undefined) {
  const text = String(value || "").trim();
  const numbers = text.match(/\d+/g)?.map(Number).filter(Number.isFinite) || [];
  if (numbers.length === 0) return "4";
  if (numbers.length >= 2) {
    const low = Math.min(numbers[0], numbers[1]);
    const high = Math.max(numbers[0], numbers[1]);
    return `${Math.max(1, Math.min(6, low))}-${Math.max(1, Math.min(6, high))}`;
  }
  return String(Math.max(1, Math.min(6, numbers[0])));
}

export function isLegacyCreatorConceptStorage(scenario: Scenario) {
  const brief = scenario.creativeBrief;
  return Boolean(
    brief?.creatorDraft === true &&
      !brief.sceneStyleReferenceImage &&
      !brief.characterStyleReferenceImage &&
      !brief.sceneConceptImage &&
      !brief.characterConceptImage,
  );
}

const createDefaultRound = (scenario?: Scenario): RoundData => ({
  title: "序幕",
  subtitle: scenario?.title || "游戏开始",
  images: scenario?.coverImage ? [scenario.coverImage] : [""],
  segments: [{ text: scenario?.customOpening || "", imageIndex: 0 }],
  options: [
    { id: "1", iconName: "Eye", label: "观察四周" },
    { id: "2", iconName: "Footprints", label: "开始行动" },
    { id: "3", iconName: "PenLine", label: "自由输入" },
  ],
});

const defaultStatusPanel: ScenarioStatusPanel = {
  version: 2,
  enabled: false,
  title: "状态栏",
  items: [],
};

export function normalizeSeedLocations(value: string | string[] | undefined) {
  const source = Array.isArray(value) ? value : String(value || "").split(/\r?\n/);
  const used = new Set<string>();
  return source
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    })
    .slice(0, 30);
}

export function formatSeedLocationsText(value: string[] | undefined) {
  return normalizeSeedLocations(value).join("\n");
}

function formatInitialInventoryText(value: Partial<WorldState> | undefined) {
  return normalizeWorldState(value).inventory
    .map((item) =>
      [item.name, item.type || "common", item.quantity || 1, item.description || ""].join("｜"),
    )
    .join("\n");
}

function formatInitialQuestsText(value: Partial<WorldState> | undefined) {
  return normalizeWorldState(value).quests
    .map((quest) =>
      [quest.title, quest.progress || "", quest.description || ""].join("｜"),
    )
    .join("\n");
}

function formatInitialCluesText(value: Partial<WorldState> | undefined) {
  return normalizeWorldState(value).clues
    .map((clue) => [clue.title, clue.content].join("｜"))
    .join("\n");
}

function deriveLegacyConceptPrompts(scenario: Scenario) {
  const source = String(
    scenario.creativeBrief?.wish || scenario.description || scenario.title || "这个世界",
  )
    .replace(/\s+/g, " ")
    .trim();
  const sentences = source
    .split(/[。！？!?\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const removeCreatorPrefix = (value: string) => value
    .replace(/^我想(?:要|做|设计|创建|创造)?/u, "")
    .trim();
  const theme = removeCreatorPrefix(sentences[0] || source) || "这个世界";
  return {
    scene: [theme, sentences[1]].filter(Boolean).join("。"),
    character: `三名生活在${theme}中的代表性人物全身设计，人物身份、外形和服装轮廓彼此不同。`,
  };
}

type UseScenarioEditorArgs = {
  scenarios: Scenario[];
};

export function createEditableCharacterRoster(
  scenario: Scenario,
): ScenarioCharacterRosterEntry[] {
  const completedProfileIds = new Set(
    (scenario.characterProfiles || [])
      .filter(isCompleteCharacterDossier)
      .map((profile) => profile.id),
  );

  return (scenario.creativeBrief?.characterRoster || scenario.characterProfiles || []).map(
    (entry) => ({
      id: entry.id,
      name: entry.name,
      role: entry.role || ("identity" in entry ? entry.identity : undefined),
      primaryLocationId: "primaryLocationId" in entry ? entry.primaryLocationId : undefined,
      frequentLocationIds: "frequentLocationIds" in entry ? entry.frequentLocationIds : undefined,
      activityLocationWeights: "activityLocationWeights" in entry && entry.activityLocationWeights
        ? { ...entry.activityLocationWeights }
        : undefined,
      primaryRegionId: "primaryRegionId" in entry ? entry.primaryRegionId : undefined,
      frequentRegionIds: "frequentRegionIds" in entry ? entry.frequentRegionIds : undefined,
      coreSchedule: "coreSchedule" in entry ? entry.coreSchedule : undefined,
      ...("visitActionsByLocationId" in entry && entry.visitActionsByLocationId && {
        visitActionsByLocationId: { ...entry.visitActionsByLocationId },
      }),
      profileStatus: completedProfileIds.has(entry.id)
        ? "completed" as const
        : "planned" as const,
    }),
  );
}

export function groupEditableCharacterRosterByRegion(
  regions: ScenarioMapRegion[],
  roster: ScenarioCharacterRosterEntry[],
) {
  const regionIds = new Set(regions.map((region) => region.id));
  const groups = regions
    .map((region) => ({
      id: region.id,
      name: region.name,
      regionId: region.id,
      members: roster.filter((entry) => entry.primaryRegionId === region.id),
    }))
    .filter((group) => group.members.length > 0);
  const unassigned = roster.filter(
    (entry) => !entry.primaryRegionId || !regionIds.has(entry.primaryRegionId),
  );

  if (unassigned.length > 0) {
    groups.push({
      id: "creator-roster-unassigned",
      name: "尚未安排主要场景",
      regionId: "",
      members: unassigned,
    });
  }

  return groups;
}

export function useScenarioEditor({ scenarios }: UseScenarioEditorArgs) {
  const [viewingScenario, setViewingScenario] = useState<Scenario | null>(null);
  // The library outlives the modal. Jobs started before preview must see later
  // edits, removals and any new editor for the same project.
  const latestScenariosRef = useRef(scenarios);
  const editingProjectIdRef = useRef(viewingScenario?.id);
  useLayoutEffect(() => { latestScenariosRef.current = scenarios; }, [scenarios]);
  useLayoutEffect(() => { editingProjectIdRef.current = viewingScenario?.id; }, [viewingScenario?.id]);
  // Opening used to mount the whole editor once with the previous project's
  // fields, then again with the loaded values. Keep an active editor mounted
  // across in-place project changes so its running jobs are not interrupted.
  const [editorFieldsReady, setEditorFieldsReady] = useState(false);
  const [editCreativeWish, setEditCreativeWish] = useState("");
  const [editWorldSourceMode, setEditWorldSourceMode] = useState<ScenarioWorldSourceMode>("unspecified");
  const [editWorldSourceName, setEditWorldSourceName] = useState("");
  const [editRegionCount, setEditRegionCount] = useState(DEFAULT_WORLD_REGION_COUNT);
  const [editCharacterCount, setEditCharacterCount] = useState(10);
  const [editCharacterRoster, setEditCharacterRoster] = useState<ScenarioCharacterRosterEntry[]>([]);
  const [editCreativePlanText, setEditCreativePlanText] = useState("");
  const [editWorldSpaceStructure, setEditWorldSpaceStructure] = useState("");
  const [editWorldCharacterStructure, setEditWorldCharacterStructure] = useState("");
  const [editCreativeRevision, setEditCreativeRevision] = useState("");
  const [editGameplayLoops, setEditGameplayLoops] = useState<ScenarioGameplayLoop[]>([]);
  const [editSelectedGameplayLoopId, setEditSelectedGameplayLoopId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPlayerIdentity, setEditPlayerIdentity] = useState("");
  const [editStartingLocation, setEditStartingLocation] = useState("");
  const [editSeedLocationsText, setEditSeedLocationsText] = useState("");
  const [editMapRegions, setEditMapRegions] = useState<ScenarioMapRegion[]>([]);
  const [editPresetLocations, setEditPresetLocations] = useState<ScenarioPresetLocation[]>([]);
  const [editMainObjective, setEditMainObjective] = useState("");
  const [editEconomyGuide, setEditEconomyGuide] = useState("");
  const [editCurrencyName, setEditCurrencyName] = useState("钱");
  const [editStartingMoney, setEditStartingMoney] = useState(20);
  const [editLocationDesignGuide, setEditLocationDesignGuide] = useState("");
  const [editDialogueStyleGuide, setEditDialogueStyleGuide] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [editImage, setEditImage] = useState("");
  const [editImagePrompt, setEditImagePrompt] = useState("");
  const [editIllustratedMapArtGuide, setEditIllustratedMapArtGuide] = useState("");
  const [editIllustratedMapArtReferenceImage, setEditIllustratedMapArtReferenceImage] = useState("");
  const [editIllustratedMapStyleReferenceImage, setEditIllustratedMapStyleReferenceImage] =
    useState("");
  const [editCharacterArtGuide, setEditCharacterArtGuide] = useState("");
  const [editSceneConceptPrompt, setEditSceneConceptPrompt] = useState("");
  const [editCharacterConceptPrompt, setEditCharacterConceptPrompt] = useState("");
  const [editSceneStyleReferenceImage, setEditSceneStyleReferenceImage] = useState<ScenarioConceptImage>();
  const [editCharacterStyleReferenceImage, setEditCharacterStyleReferenceImage] = useState<ScenarioConceptImage>();
  const [editSceneConceptImage, setEditSceneConceptImage] = useState<ScenarioConceptImage>();
  const [editCharacterConceptImage, setEditCharacterConceptImage] = useState<ScenarioConceptImage>();
  const [editCharacterArtStyleReferences, setEditCharacterArtStyleReferences] = useState<
    ScenarioCharacterReferenceImage[]
  >([]);
  const [editStyleReferenceImages, setEditStyleReferenceImages] = useState<string[]>([]);
  const [editCharacterProfiles, setEditCharacterProfiles] = useState<ScenarioCharacterProfile[]>([]);
  const [editParagraphCount, setEditParagraphCount] = useState<string | undefined>(undefined);
  const [editOpening, setEditOpening] = useState("");
  const [editOpeningSceneBlueprint, setEditOpeningSceneBlueprint] =
    useState<ScenarioOpeningSceneBlueprint>(() => normalizeOpeningSceneBlueprint(null));
  const [editOpeningFirstMomentEvent, setEditOpeningFirstMomentEvent] =
    useState<ScenarioOpeningFirstMomentEvent>(createDefaultOpeningFirstMomentEvent);
  const [editCustomRound, setEditCustomRound] = useState<RoundData>(
    createDefaultRound(),
  );
  const [editStatusPanel, setEditStatusPanel] =
    useState<ScenarioStatusPanel>(defaultStatusPanel);
  const [editEquipmentSlots, setEditEquipmentSlots] = useState<ScenarioEquipmentSlot[]>([]);
  const [editItemDefinitions, setEditItemDefinitions] = useState<ScenarioItemDefinition[]>([]);
  const [editInitialInventoryText, setEditInitialInventoryText] = useState("");
  const [editInitialQuestsText, setEditInitialQuestsText] = useState("");
  const [editInitialCluesText, setEditInitialCluesText] = useState("");

  // Commit the library snapshot and editor fields before another async
  // generation result can observe a mixture of old and newly saved state.
  useLayoutEffect(() => {
    if (!viewingScenario) return;
    const latestScenario = scenarios.find((scenario) => scenario.id === viewingScenario.id);
    if (!latestScenario || latestScenario === viewingScenario) return;
    if (sameJsonContent(latestScenario, viewingScenario)) return;
    setViewingScenario(latestScenario);
  }, [scenarios, viewingScenario]);

  useLayoutEffect(() => {
    if (!viewingScenario) {
      setEditorFieldsReady(false);
      return;
    }
    startTransition(() => setEditorFieldsReady(true));
    setEditCreativeWish(viewingScenario.creativeBrief?.wish || "");
    setEditWorldSourceMode(viewingScenario.creativeBrief?.worldSourceMode || "unspecified");
    setEditWorldSourceName(viewingScenario.creativeBrief?.worldSourceName || "");
    setEditRegionCount(
      normalizeWorldRegionCount(
        viewingScenario.creativeBrief?.regionCount,
        viewingScenario.creativeBrief?.worldSize,
      ),
    );
    setEditCharacterCount(
      normalizeWorldCharacterCount(
        viewingScenario.creativeBrief?.characterCount,
        viewingScenario.creativeBrief?.regionCount,
      ),
    );
    setEditCharacterRoster(createEditableCharacterRoster(viewingScenario));
    setEditCreativePlanText(viewingScenario.creativeBrief?.planText || "");
    setEditWorldSpaceStructure(viewingScenario.creativeBrief?.worldSpaceStructure || "");
    setEditWorldCharacterStructure(viewingScenario.creativeBrief?.worldCharacterStructure || "");
    setEditCreativeRevision(viewingScenario.creativeBrief?.revisionInstruction || "");
    const gameplayLoops = normalizeScenarioGameplayLoops(
      viewingScenario.creativeBrief?.gameplayLoops,
    );
    setEditGameplayLoops(gameplayLoops);
    setEditSelectedGameplayLoopId(
      normalizeSelectedGameplayLoopId(
        gameplayLoops,
        viewingScenario.creativeBrief?.selectedGameplayLoopId,
      ),
    );
    setEditTitle(viewingScenario.title || "");
    setEditDesc(viewingScenario.description || "");
    setEditPlayerIdentity(viewingScenario.playerIdentity || "");
    setEditStartingLocation(viewingScenario.startingLocation || "");
    const preparedScenario = prepareScenarioForPlayOrSave(viewingScenario);
    setEditSeedLocationsText(formatSeedLocationsText(viewingScenario.seedLocations));
    const editableLocations = makePresetLocationsEditable(preparedScenario.presetLocations);
    const isEmptyCreatorDraft =
      viewingScenario.creativeBrief?.creatorDraft === true &&
      editableLocations.length === 0 &&
      (preparedScenario.mapRegions || []).length === 0;
    setEditMapRegions(
      isEmptyCreatorDraft
        ? []
        : deriveMapRegionsFromLocations(editableLocations, preparedScenario.mapRegions).map((region) => ({
            ...region,
            mapSpaceId: normalizeScenarioMapSpaceId(region.mapSpaceId),
          })),
    );
    setEditPresetLocations(editableLocations);
    setEditMainObjective(viewingScenario.mainObjective || "");
    setEditEconomyGuide(viewingScenario.economyGuide || "");
    const initialMoney = normalizeWorldState(viewingScenario.initialWorldState).money;
    setEditCurrencyName(initialMoney.currencyName || "钱");
    setEditStartingMoney(initialMoney.amount);
    setEditLocationDesignGuide(viewingScenario.locationDesignGuide || "");
    setEditDialogueStyleGuide(viewingScenario.dialogueStyleGuide || "");
    setEditPrompt(viewingScenario.systemPrompt || "");
    setEditImage(viewingScenario.coverImage || "");
    setEditImagePrompt(viewingScenario.imagePrompt || "");
    setEditIllustratedMapArtGuide(viewingScenario.illustratedMapArtGuide || "");
    setEditIllustratedMapArtReferenceImage(viewingScenario.illustratedMapArtReferenceImage || "");
    setEditIllustratedMapStyleReferenceImage(viewingScenario.illustratedMapStyleReferenceImage || "");
    setEditCharacterArtGuide(
      viewingScenario.characterArtStyle?.prompt || viewingScenario.characterArtGuide || "",
    );
    const legacyConceptPrompts = deriveLegacyConceptPrompts(viewingScenario);
    setEditSceneConceptPrompt(
      viewingScenario.creativeBrief?.sceneConceptPrompt || legacyConceptPrompts.scene,
    );
    setEditCharacterConceptPrompt(
      viewingScenario.creativeBrief?.characterConceptPrompt || legacyConceptPrompts.character,
    );
    const usesLegacyCreatorConceptStorage = isLegacyCreatorConceptStorage(viewingScenario);
    const allSceneReferences = normalizeStyleReferenceImages(
      viewingScenario.styleReferenceImages,
      viewingScenario.referenceImage,
    );
    const allCharacterReferences = viewingScenario.characterArtStyle?.referenceImages || [];
    setEditSceneStyleReferenceImage(
      viewingScenario.creativeBrief?.sceneStyleReferenceImage ||
        (allSceneReferences[0] ? { image: allSceneReferences[0] } : undefined),
    );
    setEditCharacterStyleReferenceImage(
      viewingScenario.creativeBrief?.characterStyleReferenceImage ||
        (allCharacterReferences[0]
          ? {
              image: allCharacterReferences[0].image || allCharacterReferences[0].cutoutImage || "",
              prompt: allCharacterReferences[0].prompt,
              createdAt: allCharacterReferences[0].createdAt,
            }
          : undefined),
    );
    setEditSceneConceptImage(
      viewingScenario.creativeBrief?.sceneConceptImage ||
        (usesLegacyCreatorConceptStorage
          ? allSceneReferences
              .filter((image) => !image.startsWith("data:image/"))
              .map((image) => ({ image }))[0]
          : undefined),
    );
    setEditCharacterConceptImage(
      viewingScenario.creativeBrief?.characterConceptImage ||
        (usesLegacyCreatorConceptStorage
          ? allCharacterReferences
              .filter((reference) => Boolean(reference.prompt?.trim()))
              .map((reference) => ({
                image: reference.cutoutImage || reference.image,
                prompt: reference.prompt,
                createdAt: reference.createdAt,
              }))[0]
          : undefined),
    );
    setEditCharacterArtStyleReferences(
      usesLegacyCreatorConceptStorage
        ? allCharacterReferences.filter((reference) => !reference.prompt?.trim())
        : allCharacterReferences,
    );
    setEditStyleReferenceImages(
      usesLegacyCreatorConceptStorage
        ? allSceneReferences.filter((image) => image.startsWith("data:image/"))
        : allSceneReferences,
    );
    setEditCharacterProfiles(viewingScenario.characterProfiles || []);
    setEditParagraphCount(viewingScenario.paragraphCount);
    setEditOpening(viewingScenario.customOpening || "");
    setEditOpeningSceneBlueprint(
      normalizeOpeningSceneBlueprint(viewingScenario.openingSceneBlueprint, viewingScenario),
    );
    setEditOpeningFirstMomentEvent(
      normalizeOpeningFirstMomentEvent(viewingScenario.openingFirstMomentEvent) ||
        createDefaultOpeningFirstMomentEvent(),
    );
    setEditCustomRound(viewingScenario.customRound || createDefaultRound(viewingScenario));
    setEditStatusPanel(viewingScenario.statusPanel || defaultStatusPanel);
    setEditEquipmentSlots(preparedScenario.equipmentSlots || []);
    setEditItemDefinitions(preparedScenario.itemDefinitions || []);
    setEditInitialInventoryText(formatInitialInventoryText(viewingScenario.initialWorldState));
    setEditInitialQuestsText(formatInitialQuestsText(viewingScenario.initialWorldState));
    setEditInitialCluesText(formatInitialCluesText(viewingScenario.initialWorldState));
  }, [viewingScenario]);

  return {
    editorFieldsReady,
    latestScenariosRef,
    editingProjectIdRef,
    viewingScenario,
    setViewingScenario,
    editCreativeWish,
    setEditCreativeWish,
    editWorldSourceMode,
    setEditWorldSourceMode,
    editWorldSourceName,
    setEditWorldSourceName,
    editRegionCount,
    setEditRegionCount,
    editCharacterCount,
    setEditCharacterCount,
    editCharacterRoster,
    setEditCharacterRoster,
    editCreativePlanText,
    setEditCreativePlanText,
    editWorldSpaceStructure,
    setEditWorldSpaceStructure,
    editWorldCharacterStructure,
    setEditWorldCharacterStructure,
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
    setEditParagraphCount,
    editOpening,
    setEditOpening,
    editOpeningSceneBlueprint,
    setEditOpeningSceneBlueprint,
    editOpeningFirstMomentEvent,
    setEditOpeningFirstMomentEvent,
    editCustomRound,
    setEditCustomRound,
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
  };
}
