// Extracted from ../GameScreen.tsx without behavior changes.
import { defaultPortraitGroup, normalizePortraitGroup, type PortraitGroup } from "./portraitGroup";
import { clampNumber } from "./hudLayout";

export type SceneEventLayoutMode = "side" | "bottom" | "comic";

export type FocusPanelSettings = {
  size: number;
  opacity: number;
  eventLayout: SceneEventLayoutMode;
  eventActorScale: number;
  eventFloorY: number;
  portraitGroup: PortraitGroup;
};

export type SceneEventObjectLayout = {
  x: number;
  y: number;
  scale: number;
};

export const FOCUS_PANEL_SETTINGS_STORAGE_KEY = "world-gate.focus-panel-settings.v2";

export const SCENE_EVENT_OBJECT_LAYOUT_STORAGE_KEY = "world-gate.scene-event-object-layout.v1";

export const EVENT_ACTOR_SCALE_MIN = 0.35;

export const EVENT_ACTOR_SCALE_MAX = 5.2;

export const EVENT_FLOOR_Y_MIN = -90;

export const EVENT_FLOOR_Y_MAX = 360;

export const EVENT_OBJECT_SCALE_MIN = 0.25;

export const EVENT_OBJECT_SCALE_MAX = 4;

export const DEFAULT_FOCUS_PANEL_SETTINGS: FocusPanelSettings = {
  size: 1,
  opacity: 58,
  eventLayout: "side",
  eventActorScale: 0.94,
  eventFloorY: 24,
  portraitGroup: defaultPortraitGroup,
};

export function normalizeFocusPanelSettings(value: Partial<FocusPanelSettings> | null | undefined): FocusPanelSettings {
  return {
    size: clampNumber(Number(value?.size) || DEFAULT_FOCUS_PANEL_SETTINGS.size, 0.78, 1.28),
    opacity: clampNumber(Number(value?.opacity) || DEFAULT_FOCUS_PANEL_SETTINGS.opacity, 18, 86),
    eventLayout:
      value?.eventLayout === "bottom" || value?.eventLayout === "comic"
        ? value.eventLayout
        : "side",
    eventActorScale: clampNumber(
      value?.eventActorScale == null
        ? DEFAULT_FOCUS_PANEL_SETTINGS.eventActorScale
        : Number(value.eventActorScale),
      EVENT_ACTOR_SCALE_MIN,
      EVENT_ACTOR_SCALE_MAX,
    ),
    portraitGroup: normalizePortraitGroup(value?.portraitGroup),
    eventFloorY: clampNumber(
      value?.eventFloorY == null
        ? DEFAULT_FOCUS_PANEL_SETTINGS.eventFloorY
        : Number(value.eventFloorY),
      EVENT_FLOOR_Y_MIN,
      EVENT_FLOOR_Y_MAX,
    ),
  };
}

export function readStoredFocusPanelSettings(): FocusPanelSettings {
  if (typeof window === "undefined") return DEFAULT_FOCUS_PANEL_SETTINGS;
  try {
    const raw = window.localStorage.getItem(FOCUS_PANEL_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_FOCUS_PANEL_SETTINGS;
    return normalizeFocusPanelSettings(JSON.parse(raw) as Partial<FocusPanelSettings>);
  } catch {
    return DEFAULT_FOCUS_PANEL_SETTINGS;
  }
}

export function normalizeSceneEventObjectLayout(
  value: Partial<SceneEventObjectLayout> | null | undefined,
): SceneEventObjectLayout | null {
  if (!value) return null;
  const x = Number(value.x);
  const y = Number(value.y);
  const scale = Number(value.scale);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale)) {
    return null;
  }
  return {
    x: clampNumber(x, 2, 98),
    y: clampNumber(y, -76, 38),
    scale: clampNumber(scale, EVENT_OBJECT_SCALE_MIN, EVENT_OBJECT_SCALE_MAX),
  };
}

export function readStoredSceneEventObjectLayout(): SceneEventObjectLayout | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SCENE_EVENT_OBJECT_LAYOUT_STORAGE_KEY);
    if (!raw) return null;
    return normalizeSceneEventObjectLayout(JSON.parse(raw) as Partial<SceneEventObjectLayout>);
  } catch {
    return null;
  }
}

export function saveStoredSceneEventObjectLayout(layout: SceneEventObjectLayout) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SCENE_EVENT_OBJECT_LAYOUT_STORAGE_KEY,
      JSON.stringify(layout),
    );
  } catch {
    // Ignore storage failures; the current session state still applies.
  }
}

export function saveStoredFocusPanelSettings(settings: FocusPanelSettings) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      FOCUS_PANEL_SETTINGS_STORAGE_KEY,
      JSON.stringify(normalizeFocusPanelSettings(settings)),
    );
  } catch {
    // Storage can fail in private or embedded browser contexts.
  }
}
