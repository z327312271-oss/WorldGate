import { useRef, useState } from "react";
import { RegionIntentMode } from "./regionPresentation";

export function useRegionIntent() {
  const [regionInput, setRegionInput] = useState("");

  const [selectedRegionIntent, setSelectedRegionIntent] = useState<RegionIntentMode | null>(null);

  const [isPlanningRegionInteraction, setIsPlanningRegionInteraction] = useState(false);

  const [regionIntentPulse, setRegionIntentPulse] = useState<RegionIntentMode | null>(null);

  const regionIntentPulseTimerRef = useRef<number | null>(null);

  const pulseRegionIntent = (mode: RegionIntentMode) => {
    if (regionIntentPulseTimerRef.current) {
      window.clearTimeout(regionIntentPulseTimerRef.current);
    }
    setRegionIntentPulse(mode);
    regionIntentPulseTimerRef.current = window.setTimeout(() => {
      setRegionIntentPulse(null);
      regionIntentPulseTimerRef.current = null;
    }, 420);
  };

  return { regionInput, setRegionInput, selectedRegionIntent, setSelectedRegionIntent, isPlanningRegionInteraction, setIsPlanningRegionInteraction, regionIntentPulse, setRegionIntentPulse, regionIntentPulseTimerRef, pulseRegionIntent };
}
