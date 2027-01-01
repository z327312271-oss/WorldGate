import { useEffect } from "react";
import { HudCollapseState, saveHudCollapseState } from "./hudLayout";

type Inputs = {
  hudCollapseState: HudCollapseState;
};

export function useHudCollapsePersistence({ hudCollapseState }: Inputs) {
  useEffect(() => {
    saveHudCollapseState(hudCollapseState);
  }, [hudCollapseState]);
}
