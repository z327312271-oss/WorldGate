import { normalizeAutoOptions } from "./autoOptions";
/**
 * World-agnostic Opening Scene Script ("开局旁白 + 真实角色开场白").
 *
 * Mirrors the punch of a SillyTavern First Message / Galgame prologue inside the
 * existing Scheme A right-hand dark curtain — zero extra UI dialogs, zero
 * genre hardcoding, and seamlessly feeds into live dialogue history.
 */

export interface ScenarioOpeningSceneScript {
  /** Optional target character id (matches WorldCharacterState.id or profileId). */
  characterId?: string;
  /** Optional target character name fallback. */
  characterName?: string;
  /** Optional 1–3 paragraph opening narration (player POV / immediate situation). */
  narration?: string;
  /** Opening character's first message (may include action lines & 「…」 speech). */
  characterOpening: string;
  quickChoices?: string[];
  /** Optional initial portrait mood word for the opening speaker. */
  portraitMood?: string;
  /** Last edited/generated timestamp. */
  updatedAt?: number;
}

export interface OpeningSceneBeatItem {
  kind: "narration" | "action" | "speech";
  text: string;
  speakerId?: string;
  speakerName?: string;
  portraitMood?: string;
  openingNarration?: boolean;
  motion?: "none" | "stepIn" | "stepBack" | "leanIn" | "recoil";
}

function cleanLine(raw: unknown, maxLen: number): string {
  return String(raw || "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, maxLen);
}

export function normalizeOpeningSceneScript(
  raw: unknown,
): ScenarioOpeningSceneScript | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const rec = raw as Record<string, unknown>;
  const narration = cleanLine(rec.narration, 1200);
  const characterOpening = cleanLine(rec.characterOpening, 1600);
  if (!narration && !characterOpening) return undefined;
  const characterId = cleanLine(rec.characterId, 120) || undefined;
  const characterName = cleanLine(rec.characterName, 80) || undefined;
  const portraitMood = cleanLine(rec.portraitMood, 24) || undefined;
  const updatedAt =
    typeof rec.updatedAt === "number" && Number.isFinite(rec.updatedAt)
      ? rec.updatedAt
      : undefined;
  return {
    ...(characterId ? { characterId } : {}),
    ...(characterName ? { characterName } : {}),
    ...(narration ? { narration } : {}),
    characterOpening,
    ...(Array.isArray(rec.quickChoices) ? { quickChoices: normalizeAutoOptions(rec.quickChoices) } : {}),
    ...(portraitMood ? { portraitMood } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

function splitParagraphs(text: string): string[] {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function looksLikeStandaloneActionLine(line: string, speakerName?: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^[「『“"]/.test(trimmed)) return false;
  if (/^[（(][^）)]{3,80}[）)]$/.test(trimmed)) return true;
  if (trimmed.startsWith("*") && trimmed.endsWith("*") && trimmed.length >= 4) return true;
  if (!/[「」『』“”"]/.test(trimmed) && trimmed.length <= 72) {
    if (/^(?:她|他|对方|眼前|周围|院子里|屋里|店里|门外|空气)/.test(trimmed)) {
      return true;
    }
    const cleanName = String(speakerName || "").trim();
    if (cleanName.length >= 2) {
      const nameCandidates = Array.from(
        new Set(
          [
            cleanName,
            cleanName.length >= 3 ? cleanName.slice(-2) : "",
            cleanName.length >= 4 ? cleanName.slice(0, 2) : "",
          ].filter((n) => n.length >= 2),
        ),
      );
      if (nameCandidates.some((prefix) => trimmed.startsWith(prefix))) {
        return true;
      }
    }
  }
  return false;
}

export function parseOpeningCharacterLines(
  rawText: string,
  speaker: { id?: string; name: string; defaultMood?: string },
): OpeningSceneBeatItem[] {
  const lines = splitParagraphs(rawText);
  if (!lines.length) return [];

  let activeMood = speaker.defaultMood?.trim() || undefined;
  const beats: OpeningSceneBeatItem[] = [];

  for (const rawLine of lines) {
    let line = rawLine;
    // Allow optional leading mood tag such as [惊讶] or [博丽灵梦|生气]
    const moodTag = line.match(/^\[([^\]|｜]{1,24})(?:[|｜]([^\]]{1,12}))?\]\s*/);
    if (moodTag) {
      const parsedMood = (moodTag[2] || moodTag[1] || "").trim();
      if (parsedMood && parsedMood.length <= 10) {
        activeMood = parsedMood;
      }
      line = line.slice(moodTag[0].length).trim();
      if (!line) continue;
    }

    // Strip redundant leading "角色名：" if author pasted script format
    if (speaker.name && line.startsWith(`${speaker.name}：`)) {
      line = line.slice(speaker.name.length + 1).trim();
    } else if (speaker.name && line.startsWith(`${speaker.name}:`)) {
      line = line.slice(speaker.name.length + 1).trim();
    }
    if (!line) continue;

    if (looksLikeStandaloneActionLine(line, speaker.name)) {
      const cleanedAction = line
        .replace(/^\*+|\*+$/g, "")
        .replace(/^[（(]|[）)]$/g, "")
        .trim();
      if (cleanedAction) {
        beats.push({
          kind: "action",
          text: cleanedAction,
          speakerId: speaker.id,
          speakerName: speaker.name,
          portraitMood: activeMood,
          motion: "none",
        });
      }
      continue;
    }

    const cleanedSpeech = line.replace(/^[「『“"']+|[」』”"']+$/g, "").trim();
    if (!cleanedSpeech) continue;
    beats.push({
      kind: "speech",
      text: cleanedSpeech,
      speakerId: speaker.id,
      speakerName: speaker.name,
      portraitMood: activeMood,
      motion: "none",
    });
  }

  return beats;
}

export function buildOpeningSceneBeats(params: {
  script: ScenarioOpeningSceneScript;
  speakerId?: string;
  speakerName: string;
}): OpeningSceneBeatItem[] {
  const beats: OpeningSceneBeatItem[] = [];
  const narrationParagraphs = splitParagraphs(params.script.narration || "");
  for (const paragraph of narrationParagraphs.slice(0, 6)) {
    beats.push({
      kind: "narration",
      text: paragraph,
      openingNarration: true,
      motion: "none",
    });
  }

  const speechBeats = parseOpeningCharacterLines(params.script.characterOpening || "", {
    id: params.speakerId,
    name: params.speakerName,
    defaultMood: params.script.portraitMood,
  });
  beats.push(...speechBeats.slice(0, 12));
  return beats;
}

export function formatOpeningPremiseSummaryForPrompt(
  script: ScenarioOpeningSceneScript | null | undefined,
): string {
  const normalized = normalizeOpeningSceneScript(script);
  if (!normalized) return "";
  const parts: string[] = [];
  if (normalized.narration) {
    parts.push(normalized.narration.replace(/\s+/g, " ").trim().slice(0, 180));
  }
  if (normalized.characterOpening) {
    const speakerPrefix = normalized.characterName ? `${normalized.characterName}开场：` : "开场对话：";
    parts.push(
      `${speakerPrefix}${normalized.characterOpening.replace(/\s+/g, " ").trim().slice(0, 140)}`,
    );
  }
  return parts.join(" ").slice(0, 300);
}

export function resolveOpeningSpeakerCandidate<
  T extends { id: string; name: string },
>(params: {
  script: ScenarioOpeningSceneScript | null | undefined;
  presentCharacters: readonly T[];
  worldCharacters?: Record<string, { id?: string; profileId?: string; name?: string } | undefined>;
}): T | null {
  const script = normalizeOpeningSceneScript(params.script);
  if (!script || !params.presentCharacters.length) return null;

  const targetId = (script.characterId || "").trim();
  const targetName = (script.characterName || "").trim();

  if (targetId || targetName) {
    const matched = params.presentCharacters.find((entry) => {
      const wc = params.worldCharacters?.[entry.id];
      if (targetId && (entry.id === targetId || wc?.profileId === targetId || wc?.id === targetId)) {
        return true;
      }
      if (targetName && (entry.name === targetName || wc?.name === targetName)) {
        return true;
      }
      return false;
    });
    if (matched) return matched;
  }

  // If the script didn't lock a specific absent character, fall back to the first present character.
  if (!targetId && !targetName) {
    return params.presentCharacters[0] || null;
  }
  return null;
}
