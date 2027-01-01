import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SceneMovementNotice } from "../../hooks/useSceneSession";
import {
  getCharacterActiveRoutineStatus,
  type CharacterActiveRoutineStatus,
} from "../../lib/characterMovement";
import type { CharacterPresenceEntry } from "../../lib/scenePresence";
import { isFollowingPlayer } from "../../lib/worldCharacters";
import { normalizeWorldRuntime } from "../../lib/worldRuntime";
import type {
  Scenario,
  SceneSnapshot,
  WorldCharacterState,
  WorldState,
} from "../../types/game";

export interface ForegroundPasserbyEntry {
  id: string;
  name: string;
  entry: CharacterPresenceEntry;
  character: WorldCharacterState;
  portrait: { src: string; portraitId?: string; profileId?: string; label?: string };
  routineStatus: CharacterActiveRoutineStatus;
  hint: string;
  statusPill: string;
  justArrived: boolean;
}

type Params = {
  currentScene: SceneSnapshot;
  scenesById: Record<string, SceneSnapshot>;
  worldCharacters: Record<string, WorldCharacterState>;
  worldState: WorldState;
  activeScenario: Scenario;
  presentCharacters: CharacterPresenceEntry[];
  recentSceneMovements?: SceneMovementNotice[];
  isPaintedCharacter: (entry: CharacterPresenceEntry) => boolean;
  getCharacterPortrait: (
    character: WorldCharacterState,
    preferredMood?: string,
  ) => { src: string; portraitId?: string; profileId?: string; label?: string } | null;
  activeWorldSaveId: string | null;
};

const MAX_FOREGROUND_PASSERSBY = 2;

export function useProactiveEncounter({
  currentScene,
  scenesById,
  worldCharacters,
  worldState,
  activeScenario,
  presentCharacters,
  recentSceneMovements = [],
  isPaintedCharacter,
  getCharacterPortrait,
  activeWorldSaveId,
}: Params) {
  const [visibleMovementNotice, setVisibleMovementNotice] = useState<SceneMovementNotice | null>(null);

  const handledMovementIdRef = useRef<string>("");

  const totalMinutes = useMemo(
    () => normalizeWorldRuntime(worldState.runtime).totalMinutes,
    [worldState.runtime],
  );

  // Reset session-scoped memory when switching scenario or save.
  useEffect(() => {
    handledMovementIdRef.current = "";
    setVisibleMovementNotice(null);
  }, [activeScenario.id, activeWorldSaveId]);

  // Auto-surface & auto-fade the latest movement whisper touching currentScene.
  useEffect(() => {
    const latest = recentSceneMovements.find((item) => item.sceneId === currentScene.id) || null;
    if (!latest || latest.id === handledMovementIdRef.current) return;
    handledMovementIdRef.current = latest.id;
    setVisibleMovementNotice(latest);
    const timer = window.setTimeout(() => {
      setVisibleMovementNotice((cur) => (cur?.id === latest.id ? null : cur));
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [recentSceneMovements, currentScene.id]);

  const arrivedIdsInCurrentScene = useMemo(() => {
    const set = new Set<string>();
    for (const notice of recentSceneMovements) {
      if (notice.sceneId === currentScene.id && notice.direction === "arrived") {
        set.add(notice.characterId);
      }
    }
    return set;
  }, [recentSceneMovements, currentScene.id]);

  // G67: Present non-following characters NOT painted into this panorama appear as foreground portraits ("在路上 / 路过").
  const passingCharacters = useMemo<ForegroundPasserbyEntry[]>(() => {
    const list: ForegroundPasserbyEntry[] = [];
    for (const entry of presentCharacters) {
      const wc = worldCharacters[entry.id];
      if (!wc || isFollowingPlayer(wc)) continue;
      if (isPaintedCharacter(entry)) continue;
      const portrait = getCharacterPortrait(wc);
      if (!portrait?.src) continue;
      const routineStatus = getCharacterActiveRoutineStatus(wc, totalMinutes, scenesById);
      const justArrived = arrivedIdsInCurrentScene.has(wc.id);
      const isAtOwnHome = Boolean(wc.homeSceneId && wc.homeSceneId === currentScene.id);
      const statusPill = routineStatus.isInTransit && routineStatus.destinationName
        ? `路过 · 往${routineStatus.destinationName}`
        : routineStatus.isSleepingTime && isAtOwnHome
          ? "正在休息"
          : routineStatus.activeJob?.atWorkplace
            ? `正忙着${routineStatus.activeJob.activity}`
            : justArrived
              ? "刚来到这里"
              : isAtOwnHome
                ? "正在此处"
                : "路过这里";
      const hint = routineStatus.isInTransit && routineStatus.destinationName
        ? `正往「${routineStatus.destinationName}」路过 · 点击叫住她`
        : routineStatus.isSleepingTime && isAtOwnHome
          ? "正在休息 · 点击搭话"
          : routineStatus.activeJob?.atWorkplace
            ? `正在${routineStatus.activeJob.activity} · 点击搭话`
            : justArrived
              ? "刚走到这里 · 点击叫住她"
              : isAtOwnHome
                ? "正在此处 · 点击搭话"
                : "路过这里 · 点击叫住她";
      list.push({
        id: wc.id,
        name: wc.name,
        entry,
        character: wc,
        portrait,
        routineStatus,
        hint,
        statusPill,
        justArrived,
      });
      if (list.length >= MAX_FOREGROUND_PASSERSBY) break;
    }
    return list;
  }, [
    presentCharacters,
    worldCharacters,
    isPaintedCharacter,
    currentScene.id,
    getCharacterPortrait,
    totalMinutes,
    scenesById,
    arrivedIdsInCurrentScene,
  ]);

  const dismissMovementWhisper = useCallback(() => {
    setVisibleMovementNotice(null);
  }, []);

  return {
    passingCharacters,
    visibleMovementNotice:
      visibleMovementNotice && visibleMovementNotice.sceneId === currentScene.id
        ? visibleMovementNotice
        : null,
    dismissMovementWhisper,
  };
}
