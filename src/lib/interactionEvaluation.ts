import type {
  ScenarioStatusPanel,
  StatusPanelValue,
  WorldCharacterState,
} from "../types/game";

export type CharacterInteractionEvaluation = {
  significance: "normal" | "major";
  relationshipDelta: number;
  relationshipSummary: string;
  statusStepUpdates: Array<{
    itemId: string;
    stepDelta: number;
    reason?: string;
  }>;
  activityWeightUpdates: Array<{
    sceneId: string;
    weightDelta: number;
    reason?: string;
  }>;
  memory: string;
  worldFact?: string;
  summary: string;
};

function cleanText(value: unknown, maxLength: number) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function integer(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

export function normalizeCharacterInteractionEvaluation(
  raw: unknown,
  character: WorldCharacterState,
  statusPanel?: ScenarioStatusPanel | null,
): CharacterInteractionEvaluation {
  const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const significance = source.significance === "major" ? "major" : "normal";
  const relationshipLimit = significance === "major" ? 10 : 5;
  const allowedStatusIds = new Set(
    (statusPanel?.items || [])
      .filter((item) => (item.group || "player") === "character" && item.aiWritable !== false)
      .map((item) => item.id),
  );
  const allowedSceneIds = new Set(
    (character.activityLocations || [])
      .map((location) => String(location.sceneId || ""))
      .filter(Boolean),
  );
  const seenStatusIds = new Set<string>();
  const seenSceneIds = new Set<string>();
  const rawStatusUpdates = Array.isArray(source.statusStepUpdates) ? source.statusStepUpdates : [];
  const rawWeightUpdates = Array.isArray(source.activityWeightUpdates) ? source.activityWeightUpdates : [];
  const rawWorldFact = cleanText(source.worldFact, 48);
  const worldFact =
    rawWorldFact && !/^(null|none|无|暂无|无事|没有)$/i.test(rawWorldFact)
      ? rawWorldFact
      : undefined;
  return {
    significance,
    relationshipDelta: integer(source.relationshipDelta, 0, -relationshipLimit, relationshipLimit),
    relationshipSummary: cleanText(source.relationshipSummary, 220),
    statusStepUpdates: rawStatusUpdates.flatMap((value) => {
      const update = value && typeof value === "object" ? value as Record<string, unknown> : {};
      const itemId = cleanText(update.itemId, 80);
      if (!allowedStatusIds.has(itemId) || seenStatusIds.has(itemId)) return [];
      seenStatusIds.add(itemId);
      const stepDelta = integer(update.stepDelta, 0, -3, 3);
      return stepDelta === 0
        ? []
        : [{ itemId, stepDelta, reason: cleanText(update.reason, 180) || undefined }];
    }),
    activityWeightUpdates: rawWeightUpdates.flatMap((value) => {
      const update = value && typeof value === "object" ? value as Record<string, unknown> : {};
      const sceneId = cleanText(update.sceneId, 120);
      if (!allowedSceneIds.has(sceneId) || seenSceneIds.has(sceneId)) return [];
      seenSceneIds.add(sceneId);
      const weightDelta = integer(update.weightDelta, 0, -100, 100);
      return weightDelta === 0
        ? []
        : [{ sceneId, weightDelta, reason: cleanText(update.reason, 180) || undefined }];
    }),
    memory: cleanText(source.memory, 480),
    ...(worldFact ? { worldFact } : {}),
    summary: cleanText(source.summary, 300),
  };
}

function updateNumberStatusValue(params: {
  current: StatusPanelValue | undefined;
  initial: StatusPanelValue;
  step?: number;
  min?: number;
  max?: number;
  stepDelta: number;
}) {
  const initial = Number(params.initial);
  const current = Number(params.current);
  const base = Number.isFinite(current) ? current : Number.isFinite(initial) ? initial : 0;
  const step = Number.isFinite(Number(params.step)) && Number(params.step) !== 0
    ? Number(params.step)
    : 1;
  const next = base + params.stepDelta * step;
  const min = Number.isFinite(Number(params.min)) ? Number(params.min) : -1_000_000;
  const max = Number.isFinite(Number(params.max)) ? Number(params.max) : 1_000_000;
  return Math.max(min, Math.min(max, next));
}

/** Numeric write-back shared with the nightly chronicle. No memory or location edits. */
export function adjustedInteractionValues(
  character: WorldCharacterState,
  evaluation: Pick<CharacterInteractionEvaluation, "relationshipDelta" | "relationshipSummary" | "statusStepUpdates">,
  panel?: ScenarioStatusPanel | null,
) {
  const statusItems = new Map((panel?.items || []).map((item) => [item.id, item]));
  const statusValues = { ...(character.statusValues || {}) };
  for (const update of evaluation.statusStepUpdates) {
    const item = statusItems.get(update.itemId);
    if (!item || panel?.enabled === false || item.aiWritable === false || item.type !== "number" || (item.group || "player") !== "character") continue;
    statusValues[update.itemId] = updateNumberStatusValue({
      current: statusValues[update.itemId],
      initial: item.initialValue,
      step: item.step,
      min: item.min,
      max: item.max,
      stepDelta: update.stepDelta,
    });
  }
  const relationshipValue = Math.max(
    -100,
    Math.min(100, Math.round(Number(character.relationshipValue) || 0) + evaluation.relationshipDelta),
  );
  return { relationshipValue, relationship: evaluation.relationshipSummary || character.relationship, statusValues };
}

export function applyCharacterInteractionEvaluation(params: {
  character: WorldCharacterState;
  evaluation: CharacterInteractionEvaluation;
  statusPanel?: ScenarioStatusPanel | null;
  now?: number;
}) {
  const { character, evaluation } = params;
  const activityDeltaByScene = new Map(
    evaluation.activityWeightUpdates.map((update) => [update.sceneId, update.weightDelta]),
  );
  const activityLocations = (character.activityLocations || []).map((location) => {
    const sceneId = String(location.sceneId || "");
    const delta = activityDeltaByScene.get(sceneId);
    if (!delta) return location;
    return {
      ...location,
      weight: Math.max(1, Math.min(1000, Math.round(Number(location.weight) || 1) + delta)),
      updatedAt: params.now || Date.now(),
    };
  });
  const memory = evaluation.memory
    ? [character.memory, evaluation.memory].filter(Boolean).join("\n").slice(-1600)
    : character.memory;
  return {
    ...character,
    ...adjustedInteractionValues(character, evaluation, params.statusPanel),
    activityLocations,
    memory,
    updatedAt: params.now || Date.now(),
  } satisfies WorldCharacterState;
}
