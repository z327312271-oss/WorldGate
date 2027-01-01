import { type Dispatch, type SetStateAction } from "react";
import { generateBreachVisualOverride } from "../../lib/api";
import { playUiSound } from "../../lib/uiFeedback";
import { getHotspotDisplayLabel } from "./hotspots";
import type { SceneHotspot, WorldObjectVisualOverride } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import { FocusHotspotVisual, isFocusVisualCharacterTarget } from "./focusVisuals";

type Inputs = Pick<GameScreenProps, "settings" | "activeScenario" | "currentScene" | "statusValues" | "worldState" | "worldCharacters" | "eventBoard" | "activeDirectedEvent" | "updateWorldExtensions"> & {
  visualOverrideInput: string;
  visualOverrideStatus: {
    state: "idle" | "generating" | "done" | "error";
    message?: string;
  };
  setVisualOverrideStatus: Dispatch<SetStateAction<{
    state: "idle" | "generating" | "done" | "error";
    message?: string;
  }>>;
  setVisualOverrideInput: Dispatch<SetStateAction<string>>;
};

export function useInteractionVisualActions({ visualOverrideInput, visualOverrideStatus, setVisualOverrideStatus, settings, activeScenario, currentScene, statusValues, worldState, worldCharacters, eventBoard, activeDirectedEvent, updateWorldExtensions, setVisualOverrideInput }: Inputs) {
  const submitFocusVisualOverride = async (
    hotspot: SceneHotspot,
    focusVisual: FocusHotspotVisual,
  ) => {
    const request = visualOverrideInput.trim();
    if (!request || visualOverrideStatus.state === "generating") return;
    const isCharacterTarget = isFocusVisualCharacterTarget(hotspot);
    if (isCharacterTarget) {
      setVisualOverrideStatus({
        state: "error",
        message: "人物立绘请在右侧“世界记录 -> 人物”的档案里生成和管理。",
      });
      playUiSound("error");
      return;
    }
    const targetName = hotspot.entityName || getHotspotDisplayLabel(hotspot);
    const label = request.replace(/\s+/g, " ").slice(0, 24) || "越界改造";
    setVisualOverrideStatus({ state: "generating", message: "正在改造图像..." });
    try {
      const result = await generateBreachVisualOverride({
        settings,
        activeScenario,
        currentScene,
        targetKind: "object",
        targetName,
        request,
        referenceImageUrl: focusVisual?.src || hotspot.focusReferenceImageUrl,
        extraReferenceImageUrls: [hotspot.focusReferenceImageUrl || ""].filter(
          (url): url is string => Boolean(url),
        ),
        hotspot: {
          id: hotspot.id,
          label: hotspot.label,
          content: hotspot.content,
          entityKind: hotspot.entityKind,
          entityName: hotspot.entityName,
          interactionMode: hotspot.interactionMode,
          characterName: hotspot.characterName,
        },
        statusValues,
        worldState,
        worldCharacters,
        eventBoard,
        activeDirectedEvent,
      });
      const now = result.createdAt || Date.now();
      const override: WorldObjectVisualOverride = {
        id: `breach_object_${now}_${Math.random().toString(36).slice(2, 8)}`,
        sceneId: currentScene.id,
        hotspotId: hotspot.id,
        label,
        image: result.image,
        cutoutImage: result.cutoutImage,
        cutoutMeta: result.cutoutMeta,
        prompt: result.prompt,
        promptDebug: result.promptDebug,
        sourceHotspotLabel: getHotspotDisplayLabel(hotspot),
        createdAt: now,
      };
      updateWorldExtensions((current) => ({
        ...current,
        objectVisualOverrides: [override, ...(current.objectVisualOverrides || [])].slice(0, 80),
      }));
      setVisualOverrideInput("");
      setVisualOverrideStatus({ state: "done", message: "已保存到当前存档。" });
      playUiSound("confirm");
    } catch (error) {
      console.error("Failed to generate breach visual override:", error);
      setVisualOverrideStatus({
        state: "error",
        message: (error as Error).message || "越界视觉改造失败。",
      });
      playUiSound("error");
    }
  };

  return { submitFocusVisualOverride };
}
