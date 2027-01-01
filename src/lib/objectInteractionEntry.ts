import type { WorldCharacterState } from "../types/game";
import { isFollowingPlayer } from "./worldCharacters";

const GENERIC_REGION_INTERACTION_INPUTS = new Set([
  "互动",
  "互动调查",
  "互动对象",
  "互动景物",
  "查看",
  "观察",
  "看看",
  "检查",
]);

/**
 * Picks the most natural default character for G47/G58 object interaction:
 * 1) Explicit preferred character (e.g. launched from that character's dialogue / follow bar)
 * 2) First currently following companion (sorted by followedAt)
 * 3) Sole present character in the scene
 * 4) "" (solo inspect) when 0 or multiple non-following characters are present without preference
 */
export function resolveDefaultObjectInteractionCharacterId(params: {
  preferredCharacterId?: string | null;
  presentIds: readonly string[];
  characters: Record<string, WorldCharacterState>;
}): string {
  const presentSet = new Set(params.presentIds || []);
  const preferred = String(params.preferredCharacterId || "").trim();
  if (preferred && presentSet.has(preferred) && params.characters[preferred]) {
    return preferred;
  }

  const presentChars = (params.presentIds || [])
    .filter((id) => Boolean(params.characters[id]))
    .map((id) => params.characters[id])
    .sort(
      (a, b) =>
        Number(isFollowingPlayer(b)) - Number(isFollowingPlayer(a)) ||
        (a.followRestore?.followedAt ?? 0) - (b.followRestore?.followedAt ?? 0),
    );

  const follower = presentChars.find((ch) => isFollowingPlayer(ch));
  if (follower) return follower.id;
  if (presentChars.length === 1) return presentChars[0].id;
  return "";
}

/**
 * Returns true when the player already typed a concrete action inside the box-select bar,
 * so ObjectInteractionPanel can immediately fire that turn instead of requiring a second click.
 */
export function shouldAutoSubmitObjectInteraction(initialInput?: string | null): boolean {
  const trimmed = String(initialInput || "").trim();
  if (trimmed.length < 2) return false;
  return !GENERIC_REGION_INTERACTION_INPUTS.has(trimmed);
}

/**
 * Functional (G65-compliant) guide text shown at top of the panorama while box-selecting.
 */
export function buildObjectInteractionRegionGuide(characterName?: string | null): string {
  const name = String(characterName || "").trim();
  if (name) {
    return `拖动框选眼前想和「${name}」一起互动的景物 · 点击右侧关闭或按 ESC 退出`;
  }
  return "在画面上拖动鼠标框选任意区域 · 点击右侧关闭或按 ESC 退出";
}
