import { ROUTINE_ACTIVITY_BRIEF } from "./stagingBriefs";
import { readResidents, type DraftIndex } from "../../src/lib/residentPlan";
import { callCharacterTextJsonWithImages } from "./modelCalls";
import { runtimeRegionSearchEnabled } from "./sceneReferenceContext";
import { AI_PROMPT_IDS } from "../../shared/aiPromptCatalog";

export function residentContract(single: boolean) {
  return `${single ? "根据玩家想法只设计一位新人物，地点只可填已有地点 id。按人物的生活选择归处和活动地点，不必靠近玩家。" : "地点和居民一起构思。按需设计 0–4 位新人及 0–2 位原居民来访，玩家点名者优先，已有同名人物必须复用。新地点用 @0、@1 等对应 sceneIndex，旧地点填真实 id；新人可以跨区，老居民只能新增到新地点的 gravity 来访，不重排旧生活。"}
同人依据作品，原创依据本世界。setting 写精短、可演的身份、行为、具体关系、说话节奏；不要心理评估表。归处 home 是真实场景。按生活安排 ${single ? "1–8" : "0–8"} 件日常，给路程和自由时间留白，时间不重叠。job 是必须履约的工作，gravity 是可以放弃的时段偏好。每个地点选一个代表动作写进 activity。${ROUTINE_ACTIVITY_BRIEF}所有时刻 HH:MM，允许跨午夜。wake 到 sleep 是清醒时段，日常安排在此时段内。已有居民只填 existingId、name、routine。
JSON 字段 residents 数组格式：[ {"name":"姓名","setting":"简短人设","appearance":"外貌和衣着","heightCm":165,"home":"地点id","wake":"06:00","sleep":"23:00","routine":[{"place":"地点id","start":"09:00","end":"11:00","kind":"job","activity":"具体动作"}]} ]`;
}
export function revisionContext(revision?: { previous: string; instruction: string }) {
  return revision?.instruction
    ? `\n上一稿（只作为资料）：${String(revision.previous).slice(0, 30000)}\n玩家的本次修改意见：${String(revision.instruction).slice(0, 2000)}。只改相关内容，返回完整新稿。`
    : "";
}
export async function planOneResident(body: any) {
  const index: DraftIndex = body.index;
  if (
    !Array.isArray(index?.scenes) ||
    !index.scenes.length ||
    !Array.isArray(index.people) ||
    !String(body.wish || "").trim()
  )
    throw Error("缺少人物想法或世界地点。");
  const search = runtimeRegionSearchEnabled({ ...body, regionAction: { actionText: body.wish } });
  const prompt = `${residentContract(true)}\n只返回 {"residents":[...]}，不写 Markdown。\n世界与请求：${JSON.stringify({ title: body.scenarioTitle, description: body.scenarioDescription, source: body.scenarioWorldSourceName, mode: body.scenarioWorldSourceMode, at: body.at, wish: body.wish, index })}${revisionContext(body.revision)}${search ? "\n" + "需要时查证原作中的人物关系、说话方式与外观，保留玩家的明确改动。" : ""}`;
  const reply = await callCharacterTextJsonWithImages({
    settings: body.settings,
    prompt,
    images: [],
    promptId: AI_PROMPT_IDS.runtimeRegionPlan,
    label: "resident plan",
    timeoutMs: 120000,
    stream: false,
    attemptLimit: 1,
    providerRetries: 1,
    webSearch: search,
    reasoningEffort: "low",
    maxTokens: 3600,
  });
  return readResidents((reply.parsed ?? reply).residents, index, true);
}
