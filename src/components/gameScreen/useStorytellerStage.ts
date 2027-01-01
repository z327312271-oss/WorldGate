import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  SceneEventPerformance,
  SceneHotspot,
  SceneSnapshot,
  StageValidatedMove,
  StorytellerTriggerPlan,
  WorldCharacterState,
  WorldState,
} from "../../types/game";
import type { GameScreenProps } from "./GameScreen.types";
import { paintedGreetingActors } from "../../lib/storytellerRuntime";
import { isFollowingPlayer } from "../../lib/worldCharacters";
import { getCharacterActiveRoutineStatus } from "../../lib/characterMovement";
import { normalizeWorldRuntime } from "../../lib/worldRuntime";
import type {
  ProactiveGreetingFrequency,
  ProactiveGreetingInterval,
} from "../../../shared/worldStoryteller";

type WaitSession = {
  sceneId: string;
  saveKey: string;
  startMinutes: number;
  currentMinutes: number;
  ticks: number;
  justArrivedIds: string[];
};

type TravelSession = {
  id: string;
  saveKey: string;
  fromSceneTitle: string;
  destinationSceneId: string;
  destinationTitle: string;
  routeSceneIds: string[];
  routeTitles: string[];
  hopIndex: number;
  companionIds: string[];
  companionNames: string[];
  phase: "countdown" | "walking" | "arrived";
};

type StorytellerStageInputs = {
  saveKey: string;
  currentScene: SceneSnapshot;
  paintedLayers?: readonly SceneHotspot[];
  scenesById: Record<string, SceneSnapshot>;
  worldCharacters: Record<string, WorldCharacterState>;
  worldState: WorldState;
  blocked: boolean;
  waitBlocked?: boolean;
  visualReady: boolean;
  creatorPreviewSession?: boolean;
  passWorldTime?: GameScreenProps["passWorldTime"];
  revisitScene: GameScreenProps["revisitScene"];
  evaluateAndCommitStorytellerEncounter?: GameScreenProps["evaluateAndCommitStorytellerEncounter"];
  pullNearbyWandererForWait?: GameScreenProps["pullNearbyWandererForWait"];
  prepareStageMoveCompanions?: GameScreenProps["prepareStageMoveCompanions"];
  getCharacterPortrait: (
    character: WorldCharacterState,
  ) => WorldCharacterState["followPortrait"];
  openCharacterStage: (
    character: WorldCharacterState,
    greetingActorIds?: ReadonlySet<string>,
  ) => { hotspot: SceneHotspot; performance: SceneEventPerformance } | null;
  focusCharacterBeforeStage?: (
    character: WorldCharacterState,
  ) => Promise<boolean | void>;
  proactiveEncountersAllowed?: boolean;
  proactiveGreetingInterval?: ProactiveGreetingInterval;
  proactiveGreetingFrequency?: ProactiveGreetingFrequency;
  closeCurrentDialogueStage: () => void;
  triggerAutonomousStageTurn: (params: {
    hotspot: SceneHotspot;
    performance: SceneEventPerformance;
    mode: "proactive_encounter" | "arrival_continuation";
    storytellerPlan?: StorytellerTriggerPlan | null;
    arrivalContext?: {
      fromSceneTitle: string;
      routeTitles: string[];
      companionNames: string[];
      newlyMetLocalNames: string[];
    } | null;
  }) => Promise<void>;
  setChoiceFeedback: (message: string | null) => void;
};

const MAX_WAIT_TICKS = 3; // 最多静候 30 分钟，不让玩家空等 60 分钟

export function useStorytellerStage(inputs: StorytellerStageInputs) {
  const greetingActorIds = useMemo(
    () => paintedGreetingActors(inputs.paintedLayers, inputs.worldCharacters, inputs.currentScene.id),
    [inputs.paintedLayers, inputs.worldCharacters, inputs.currentScene.id],
  );
  const latestRef = useRef({ ...inputs, greetingActorIds });
  latestRef.current = { ...inputs, greetingActorIds };

  const [autoEncounterEnabled, setAutoEncounterEnabled] = useState(true);
  const [waitSession, setWaitSession] = useState<WaitSession | null>(null);
  const [travelSession, setTravelSession] = useState<TravelSession | null>(null);
  const lastAutoCheckedSceneKeyRef = useRef<string | null>(null);
  const firingRef = useRef(false);

  // 切换世界/存档时重置进行中的等待与带路行程
  useEffect(() => {
    setWaitSession(null);
    setTravelSession(null);
    lastAutoCheckedSceneKeyRef.current = null;
    firingRef.current = false;
  }, [inputs.saveKey]);

  const cancelWait = useCallback(() => {
    setWaitSession(null);
  }, []);

  const cancelTravel = useCallback(() => {
    setTravelSession(null);
    latestRef.current.setChoiceFeedback("已停下脚步，留在当前地点。");
  }, []);

  const toggleAutoEncounter = useCallback(() => {
    setAutoEncounterEnabled((prev) => !prev);
  }, []);

  const fireProactiveEncounter = useCallback(
    async (plan: StorytellerTriggerPlan) => {
      if (firingRef.current) return false;
      const ctx = latestRef.current;
      const lead = ctx.worldCharacters[plan.leadActorId];
      if (ctx.proactiveEncountersAllowed === false) return false;
      if (!lead || !ctx.greetingActorIds.has(lead.id) || lead.currentSceneId !== ctx.currentScene.id) return false;
      firingRef.current = true;
      try {
        if (ctx.focusCharacterBeforeStage) {
          const aligned = await ctx.focusCharacterBeforeStage(lead);
          if (aligned === false) return false;
        }
        const latest = latestRef.current;
        const freshLead = latest.worldCharacters[plan.leadActorId];
        if (
          latest.proactiveEncountersAllowed === false ||
          !freshLead ||
          latest.saveKey !== ctx.saveKey ||
          latest.currentScene.id !== ctx.currentScene.id ||
          !latest.greetingActorIds.has(freshLead.id) ||
          freshLead.currentSceneId !== latest.currentScene.id ||
          latest.blocked ||
          latest.creatorPreviewSession
        ) {
          return false;
        }
        const opened = latest.openCharacterStage(freshLead, latest.greetingActorIds);
        if (!opened) return false;
        await latest.triggerAutonomousStageTurn({
          hotspot: opened.hotspot,
          performance: opened.performance,
          mode: "proactive_encounter",
          storytellerPlan: plan,
        });
        return true;
      } finally {
        firingRef.current = false;
      }
    },
    [],
  );

  // 1) 逛图安静触发：每次换进新场景并画面就绪后，留出自然呼吸，交给后台叙事者判定是否自然碰面
  useEffect(() => {
    if (
      !autoEncounterEnabled ||
      !inputs.paintedLayers ||
      inputs.proactiveEncountersAllowed === false ||
      inputs.creatorPreviewSession ||
      inputs.blocked ||
      !inputs.visualReady ||
      waitSession ||
      travelSession ||
      !inputs.evaluateAndCommitStorytellerEncounter
    ) {
      return;
    }
    const sceneKey = `${inputs.saveKey}:${inputs.currentScene.id}`;
    if (lastAutoCheckedSceneKeyRef.current === sceneKey) return;

    const timer = window.setTimeout(() => {
      const ctx = latestRef.current;
      if (
        ctx.proactiveEncountersAllowed === false ||
        ctx.blocked ||
        !ctx.visualReady ||
        ctx.creatorPreviewSession ||
        firingRef.current ||
        ctx.currentScene.id !== inputs.currentScene.id
      ) {
        return;
      }
      lastAutoCheckedSceneKeyRef.current = sceneKey;
      const plan = ctx.evaluateAndCommitStorytellerEncounter?.({
        triggerMode: "room_enter",
        greetingActorIds: ctx.greetingActorIds,
        greetingInterval: ctx.proactiveGreetingInterval,
        greetingFrequency: ctx.proactiveGreetingFrequency,
      });
      if (plan) {
        void fireProactiveEncounter(plan);
      }
    }, 1350);

    return () => window.clearTimeout(timer);
  }, [
    autoEncounterEnabled,
    fireProactiveEncounter,
    inputs.blocked,
    inputs.creatorPreviewSession,
    inputs.currentScene.id,
    inputs.evaluateAndCommitStorytellerEncounter,
    inputs.proactiveEncountersAllowed,
    inputs.paintedLayers,
    inputs.saveKey,
    inputs.visualReady,
    travelSession,
    waitSession,
  ]);

  // 2) 主动「等一会儿看看动静」：最多推进 30 分钟；无人时先轻拉邻近空闲角色，避免空转
  const startWaitEncounter = useCallback(() => {
    const ctx = latestRef.current;
    const isWaitBlocked = ctx.waitBlocked ?? ctx.blocked;
    if (isWaitBlocked || waitSession || travelSession || ctx.creatorPreviewSession) return;
    const nowMinutes = normalizeWorldRuntime(ctx.worldState.runtime).totalMinutes;
    setWaitSession({
      sceneId: ctx.currentScene.id,
      saveKey: ctx.saveKey,
      startMinutes: nowMinutes,
      currentMinutes: nowMinutes,
      ticks: 0,
      justArrivedIds: [],
    });
  }, [travelSession, waitSession]);

  useEffect(() => {
    if (!waitSession) return;
    const isWaitBlocked = inputs.waitBlocked ?? inputs.blocked;
    if (
      waitSession.saveKey !== inputs.saveKey ||
      waitSession.sceneId !== inputs.currentScene.id ||
      isWaitBlocked ||
      !inputs.paintedLayers ||
      !inputs.visualReady
    ) {
      if (
        waitSession.saveKey !== inputs.saveKey ||
        waitSession.sceneId !== inputs.currentScene.id
      ) {
        setWaitSession(null);
      }
      return;
    }

    const timer = window.setTimeout(() => {
      const ctx = latestRef.current;
      const stillBlocked = ctx.waitBlocked ?? ctx.blocked;
      if (stillBlocked || !ctx.visualReady || firingRef.current) return;

      // 第 0 拍先真实推进 +10 分钟，确保「等一会儿看看动静」始终带来真实时间流动与周边作息换位
      const greetingsEnabled = ctx.proactiveEncountersAllowed !== false;
      if (greetingsEnabled && (waitSession.ticks > 0 || !ctx.passWorldTime)) {
        const plan = ctx.evaluateAndCommitStorytellerEncounter?.({
          triggerMode: "explicit_wait",
          greetingActorIds: ctx.greetingActorIds,
          justArrivedIds: waitSession.justArrivedIds,
          greetingInterval: ctx.proactiveGreetingInterval,
          greetingFrequency: ctx.proactiveGreetingFrequency,
        });
        if (plan) {
          setWaitSession(null);
          void fireProactiveEncounter(plan);
          return;
        }
      }

      if (waitSession.ticks >= MAX_WAIT_TICKS || !ctx.passWorldTime) {
        setWaitSession(null);
        ctx.setChoiceFeedback(greetingsEnabled ? "等了一会儿，没有人叫住你。" : "等了一会儿。");
        return;
      }

      const advanced = ctx.passWorldTime(10, { kind: "custom" });
      const nextJustArrived: string[] = [];
      // 推进时间后如果当前地点仍没有非同行角色，前两拍尝试请 1 跳邻近的空闲熟人顺路走过来
      const hasNonFollowerHere = (
        Object.values(ctx.worldCharacters) as WorldCharacterState[]
      ).some(
        (c) => c.currentSceneId === ctx.currentScene.id && !isFollowingPlayer(c),
      );
      if (greetingsEnabled && !hasNonFollowerHere && waitSession.ticks <= 1 && ctx.pullNearbyWandererForWait) {
        const pulled = ctx.pullNearbyWandererForWait();
        if (pulled) {
          nextJustArrived.push(pulled.characterId);
        }
      }
      setWaitSession((prev) =>
        prev && prev.sceneId === ctx.currentScene.id
          ? {
              ...prev,
              currentMinutes: advanced.nextMinutes,
              ticks: prev.ticks + 1,
              justArrivedIds: nextJustArrived,
            }
          : null,
      );
    }, 620);

    return () => window.clearTimeout(timer);
  }, [
    fireProactiveEncounter,
    inputs.blocked,
    inputs.waitBlocked,
    inputs.paintedLayers,
    inputs.currentScene.id,
    inputs.saveKey,
    inputs.visualReady,
    waitSession,
  ]);

  // 3) 舞台 [[MOVE:目标地点|同行者]] 真实逐步换场 + 落地接演
  const executeStageMove = useCallback((move: StageValidatedMove) => {
    const ctx = latestRef.current;
    if (!move || move.routeSceneIds.length < 2) return;
    const allFollowingIds = (
      Object.values(ctx.worldCharacters) as WorldCharacterState[]
    )
      .filter((c) => isFollowingPlayer(c))
      .map((c) => c.id);
    const mergedCompanionIds = Array.from(
      new Set([...move.companionIds, ...allFollowingIds]),
    );
    const mergedCompanionNames = mergedCompanionIds
      .map((id) => ctx.worldCharacters[id]?.name)
      .filter((name): name is string => Boolean(name));

    ctx.prepareStageMoveCompanions?.(mergedCompanionIds, ctx.getCharacterPortrait);
    const routeTitles = move.routeSceneIds.map(
      (id) => ctx.scenesById[id]?.title || id,
    );
    setWaitSession(null);
    setTravelSession({
      id: `stage_move_${Date.now()}`,
      saveKey: ctx.saveKey,
      fromSceneTitle: ctx.currentScene.title,
      destinationSceneId: move.destinationSceneId,
      destinationTitle: move.destinationTitle,
      routeSceneIds: move.routeSceneIds,
      routeTitles,
      hopIndex: 0,
      companionIds: mergedCompanionIds,
      companionNames: mergedCompanionNames,
      phase: "countdown",
    });
  }, []);

  // 逐步沿真实路线走图（每站停顿看一眼 360° 全景，随时可点「停下」取消）
  useEffect(() => {
    if (!travelSession || travelSession.phase === "arrived") return;
    if (travelSession.saveKey !== inputs.saveKey) {
      setTravelSession(null);
      return;
    }

    if (travelSession.phase === "countdown") {
      // 给玩家一秒多时间看到对话里的出发收尾句，再优雅收起暗幕开始步行
      const timer = window.setTimeout(() => {
        latestRef.current.closeCurrentDialogueStage();
        setTravelSession((prev) =>
          prev && prev.id === travelSession.id
            ? { ...prev, phase: "walking", hopIndex: 1 }
            : prev,
        );
      }, 1150);
      return () => window.clearTimeout(timer);
    }

    if (travelSession.phase === "walking") {
      const targetHopSceneId = travelSession.routeSceneIds[travelSession.hopIndex];
      if (!targetHopSceneId) {
        setTravelSession((prev) =>
          prev && prev.id === travelSession.id ? { ...prev, phase: "arrived" } : prev,
        );
        return;
      }
      // 先走到当前这一跳
      if (inputs.currentScene.id !== targetHopSceneId) {
        const timer = window.setTimeout(() => {
          void latestRef.current.revisitScene(targetHopSceneId, {
            closeMap: true,
            clearFeedback: false,
          });
        }, travelSession.hopIndex === 1 ? 160 : 880);
        return () => window.clearTimeout(timer);
      }
      // 已经踩到这一跳：如果还是中间过路站，推进到下一跳；如果已是终点，进入 arrived
      const isLastHop = travelSession.hopIndex >= travelSession.routeSceneIds.length - 1;
      const timer = window.setTimeout(() => {
        setTravelSession((prev) => {
          if (!prev || prev.id !== travelSession.id) return prev;
          if (isLastHop) {
            return { ...prev, phase: "arrived" };
          }
          return { ...prev, hopIndex: prev.hopIndex + 1 };
        });
      }, isLastHop ? 420 : 820);
      return () => window.clearTimeout(timer);
    }
  }, [inputs.currentScene.id, inputs.saveKey, travelSession]);

  // 抵达终点后，以全新场景与真实在场名单接演落地（包含新遇上的当地在场角色 + 一同走来的同行同伴）
  useEffect(() => {
    if (!travelSession || travelSession.phase !== "arrived") return;
    if (
      travelSession.saveKey !== inputs.saveKey ||
      inputs.currentScene.id !== travelSession.destinationSceneId
    ) {
      setTravelSession(null);
      return;
    }
    if (!inputs.visualReady || inputs.blocked) return;

    const arrivedSnapshot = travelSession;
    // Keep this effect alive through the delay. Stop, scene change and unmount cancel it.
    const timer = window.setTimeout(() => {
      const ctx = latestRef.current;
      if (
        ctx.saveKey !== arrivedSnapshot.saveKey ||
        ctx.currentScene.id !== arrivedSnapshot.destinationSceneId
      ) {
        return;
      }
      lastAutoCheckedSceneKeyRef.current = `${ctx.saveKey}:${arrivedSnapshot.destinationSceneId}`;
      setTravelSession(null);
      if (firingRef.current) return;
      const totalMinutes = normalizeWorldRuntime(ctx.worldState.runtime).totalMinutes;
      const companionSet = new Set(arrivedSnapshot.companionIds);
      const presentAtDest = (
        Object.values(ctx.worldCharacters) as WorldCharacterState[]
      ).filter((c) => {
        if (c.currentSceneId !== arrivedSnapshot.destinationSceneId) return false;
        const st = getCharacterActiveRoutineStatus(c, totalMinutes, ctx.scenesById);
        return !st.isSleepingTime;
      });
      const newlyMetLocals = presentAtDest.filter(
        (c) => !companionSet.has(c.id) && !isFollowingPlayer(c),
      );
      const arrivedCompanions = presentAtDest.filter((c) => companionSet.has(c.id));
      const anchor = newlyMetLocals[0] || arrivedCompanions[0] || presentAtDest[0];
      if (!anchor) return;

      firingRef.current = true;
      void (async () => {
        try {
          if (ctx.focusCharacterBeforeStage) {
            const aligned = await ctx.focusCharacterBeforeStage(anchor);
            if (aligned === false) return;
          }
          const latest = latestRef.current;
          if (
            latest.saveKey !== arrivedSnapshot.saveKey ||
            latest.currentScene.id !== arrivedSnapshot.destinationSceneId ||
            latest.blocked
          ) {
            return;
          }
          const freshAnchor = latest.worldCharacters[anchor.id] || anchor;
          const opened = latest.openCharacterStage(freshAnchor);
          if (!opened) return;
          await latest.triggerAutonomousStageTurn({
            hotspot: opened.hotspot,
            performance: opened.performance,
            mode: "arrival_continuation",
            arrivalContext: {
              fromSceneTitle: arrivedSnapshot.fromSceneTitle,
              routeTitles: arrivedSnapshot.routeTitles,
              companionNames: arrivedCompanions.map((c) => c.name),
              newlyMetLocalNames: newlyMetLocals.map((c) => c.name),
            },
          });
        } finally {
          firingRef.current = false;
        }
      })();
    }, 280);

    return () => window.clearTimeout(timer);
  }, [inputs.currentScene.id, inputs.saveKey, inputs.visualReady, inputs.blocked, travelSession]);

  return {
    autoEncounterEnabled,
    toggleAutoEncounter,
    startWaitEncounter,
    cancelWait,
    executeStageMove,
    cancelTravel,
    waiting: Boolean(waitSession),
    waitElapsedMinutes: waitSession
      ? Math.max(0, waitSession.currentMinutes - waitSession.startMinutes)
      : 0,
    traveling: Boolean(travelSession),
    travelBanner: travelSession
      ? {
          destinationTitle: travelSession.destinationTitle,
          companionNames: travelSession.companionNames,
          hopIndex: Math.min(
            travelSession.hopIndex,
            Math.max(1, travelSession.routeSceneIds.length - 1),
          ),
          totalHops: Math.max(1, travelSession.routeSceneIds.length - 1),
          phase: travelSession.phase,
        }
      : null,
  };
}
