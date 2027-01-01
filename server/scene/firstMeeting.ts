import { GROUP_ADDRESSEE_ID } from "../../shared/dialogueLength";

export const INTRODUCTION = "初次见面时，无论来访者是什么身份、是否先问，角色都要在自己最初的台词里主动用第一人称介绍自己，明确说出名字。用角色自己的口吻，长短随人；旁白或说话人标签不能代替自报姓名。";

type Actor = { participantId: string; characterId?: string; name: string; hasMetPlayer: boolean; isFollowingPlayer: boolean };
type Turn = { id?: string; role?: string; speakerId?: string; speakerName?: string; text?: string };

/** The history belongs to a conversation, not necessarily to everyone in it. */
export function firstMeetingPrompt(actors: Actor[], body: any) {
  const history: Turn[] = Array.isArray(body.dialogueHistory) ? body.dialogueHistory : [];
  const selected = body.selectedSceneEventParticipantId || actors[0]?.participantId;
  const group = selected === GROUP_ADDRESSEE_ID;
  const arriving = body.stageHarness?.mode === "arrival_continuation";
  const locals = body.stageHarness?.arrivalContext?.newlyMetLocalNames || [];
  const anchor = actors[0]?.participantId;
  const unknown = actors.filter(actor => {
    if (actor.hasMetPlayer || actor.isFollowingPlayer) return false;
    if (arriving && !locals.includes(actor.name)) return false;
    return !history.some(turn => {
      if (turn.role !== "character") return actors.length === 1 && turn.id?.startsWith("unanswered_");
      if (turn.speakerId || turn.speakerName) {
        if (turn.speakerId
          ? turn.speakerId !== actor.characterId && turn.speakerId !== actor.participantId
          : turn.speakerName !== actor.name) return false;
      } else if (actor.participantId !== anchor || (actors.length > 1 && body.worldCharacters?.[actor.characterId || ""]?.hasMetPlayer === false)) return false;
      // A scripted event can start with the characters talking to one another, not to the visitor.
      if (body.activeDailyEvent && turn.id?.startsWith(`proactive_${body.activeDailyEvent.id}_`)) {
        return !!turn.text?.includes(actor.name);
      }
      return true;
    });
  });
  if (!unknown.length) return "";
  const lead = unknown.find(a => a.participantId === selected);
  const others = unknown.filter(a => a !== lead).map(a => a.name);
  return [
    `- ${INTRODUCTION}`,
    lead && `本轮初见的交谈对象：「${lead.name}」。`,
    others.length && `${group ? "第一次与你交谈的人" : "初见的旁人"}：${others.join("、")}。${group ? "每人首次接话时用自己的话介绍，不要拿第三人称动作充当介绍。" : "只在实际开口与你交谈时介绍，不必强行插话。"}`,
    actors.length > unknown.length && "其余人不重复介绍。",
  ].filter(Boolean).join("");
}
