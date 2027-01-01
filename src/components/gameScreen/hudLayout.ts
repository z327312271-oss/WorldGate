// Extracted from ../GameScreen.tsx without behavior changes.

export const HUD_COLLAPSE_STORAGE_KEY = "world-gate.hud-collapse.v1";

export type HudCollapseState = {
  mapDock: boolean;
  topTools: boolean;
  backgroundTasks: boolean;
};

export function isCompactViewport() {
  if (typeof window === "undefined") return false;
  const narrowViewport = window.matchMedia("(max-width: 720px)").matches;
  const shortLandscapeViewport =
    window.matchMedia("(max-height: 520px)").matches &&
    window.matchMedia("(max-width: 1024px)").matches;
  return narrowViewport || shortLandscapeViewport;
}

export function getDefaultHudCollapseState(): HudCollapseState {
  const collapsed = isCompactViewport();
  return { mapDock: collapsed, topTools: collapsed, backgroundTasks: collapsed };
}

export function loadHudCollapseState(): HudCollapseState {
  const fallback = getDefaultHudCollapseState();
  if (typeof window === "undefined") return fallback;
  if (isCompactViewport()) return fallback;
  try {
    const saved = window.localStorage.getItem(HUD_COLLAPSE_STORAGE_KEY);
    if (!saved) return fallback;
    const parsed = JSON.parse(saved) as Partial<HudCollapseState>;
    return {
      mapDock: typeof parsed.mapDock === "boolean" ? parsed.mapDock : fallback.mapDock,
      topTools: typeof parsed.topTools === "boolean" ? parsed.topTools : fallback.topTools,
      backgroundTasks:
        typeof parsed.backgroundTasks === "boolean"
          ? parsed.backgroundTasks
          : fallback.backgroundTasks,
    };
  } catch {
    return fallback;
  }
}

export function saveHudCollapseState(state: HudCollapseState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HUD_COLLAPSE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be disabled in private or embedded browser contexts.
  }
}

export type HudPanelId = "mapDock" | "streamPanel";

export type HudPanelLayout = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type HudLayoutState = Partial<Record<HudPanelId, HudPanelLayout>>;

export type HudResizeHandle = "n" | "e" | "s" | "w" | "ne" | "nw" | "se" | "sw";

export const HUD_LAYOUT_STORAGE_KEY = "world-gate.hud-layout.v2";

export const HUD_LAYOUT_LEGACY_STORAGE_KEYS = ["world-gate.hud-layout.v1"];

export const HUD_FRAME_MARGIN = 8;

export const HUD_RESIZE_HANDLES: HudResizeHandle[] = ["n", "e", "s", "w", "ne", "nw", "se", "sw"];

export const HUD_PANEL_MIN_SIZE: Record<HudPanelId, { width: number; height: number }> = {
  mapDock: { width: 320, height: 124 },
  streamPanel: { width: 280, height: 240 },
};

export function readStoredHudLayout(): HudLayoutState {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(HUD_LAYOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { panels?: HudLayoutState } | HudLayoutState;
    const panels = "panels" in parsed ? parsed.panels : parsed;
    if (!panels || typeof panels !== "object") return {};
    return Object.fromEntries(
      (["mapDock", "streamPanel"] as HudPanelId[])
        .map((id) => {
          const panel = panels[id];
          if (!panel) return null;
          const next = {
            x: Number(panel.x),
            y: Number(panel.y),
            width: Number(panel.width),
            height: Number(panel.height),
          };
          return [next.x, next.y, next.width, next.height].every(Number.isFinite)
            ? [id, next]
            : null;
        })
        .filter(Boolean) as Array<[HudPanelId, HudPanelLayout]>,
    );
  } catch {
    return {};
  }
}

export function saveStoredHudLayout(layout: HudLayoutState) {
  if (typeof window === "undefined") return;
  try {
    const hasCustomLayout = Object.values(layout).some(Boolean);
    if (!hasCustomLayout) {
      window.localStorage.removeItem(HUD_LAYOUT_STORAGE_KEY);
      HUD_LAYOUT_LEGACY_STORAGE_KEYS.forEach((key) => window.localStorage.removeItem(key));
      return;
    }
    window.localStorage.setItem(
      HUD_LAYOUT_STORAGE_KEY,
      JSON.stringify({ version: 1, panels: layout }),
    );
  } catch {
    // Storage can fail in private or embedded browser contexts.
  }
}

export function getHudFrameBounds(element: HTMLElement | null) {
  if (element) {
    const rect = element.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }
  if (typeof window !== "undefined") {
    return { width: window.innerWidth, height: window.innerHeight };
  }
  return { width: 1180, height: 760 };
}

export function clampNumber(value: number, min: number, max: number) {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

export function clampHudLayout(
  id: HudPanelId,
  layout: HudPanelLayout,
  bounds: { width: number; height: number },
): HudPanelLayout {
  const minSize = HUD_PANEL_MIN_SIZE[id];
  const availableWidth = Math.max(180, bounds.width - HUD_FRAME_MARGIN * 2);
  const availableHeight = Math.max(160, bounds.height - HUD_FRAME_MARGIN * 2);
  const minWidth = Math.min(minSize.width, availableWidth);
  const minHeight = Math.min(minSize.height, availableHeight);
  const width = clampNumber(layout.width, minWidth, availableWidth);
  const height = clampNumber(layout.height, minHeight, availableHeight);
  return {
    x: clampNumber(layout.x, HUD_FRAME_MARGIN, Math.max(HUD_FRAME_MARGIN, bounds.width - width - HUD_FRAME_MARGIN)),
    y: clampNumber(layout.y, HUD_FRAME_MARGIN, Math.max(HUD_FRAME_MARGIN, bounds.height - height - HUD_FRAME_MARGIN)),
    width,
    height,
  };
}

export function getDefaultHudLayout(
  id: HudPanelId,
  bounds: { width: number; height: number },
  streamSide: "left" | "right",
): HudPanelLayout {
  if (id === "mapDock") {
    const compact = bounds.width < 720;
    const width = Math.min(compact ? 430 : 470, Math.max(320, bounds.width - (compact ? 24 : 112)));
    return clampHudLayout(id, {
      x: compact ? 12 : 16,
      y: compact ? 56 : 16,
      width,
      height: compact ? 132 : 150,
    }, bounds);
  }

  const compact = bounds.width < 720;
  const width = compact
    ? Math.min(Math.max(300, bounds.width - 24), bounds.width - 24)
    : Math.min(streamSide === "right" ? 360 : 340, Math.max(280, bounds.width * 0.32));
  const height = compact
    ? Math.min(320, Math.max(240, bounds.height - 212))
    : Math.max(280, bounds.height - 100);
  return clampHudLayout(id, {
    x: streamSide === "left" ? 20 : bounds.width - width - 20,
    y: compact ? 200 : 76,
    width,
    height,
  }, bounds);
}

export function layoutIsSame(a: HudPanelLayout | undefined, b: HudPanelLayout) {
  return Boolean(
    a &&
      Math.round(a.x) === Math.round(b.x) &&
      Math.round(a.y) === Math.round(b.y) &&
      Math.round(a.width) === Math.round(b.width) &&
      Math.round(a.height) === Math.round(b.height),
  );
}

export function resizeHudLayout(
  id: HudPanelId,
  start: HudPanelLayout,
  handle: HudResizeHandle,
  dx: number,
  dy: number,
  bounds: { width: number; height: number },
) {
  const minSize = HUD_PANEL_MIN_SIZE[id];
  let x = start.x;
  let y = start.y;
  let width = start.width;
  let height = start.height;

  if (handle.includes("e")) width = start.width + dx;
  if (handle.includes("s")) height = start.height + dy;
  if (handle.includes("w")) {
    width = start.width - dx;
    x = start.x + dx;
    if (width < minSize.width) {
      x = start.x + start.width - minSize.width;
      width = minSize.width;
    }
  }
  if (handle.includes("n")) {
    height = start.height - dy;
    y = start.y + dy;
    if (height < minSize.height) {
      y = start.y + start.height - minSize.height;
      height = minSize.height;
    }
  }

  return clampHudLayout(id, { x, y, width, height }, bounds);
}

export function getHudPointerPosition(
  event: { clientX: number; clientY: number },
  element: HTMLElement | null,
) {
  const frameRect = element?.getBoundingClientRect();
  return {
    x: event.clientX - (frameRect?.left ?? 0),
    y: event.clientY - (frameRect?.top ?? 0),
  };
}
