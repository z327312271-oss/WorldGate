import { displayProfile, watchQuality } from "../displayQuality";
import type { ActorRenderer } from "./renderer";
import type { HeadBoxRegistration } from "./touchInteractions";

// A WebGL renderer belongs to its canvas. Transfer exclusive ownership of both,
// never a pending load, React callbacks, touch state, or a character's pose.
type IdlePortrait = { key: string; actor: ActorRenderer; registration?: HeadBoxRegistration };
let cached: IdlePortrait | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
function detach() {
  clearTimeout(timer);
  window.removeEventListener("pagehide", clear);
  const entry = cached;
  cached = undefined;
  return entry;
}
function clear() { detach()?.actor.dispose(); }
const stopQuality = watchQuality(() => { if (cached) clear(); });
if (import.meta.hot) import.meta.hot.dispose(() => { stopQuality(); clear(); });

export function dialogueCacheKey(report: string, signature: string) {
  return /^\/generated-images\/character-animations\/[a-f0-9]{32}\/v[56]\/[a-f0-9]{32}\/report\.json$/.test(report)
    ? report + signature : "";
}
export function takePortrait(key: string) {
  if (!cached) return;
  const entry = detach()!;
  if (key && entry.key === key && !entry.actor.renderer.getContext().isContextLost()) return entry;
  entry.actor.dispose();
}
export function parkPortrait(entry: IdlePortrait) {
  clear();
  const { actor, key } = entry;
  const canvas = actor.canvas;
  if (!key || actor.renderer.getContext().isContextLost() || canvas.width * canvas.height > 4096 * 4096) {
    actor.dispose();
    return;
  }
  actor.clearBlush();
  actor.renderer.setSize(1, 1, false);
  cached = entry;
  timer = setTimeout(clear, displayProfile().portraitMs);
  window.addEventListener("pagehide", clear);
}
