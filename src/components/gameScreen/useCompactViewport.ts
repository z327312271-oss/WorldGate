import { useEffect, type Dispatch, type SetStateAction } from "react";
import { isCompactViewport, type HudCollapseState } from "./hudLayout";

type Inputs = {
  setIsMobileViewport: Dispatch<SetStateAction<boolean>>;
  setStreamCollapsed: Dispatch<SetStateAction<boolean>>;
  setHudCollapseState: Dispatch<SetStateAction<HudCollapseState>>;
};

export function useCompactViewport({ setIsMobileViewport, setStreamCollapsed, setHudCollapseState }: Inputs) {
  useEffect(() => {
    const updateMobileViewport = () => {
      const compact = isCompactViewport();
      setIsMobileViewport(compact);
      if (compact) {
        setStreamCollapsed(true);
        setHudCollapseState((state) =>
          state.mapDock && state.topTools && state.backgroundTasks
            ? state
            : { ...state, mapDock: true, topTools: true, backgroundTasks: true },
        );
      }
    };
    updateMobileViewport();
    window.addEventListener("resize", updateMobileViewport);
    window.addEventListener("orientationchange", updateMobileViewport);
    return () => {
      window.removeEventListener("resize", updateMobileViewport);
      window.removeEventListener("orientationchange", updateMobileViewport);
    };
  }, []);
}
