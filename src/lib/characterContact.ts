import type { WorldCharacterState, SceneSnapshot, SceneEventParticipant, SceneEventBeat } from '../types/game';

type Contact = NonNullable<WorldCharacterState['playerContact']>;
export function rememberContact(
  c: WorldCharacterState,
  sceneId: string,
  minute: number,
  role: Contact['firstRole'],
  invitation = false,
): WorldCharacterState {
  const previous = c.playerContact;
  return {
    ...c,
    playerContact: {
      ...(previous ?? { firstSceneId: sceneId, firstMinute: minute, firstRole: role }),
      lastMinute: minute,
      lastSceneId: sceneId,
      ...(role === 'customer' ? { servedAt: sceneId } : {}),
      ...(invitation ? { lastInvitation: minute } : {}),
    },
  };
}
/** Speech beats refer to stage slots, while contact records use world-character IDs. */
export function spokenCharacterIds(
  beats: readonly Pick<SceneEventBeat, 'kind' | 'speakerId'>[] | undefined,
  participants: readonly Pick<SceneEventParticipant, 'id' | 'characterId' | 'kind' | 'name'>[] | undefined,
  characters: Record<string, WorldCharacterState>,
) {
  const ids = new Set<string>();
  for (const beat of beats || []) {
    if (beat.kind !== 'speech' || !beat.speakerId) continue;
    const person = participants?.find(p => p.id === beat.speakerId);
    if (person && person.kind !== 'character') continue;
    const id = person?.characterId || beat.speakerId;
    if (characters[id]) { ids.add(id); continue; }
    const entry = Object.entries(characters).find(([, c]) => c.id === id || c.profileId === id ||
      (!person?.characterId && c.name === person?.name));
    if (entry) ids.add(entry[0]);
  }
  return ids;
}

export function contactNote(c: WorldCharacterState, scenes: Record<string, SceneSnapshot>) {
  const m = c.playerContact;
  if (!m)
    return resolveCharacterGreetingAttitude(c) === 'stranger'
      ? '首次接触，陌生人，不知道对方姓名，不能编造往事'
      : '已有关系，沿用档案，不虚构见面经过';
  return `认得面孔，初遇在${scenes[m.firstSceneId]?.title || '别处'}（${{ customer: '曾招待的客人', passerby: '路上打过招呼', guest: '曾经邀约碰面', conversation: '聊过天' }[m.firstRole]}）。认得不等于熟悉，没有依据不要叫名字`;
}

const CLOSE_REL_PATTERN = /亲近|亲密|信赖|信任至深|恋|倾心|挚友|恋人|思慕|搭档|深厚|知己|宠爱|依靠/;
const FAMILIAR_REL_PATTERN = /熟人|朋友|友人|好友|熟识|友好|信任|喜欢|好感|同伴|照顾|赏识|常客|和善/;
const HOSTILE_REL_PATTERN = /敌对|厌恶|讨厌|憎恨|仇视|警戒|警惕|敌意/;

export function resolveCharacterGreetingAttitude(
  character: Pick<WorldCharacterState, "relationship" | "relationshipValue" | "memory" | "moodState"> | null | undefined,
): "stranger" | "familiar" | "close" {
  if (!character) return "stranger";
  if (character.moodState === "angry") return "stranger";
  const val = Number(character.relationshipValue) || 0;
  const rel = String(character.relationship || "").trim();
  if (rel && HOSTILE_REL_PATTERN.test(rel)) return "stranger";
  if (val >= 55 || (rel && CLOSE_REL_PATTERN.test(rel))) return "close";
  if (
    val >= 18 ||
    (rel && FAMILIAR_REL_PATTERN.test(rel))
  ) {
    return "familiar";
  }
  return "stranger";
}
