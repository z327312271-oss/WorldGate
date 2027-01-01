import { useRef, useState } from "react";
import type { PanoramaCameraCue, PanoramaProjection } from "../PanoramaViewer";
import { createPanoramaView } from "./panoramaView";
import { SceneTransitionCue } from "./viewPreferences";

export function useSceneCameraTransitionState() {
  const [sceneTransitionCue, setSceneTransitionCue] = useState<SceneTransitionCue | null>(null);

  const [cameraCue, setCameraCue] = useState<PanoramaCameraCue | null>(null);

  const [panoramaView] = useState(createPanoramaView);

  const [panoramaProjection, setPanoramaProjection] = useState<PanoramaProjection | null>(null);

  const sceneTransitionTimerRef = useRef<number | null>(null);

  const sceneTransitionFrameRef = useRef<number | null>(null);

  const sceneTransitionStageRef = useRef<HTMLDivElement | null>(null);

  const sceneTransitionCoverRef = useRef<HTMLDivElement | null>(null);

  const sceneTransitionNonceRef = useRef<number | null>(null);

  const sceneTransitionProgressRef = useRef(0);

  const sceneTransitionFinishStartedAtRef = useRef<number | null>(null);

  const navigationActivationTimerRef = useRef<number | null>(null);

  const lastSceneEnterCueRef = useRef<string | null>(null);

  return { sceneTransitionCue, setSceneTransitionCue, cameraCue, setCameraCue, panoramaView, panoramaProjection, setPanoramaProjection, sceneTransitionTimerRef, sceneTransitionFrameRef, sceneTransitionStageRef, sceneTransitionCoverRef, sceneTransitionNonceRef, sceneTransitionProgressRef, sceneTransitionFinishStartedAtRef, navigationActivationTimerRef, lastSceneEnterCueRef };
}
