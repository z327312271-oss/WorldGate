import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { PanoramaCameraCue, PanoramaPosition, PanoramaViewState } from "../PanoramaViewer";
import type { SceneHotspot } from "../../types/game";
import { isCharacterSceneHotspot } from "../../lib/hotspotAnchors";
import { GameScreenProps } from "./GameScreen.types";
import {
  getHotspotDialogueFocusPosition,
  getHotspotWorldPosition,
  normalizeYaw,
  clampPitch,
  shortestYawDelta,
} from "./panoramaGeometry";

/** 视为「已正对人物」的最大角距离误差（弧度，约 5.4°）。 */
export const DIALOGUE_FOCUS_ALIGN_TOLERANCE_RAD = 0.095;

export function computeCameraAngularDistance(
  from: PanoramaPosition | null | undefined,
  to: PanoramaPosition | null | undefined,
): number {
  if (!from || !to) return Number.POSITIVE_INFINITY;
  if (
    !Number.isFinite(from.yaw) ||
    !Number.isFinite(from.pitch) ||
    !Number.isFinite(to.yaw) ||
    !Number.isFinite(to.pitch)
  ) {
    return Number.POSITIVE_INFINITY;
  }
  const dyaw = shortestYawDelta(from.yaw, to.yaw);
  const dpitch = clampPitch(to.pitch) - clampPitch(from.pitch);
  return Math.hypot(dyaw, dpitch);
}

export function isCameraAlignedToTarget(
  current: PanoramaPosition | null | undefined,
  target: PanoramaPosition | null | undefined,
  toleranceRad = DIALOGUE_FOCUS_ALIGN_TOLERANCE_RAD,
): boolean {
  return computeCameraAngularDistance(current, target) <= toleranceRad;
}

export function computeAdaptiveDialogueFocusSpeed(
  distanceRad: number,
  explicitSpeed?: number,
): number {
  if (typeof explicitSpeed === "number" && Number.isFinite(explicitSpeed) && explicitSpeed > 0) {
    return explicitSpeed;
  }
  if (!Number.isFinite(distanceRad) || distanceRad <= 0) return 460;
  return Math.round(Math.max(420, Math.min(920, distanceRad * 340)));
}

type CameraCueSettlement = {
  completed: boolean;
  position?: PanoramaViewState;
};

type Inputs = Pick<GameScreenProps, "settings"> & {
  setCameraCue: Dispatch<SetStateAction<PanoramaCameraCue | null>>;
  hotspotsById: Map<string, SceneHotspot>;
  readPanoramaPosition?: () => PanoramaViewState;
  resolveCharacterFocusPosition?: (hotspot: SceneHotspot) => PanoramaPosition | null;
  sceneId?: string;
};

export function usePanoramaCameraCues({
  settings,
  setCameraCue,
  hotspotsById,
  readPanoramaPosition,
  resolveCharacterFocusPosition,
  sceneId = "",
}: Inputs) {
  const waitersRef = useRef(new Map<number, (result: CameraCueSettlement) => void>());
  const focusEpochRef = useRef(0);
  const isFocusingDialogueRef = useRef(false);
  const activeSceneIdRef = useRef(sceneId);
  activeSceneIdRef.current = sceneId;

  const readPanoramaPositionRef = useRef(readPanoramaPosition);
  readPanoramaPositionRef.current = readPanoramaPosition;
  const resolveCharacterFocusPositionRef = useRef(resolveCharacterFocusPosition);
  resolveCharacterFocusPositionRef.current = resolveCharacterFocusPosition;
  const readCurrentPosition = () =>
    readPanoramaPositionRef.current?.() ?? { yaw: Number.NaN, pitch: Number.NaN };

  const flushAllWaitersAsCancelled = useCallback(() => {
    for (const resolve of waitersRef.current.values()) {
      resolve({ completed: false });
    }
    waitersRef.current.clear();
  }, []);

  // 切换场景时立即作废上一场景尚未完成的对焦等待，防止旧场景的对话在新场景里弹出。
  useEffect(() => {
    focusEpochRef.current += 1;
    isFocusingDialogueRef.current = false;
    flushAllWaitersAsCancelled();
  }, [sceneId, flushAllWaitersAsCancelled]);

  useEffect(() => {
    return () => {
      focusEpochRef.current += 1;
      isFocusingDialogueRef.current = false;
      flushAllWaitersAsCancelled();
    };
  }, [flushAllWaitersAsCancelled]);

  const notifyCameraCueSettled = useCallback(
    (nonce: number, completed: boolean, position?: PanoramaViewState) => {
      const resolve = waitersRef.current.get(nonce);
      if (!resolve) return;
      waitersRef.current.delete(nonce);
      resolve({ completed, position });
    },
    [],
  );

  const cancelPendingDialogueFocus = useCallback(() => {
    focusEpochRef.current += 1;
    isFocusingDialogueRef.current = false;
    flushAllWaitersAsCancelled();
  }, [flushAllWaitersAsCancelled]);

  const cueCameraToPosition = useCallback(
    (
      position: PanoramaPosition | null | undefined,
      type: PanoramaCameraCue["type"],
      options: Partial<Omit<PanoramaCameraCue, "type" | "nonce" | "yaw" | "pitch">> = {},
    ): number | null => {
      if (settings.enablePanorama === false) return null;
      if (!position) return null;
      if (!Number.isFinite(position.yaw) || !Number.isFinite(position.pitch)) return null;
      const nonce = Date.now() + Math.random();
      setCameraCue({
        type,
        yaw: normalizeYaw(position.yaw),
        pitch: clampPitch(position.pitch),
        nonce,
        ...options,
      });
      return nonce;
    },
    [settings.enablePanorama, setCameraCue],
  );

  const resolveHotspotTargetPosition = useCallback(
    (hotspot: SceneHotspot, preferCharacterFace: boolean): PanoramaPosition | null => {
      if (preferCharacterFace && isCharacterSceneHotspot(hotspot)) {
        const customFace = resolveCharacterFocusPositionRef.current?.(hotspot);
        if (customFace && Number.isFinite(customFace.yaw) && Number.isFinite(customFace.pitch)) {
          return {
            yaw: normalizeYaw(customFace.yaw),
            pitch: clampPitch(customFace.pitch),
          };
        }
        return getHotspotDialogueFocusPosition(hotspot, hotspotsById);
      }
      return getHotspotWorldPosition(hotspot, hotspotsById);
    },
    [hotspotsById],
  );

  const cueCameraToHotspot = useCallback(
    (
      hotspot: SceneHotspot | null | undefined,
      type: PanoramaCameraCue["type"],
      options: Partial<Omit<PanoramaCameraCue, "type" | "nonce" | "yaw" | "pitch">> = {},
    ): number | null => {
      if (!hotspot) return null;
      const preferCharacterFace =
        type === "hotspot-focus" || type === "dialogue-focus" || type === "event-focus";
      return cueCameraToPosition(resolveHotspotTargetPosition(hotspot, preferCharacterFace), type, options);
    },
    [cueCameraToPosition, resolveHotspotTargetPosition],
  );

  /**
   * 进入人物对话 / 主动打招呼 / 事件演出前：
   * 必须先将 360° 镜头真正转到该人物在场景中的脸部/上身视线位置并校验真实夹角已对准（≤ ~5.4°），
   * 短暂停稳让玩家看清人在哪里后，再返回 `true` 允许展开对话暗幕与前景立绘。
   * 若中途换景或被更新的对焦请求覆盖，返回 `false`，调用方必须取消展开旧对话。
   */
  const focusHotspotBeforeDialogue = useCallback(
    async (
      hotspot: SceneHotspot | null | undefined,
      options?: {
        speed?: number;
        holdMs?: number;
        alreadyAlignedHoldMs?: number;
        maxWaitMs?: number;
      },
    ): Promise<boolean> => {
      if (settings.enablePanorama === false) return true;
      if (!hotspot) return true;
      const rawPos = resolveHotspotTargetPosition(hotspot, true);
      if (!rawPos) return true;

      const targetPos: PanoramaPosition = {
        yaw: normalizeYaw(rawPos.yaw),
        pitch: clampPitch(rawPos.pitch),
      };

      const myEpoch = ++focusEpochRef.current;
      const startSceneId = activeSceneIdRef.current;
      const isStale = () =>
        focusEpochRef.current !== myEpoch || activeSceneIdRef.current !== startSceneId;

      const waitMs = (ms: number) =>
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, ms);
        });

      const currentStartPos = readCurrentPosition();
      const initialDistance = computeCameraAngularDistance(currentStartPos, targetPos);

      if (initialDistance <= DIALOGUE_FOCUS_ALIGN_TOLERANCE_RAD) {
        const quickHoldMs = options?.alreadyAlignedHoldMs ?? 0;
        if (quickHoldMs > 0) {
          await waitMs(quickHoldMs);
        }
        return !isStale();
      }

      isFocusingDialogueRef.current = true;
      try {
        const dispatchAndAwait = async (
          cueOptions: Partial<Omit<PanoramaCameraCue, "type" | "nonce" | "yaw" | "pitch">>,
          timeoutMs: number,
        ): Promise<CameraCueSettlement> => {
          const nonce = cueCameraToPosition(targetPos, "event-focus", {
            priority: "critical",
            lockUntilSettled: true,
            ...cueOptions,
          });
          if (nonce === null) return { completed: false };
          return await new Promise<CameraCueSettlement>((resolve) => {
            const timeout = window.setTimeout(() => {
              waitersRef.current.delete(nonce);
              resolve({
                completed: false,
                position: readCurrentPosition(),
              });
            }, timeoutMs);
            waitersRef.current.set(nonce, (settlement) => {
              window.clearTimeout(timeout);
              resolve(settlement);
            });
          });
        };

        // 第 1 次：按真实角距离自适应平滑转向，确保大角度回头也有完整从容的转头过程
        const speed1 = computeAdaptiveDialogueFocusSpeed(initialDistance, options?.speed);
        const maxWait1 = Math.max(options?.maxWaitMs ?? 2400, speed1 + 1400);
        const res1 = await dispatchAndAwait({ speed: speed1 }, maxWait1);
        if (isStale()) return false;

        let latestPos = res1.position || readCurrentPosition();
        let remainingErr = computeCameraAngularDistance(latestPos, targetPos);

        // 第 2 次：若因场景贴片刚加载完 / 意外中断导致尚未转到人，补一次平滑对准
        if (remainingErr > DIALOGUE_FOCUS_ALIGN_TOLERANCE_RAD) {
          const speed2 = Math.round(Math.max(280, Math.min(620, remainingErr * 320)));
          const res2 = await dispatchAndAwait({ speed: speed2 }, Math.max(1800, speed2 + 1200));
          if (isStale()) return false;
          latestPos = res2.position || readCurrentPosition();
          remainingErr = computeCameraAngularDistance(latestPos, targetPos);
        }

        // 最终兜底：若仍未对准（例如极低帧率或 viewer 刚就绪），强制瞬时锁定到人物坐标，绝不没对到人就弹对话
        if (remainingErr > DIALOGUE_FOCUS_ALIGN_TOLERANCE_RAD) {
          await dispatchAndAwait({ instant: true, speed: 0 }, 900);
          if (isStale()) return false;
        }

        const holdMs = options?.holdMs ?? 360;
        if (holdMs > 0) {
          await waitMs(holdMs);
        }
        return !isStale();
      } finally {
        if (focusEpochRef.current === myEpoch) {
          isFocusingDialogueRef.current = false;
        }
      }
    },
    [cueCameraToPosition, resolveHotspotTargetPosition, settings.enablePanorama],
  );

  return {
    cueCameraToPosition,
    cueCameraToHotspot,
    notifyCameraCueSettled,
    focusHotspotBeforeDialogue,
    cancelPendingDialogueFocus,
    isFocusingDialogueRef,
  };
}
