import { useRef, useState } from "react";
import { HotspotFeedbackCue, HotspotFeedbackKind } from "./viewPreferences";

export function useHotspotFeedback() {
  const [hotspotFeedbackCue, setHotspotFeedbackCue] = useState<HotspotFeedbackCue | null>(null);

  const hotspotFeedbackTimerRef = useRef<number | null>(null);

  const flashHotspotFeedback = (id: string, kind: HotspotFeedbackKind) => {
    if (hotspotFeedbackTimerRef.current) {
      window.clearTimeout(hotspotFeedbackTimerRef.current);
    }
    setHotspotFeedbackCue({ id, kind, nonce: Date.now() });
    hotspotFeedbackTimerRef.current = window.setTimeout(() => {
      setHotspotFeedbackCue(null);
      hotspotFeedbackTimerRef.current = null;
    }, kind === "error" ? 520 : 360);
  };

  const clearHotspotFeedback = (id: string) => {
    if (hotspotFeedbackTimerRef.current) {
      window.clearTimeout(hotspotFeedbackTimerRef.current);
      hotspotFeedbackTimerRef.current = null;
    }
    setHotspotFeedbackCue((current) => (current?.id === id ? null : current));
  };

  return {
    hotspotFeedbackCue,
    hotspotFeedbackTimerRef,
    flashHotspotFeedback,
    clearHotspotFeedback,
  };
}
