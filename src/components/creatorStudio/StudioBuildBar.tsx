import React from "react";
import { Archive, Layers, Link2, X } from "lucide-react";
import { STUDIO_TILE_COLORS, type StudioVerticalSlot } from "../gameScreen/studioMap3D";

// RULES G27/G28: the building controls that sit on top of the 3D map —
// link buttons, reachability, slot bar, and the small forms for a new region
// or a new layer. The map itself handles "+" cells, dragging and tags.

export type StudioCell = { x: number; y: number };
export type StudioAddLayerInput = {
  name: string; kind: "upper" | "underground" | "interior" | "special";
  anchorRegionId: string; regionName: string; idea: string;
};
export type StudioBuildProps = {
  linkedRegionIds: ReadonlySet<string>;
  warningRegionIds: ReadonlySet<string>;
  /** RULES G54: undrawn regions that touch something drawn and can be drawn next. */
  drawableRegionIds?: ReadonlySet<string>;
  stowed: Array<{ regionId: string; name: string; sceneCount: number }>;
  unreachableNames: string[];
  regionCount: number;
  /** All region ids on the map, for 「连接全图」. */
  regionIds: string[];
  onPlace: (regionId: string, spaceId: string, cell: StudioCell) => void;
  onMove: (regionId: string, spaceId: string, cell: StudioCell) => void;
  onStow: (regionId: string) => void;
  onAddRegion: (spaceId: string, cell: StudioCell, name: string, idea: string) => void;
  onAddLayer: (input: StudioAddLayerInput) => void;
  onLink: (regionIds: string[]) => void;
  onError: (message: string) => void;
  /** The "+" directly above / below a region on the map. */
  verticalSlots: (regionId: string) => StudioVerticalSlot[];
};

const hex = (value: number) => `#${value.toString(16).padStart(6, "0")}`;
/** What the tile colors on the map mean. */
export function StudioLegend({ picking = false }: { picking?: boolean }) {
  const items: Array<[number, string]> = [[STUDIO_TILE_COLORS.plain, "没连接"], [STUDIO_TILE_COLORS.linked, "已连接"],
    [STUDIO_TILE_COLORS.warning, "跨层待调"], ...(picking ? [[STUDIO_TILE_COLORS.picked, "已选"]] as Array<[number, string]> : [])];
  return <span data-testid="studio-legend" className="flex items-center gap-2.5 text-[11px] text-white/55">
    {items.map(([color, label]) => <span key={label} className="flex items-center gap-1">
      <i className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: hex(color) }} />{label}</span>)}
  </span>;
}

const KIND_OPTIONS = [
  ["upper", "上面一层（天上、楼上）"], ["underground", "下面一层（地底、楼下）"],
  ["interior", "它的内部"],
  // RULES G36: no "special space" kind; another world is just another numbered layer.
] as const;
const input = "w-full rounded border border-white/15 bg-black/30 px-2 py-1.5 text-sm text-white";

export function StudioNewRegionForm({ at, layerName, onSubmit, onCancel }: {
  at: { x: number; y: number }; layerName: string;
  onSubmit: (name: string, idea: string) => void; onCancel: () => void;
}) {
  const [name, setName] = React.useState("");
  const [idea, setIdea] = React.useState("");
  return (
    <form data-testid="studio-new-region" onSubmit={event => { event.preventDefault(); if (name.trim() && idea.trim()) onSubmit(name.trim(), idea.trim()); }}
      className="absolute z-30 w-72 rounded-lg border border-white/15 bg-[#16181b] p-3 shadow-2xl"
      style={{ left: Math.max(8, at.x - 144), top: at.y + 22 }}>
      <div className="mb-2 flex items-center justify-between text-xs text-white/55">新区域 · {layerName}
        <button type="button" aria-label="取消" onClick={onCancel} className="text-white/45 hover:text-white"><X size={14} /></button></div>
      <input autoFocus aria-label="区域名" placeholder="区域名，如：博丽神社" value={name} onChange={event => setName(event.target.value)} className={input} />
      <textarea aria-label="你的想法" rows={3} placeholder="大概是什么样，随便写。例：灵梦住的地方，具体你安排" value={idea}
        onChange={event => setIdea(event.target.value)} className={`${input} mt-2 resize-none leading-6`} />
      <button type="submit" disabled={!name.trim() || !idea.trim()} data-testid="studio-generate-region"
        className="mt-2 w-full rounded-md bg-border-gold py-1.5 text-sm font-semibold text-black disabled:opacity-40">生成区域</button>
      <p className="mt-1.5 text-[11px] leading-4 text-white/40">AI 会整理成区域介绍、场景和场景之间的路，之后都能改。会调用一次文字模型。</p>
    </form>
  );
}

export function StudioAddLayerForm({ anchorName, initialKind = "upper", onSubmit, onCancel }: {
  anchorName: string; initialKind?: StudioAddLayerInput["kind"];
  onSubmit: (input: Omit<StudioAddLayerInput, "anchorRegionId">) => void; onCancel: () => void;
}) {
  const [kind, setKind] = React.useState<StudioAddLayerInput["kind"]>(initialKind);
  const [name, setName] = React.useState("");
  const [regionName, setRegionName] = React.useState("");
  const [idea, setIdea] = React.useState("");
  const ready = regionName.trim() && idea.trim();
  return (
    <form data-testid="studio-add-layer-form" onSubmit={event => { event.preventDefault(); if (ready) onSubmit({ kind, name: name.trim(), regionName: regionName.trim(), idea: idea.trim() }); }}
      className="w-[22rem] rounded-lg border border-white/15 bg-[#16181b] p-3 text-xs shadow-2xl">
      <div className="mb-2 flex items-center justify-between text-white/55">在“{anchorName}”加一层
        <button type="button" aria-label="取消" onClick={onCancel} className="text-white/45 hover:text-white"><X size={14} /></button></div>
      <select aria-label="新层在哪" value={kind} onChange={event => setKind(event.target.value as StudioAddLayerInput["kind"])} className={input}>
        {KIND_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <input autoFocus aria-label="新层名字" placeholder="层名（可选），如：云海" value={name} onChange={event => setName(event.target.value)} className={`${input} mt-2`} />
      <div className="mt-3 text-white/55">这一层的第一个区域{kind === "upper" || kind === "underground" ? `（在“${anchorName}”正${kind === "upper" ? "上" : "下"}方，是两层之间的入口）` : `（从“${anchorName}”进去）`}</div>
      <input aria-label="第一个区域名" placeholder="区域名" value={regionName} onChange={event => setRegionName(event.target.value)} className={`${input} mt-1`} />
      <textarea aria-label="第一个区域的想法" rows={2} placeholder="大概是什么样，随便写" value={idea} onChange={event => setIdea(event.target.value)}
        className={`${input} mt-2 resize-none leading-6`} />
      <button type="submit" disabled={!ready} className="mt-2 w-full rounded-md bg-border-gold py-1.5 text-sm font-semibold text-black disabled:opacity-40">加一层并生成区域</button>
    </form>
  );
}

/** Top bar (link buttons + reachability) and bottom slot bar, drawn over the 3D map in build mode. */
export function StudioBuildOverlay({ build, busy, mode, picked, held, slotRef, selectedRegion, onMode, onPicked, onHeld, onAddLayer }: {
  build: StudioBuildProps; busy: boolean; mode: "build" | "pick"; picked: ReadonlySet<string>; held: string;
  slotRef: React.RefObject<HTMLDivElement>; selectedRegion?: { id: string; name: string };
  onMode: (mode: "build" | "pick") => void; onPicked: (ids: Set<string>) => void; onHeld: (id: string) => void;
  onAddLayer: () => void;
}) {
  const status = build.regionCount < 2 ? "" : build.unreachableNames.length
    ? `还有 ${build.unreachableNames.length} 个区域走不到：${build.unreachableNames.slice(0, 3).join("、")}${build.unreachableNames.length > 3 ? "…" : ""}`
    : "全图都能走到。";
  const heldName = build.stowed.find(item => item.regionId === held)?.name;
  return <>
    <div className="pointer-events-none absolute inset-x-3 bottom-[72px] z-20 flex flex-wrap items-center justify-center gap-2" data-testid="studio-build-bar">
      <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-md border border-white/12 bg-[#0b0d11]/92 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-md">
        {mode === "pick" ? <>
          <span className="text-white/60">点地图上的区域勾选 · 已选 {picked.size}</span>
          <button type="button" onClick={() => onPicked(new Set(build.regionIds))} className="rounded border border-white/15 px-2 py-0.5 text-white/75 hover:border-white/30">全选</button>
          <button type="button" disabled={busy || picked.size < 2} data-testid="studio-link-picked"
            onClick={() => { build.onLink([...picked]); onMode("build"); onPicked(new Set()); }}
            className="rounded bg-border-gold px-2.5 py-0.5 font-semibold text-black disabled:opacity-40">连接所选的 {picked.size} 个</button>
          <button type="button" onClick={() => { onMode("build"); onPicked(new Set()); }} className="text-white/50 hover:text-white/80">取消</button>
        </> : <>
          <button type="button" disabled={busy || build.regionCount < 2} onClick={() => build.onLink(build.regionIds)} data-testid="studio-link-all"
            className="flex items-center gap-1 rounded bg-border-gold px-2.5 py-0.5 font-semibold text-black disabled:opacity-40"><Link2 size={13} />连接全图</button>
          <button type="button" disabled={busy || build.regionCount < 2} onClick={() => onMode("pick")} data-testid="studio-link-some"
            className="flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-white/75 hover:border-white/30 disabled:opacity-40"><Link2 size={13} />只连几个</button>
          <button type="button" disabled={busy || !selectedRegion} onClick={onAddLayer} data-testid="studio-add-layer"
            title={selectedRegion ? `在“${selectedRegion.name}”里面或旁边加一个空间（上下层也可以直接点地图上它上下的 +）` : "先点一个区域；它的上方和下方会出现 +，可以直接加一层"}
            className="flex items-center gap-1 rounded border border-dashed border-white/20 px-2 py-0.5 text-white/65 hover:border-border-gold/50 disabled:opacity-40"><Layers size={13} />加一层</button>
        </>}
      </div>
      <span className="pointer-events-auto rounded-md border border-white/10 bg-[#0b0d11]/90 px-2.5 py-1.5 shadow-lg backdrop-blur-md"><StudioLegend picking={mode === "pick"} /></span>
      {status && <span data-testid="studio-reachability" className={`pointer-events-auto rounded-md border border-white/10 bg-[#0b0d11]/90 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-md ${build.unreachableNames.length ? "text-amber-200/90" : "text-emerald-200/90"}`}>{status}</span>}
    </div>
    <div ref={slotRef} data-testid="studio-slot-bar"
      className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 overflow-x-auto border-t border-white/10 bg-[#0b0d11]/95 px-3 py-2 data-[drop-hover=true]:bg-border-gold/15">
      <span className="flex shrink-0 items-center gap-1 text-xs text-white/45"><Archive size={14} />格子栏</span>
      {build.stowed.length ? build.stowed.map(item => <button key={item.regionId} type="button" disabled={busy} data-stowed={item.regionId}
        onClick={() => onHeld(held === item.regionId ? "" : item.regionId)} aria-pressed={held === item.regionId}
        className={`flex h-11 w-28 shrink-0 flex-col justify-center rounded-md border px-2 text-left text-xs ${held === item.regionId
          ? "border-border-gold bg-border-gold/15 text-border-gold" : "border-white/15 bg-white/[0.04] text-white/80 hover:border-white/30"}`}>
        <span className="truncate font-semibold">{item.name}</span><span className="text-[10px] text-white/40">{item.sceneCount} 个场景 · 暂时不在</span>
      </button>) : <span className="text-[11px] text-white/35">把没连接的区域拖到这里就收起了，暂时不在世界里。</span>}
      <span className="ml-auto shrink-0 pl-3 text-[11px] text-white/40">{heldName ? `拿着“${heldName}”：点地图上的 + 放下` : "点一个区域：四周的 + 加区域，上下的 + 加一层；拖动没连接的区域换位置"}</span>
    </div>
  </>;
}
