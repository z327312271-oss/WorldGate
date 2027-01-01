import { useState } from "react";
import type { SceneHotspot } from "../../types/game";

export function useDialogueFocusState() {
  const [activeDialogueHotspotId, setActiveDialogueHotspotId] = useState<string | null>(null);

  const [focusHotspotId, setFocusHotspotId] = useState<string | null>(null);

  const [transientFocusHotspot, setTransientFocusHotspot] = useState<SceneHotspot | null>(null);

  return { activeDialogueHotspotId, setActiveDialogueHotspotId, focusHotspotId, setFocusHotspotId, transientFocusHotspot, setTransientFocusHotspot };
}
