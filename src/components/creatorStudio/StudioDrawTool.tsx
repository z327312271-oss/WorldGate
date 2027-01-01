import React from "react";
import { Loader2, X } from "lucide-react";
import type { StudioDrawTool as DrawTool, StudioRegion } from "./studioTypes";

// One short status per region, saying what 「画」 will still do for it.
function statusText(region: StudioRegion, regionCount: number) {
  const total = region.sceneIds.length;
  if (!total) return "还没有场景";
  if (region.drawnCount === total) return region.waitingCount ? `能进 ${total - region.waitingCount}/${total} · 等邻区` : "已画好";
  const todo = [regionCount > 1 && !region.linked && "要先连接", region.writtenCount < total && `说明 ${region.writtenCount}/${total}`].filter(Boolean);
  return todo.length ? todo.join(" · ") : `${total} 景可画`;
}
function statusTitle(region: StudioRegion, regionCount: number) {
  if (!region.sceneIds.length) return "先在搭建里点这个区域，再点「生成区域」写出场景";
  const parts = [regionCount > 1 && !region.linked && "画之前会先和旁边的区域连上（定下门在哪）",
    region.writtenCount < region.sceneIds.length && `还有 ${region.sceneIds.length - region.writtenCount} 个场景没写作画说明，画之前会先用文字模型写好`];
  return parts.filter(Boolean).join("；") || "可以直接画";
}

// RULES G25: the image tool is always on the rail; it only opens a picker.
export function StudioDrawToolPanel({ tool, regions, busy, onClose }: {
  tool: DrawTool;
  regions: StudioRegion[];
  busy: boolean;
  onClose: () => void;
}) {
  const ready = regions.filter(region => tool.readyRegionIds.has(region.id));
  const toggle = (id: string) => {
    const next = new Set(tool.selectedRegionIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    tool.onSelectionChange(next);
  };
  const selectedCount = ready.filter(region => tool.selectedRegionIds.has(region.id)).length;
  return (
    <div role="dialog" aria-label="生成场景图" data-testid="studio-draw-tool"
      className="absolute left-14 top-2 z-30 flex max-h-[min(36rem,calc(100%-1rem))] w-80 flex-col rounded-lg border border-white/12 bg-[#11141a] shadow-2xl">
      <header className="flex items-center justify-between border-b border-white/10 px-3 py-2">
        <div className="text-sm font-medium text-white/90">生成场景图</div>
        <button type="button" aria-label="关闭" onClick={onClose} className="flex h-8 w-8 items-center justify-center text-white/55 hover:text-white"><X size={16} /></button>
      </header>
      <p className="px-3 pt-2 text-[11px] leading-5 text-white/45">勾选要画的区域，会画出每个场景的全景图和它在大地图上的那一块。没连接的区域会先和旁边的区域连上，没写作画说明的会先写好，再开始画。</p>
      <div className="flex items-center gap-3 px-3 py-2 text-[11px]">
        <button type="button" disabled={busy || !ready.length} className="text-border-gold hover:brightness-110 disabled:opacity-35"
          onClick={() => tool.onSelectionChange(new Set(ready.map(region => region.id)))}>全选可画的</button>
        <button type="button" disabled={busy || !selectedCount} className="text-white/55 disabled:opacity-35"
          onClick={() => tool.onSelectionChange(new Set())}>清空</button>
        <span className="ml-auto text-white/40">可画 {ready.length}/{regions.length}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {regions.map(region => {
          const canDraw = tool.readyRegionIds.has(region.id);
          return <label key={region.id}
            className={`flex min-h-9 items-center gap-2 rounded-md px-2 text-sm ${canDraw ? "text-white/85 hover:bg-white/5" : "text-white/35"}`}>
            <input type="checkbox" disabled={busy || !canDraw} checked={canDraw && tool.selectedRegionIds.has(region.id)}
              onChange={() => toggle(region.id)} className="accent-[#d9b26a]" />
            <span className="min-w-0 flex-1 truncate">{region.name}</span>
            <span className="text-right text-[11px] leading-4" title={statusTitle(region, regions.length)}>{statusText(region, regions.length)}</span>
          </label>;
        })}
      </div>
      <footer className="border-t border-white/10 p-3">
        {tool.hint && <p className="mb-2 text-[11px] leading-5 text-white/45">{tool.hint}</p>}
        <button type="button" data-testid="studio-draw-generate" disabled={busy || !selectedCount} onClick={tool.onGenerate}
          className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-md bg-border-gold px-3 text-sm font-semibold text-[#1a1405] disabled:opacity-35">
          {tool.generating && <Loader2 size={14} className="animate-spin" />}
          {tool.generating ? "正在画…" : `${tool.label}（${selectedCount} 个区域）`}
        </button>
        <p className="mt-2 text-[11px] text-white/40">要用图片模型，按场景数计费。</p>
      </footer>
    </div>
  );
}
