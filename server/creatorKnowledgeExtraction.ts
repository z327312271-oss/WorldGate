/**
 * Turns research text that the pipeline already paid for into scoped knowledge
 * entries. No new web search happens here: extraction only reorganizes text
 * and sources that an earlier, completed search returned.
 */
import { createHash } from "node:crypto";
import type { CreatorKnowledgeEntry, CreatorKnowledgeScope } from "../shared/creatorKnowledge";
import { normalizeCreatorKnowledgeEntries } from "../shared/creatorKnowledge";

type GenerateJsonFn = (prompt: string, label: string) => Promise<any>;
type Source = { title: string; url: string };
type Target = { id: string; name: string; note?: string };

const RULES = `分类规则：
- type="fact"：研究原文明确写出、并能对应到下方来源编号的内容。sourceIds 填来源编号。
- type="uncertain"：研究原文自己说明不确定、有歧义、未核实，或你无法对应到来源的内容。sourceIds=[]。
- type="author_design"：只有创作者原话明确提出的要求或改动才算，例如“增加某个摊位”。sourceIds=[]。不要把模型推测或常见二创印象记成作者设计。
- 不补充研究原文没有的内容，不改写成更确定的说法。
- subject 是 2–16 字的短主题，同一对象下不重复；content 是 20–160 字的具体说明，只写对后续设计场景、人物或画面有用的内容。
- 只返回一个 JSON 对象，不要 Markdown。`;

function clip(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function stableId(prefix: string, ...parts: string[]) {
  return `${prefix}_${createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 16)}`;
}

function sourceIndex(sources: Source[]) {
  const list = sources.slice(0, 16);
  return {
    list,
    text: list.length ? list.map((source, index) => `s${index + 1}: ${clip(source.title, 120)} ${source.url}`).join("\n") : "（无）",
    resolve: (ids: unknown) => (Array.isArray(ids) ? ids : [])
      .map(id => typeof id === "string" ? list[Number(id.replace(/^s/i, "")) - 1] : undefined)
      .filter((source): source is Source => Boolean(source)),
  };
}

/** Maps model rows onto known scopes; rows for unknown IDs are dropped, not guessed. */
function readRows(
  raw: any,
  scope: CreatorKnowledgeScope,
  targets: Target[] | undefined,
  sources: ReturnType<typeof sourceIndex>,
  prefix: string,
  now: number,
): CreatorKnowledgeEntry[] {
  const rows = Array.isArray(raw?.entries) ? raw.entries : [];
  const byId = new Map((targets || []).map(target => [target.id, target]));
  const byName = new Map((targets || []).map(target => [target.name, target]));
  const entries = rows.slice(0, 240).map((row: any) => {
    const target = targets
      ? byId.get(clip(row?.scopeId, 120)) || byName.get(clip(row?.scopeName, 120))
      : undefined;
    if (targets && !target) return null;
    const subject = clip(row?.subject, 40);
    const content = clip(row?.content, 400);
    return {
      id: stableId(prefix, target?.id || "world", subject, content),
      type: row?.type,
      scope,
      ...(target ? { scopeId: target.id } : {}),
      subject,
      content,
      sources: row?.type === "fact" ? sources.resolve(row?.sourceIds) : [],
      createdAt: now,
    };
  });
  return normalizeCreatorKnowledgeEntries(entries.filter(Boolean));
}

/** Extract world-level facts from the world source research. */
export async function extractWorldKnowledge(params: {
  worldSourceName: string;
  creatorWish?: string;
  researchText: string;
  sources: Source[];
  generateJson: GenerateJsonFn;
}): Promise<CreatorKnowledgeEntry[]> {
  const sources = sourceIndex(params.sources);
  const prompt = `把下面这份世界资料核对结果整理成可复用的资料条目，供后续规划区域、场景和人物时直接查用。
只整理整个世界通用的内容：作品身份与范围、时代与社会、世界规则、生活圈与势力类型、原作边界。具体某个区域、地点或人物的细节不在这里整理。

${RULES}

作品/世界：${clip(params.worldSourceName, 160) || "未指定"}
创作者原话（只用于识别作者设计）：${clip(params.creatorWish, 1800) || "无"}

来源编号：
${sources.text}

研究原文：
${clip(params.researchText, 10000)}

返回：{"entries":[{"type":"fact|uncertain|author_design","subject":"","content":"","sourceIds":["s1"]}]}，最多 16 条。`;
  const raw = await params.generateJson(prompt, "creator knowledge: world");
  return readRows(raw, "world", undefined, sources, "kw", Date.now());
}

/** Extract per-region facts from region research, keyed to the final region IDs. */
export async function extractRegionKnowledge(params: {
  regions: Target[];
  researchText: string;
  sources: Source[];
  creatorWish?: string;
  generateJson: GenerateJsonFn;
}): Promise<CreatorKnowledgeEntry[]> {
  if (!params.regions.length) return [];
  const sources = sourceIndex(params.sources);
  const prompt = `把下面的地点资料核对结果，按区域整理成资料条目。后续生成某个区域的场景时，只会收到该区域的条目。
每条必须属于下方区域清单中的一个区域，scopeId 填该区域的 id。原文与任何区域都对不上的内容不要输出。
重点保留：该区域的身份与归属、代表性场所与可见特征（建筑样式、材质、颜色、地貌）、谁在这里居住或经营、和其他区域已知的联系、命名歧义。

${RULES}

创作者原话（只用于识别作者设计）：${clip(params.creatorWish, 1800) || "无"}

区域清单：
${params.regions.map(region => `- ${region.id}：${clip(region.name, 80)}${region.note ? `（${clip(region.note, 160)}）` : ""}`).join("\n")}

来源编号：
${sources.text}

研究原文：
${clip(params.researchText, 12000)}

返回：{"entries":[{"scopeId":"区域id","type":"fact|uncertain|author_design","subject":"","content":"","sourceIds":["s1"]}]}，每个区域最多 6 条。`;
  const raw = await params.generateJson(prompt, "creator knowledge: regions");
  return readRows(raw, "region", params.regions, sources, "kr", Date.now());
}

/** Extract per-character facts from the identity research each dossier already ran. */
export async function extractCharacterKnowledge(params: {
  characters: Array<Target & { researchText: string; sources: Source[] }>;
  creatorWish?: string;
  generateJson: GenerateJsonFn;
}): Promise<CreatorKnowledgeEntry[]> {
  const withResearch = params.characters.filter(character => character.researchText.trim());
  if (!withResearch.length) return [];
  const allSources = [...new Map(withResearch.flatMap(character => character.sources).map(source => [source.url, source])).values()];
  const sources = sourceIndex(allSources);
  const prompt = `把下面每个人物的资料核对结果，整理成按人物区分的资料条目。后续生成某个人物的档案、设计图和对话时，只会收到这个人自己的条目。
scopeId 填人物 id。只写资料原文支持的内容：身份与职业、外观与服装的可见特征、住所或工作地点、人际关系、说话方式。原文没写的不要补。

${RULES}

创作者原话（只用于识别作者设计）：${clip(params.creatorWish, 1800) || "无"}

来源编号：
${sources.text}

${withResearch.map(character => `【${character.id}：${clip(character.name, 60)}】\n${clip(character.researchText, 2400)}`).join("\n\n")}

返回：{"entries":[{"scopeId":"人物id","type":"fact|uncertain|author_design","subject":"","content":"","sourceIds":["s1"]}]}，每人最多 6 条。`;
  const raw = await params.generateJson(prompt, "creator knowledge: characters");
  return readRows(raw, "character", withResearch, sources, "kc", Date.now());
}
