import { relaxedStagePortrait, USE_SECONDARY_STAGE_ART } from "../lib/displayRepairs";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  animationPortraits,
  isSupportedCharacterRuntime,
  type CharacterAnimationBinding,
} from "../lib/characterAnimationAssets";
import type { TouchAttitude, TouchEventNotice } from "../lib/characterAnimation/touchInteractions";
import type { Scenario } from "../types/game";
import { dialogueAnimationCoverageBottom, type DialogueAnimationRegistration } from "../lib/dialogueAnimationFrame";

function UnavailablePlayer({ onError }: { onError?: (error: Error) => void }) {
  useEffect(() => { onError?.(new Error("人物动画播放器加载失败")); }, [onError]);
  return null;
}
const Player = lazy(() => import("./CharacterAnimationPlayer")
  .then(module => ({ default: module.CharacterAnimationPlayer }))
  .catch(() => ({ default: UnavailablePlayer })));

export function resolveDialogueAnimation(
  scenario: Scenario, characterId: string | undefined, source: string, portraitId?: string,
) {
  if (!characterId || !source) return undefined;
  const portraits = animationPortraits(scenario).filter(p =>
    p.characterId === characterId && p.source === source &&
    (!portraitId || p.portraitId === portraitId ||
      (p.portraitKind === "reference" && portraitId === `portrait_reference_${p.portraitId}_calm`)));
  const matches = (scenario.characterAnimations || []).filter(binding =>
    isSupportedCharacterRuntime(binding.runtimeVersion) && binding.source === source &&
    portraits.some(p => p.characterId === binding.characterId &&
      p.portraitKind === binding.portraitKind && p.portraitId === binding.portraitId));
  // Ambiguous or stale bindings must never replace a selected static portrait.
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Resolves a warm 1+1 dynamic portrait pair (base reference + active/primary personality variant)
 * for a character on the dialogue stage so switching between Base ↔ Variant crossfades in 200ms
 * with zero WebGL reload flash while capping live contexts to at most 2 per actor.
 */
export function resolveDialogueDualAnimationSlots(
  scenario: Scenario,
  characterId: string | undefined,
  activeBinding: CharacterAnimationBinding | undefined,
): CharacterAnimationBinding[] {
  if (!characterId || !activeBinding) return [];
  if (!USE_SECONDARY_STAGE_ART) return [activeBinding];
  const validPortraits = animationPortraits(scenario).filter((p) => p.characterId === characterId);
  const actorBindings = (scenario.characterAnimations || []).filter(
    (b) =>
      b.characterId === characterId &&
      isSupportedCharacterRuntime(b.runtimeVersion) &&
      validPortraits.some(
        (p) =>
          p.portraitKind === b.portraitKind &&
          p.portraitId === b.portraitId &&
          p.source === b.source,
      ),
  );
  if (actorBindings.length <= 1) return [activeBinding];

  const baseBinding = actorBindings.find((b) => b.portraitKind === "reference") || actorBindings[0];
  const partnerBinding =
    activeBinding.portraitKind === "variant"
      ? baseBinding
      : actorBindings.find((b) => b.portraitKind === "variant" && b.portraitId !== activeBinding.portraitId) ||
        actorBindings.find((b) => b.portraitId !== activeBinding.portraitId || b.source !== activeBinding.source);

  if (
    !partnerBinding ||
    (partnerBinding.portraitKind === activeBinding.portraitKind &&
      partnerBinding.portraitId === activeBinding.portraitId &&
      partnerBinding.source === activeBinding.source)
  ) {
    return [activeBinding];
  }
  // Keep stable slot order (reference first, variant second) so React never remounts either WebGL canvas!
  const slots = [baseBinding, activeBinding.portraitKind === "variant" ? activeBinding : partnerBinding];
  const deduped: CharacterAnimationBinding[] = [];
  for (const item of slots) {
    if (
      !deduped.some(
        (existing) =>
          existing.portraitKind === item.portraitKind &&
          existing.portraitId === item.portraitId &&
          existing.source === item.source,
      )
    ) {
      deduped.push(item);
    }
  }
  return deduped;
}

type Props = {
  scenario: Scenario; characterId?: string; portraitId?: string;
  src: string; alt: string; className?: string;
  speaking?: boolean; speechText?: string;
  /** Optional synchronized CSS ambient filter matching active 3D scene day/night lighting. */
  ambientFilter?: string;
  /** Character relational attitude for touch branching (warm / shy / guarded). */
  attitude?: TouchAttitude;
  /** Optional active beat mood string mapped smoothly to live facial expression & blush. */
  liveMood?: string | null;
  /** Zero-rerender polling callback returning true while player is typing a reply. */
  getListening?: () => boolean;
  /** Optional callback for subtle touch memory notices (zero extra API cost). */
  onTouchEvent?: (notice: TouchEventNotice) => void;
};

export function DialogueCharacterPortrait(input: Props) {
  const relaxed = relaxedStagePortrait(input.scenario, input.characterId, input.portraitId, input.src);
  const props = relaxed ? { ...input, ...relaxed } : input;
  const activeBinding = resolveDialogueAnimation(props.scenario, props.characterId, props.src, props.portraitId);
  const dualSlots = useMemo(
    () => resolveDialogueDualAnimationSlots(props.scenario, props.characterId, activeBinding),
    [props.scenario, props.characterId, activeBinding],
  );
  const isDualHotSwap = dualSlots.length === 2 && Boolean(activeBinding);

  const prevRef = useRef<{ characterId?: string; src: string }>({
    characterId: props.characterId,
    src: props.src,
  });
  const [crossfade, setCrossfade] = useState<{ src: string; fading: boolean } | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    const sameCharacter = (prev.characterId || "") === (props.characterId || "");
    if (!isDualHotSwap && sameCharacter && prev.src && props.src && prev.src !== props.src) {
      const oldSrc = prev.src;
      setCrossfade({ src: oldSrc, fading: false });
      const rafId = window.requestAnimationFrame(() => {
        setCrossfade((current) => (current && current.src === oldSrc ? { src: oldSrc, fading: true } : current));
      });
      const timerId = window.setTimeout(() => {
        setCrossfade((current) => (current && current.src === oldSrc ? null : current));
      }, 260);
      prevRef.current = { characterId: props.characterId, src: props.src };
      return () => {
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);
      };
    }
    prevRef.current = { characterId: props.characterId, src: props.src };
    if (!sameCharacter || isDualHotSwap) setCrossfade(null);
  }, [props.characterId, props.src, isDualHotSwap]);

  if (isDualHotSwap && activeBinding) {
    return (
      <span
        className="wg-portrait-crossfade-stack"
        data-dual-animation-stage="1"
        style={
          props.ambientFilter
            ? { filter: props.ambientFilter, transition: "filter 280ms ease" }
            : { transition: "filter 280ms ease" }
        }
      >
        {dualSlots.map((slotBinding) => {
          const isSlotActive =
            slotBinding.portraitKind === activeBinding.portraitKind &&
            slotBinding.portraitId === activeBinding.portraitId &&
            slotBinding.source === activeBinding.source;
          const slotKey = `${slotBinding.characterId}:${slotBinding.portraitKind}:${slotBinding.portraitId}:${slotBinding.report}`;
          return (
            <span
              key={slotKey}
              aria-hidden={!isSlotActive}
              data-dual-slot-kind={slotBinding.portraitKind}
              data-dual-slot-active={isSlotActive ? "1" : "0"}
              style={
                isSlotActive
                  ? {
                      position: "relative",
                      display: "inline-flex",
                      height: "100%",
                      alignItems: "end",
                      zIndex: 2,
                      opacity: 1,
                      transition: "opacity 200ms ease-out",
                    }
                  : {
                      position: "absolute",
                      inset: 0,
                      display: "inline-flex",
                      justifyContent: "center",
                      alignItems: "end",
                      zIndex: 1,
                      opacity: 0,
                      pointerEvents: "none",
                      transition: "opacity 200ms ease-out",
                    }
              }
            >
              <Portrait
                {...props}
                src={slotBinding.source}
                portraitId={slotBinding.portraitId}
                binding={slotBinding}
                touchEnabled={isSlotActive}
                onTouchEvent={isSlotActive ? props.onTouchEvent : undefined}
              />
            </span>
          );
        })}
      </span>
    );
  }

  return (
    <span
      className="wg-portrait-crossfade-stack"
      style={
        props.ambientFilter
          ? { filter: props.ambientFilter, transition: "filter 280ms ease" }
          : { transition: "filter 280ms ease" }
      }
    >
      <Portrait
        key={`${props.characterId}:${props.portraitId}:${props.src}:${activeBinding?.report || ""}:${JSON.stringify(activeBinding?.files)}`}
        {...props}
        binding={activeBinding}
      />
      {crossfade && (
        <img
          src={crossfade.src}
          alt=""
          aria-hidden="true"
          draggable={false}
          className={`wg-portrait-crossfade-prev ${crossfade.fading ? "is-fading-out" : ""}`}
        />
      )}
    </span>
  );
}

function Portrait({
  binding,
  src,
  alt,
  className,
  speaking,
  speechText,
  attitude,
  liveMood,
  getListening,
  onTouchEvent,
  touchEnabled = true,
}: Props & {
  key?: string;
  binding: ReturnType<typeof resolveDialogueAnimation>;
  touchEnabled?: boolean;
}) {
  const [ready, setReady] = useState(false);
  const [registration, setRegistration] = useState<DialogueAnimationRegistration | null>(null);
  const [failed, setFailed] = useState(false);
  const [textSpeaking, setTextSpeaking] = useState(false);
  const [sourceSize, setSourceSize] = useState<{ width: number; height: number }>();
  useEffect(() => {
    if (!speechText || speaking !== undefined) { setTextSpeaking(false); return; }
    // Text-only presentation, not audio-driven lip synchronization.
    setTextSpeaking(true);
    const timer = window.setTimeout(() => setTextSpeaking(false), Math.min(12000, Math.max(1200, speechText.length * 90)));
    return () => window.clearTimeout(timer);
  }, [speechText, speaking]);
  if (!binding || failed) return <img src={src} alt={alt} className={className} draggable={false}
    data-dialogue-animation-fallback={failed ? "load-failed" : "unbound"} />;
  // 全身立绘：动画方框以下（腿和脚）继续显示静态图，只把方框里的部分交给动画。
  const coverageBottom = ready ? dialogueAnimationCoverageBottom(registration, sourceSize) : null;
  const staticStyle = !ready
    ? { visibility: "visible" as const }
    : coverageBottom
      ? { visibility: "visible" as const, clipPath: `inset(${(Math.max(0, coverageBottom - 0.004) * 100).toFixed(2)}% 0 0 0)` }
      : { visibility: "hidden" as const };
  return <span data-testid="dialogue-character-portrait" data-animation-status={ready ? "ready" : "loading"}
    data-animation-character={binding.characterId} data-animation-portrait={binding.portraitId}
    data-animation-static-below={coverageBottom ? coverageBottom.toFixed(3) : undefined}
    className={className}
    style={{ position: "relative", display: "inline-flex", height: "100%", maxWidth: "100%", alignItems: "end" }}>
    <img src={src} alt={alt} draggable={false}
      onLoad={event => setSourceSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
      style={{ height: "100%", width: "auto", maxWidth: "100%", objectFit: "contain", ...staticStyle }} />
    <span style={{ position: "absolute", inset: 0, overflow: "hidden", visibility: ready ? "visible" : "hidden", pointerEvents: "none" }}>
      <Suspense fallback={null}>
        <Player binding={binding} presentation="dialogue" speaking={speaking ?? textSpeaking}
          sourceSize={sourceSize}
          attitude={attitude}
          liveMood={liveMood}
          touchEnabled={touchEnabled}
          getListening={getListening}
          onTouchEvent={onTouchEvent}
          onReady={(nextRegistration) => { setRegistration(nextRegistration); setReady(true); }}
          onError={() => setFailed(true)} />
      </Suspense>
    </span>
  </span>;
}
