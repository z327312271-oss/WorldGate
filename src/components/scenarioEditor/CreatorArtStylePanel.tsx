import React from "react";
import { Check, ImageIcon, Map, Maximize2, Pencil, Sparkles, Trash2, Upload, Users, X } from "lucide-react";

export type ArtStyleTab = "scene" | "character" | "map";
export type ArtStyleSection = {
  prompt: string;
  onPromptChange: (value: string) => void;
  onSave: () => void;
  images: Array<{ id: string; image: string; name: string }>;
  onUpload: (files: FileList | null) => void;
  onSelect?: (id: string) => void;
  onRemove: (id: string) => void;
  onGenerate?: () => void;
  generating?: boolean;
};

const tabs = [
  { id: "scene" as const, label: "场景", Icon: ImageIcon },
  { id: "character" as const, label: "人物", Icon: Users },
  { id: "map" as const, label: "大地图", Icon: Map },
];

export function CreatorArtStylePanel({
  tab,
  onTabChange,
  sections,
  busy,
  error,
  onPreview,
}: {
  tab: ArtStyleTab;
  onTabChange: (tab: ArtStyleTab) => void;
  sections: Record<ArtStyleTab, ArtStyleSection>;
  busy: boolean;
  error?: string;
  onPreview: (image: { src: string; title: string }) => void;
}) {
  const id = React.useId();
  const section = sections[tab];
  const label = tabs.find((item) => item.id === tab)!.label;
  return (
    <section className="min-w-0 border-y border-white/10 py-4" data-testid="creator-art-style-panel">
      <h5 className="mb-3 text-sm font-semibold text-white/85">画风与参考</h5>
      <div role="tablist" aria-label="画风类别" className="flex border-b border-white/12">
        {tabs.map(({ id: key, label: name, Icon }, index) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`${id}-${key}`}
            aria-selected={tab === key}
            aria-controls={`${id}-content`}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => onTabChange(key)}
            onKeyDown={(event) => {
              const next = event.key === "ArrowRight" ? (index + 1) % tabs.length
                : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length
                  : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
              if (next < 0) return;
              event.preventDefault();
              onTabChange(tabs[next].id);
              document.getElementById(`${id}-${tabs[next].id}`)?.focus();
            }}
            className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 border-b-2 px-2 text-xs sm:flex-none sm:px-5 ${tab === key ? "border-cyan-200 text-cyan-100" : "border-transparent text-white/45 hover:text-white/80"}`}
          >
            <Icon className="h-4 w-4 shrink-0" />{name}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-content`} aria-labelledby={`${id}-${tab}`} className="min-w-0 pt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`${id}-prompt`} className="text-xs font-medium text-white/70">{label}画风文字</label>
          <span className="text-[11px] text-cyan-100/60">生图输入 · 文字{tab === "character" ? " + 当前参考图" : tab === "map" ? " + 首块参考图" : ""}</span>
        </div>
        <textarea
          id={`${id}-prompt`}
          value={section.prompt}
          onChange={(event) => section.onPromptChange(event.target.value)}
          onBlur={section.onSave}
          disabled={busy}
          rows={5}
          className="block min-h-32 w-full resize-y rounded border border-white/12 bg-black/20 px-3 py-2 text-xs leading-6 text-white outline-none focus:border-cyan-200/50 disabled:opacity-50"
          data-testid={`creator-${tab}-art-direction`}
        />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-white/55">{tab === "scene" ? "效果预览 · 不发送" : tab === "map" ? "首块地图画风参考 · 可选" : "人物画风参考 · 可选"}</span>
          <div className="flex flex-wrap gap-2">
            <label className={`inline-flex min-h-9 items-center gap-1.5 rounded border border-white/12 px-3 text-xs text-white/65 ${busy ? "opacity-40" : "cursor-pointer hover:bg-white/5"}`}>
              <Upload className="h-3.5 w-3.5" />{tab === "scene" ? "添加预览" : "上传参考"}
              <input
                type="file"
                accept="image/*"
                multiple={tab === "scene"}
                disabled={busy}
                aria-label={`上传${label}${tab === "scene" ? "预览" : "画风参考"}`}
                className="sr-only"
                onChange={(event) => {
                  section.onUpload(event.currentTarget.files);
                  event.currentTarget.value = "";
                }}
              />
            </label>
            {section.onGenerate && (
              <button
                type="button"
                onClick={section.onGenerate}
                disabled={busy || !section.prompt.trim()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded border border-cyan-200/20 px-3 text-xs text-cyan-100/80 hover:bg-cyan-200/5 disabled:opacity-40"
                data-testid={`creator-generate-${tab}-style-reference`}
              >
                <Sparkles className={`h-3.5 w-3.5 ${section.generating ? "animate-pulse" : ""}`} />
                {section.generating ? "生成中" : tab === "scene" ? "生成预览" : "生成候选"}
              </button>
            )}
          </div>
        </div>
        <div className="mt-3 flex min-h-44 gap-3 overflow-x-auto pb-2">
          {section.images.map((image, index) => {
            const selected = tab !== "scene" && index === 0;
            const selectable = tab === "character";
            return (
              <div key={image.id} className={`relative h-44 shrink-0 overflow-hidden rounded border ${tab === "character" ? "w-28" : "w-44"} ${selected ? "border-cyan-200/60" : "border-white/12"}`}>
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={selectable ? selected : undefined}
                  aria-label={selectable ? `采用画风：${image.name}` : `查看预览：${image.name}`}
                  onClick={() => selectable ? section.onSelect?.(image.id) : onPreview({ src: image.image, title: image.name })}
                  className="h-full w-full bg-white/[0.06] disabled:opacity-60"
                  title={selectable ? "设为当前画风" : "查看预览"}
                >
                  <img src={image.image} alt={image.name} className="h-full w-full object-contain" draggable={false} />
                </button>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-7 items-center gap-1 bg-black/80 px-2 text-[10px] text-white/80">
                  {selected && <Check className="h-3 w-3 text-cyan-200" />}
                  {tab === "scene" ? "仅预览" : selected ? "当前采用" : "候选"}
                </div>
                <button type="button" onClick={() => onPreview({ src: image.image, title: image.name })} title="查看大图" aria-label={`查看大图：${image.name}`} className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center bg-black/80 text-white/75 hover:text-white">
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button type="button" disabled={busy} onClick={() => section.onRemove(image.id)} title="移除图片" aria-label={`移除图片：${image.name}`} className="absolute right-0 top-0 flex h-8 w-8 items-center justify-center bg-black/75 text-white/65 hover:text-red-200 disabled:opacity-30">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
          {!section.images.length && <div className="flex min-h-44 w-full items-center justify-center border border-dashed border-white/10 text-xs text-white/30">{tab === "scene" ? "暂无预览" : "未选择参考图"}</div>}
        </div>
        {error && <p role="alert" className="mt-2 text-xs text-red-200">{error}</p>}
      </div>
    </section>
  );
}

export function CreatorArtStyleShortcut({ label, prompt, image, onOpen }: {
  label: string; prompt: string; image?: string; onOpen: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 border-y border-white/10 py-3">
      {image && <img src={image} alt={`${label}当前参考`} className="h-16 w-14 shrink-0 rounded border border-white/10 bg-white/5 object-contain" />}
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-white/75">{label}</div>
        <p className="mt-1 line-clamp-2 break-words text-xs leading-5 text-white/45">{prompt || "未填写"}</p>
      </div>
      <button type="button" onClick={onOpen} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded border border-white/12 px-2.5 text-xs text-white/70 hover:bg-white/5">
        <Pencil className="h-3.5 w-3.5" />修改画风
      </button>
    </div>
  );
}

export function CreatorArtStyleDialog({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onClose(); }} className="m-auto max-h-[90dvh] w-[min(46rem,calc(100%_-_2rem))] overflow-y-auto rounded-lg border border-white/15 bg-[#101215] p-4 text-white backdrop:bg-black/70" aria-label="画风与参考">
      <div className="flex justify-end">
        <button type="button" onClick={onClose} title="关闭画风设置" aria-label="关闭画风设置" className="flex h-9 w-9 items-center justify-center rounded hover:bg-white/10"><X className="h-4 w-4" /></button>
      </div>
      {children}
    </dialog>
  );
}
