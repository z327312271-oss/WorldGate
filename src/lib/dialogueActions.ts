import type { DialogueTurn, SceneEventPerformance, SceneHotspot, StageDialogueThread } from '../types/game';

/** Capture only scene pixels, never the chat UI or the foreground portrait. */
export async function dialoguePanorama(src: string) {
  if (!src) throw new Error('当前场景尚未加载。');
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  await image.decode();
  const scale = Math.min(1, 1536 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法读取全景，请重新框选。');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.84);
}

export function unansweredOpening(
  performance: SceneEventPerformance, turns: DialogueTurn[], beatIndex: number, revealed: number,
): DialogueTurn[] | null {
  if (!performance.proactiveOpening || performance.settled || turns.some(t => t.role === 'player')) return null;
  const visible = performance.beats.slice(0, beatIndex + 1);
  const line = visible[beatIndex];
  const seen = new Set(visible.slice(0, beatIndex).map(b => b.id));
  if (line && (revealed > 0 || line.preRevealed)) seen.add(line.id);
  // A streamed greeting can already be readable before its final history arrives.
  const delivered = turns.slice();
  for (const beat of visible) {
    if (!beat.id.startsWith('live_stream_') || delivered.some(t => t.id === beat.id)) continue;
    const actor = performance.participants.find(p => p.id === (beat.speakerId || beat.actorId));
    if (beat.kind !== 'speech' || actor?.kind !== 'character') continue;
    delivered.push({ id: beat.id, role: 'character', speakerId: actor.characterId || actor.id,
      speakerName: actor.name, text: beat.text, createdAt: Date.now() });
  }
  const experienced = delivered.filter(t => seen.has(t.id)).map(t =>
    line && t.id === line.id && !line.preRevealed && revealed < line.text.length
      ? { ...t, text: line.text.slice(0, revealed), displayText: line.text.slice(0, revealed) } : t);
  if (!experienced.some(t => t.role === 'character' && t.text.trim())) return null;
  return [...experienced, {
    id: `unanswered_${performance.id}`, role: 'narration',
    text: '（玩家没有回应，直接离开了。）', displayText: '你没有回应，直接离开了。',
    createdAt: Math.max(Date.now(), ...experienced.map(t => t.createdAt + 1)),
  }];
}

/** A hotspot may contain the lead's entire prior history, not just the latest group encounter.
 * A guest only inherits turns from sessions they attended, never the lead's backscroll. */
export function characterEncounterTurns(
  actor: { characterId?: string; name: string },
  threads: StageDialogueThread[],
  hotspots: SceneHotspot[],
): DialogueTurn[] {
  const { characterId, name } = actor;
  const archived = new Set<string>();
  const own = new Map<string, DialogueTurn>();
  for (const thread of threads) {
    const present = characterId && thread.participantIds?.length
      ? thread.participantIds.includes(characterId)
      : !!name && thread.participantNames?.includes(name);
    for (const turn of thread.turns || []) {
      archived.add(turn.id);
      if (present) own.set(turn.id, turn);
    }
  }
  for (const spot of hotspots) {
    if (spot.type !== 'dialogue' || !spot.dialogueHistory?.length) continue;
    // Legacy or unarchived history belongs to the hotspot owner only.
    const ownerId = spot.characterId || spot.dialogueParticipantIds?.[0];
    const ownerName = spot.characterName || spot.dialogueParticipantNames?.[0];
    if (characterId && ownerId ? ownerId !== characterId : !name || ownerName !== name) continue;
    for (const turn of spot.dialogueHistory) {
      if (!archived.has(turn.id)) own.set(turn.id, turn);
    }
  }
  return [...own.values()].sort((a, b) => a.createdAt - b.createdAt);
}
