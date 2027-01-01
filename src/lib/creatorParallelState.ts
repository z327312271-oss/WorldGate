import type { Scenario } from "../types/game";
import { creatorWorldEditRevision } from "../../shared/creatorWorldEdits";

// Ignore only sibling-owned output, never the world/scene facts used as input.
// Callers still merge their own fields into the latest snapshot.
export function creatorParallelRevision(scenario: Scenario, branch: "briefs" | "characters") {
  const { styleReferenceImages, referenceImage, characterArtStyle, ...rest } = scenario;
  const { sceneStyleReferenceImage, characterStyleReferenceImage, ...brief } = scenario.creativeBrief || {};
  const projected = {
    ...rest, creativeBrief: brief,
    characterArtStyle: { prompt: characterArtStyle?.prompt || scenario.characterArtGuide || "" },
  } as Scenario;
  if (branch === "characters") {
    projected.presetLocations = scenario.presetLocations?.map(({ imagePromptHint, ...location }) => location);
  } else {
    projected.characterProfiles = undefined;
    for (const key of ["characterRoster", "characterTextDraft", "characterPlanningVersion",
      "characterCount", "characterDesignInstruction"] as const) {
      delete projected.creativeBrief![key];
    }
  }
  // The guide text is input; only newly generated reference images are ignored.
  return creatorWorldEditRevision(projected);
}

export function creatorStyleRevision(scenario: Scenario) {
  return creatorWorldEditRevision({
    id: scenario.id, imagePrompt: scenario.imagePrompt, characterArtGuide: scenario.characterArtGuide,
    characterArtStyle: scenario.characterArtStyle, styleReferenceImages: scenario.styleReferenceImages,
    referenceImage: scenario.referenceImage,
    creativeBrief: {
      sceneStyleReferenceImage: scenario.creativeBrief?.sceneStyleReferenceImage,
      characterStyleReferenceImage: scenario.creativeBrief?.characterStyleReferenceImage,
    },
  } as Scenario);
}
