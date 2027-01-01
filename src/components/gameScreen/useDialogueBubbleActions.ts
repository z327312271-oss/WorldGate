import { type Dispatch, type PointerEvent, type SetStateAction } from "react";
import { playUiSound } from "../../lib/uiFeedback";
import { getDialogueBubbleSettings } from "./dialogueBubble";
import type { SceneHotspot, DialogueBubbleSettings } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import type { RefObject } from "react";

type Inputs = Pick<GameScreenProps, "updateHotspot" | "currentScene" | "isGenerating"> & {
  dialogueBubbleDragRef: RefObject<{
    pointerId: number;
    hotspotId: string;
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
    originLeft: number;
    originTop: number;
    width: number;
    height: number;
    viewportWidth: number;
    viewportHeight: number;
  } | null>;
  setDialogueBubbleDragId: Dispatch<SetStateAction<string | null>>;
  setDialogueToolsOpen: Dispatch<SetStateAction<boolean>>;
  setDialogueComposerHotspotId: Dispatch<SetStateAction<string | null>>;
};

export function useDialogueBubbleActions({ updateHotspot, currentScene, dialogueBubbleDragRef, setDialogueBubbleDragId, isGenerating, setDialogueToolsOpen, setDialogueComposerHotspotId }: Inputs) {
  const updateDialogueBubbleSettings = (
    hotspot: SceneHotspot,
    patch: Partial<DialogueBubbleSettings>,
  ) => {
    if (hotspot.type !== "dialogue") return;
    const currentSettings = getDialogueBubbleSettings(hotspot);
    updateHotspot(hotspot.sourceSceneId || currentScene.id, hotspot.id, {
      dialogueSettings: {
        ...currentSettings,
        ...patch,
      },
    });
  };

  const handleDialogueBubblePointerDown = (
    event: PointerEvent<HTMLDivElement>,
    hotspot: SceneHotspot,
    settings: Required<DialogueBubbleSettings>,
    placement: {
      left: number;
      top: number;
      width: number;
      height: number;
      viewportWidth: number;
      viewportHeight: number;
    },
  ) => {
    if (event.button !== 0 || hotspot.type !== "dialogue") return;
    if (
      event.target instanceof Element &&
      event.target.closest(
        'button, input, textarea, label, [data-dialogue-body="true"], [data-dialogue-composer="true"], [data-dialogue-tools="true"]',
      )
    ) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dialogueBubbleDragRef.current = {
      pointerId: event.pointerId,
      hotspotId: hotspot.id,
      startX: event.clientX,
      startY: event.clientY,
      originOffsetX: settings.offsetX,
      originOffsetY: settings.offsetY,
      originLeft: placement.left,
      originTop: placement.top,
      width: placement.width,
      height: placement.height,
      viewportWidth: placement.viewportWidth,
      viewportHeight: placement.viewportHeight,
    };
    setDialogueBubbleDragId(hotspot.id);
  };

  const handleDialogueBubblePointerMove = (
    event: PointerEvent<HTMLDivElement>,
    hotspot: SceneHotspot,
  ) => {
    const drag = dialogueBubbleDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || drag.hotspotId !== hotspot.id) return;
    event.stopPropagation();
    event.preventDefault();
    const margin = 12;
    const nextLeft = Math.min(
      drag.viewportWidth - drag.width - margin,
      Math.max(margin, drag.originLeft + event.clientX - drag.startX),
    );
    const nextTop = Math.min(
      drag.viewportHeight - drag.height - margin,
      Math.max(margin, drag.originTop + event.clientY - drag.startY),
    );
    updateDialogueBubbleSettings(hotspot, {
      offsetX: Math.round(nextLeft - (drag.originLeft - drag.originOffsetX)),
      offsetY: Math.round(nextTop - (drag.originTop - drag.originOffsetY)),
    });
  };

  const handleDialogueBubblePointerUp = (
    event: PointerEvent<HTMLDivElement>,
    hotspot: SceneHotspot,
  ) => {
    const drag = dialogueBubbleDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || drag.hotspotId !== hotspot.id) return;
    event.stopPropagation();
    dialogueBubbleDragRef.current = null;
    setDialogueBubbleDragId(null);
  };

  const openDialogueComposer = (hotspotId: string) => {
    if (isGenerating) return;
    playUiSound("open");
    setDialogueToolsOpen(false);
    setDialogueComposerHotspotId(hotspotId);
  };

  const hideDialogueComposer = () => {
    playUiSound("close");
    setDialogueComposerHotspotId(null);
  };

  return { updateDialogueBubbleSettings, handleDialogueBubblePointerDown, handleDialogueBubblePointerMove, handleDialogueBubblePointerUp, openDialogueComposer, hideDialogueComposer };
}
