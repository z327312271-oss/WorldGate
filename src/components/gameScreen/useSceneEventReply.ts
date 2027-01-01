import { normalizeAutoOptions } from "../../../shared/autoOptions";
import type { ReplyDraft } from "./replyDraft";
import type { SceneEventGeneratingMode } from "./useSceneEventReplyState";
import {
  composePlayerMessageWithHeadpats,
  formatHeadpatActionNote,
  type PendingHeadpatEntry,
} from "./headpatContext";
import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { GROUP_ADDRESSEE_ID } from "../../../shared/dialogueLength";
import { trimDialogueHistoryByRounds } from "../../../shared/dialogueHistory";
import { formatDepartureNotice } from "../../lib/departureNotice";
import { playUiSound } from "../../lib/uiFeedback";
import { buildSceneEventPlayerHistoryText, buildSelectedInventoryNarration } from "./uiPresentation";
import type {
  SceneHotspot,
  SceneEventBeat,
  SceneEventParticipant,
  SceneEventPerformance,
  DirectedEventTurnResult,
  DialogueTurn,
  ActiveDirectedEvent,
  DialogueActionIntent,
  DialogueFollowDecision,
  StageValidatedMove,
  StorytellerTriggerPlan,
} from "../../types/game";
import {
  formatFollowDecisionNoticeText,
  formatMoodChangeNoticeText,
  formatSceneLeaveNoticeText,
  formatWorkDecisionNoticeText,
} from "../../../shared/eraConsequences";
import {
  parseLiveStreamCompletedBeats,
  reconcileLiveStreamBeatsWithFinal,
  type LiveStreamPendingTail,
} from "../../lib/multiCharacterDialogue";
import { GameScreenProps } from "./GameScreen.types";
import { mergeSceneEventParticipantsForResult, buildSceneEventBeatsFromScriptLines } from "./sceneEventHelpers";

type SceneEventSubmitOverride = {
  text?: string;
  performance?: SceneEventPerformance;
  selectedParticipantId?: string | null;
  followIntent?: DialogueActionIntent;
  stageHarnessMode?: "proactive_encounter" | "arrival_continuation" | "player_turn";
  storytellerPlan?: StorytellerTriggerPlan | null;
  arrivalContext?: {
    fromSceneTitle: string;
    routeTitles: string[];
    companionNames: string[];
    newlyMetLocalNames: string[];
  } | null;
  scenePhotos?: [string, string];
  onDelivered?: () => void;
  headpatKey?: string;
  _forceRetry?: boolean;
};

type LastSubmissionSnapshot = {
  hotspot: SceneHotspot;
  override: Omit<SceneEventSubmitOverride, "performance" | "_forceRetry">;
  basePerformance: SceneEventPerformance;
};

type Inputs = Pick<GameScreenProps, "worldState" | "updateHotspot" | "currentScene" | "resolveSceneEventTurn" | "updateWorldExtensions" | "activeScenario"> & {
  draftPhotos?: [string, string];
  inviting?: boolean;
  sceneEventPerformance: SceneEventPerformance | null;
  sceneEventGenerating: boolean;
  sceneEventInput: ReplyDraft;
  buildSceneEventDirectedEvent: (performance: SceneEventPerformance, hotspot: SceneHotspot) => ActiveDirectedEvent;
  selectedInventoryByHotspot: Record<string, string[]>;
  selectedInventoryQuantityByHotspot: Record<string, Record<string, number>>;
  sceneEventSelectedParticipantId: string | null;
  buildSceneEventPlayerBeat: (performance: SceneEventPerformance, text: string, selectedParticipantId?: string) => SceneEventBeat;
  persistSceneEventParticipantPortraitStates: (participants: SceneEventParticipant[], beats: SceneEventBeat[]) => SceneEventParticipant[];
  setSceneEventInput: Dispatch<SetStateAction<string>>;
  setSceneEventError: Dispatch<SetStateAction<string | null>>;
  setSceneEventGenerating: Dispatch<SetStateAction<boolean>>;
  setSceneEventGeneratingMode?: Dispatch<SetStateAction<SceneEventGeneratingMode>>;
  setSceneEventGeneratingSpeakerName?: Dispatch<SetStateAction<string | null>>;
  setSceneEventStreamingText?: Dispatch<SetStateAction<string>>;
  setSceneEventPerformance: Dispatch<SetStateAction<SceneEventPerformance | null>>;
  setSceneEventBeatIndex: Dispatch<SetStateAction<number>>;
  setSceneEventRevealedTextLength: Dispatch<SetStateAction<number>>;
  sceneEventBeatIndexRef: MutableRefObject<number>;
  sceneEventRevealedTextLengthRef: MutableRefObject<number>;
  revealAllOnStreamFinishRef: MutableRefObject<boolean>;
  liveTimePassLabel?: string;
  onLiveStreamProgress?: (info: {
    mountedBeatCount: number;
    hasPendingTailText: boolean;
    pendingTail?: LiveStreamPendingTail | null;
    lastDeltaAt: number;
  }) => void;
  autoPacePlainDialogue?: boolean;
  onRetryStarted?: () => void;
  normalizeSceneEventAiBeats: (performance: SceneEventPerformance, hotspot: SceneHotspot, result: DirectedEventTurnResult, preferredParticipantId?: string) => SceneEventBeat[];
  buildSceneEventAiBeat: (performance: SceneEventPerformance, hotspot: SceneHotspot, result: DirectedEventTurnResult, preferredParticipantId?: string) => SceneEventBeat;
  justArrivedCharacterIds?: string[];
  onConsumeArrivedCharacters?: () => void;
  onClearCarriedInventory?: (hotspotId: string) => void;
  onApplyFollowDecisions?: (
    decisions: DialogueFollowDecision[],
    options?: { departingSleepCharacterIds?: Set<string> },
  ) => DialogueFollowDecision[];
  onStageCharactersDeparted?: (departedCharacterIds: string[], remainingParticipants: SceneEventParticipant[]) => void;
  onStageMoveRequested?: (move: StageValidatedMove) => void;
  consumePendingHeadpats?: (participants: SceneEventParticipant[], onlyKey?: string) => PendingHeadpatEntry[];
  restorePendingHeadpats?: (entries: PendingHeadpatEntry[]) => void;
};

export function useSceneEventReply({ draftPhotos, inviting, sceneEventPerformance, sceneEventGenerating, sceneEventInput, buildSceneEventDirectedEvent, selectedInventoryByHotspot, selectedInventoryQuantityByHotspot, sceneEventSelectedParticipantId, worldState, buildSceneEventPlayerBeat, persistSceneEventParticipantPortraitStates, setSceneEventInput, setSceneEventError, setSceneEventGenerating, setSceneEventGeneratingMode, setSceneEventGeneratingSpeakerName, setSceneEventStreamingText, setSceneEventPerformance, updateHotspot, currentScene, setSceneEventBeatIndex, setSceneEventRevealedTextLength, sceneEventBeatIndexRef, sceneEventRevealedTextLengthRef, revealAllOnStreamFinishRef, liveTimePassLabel, onLiveStreamProgress, autoPacePlainDialogue, onRetryStarted, resolveSceneEventTurn, normalizeSceneEventAiBeats, buildSceneEventAiBeat, updateWorldExtensions, activeScenario, justArrivedCharacterIds, onConsumeArrivedCharacters, onClearCarriedInventory, onApplyFollowDecisions, onStageCharactersDeparted, onStageMoveRequested, consumePendingHeadpats, restorePendingHeadpats }: Inputs) {
  const inFlightSubmitRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeRequestTokenRef = useRef(0);
  const lastSubmissionRef = useRef<LastSubmissionSnapshot | null>(null);
  const activeTurnCleanupRef = useRef<{
    performanceId: string;
    baseBeats: SceneEventBeat[];
    baseHistory: DialogueTurn[];
    restoreText?: string;
    consumedHeadpats?: PendingHeadpatEntry[];
  } | null>(null);
  const [canRetrySceneEventReply, setCanRetrySceneEventReply] = useState(false);

  useEffect(() => {
    if (lastSubmissionRef.current?.basePerformance.id !== sceneEventPerformance?.id) {
      lastSubmissionRef.current = null;
      setCanRetrySceneEventReply(false);
    }
  }, [sceneEventPerformance?.id]);

  const rollbackActiveTurn = () => {
    const cleanup = activeTurnCleanupRef.current;
    activeTurnCleanupRef.current = null;
    if (!cleanup) return;
    setSceneEventPerformance((current) =>
      current && current.id === cleanup.performanceId
        ? {
            ...current,
            beats: cleanup.baseBeats,
            dialogueHistory: cleanup.baseHistory,
          }
        : current,
    );
    setSceneEventBeatIndex((index) =>
      Math.max(0, Math.min(index, Math.max(0, cleanup.baseBeats.length - 1))),
    );
    if (cleanup.restoreText) {
      const textToRestore = cleanup.restoreText;
      setSceneEventInput((current) => (current.trim() ? current : textToRestore));
    }
    if (cleanup.consumedHeadpats?.length) {
      restorePendingHeadpats?.(cleanup.consumedHeadpats);
    }
  };

  const abortSceneEventReply = () => {
    activeRequestTokenRef.current += 1;
    const active = abortControllerRef.current;
    if (active) {
      abortControllerRef.current = null;
      active.abort();
    }
    inFlightSubmitRef.current = false;
    rollbackActiveTurn();
    setSceneEventStreamingText?.("");
    onLiveStreamProgress?.({ mountedBeatCount: 0, hasPendingTailText: false, lastDeltaAt: 0 });
    setSceneEventGenerating(false);
  };

  const submitSceneEventReply = async (
    hotspot: SceneHotspot,
    override?: SceneEventSubmitOverride,
  ) => {
    const performance = override?.performance ?? sceneEventPerformance;
    if (!performance || performance.settled) return;
    if (!override?._forceRetry && (inFlightSubmitRef.current || sceneEventGenerating)) return;
    const isAutonomousCue =
      override?.stageHarnessMode === "proactive_encounter" ||
      override?.stageHarnessMode === "arrival_continuation";
    const rawInputText = isAutonomousCue
      ? (override?.text ?? "").trim()
      : (override?.text ?? sceneEventInput.read()).trim();

    const baseBeats = performance.beats;
    const baseHistory = performance.dialogueHistory || [];
    const latestExistingBeat = baseBeats[baseBeats.length - 1];
    const previouslyExitedParticipantIds = new Set(
      (latestExistingBeat?.stageDirections || [])
        .filter((direction) => direction.state === "exited")
        .map((direction) => direction.participantId)
        .filter(Boolean),
    );
    const activeParticipantsForTurn = performance.participants.filter(
      (participant) => !previouslyExitedParticipantIds.has(participant.id),
    );
    const participantsForHeadpatMatch = activeParticipantsForTurn.length
      ? activeParticipantsForTurn
      : performance.participants;
    const headpatKey = override?.headpatKey;
    const targets = headpatKey
      ? activeParticipantsForTurn.filter(p => p.kind === "character" && p.id === override.selectedParticipantId)
      : participantsForHeadpatMatch;
    if (headpatKey && (!targets.length || performance.source !== "dialogue")) return;
    const consumedHeadpats = consumePendingHeadpats?.(targets, headpatKey) ?? [];
    if (headpatKey && !consumedHeadpats.length) {
      lastSubmissionRef.current = null;
      setCanRetrySceneEventReply(false);
      setSceneEventError(null);
      return;
    }
    const headpatNoticeText = formatHeadpatActionNote(consumedHeadpats);
    const text = isAutonomousCue
      ? rawInputText
      : composePlayerMessageWithHeadpats(rawInputText, consumedHeadpats);

    if (!text && !isAutonomousCue) {
      playUiSound("error");
      return;
    }

    const event = buildSceneEventDirectedEvent(performance, hotspot);
    const selectedInventoryItemIds = headpatKey ? [] : selectedInventoryByHotspot[hotspot.id] || [];
    const selectedQuantities = selectedInventoryQuantityByHotspot[hotspot.id] || {};
    const requestedParticipantId =
      override?.selectedParticipantId !== undefined
        ? override.selectedParticipantId
        : sceneEventSelectedParticipantId;
    const isGroupAddressee =
      requestedParticipantId === GROUP_ADDRESSEE_ID &&
      performance.participants.filter((participant) => participant.kind === "character").length > 1;
    const selectedParticipantId = isGroupAddressee
      ? GROUP_ADDRESSEE_ID
      : requestedParticipantId &&
          performance.participants.some((participant) => participant.id === requestedParticipantId)
        ? requestedParticipantId
        : undefined;
    const singleTargetParticipantId = isGroupAddressee ? undefined : selectedParticipantId;
    const selectedParticipant = singleTargetParticipantId
      ? performance.participants.find((participant) => participant.id === singleTargetParticipantId) || null
      : null;
    const selectedInventoryNamesForHistory = buildSelectedInventoryNarration({
      worldState,
      itemIds: selectedInventoryItemIds,
      quantities: selectedQuantities,
    });
    const playerHistoryText = buildSceneEventPlayerHistoryText({
      text,
      selectedParticipant,
      selectedInventoryNames: selectedInventoryNamesForHistory,
    });
    const playerBeat = !isAutonomousCue && text
      ? buildSceneEventPlayerBeat(performance, text, singleTargetParticipantId)
      : null;
    const autonomousHeadpatBeat: SceneEventBeat | null =
      isAutonomousCue && headpatNoticeText
        ? {
            id: `scene_event_headpat_${Date.now()}`,
            kind: "narration",
            text: headpatNoticeText,
          }
        : null;
    const leadingTurnBeat = playerBeat || autonomousHeadpatBeat;
    const playerTurn: DialogueTurn | null = playerBeat
      ? {
          id: playerBeat.id,
          role: "player",
          text,
          displayText: text,
          createdAt: Date.now(),
        }
      : autonomousHeadpatBeat
        ? {
            id: autonomousHeadpatBeat.id,
            role: "narration",
            text: headpatNoticeText,
            createdAt: Date.now(),
          }
        : null;
    const historyForRequest = playerTurn
      ? trimDialogueHistoryByRounds([...(performance.dialogueHistory || []), playerTurn])
      : trimDialogueHistoryByRounds(performance.dialogueHistory || []);

    if (hotspot.recordingPerformance?.lines?.length && playerBeat) {
      const portraitVariantIds = hotspot.recordingPerformance.portraitVariantIds || [];
      const scriptedBeats = buildSceneEventBeatsFromScriptLines(
        hotspot.recordingPerformance.lines,
        performance.participants,
      ).map((beat, index) => {
        const participantId = beat.speakerId || beat.actorId;
        const portraitVariantId =
          portraitVariantIds[index] || portraitVariantIds[portraitVariantIds.length - 1];
        if (!participantId || !portraitVariantId) return beat;
        return {
          ...beat,
          portraitVariantId,
          stageDirections: beat.stageDirections?.map((direction) =>
            direction.participantId === participantId
              ? { ...direction, portraitVariantId }
              : direction,
          ),
        };
      });
      const finalParticipants = persistSceneEventParticipantPortraitStates(
        performance.participants,
        scriptedBeats,
      );
      const responseCreatedAt = Date.now();
      const scriptedReplyId = `scripted_${responseCreatedAt}`;
      const scriptedTurns: DialogueTurn[] = scriptedBeats.map((beat, index) => {
        const speaker =
          beat.kind === "narration"
            ? undefined
            : finalParticipants.find(
                (participant) => participant.id === beat.speakerId || participant.id === beat.actorId,
              );
        return {
          id: beat.id,
          role: beat.kind === "speech" && speaker?.kind === "character" ? "character" : "narration",
          text: beat.text,
          replyId: scriptedReplyId,
          speakerId: speaker?.characterId || speaker?.id,
          speakerName: speaker?.name,
          portraitVariantId: beat.portraitVariantId,
          portraitMood: beat.portraitMood,
          createdAt: responseCreatedAt + index,
        };
      });
      const nextHistory = trimDialogueHistoryByRounds([...historyForRequest, ...scriptedTurns]);

      playUiSound("confirm");
      setSceneEventInput("");
      setSceneEventError(null);
      setSceneEventGenerating(false);
      setSceneEventPerformance((current) =>
        current && current.id === performance.id
          ? {
              ...current,
              participants: finalParticipants,
              beats: [...current.beats, playerBeat, ...scriptedBeats],
              dialogueHistory: nextHistory,
              turnCount: 1,
              settled: true,
            }
          : current,
      );
      updateHotspot(currentScene.id, hotspot.id, {
        dialogueHistory: nextHistory,
        dialogueParticipantIds: finalParticipants
          .map((participant) => participant.characterId)
          .filter((id): id is string => Boolean(id)),
        dialogueParticipantNames: finalParticipants
          .filter((participant) => participant.kind === "character")
          .map((participant) => participant.name),
        dialogueUpdatedAt: Date.now(),
      });
      setSceneEventBeatIndex(scriptedBeats.length ? performance.beats.length + 1 : performance.beats.length);
      setSceneEventRevealedTextLength(0);
      return;
    }

    const selectedInventorySelections = selectedInventoryItemIds.map((id) => ({
      id,
      quantity: Math.max(1, Math.floor(Number(selectedQuantities[id]) || 1)),
    }));

    const requestToken = ++activeRequestTokenRef.current;
    const baseBeatOffset = leadingTurnBeat ? baseBeats.length + 1 : baseBeats.length;

    lastSubmissionRef.current = {
      hotspot,
      override: {
        headpatKey,
        text: rawInputText,
        selectedParticipantId,
        scenePhotos: override?.scenePhotos,
        onDelivered: override?.onDelivered,
        followIntent: override?.followIntent,
        stageHarnessMode: override?.stageHarnessMode,
        storytellerPlan: override?.storytellerPlan,
        arrivalContext: override?.arrivalContext,
      },
      basePerformance: performance,
    };
    setCanRetrySceneEventReply(true);
    activeTurnCleanupRef.current = {
      performanceId: performance.id,
      baseBeats,
      baseHistory,
      restoreText: !isAutonomousCue && rawInputText ? rawInputText : undefined,
      consumedHeadpats: consumedHeadpats.length ? consumedHeadpats : undefined,
    };

    inFlightSubmitRef.current = true;
    revealAllOnStreamFinishRef.current = false;
    if (!isAutonomousCue && !headpatKey) {
      if (!override?._forceRetry) {
        playUiSound("confirm");
      }
      setSceneEventInput((current) =>
        !override?._forceRetry || current.trim() === rawInputText ? "" : current,
      );
    }
    setSceneEventError(null);
    setSceneEventStreamingText?.("");
    onLiveStreamProgress?.({ mountedBeatCount: 0, hasPendingTailText: false, lastDeltaAt: 0 });
    setSceneEventGeneratingMode?.(isAutonomousCue ? "proactive" : "reply");
    setSceneEventGeneratingSpeakerName?.(
      isAutonomousCue
        ? override?.storytellerPlan?.leadActorName || selectedParticipant?.name || null
        : null,
    );
    setSceneEventGenerating(true);
    if (leadingTurnBeat) {
      setSceneEventRevealedTextLength(leadingTurnBeat.text.length);
      setSceneEventPerformance((current) =>
        current && current.id === performance.id
          ? {
              ...current,
              suggestedActions: undefined,
              beats: [...baseBeats, leadingTurnBeat],
              dialogueHistory: historyForRequest,
            }
          : current,
      );
      setSceneEventBeatIndex(baseBeats.length);
    } else {
      setSceneEventPerformance((current) =>
        current && current.id === performance.id
          ? {
              ...current,
              beats: baseBeats,
              dialogueHistory: baseHistory,
              suggestedActions: undefined,
            }
          : current,
      );
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let liveBeatIds: string[] = [];
    const preRevealedLiveIndices = new Set<number>();
    const liveTurnPrefix = `live_stream_${Date.now()}_${requestToken}`;

    try {

    const liveWorldEvent = performance.liveEventId && performance.liveEventTitle && !performance.eventResolvedSummary
      ? {
          id: performance.liveEventId,
          eventTitle: performance.liveEventTitle,
          hookSummary: performance.liveEventHookSummary,
          goalHint: performance.liveEventGoalHint,
        }
      : undefined;

    const arrivedForTurn = Array.isArray(justArrivedCharacterIds) && justArrivedCharacterIds.length
      ? [...justArrivedCharacterIds]
      : undefined;
    if (arrivedForTurn?.length) {
      onConsumeArrivedCharacters?.();
    }

    const playerTextForModel = isAutonomousCue
      ? [headpatNoticeText, rawInputText].filter(Boolean).join("\n")
      : text;
    const result = await resolveSceneEventTurn({
      event,
      hotspot,
      playerText: playerTextForModel,
      headpatReply: Boolean(headpatKey),
      scenePhotos: override?.scenePhotos,
      participants: participantsForHeadpatMatch,
      candidateParticipants: performance.candidateParticipants || [],
      dialogueHistory: baseHistory,
      selectedParticipantId,
      selectedInventoryItemIds,
      selectedInventorySelections,
      liveWorldEvent,
      justArrivedCharacterIds: arrivedForTurn,
      followIntent: override?.followIntent,
      stageHarnessMode: override?.stageHarnessMode,
      storytellerPlan: override?.storytellerPlan,
      arrivalContext: override?.arrivalContext,
      signal: controller.signal,
      onStreamDelta: (accumulated) => {
        if (activeRequestTokenRef.current !== requestToken || controller.signal.aborted) return;
        setSceneEventStreamingText?.(accumulated);
        const parsedLive = parseLiveStreamCompletedBeats({
          rawText: accumulated,
          participants: performance.participants,
          defaultParticipantId: singleTargetParticipantId,
          turnIdPrefix: liveTurnPrefix,
          timePassLabel: headpatKey ? undefined : liveTimePassLabel,
          previouslyExitedParticipantIds,
        });
        const atLiveEdge =
          liveBeatIds.length === 0 ||
          (Boolean(autoPacePlainDialogue || revealAllOnStreamFinishRef.current) &&
            sceneEventBeatIndexRef.current >= baseBeatOffset + liveBeatIds.length - 1);
        if (parsedLive.pendingTail && atLiveEdge) {
          preRevealedLiveIndices.add(parsedLive.beats.length);
        }
        onLiveStreamProgress?.({
          mountedBeatCount: parsedLive.beats.length,
          hasPendingTailText: parsedLive.hasPendingTailText,
          pendingTail: parsedLive.pendingTail ?? null,
          lastDeltaAt: Date.now(),
        });
        if (parsedLive.beats.length > liveBeatIds.length) {
          const prevCount = liveBeatIds.length;
          const wasEmpty = prevCount === 0;
          liveBeatIds = parsedLive.beats.map((b) => b.id);
          const revealAllNow = revealAllOnStreamFinishRef.current;
          const mountedLiveBeats = parsedLive.beats.map((b, idx) =>
            revealAllNow || preRevealedLiveIndices.has(idx) ? { ...b, preRevealed: true } : b,
          );
          setSceneEventPerformance((current) => {
            if (!current || current.id !== performance.id) return current;
            const prefixBeats = current.beats.slice(0, baseBeatOffset);
            return {
              ...current,
              proactiveOpening: current.proactiveOpening || override?.stageHarnessMode === "proactive_encounter",
              beats: [...prefixBeats, ...mountedLiveBeats],
            };
          });
          if (wasEmpty) {
            if (revealAllNow) {
              const lastLive = mountedLiveBeats[mountedLiveBeats.length - 1];
              setSceneEventBeatIndex(baseBeatOffset + mountedLiveBeats.length - 1);
              setSceneEventRevealedTextLength(lastLive.text.length);
            } else if (preRevealedLiveIndices.has(0)) {
              setSceneEventBeatIndex(baseBeatOffset);
              setSceneEventRevealedTextLength(mountedLiveBeats[0].text.length);
            } else {
              setSceneEventBeatIndex(baseBeatOffset);
              setSceneEventRevealedTextLength(0);
            }
          } else if (revealAllNow) {
            const lastLive = mountedLiveBeats[mountedLiveBeats.length - 1];
            setSceneEventBeatIndex(baseBeatOffset + mountedLiveBeats.length - 1);
            setSceneEventRevealedTextLength(lastLive.text.length);
          } else if (
            autoPacePlainDialogue &&
            preRevealedLiveIndices.has(prevCount) &&
            sceneEventBeatIndexRef.current >= baseBeatOffset + prevCount - 1
          ) {
            setSceneEventBeatIndex(baseBeatOffset + prevCount);
            setSceneEventRevealedTextLength(mountedLiveBeats[prevCount].text.length);
          }
        }
      },
    });

    if (activeRequestTokenRef.current !== requestToken) {
      return;
    }

    if (controller.signal.aborted) {
      rollbackActiveTurn();
      setSceneEventStreamingText?.("");
      onLiveStreamProgress?.({ mountedBeatCount: 0, hasPendingTailText: false, lastDeltaAt: 0 });
      setSceneEventGenerating(false);
      return;
    }

    if (!result) {
      rollbackActiveTurn();
      setSceneEventStreamingText?.("");
      onLiveStreamProgress?.({ mountedBeatCount: 0, hasPendingTailText: false, lastDeltaAt: 0 });
      setSceneEventGenerating(false);
      setSceneEventError(
        isAutonomousCue
          ? "现场开场生成失败，可以点右侧重试，或直接在下方输入框搭话。"
          : headpatKey ? "摸头回应生成失败，次数已保留，可以重试。"
          : "回复生成失败，刚才输入的内容已保留，可以直接重试。",
      );
      return;
    }

    const resultParticipants = mergeSceneEventParticipantsForResult(
      performance.participants,
      performance.candidateParticipants,
      result,
    );
    const resultPerformance = {
      ...performance,
      participants: resultParticipants,
    };
    const normalizedRawAiBeats = normalizeSceneEventAiBeats(
      resultPerformance,
      hotspot,
      result,
      singleTargetParticipantId,
    );
    const enforceExitedDirections = (
      directions: SceneEventBeat["stageDirections"],
      exitedIds: Set<string>,
    ): SceneEventBeat["stageDirections"] => {
      if (!exitedIds.size) return directions;
      const list = Array.isArray(directions) ? directions : [];
      const byId = new Map(list.map((d) => [d.participantId, d]));
      return resultParticipants.map((participant) => {
        const existing = byId.get(participant.id);
        if (exitedIds.has(participant.id)) {
          return {
            participantId: participant.id,
            state: "exited" as const,
            slot: existing?.slot || participant.stageSlot,
            distance: existing?.distance || "medium",
            motion: "none" as const,
            focus: false,
            portraitVariantId: existing?.portraitVariantId,
            portraitMood: existing?.portraitMood,
          };
        }
        return (
          existing || {
            participantId: participant.id,
            state: participant.kind === "character" ? ("normal" as const) : ("hidden" as const),
            slot: participant.stageSlot,
            distance: "medium" as const,
            motion: "none" as const,
            focus: false,
          }
        );
      });
    };
    const rawAiBeats = previouslyExitedParticipantIds.size
      ? normalizedRawAiBeats.map((beat) => ({
          ...beat,
          stageDirections: enforceExitedDirections(beat.stageDirections, previouslyExitedParticipantIds),
        }))
      : normalizedRawAiBeats;
    const timeTransition = result.timeTransition;
    const eraSceneLeaves = result.eraConsequences?.sceneLeaves || [];
    const stageDepartures = result.validatedStageDepartures || [];
    const departedCharIdSet = new Set(
      [
        ...(timeTransition?.departures || []).map((dep) => dep.characterId),
        ...eraSceneLeaves.map((sl) => sl.characterId || ""),
        ...stageDepartures.map((sd) => sd.characterId),
      ].filter(Boolean),
    );
    const departedCharNameSet = new Set(
      [
        ...(timeTransition?.departures || []).map((dep) => dep.characterName),
        ...eraSceneLeaves.map((sl) => sl.characterName),
        ...stageDepartures.map((sd) => sd.characterName),
      ].filter(Boolean),
    );
    const isDepartedParticipant = (participant: SceneEventParticipant) =>
      Boolean(
        previouslyExitedParticipantIds.has(participant.id) ||
          (participant.characterId && departedCharIdSet.has(participant.characterId)) ||
          departedCharNameSet.has(participant.name),
      );
    const eraWalkedOffCharIdSet = new Set(
      [
        ...eraSceneLeaves.map((sl) => sl.characterId || ""),
        ...stageDepartures.map((sd) => sd.characterId),
      ].filter(Boolean),
    );
    const eraWalkedOffCharNameSet = new Set(
      [
        ...eraSceneLeaves.map((sl) => sl.characterName),
        ...stageDepartures.map((sd) => sd.characterName),
      ].filter(Boolean),
    );
    const eraWalkedOffParticipantIds = new Set<string>(previouslyExitedParticipantIds);
    const allExitedAfterTurnIds = new Set<string>(previouslyExitedParticipantIds);
    for (const participant of resultParticipants) {
      if (
        (participant.characterId && eraWalkedOffCharIdSet.has(participant.characterId)) ||
        eraWalkedOffCharNameSet.has(participant.name)
      ) {
        eraWalkedOffParticipantIds.add(participant.id);
      }
      if (isDepartedParticipant(participant)) {
        allExitedAfterTurnIds.add(participant.id);
      }
    }

    const extraTransitionBeats: SceneEventBeat[] = [];
    if (timeTransition) {
      const dividerText = `+${timeTransition.deltaMinutes}分钟 · ${timeTransition.toClockLabel}`;
      const hasEmbeddedTimePass = rawAiBeats.some((beat) => Boolean(beat.timeDividerLabel));
      // eraNoticeBeats（包含拂袖离场提示）排在 extraTransitionBeats 之前，
      // 因此时间分割线与后续旁观者提示必须继续保持已拂袖离场角色的 exited 状态，绝不回滚为 normal。
      const baseLastDirections = enforceExitedDirections(
        rawAiBeats[rawAiBeats.length - 1]?.stageDirections,
        eraWalkedOffParticipantIds,
      );
      const postDepartureDirections = resultParticipants.map((participant) => {
        const exitedNow = allExitedAfterTurnIds.has(participant.id);
        const newlyExited = exitedNow && !previouslyExitedParticipantIds.has(participant.id);
        return {
          participantId: participant.id,
          state: exitedNow
            ? ("exited" as const)
            : participant.kind === "character"
              ? ("normal" as const)
              : ("hidden" as const),
          slot: participant.stageSlot,
          distance: "medium" as const,
          motion: newlyExited ? ("exit" as const) : ("none" as const),
          focus: false,
        };
      });
      const finalBystanderDirections =
        timeTransition.departures.length > 0 ||
        eraSceneLeaves.length > 0 ||
        previouslyExitedParticipantIds.size > 0
          ? postDepartureDirections
          : baseLastDirections;
      if (!hasEmbeddedTimePass) {
        extraTransitionBeats.push({
          id: `scene_event_time_pass_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: "narration",
          text: dividerText,
          timeDividerLabel: dividerText,
          stageDirections: baseLastDirections,
          preRevealed: true,
        });
      }
      for (const dep of timeTransition.departures) {
        const lineText = formatDepartureNotice(dep);
        extraTransitionBeats.push({
          id: `scene_event_move_dep_${dep.characterId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: "narration",
          text: lineText,
          movementNotice: {
            characterId: dep.characterId,
            characterName: dep.characterName,
            direction: "departed",
            fromSceneName: currentScene.title,
            toSceneName: dep.destinationName,
            destinationSceneId: dep.destinationSceneId,
            destinationName: dep.destinationName,
            reason: dep.reason,
            canTagAlong: dep.canTagAlong,
          },
          stageDirections: postDepartureDirections,
          preRevealed: true,
        });
      }
      for (const notice of timeTransition.bystanderNotices) {
        const lineText =
          notice.direction === "arrived"
            ? `${notice.characterName}来到了【${notice.toSceneName || currentScene.title}】`
            : `${notice.characterName}从【${notice.fromSceneName || currentScene.title}】往【${notice.toSceneName || notice.destinationName || "别处"}】移动了`;
        extraTransitionBeats.push({
          id: `scene_event_move_bys_${notice.characterId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: "narration",
          text: lineText,
          movementNotice: notice,
          stageDirections: finalBystanderDirections,
          preRevealed: true,
        });
      }
    }

    const departingSleepCharacterIds = new Set(
      (timeTransition?.departures || [])
        .filter((dep) => dep.reason === "sleep")
        .map((dep) => dep.characterId)
        .filter(Boolean),
    );
    const walkedOffCharacterIds = new Set(
      eraSceneLeaves.map((sl) => sl.characterId).filter((id): id is string => Boolean(id)),
    );
    const blockedAcceptCharIds = new Set([...departingSleepCharacterIds, ...walkedOffCharacterIds]);
    const appliedFollowDecisions =
      Array.isArray(result.followDecisions) && result.followDecisions.length > 0 && onApplyFollowDecisions
        ? onApplyFollowDecisions(result.followDecisions, {
            departingSleepCharacterIds: blockedAcceptCharIds,
          })
        : [];
    const postEraStageDirections =
      eraSceneLeaves.length > 0 || previouslyExitedParticipantIds.size > 0
        ? resultParticipants.map((participant) => {
            const exitedNow = allExitedAfterTurnIds.has(participant.id);
            const newlyExited = exitedNow && !previouslyExitedParticipantIds.has(participant.id);
            return {
              participantId: participant.id,
              state: exitedNow
                ? ("exited" as const)
                : participant.kind === "character"
                  ? ("normal" as const)
                  : ("hidden" as const),
              slot: participant.stageSlot,
              distance: "medium" as const,
              motion: newlyExited ? ("exit" as const) : ("none" as const),
              focus: false,
            };
          })
        : enforceExitedDirections(
            rawAiBeats[rawAiBeats.length - 1]?.stageDirections,
            previouslyExitedParticipantIds,
          );
    const eraNoticeBeats: SceneEventBeat[] = [];
    for (const [idx, decision] of appliedFollowDecisions.entries()) {
      eraNoticeBeats.push({
        id: `scene_event_follow_${decision.action}_${Date.now()}_${idx}`,
        kind: "narration",
        text: formatFollowDecisionNoticeText(decision),
        followNotice: decision,
        stageDirections: postEraStageDirections,
        preRevealed: true,
      });
    }
    for (const [idx, wd] of (result.eraConsequences?.workDecisions || []).entries()) {
      eraNoticeBeats.push({
        id: `scene_event_work_${wd.action}_${Date.now()}_${idx}`,
        kind: "narration",
        text: formatWorkDecisionNoticeText(wd),
        workNotice: wd,
        stageDirections: postEraStageDirections,
        preRevealed: true,
      });
    }
    for (const [idx, mc] of (result.eraConsequences?.moodChanges || []).entries()) {
      eraNoticeBeats.push({
        id: `scene_event_mood_${mc.mood}_${Date.now()}_${idx}`,
        kind: "narration",
        text: formatMoodChangeNoticeText(mc),
        moodNotice: mc,
        stageDirections: postEraStageDirections,
        preRevealed: true,
      });
    }
    for (const [idx, sl] of eraSceneLeaves.entries()) {
      eraNoticeBeats.push({
        id: `scene_event_leave_${sl.characterId || idx}_${Date.now()}_${idx}`,
        kind: "narration",
        text: formatSceneLeaveNoticeText(sl),
        leaveNotice: sl,
        stageDirections: postEraStageDirections,
        preRevealed: true,
      });
    }
    for (const [idx, sd] of stageDepartures.entries()) {
      if (eraSceneLeaves.some(leave => leave.characterId === sd.characterId)) continue;
      extraTransitionBeats.push({
        id: `scene_event_depart_${sd.characterId}_${Date.now()}_${idx}`,
        kind: "narration",
        text: formatDepartureNotice({ characterName: sd.characterName, destinationName: sd.destinationTitle, arrived: true }),
        movementNotice: {
          characterId: sd.characterId,
          characterName: sd.characterName,
          direction: "departed",
          fromSceneName: currentScene.title,
          toSceneName: sd.destinationTitle,
          destinationSceneId: sd.destinationSceneId,
          destinationName: sd.destinationTitle,
          reason: "visit",
          canTagAlong: false,
        },
        stageDirections: enforceExitedDirections(postEraStageDirections, allExitedAfterTurnIds),
        preRevealed: true,
      });
    }

    const aiBeats = [...rawAiBeats, ...eraNoticeBeats, ...extraTransitionBeats];
    const finalParticipants = persistSceneEventParticipantPortraitStates(
      resultParticipants,
      aiBeats,
    );
    const reconciled = reconcileLiveStreamBeatsWithFinal({
      baseBeatOffset,
      liveBeatIds,
      finalAiBeats: aiBeats,
      currentBeatIndex: sceneEventBeatIndexRef.current,
      revealedTextLength: sceneEventRevealedTextLengthRef.current,
      revealAllRequested: revealAllOnStreamFinishRef.current,
    });

    const primaryAiBeat = aiBeats[aiBeats.length - 1] || buildSceneEventAiBeat(resultPerformance, hotspot, result, selectedParticipantId);
    const responseCreatedAt = Date.now();
    const replyId = `reply_${responseCreatedAt}`;
    const aiTurns: DialogueTurn[] = (aiBeats.length ? reconciled.committedBeats : [primaryAiBeat])
      .filter((beat) => !beat.timeDividerLabel)
      .map(
        (beat, index) => {
          const speaker =
            beat.kind === "narration"
              ? undefined
              : resultParticipants.find(
                  (participant) => participant.id === beat.speakerId || participant.id === beat.actorId,
                );
          return {
            id: beat.id,
            role: beat.kind === "speech" && speaker?.kind === "character" ? "character" : "narration",
            text: beat.text,
            replyId,
            speakerId: speaker?.characterId || speaker?.id,
            speakerName: speaker?.name,
            portraitVariantId: beat.portraitVariantId || result.portraitVariantId,
            portraitMood: beat.portraitMood || result.portraitMood,
            createdAt: responseCreatedAt + index,
          };
        },
      );
    const nextHistory = trimDialogueHistoryByRounds([...historyForRequest, ...aiTurns]);
    const priorTurnIds = new Set((performance.priorDialogueHistory || []).map((turn) => turn.id));
    const currentThreadTurns = nextHistory.filter((turn) => !priorTurnIds.has(turn.id));
    const threadParticipantIds = Array.from(
      new Set(
        finalParticipants
          .map((participant) => participant.characterId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const threadParticipantNames = Array.from(
      new Set(
        finalParticipants
          .filter((participant) => participant.kind === "character")
          .map((participant) => participant.name)
          .filter(Boolean),
      ),
    );
    updateWorldExtensions((current) => {
      const existingThread = (current.stageDialogueThreads || []).find(
        (thread) => thread.id === performance.id,
      );
      const nextThread = {
        id: performance.id,
        sceneId: currentScene.id,
        locationKey: currentScene.locationKey,
        hotspotId: hotspot.id,
        participantIds: threadParticipantIds,
        participantNames: threadParticipantNames,
        turns: currentThreadTurns,
        createdAt: existingThread?.createdAt || performance.createdAt,
        updatedAt: Date.now(),
      };
      return {
        ...current,
        stageDialogueThreads: [
          ...(current.stageDialogueThreads || []).filter(
            (thread) => thread.id !== performance.id,
          ),
          nextThread,
        ].slice(-120),
      };
    });
    updateHotspot(currentScene.id, hotspot.id, {
      dialogueHistory: nextHistory,
      dialogueParticipantIds: threadParticipantIds,
      dialogueParticipantNames: threadParticipantNames,
      dialogueUpdatedAt: Date.now(),
    });
    const nextTurnCount = Math.min(event.maxTurns, event.turnCount + 1);
    // 普通日常对话（以及有跟随者在场的对话）永不自动收尾，由玩家自己决定何时关闭。
    const settled =
      performance.source !== "dialogue" &&
      !performance.keepOpen &&
      (Boolean(result.settled) ||
        result.outcome === "reward" ||
        result.outcome === "penalty" ||
        result.outcome === "settle" ||
        (nextTurnCount >= event.maxTurns && !activeScenario?.dialogueGameplay?.actors.some(
          (actor) => actor.characterId === hotspot.characterId)));

    const nextSuggestedActions =
      !settled &&
      !result.validatedStageMove &&
      Array.isArray(result.quickChoices) &&
      result.quickChoices.length > 0
        ? normalizeAutoOptions(result.quickChoices)
        : undefined;

    activeTurnCleanupRef.current = null;
    setCanRetrySceneEventReply(false);
    setSceneEventPerformance((current) =>
      current && current.id === performance.id
        ? {
            ...current,
            proactiveOpening: current.proactiveOpening || override?.stageHarnessMode === "proactive_encounter",
            participants: finalParticipants,
            beats: [...current.beats.slice(0, baseBeatOffset), ...reconciled.committedBeats],
            dialogueHistory: nextHistory,
            turnCount: nextTurnCount,
            outcome: result.outcome,
            suggestedActions: nextSuggestedActions,
            eventResolvedSummary:
              result.eventResolved
                ? result.eventOutcomeSummary || current.eventResolvedSummary || "这段现场事件告一段落。"
                : current.eventResolvedSummary,
            settled,
          }
        : current,
    );
    setSceneEventStreamingText?.("");
    onLiveStreamProgress?.({ mountedBeatCount: 0, hasPendingTailText: false, lastDeltaAt: 0 });
    setSceneEventGenerating(false);
    override?.onDelivered?.();
    lastSubmissionRef.current = null;
    if (selectedInventoryItemIds.length > 0) {
      onClearCarriedInventory?.(hotspot.id);
    }
    if (departedCharIdSet.size > 0 && onStageCharactersDeparted) {
      const remaining = finalParticipants.filter(
        (participant) => participant.kind === "character" && !isDepartedParticipant(participant),
      );
      onStageCharactersDeparted(Array.from(departedCharIdSet), remaining);
    }
    setSceneEventBeatIndex(reconciled.nextBeatIndex);
    if (reconciled.nextRevealedLength !== null) {
      setSceneEventRevealedTextLength(reconciled.nextRevealedLength);
    }
    revealAllOnStreamFinishRef.current = false;
    if (result.validatedStageMove && onStageMoveRequested) {
      onStageMoveRequested(result.validatedStageMove);
    }
    } catch (err) {
      if (activeRequestTokenRef.current !== requestToken) {
        return;
      }
      const wasAborted =
        controller.signal.aborted || (err as Error)?.name === "AbortError";
      rollbackActiveTurn();
      setSceneEventStreamingText?.("");
      onLiveStreamProgress?.({ mountedBeatCount: 0, hasPendingTailText: false, lastDeltaAt: 0 });
      setSceneEventGenerating(false);
      if (!wasAborted) {
        setSceneEventError(
          isAutonomousCue
            ? "现场开场生成异常中断，可以点右侧重试，或直接在下方输入框搭话。"
            : headpatKey ? "摸头回应中断，次数已保留，可以重试。"
            : "回复生成异常中断，刚才输入的内容已保留，可以直接重试。",
        );
      }
    } finally {
      if (activeRequestTokenRef.current === requestToken) {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        inFlightSubmitRef.current = false;
      }
    }
  };

  // Removing/replacing the image or cancelling an invitation must also invalidate the old retry.
  const pending = lastSubmissionRef.current?.override;
  const headpatNotice = pending?.headpatKey && activeTurnCleanupRef.current?.consumedHeadpats?.[0];
  const retryMatchesDraft = Boolean(pending?.headpatKey) || !pending?.onDelivered || (
    pending.scenePhotos === draftPhotos && Boolean(inviting) === (pending.followIntent === "invite") &&
    pending.selectedParticipantId === sceneEventSelectedParticipantId
  );
  const retrySceneEventReply = () => {
    const snap = lastSubmissionRef.current;
    if (!snap || snap.basePerformance.id !== sceneEventPerformance?.id) return;
    if (!retryMatchesDraft) return;
    activeRequestTokenRef.current += 1;
    const active = abortControllerRef.current;
    if (active) {
      abortControllerRef.current = null;
      active.abort();
    }
    inFlightSubmitRef.current = false;
    const pendingCleanup = activeTurnCleanupRef.current;
    activeTurnCleanupRef.current = null;
    if (pendingCleanup?.consumedHeadpats?.length) {
      restorePendingHeadpats?.(pendingCleanup.consumedHeadpats);
    }
    playUiSound("select");
    onRetryStarted?.();
    setSceneEventError(null);
    setSceneEventStreamingText?.("");
    onLiveStreamProgress?.({ mountedBeatCount: 0, hasPendingTailText: false, lastDeltaAt: 0 });
    setSceneEventPerformance((current) =>
      current && current.id === snap.basePerformance.id
        ? {
            ...current,
            beats: snap.basePerformance.beats,
            dialogueHistory: snap.basePerformance.dialogueHistory,
          }
        : current,
    );
    void submitSceneEventReply(snap.hotspot, {
      ...snap.override,
      performance: snap.basePerformance,
      _forceRetry: true,
    });
  };

  return {
    submitSceneEventReply,
    abortSceneEventReply,
    retrySceneEventReply,
    headpatNotice: headpatNotice
      ? `你摸了${headpatNotice.characterName} ${headpatNotice.count} 次头，对方正要开口……`
      : null,
    canRetrySceneEventReply: canRetrySceneEventReply && retryMatchesDraft,
  };
}
