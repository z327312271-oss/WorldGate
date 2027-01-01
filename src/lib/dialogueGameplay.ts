import type { DialogueGameplay, Scenario, StatusPanelValues, WorldCharacterState, WorldState } from "../types/game";
import { evaluateGameplayRule, settleGameplayRuleAction } from "./gameplayRules";

export interface DialogueGameplayContext {
  scenario: Scenario;
  worldState: WorldState;
  statusValues: StatusPanelValues;
  worldCharacters: Record<string, WorldCharacterState>;
  characterId: string;
  sceneId?: string;
  locationKey?: string;
}

export function findDialogueGameplayActor(contract: DialogueGameplay | undefined, characterId: string) {
  return contract?.actors?.find((actor) => actor.characterId === characterId);
}

export function evaluateDialogueGameplayAction(context: DialogueGameplayContext, actionId: string) {
  const actor = findDialogueGameplayActor(context.scenario.dialogueGameplay, context.characterId);
  const action = actor?.actions.find((candidate) => candidate.rule.id === actionId);
  if (!action) return null;
  return { action, evaluation: evaluateGameplayRule({ ...context, rule: action.rule }) };
}

export function settleDialogueGameplayAction(context: DialogueGameplayContext, actionId: string) {
  const selected = evaluateDialogueGameplayAction(context, actionId);
  if (!selected) return null;
  // Keep the authored ID: using a message/hotspot ID here would reset once/cooldown history.
  return settleGameplayRuleAction({ ...context, rule: selected.action.rule });
}

/** Only this actor's knowledge crosses the model boundary; the whole contract never does. */
export function describeDialogueGameplay(context: DialogueGameplayContext) {
  const actor = findDialogueGameplayActor(context.scenario.dialogueGameplay, context.characterId);
  if (!actor) return null;
  const facts = (actor.facts || []).filter((fact) => evaluateGameplayRule({
    ...context,
    rule: { id: "dialogue-fact", actionLabel: "事实", requirements: fact.requirements,
      costs: [], effects: [{ kind: "money", operation: "set", amount: context.worldState.money.amount }], repeat: { mode: "unlimited" } },
  }).available).map((fact) => fact.text);
  return {
    premise: context.scenario.dialogueGameplay!.premise,
    context: actor.context,
    facts,
    actions: actor.actions.map(({ intent, rule }) => {
      const evaluation = evaluateGameplayRule({ ...context, rule });
      return {
        id: rule.id, intent, label: rule.actionLabel,
        available: evaluation.available,
        condition: evaluation.availabilityMessage,
        costs: rule.costs,
        result: rule.successMessage,
      };
    }),
  };
}
