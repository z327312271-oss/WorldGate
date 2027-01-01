import { Globe, Layers, Loader2, Sparkles, X } from "lucide-react";
import type { GeneratedWorldShareMode } from "../lib/generatedWorldShare";

export type WorldExportModalProps = {
  open: boolean;
  title: string;
  subtitle?: string;
  sceneCount?: number;
  characterCount?: number;
  mapTileCount?: number;
  canExportWithProgress: boolean;
  busy: boolean;
  progressText?: string | null;
  error?: string | null;
  notice?: string | null;
  publishTestId?: string;
  onExport: (mode: GeneratedWorldShareMode) => void;
  onPublish?: () => void;
  onClose: () => void;
};

export function WorldExportModal({
  open,
  title,
  subtitle,
  sceneCount,
  characterCount,
  mapTileCount,
  canExportWithProgress,
  busy,
  progressText,
  error,
  notice,
  publishTestId,
  onExport,
  onPublish,
  onClose,
}: WorldExportModalProps) {
  if (!open) return null;

  const stats: string[] = [];
  if (typeof sceneCount === "number" && sceneCount > 0) stats.push(`${sceneCount} 场景`);
  if (typeof characterCount === "number" && characterCount > 0) stats.push(`${characterCount} 人物`);
  if (typeof mapTileCount === "number" && mapTileCount > 0) stats.push(`${mapTileCount} 地图块`);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/72 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!busy) onClose();
      }}
      data-testid="world-export-modal"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border-gold/30 bg-[#0c0e14]/96 shadow-[0_28px_80px_rgba(0,0,0,0.75)] backdrop-blur-xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div className="min-w-0">
            <h3 className="font-serif text-lg font-medium tracking-[0.08em] text-[#f4e7cb]">
              导出世界包
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-white/60">
              <span className="truncate font-medium text-white/85">{title}</span>
              {subtitle && <span className="text-white/40">· {subtitle}</span>}
              {stats.length > 0 && (
                <span className="text-border-gold/80">· {stats.join(" / ")}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="关闭导出窗口"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-white/60 transition hover:border-border-gold/45 hover:text-border-gold disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-3 px-6 py-5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onExport("world_only")}
            data-testid="export-mode-clean"
            className="group flex w-full items-start gap-3.5 rounded-lg border border-border-gold/35 bg-border-gold/[0.08] p-4 text-left transition hover:border-border-gold/75 hover:bg-border-gold/[0.15] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-gold/35 bg-border-gold/14 text-border-gold">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#f5e7c9]">
                  导出干净世界
                </span>
                <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-border-gold/85">
                  .worldgate
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-white/60">
                打包完整场景、3D 地图、人物立绘与设定，不包含聊天记录；导入后可直接从起点探索，或进入创作台继续编辑。
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={busy || !canExportWithProgress}
            onClick={() => onExport("with_current_state")}
            data-testid="export-mode-with-progress"
            className="group flex w-full items-start gap-3.5 rounded-lg border border-white/14 bg-white/[0.03] p-4 text-left transition hover:border-border-gold/55 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/14 bg-white/[0.05] text-white/75 group-hover:text-border-gold">
              <Layers className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white/90">
                  连同当前进度一起导出
                </span>
                <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-white/60">
                  .worldgate
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-white/55">
                {canExportWithProgress
                  ? "除完整世界外，一并打包你当前所在位置、对话记忆、人物关系、背包与时间；别人导入打开就是你玩到的这一刻。"
                  : "当前世界还没有游玩存档，可先选择上方「导出干净世界」。"}
              </p>
            </div>
          </button>

          {busy && (
            <div
              className="flex items-center gap-2.5 rounded-lg border border-border-gold/25 bg-border-gold/[0.06] px-3.5 py-2.5 text-xs text-amber-100/90"
              data-testid="world-export-progress"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-border-gold" />
              <span>{progressText || "正在打包世界素材，请稍候…"}</span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-400/30 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-100/90">
              {error}
            </div>
          )}

          {notice && (
            <div className="rounded-lg border border-emerald-300/30 bg-emerald-950/35 px-3.5 py-2.5 text-xs text-emerald-100/90">
              {notice}
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-white/40">
            所有图片与深度图会以真实文件打进压缩包，并自动剔除本机 API 密钥与隐私配置。
          </p>
        </div>

        {/* Footer */}
        {onPublish && (
          <div className="flex items-center justify-between border-t border-white/10 bg-black/25 px-6 py-3">
            <span className="text-[11px] text-white/45">也可以直接分享到公共世界列表</span>
            <button
              type="button"
              disabled={busy || !canExportWithProgress}
              onClick={onPublish}
              data-testid={publishTestId}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/14 bg-white/[0.04] px-3 py-1.5 text-xs text-white/75 transition hover:border-border-gold/45 hover:text-amber-100 disabled:opacity-40"
            >
              <Globe className="h-3.5 w-3.5" />
              发布到公共世界
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
