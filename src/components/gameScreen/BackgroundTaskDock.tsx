import { Check, ChevronRight, Minimize2, RefreshCcw, X } from "lucide-react";
import type { BackgroundGenerationTask } from "../../types/game";
import { playUiSound } from "../../lib/uiFeedback";
import { getBackgroundTaskKindLabel, getBackgroundTaskStatusLabel } from "./uiPresentation";

type TaskStats = { generating: number; ready: number; failed: number };

const formatDuration = (value: number) => value >= 1000 ? `${(value / 1000).toFixed(1)}秒` : `${value}毫秒`;
const formatBytes = (value: number) => value >= 1024 * 1024
  ? `${(value / 1024 / 1024).toFixed(2)} MB`
  : `${Math.max(0, Math.round(value / 1024))} KB`;

const generationPhaseLabels = {
  "scene-image": "场景图",
  "character-design": "人物设计",
  "character-state-package": "人物状态包",
  "fixed-object-placement": "固定物定位",
  "route-placement": "路线定位",
} as const;

type BackgroundTaskDockProps = {
  tasks: BackgroundGenerationTask[];
  stats: TaskStats;
  collapsed: boolean;
  open: boolean;
  onExpand: () => void;
  onToggle: () => void;
  onCollapse: () => void;
  onFocus: (task: BackgroundGenerationTask) => void;
  onDismiss: (task: BackgroundGenerationTask) => void;
};

// 任务标题是开始时写的「…结算中」；做完或失败后显示时按状态改口，旧存档里的任务也一样，不会看起来像卡住。
function displayTaskLabel(task: BackgroundGenerationTask) {
  const label = String(task.label || "");
  if (task.status === "ready") return label.replace(/结算中$/, "已结算");
  if (task.status === "failed") return label.replace(/结算中$/, "结算失败");
  return label;
}

export function BackgroundTaskDock({ tasks, stats, collapsed, open, onExpand, onToggle, onCollapse, onFocus, onDismiss }: BackgroundTaskDockProps) {
  if (!tasks.length) return null;
  const latestTask = tasks[0];
  const hasGeneratingTask = stats.generating > 0;
  const headerSubtitle = latestTask ? `${getBackgroundTaskKindLabel(latestTask.kind)} · ${displayTaskLabel(latestTask)}` : "暂无后台任务";
  const compactStatusLabel = stats.generating > 0
    ? `进行中 ${stats.generating}`
    : stats.ready > 0
      ? `完成 ${stats.ready}`
      : stats.failed > 0
        ? `失败 ${stats.failed}`
        : `${tasks.length} 项`;

  if (collapsed) {
    return (
      <div className="wg-background-task-compact pointer-events-none absolute z-[46]" data-testid="background-task-compact">
        <button type="button" onClick={(event) => { event.stopPropagation(); playUiSound("open"); onExpand(); }} className="wg-background-task-compact-button pointer-events-auto" title="展开后台任务">
          <RefreshCcw className={`h-3.5 w-3.5 shrink-0 text-border-gold ${hasGeneratingTask ? "animate-spin" : ""}`} />
          <span className="wg-background-task-compact-text">
            <span className="wg-background-task-compact-label">后台</span>
            <span className="wg-background-task-compact-status">{compactStatusLabel}</span>
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="wg-background-task-dock pointer-events-none absolute left-4 top-[176px] z-[46] w-[min(380px,calc(100%-2rem))]" data-testid="background-task-dock">
      <div className="wg-background-task-panel wg-task-dock-v2 pointer-events-auto overflow-hidden border text-left text-stone-100">
        <div className="wg-background-task-header-row wg-task-dock-v2__header flex items-stretch"><span className="wg-task-dock-v2__mark" />
          <button type="button" onClick={(event) => { event.stopPropagation(); playUiSound("select"); onToggle(); }} className="wg-background-task-header flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left transition hover:bg-white/6" title={open ? "收起任务列表" : "展开任务列表"}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border-gold/24 bg-border-gold/10">
              <RefreshCcw className={`h-3.5 w-3.5 text-border-gold ${hasGeneratingTask ? "animate-spin" : ""}`} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-stone-100/88">后台任务<span className="rounded border border-white/10 bg-white/6 px-1.5 py-0.5 text-[9px] tracking-normal text-white/52">{tasks.length}</span></span>
              <span className="mt-0.5 block truncate text-[10px] text-white/46">{headerSubtitle}</span>
            </span>
            <span className="hidden shrink-0 items-center gap-1 text-[9px] text-white/44 sm:flex">
              {stats.generating > 0 && <span>进行中 {stats.generating}</span>}
              {stats.ready > 0 && <span>完成 {stats.ready}</span>}
              {stats.failed > 0 && <span>失败 {stats.failed}</span>}
            </span>
            <ChevronRight className={`h-4 w-4 shrink-0 text-white/45 transition-transform ${open ? "rotate-90" : ""}`} />
          </button>
          <button type="button" onClick={(event) => { event.stopPropagation(); playUiSound("close"); onCollapse(); }} className="wg-background-task-collapse-button inline-flex w-9 shrink-0 items-center justify-center border-l border-white/10 text-white/46 transition hover:bg-white/7 hover:text-border-gold" title="折叠后台任务" aria-label="折叠后台任务">
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {open && (
          <div className="wg-background-task-list max-h-[min(52dvh,420px)] space-y-1.5 overflow-y-auto border-t border-white/10 p-2">
            {tasks.map((task) => {
              const generating = task.status === "generating";
              const ready = task.status === "ready";
              const Icon = generating ? RefreshCcw : ready ? Check : X;
              const tone = generating
                ? "border-cyan-100/18 bg-cyan-950/26 text-cyan-50 hover:border-cyan-100/34"
                : ready
                  ? "border-emerald-100/18 bg-emerald-950/26 text-emerald-50 hover:border-emerald-100/34"
                  : "border-red-100/20 bg-red-950/30 text-red-50 hover:border-red-100/38";
              return (
                <div key={task.id} className={`wg-task-dock-v2__item flex w-full max-w-full flex-wrap items-start gap-2 border px-2.5 py-2 text-left transition ${tone}`} data-testid={`background-task-${task.status}`} title={task.message || "点击定位到任务来源场景"}>
                  <button type="button" className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={(event) => { event.stopPropagation(); playUiSound(task.status === "failed" ? "error" : "select"); onFocus(task); }} title="定位到任务来源场景">
                    <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${generating ? "animate-spin" : ""}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold"><span className="shrink-0 text-white/52">{getBackgroundTaskKindLabel(task.kind)}</span><span className="min-w-0 truncate">{displayTaskLabel(task)}</span></span>
                      <span className="mt-0.5 block truncate text-[10px] opacity-[0.66]">{getBackgroundTaskStatusLabel(task.status)}{task.message ? ` · ${task.message}` : ""}</span>
                      <span className="mt-0.5 block truncate text-[9px] opacity-[0.44]">来源：{task.sourceSceneTitle || "当前场景"}</span>
                    </span>
                  </button>
                  <button type="button" className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/10 bg-black/18 text-white/58 transition hover:border-white/26 hover:bg-white/10 hover:text-white" title={generating ? "取消任务" : "移除记录"} aria-label={generating ? "取消任务" : "移除记录"} onClick={(event) => { event.stopPropagation(); playUiSound(generating ? "close" : "select"); onDismiss(task); }}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                  {Boolean(task.providerTrace?.length) && (
                    <details className="basis-full border-t border-white/10 pt-1.5 text-[9px] text-white/62" onClick={(event) => event.stopPropagation()}>
                      <summary className="cursor-pointer select-none text-white/70">
                        请求耗时明细 · {task.providerTrace!.length} 次供应商请求
                      </summary>
                      <div className="mt-1.5 max-h-52 space-y-1 overflow-y-auto">
                        {task.providerTrace!.map((trace) => {
                          const queueMs = Math.max(0, (trace.sentAt || trace.queueStartedAt) - trace.queueStartedAt);
                          const responseMs = Math.max(0, (trace.firstResponseAt || trace.sentAt || trace.queueStartedAt) - (trace.sentAt || trace.queueStartedAt));
                          const bodyMs = Math.max(0, (trace.completedAt || trace.firstResponseAt || trace.queueStartedAt) - (trace.firstResponseAt || trace.sentAt || trace.queueStartedAt));
                          return (
                            <div key={trace.id} className="rounded border border-white/8 bg-black/16 px-1.5 py-1">
                              <div className="truncate text-white/78">{trace.label} · {trace.provider} · {trace.keySlot}</div>
                              <div className="mt-0.5 text-white/48">
                                {trace.model || "未返回模型名"} · 上传 {formatBytes(trace.uploadBytes)} · 排队 {formatDuration(queueMs)} · 首响 {formatDuration(responseMs)} · 收完 {formatDuration(bodyMs)}
                              </div>
                              <div className="mt-0.5 text-white/42">
                                第 {trace.attempt}/{trace.maxAttempts} 次 · {trace.httpStatus || trace.status}{trace.error ? ` · ${trace.error}` : ""}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </details>
                  )}
                  {Boolean(task.generationTimings?.length) && (
                    <details className="basis-full border-t border-white/10 pt-1.5 text-[9px] text-white/62" onClick={(event) => event.stopPropagation()}>
                      <summary className="cursor-pointer select-none text-white/70">
                        阶段耗时 · {task.generationTimings!.length} 项
                      </summary>
                      <div className="mt-1.5 max-h-44 space-y-1 overflow-y-auto">
                        {task.generationTimings!.map((timing) => (
                          <div key={`${timing.phase}:${timing.key}:${timing.startedAt}`} className="rounded border border-white/8 bg-black/16 px-1.5 py-1">
                            <div className="truncate text-white/78">{generationPhaseLabels[timing.phase]} · {timing.key}</div>
                            <div className="mt-0.5 text-white/48">总耗时 {formatDuration(Math.max(0, timing.finishedAt - timing.startedAt))}</div>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
