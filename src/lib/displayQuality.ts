import { useSyncExternalStore } from "react";

export const qualityNames = { auto: "自动", high: "高画质", balanced: "均衡", smooth: "流畅" } as const;
export type DisplayQuality = keyof typeof qualityNames;
type Tier = Exclude<DisplayQuality, "auto">;
const profiles = {
  high: { fps: 60, ratio: 2, returnMs: 15000, portraitMs: 15000 },
  balanced: { fps: 30, ratio: 1, returnMs: 8000, portraitMs: 8000 },
  smooth: { fps: 24, ratio: .75, returnMs: 0, portraitMs: 4000 },
} as const;

export function initialTier(cores?: number, memoryGiB?: number): Tier {
  if ((cores && cores <= 4) || (memoryGiB && memoryGiB <= 4)) return "smooth";
  if (!cores || cores < 8 || !memoryGiB || memoryGiB < 8) return "balanced";
  return "high";
}

// Terrain is an explicit local preference, independent of automatic quality changes.
const reliefKey = "world-gate.map-relief.v1";
function readMapRelief() {
  try { return window.localStorage.getItem(reliefKey) !== "off"; }
  catch { return true; }
}
let relief = { enabled: readMapRelief(), persisted: true };
const reliefListeners = new Set<() => void>();
function watchRelief(listener: () => void) {
  reliefListeners.add(listener);
  return () => { reliefListeners.delete(listener); };
}
export function mapReliefPreference() { return relief; }
export function useMapRelief() { return useSyncExternalStore(watchRelief, mapReliefPreference); }
export function setMapRelief(enabled: boolean) {
  let persisted = true;
  try { window.localStorage.setItem(reliefKey, enabled ? "on" : "off"); }
  catch { persisted = false; }
  relief = { enabled, persisted };
  reliefListeners.forEach(fn => fn());
}

const key = "world-gate.display-quality.v1";
function readPreference(): DisplayQuality {
  try {
    const value = window.localStorage.getItem(key);
    if (value && Object.hasOwn(qualityNames, value)) return value as DisplayQuality;
  } catch { /* session only */ }
  return "auto";
}
const device = typeof navigator === "undefined" ? undefined : navigator as Navigator & { deviceMemory?: number };
const initial = initialTier(device?.hardwareConcurrency, device?.deviceMemory);
let choice = readPreference();
let tier: Tier = choice === "auto" ? initial : choice;
let persisted = true;
const listeners = new Set<() => void>();
export function watchQuality(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function displayProfile() { return profiles[tier]; }
export function displayRatio(limit = 2) {
  return Math.min(window.devicePixelRatio || 1, limit, displayProfile().ratio);
}
export function useDisplayQuality() {
  useSyncExternalStore(watchQuality, () => `${choice}:${tier}:${persisted}`);
  return { choice, tier, persisted, profile: displayProfile() };
}
function apply(next: DisplayQuality, effective: Tier) {
  choice = next;
  tier = effective;
  last = count = slow = 0;
  listeners.forEach(fn => fn());
}
export function setDisplayQuality(next: DisplayQuality) {
  try { window.localStorage.setItem(key, next); persisted = true; } catch { persisted = false; }
  apply(next, next === "auto" ? initial : next);
}

// Sample active rAF callbacks BEFORE portrait throttling. Count one sample per
// display frame, not per actor. Pauses, tab switches and one-off stalls don't count.
let last = 0, count = 0, slow = 0;
export function sampleDisplayFrame(time: number, frameDuration?: number) {
  if (choice !== "auto" || tier === "smooth" || time === last) return;
  const interval = time - last;
  last = time;
  const gap = frameDuration ?? interval;
  if (interval > 150 || gap <= 0 || gap > 150 || document.hidden) { count = slow = 0; return; }
  if (gap > (tier === "high" ? 27 : 40)) slow++;
  if (++count < 90) return;
  if (slow >= 60) apply("auto", tier === "high" ? "balanced" : "smooth");
  count = slow = 0;
}

// Advance the deadline rather than rounding down to a whole number of display frames.
export function nextPortraitFrame(time: number, due: number, fps: number) {
  const step = 1000 / fps;
  return (due && Math.abs(time - due) < step ? due : time) + step;
}
