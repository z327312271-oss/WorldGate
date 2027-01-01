export const CREATOR_RESEARCH_TASKS: Record<string, string> = {
  "/api/creator-studio-region": "创作台新增区域",
  "/api/creator-new-layer-region": "创作台新层区域",
  "/api/generate-creative-world-plan": "世界概览",
  "/api/revise-creative-world-plan": "修改世界概览",
  "/api/apply-creative-world-plan": "整理世界基础",
  "/api/creator-assistant-chat": "创作对话",
  "/api/generate-map-region-plan": "区域规划",
  "/api/generate-connected-region-plan": "区域规划",
  "/api/generate-map-blueprint-draft": "地点与连接",
  "/api/expand-map-region-locations": "展开区域地点",
  "/api/expand-map-world-locations": "展开世界地点",
  "/api/generate-location-visual-briefs": "场景画面说明",
  "/api/generate-illustrated-map-visual-briefs": "地图画面说明",
  "/api/generate-character-roster": "人物名单",
  "/api/generate-character-location-plan": "人物活动地点",
  "/api/generate-character-dossier": "人物档案",
  "/api/generate-character-dossiers": "人物档案批次",
  "/api/plan-character-portrait-variants": "立绘差分设计",
  "/api/plan-character-portrait-library": "立绘动作与情绪设计",
  "/api/plan-creator-region-character-actions": "人物入景动作",
};

export type CreatorResearchSource = { title: string; url: string };
export type CreatorResearchStatus =
  | "completed" | "not_used" | "unconfirmed" | "failed" | "unavailable";
export type CreatorResearchRecord = {
  id: string;
  task: string;
  createdAt: number;
  status: CreatorResearchStatus;
  sources: CreatorResearchSource[];
  /** An excerpt of model output, not a verified copy of the cited pages. */
  excerpt?: string;
};
export type CreatorResearchContext = {
  projectId: string;
  worldSourceMode?: string;
  worldSourceName?: string;
  /** Project-level opt-out. Undefined preserves legacy callers and means enabled. */
  allowWebSearch?: boolean;
  records: CreatorResearchRecord[];
  /** Categorized knowledge entries extracted from research and author designs. */
  creatorKnowledge?: import("../../shared/creatorKnowledge").CreatorKnowledgeEntry[];
};

/** What the server returns with each creator request. */
export type CreatorResearchReport = {
  projectId?: string;
  records?: unknown;
  /** New knowledge entries found during the request, to merge into the project. */
  knowledge?: unknown;
};

export function safeResearchUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    return url.href;
  } catch {
    return "";
  }
}

export function normalizeResearchSources(value: unknown, limit = 12): CreatorResearchSource[] {
  const sources = new Map<string, CreatorResearchSource>();
  for (const source of Array.isArray(value) ? value.slice(0, 100) : []) {
    const url = safeResearchUrl(source?.url);
    if (!url || sources.has(url)) continue;
    sources.set(url, { url, title: String(source?.title || "参考来源").slice(0, 160) });
    if (sources.size >= limit) break;
  }
  return [...sources.values()];
}

export function mergeCreatorResearch(...groups: unknown[]): CreatorResearchRecord[] {
  const byId = new Map<string, CreatorResearchRecord>();
  for (const group of groups) {
    for (const item of Array.isArray(group) ? group.slice(-60) : []) {
      if (!item?.id || !Number.isFinite(item.createdAt) ||
        !["completed", "not_used", "unconfirmed", "failed", "unavailable"].includes(item.status)) continue;
      byId.set(String(item.id).slice(0, 100), {
        id: String(item.id).slice(0, 100),
        task: String(item.task || "创作任务").slice(0, 100),
        createdAt: item.createdAt,
        status: item.status,
        sources: normalizeResearchSources(item.sources),
        excerpt: item.status === "completed" ? String(item.excerpt || "").slice(0, 1600) : undefined,
      });
    }
  }
  // Keep useful research even after many local-only tasks.
  const all = [...byId.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const keep = new Set([
    ...all.filter((item) => item.status === "completed").slice(-8),
    ...all.slice(-12),
  ]);
  return all.filter((item) => keep.has(item));
}

export const CREATOR_RESEARCH_STATUS_LABELS: Record<CreatorResearchStatus, string> = {
  completed: "已完成搜索",
  not_used: "模型本次未调用搜索",
  unconfirmed: "供应商未返回完整搜索记录",
  failed: "搜索失败，未完成核实",
  unavailable: "当前供应商不支持搜索",
};
