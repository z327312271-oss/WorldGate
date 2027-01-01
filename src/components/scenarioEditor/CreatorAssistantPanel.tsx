import React from "react";
import type { createEditorValue } from "./editorInteraction";
import { Globe2, ImagePlus, MessageSquareText, SendHorizontal, Sparkles, Undo2, X } from "lucide-react";
import type { ScenarioCreatorSession } from "../../types/game";

const sectionLabels: Record<number, string> = {
  1: "世界", 2: "世界", 3: "场景", 4: "人物", 5: "互动",
};

export function CreatorAssistantPanel({
  activeStep,
  session,
  draftStore,
  onSend,
  images,
  onAddImages,
  onRemoveImage,
  onAction,
  actionLabel,
  actionOptions,
  selectedActionOption,
  onActionOptionChange,
  webSearchEnabled,
  onWebSearchChange,
  webSearchLocked = false,
  busy,
  actionDisabled,
  error,
  contextStatus,
  progressText,
  earlierMessages = [],
  onUndo,
  showAction = true,
  mobileOpen = false,
  onMobileClose,
}: {
  activeStep: number;
  session: ScenarioCreatorSession;
  draftStore: ReturnType<typeof createEditorValue<string>>;
  onSend: () => void;
  images: Array<{ id: string; name: string; image: string }>;
  onAddImages: (files: FileList | null) => void;
  onRemoveImage: (id: string) => void;
  onAction: () => void;
  actionLabel: string;
  actionOptions?: Array<{ value: string; label: string }>;
  selectedActionOption?: string;
  onActionOptionChange?: (value: string) => void;
  webSearchEnabled: boolean;
  onWebSearchChange: (enabled: boolean) => void;
  webSearchLocked?: boolean;
  busy: boolean;
  actionDisabled?: (draft: string) => boolean;
  error?: string;
  contextStatus?: string;
  progressText?: string;
  /** RULES G21/G25: the discussion before 「搭建世界」, shown so it reads as one chat. */
  earlierMessages?: Array<{ id: string; role: "user" | "assistant"; content: string }>;
  onUndo?: () => void;
  showAction?: boolean;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}) {
  const draft = React.useSyncExternalStore(draftStore.subscribe, draftStore.read, draftStore.read);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [session.messages.length, busy]);

  return (
    <aside
      id="creator-assistant"
      aria-label="创作对话"
      className={`min-h-0 w-full flex-col border border-white/10 bg-[#0b0c0f] ${
        mobileOpen ? "flex" : "hidden"
      } h-full lg:w-auto`}
    >
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-white/10 px-3">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-border-gold" />
          <h4 className="text-sm font-semibold text-white/84">创作对话</h4>
        </div>
        <div className="flex items-center gap-3">
          {onUndo && <button type="button" onClick={onUndo} disabled={busy}
            aria-label="撤销上次对话修改" title="撤销上次对话修改"
            className="flex h-8 w-8 items-center justify-center rounded text-white/65 hover:bg-white/8 disabled:opacity-30">
            <Undo2 className="h-4 w-4" />
          </button>}
          <span className="text-[10px] text-white/36">{sectionLabels[activeStep] || "创作"}</span>
          {onMobileClose && (
            <button
              type="button"
              onClick={onMobileClose}
              className="flex h-8 w-8 items-center justify-center rounded text-white/52 hover:bg-white/8"
              title="关闭创作对话"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4">
        {session.summary?.content && (
          <details className="border-l-2 border-white/12 pl-3 text-[10px] leading-5 text-white/42">
            <summary className="cursor-pointer select-none text-white/48">较早对话摘要</summary>
            <div className="mt-2 whitespace-pre-wrap text-white/38">{session.summary.content}</div>
          </details>
        )}
        {earlierMessages.map(message => <div key={`earlier-${message.id}`} className={message.role === "user" ? "ml-7" : "mr-7"}>
          <div className="mb-1 text-[9px] text-white/28">{message.role === "user" ? "你" : "AI"}</div>
          <div className={`whitespace-pre-wrap px-3 py-2 text-xs leading-6 ${message.role === "user"
            ? "border border-border-gold/18 bg-border-gold/8 text-white/76" : "border border-white/8 bg-white/[0.025] text-white/66"}`}>{message.content}</div>
        </div>)}
        {earlierMessages.length > 0 && <div className="flex items-center gap-2 py-1 text-[10px] text-white/35">
          <span className="h-px flex-1 bg-white/10" />点了「搭建世界」<span className="h-px flex-1 bg-white/10" /></div>}
        {session.messages.length === 0 && !earlierMessages.length && (
          <div className="py-10 text-center text-xs text-white/30">这里会保留整个创作过程中的对话。</div>
        )}
        {session.messages.map((message) => {
          const isSystemResult = message.kind === "result";
          // The full confirmed plan handed to generation is long and internal; keep it collapsed.
          if (message.role === "user" && message.content.startsWith("【创作者确认的世界方案】")) return (
            <details key={message.id} className="border-l-2 border-white/12 pl-3 text-[11px] text-white/45">
              <summary className="cursor-pointer select-none">已按上面的讨论搭建世界（点开看交给 AI 的完整方案）</summary>
              <div className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap text-white/38">{message.content}</div>
            </details>
          );
          return (
            <div
              key={message.id}
              className={isSystemResult ? "" : message.role === "user" ? "ml-7" : "mr-7"}
            >
              <div className="mb-1 text-[9px] text-white/28">
                {isSystemResult ? "执行结果" : message.role === "user" ? "你" : "AI"}
                {message.step ? ` · ${sectionLabels[message.step] || "创作"}` : ""}
              </div>
              <div
                className={`whitespace-pre-wrap px-3 py-2 text-xs leading-6 ${
                  isSystemResult
                    ? "border-l-2 border-white/12 bg-white/[0.015] text-white/48"
                    : message.role === "user"
                      ? "border border-border-gold/18 bg-border-gold/8 text-white/76"
                      : "border border-white/8 bg-white/[0.025] text-white/66"
                }`}
              >
                {message.content}
              </div>
            </div>
          );
        })}
        {busy && <div role="status" className="mr-7 border border-white/8 bg-white/[0.025] px-3 py-2 text-xs text-white/55">{progressText || "正在处理..."}</div>}
      </div>

      <div className="border-t border-white/10 p-3">
        {!webSearchLocked && <label className="mb-3 flex min-h-8 cursor-pointer items-center justify-between gap-3 border-b border-white/8 pb-3 text-[11px] text-white/52">
          <span className="inline-flex items-center gap-2"><Globe2 className="h-3.5 w-3.5" />允许联网查资料</span>
          <input
            type="checkbox"
            checked={webSearchLocked || webSearchEnabled}
            onChange={(event) => onWebSearchChange(event.target.checked)}
            disabled={busy || webSearchLocked}
            className="h-4 w-4 accent-[#d7b46a]"
          />
        </label>}
        {actionOptions && actionOptions.length > 0 && selectedActionOption && onActionOptionChange && (
          <fieldset className="mb-3">
            <legend className="mb-2 text-[10px] text-white/42">这次修改</legend>
            <div className="grid grid-cols-3 border border-white/10">
              {actionOptions.map((option) => {
                const selected = option.value === selectedActionOption;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onActionOptionChange(option.value)}
                    disabled={busy}
                    aria-pressed={selected}
                    className={`min-h-9 border-r border-white/10 px-2 text-[11px] last:border-r-0 ${
                      selected
                        ? "bg-border-gold/12 font-semibold text-border-gold"
                        : "bg-white/[0.02] text-white/48 hover:bg-white/[0.05] hover:text-white/72"
                    } disabled:opacity-40`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        {(error || contextStatus) && (
          <div className={`mb-2 text-[10px] leading-5 ${error ? "text-red-200/72" : "text-white/38"}`}>
            {error || contextStatus}
          </div>
        )}
        {images.length > 0 && (
          <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
            {images.map((image) => (
              <div key={image.id} className="relative h-16 w-16 shrink-0 overflow-hidden border border-white/12 bg-black/30">
                <img src={image.image} alt={image.name} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => onRemoveImage(image.id)}
                  disabled={busy}
                  title="移除图片"
                  className="absolute right-0 top-0 flex h-6 w-6 items-center justify-center bg-black/75 text-white/65 hover:bg-red-700 hover:text-white disabled:opacity-40"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        <textarea
          rows={3}
          value={draft}
          onChange={(event) => draftStore.set(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              onSend();
            }
          }}
          disabled={busy}
          className="w-full resize-none border border-white/12 bg-[#07080a] px-3 py-2 text-sm leading-6 text-white outline-none focus:border-border-gold/45 disabled:opacity-50"
          placeholder="说说你想确认或修改的内容"
        />
        <div className="mt-2 grid grid-cols-[auto_auto_minmax(0,1fr)] gap-2">
          <label
            className={`inline-flex h-10 w-10 items-center justify-center border border-white/12 bg-white/[0.035] text-white/58 hover:text-white ${busy || images.length >= 3 ? "pointer-events-none opacity-30" : "cursor-pointer"}`}
            title="上传图片给助手查看"
          >
            <ImagePlus className="h-4 w-4" />
            <span className="sr-only">上传图片</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              multiple
              disabled={busy || images.length >= 3}
              className="hidden"
              onChange={(event) => {
                onAddImages(event.currentTarget.files);
                event.currentTarget.value = "";
              }}
            />
          </label>
          <button
            type="button"
            onClick={onSend}
            disabled={busy || (!draft.trim() && images.length === 0)}
            title="发送创作要求"
            className="inline-flex h-10 w-10 items-center justify-center border border-white/12 bg-white/[0.035] text-white/58 hover:text-white disabled:opacity-30"
          >
            <SendHorizontal className="h-4 w-4" />
            <span className="sr-only">发送</span>
          </button>
          {showAction && <button
            type="button"
            onClick={onAction}
            disabled={busy || actionDisabled?.(draft)}
            className="inline-flex min-h-10 min-w-0 items-center justify-center gap-2 border border-border-gold/30 bg-border-gold/10 px-3 text-xs font-semibold text-border-gold disabled:opacity-30"
          >
            <Sparkles className={`h-3.5 w-3.5 ${busy ? "animate-pulse" : ""}`} />
            <span className="truncate">{actionLabel}</span>
          </button>}
        </div>
      </div>
    </aside>
  );
}
