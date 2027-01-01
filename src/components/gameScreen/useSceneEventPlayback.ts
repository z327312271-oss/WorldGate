import { useEffect, useMemo, useRef, useState } from "react";
import type { SceneEventPerformance } from "../../types/game";

export function useSceneEventPlayback(options?: { autoPacePlainDialogue?: boolean }) {
  const autoPacePlainDialogue = options?.autoPacePlainDialogue ?? false;
  const [sceneEventPerformance, setSceneEventPerformance] =
    useState<SceneEventPerformance | null>(null);

  const [sceneEventBeatIndex, setSceneEventBeatIndex] = useState(0);

  const [sceneEventRevealedTextLength, setSceneEventRevealedTextLength] = useState(0);

  const sceneEventScriptEndRef = useRef<HTMLDivElement | null>(null);

  const activeSceneEventBeat = useMemo(() => {
    if (!sceneEventPerformance?.beats.length) return null;
    const safeIndex = Math.min(
      sceneEventPerformance.beats.length - 1,
      Math.max(0, sceneEventBeatIndex),
    );
    return sceneEventPerformance.beats[safeIndex] || null;
  }, [sceneEventBeatIndex, sceneEventPerformance]);

  const lastBeatKeyRef = useRef<string | null>(null);
  const pendingInstantBeatKeyRef = useRef<string | null>(null);

  const revealAllBeatsImmediately = () => {
    if (!sceneEventPerformance?.beats.length) return;
    const lastIndex = Math.max(0, sceneEventPerformance.beats.length - 1);
    const lastBeat = sceneEventPerformance.beats[lastIndex];
    const targetKey =
      sceneEventPerformance.id && lastBeat?.id
        ? `${sceneEventPerformance.id}:${lastBeat.id}`
        : null;
    pendingInstantBeatKeyRef.current = targetKey;
    lastBeatKeyRef.current = targetKey;
    setSceneEventBeatIndex(lastIndex);
    setSceneEventRevealedTextLength(lastBeat?.text.length || 0);
  };

  useEffect(() => {
    const beatKey =
      sceneEventPerformance?.id && activeSceneEventBeat?.id
        ? `${sceneEventPerformance.id}:${activeSceneEventBeat.id}`
        : null;
    const isForcedInstant = Boolean(beatKey && pendingInstantBeatKeyRef.current === beatKey);
    if (isForcedInstant) {
      pendingInstantBeatKeyRef.current = null;
    }
    const isInstantBeat = Boolean(
      isForcedInstant ||
        activeSceneEventBeat?.id?.startsWith("scene_event_player_beat") ||
        activeSceneEventBeat?.preRevealed,
    );
    const fullLength = activeSceneEventBeat?.text.length || 0;
    if (beatKey !== lastBeatKeyRef.current) {
      lastBeatKeyRef.current = beatKey;
      setSceneEventRevealedTextLength(isInstantBeat ? fullLength : 0);
      return;
    }
    // 同一拍在流式落盘时只补齐元数据（立绘/舞台状态），绝不把已打到一半的字重置回 0
    if (isInstantBeat) {
      setSceneEventRevealedTextLength(fullLength);
    } else {
      setSceneEventRevealedTextLength((current) => Math.min(current, fullLength));
    }
  }, [activeSceneEventBeat?.id, activeSceneEventBeat?.preRevealed, activeSceneEventBeat?.text.length, sceneEventPerformance?.id]);

  useEffect(() => {
    if (!sceneEventPerformance || !activeSceneEventBeat) return;
    const fullLength = activeSceneEventBeat.text.length;
    if (sceneEventRevealedTextLength >= fullLength) return;
    const timer = window.setTimeout(() => {
      setSceneEventRevealedTextLength((length) => {
        const step = activeSceneEventBeat.id.startsWith("world_opening_") ? 1 : Math.max(2, Math.ceil(fullLength / 58));
        return Math.min(fullLength, length + step);
      });
    }, activeSceneEventBeat.id.startsWith("world_opening_") ? 36 : 24);
    return () => window.clearTimeout(timer);
  }, [
    activeSceneEventBeat,
    sceneEventPerformance,
    sceneEventRevealedTextLength,
  ]);

  useEffect(() => {
    if (!autoPacePlainDialogue) return;
    if (!sceneEventPerformance || sceneEventPerformance.source !== "dialogue" || !activeSceneEventBeat) {
      return;
    }
    const fullLength = activeSceneEventBeat.text.length;
    if (sceneEventRevealedTextLength < fullLength) return;
    if (sceneEventBeatIndex >= sceneEventPerformance.beats.length - 1) return;
    const isSystemNoticeBeat = Boolean(
      activeSceneEventBeat.timeDividerLabel ||
        activeSceneEventBeat.movementNotice ||
        activeSceneEventBeat.followNotice ||
        activeSceneEventBeat.workNotice ||
        activeSceneEventBeat.moodNotice ||
        activeSceneEventBeat.leaveNotice,
    );
    const delayMs = isSystemNoticeBeat
      ? 450
      : activeSceneEventBeat.kind === "action" || activeSceneEventBeat.kind === "narration"
        ? Math.max(850, Math.min(1850, 620 + fullLength * 36))
        : Math.max(1100, Math.min(2500, 650 + fullLength * 44));
    const timer = window.setTimeout(() => {
      setSceneEventBeatIndex((index) =>
        Math.min(index + 1, sceneEventPerformance.beats.length - 1),
      );
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [
    activeSceneEventBeat,
    autoPacePlainDialogue,
    sceneEventBeatIndex,
    sceneEventPerformance,
    sceneEventRevealedTextLength,
  ]);

  useEffect(() => {
    if (!sceneEventPerformance || !sceneEventScriptEndRef.current) return;
    sceneEventScriptEndRef.current.scrollIntoView({ block: "nearest" });
  }, [sceneEventBeatIndex, sceneEventPerformance, sceneEventRevealedTextLength]);

  return { sceneEventPerformance, setSceneEventPerformance, sceneEventBeatIndex, setSceneEventBeatIndex, sceneEventRevealedTextLength, setSceneEventRevealedTextLength, sceneEventScriptEndRef, activeSceneEventBeat, revealAllBeatsImmediately };
}
