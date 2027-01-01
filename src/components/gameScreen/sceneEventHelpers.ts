// Extracted from ../GameScreen.tsx without behavior changes.
import { CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET } from "../../../shared/characterPortraitLibrary";
import type { SceneEventBeat, SceneEventParticipant, SceneEventPerformance, SceneEventStageDistance, SceneEventStageMotion, DirectedEventTurnResult } from "../../types/game";
import { SceneEventObjectLayout } from "./focusPanelSettings";
import { SceneEventPortraitOption, inferPortraitMoodFromText, characterProfileMatchKey } from "./characterPortraits";

export type SceneEventParticipantPool = {
  participants: SceneEventParticipant[];
  candidateParticipants: SceneEventParticipant[];
};

export function getSceneEventBeatDirection(
  beat: SceneEventBeat | null,
  participantId: string,
) {
  return beat?.stageDirections?.find((direction) => direction.participantId === participantId);
}

export function normalizeSceneEventStageMotion(value: unknown): SceneEventStageMotion {
  if (
    value === "enter" ||
    value === "exit" ||
    value === "stepIn" ||
    value === "stepBack" ||
    value === "leanIn" ||
    value === "recoil" ||
    value === "bump"
  ) {
    return value;
  }
  return "none";
}

export function getSceneEventParticipantDistance(
  beat: SceneEventBeat | null,
  participant: SceneEventParticipant,
) {
  void beat;
  void participant;
  return "medium";
}

export function getSceneEventParticipantMotion(
  beat: SceneEventBeat | null,
  participant: SceneEventParticipant,
) {
  return normalizeSceneEventStageMotion(
    getSceneEventBeatDirection(beat, participant.id)?.motion,
  );
}

export function getSceneEventParticipantState(
  beat: SceneEventBeat | null,
  participant: SceneEventParticipant,
) {
  const directedState = getSceneEventBeatDirection(beat, participant.id)?.state;
  if (directedState) return directedState;
  if (!beat) return "normal";
  if (beat.kind === "ensemble" || beat.kind === "narration") return "normal";
  if (beat.speakerId === participant.id || beat.actorId === participant.id) return "active";
  if (beat.speakerId || beat.actorId) return "dimmed";
  return "normal";
}

export function getSceneEventBeatSpeakerLabel(
  performance: SceneEventPerformance,
  beat: SceneEventBeat,
) {
  const speakerId = beat.speakerId || beat.actorId;
  if (!speakerId) return beat.kind === "ensemble" ? "同场" : "旁白";
  return performance.participants.find((participant) => participant.id === speakerId)?.name || "角色";
}

export function sceneEventBeatHasSpeakerLabel(
  beat: SceneEventBeat,
  performance?: SceneEventPerformance | null,
) {
  const speakerId = beat.speakerId || beat.actorId;
  if (!speakerId) return false;
  const participant = performance?.participants.find((item) => item.id === speakerId);
  return canSceneEventParticipantSpeak(participant);
}

export function getSceneEventParticipantSlot(
  beat: SceneEventBeat | null,
  participant: SceneEventParticipant,
) {
  return (
    getSceneEventBeatDirection(beat, participant.id)?.slot ||
    participant.stageSlot ||
    "center"
  );
}

export function getSceneEventParticipantVisualLabel(participant: SceneEventParticipant) {
  if (participant.kind === "character") return "人物";
  if (participant.kind === "object") return "物品";
  return "系统";
}

export function canSceneEventParticipantSpeak(participant?: SceneEventParticipant | null) {
  return participant?.kind === "character";
}

export function normalizeSceneEventParticipant(value: unknown): SceneEventParticipant | null {
  const participant = value as Partial<SceneEventParticipant> | null | undefined;
  const id = String(participant?.id || "").trim();
  const name = String(participant?.name || "").trim();
  if (!id || !name) return null;
  const portraitOptions: SceneEventPortraitOption[] | undefined = Array.isArray(participant?.portraitOptions)
    ? participant.portraitOptions
        .reduce<SceneEventPortraitOption[]>((options, option) => {
          const optionId = String(option?.id || "").trim();
          const label = String(option?.label || "").trim();
          if (!optionId || !label) return options;
          options.push({
            id: optionId,
            label,
            mood: option?.mood ? String(option.mood) : undefined,
            image: option?.image ? String(option.image) : undefined,
            cutoutImage: option?.cutoutImage ? String(option.cutoutImage) : undefined,
            note: option?.note ? String(option.note) : undefined,
          });
          return options;
        }, [])
        .slice(0, CHARACTER_PORTRAIT_LIBRARY_MAX_TARGET)
    : undefined;
  return {
    id,
    name,
    kind:
      participant?.kind === "object" || participant?.kind === "system"
        ? participant.kind
        : "character",
    hotspotId: participant?.hotspotId ? String(participant.hotspotId) : undefined,
    characterId: participant?.characterId ? String(participant.characterId) : undefined,
    portraitVariantId: participant?.portraitVariantId ? String(participant.portraitVariantId) : undefined,
    portraitMood: participant?.portraitMood ? String(participant.portraitMood) : undefined,
    portraitOptions,
    visualUrl: participant?.visualUrl ? String(participant.visualUrl) : undefined,
    visualLabel: participant?.visualLabel ? String(participant.visualLabel) : undefined,
    stageSlot:
      participant?.stageSlot === "left" ||
      participant?.stageSlot === "center" ||
      participant?.stageSlot === "right"
        ? participant.stageSlot
        : undefined,
  };
}

export function mergeSceneEventParticipants(
  currentParticipants: SceneEventParticipant[],
  incomingParticipants?: SceneEventParticipant[],
) {
  if (!incomingParticipants?.length) return currentParticipants;
  const seen = new Set(currentParticipants.map((participant) => participant.id));
  const merged = [...currentParticipants];
  incomingParticipants.forEach((participant) => {
    const normalized = normalizeSceneEventParticipant(participant);
    if (!normalized || seen.has(normalized.id)) return;
    seen.add(normalized.id);
    merged.push(normalized);
  });
  return merged;
}

export function getReferencedSceneEventParticipantIds(
  result: DirectedEventTurnResult | null | undefined,
) {
  const ids = new Set<string>();
  (result?.beats || []).forEach((beat) => {
    if (beat?.speakerId) ids.add(beat.speakerId);
    if (beat?.actorId) ids.add(beat.actorId);
    Object.keys(beat?.participantPortraits || {}).forEach((id) => ids.add(id));
    (beat?.stageDirections || []).forEach((direction) => {
      const isActuallyOnStage =
        direction?.state === "active" ||
        direction?.state === "normal" ||
        direction?.focus === true;
      if (direction?.participantId && isActuallyOnStage) ids.add(direction.participantId);
    });
  });
  return ids;
}

export function mergeSceneEventParticipantsForResult(
  currentParticipants: SceneEventParticipant[],
  candidateParticipants: SceneEventParticipant[] | undefined,
  result: DirectedEventTurnResult | null | undefined,
) {
  const referencedIds = getReferencedSceneEventParticipantIds(result);
  const referencedCandidates = (candidateParticipants || []).filter((participant) =>
    referencedIds.has(participant.id),
  );
  const trustedIncomingParticipants = (result?.participants || []).filter((participant) => {
    if (!participant?.id) return false;
    const isAlreadyOnStage = currentParticipants.some((current) => current.id === participant.id);
    return isAlreadyOnStage || referencedIds.has(participant.id);
  });
  return mergeSceneEventParticipants(
    mergeSceneEventParticipants(currentParticipants, referencedCandidates),
    trustedIncomingParticipants,
  );
}

export function getDefaultSceneEventObjectLayout(options: {
  hasVisibleCharacters: boolean;
  visibleCharacterSlots: Set<SceneEventParticipant["stageSlot"]>;
  activeActorSlot: SceneEventParticipant["stageSlot"];
  objectIndex: number;
}): SceneEventObjectLayout {
  if (!options.hasVisibleCharacters) {
    return { x: 50, y: 0, scale: 1 };
  }

  const hasLeft = options.visibleCharacterSlots.has("left");
  const hasRight = options.visibleCharacterSlots.has("right");
  if (hasLeft && hasRight) {
    if (options.activeActorSlot === "right") {
      return { x: 18, y: -34, scale: 0.58 };
    }
    return { x: 82, y: -34, scale: 0.58 };
  }
  if (hasLeft || options.activeActorSlot === "left") {
    return { x: 79, y: -24, scale: 0.72 };
  }
  if (hasRight || options.activeActorSlot === "right") {
    return { x: 21, y: -24, scale: 0.72 };
  }
  return options.objectIndex % 2 === 0
    ? { x: 79, y: -24, scale: 0.72 }
    : { x: 21, y: -24, scale: 0.72 };
}

export function stripSceneEventSpeakerPrefix(text: string) {
  return String(text || "").replace(/^\s*[^：:\n]{1,18}\s*[：:]\s*/, "").trim();
}

export function parseSceneEventScriptLine(
  text: string,
  participants: SceneEventParticipant[],
) {
  const rawText = String(text || "").trim();
  const match = rawText.match(/^\s*([^：:\n]{1,18})\s*[：:]\s*(.+)$/);
  if (!match) {
    return {
      kind: "narration" as SceneEventBeat["kind"],
      text: rawText,
      participant: null as SceneEventParticipant | null,
      isEnsemble: false,
    };
  }

  const label = match[1]?.trim() || "";
  const body = match[2]?.trim() || rawText;
  const labelKey = characterProfileMatchKey(label);
  const isEnsemble =
    ["同场", "合演", "众人", "全员", "场面"].some((key) => label.includes(key)) ||
    labelKey === "ensemble";
  const isNarration =
    ["旁白", "叙述", "镜头", "系统"].some((key) => label.includes(key)) ||
    labelKey === "narration";
  const participant = participants.find((item) => {
    const nameKey = characterProfileMatchKey(item.name);
    const idKey = characterProfileMatchKey(item.id);
    return Boolean(
      labelKey &&
        (nameKey === labelKey ||
          idKey === labelKey ||
          nameKey.includes(labelKey) ||
          labelKey.includes(nameKey)),
    );
  }) || null;

  return {
    kind: isEnsemble
      ? ("ensemble" as const)
      : isNarration
        ? ("narration" as const)
        : participant
          ? canSceneEventParticipantSpeak(participant)
            ? ("speech" as const)
            : ("action" as const)
          : ("narration" as const),
    text: body,
    participant,
    isEnsemble,
  };
}

export function buildSceneEventStageDirections(
  participants: SceneEventParticipant[],
  activeParticipantId?: string,
  options: {
    ensemble?: boolean;
    visibleParticipantIds?: string[];
    distance?: SceneEventStageDistance;
    motion?: SceneEventStageMotion;
  } = {},
): SceneEventBeat["stageDirections"] {
  const visibleIds = new Set(options.visibleParticipantIds || []);
  if (activeParticipantId) visibleIds.add(activeParticipantId);
  const hasExplicitVisibleIds = visibleIds.size > 0;

  return participants.map((participant) => {
    const visible =
      options.ensemble ||
      !hasExplicitVisibleIds ||
      visibleIds.has(participant.id);
    return {
      participantId: participant.id,
      state: !visible
        ? ("hidden" as const)
        : options.ensemble || !activeParticipantId
          ? ("normal" as const)
          : participant.id === activeParticipantId
            ? ("active" as const)
            : ("dimmed" as const),
      slot: participant.stageSlot,
      distance: "medium",
      motion:
        visible && activeParticipantId && participant.id === activeParticipantId
          ? options.motion || "none"
          : "none",
      focus: Boolean(activeParticipantId && participant.id === activeParticipantId),
    };
  });
}

export function getSceneEventVisibleParticipantIds(beat: SceneEventBeat | null | undefined) {
  return (beat?.stageDirections || [])
    .filter((direction) => direction.state !== "hidden" && direction.state !== "exited")
    .map((direction) => direction.participantId)
    .filter(Boolean);
}

export function buildSceneEventBeatFromScriptLine(
  text: string,
  index: number,
  participants: SceneEventParticipant[],
  currentVisibleParticipantIds: string[] = [],
): SceneEventBeat | null {
  const parsed = parseSceneEventScriptLine(text, participants);
  if (!parsed.text) return null;
  const nextVisibleParticipantIds =
    parsed.isEnsemble
      ? participants.map((participant) => participant.id)
      : !parsed.participant
        ? currentVisibleParticipantIds.length
          ? currentVisibleParticipantIds
          : participants[0]?.id
            ? [participants[0].id]
            : []
      : Array.from(new Set([...currentVisibleParticipantIds, parsed.participant.id]));
  const activeParticipantId = parsed.participant?.id;
  const inferredPortraitMood = inferPortraitMoodFromText(parsed.text);
  const activeMotion =
    /撞|扑|突然/.test(parsed.text)
      ? ("bump" as const)
      : /后退|退开/.test(parsed.text)
        ? ("stepBack" as const)
        : /靠近|贴近|低声/.test(parsed.text)
          ? ("leanIn" as const)
          : ("none" as const);

    return {
      id: createSceneEventBeatId(`scene_event_script_${index}`),
      kind: parsed.kind,
      speakerId:
        parsed.kind === "speech" && canSceneEventParticipantSpeak(parsed.participant)
          ? activeParticipantId
          : undefined,
      actorId: parsed.kind === "action" ? activeParticipantId : undefined,
      text: parsed.text,
      portraitMood: inferredPortraitMood,
      stageDirections: buildSceneEventStageDirections(participants, activeParticipantId, {
        ensemble: parsed.isEnsemble,
        visibleParticipantIds: nextVisibleParticipantIds,
        motion: activeMotion,
      })?.map((direction) => ({
        ...direction,
        portraitMood:
          direction.participantId === activeParticipantId
            ? inferredPortraitMood
            : direction.portraitMood,
      })),
    };
}

export function buildSceneEventBeatsFromScriptLines(
  lines: string[],
  participants: SceneEventParticipant[],
) {
  const beats: SceneEventBeat[] = [];
  const visibleParticipantIds = new Set<string>();
  lines.forEach((line, index) => {
    const parsed = parseSceneEventScriptLine(line, participants);
    if (parsed.participant) visibleParticipantIds.add(parsed.participant.id);
    const beat = buildSceneEventBeatFromScriptLine(
      line,
      index,
      participants,
      Array.from(visibleParticipantIds),
    );
    if (beat) beats.push(beat);
  });
  return beats;
}

export function createSceneEventBeatId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
