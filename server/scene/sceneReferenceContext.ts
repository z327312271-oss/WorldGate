import { creatorPlanningSearchPolicy } from "../../shared/creatorSearchPolicy";
import { formatKnowledgeForPrompt, knowledgeEntriesOf, knowledgePromptSection, type CreatorKnowledgeSource } from "../../shared/creatorKnowledge";

/** Supply established world facts and only the places relevant to this entrance.
 * The planner can look up gaps, but a web picture is never an entrance or style reference. */
export const SCENE_LOOKUP_GUIDANCE = "优先使用作者的改动、现有入口和已知资料。只在原作地标或现实地点的外观、空间与用途拿不准时，按需查有出处的描述和图片说明。不把推测写成原作，不在场景正文里写网址或检索经过。";

export function sceneReferenceContext(knowledge: CreatorKnowledgeSource, place: string, search: boolean) {
  const entries = knowledgeEntriesOf(knowledge).filter(entry => !entry.supersededAt && entry.scope !== "character");
  const local = entries.filter(entry => entry.scope !== "world" && entry.subject.length > 1 && place.includes(entry.subject));
  const existing = knowledgePromptSection(formatKnowledgeForPrompt([...local, ...entries.filter(entry => entry.scope === "world")], 2400));
  const advice = search ? SCENE_LOOKUP_GUIDANCE : "";
  return [existing, advice].filter(Boolean).join("\n");
}

/** No extra polling. Only a new, player-requested expansion with an explicit
 * project opt-in may offer the search tool on the first planning turn. */
export function runtimeRegionSearchEnabled(body: any) {
  if (body?.allowWebSearch !== true || body?.creatorResearch?.allowWebSearch === false || body?.settings?.textApiType !== "custom") return false;
  const instruction = String(body.regionAction?.actionText || "");
  const policy = creatorPlanningSearchPolicy(instruction);
  if (policy === "off") return false;
  if (body.scenarioWorldSourceMode === "fanwork" && String(body.scenarioWorldSourceName || "").trim()) return true;
  return policy === "required" || /查一下|参考现实|参考原作|按原作|按实景/.test(instruction);
}
