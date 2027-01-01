import { useSyncExternalStore } from "react";

export const hintIds = ["panorama", "map", "event", "talk", "group", "photo", "night"] as const;
export type HintId = typeof hintIds[number];
type Guide = { mode: "welcome" | "active" | "off"; seen: HintId[] };
type Action = "start" | "skip" | "reset" | HintId;
const key = "world-gate.first-play.v1";

export function readGuide(raw: string | null): Guide {
  try {
    const value = raw && JSON.parse(raw);
    if (value && ["welcome", "active", "off"].includes(value.mode)) {
      return { mode: value.mode, seen: hintIds.filter(id => Array.isArray(value.seen) && value.seen.includes(id)) };
    }
  } catch { /* Damaged tutorial preferences must not prevent startup. */ }
  return { mode: "welcome", seen: [] };
}

export function advanceGuide(state: Guide, action: Action): Guide {
  if (action === "reset") return readGuide(null);
  if (action === "skip") return { ...state, mode: "off" };
  if (action === "start") return state.mode === "welcome" ? { ...state, mode: "active" } : state;
  if (state.mode === "off" || state.seen.includes(action)) return state;
  return { ...state, seen: [...state.seen, action] };
}

function load() {
  try {
    const record = localStorage.getItem(key);
    // Respect players who already dismissed the previous home help card.
    if (!record && (localStorage.getItem("wg_home_api_notice_dismissed_v1") === "1" ||
        JSON.parse(localStorage.getItem("world-gate.play-guide:v1") || "null")?.dismissed === true)) {
      return advanceGuide(readGuide(null), "skip");
    }
    return readGuide(record);
  } catch { return readGuide(null); }
}
let current = load();
const listeners = new Set<() => void>();
function update(value: Guide) {
  current = value;
  listeners.forEach(notify => notify());
}
function storageChanged(e: StorageEvent) {
  if (e.key === key) update(readGuide(e.newValue));
}
function subscribe(notify: () => void) {
  if (!listeners.size) window.addEventListener("storage", storageChanged);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) window.removeEventListener("storage", storageChanged);
  };
}
export function useGuide() {
  return useSyncExternalStore(subscribe, () => current);
}
export function changeGuide(action: Action) {
  const next = advanceGuide(current, action);
  if (current === next) return;
  update(next);
  try { localStorage.setItem(key, JSON.stringify(next)); }
  catch { /* Keep the choice in memory even if the device cannot persist it. */ }
}
