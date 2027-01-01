import { useEffect, useRef, type ReactNode } from "react";

interface StageActorMotionWrapProps {
  motion: string;
  motionTriggerKey: string;
  children: ReactNode;
}

const SUPPORTED_MOTIONS = new Set([
  "stepIn",
  "enter",
  "leanIn",
  "recoil",
  "stepBack",
  "exit",
  "bump",
  "speakPulse",
]);

export function StageActorMotionWrap({
  motion,
  motionTriggerKey,
  children,
}: StageActorMotionWrapProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const lastTriggerRef = useRef<string>("");

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    if (!motion || motion === "none" || !SUPPORTED_MOTIONS.has(motion)) return;
    if (!motionTriggerKey || lastTriggerRef.current === motionTriggerKey) return;
    lastTriggerRef.current = motionTriggerKey;

    el.className = "wg-stage-actor-motion";
    // Force reflow so repeating the same motion restarts the CSS keyframe cleanly without remounting portrait
    void el.offsetWidth;
    el.classList.add(`motion-${motion}`);
  }, [motion, motionTriggerKey]);

  return (
    <div ref={wrapRef} className="wg-stage-actor-motion">
      {children}
    </div>
  );
}
