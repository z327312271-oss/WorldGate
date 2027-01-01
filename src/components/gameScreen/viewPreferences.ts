// Extracted from ../GameScreen.tsx without behavior changes.
import type { StatusPanelItem, StatusPanelValue } from "../../types/game";

export type SceneViewMode = "player" | "creator";

export type SceneMapScope = "regions" | "allLocations" | "region";

export type SceneMapViewMode = "illustrated" | "layered";

export type HotspotFeedbackKind = "select" | "open" | "travel" | "error";

export type HotspotFeedbackCue = {
  id: string;
  kind: HotspotFeedbackKind;
  nonce: number;
};

export type SceneTransitionCue = {
  nonce: number;
  startedAt: number;
  sourceSceneId: string;
  originX: number;
  originY: number;
  mapOriginX: number;
  mapOriginY: number;
  mode: "push" | "map-zoom";
  targetSceneId?: string;
};

export type SceneTransitionOrigin = {
  clientX: number;
  clientY: number;
};

export const sceneMapScopeLabels: Record<SceneMapScope, string> = {
  regions: "区域总览",
  allLocations: "世界总览",
  region: "当前区域",
};

export const SCENE_MAP_VIEW_MODE_STORAGE_KEY = "world-gate.scene-map-view-mode";

export function loadSceneMapViewModePreference(): SceneMapViewMode {
  if (typeof window === "undefined") return "layered";
  try {
    const saved = window.localStorage.getItem(SCENE_MAP_VIEW_MODE_STORAGE_KEY);
    return saved === "illustrated" ? "illustrated" : "layered";
  } catch {
    return "layered";
  }
}

export function saveSceneMapViewModePreference(mode: SceneMapViewMode) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SCENE_MAP_VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // Storage can be disabled in private or embedded browser contexts.
  }
}

export const SCENE_TRANSITION_SWITCH_MS = 240;

export const SCENE_MAP_TRANSITION_SWITCH_MS = 0;

export const SCENE_TRANSITION_SAFETY_MS = 15000;

export function getStatusNumberPercent(item: StatusPanelItem, value: StatusPanelValue | undefined) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  const min = Number.isFinite(Number(item.min)) ? Number(item.min) : 0;
  const max = Number.isFinite(Number(item.max)) ? Number(item.max) : 100;
  if (max <= min) return Math.max(0, Math.min(100, number));
  return Math.max(0, Math.min(100, ((number - min) / (max - min)) * 100));
}

export function getStatusTone(index: number) {
  const tones = [
    {
      text: "text-emerald-50",
      bar: "from-emerald-300 to-teal-200",
      chip: "border-emerald-200/20 bg-emerald-300/10 text-emerald-50/82",
    },
    {
      text: "text-sky-50",
      bar: "from-sky-300 to-cyan-200",
      chip: "border-sky-200/20 bg-sky-300/10 text-sky-50/82",
    },
    {
      text: "text-amber-50",
      bar: "from-amber-300 to-yellow-200",
      chip: "border-amber-200/20 bg-amber-300/10 text-amber-50/82",
    },
    {
      text: "text-fuchsia-50",
      bar: "from-fuchsia-300 to-pink-200",
      chip: "border-fuchsia-200/20 bg-fuchsia-300/10 text-fuchsia-50/82",
    },
  ];
  return tones[index % tones.length];
}
