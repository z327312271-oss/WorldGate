import { useSyncExternalStore, type ReactNode } from "react";
import type { PanoramaViewState } from "../PanoramaViewer";

// Per viewer. Only projected layers subscribe. Event handlers read the latest pose on demand.
export function createPanoramaView() {
  let position: PanoramaViewState = { yaw: 0, pitch: 0 };
  const listeners = new Set<() => void>();
  return {
    read: () => position,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update(next: PanoramaViewState) {
      if (Math.abs(next.yaw - position.yaw) <= 0.0008 &&
          Math.abs(next.pitch - position.pitch) <= 0.0008 &&
          Math.abs((next.horizontalFov || 0) - (position.horizontalFov || 0)) <= 0.0008 &&
          Math.abs((next.verticalFov || 0) - (position.verticalFov || 0)) <= 0.0008) return;
      position = next;
      listeners.forEach(listener => listener());
    },
  };
}

export function PanoramaLayer({ view, children }: {
  view: ReturnType<typeof createPanoramaView>;
  children: (position: PanoramaViewState) => ReactNode;
}) {
  return children(useSyncExternalStore(view.subscribe, view.read, view.read));
}
