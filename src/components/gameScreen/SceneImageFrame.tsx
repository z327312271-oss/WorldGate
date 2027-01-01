// Extracted from ../GameScreen.tsx without behavior changes.
import { useEffect, useRef, useState } from "react";
import type { PanoramaVisualReadyState } from "../PanoramaViewer";

export function InitialSceneWaiting() {
  return (
    <div className="absolute inset-0 bg-neutral-950" aria-hidden="true" />
  );
}

export function SceneSyncBadge({ label = "正在刷新场景" }: { label?: string }) {
  return (
    <div className="wg-scene-sync-badge absolute right-4 top-20 z-30 rounded-full border border-white/10 bg-black/45 px-3 py-1 text-[10px] tracking-[0.16em] text-border-gold/85 shadow-[0_8px_22px_rgba(0,0,0,0.35)] backdrop-blur-md pointer-events-none">
      {label}
    </div>
  );
}

export function StableImageFrame({
  targetSrc,
  resetKey,
  isImageRefreshing,
  onVisualReady,
}: {
  targetSrc: string;
  resetKey: string;
  isImageRefreshing: boolean;
  onVisualReady?: (state: PanoramaVisualReadyState) => void;
}) {
  const [displayedSrc, setDisplayedSrc] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const lastResetKeyRef = useRef(resetKey);

  useEffect(() => {
    const resetChanged = lastResetKeyRef.current !== resetKey;
    if (resetChanged) {
      lastResetKeyRef.current = resetKey;
      setIsSyncing(false);
    }

    if (!targetSrc) {
      setDisplayedSrc("");
      setIsSyncing(Boolean(displayedSrc && !resetChanged));
      return;
    }

    if (!resetChanged && targetSrc === displayedSrc) {
      setIsSyncing(false);
      return;
    }

    let cancelled = false;
    const image = new Image();
    setIsSyncing(Boolean(displayedSrc && !resetChanged));

    image.onload = () => {
      if (cancelled) return;
      setDisplayedSrc(targetSrc);
      setIsSyncing(false);
    };

    image.onerror = () => {
      if (cancelled) return;
      setDisplayedSrc((current) => current || targetSrc);
      setIsSyncing(false);
    };

    image.src = targetSrc;

    return () => {
      cancelled = true;
    };
  }, [displayedSrc, resetKey, targetSrc]);

  useEffect(() => {
    if (!displayedSrc || displayedSrc !== targetSrc) return;
    let firstFrame = window.requestAnimationFrame(() => {
      firstFrame = 0;
      window.requestAnimationFrame(() => onVisualReady?.({ resetKey, src: displayedSrc }));
    });
    return () => {
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
    };
  }, [displayedSrc, onVisualReady, resetKey, targetSrc]);

  return (
    <div className="absolute inset-0 bg-black flex items-center justify-center select-none">
      {displayedSrc ? (
        <img
          key={displayedSrc}
          src={displayedSrc}
          alt="Scene"
          className="w-full h-full object-cover animate-in fade-in duration-700"
          draggable={false}
        />
      ) : (
        <InitialSceneWaiting />
      )}
      {(isSyncing || isImageRefreshing) && displayedSrc && <SceneSyncBadge />}
    </div>
  );
}
