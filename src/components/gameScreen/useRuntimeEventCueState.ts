import { useCallback, useRef, useState } from "react";
import { playUiSound } from "../../lib/uiFeedback";
import type { RuntimeEventPerformanceCue } from "../../types/game";
import { RuntimeEventVisibleCue } from "./runtimeEventHelpers";

export function useRuntimeEventCueState() {
  const [runtimeEventVisibleCue, setRuntimeEventVisibleCue] =
    useState<RuntimeEventVisibleCue | null>(null);

  const [pendingOpeningPerformanceCue, setPendingOpeningPerformanceCue] =
    useState<RuntimeEventPerformanceCue | null>(null);

  const [openingPerformanceStartNonce, setOpeningPerformanceStartNonce] = useState(0);

  const runtimeEventVisibleTimerRef = useRef<number | null>(null);

  const processedRuntimeEventCueIdsRef = useRef(new Set<string>());

  const startedOpeningPerformanceCueIdsRef = useRef(new Set<string>());

  const startOpeningPerformanceCue = useCallback(() => {
    const cue = pendingOpeningPerformanceCue;
    if (!cue) return;
    playUiSound("confirm");
    startedOpeningPerformanceCueIdsRef.current.add(cue.id);
    setPendingOpeningPerformanceCue(null);
    setOpeningPerformanceStartNonce((nonce) => nonce + 1);
  }, [pendingOpeningPerformanceCue]);

  return { runtimeEventVisibleCue, setRuntimeEventVisibleCue, pendingOpeningPerformanceCue, setPendingOpeningPerformanceCue, openingPerformanceStartNonce, runtimeEventVisibleTimerRef, processedRuntimeEventCueIdsRef, startedOpeningPerformanceCueIdsRef, startOpeningPerformanceCue };
}
