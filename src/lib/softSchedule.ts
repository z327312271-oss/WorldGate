import type { WorldCharacterScheduleBlock, WorldCharacterState } from "../types/game";

// Some creator worlds materialized the same item twice. Softening a rule must also
// release its exact single-action mirror, never an independent shift or a lottery.
export function isSoftScheduleMirror(character: WorldCharacterState, block: WorldCharacterScheduleBlock) {
  if (block.candidates.length !== 1) return false;
  const rule = character.routineProfile?.rules?.find(r => r.kind === "gravity" && r.id === block.id &&
    r.startMinute === block.startMinute && r.endMinute === block.endMinute);
  return Boolean(rule?.sceneId && character.schedule?.actions.some(a =>
    a.id === block.candidates[0].actionId && a.sceneId === rule.sceneId));
}
