import type {
  Scenario,
  WorldCardViewSummary,
  WorldSaveSummary,
} from "../types/game";
import { isAutoOpeningScene } from "./scenarioDefaults";

export function pickBestInitialOpeningScene(scenario: Scenario) {
  const candidates = (scenario.openingScenes || []).filter(
    (candidate) => !isAutoOpeningScene(candidate) && candidate.scene,
  );
  if (!candidates.length) return undefined;
  const preferredStart = String(
    scenario.startingLocation || scenario.openingSceneBlueprint?.locationName || "",
  ).trim();
  const scoreCandidate = (candidate: (typeof candidates)[number]) => {
    const count = 1 + (candidate.scenes?.length || 0);
    const matchesStart =
      Boolean(preferredStart) &&
      (String(candidate.scene?.title || "").trim() === preferredStart ||
        String(candidate.scene?.locationKey || "").trim() === preferredStart ||
        String(candidate.title || "").trim() === preferredStart);
    return { matchesStart, count };
  };
  let best = candidates[0];
  let bestScore = scoreCandidate(best);
  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    const score = scoreCandidate(candidate);
    // Prefer an opening rooted at scenario.startingLocation; otherwise prefer the richest package, newest on tie.
    if (
      (score.matchesStart && !bestScore.matchesStart) ||
      (score.matchesStart === bestScore.matchesStart && score.count >= bestScore.count)
    ) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

function countInitialScenes(scenario: Scenario) {
  const opening = pickBestInitialOpeningScene(scenario);
  return opening ? 1 + (opening.scenes?.length || 0) : 0;
}

const legacyTitle = "幻想乡 · 4K 入景试玩";
const gensokyoId = "custom_gensokyo_20261221_max_review";

export function worldTitle(scenario: Scenario) {
  return scenario.id === gensokyoId && scenario.title === legacyTitle ? "幻想乡" : scenario.title;
}

export function matchesScenario(save: Pick<WorldSaveSummary, "scenarioId" | "scenarioTitle">, scenario: Scenario) {
  if (save.scenarioId) return save.scenarioId === scenario.id;
  return Boolean(save.scenarioTitle && (save.scenarioTitle === scenario.title ||
    (scenario.id === gensokyoId && [legacyTitle, "幻想乡"].includes(save.scenarioTitle))));
}

export function savesForWorld(scenario: Scenario, saves: WorldSaveSummary[]) {
  return saves.filter((save) => matchesScenario(save, scenario))
    .sort((left, right) => parseUpdatedAt(right.updatedAt) - parseUpdatedAt(left.updatedAt));
}

function parseUpdatedAt(value: string) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function buildWorldCardViewSummary(
  scenario: Scenario,
  saves: WorldSaveSummary[],
): WorldCardViewSummary {
  const initialSceneCount = countInitialScenes(scenario);
  const relatedSaves = savesForWorld(scenario, saves);
  const explorationSave = relatedSaves.find(
    (save) => save.sceneCount > Math.max(1, initialSceneCount),
  );

  return {
    scenarioId: scenario.id,
    title: worldTitle(scenario),
    description: scenario.description,
    coverImage: scenario.coverImage,
    hasCreatorArchive: Boolean(scenario.creativeBrief),
    hasInitialWorld:
      initialSceneCount > 0 ||
      (scenario.creativeBrief?.creatorDraft !== true &&
        Boolean(scenario.systemPrompt || scenario.description)),
    hasExplorationWorld: Boolean(explorationSave),
    initialSceneCount,
    explorationSave,
  };
}
