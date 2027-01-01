import type { ScenarioCharacterRosterEntry, ScenarioCreativeBrief, ScenarioGameplayLoop } from "../types/game";
import { normalizeCreatorSession } from "./contextCompaction";
import { normalizeScenarioGameplayLoops, normalizeSelectedGameplayLoopId } from "./creativeGameplay";
import { normalizeCreatorRegionLocationCountRange, normalizeWorldCharacterCount, normalizeWorldRegionCount } from "./creativeWorldSize";
import { mergeCreatorResearch } from "./creatorResearch";

export function normalizeCreativeBrief(
  wish: string,
  planText: string,
  revisionInstruction: string,
  gameplayLoopSource: ScenarioGameplayLoop[],
  selectedGameplayLoopId: string,
  regionCount: number,
  characterCount: number,
  characterRoster: ScenarioCharacterRosterEntry[],
  previous?: ScenarioCreativeBrief,
  structure?: Pick<
    ScenarioCreativeBrief,
    | "worldSpaceStructure"
    | "worldCharacterStructure"
    | "sceneConceptPrompt"
    | "characterConceptPrompt"
  >,
): ScenarioCreativeBrief | undefined {
  const gameplayLoops = normalizeScenarioGameplayLoops(gameplayLoopSource);
  const previousSession = previous?.creatorSession
    ? normalizeCreatorSession(previous.creatorSession)
    : undefined;
  const archivedSessions = [...(previous?.archivedCreatorSessions || [])];
  if (
    previous?.creatorWorkflowVersion !== 2 &&
    previousSession &&
    (previousSession.messages.length > 0 || previousSession.summary?.content)
  ) {
    const sessionKey = `${previousSession.updatedAt}:${previousSession.messages[0]?.id || "summary"}`;
    if (!archivedSessions.some((session) =>
      `${session.updatedAt}:${session.messages[0]?.id || "summary"}` === sessionKey
    )) archivedSessions.push(previousSession);
  }
  const regionLocationCountRange = normalizeCreatorRegionLocationCountRange(
    previous?.regionLocationCountMin,
    previous?.regionLocationCountMax,
  );
  const next = {
    creatorWorkflowVersion: 2 as const,
    creatorInterview: previous?.creatorInterview,
    creatorStudio: previous?.creatorStudio,
    creatorWorldContextPack: previous?.creatorWorldContextPack,
    creatorKnowledge: previous?.creatorKnowledge,
    worldReport: previous?.worldReport,
    researchRecords: mergeCreatorResearch(previous?.researchRecords),
    regionPlanReview: previous?.regionPlanReview,
    regionCatalog: previous?.regionCatalog,
    jointPlanningDraft: previous?.jointPlanningDraft,
    regionResearchCheckpoint: previous?.regionResearchCheckpoint,
    worldResearchCheckpoint: previous?.worldResearchCheckpoint,
    worldDesignSceneLinks: previous?.worldDesignSceneLinks,
    worldDesignConnectionDraft: previous?.worldDesignConnectionDraft,
    worldDesignPassages: previous?.worldDesignPassages,
    worldDesignConnectedStrategy: previous?.worldDesignConnectedStrategy,
    worldDesignConnectedDraft: previous?.worldDesignConnectedDraft,
    regionPlanInstruction: previous?.regionPlanInstruction,
    worldEditNotes: previous?.worldEditNotes,
    worldEditPendingVisuals: previous?.worldEditPendingVisuals,
    creatorCharacterActionsByLocationId: previous?.creatorCharacterActionsByLocationId,
    creatorCharacterActionEditsByLocationId: previous?.creatorCharacterActionEditsByLocationId,
    worldEditArchivedMaps: previous?.worldEditArchivedMaps,
    worldDesign: previous?.worldDesign,
    worldDesignTarget: previous?.worldDesignTarget,
    allowWebSearch: previous?.allowWebSearch !== false,
    archivedCreatorSessions: archivedSessions.length ? archivedSessions : undefined,
    creatorDraft: previous?.creatorDraft,
    emergencyConnectionMode: previous?.emergencyConnectionMode,
    regionCount: normalizeWorldRegionCount(regionCount),
    regionCountTarget: previous?.regionCountTarget ?? null,
    regionLocationCountMin: regionLocationCountRange.min,
    regionLocationCountMax: regionLocationCountRange.max,
    worldSourceMode:
      previous?.worldSourceMode === "original" ||
      previous?.worldSourceMode === "fanwork" ||
      previous?.worldSourceMode === "unspecified"
        ? previous.worldSourceMode
        : "unspecified",
    worldSourceName: previous?.worldSourceName?.trim() || "",
    characterCount: normalizeWorldCharacterCount(characterCount, regionCount),
    characterCountReason: previous?.characterCountReason,
    characterCountManual: previous?.characterCountManual,
    characterPlanningVersion: previous?.characterPlanningVersion,
    connectionPlanningVersion: previous?.connectionPlanningVersion,
    worldDesignTopology: previous?.worldDesignTopology,
    characterTextDraft: typeof previous?.characterTextDraft?.instruction === "string"
      ? {
          instruction: previous.characterTextDraft.instruction.slice(-8000),
          rosterDraft: previous.characterTextDraft.rosterDraft?.version === 1
            && Array.isArray(previous.characterTextDraft.rosterDraft.regions)
            ? previous.characterTextDraft.rosterDraft : undefined,
          locationDraft: [1, 2].includes(previous.characterTextDraft.locationDraft?.version)
            && Array.isArray(previous.characterTextDraft.locationDraft.characters)
            ? previous.characterTextDraft.locationDraft : undefined,
        } : undefined,
    characterDesignInstruction: previous?.characterDesignInstruction,
    characterReferenceResearchGuide: previous?.characterReferenceResearchGuide?.trim() || undefined,
    characterRoster: characterRoster.map((entry) => ({
      ...previous?.characterRoster?.find(previousEntry => previousEntry.id === entry.id),
      ...entry,
      frequentLocationIds: Array.from(new Set(entry.frequentLocationIds || [])).filter(Boolean),
      frequentRegionIds: Array.from(new Set(entry.frequentRegionIds || [])).filter(Boolean),
    })),
    worldSize: previous?.worldSize,
    worldSpaceStructure:
      structure?.worldSpaceStructure?.trim() ||
      previous?.worldSpaceStructure?.trim() ||
      undefined,
    worldCharacterStructure:
      structure?.worldCharacterStructure?.trim() ||
      previous?.worldCharacterStructure?.trim() ||
      undefined,
    sceneConceptPrompt:
      structure?.sceneConceptPrompt?.trim() ||
      previous?.sceneConceptPrompt?.trim() ||
      undefined,
    characterConceptPrompt:
      structure?.characterConceptPrompt?.trim() ||
      previous?.characterConceptPrompt?.trim() ||
      undefined,
    wish: wish.trim(),
    planText: planText.trim(),
    sceneStyleReferenceImage: previous?.sceneStyleReferenceImage,
    characterStyleReferenceImage: previous?.characterStyleReferenceImage,
    sceneConceptImage: previous?.sceneConceptImage,
    characterConceptImage: previous?.characterConceptImage,
    revisionInstruction: revisionInstruction.trim(),
    gameplayLoops,
    selectedGameplayLoopId: normalizeSelectedGameplayLoopId(
      gameplayLoops,
      selectedGameplayLoopId,
    ),
    creatorSession: previous?.creatorWorkflowVersion === 2 ? previousSession : undefined,
    updatedAt: previous?.updatedAt,
  };
  return next;
}
