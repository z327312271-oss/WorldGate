import { CheckCircle2, Circle, LoaderCircle, Sparkles } from "lucide-react";

export function CreatorWorldDesignProgress({ active, foundationDone, catalogDone, complete, error,
  busy, disabled, resume, regionCount, mapDraftSaved = false, mapDone = false,
  locationsDone = false, completedSceneRegions = 0, connectedPlanning = false, buttonLabel, onGenerate }: {
  active: "foundation" | "catalog" | "map" | "locations" | "connections" | null;
  foundationDone: boolean; catalogDone: boolean; complete: boolean;
  error?: string; busy: boolean; disabled: boolean; resume: boolean; regionCount: number;
  mapDraftSaved?: boolean;
  mapDone?: boolean;
  locationsDone?: boolean;
  completedSceneRegions?: number;
  connectedPlanning?: boolean;
  buttonLabel?: string;
  onGenerate: () => void;
}) {
  const steps = connectedPlanning ? [
    { id: "foundation", label: "世界基础", done: foundationDone },
    { id: "catalog", label: "区域与通路", done: mapDone || complete },
    { id: "locations", label: "场景与连接", done: locationsDone || complete },
    { id: "check", label: "白模检查", done: complete },
  ] : [
    { id: "foundation", label: "世界基础", done: foundationDone },
    { id: "catalog", label: "区域清单", done: catalogDone },
    { id: "map", label: "区域地图", done: mapDone || complete },
    { id: "locations", label: "具体场景", done: locationsDone || complete },
    { id: "connections", label: "场景连接", done: complete },
    { id: "check", label: "白模检查", done: complete },
  ];
  return <div className="shrink-0 border-b border-white/10 px-3 py-2" data-testid="creator-world-design-progress">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <ol className={`grid min-w-0 flex-1 gap-x-3 gap-y-2 ${connectedPlanning ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3 sm:grid-cols-6"}`} aria-label="世界设计进度">
        {steps.map(step => {
          const running = active === step.id && busy;
          const Icon = running ? LoaderCircle : step.done ? CheckCircle2 : Circle;
          return <li key={step.id} className={`flex min-w-0 items-center gap-1.5 text-[11px] ${running ? "text-sky-200" : step.done ? "text-emerald-200" : "text-white/35"}`}>
            <Icon size={14} className={`shrink-0 ${running ? "animate-spin" : ""}`} />
            <span>{step.label}<span className="block text-[10px] opacity-70">
              {step.id === "locations" && regionCount > 0 && (mapDone || running)
                ? `${completedSceneRegions}/${regionCount} 个区域`
                : step.id === "map" && mapDraftSaved && !complete
                ? running ? "正在修正连接" : "风貌已保存，连接待修"
                : running ? "正在生成" : step.done ? step.id === "catalog" && regionCount ? `${regionCount} 个区域` : "已完成" : "等待"}
            </span></span>
          </li>;
        })}
      </ol>
      <button type="button" onClick={onGenerate} disabled={disabled || busy}
        data-testid="creator-generate-world-design"
        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded border border-border-gold/30 bg-border-gold/10 px-3 text-xs text-border-gold disabled:opacity-40">
        <Sparkles size={15} />{busy ? "设计中" : buttonLabel || (resume ? "继续世界设计" : complete ? "重新设计世界" : "生成世界")}
      </button>
    </div>
    {error && <p role="alert" className="mt-2 text-xs leading-5 text-red-200">{error}</p>}
  </div>;
}
