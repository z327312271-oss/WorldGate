export const MAX_CLIENT_DIALOGUE_HISTORY_ROUNDS = 12;
export const MAX_CLIENT_DIALOGUE_HISTORY_TURNS = 360;
export const PROMPT_DIALOGUE_HISTORY_CHAR_BUDGET = 8000;
export const PROMPT_DIALOGUE_HISTORY_MIN_ROUNDS = 3;

export interface DialogueHistoryTurnLike {
  id?: string;
  role?: string;
  text?: string;
  displayText?: string;
  speakerId?: string;
  speakerName?: string;
  portraitMood?: string;
  replyId?: string;
  createdAt?: number;
}

type HistoryBlock<T extends DialogueHistoryTurnLike> =
  | { role: "user"; turns: T[] }
  | { role: "assistant"; replyId?: string; turns: T[] };

type HistoryRound<T extends DialogueHistoryTurnLike> = {
  blocks: Array<HistoryBlock<T>>;
  turns: T[];
};

function groupTurnsIntoBlocks<T extends DialogueHistoryTurnLike>(
  turns: readonly T[],
): Array<HistoryBlock<T>> {
  const blocks: Array<HistoryBlock<T>> = [];
  for (const turn of turns) {
    if (!turn) continue;
    if (turn.role === "player") {
      blocks.push({ role: "user", turns: [turn] });
      continue;
    }
    const replyId = String(turn.replyId || "").trim() || undefined;
    const prev = blocks[blocks.length - 1];
    if (
      prev &&
      prev.role === "assistant" &&
      ((!prev.replyId && !replyId) || (Boolean(prev.replyId) && prev.replyId === replyId))
    ) {
      prev.turns.push(turn);
    } else {
      blocks.push({ role: "assistant", replyId, turns: [turn] });
    }
  }
  return blocks;
}

export function groupDialogueTurnsIntoRounds<T extends DialogueHistoryTurnLike>(
  turns: readonly T[],
): Array<HistoryRound<T>> {
  const blocks = groupTurnsIntoBlocks(turns);
  const rounds: Array<HistoryRound<T>> = [];
  for (const block of blocks) {
    if (block.role === "user") {
      rounds.push({ blocks: [block], turns: [...block.turns] });
      continue;
    }
    const prev = rounds[rounds.length - 1];
    if (prev && prev.blocks[0]?.role === "user") {
      prev.blocks.push(block);
      prev.turns.push(...block.turns);
    } else {
      rounds.push({ blocks: [block], turns: [...block.turns] });
    }
  }
  return rounds;
}

/**
 * Keeps up to the latest `maxRounds` complete exchange rounds while bounding
 * persisted save size with a generous `maxTurns` safety cap.
 */
export function trimDialogueHistoryByRounds<T extends DialogueHistoryTurnLike>(
  turns: readonly T[],
  maxRounds = MAX_CLIENT_DIALOGUE_HISTORY_ROUNDS,
  maxTurns = MAX_CLIENT_DIALOGUE_HISTORY_TURNS,
): T[] {
  if (!Array.isArray(turns) || turns.length === 0) return [];
  const rounds = groupDialogueTurnsIntoRounds(turns);
  let kept = rounds.slice(-Math.max(1, maxRounds));
  let totalTurns = kept.reduce((sum, round) => sum + round.turns.length, 0);
  while (kept.length > 1 && totalTurns > maxTurns) {
    const dropped = kept.shift()!;
    totalTurns -= dropped.turns.length;
  }
  const flattened = kept.flatMap((round) => round.turns);
  return flattened.length > maxTurns ? flattened.slice(-maxTurns) : flattened;
}

function normalizeTurnSpeechQuote(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("「") && trimmed.endsWith("」")) return trimmed;
  return `「${trimmed}」`;
}

export function formatAssistantReplyBlock(
  turns: readonly DialogueHistoryTurnLike[],
  options: {
    multiActor: boolean;
    defaultTargetName: string;
  },
): string {
  const { multiActor, defaultTargetName } = options;
  const lines: string[] = [];
  let lastSpeakerName = "";
  let lastMood = "";

  for (const turn of turns) {
    if (!turn) continue;
    const isNarration = turn.role === "narration";
    const isUnanswered = isNarration && String(turn.id || "").startsWith("unanswered_");
    const rawText = isUnanswered
      ? "（上次交谈时，玩家没有回应就离开了。）"
      : String(turn.displayText || turn.text || "").trim();
    if (!rawText) continue;

    if (isNarration) {
      lines.push(rawText);
      continue;
    }

    const speakerName = String(turn.speakerName || "").trim();
    const mood = String(turn.portraitMood || "").trim();
    const needsSpeakerTag =
      Boolean(speakerName) && (multiActor || speakerName !== defaultTargetName);

    if (needsSpeakerTag) {
      if (speakerName !== lastSpeakerName || (mood && mood !== lastMood)) {
        lines.push(mood ? `[${speakerName}|${mood}]` : `[${speakerName}]`);
        lastSpeakerName = speakerName;
        if (mood) lastMood = mood;
      }
    } else if (mood && mood !== lastMood) {
      lines.push(`[${mood}]`);
      lastMood = mood;
    }

    const quoted = normalizeTurnSpeechQuote(rawText);
    if (quoted) lines.push(quoted);
  }

  return lines.join("\n").trim();
}

export function buildBudgetedDialogueHistoryMessages(params: {
  dialogueHistory: readonly DialogueHistoryTurnLike[];
  cleanedPlayerText?: string;
  stripPlayerWrapper?: (raw: unknown) => string;
  multiActor: boolean;
  defaultTargetName: string;
  charBudget?: number;
  minRounds?: number;
}): Array<{ role: "user" | "assistant"; content: string }> {
  const {
    dialogueHistory,
    cleanedPlayerText = "",
    stripPlayerWrapper = (raw: unknown) => String(raw || "").trim(),
    multiActor,
    defaultTargetName,
    charBudget = PROMPT_DIALOGUE_HISTORY_CHAR_BUDGET,
    minRounds = PROMPT_DIALOGUE_HISTORY_MIN_ROUNDS,
  } = params;

  const normalizedTurns = (Array.isArray(dialogueHistory) ? dialogueHistory : []).filter(
    (turn): turn is DialogueHistoryTurnLike => {
      if (!turn) return false;
      if (turn.role === "narration" && String(turn.id || "").startsWith("unanswered_")) {
        return true;
      }
      const text =
        turn.role === "player"
          ? stripPlayerWrapper(turn.displayText || turn.text)
          : String(turn.displayText || turn.text || "").trim();
      return Boolean(text);
    },
  );

  // Drop trailing player turn if it duplicates the active user prompt being appended.
  const trimmedTurns =
    cleanedPlayerText &&
    normalizedTurns.length > 0 &&
    normalizedTurns[normalizedTurns.length - 1].role === "player" &&
    stripPlayerWrapper(
      normalizedTurns[normalizedTurns.length - 1].displayText ||
        normalizedTurns[normalizedTurns.length - 1].text,
    ) === cleanedPlayerText
      ? normalizedTurns.slice(0, -1)
      : normalizedTurns;

  const rounds = groupDialogueTurnsIntoRounds(trimmedTurns);
  const formattedRounds: Array<{
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    chars: number;
  }> = [];

  for (const round of rounds) {
    const roundMessages: Array<{ role: "user" | "assistant"; content: string }> = [];
    for (const block of round.blocks) {
      if (block.role === "user") {
        const content = block.turns
          .map((t) => stripPlayerWrapper(t.displayText || t.text))
          .filter(Boolean)
          .join("\n")
          .trim();
        if (content) roundMessages.push({ role: "user", content });
      } else {
        const content = formatAssistantReplyBlock(block.turns, {
          multiActor,
          defaultTargetName,
        });
        if (content) roundMessages.push({ role: "assistant", content });
      }
    }
    if (roundMessages.length > 0) {
      const chars = roundMessages.reduce((sum, m) => sum + m.content.length, 0);
      formattedRounds.push({ messages: roundMessages, chars });
    }
  }

  // Keep complete recent rounds within charBudget, always preserving at least minRounds.
  const selectedReversed: typeof formattedRounds = [];
  let accumulatedChars = 0;
  for (let i = formattedRounds.length - 1; i >= 0; i -= 1) {
    const candidate = formattedRounds[i];
    if (
      selectedReversed.length < Math.max(1, minRounds) ||
      accumulatedChars + candidate.chars <= charBudget
    ) {
      selectedReversed.push(candidate);
      accumulatedChars += candidate.chars;
    } else {
      break;
    }
  }

  const messages: Array<{ role: "user" | "assistant"; content: string }> = [];
  const pushMerged = (role: "user" | "assistant", content: string) => {
    const clean = content.trim();
    if (!clean) return;
    const prev = messages[messages.length - 1];
    if (prev && prev.role === role) {
      prev.content = `${prev.content}\n\n${clean}`;
    } else {
      messages.push({ role, content: clean });
    }
  };

  for (let i = selectedReversed.length - 1; i >= 0; i -= 1) {
    for (const msg of selectedReversed[i].messages) {
      pushMerged(msg.role, msg.content);
    }
  }

  if (messages.length > 0 && messages[0].role === "assistant") {
    messages.unshift({ role: "user", content: "（此前的交谈记录。）" });
  }

  return messages;
}
