import { useSyncExternalStore, type ReactNode } from "react";
import type { CreatorAssistantFocus } from "../../lib/api";

// Transient UI only. The modal keeps these alive when a panel closes, but only
// the panel showing a value should redraw on each keystroke or map selection.
export function createEditorValue<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(next: T) {
      if (Object.is(value, next)) return;
      value = next;
      listeners.forEach(listener => listener());
    },
  };
}

export function createStudioSelection() {
  const selection = createEditorValue({ regionId: "", sceneId: "" });
  // Character and legacy inspectors can focus the assistant without moving the map.
  let focus: CreatorAssistantFocus = {};
  return {
    read: selection.read,
    subscribe: selection.subscribe,
    focus: () => focus,
    setFocus(next: CreatorAssistantFocus) { focus = next; },
    select(regionId: string, sceneId = "") {
      focus = { focusedRegionId: regionId || undefined, focusedLocationId: sceneId || undefined };
      const current = selection.read();
      if (current.regionId !== regionId || current.sceneId !== sceneId) selection.set({ regionId, sceneId });
    },
  };
}

export function StudioSelection({ selection, children }: {
  selection: ReturnType<typeof createStudioSelection>;
  children: (place: { regionId: string; sceneId: string }) => ReactNode;
}) {
  return children(useSyncExternalStore(selection.subscribe, selection.read, selection.read));
}
