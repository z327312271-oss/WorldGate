import { useRef, useState } from "react";
import { HudCollapseState, loadHudCollapseState, HudLayoutState, readStoredHudLayout } from "./hudLayout";

export function useHudLayoutState() {
  const gameFrameRef = useRef<HTMLDivElement | null>(null);

  const [layoutEditMode, setLayoutEditMode] = useState(false);

  const [hudLayout, setHudLayout] = useState<HudLayoutState>(readStoredHudLayout);

  const [hudFrameSize, setHudFrameSize] = useState({ width: 1180, height: 760 });

  const [hudCollapseState, setHudCollapseState] = useState<HudCollapseState>(
    loadHudCollapseState,
  );

  return { gameFrameRef, layoutEditMode, setLayoutEditMode, hudLayout, setHudLayout, hudFrameSize, setHudFrameSize, hudCollapseState, setHudCollapseState };
}
