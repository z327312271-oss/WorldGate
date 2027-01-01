import { mergeStatusValues, normalizeStatusPanel } from "../../lib/statusPanel";
import { prepareScenarioForPlayOrSave } from "../../lib/scenarioDefaults";
import type { ActionResolution, DirectorEventBoard, Scenario, StatusPanelValues } from "../../types/game";
import type { StoredSceneSession } from "./sessionPersistence";

export function stripStatusUpdateTargetFields(update: ActionResolution["statusUpdates"][number]) {
  const cleanUpdate = { ...update };
  delete cleanUpdate.targetParticipantId;
  delete cleanUpdate.targetCharacterId;
  delete cleanUpdate.targetCharacterName;
  return cleanUpdate;
}

export function didEventBoardMemoryChange(previous: DirectorEventBoard, next: DirectorEventBoard) {
  if (previous.summary !== next.summary) return true;
  if (previous.recentEvents.length !== next.recentEvents.length) return true;
  if (previous.longTermSummaries.length !== next.longTermSummaries.length) return true;
  if (previous.lastLongTermCompactedAt !== next.lastLongTermCompactedAt) return true;
  if (previous.recentEvents.some((event, index) => event.id !== next.recentEvents[index]?.id || event.text !== next.recentEvents[index]?.text)) return true;
  return previous.longTermSummaries.some((summary, index) => summary.id !== next.longTermSummaries[index]?.id || summary.text !== next.longTermSummaries[index]?.text);
}

function getCharacterStatusItems(scenario: Scenario | null | undefined) {
  return normalizeStatusPanel(scenario).items.filter((item) => (item.group || "player") === "character");
}

export function pickCharacterStatusValues(scenario: Scenario | null | undefined, values: StatusPanelValues | null | undefined) {
  const next: StatusPanelValues = {};
  for (const item of getCharacterStatusItems(scenario)) {
    next[item.id] = values && Object.prototype.hasOwnProperty.call(values, item.id) ? values[item.id] : item.initialValue;
  }
  return next;
}

export function mergeStatusValuesForCharacterPrompt(
  scenario: Scenario | null | undefined,
  globalValues: StatusPanelValues | null | undefined,
  characterValues: StatusPanelValues | null | undefined,
) {
  const next = mergeStatusValues(scenario, globalValues);
  for (const item of getCharacterStatusItems(scenario)) {
    next[item.id] = characterValues && Object.prototype.hasOwnProperty.call(characterValues, item.id)
      ? characterValues[item.id]
      : item.initialValue;
  }
  return next;
}

export function buildFallbackScenarioFromSession(
  session: StoredSceneSession | null | undefined,
  titleFallback = "恢复的世界",
): Scenario | null {
  if (!session?.selectedScenarioId) return null;
  const currentScene = session.currentSceneId ? session.scenesById?.[session.currentSceneId] : null;
  const saveTitle = session.activeWorldSaveName || titleFallback;
  const locationTitle = currentScene?.title || currentScene?.state?.location || currentScene?.locationKey || "未知地点";
  const recentContext = (session.storyLog || []).slice(-6).map((entry) => entry.content).filter(Boolean).join("\n").slice(0, 1800);
  const characterNames = Object.values(session.worldCharacters || {}).map((character) => character.name).filter(Boolean).slice(0, 12).join("、");

  return prepareScenarioForPlayOrSave({
    id: session.selectedScenarioId,
    title: saveTitle,
    description: `从存档“${saveTitle}”恢复的世界。`,
    startingLocation: String(locationTitle),
    mainObjective: "延续存档中已经发生的故事，尊重现有场景、人物状态与历史事实。",
    systemPrompt: [
      `这是从存档“${saveTitle}”恢复的世界。`,
      "以存档中的场景、人物、状态和历史为事实，不重置、不改写已经发生的内容。",
      "保持原有题材与叙事风格；缺失信息只能谨慎补足，不要把未知内容当作既定事实。",
      locationTitle ? `当前地点：${locationTitle}` : "",
      characterNames ? `当前已登记人物：${characterNames}` : "",
      recentContext ? `最近经历：\n${recentContext}` : "",
    ].filter(Boolean).join("\n"),
    customOpening: recentContext || currentScene?.narrativeText || "",
    imagePrompt: currentScene?.imagePrompt || "",
    characterProfiles: Object.values(session.worldCharacters || {}).slice(0, 12).map((character) => ({
      id: character.profileId || character.id,
      name: character.name,
      role: character.role || character.currentStateLabel || "场景人物",
      personality: character.relationship || character.memory || "",
      notes: [
        character.memory,
        character.currentSceneId ? `当前或最近场景：${character.currentSceneId}` : "",
        character.importance ? `重要度：${character.importance}` : "",
      ].filter(Boolean).join("\n"),
    })),
  });
}
