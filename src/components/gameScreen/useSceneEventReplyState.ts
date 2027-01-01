import { useReplyDraft } from "./replyDraft";
import { useState } from "react";

export type SceneEventGeneratingMode = "proactive" | "reply";

export function resolveSceneEventThinkingLabel(params: {
  mode: SceneEventGeneratingMode;
  speakerName: string;
  hasStartedLiveBeats: boolean;
}): string {
  const name = params.speakerName.trim() || "对方";
  if (params.mode === "proactive") {
    return `${name}正在说…`;
  }
  return params.hasStartedLiveBeats ? `${name}继续说着…` : `${name}准备回应…`;
}

export function resolveSceneEventGeneratingPlaceholder(
  mode: SceneEventGeneratingMode,
  speakerName?: string | null,
): string {
  const name = String(speakerName || "").trim();
  if (mode === "proactive") {
    return name ? `${name}正在说…` : "对方正在说…";
  }
  return name ? `${name}准备回应…` : "等待回应中…";
}

export function useSceneEventReplyState() {
  const [sceneEventInput, setSceneEventInput] = useReplyDraft();

  const [sceneEventGenerating, setSceneEventGenerating] = useState(false);

  const [sceneEventGeneratingMode, setSceneEventGeneratingMode] =
    useState<SceneEventGeneratingMode>("reply");

  const [sceneEventGeneratingSpeakerName, setSceneEventGeneratingSpeakerName] =
    useState<string | null>(null);

  const [sceneEventError, setSceneEventError] = useState<string | null>(null);

  const [sceneEventSelectedParticipantId, setSceneEventSelectedParticipantId] =
    useState<string | null>(null);

  return {
    sceneEventInput,
    setSceneEventInput,
    sceneEventGenerating,
    setSceneEventGenerating,
    sceneEventGeneratingMode,
    setSceneEventGeneratingMode,
    sceneEventGeneratingSpeakerName,
    setSceneEventGeneratingSpeakerName,
    sceneEventError,
    setSceneEventError,
    sceneEventSelectedParticipantId,
    setSceneEventSelectedParticipantId,
  };
}
