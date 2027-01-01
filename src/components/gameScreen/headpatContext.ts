import type { SceneEventParticipant } from "../../types/game";

export type PendingHeadpatEntry = {
  characterKey: string;
  characterId?: string;
  characterName: string;
  count: number;
  lastAt: number;
};

function normalizeKey(value?: string | null): string {
  return String(value || "").trim().toLowerCase();
}

export function resolveHeadpatCharacterKey(input: {
  characterId?: string | null;
  characterName: string;
}): string {
  const id = String(input.characterId || "").trim();
  if (id) return `id:${id}`;
  return `name:${String(input.characterName || "").trim()}`;
}

export function recordPendingHeadpat(
  current: ReadonlyArray<PendingHeadpatEntry>,
  input: {
    characterId?: string | null;
    characterName: string;
    at?: number;
    delta?: number;
  },
): PendingHeadpatEntry[] {
  const characterName = String(input.characterName || "").trim();
  if (!characterName) return [...current];
  const characterId = String(input.characterId || "").trim() || undefined;
  const characterKey = resolveHeadpatCharacterKey({ characterId, characterName });
  const delta = Math.max(1, Math.floor(Number(input.delta) || 1));
  const at = typeof input.at === "number" && Number.isFinite(input.at) ? input.at : Date.now();

  const matchIndex = current.findIndex(
    (entry) =>
      entry.characterKey === characterKey ||
      (characterId && entry.characterId && entry.characterId === characterId) ||
      normalizeKey(entry.characterName) === normalizeKey(characterName),
  );

  if (matchIndex >= 0) {
    return current.map((entry, idx) =>
      idx === matchIndex
        ? {
            ...entry,
            characterId: entry.characterId || characterId,
            characterName,
            count: entry.count + delta,
            lastAt: Math.max(entry.lastAt, at),
          }
        : entry,
    );
  }

  return [
    ...current,
    {
      characterKey,
      characterId,
      characterName,
      count: delta,
      lastAt: at,
    },
  ];
}

export function mergeRestoredPendingHeadpats(
  current: ReadonlyArray<PendingHeadpatEntry>,
  restored: ReadonlyArray<PendingHeadpatEntry>,
): PendingHeadpatEntry[] {
  let next = [...current];
  for (const entry of restored) {
    if (!entry || entry.count <= 0) continue;
    next = recordPendingHeadpat(next, {
      characterId: entry.characterId,
      characterName: entry.characterName,
      delta: entry.count,
      at: entry.lastAt,
    });
  }
  return next;
}

export function removePendingHeadpat(
  current: ReadonlyArray<PendingHeadpatEntry>,
  characterKey: string,
): PendingHeadpatEntry[] {
  return current.filter((entry) => entry.characterKey !== characterKey);
}

export function matchesHeadpatParticipant(
  entry: PendingHeadpatEntry,
  participant: Pick<SceneEventParticipant, "id" | "characterId" | "name" | "kind"> & {
    profileId?: string;
  },
): boolean {
  if (participant.kind !== "character") return false;
  const entryId = String(entry.characterId || "").trim();
  if (
    entryId &&
    (entryId === participant.characterId ||
      entryId === participant.id ||
      entryId === participant.profileId)
  ) {
    return true;
  }
  return normalizeKey(entry.characterName) === normalizeKey(participant.name);
}

export function findPendingHeadpatForActor(
  current: ReadonlyArray<PendingHeadpatEntry>,
  actor: { id?: string | null; profileId?: string | null; name: string },
): PendingHeadpatEntry | undefined {
  const actorId = String(actor.id || "").trim();
  const profileId = String(actor.profileId || "").trim();
  const normName = normalizeKey(actor.name);
  return current.find((entry) => {
    const entryId = String(entry.characterId || "").trim();
    if (entryId && (entryId === actorId || entryId === profileId)) return true;
    return Boolean(normName && normalizeKey(entry.characterName) === normName);
  });
}

export function partitionPendingHeadpatsForParticipants(
  current: ReadonlyArray<PendingHeadpatEntry>,
  participants: ReadonlyArray<
    Pick<SceneEventParticipant, "id" | "characterId" | "name" | "kind"> & {
      profileId?: string;
    }
  >,
): {
  matched: PendingHeadpatEntry[];
  remaining: PendingHeadpatEntry[];
} {
  const matched: PendingHeadpatEntry[] = [];
  const remaining: PendingHeadpatEntry[] = [];
  for (const entry of current) {
    if (participants.some((p) => matchesHeadpatParticipant(entry, p))) {
      matched.push(entry);
    } else {
      remaining.push(entry);
    }
  }
  return { matched, remaining };
}

export function prunePendingHeadpatsForPresentCharacters(
  current: ReadonlyArray<PendingHeadpatEntry>,
  presentIds: ReadonlySet<string>,
  presentNames: ReadonlySet<string>,
): PendingHeadpatEntry[] {
  return current.filter((entry) => {
    if (entry.characterId && presentIds.has(entry.characterId)) return true;
    return presentNames.has(normalizeKey(entry.characterName));
  });
}

export function formatHeadpatContextClause(
  entries: ReadonlyArray<Pick<PendingHeadpatEntry, "characterName" | "count">>,
): string {
  const valid = entries.filter((entry) => entry.characterName.trim() && entry.count > 0);
  if (!valid.length) return "";
  return valid
    .map((entry, index) =>
      index === 0
        ? `你摸了${entry.characterName.trim()} ${entry.count} 次头`
        : `摸了${entry.characterName.trim()} ${entry.count} 次头`,
    )
    .join("，");
}

export function formatHeadpatActionNote(
  entries: ReadonlyArray<Pick<PendingHeadpatEntry, "characterName" | "count">>,
): string {
  const clause = formatHeadpatContextClause(entries);
  return clause ? `（${clause}）` : "";
}

export function composePlayerMessageWithHeadpats(
  rawText: string,
  entries: ReadonlyArray<Pick<PendingHeadpatEntry, "characterName" | "count">>,
): string {
  const trimmed = String(rawText || "").trim();
  const note = formatHeadpatActionNote(entries);
  if (!note) return trimmed;
  if (!trimmed) return note;
  return `${trimmed}\n${note}`;
}

export function formatHeadpatChipLabel(
  entry: Pick<PendingHeadpatEntry, "characterName" | "count">,
  options?: { showName?: boolean },
): string {
  const count = Math.max(1, Math.floor(entry.count));
  if (options?.showName && entry.characterName.trim()) {
    return `摸${entry.characterName.trim()}头 ×${count}`;
  }
  return `摸头 ×${count}`;
}
