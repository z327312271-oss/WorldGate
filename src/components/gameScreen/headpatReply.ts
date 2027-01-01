import type { SceneEventParticipant } from "../../types/game";
import { matchesHeadpatParticipant, type PendingHeadpatEntry } from "./headpatContext";

// Only the shipped world and its two local authoring versions, never a title match.
const worlds = new Set([
  "custom_gensokyo_20261221_max_review",
  "custom_gensokyo_20261220_full",
  "imported_1787250367287_p8zdj",
]);
export function supportsHeadpatReply(scenarioId: string) {
  return worlds.has(scenarioId);
}

export const HEADPAT_REPLY_CHANCE = 0.1;

// Only a fresh, eligible touch rolls. Pending counts describe the action, not its odds.
export function createHeadpatReactions(random = Math.random) {
  const blockedUntil = new Map<string, number>();
  return {
    touch(key: string, now = Date.now()) {
      return now >= (blockedUntil.get(key) ?? 0) && random() < HEADPAT_REPLY_CHANCE;
    },
    delivered(key: string, now = Date.now()) {
      blockedUntil.set(key, now + 30_000);
    },
  };
}

export function headpatTarget(entry: PendingHeadpatEntry, participants: SceneEventParticipant[]) {
  const matches = participants.filter(p => matchesHeadpatParticipant(entry, p));
  return matches.find(p => entry.characterId && (p.characterId === entry.characterId || p.id === entry.characterId))
    ?? (matches.length === 1 ? matches[0] : undefined);
}
