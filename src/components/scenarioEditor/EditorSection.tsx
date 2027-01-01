import * as React from "react";
import { ChevronDown, Save } from "lucide-react";

type EditorSectionProps = {
  activeSections: readonly string[];
  projectId: string;
  id: string;
  title: string;
  description?: string;
  isOpen: boolean;
  onToggle: () => void;
  onSave?: () => Promise<boolean>;
  saveLabel?: string;
  className?: string;
  style?: React.CSSProperties;
  children: () => React.ReactNode;
};

export const EditorSection = React.memo(function EditorSection({
  projectId,
  id,
  title,
  description,
  isOpen,
  onToggle,
  onSave,
  saveLabel = "保存本栏",
  className = "",
  style,
  children,
}: EditorSectionProps) {
  const [status, setStatus] = React.useState<"idle" | "pending" | "saved" | "failed">("idle");
  const request = React.useRef(0);
  React.useLayoutEffect(() => {
    setStatus("idle");
    return () => { request.current++; };
  }, [projectId]);
  React.useEffect(() => {
    if (status !== "saved") return;
    const timer = window.setTimeout(() => setStatus("idle"), 1400);
    return () => window.clearTimeout(timer);
  }, [status]);

  function edited() {
    // A delayed acknowledgement belongs to the submitted text only.
    request.current++;
    if (status === "pending" || status === "saved") setStatus("idle");
  }
  async function handleSave(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (!onSave) return;
    const version = ++request.current;
    setStatus("pending");
    const saved = await onSave();
    if (request.current === version) setStatus(saved ? "saved" : "failed");
  }
  const label = status === "pending" ? "保存中…" : status === "saved" ? "已保存"
    : status === "failed" ? "未保存，重试" : saveLabel;

  return (
    <section
      className={`overflow-hidden rounded-lg border border-white/10 bg-black/20 ${className}`}
      style={style}
      data-editor-section={id}
      onChangeCapture={edited}
    >
      <div className="group flex w-full items-center gap-2 px-3 py-3 transition hover:bg-white/[0.035]">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
        >
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-white/78 group-hover:text-border-gold">
              {title}
            </span>
            {description && (
              <span className="mt-1 block text-[11px] leading-relaxed text-white/42">
                {description}
              </span>
            )}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-white/42 transition-transform group-hover:text-border-gold ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </button>
        {onSave && (
          <button
            type="button"
            onClick={handleSave}
            disabled={status === "pending"}
            aria-label={label}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-border-gold/25 bg-border-gold/10 px-2 py-1 text-[11px] font-semibold text-border-gold transition hover:bg-border-gold/18"
            title="保存本栏修改到本地世界卡"
          >
            <Save className="h-3 w-3" />
            <span aria-live="polite" className={status === "idle" ? "hidden sm:inline" : ""}>{label}</span>
          </button>
        )}
      </div>
      {status === "failed" && <p role="alert" className="px-3 pb-2 text-xs text-red-200">
        本地世界卡未确认保存。请保留当前页面，重试或另存工程副本。
      </p>}
      {isOpen && <div className="border-t border-white/8 p-3">{children()}</div>}
    </section>
  );
}, (before, after) => {
  // CSS keeps visited panels mounted to preserve their local edits. Hidden
  // panels can catch up with the current draft when they become visible again.
  return before.projectId === after.projectId && before.id === after.id
    && before.isOpen === after.isOpen && !before.activeSections.includes(before.id)
    && !after.activeSections.includes(after.id);
});
