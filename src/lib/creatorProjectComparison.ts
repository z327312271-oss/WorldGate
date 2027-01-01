import { sameJsonContent } from "./jsonContent";
import type { Scenario } from "../types/game";

// Same JSON content rule as creatorProjectValue, for in-memory project snapshots.
// No sorted clone, intermediate multi-MB strings, hashes or cross-edit caches.
// The saved/opened baseline is a structuredClone, not the live editor object.
export function sameCreatorProject(left: Scenario | null, right: Scenario | null): boolean {
  return sameJsonContent(left, right, true);
}

// Starting play rebuilds these three timestamps even when the editor was
// untouched. Preserve all other dates (including character and image revisions).
export function sameProjectForPlay(previous: Scenario, next: Scenario) {
  const state = next.initialWorldState;
  const prior = previous.initialWorldState;
  return sameJsonContent(previous, {
    ...next,
    creativeBrief: next.creativeBrief && { ...next.creativeBrief, updatedAt: previous.creativeBrief?.updatedAt },
    initialWorldState: state && {
      ...state,
      money: state.money && { ...state.money, updatedAt: prior?.money?.updatedAt },
      entities: state.entities && { ...state.entities, updatedAt: prior?.entities?.updatedAt },
    },
  }, false);
}
