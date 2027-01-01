import { useCallback, useEffect, useRef, useState, type Dispatch, type PointerEvent, type SetStateAction, type WheelEvent } from "react";
import type { SceneEventPerformance } from "../../types/game";
import { clampNumber } from "./hudLayout";
import { SceneEventObjectLayout, EVENT_OBJECT_SCALE_MIN, EVENT_OBJECT_SCALE_MAX, readStoredSceneEventObjectLayout, saveStoredSceneEventObjectLayout } from "./focusPanelSettings";

type Inputs = {
  sceneEventPerformance: SceneEventPerformance | null;
  setSceneEventSelectedParticipantId: Dispatch<SetStateAction<string | null>>;
};

export function useSceneEventObjects({ sceneEventPerformance, setSceneEventSelectedParticipantId }: Inputs) {
  const [sceneEventObjectLayouts, setSceneEventObjectLayouts] = useState<
    Record<string, SceneEventObjectLayout>
  >({});

  const [sceneEventDefaultObjectLayout, setSceneEventDefaultObjectLayout] =
    useState<SceneEventObjectLayout | null>(() => readStoredSceneEventObjectLayout());

  const [selectedSceneEventObjectId, setSelectedSceneEventObjectId] = useState<string | null>(
    null,
  );

  const sceneEventObjectDragRef = useRef<{
    participantId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    stageRect: DOMRect;
    hasMoved: boolean;
    startedSelected: boolean;
    enabled: boolean;
  } | null>(null);

  useEffect(() => {
    const handleWindowPointerMove = (event: globalThis.PointerEvent) => {
      const drag = sceneEventObjectDragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (!drag.enabled) return;
      event.preventDefault();
      const movedEnough =
        Math.abs(event.clientX - drag.startClientX) >= 4 ||
        Math.abs(event.clientY - drag.startClientY) >= 4;
      if (!drag.hasMoved && !movedEnough) return;
      drag.hasMoved = true;
      const deltaX = ((event.clientX - drag.startClientX) / Math.max(1, drag.stageRect.width)) * 100;
      const deltaY = ((event.clientY - drag.startClientY) / Math.max(1, drag.stageRect.height)) * 100;
      setSceneEventObjectLayouts((prev) => {
        const current = prev[drag.participantId] || {
          x: drag.startX,
          y: drag.startY,
          scale: 1,
        };
        const nextLayout = {
          ...current,
          x: clampNumber(drag.startX + deltaX, 2, 98),
          y: clampNumber(drag.startY + deltaY, -76, 38),
        };
        setSceneEventDefaultObjectLayout(nextLayout);
        saveStoredSceneEventObjectLayout(nextLayout);
        return {
          ...prev,
          [drag.participantId]: nextLayout,
        };
      });
    };
    const handleWindowPointerEnd = (event: globalThis.PointerEvent) => {
      const drag = sceneEventObjectDragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (!drag.hasMoved && drag.startedSelected) {
        setSelectedSceneEventObjectId((current) =>
          current === drag.participantId ? null : current,
        );
      }
      sceneEventObjectDragRef.current = null;
    };
    window.addEventListener("pointermove", handleWindowPointerMove);
    window.addEventListener("pointerup", handleWindowPointerEnd);
    window.addEventListener("pointercancel", handleWindowPointerEnd);
    return () => {
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerEnd);
      window.removeEventListener("pointercancel", handleWindowPointerEnd);
    };
  }, []);

  const handleSceneEventObjectPointerDown = useCallback(
    (
      event: PointerEvent<HTMLDivElement>,
      participantId: string,
      layout: SceneEventObjectLayout,
    ) => {
      event.preventDefault();
      event.stopPropagation();
      if (!sceneEventPerformance) return;
      const stage = event.currentTarget.closest(
        "[data-testid='scene-event-stage']",
      ) as HTMLElement | null;
      const stageRect = stage?.getBoundingClientRect();
      if (!stageRect) return;
      const startedSelected = selectedSceneEventObjectId === participantId;
      const currentLayout = sceneEventObjectLayouts[participantId] || layout;
      if (!startedSelected) {
        setSelectedSceneEventObjectId(participantId);
        setSceneEventSelectedParticipantId(participantId);
        setSceneEventObjectLayouts((prev) => ({
          ...prev,
          [participantId]: currentLayout,
        }));
        sceneEventObjectDragRef.current = {
          participantId,
          pointerId: event.pointerId,
          startClientX: event.clientX,
          startClientY: event.clientY,
          startX: currentLayout.x,
          startY: currentLayout.y,
          stageRect,
          hasMoved: false,
          startedSelected,
          enabled: false,
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
        return;
      }
      setSelectedSceneEventObjectId(participantId);
      setSceneEventSelectedParticipantId(participantId);
      setSceneEventObjectLayouts((prev) => ({
        ...prev,
        [participantId]: currentLayout,
      }));
      sceneEventObjectDragRef.current = {
        participantId,
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startX: currentLayout.x,
        startY: currentLayout.y,
        stageRect,
        hasMoved: false,
        startedSelected,
        enabled: true,
      };
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    [sceneEventObjectLayouts, sceneEventPerformance, selectedSceneEventObjectId],
  );

  const handleSceneEventObjectWheel = useCallback(
    (
      event: WheelEvent<HTMLDivElement>,
      participantId: string,
      layout: SceneEventObjectLayout,
    ) => {
      event.stopPropagation();
      if (!sceneEventPerformance) return;
      if (selectedSceneEventObjectId !== participantId) return;
      event.preventDefault();
      const delta = event.deltaY < 0 ? 0.08 : -0.08;
      setSceneEventSelectedParticipantId(participantId);
      setSceneEventObjectLayouts((prev) => {
        const current = prev[participantId] || layout;
        const nextLayout = {
          ...current,
          scale: clampNumber(current.scale + delta, EVENT_OBJECT_SCALE_MIN, EVENT_OBJECT_SCALE_MAX),
        };
        setSceneEventDefaultObjectLayout(nextLayout);
        saveStoredSceneEventObjectLayout(nextLayout);
        return {
          ...prev,
          [participantId]: nextLayout,
        };
      });
    },
    [sceneEventPerformance, selectedSceneEventObjectId],
  );

  return {
    sceneEventObjectLayouts,
    setSceneEventObjectLayouts,
    sceneEventDefaultObjectLayout,
    setSceneEventDefaultObjectLayout,
    selectedSceneEventObjectId,
    setSelectedSceneEventObjectId,
    handleSceneEventObjectPointerDown,
    handleSceneEventObjectWheel,
  };
}
