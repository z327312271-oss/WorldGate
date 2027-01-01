import { useState } from "react";

export function useFocusVisualProbeState() {
  const canShowFocusVisualProbe =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("focusLayerE2E") === "visual";

  const [focusVisualProbeOpen, setFocusVisualProbeOpen] = useState(false);

  return { canShowFocusVisualProbe, focusVisualProbeOpen, setFocusVisualProbeOpen };
}
