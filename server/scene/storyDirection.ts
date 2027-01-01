import { storyPreference } from "../../shared/dailyChronicle";

// A direction is for the narrator, never a line of player dialogue or personal knowledge.
export function storyDirection(preference: unknown, eventPreference?: unknown) {
  const local = storyPreference(eventPreference);
  const text = local || storyPreference(preference);
  if (!text) return "";
  return `【${local ? "仅此事件" : "本次旅程"} · 幕后偏好】${JSON.stringify(text)}\n在符合世界、人物意愿和既成事实的前提下，遇到合适的机会，用一个具体的行动、线索或邀请体现偏好，让玩家自己决定是否接住。不必每轮都提。不是台词、身份、承诺或已发生的事，不向人物透露，不预定关系和结果。`;
}

export function dialogueDirection(body: any) {
  return storyDirection(body?.narratorPreference, body?.activeDailyEvent?.storyPreference);
}
