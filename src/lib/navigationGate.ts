import type {
  Scenario,
  SceneHotspot,
  SceneSnapshot,
  StatusPanelValues,
  WorldCharacterState,
  WorldState,
} from "../types/game";
import { evaluateGameplayRule } from "./gameplayRules";
import { normalizeGameplayRule } from "./gameplayRules";

/** Use the same entrance checks when a situation is entered through its map. */
export function evaluateSceneNavigationGate(params: {
  scenes: Record<string, SceneSnapshot>;
  fromSceneId: string | null;
  toSceneId: string;
  scenario?: Scenario | null;
  worldState: WorldState;
  statusValues: StatusPanelValues;
  worldCharacters: Record<string, WorldCharacterState>;
}) {
  if (params.fromSceneId === params.toSceneId) return null;
  const routes = Object.values(params.scenes).flatMap((scene) => (scene.hotspots || [])
    .filter((h) => (h.type === "entrance" || h.type === "return") && h.targetSceneId === params.toSceneId)
    .map((hotspot) => ({ sceneId: scene.id, hotspot })));
  const direct = routes.filter((r) => r.sceneId === params.fromSceneId);
  const evaluations = (direct.length ? direct : routes).map(({ hotspot }) => ({
    hotspot, evaluation: evaluateNavigationGate({ ...params, hotspot }),
  }));
  if (evaluations.some(({ evaluation }) => !evaluation || evaluation.available)) return null;
  return evaluations[0] || null;
}

export function normalizeNavigationGateRule(value: unknown, fallbackId?: string) {
  if (!value || typeof value !== "object") return null;
  const normalized = normalizeGameplayRule({
    ...(value as Record<string, unknown>),
    costs: [],
    effects: [{ kind: "money", operation: "set", amount: 0 }],
    repeat: { mode: "unlimited" },
  }, fallbackId);
  if (!normalized || normalized.requirements.length === 0) return null;
  return {
    ...normalized,
    costs: [],
    effects: [],
    repeat: { mode: "unlimited" as const },
  };
}

export function evaluateNavigationGate(params: {
  hotspot: SceneHotspot;
  scenario?: Scenario | null;
  worldState: WorldState;
  statusValues: StatusPanelValues;
  worldCharacters: Record<string, WorldCharacterState>;
}) {
  const { hotspot } = params;
  if (
    (hotspot.type !== "entrance" && hotspot.type !== "return") ||
    !hotspot.gameplayRule
  ) {
    return null;
  }
  const evaluation = evaluateGameplayRule({
    // Navigation uses the existing rule vocabulary only as a read-only gate.
    // Costs, effects and repeat settlement remain explicit rule_action behavior.
    rule: {
      ...hotspot.gameplayRule,
      costs: [],
      effects: [{
        kind: "money",
        operation: "set",
        amount: params.worldState.money.amount,
      }],
      repeat: { mode: "unlimited" },
    },
    fallbackId: hotspot.id,
    scenario: params.scenario,
    worldState: params.worldState,
    statusValues: params.statusValues,
    worldCharacters: params.worldCharacters,
  });
  return { ...evaluation, effects: [] };
}
