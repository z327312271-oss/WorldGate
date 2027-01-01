import { useRef, useState } from "react";
import { GameScreenProps } from "./GameScreen.types";

type Inputs = Pick<GameScreenProps, "currentImageUrl">;

export function useSceneDisplayState({ currentImageUrl }: Inputs) {
  const [sceneDisplayImageUrl, setSceneDisplayImageUrl] = useState(currentImageUrl);

  const [sceneDisplaySourceKey, setSceneDisplaySourceKey] = useState("");

  const [readySceneVisualKey, setReadySceneVisualKey] = useState<string | null>(null);

  const [renderedSceneVisualKey, setRenderedSceneVisualKey] = useState<string | null>(null);

  const [visiblePatchCompositeUrl, setVisiblePatchCompositeUrl] = useState(currentImageUrl);

  const visiblePatchCompositeUrlRef = useRef<string | null>(null);

  const visualReadyFallbackTimerRef = useRef<number | null>(null);

  return { sceneDisplayImageUrl, setSceneDisplayImageUrl, sceneDisplaySourceKey, setSceneDisplaySourceKey, readySceneVisualKey, setReadySceneVisualKey, renderedSceneVisualKey, setRenderedSceneVisualKey, visiblePatchCompositeUrl, setVisiblePatchCompositeUrl, visiblePatchCompositeUrlRef, visualReadyFallbackTimerRef };
}
