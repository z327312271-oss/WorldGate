import { displayPanorama, releasePanorama } from "../../lib/panoramaDisplay";
import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { SceneHotspot } from "../../types/game";
import type { SceneTransitionCue } from "./viewPreferences";
import type { GameScreenProps } from "./GameScreen.types";
import { composeVisiblePatchHotspots } from "./regionCapture";

type Inputs = {
  effectiveCurrentImageUrl: GameScreenProps["currentImageUrl"];
  sceneTransitionCue: SceneTransitionCue | null;
  sceneDisplayImageUrl: GameScreenProps["currentImageUrl"];
  setSceneDisplayImageUrl: Dispatch<SetStateAction<GameScreenProps["currentImageUrl"]>>;
  setVisiblePatchCompositeUrl: Dispatch<SetStateAction<GameScreenProps["currentImageUrl"]>>;
  setSceneDisplaySourceKey: Dispatch<SetStateAction<string>>;
  currentSceneDisplaySourceKey: string;
  effectiveDisplayCompositionHotspots: SceneHotspot[];
  visiblePatchCompositeUrlRef: RefObject<string | null>;
  visiblePatchSignature: string;
};

export function useSceneDisplayComposition({
  effectiveCurrentImageUrl, sceneTransitionCue, sceneDisplayImageUrl,
  setSceneDisplayImageUrl, setVisiblePatchCompositeUrl, setSceneDisplaySourceKey,
  currentSceneDisplaySourceKey, effectiveDisplayCompositionHotspots,
  visiblePatchCompositeUrlRef, visiblePatchSignature,
}: Inputs) {
  const [painted, setPainted] = useState<{ key: string; layers: SceneHotspot[] } | null>(null);
  // Share only the latest work across renders, including while it is pending.
  const latest = useRef<{
    key: string;
    layers: SceneHotspot[];
    drawnPatchIds: Set<string>;
    painted?: { key: string; layers: SceneHotspot[] };
    controller: AbortController;
    result: ReturnType<typeof composeVisiblePatchHotspots>;
    displayUrl?: string;
    active: boolean;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!effectiveCurrentImageUrl) {
      if (sceneTransitionCue && sceneDisplayImageUrl) return;
      latest.current?.controller.abort();
      latest.current = null;
      releasePanorama(visiblePatchCompositeUrlRef.current);
      visiblePatchCompositeUrlRef.current = null;
      setPainted(null);
      setSceneDisplayImageUrl("");
      setVisiblePatchCompositeUrl("");
      setSceneDisplaySourceKey("");
      return;
    }

    const displaySourceKey = currentSceneDisplaySourceKey;
    const layers = effectiveDisplayCompositionHotspots.filter(layer =>
      layer.type === "visual_patch" && layer.patchVisible !== false && layer.patchImageUrl && layer.patchTextureRect,
    );
    const previous = latest.current;
    // The short display key contains URL prefixes. Confirm the entire URLs
    // before reusing pixels, since different images can share the same prefix.
    if (!previous || previous.key !== displaySourceKey || previous.layers.length !== layers.length ||
        layers.some((layer, i) => layer.patchImageUrl !== previous.layers[i].patchImageUrl)) {
      previous?.controller.abort();
      const controller = new AbortController();
      const drawnPatchIds = new Set<string>();
      latest.current = {
        key: displaySourceKey, layers, controller, active: true, drawnPatchIds,
        result: composeVisiblePatchHotspots(effectiveCurrentImageUrl, layers, controller.signal, drawnPatchIds),
      };
    }
    const request = latest.current;
    request.active = true;
    void request.result.catch(error => {
      if (!cancelled) {
        if (latest.current === request) latest.current = null;
        console.warn("全景贴片合成失败，暂时显示原图", error);
      }
      return effectiveCurrentImageUrl;
    }).then((source) => {
      if (cancelled) return;
      // Publish only successful layers of the panorama actually being displayed.
      const paintedResult = request.painted ??= {
        key: displaySourceKey,
        layers: source === effectiveCurrentImageUrl ? [] : request.layers.filter(h => request.drawnPatchIds.has(h.id)),
      };
      setPainted(prior => prior?.key === displaySourceKey && !prior.layers.length && !paintedResult.layers.length
        ? prior : paintedResult);
      const nextUrl = request.displayUrl ??= displayPanorama(source);
      const previousUrl = visiblePatchCompositeUrlRef.current;
      visiblePatchCompositeUrlRef.current = nextUrl;
      setVisiblePatchCompositeUrl(nextUrl);
      setSceneDisplayImageUrl(nextUrl);
      setSceneDisplaySourceKey(displaySourceKey);
      if (previousUrl !== nextUrl) releasePanorama(previousUrl);
    });

    return () => {
      cancelled = true;
      request.active = false;
      // React may immediately subscribe again to the very same work (including
      // StrictMode). Only abandon a request that no effect reclaimed.
      queueMicrotask(() => {
        if (request.active || latest.current !== request) return;
        latest.current = null;
        request.controller.abort();
      });
    };
  }, [
    currentSceneDisplaySourceKey,
    effectiveCurrentImageUrl,
    effectiveDisplayCompositionHotspots,
    sceneTransitionCue,
    visiblePatchSignature,
  ]);
  return painted?.key === currentSceneDisplaySourceKey ? painted.layers : undefined;
}
