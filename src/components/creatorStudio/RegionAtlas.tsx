import React from "react";
import { Map as MapIcon } from "lucide-react";
import { CreatorToolDialog } from "../scenarioEditor/CreatorToolDialog";
import type { StudioRegion, StudioScene } from "./studioTypes";
import type { IllustratedRegionMapTile } from "../../types/game";

export function RegionAtlas({ regions, scenes, tiles, selectedId, waiting, onEnter }: {
  key?: string;
  regions: StudioRegion[]; scenes: StudioScene[]; tiles: IllustratedRegionMapTile[];
  selectedId: string; waiting: Set<string>; onEnter: (regionId?: string, locationId?: string) => void;
}) {
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const maps = new Map(tiles.filter(tile => !tile.hidden && tile.imageUrl).map(tile => [tile.regionId, tile]));
  const painted = regions.filter(region => maps.has(region.id));
  const active = regions.find(region => region.id === activeId);
  const tile = active && maps.get(active.id);
  const places = scenes.filter(scene => scene.regionId === activeId);
  const playableCount = scenes.filter(scene => Boolean(scene.imageUrl)).length;
  return <>
    <button type="button" onClick={() => setActiveId(selectedId || painted[0]?.id || regions[0]?.id || null)}
      data-testid="studio-region-atlas"
      title={`查看可进入场景与各区域俯视图（已画 ${painted.length}/${regions.length} 个区域，${playableCount} 个可进入场景）`}
      className="flex h-8 items-center gap-1.5 rounded-md border border-border-gold/45 bg-border-gold/12 px-2.5 text-xs font-medium text-border-gold transition hover:border-border-gold/75 hover:bg-border-gold/20">
      <MapIcon size={14} />
      <span>能进去的地方</span>
      <span className="rounded bg-black/30 px-1.5 py-0.5 text-[11px] tabular-nums">{playableCount}</span>
    </button>
    {active && <CreatorToolDialog title="能进去的地方" onClose={() => setActiveId(null)}>
      <label className="flex items-center gap-3 text-sm">查看区域
        <select value={active.id} onChange={event => setActiveId(event.target.value)} className="min-w-0 flex-1 rounded border border-white/20 bg-[#202226] p-2">
          {[...painted, ...regions.filter(region => !maps.has(region.id))].map(region => <option key={region.id} value={region.id}>{region.name} · {maps.has(region.id) ? "已有地图" : "待绘制"}</option>)}
        </select>
      </label>
      {tile ? <img key={tile.imageUrl} src={tile.displayImageUrl || tile.imageUrl} alt={`${active.name}的俯视地图`} className="mx-auto mt-3 max-h-[38dvh] max-w-full rounded object-contain" />
        : <p className="my-4 rounded border border-dashed border-white/20 p-3 text-sm text-white/75">该区域还没有俯视图。关闭此窗口，点地图左侧的画笔，勾选「{active.name}」，再点「画所选区域」。这一步会调用图片模型。</p>}
      <h4 className="my-3 text-sm">可进入的场景 · {places.filter(scene => scene.imageUrl).length}/{places.length}</h4>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{places.map(scene => <button key={scene.id} type="button" disabled={!scene.imageUrl}
        onClick={() => { setActiveId(null); onEnter(active.id, scene.id); }} className="overflow-hidden rounded border border-white/15 text-left text-xs hover:border-border-gold disabled:opacity-55">
        {scene.imageUrl && <img src={scene.imageUrl} alt="" className="aspect-[3/1] w-full object-cover" />}
        <span className="block px-2 py-2">{scene.imageUrl ? `进入${scene.name}` : `${scene.name} · ${waiting.has(scene.id) ? "等邻区" : "待绘制"}`}</span>
      </button>)}</div>
    </CreatorToolDialog>}
  </>;
}
