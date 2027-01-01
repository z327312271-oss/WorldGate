import { useEffect, useState } from "react";
import { CharacterAnimationPlayer } from "./CharacterAnimationPlayer";
import type { CharacterAnimationBinding } from "../lib/characterAnimationAssets";
import type { ActorCapabilities } from "../lib/characterAnimation/renderer";
import type {
  TouchAttitude,
  TouchEventNotice,
  TouchZoneName,
} from "../lib/characterAnimation/touchInteractions";
import type { DualPortraitSlot } from "../lib/characterAnimation/dualPortraitDirector";

export type DualStageZoneOverlay = {
  width: number;
  height: number;
  hoverZone: TouchZoneName;
  activeKind: string;
  blush: number;
  zones: Array<{ id: string; label: string; cx: number; cy: number; rx: number; ry: number; active: boolean }>;
};

export type DualCharacterAnimationStageProps = {
  /** React uses this key for reconciliation; it is not read by the component. */
  key?: string | number | bigint;
  baseBinding: CharacterAnimationBinding;
  variantBinding: CharacterAnimationBinding;
  activeSlot: DualPortraitSlot;
  liveMood: string | null;
  cropOverride?: "full" | "face" | "head";
  attitude?: TouchAttitude;
  headpatOnly?: boolean;
  getListening?: () => boolean;
  onTouchEvent?: (notice: TouchEventNotice) => void;
  onZoneOverlayFrame?: (overlay: DualStageZoneOverlay | null) => void;
  onReadySlotsChange?: (ready: { base: boolean; variant: boolean }) => void;
  onCapabilities?: (caps: ActorCapabilities) => void;
};

/**
 * Reusable zero-flicker 1+1 dual-base live THA3 stage.
 * Both base (常规人设) and variant (性格差分) stay warm & synced to the window mouse cursor,
 * crossfading smoothly in 220ms with zero reload flash and live headpat on whichever pose is active.
 */
export function DualCharacterAnimationStage({
  baseBinding,
  variantBinding,
  activeSlot,
  liveMood,
  cropOverride = "full",
  attitude = "warm",
  headpatOnly = true,
  getListening,
  onTouchEvent,
  onZoneOverlayFrame,
  onReadySlotsChange,
  onCapabilities,
}: DualCharacterAnimationStageProps) {
  const [ready, setReady] = useState({ base: false, variant: false });

  useEffect(() => {
    onReadySlotsChange?.(ready);
  }, [ready, onReadySlotsChange]);

  const markReady = (slot: DualPortraitSlot) => {
    setReady((prev) => (prev[slot] ? prev : { ...prev, [slot]: true }));
  };

  const baseActive = activeSlot === "base";
  const variantActive = activeSlot === "variant";

  return (
    <div
      className="relative h-full w-full"
      data-testid="dual-portrait-stage"
      data-active-slot={activeSlot}
      data-base-ready={ready.base ? "1" : "0"}
      data-variant-ready={ready.variant ? "1" : "0"}
    >
      {/* Layer 1: Base Portrait (常规人设动态底图) */}
      <div
        className={`absolute inset-0 transition-opacity duration-200 ease-out ${
          baseActive ? "z-20 opacity-100 pointer-events-auto" : "z-10 opacity-0 pointer-events-none"
        }`}
        aria-hidden={!baseActive}
      >
        <CharacterAnimationPlayer
          key={baseBinding.portraitId}
          binding={baseBinding}
          presentation="canvas"
          transparentCanvas={true}
          cropOverride={cropOverride}
          speaking={false}
          attitude={attitude}
          headpatOnly={headpatOnly}
          liveMood={liveMood}
          getListening={getListening}
          onTouchEvent={baseActive ? onTouchEvent : undefined}
          onReady={() => markReady("base")}
          onCapabilities={(caps) => {
            if (baseActive) onCapabilities?.(caps);
          }}
          onZoneOverlayFrame={baseActive ? onZoneOverlayFrame : undefined}
        />
      </div>

      {/* Layer 2: Personality Variant Portrait (性格动作差分动态底图) */}
      <div
        className={`absolute inset-0 transition-opacity duration-200 ease-out ${
          variantActive ? "z-20 opacity-100 pointer-events-auto" : "z-10 opacity-0 pointer-events-none"
        }`}
        aria-hidden={!variantActive}
      >
        <CharacterAnimationPlayer
          key={variantBinding.portraitId}
          binding={variantBinding}
          presentation="canvas"
          transparentCanvas={true}
          cropOverride={cropOverride}
          speaking={false}
          attitude={attitude}
          headpatOnly={headpatOnly}
          liveMood={liveMood}
          getListening={getListening}
          onTouchEvent={variantActive ? onTouchEvent : undefined}
          onReady={() => markReady("variant")}
          onCapabilities={(caps) => {
            if (variantActive) onCapabilities?.(caps);
          }}
          onZoneOverlayFrame={variantActive ? onZoneOverlayFrame : undefined}
        />
      </div>
    </div>
  );
}
