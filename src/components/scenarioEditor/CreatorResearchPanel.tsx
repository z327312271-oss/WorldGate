import { Globe2, LoaderCircle } from "lucide-react";
import {
  CREATOR_RESEARCH_STATUS_LABELS,
  mergeCreatorResearch,
  type CreatorResearchRecord,
} from "../../lib/creatorResearch";

export function CreatorResearchPanel({ records, pending, expanded = false }: {
  records: CreatorResearchRecord[];
  pending: number;
  expanded?: boolean;
}) {
  const history = mergeCreatorResearch(records).reverse();
  const latest = history[0];
  return (
    <details open={expanded} className="border-b border-white/10 py-3 text-xs text-white/60" data-testid="creator-research">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
        <Globe2 className="h-4 w-4 shrink-0 text-emerald-300/80" />
        <span>资料检索 · 自动</span>
        <span className="inline-flex items-center gap-2 text-[11px] text-white/40" role="status">
          {pending > 0 ? <><LoaderCircle className="h-3 w-3 animate-spin" />{pending} 个任务处理中</>
            : latest ? CREATOR_RESEARCH_STATUS_LABELS[latest.status] : "尚无检索记录"}
        </span>
        <span className="ml-auto text-[11px] text-white/40">记录与来源</span>
      </summary>
      <div className="mt-3 max-h-56 space-y-3 overflow-y-auto">
        {history.length === 0 && <p className="text-white/35">暂无记录</p>}
        {history.map((record) => (
          <section key={record.id} className="border-l border-white/15 pl-3">
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              <span>{record.task}</span>
              <span className={["failed", "unavailable"].includes(record.status) ? "text-amber-200" : "text-white/45"}>
                {CREATOR_RESEARCH_STATUS_LABELS[record.status]}
              </span>
              <time className="text-white/30">{new Date(record.createdAt).toLocaleString("zh-CN")}</time>
            </p>
            {record.status === "completed" && !record.sources.length && (
              <p className="mt-1 text-white/40">供应商未返回来源链接</p>
            )}
            {record.sources.map((source) => (
              <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer"
                className="mt-1 block break-words text-sky-200/80 underline underline-offset-2">
                {source.title} · {new URL(source.url).hostname}
              </a>
            ))}
          </section>
        ))}
      </div>
    </details>
  );
}
