import { useEffect, useRef, useState } from "react";
import type { GameSettings } from "../config/defaultSettings";
import type { Scenario } from "../types/game";
import { creatorPlanningStyleSamples, type CreatorPlanningSession as Planning } from "../../shared/creatorInterview";
import { creatorSampleKeys, type SampleKind } from "../lib/creatorStyleSamples";
import { generateCreatorConceptImage } from "../lib/api";

type Options = {
  scenario: Scenario; settings: GameSettings; state: Planning; studio: boolean;
  latest: { current: Planning }; running: { current: boolean }; closing: { current: boolean };
  change: (next: Planning) => void; persist: (next: Planning) => Promise<void>; reportError: (error: unknown) => void;
};

type Status = { key: string; error: string; busy: boolean; failures: number };
const empty: Status = { key: "", error: "", busy: false, failures: 0 };

function useSample(kind: SampleKind, key: string, have: boolean, options: Options) {
  const { scenario, settings, latest, studio, state, closing, running, change, persist, reportError } = options;
  const [status, setStatus] = useState(empty);
  const active = useRef("");
  const job = key && `${scenario.id}:${key}`;
  const current = status.key === job ? status : empty;
  const ready = studio && !!job && !have && (!state.pendingMessageId || active.current === job) && !current.error;
  useEffect(() => {
    if (!ready || active.current === job || closing.current) return;
    const setup = latest.current.suggestion, sample = setup?.styleSample;
    if (!setup || !sample) return;
    active.current = job;
    let subscribed = true;
    setStatus({ ...current, key: job, busy: true });
    const valid = () => subscribed && !closing.current && creatorSampleKeys(latest.current, scenario, settings)[kind] === key;
    void generateCreatorConceptImage({ settings, kind: kind === "panorama" ? "panorama-style-sample" : "map-style-sample",
      activeScenario: { ...scenario, title: setup.title, imagePrompt: setup.artGuide.trim() },
      styleSample: kind === "panorama" ? { content: sample.sceneContent, lighting: sample.sceneLighting }
        : { content: sample.sceneContent, regionName: sample.regionName, mapContent: sample.mapContent },
    }).then(result => {
      if (!valid()) return;
      const cur = latest.current, s = cur.suggestion!;
      const previous = creatorPlanningStyleSamples(cur, creatorSampleKeys(cur, scenario, settings));
      const next = { ...cur, styleSamples: { ...previous, artGuide: s.artGuide.trim(),
        worldTimeOfDay: (s.worldTimeOfDay || "").trim(), createdAt: Date.now(),
        [kind]: { image: result.image, prompt: result.prompt, inputKey: key },
      } };
      change(next);
      setStatus(empty);
      if (!running.current) void persist(next).catch(reportError);
    }).catch(error => {
      if (!valid()) return;
      setStatus({ key: job, busy: false, error: error instanceof Error ? error.message : String(error), failures: current.failures + 1 });
    });
    return () => { subscribed = false; active.current = ""; };
    // Chat input and unrelated editor changes must not restart a paid drawing.
  }, [job, ready]);
  return { ...current, retry: () => { if (current.error) setStatus({ ...current, error: "" }); } };
}

export function useCreatorStyleSamples(options: Options) {
  const { state, scenario, settings } = options;
  const keys = creatorSampleKeys(state, scenario, settings);
  const styleSamples = creatorPlanningStyleSamples(state, keys);
  const panorama = useSample("panorama", keys.panorama, !!styleSamples?.panorama, options);
  const map = useSample("map", keys.map, !!styleSamples?.map, options);
  return {
    styleSamples, panorama, map, sampling: panorama.busy || map.busy,
    sampleError: [panorama.error && `全景：${panorama.error}`, map.error && `地图：${map.error}`].filter(Boolean).join("；"),
    sampleFailures: panorama.failures,
    retrySamples: () => { panorama.retry(); map.retry(); },
  };
}
