import { useEffect, useRef, useState } from "react";
import { normalizeWorldRuntime } from "../../lib/worldRuntime";

type Inputs = {
  runtimeState: ReturnType<typeof normalizeWorldRuntime>;
};

export function useRestTransition({ runtimeState }: Inputs) {
  const [restTransition, setRestTransition] = useState<
    NonNullable<typeof runtimeState.lastRest> | null
  >(null);

  const lastRestSequenceRef = useRef(runtimeState.lastRest?.sequence || 0);

  useEffect(() => {
    const nextRest = runtimeState.lastRest;
    if (!nextRest || nextRest.sequence <= lastRestSequenceRef.current) return;
    lastRestSequenceRef.current = nextRest.sequence;
    setRestTransition(nextRest);
    const timer = window.setTimeout(() => setRestTransition(null), 2100);
    return () => window.clearTimeout(timer);
  }, [runtimeState.lastRest]);

  return { restTransition };
}
