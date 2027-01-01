import { RotateCcw } from "lucide-react";
import type { CreatorRegionCatalog } from "../../../shared/creatorRegionPlan";
import { safeResearchUrl } from "../../lib/creatorResearch";

export function CreatorRegionCatalogPanel({ catalog, current, busy, onChange, onRestart }: {
  catalog: CreatorRegionCatalog;
  current: boolean;
  busy: boolean;
  onChange: (catalog: CreatorRegionCatalog) => void;
  onRestart: () => void;
}) {
  const edit = (id: string, field: "name" | "scope" | "mapSpaceId", value: string) => onChange({
    ...catalog,
    regions: catalog.regions.map(region => region.id === id ? { ...region, [field]: value } : region),
    review: {
      ...catalog.review, status: "needs_review",
      evidence: catalog.review.evidence.map(row => row.regionId === id ? {
        ...row, basis: "user", supportedFields: [],
        note: "区域清单经创作者修改；原来源仅供对照，修改内容需重新核实。",
      } : row),
    },
  });
  return <details open={!catalog.completedAt} className="border-y border-white/12 py-3" data-testid="creator-region-catalog">
    <summary className="cursor-pointer text-sm font-semibold text-white/85">
      区域清单 · {catalog.regions.length} 个区域 / {catalog.mapSpaces.length} 个空间
      {catalog.locations && ` / ${catalog.locations.length} 个场景`}
      <span className={`ml-2 text-xs font-normal ${current ? "text-sky-200" : "text-amber-100/75"}`}>
        {catalog.completedAt ? "已生成地图" : current ? "已保存，待完成地图" : "输入已改变，需重新规划"}
      </span>
    </summary>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-white/55">
      <span>{catalog.usedWebSearch ? `已执行检索 · ${catalog.review.sources.length} 个来源` : "未执行检索"}</span>
      <button type="button" onClick={onRestart} disabled={busy}
        className="inline-flex items-center gap-1.5 py-1 text-white/70 disabled:opacity-40">
        <RotateCcw size={14} />重新规划清单
      </button>
    </div>
    {catalog.review.notes.map((note, index) => <p key={index} className="mt-1 text-xs leading-5 text-amber-100/75">{note}</p>)}
    <div className="mt-3 max-h-96 overflow-y-auto">
      {catalog.regions.map((region, index) => {
        const evidence = catalog.review.evidence.find(row => row.regionId === region.id);
        return <div key={region.id} className="grid min-w-0 gap-2 border-t border-white/10 py-3 sm:grid-cols-[32px_minmax(0,1fr)_minmax(0,1fr)]">
          <span className="text-xs text-white/35">{index + 1}</span>
          <input aria-label={`区域名称 ${index + 1}`} value={region.name} maxLength={80}
            disabled={!current || busy} onChange={event => edit(region.id, "name", event.target.value)}
            className="min-w-0 border border-white/10 bg-transparent px-2 py-1 text-sm text-white/90 disabled:border-transparent" />
          <select aria-label={`所属空间 ${index + 1}`} value={region.mapSpaceId} disabled={!current || busy}
            onChange={event => edit(region.id, "mapSpaceId", event.target.value)}
            className="min-w-0 border border-white/10 bg-[#151719] px-2 py-1 text-xs text-white/65">
            {catalog.mapSpaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}
          </select>
          <textarea aria-label={`区域范围 ${index + 1}`} value={region.scope} maxLength={400} rows={2}
            disabled={!current || busy} onChange={event => edit(region.id, "scope", event.target.value)}
            className="min-w-0 resize-y border border-white/10 bg-transparent px-2 py-1 text-xs leading-5 text-white/65 disabled:border-transparent sm:col-span-2 sm:col-start-2" />
          {region.plannedSceneNames?.length ? <div className="min-w-0 break-words px-2 text-xs leading-5 text-white/65 sm:col-span-2 sm:col-start-2">
            <span className="text-white/45">拟定场景 · {region.plannedSceneNames.length}：</span>
            {region.plannedSceneNames.join("、")}
          </div> : null}
          {catalog.locations && <details className="min-w-0 text-xs text-white/65 sm:col-span-2 sm:col-start-2">
            <summary className="cursor-pointer py-1">场景 · {catalog.locations.filter(scene=>scene.regionId===region.id).length}</summary>
            {catalog.locations.filter(scene=>scene.regionId===region.id).map(scene=><div key={scene.id} className="grid gap-1 border-t border-white/10 py-2">
              <input aria-label={`场景名称 ${scene.id}`} value={scene.name} disabled={!current||busy}
                onChange={event=>onChange({...catalog, locations:catalog.locations!.map(item=>item.id===scene.id ? {...item,name:event.target.value}:item)})}
                className="min-w-0 bg-transparent px-2 py-1 text-white/90" />
              <textarea aria-label={`场景说明 ${scene.id}`} value={scene.description} rows={2} disabled={!current||busy}
                onChange={event=>onChange({...catalog, locations:catalog.locations!.map(item=>item.id===scene.id ? {...item,description:event.target.value}:item)})}
                className="min-w-0 resize-y bg-transparent px-2 py-1" />
            </div>)}
          </details>}
          {evidence && <div className="min-w-0 break-words text-xs leading-5 text-white/45 sm:col-span-2 sm:col-start-2">
            {evidence.note}
            {evidence.uncertainties.map((item, i) => <p key={i} className="text-amber-100/70">{item}</p>)}
            <div className="flex flex-wrap gap-x-3">
              {evidence.sourceUrls.map((url, i) => safeResearchUrl(url) ? <a key={url} href={safeResearchUrl(url)}
                target="_blank" rel="noopener noreferrer" className="text-sky-200 underline">
                来源 {i + 1}
              </a> : null)}
            </div>
          </div>}
        </div>;
      })}
    </div>
  </details>;
}
