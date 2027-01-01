import React, { useState } from "react";
import type { CreatorPlanningSession } from "../../../shared/creatorInterview";
import { creatorPlanningCatalogChanges, currentCreatorFinalization, finalizedPlanningWorld } from "../../../shared/creatorPlanningFinalization";
import { LayeredIllustratedMapView } from "../gameScreen/LayeredIllustratedMapView";

export default function CreatorPlanningConnections({ state }: { state: CreatorPlanningSession }) {
  const [selected, setSelected] = useState(""), [mapOpen, setMapOpen] = useState(false);
  const result = React.useMemo(() => {
    try { return { world: finalizedPlanningWorld(state) }; }
    catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
  }, [state.finalization, state.plan, state.suggestion]);
  const world = result.world;
  if (!world) return <p role="alert" className="mt-4 text-sm text-red-300">名单与连接暂时不能使用：{result.error} 原草案仍保留，可以继续讨论。</p>;
  const region = world.regionPlan.regions.find(r => r.id === selected);
  const byId = new Map(world.locations.map(l => [l.id, l.name]));
  const changes = creatorPlanningCatalogChanges(state, world.catalog);
  const addedCount = changes.reduce((sum, change) => sum + change.addedSceneNames.length, 0);
  const confirmed = Boolean(currentCreatorFinalization(state)?.confirmedAt);
  return <section className="wp-catalog" aria-label="整理后的名单与连接">
    <h3>{confirmed ? "本次名单已确认" : "本次名单待确认"}</h3>
    <p className="wp-catalog-summary">{world.regionPlan.regions.length} 个区域 · {world.locations.length} 个场景{world.catalog.characters.length ? ` · ${world.catalog.characters.length} 位人物` : ""}</p>
    <p className="wp-catalog-note">{confirmed ? "继续制作会沿用下列名单。" : "下列是本次准备制作的全部场景，请检查后确认。"}
      {addedCount ? ` 相比草案中的场景目录，补充了 ${addedCount} 个场景，已逐项标出。` : " 没有补充新的场景。"}
      详细文字、全景图尚未制作。</p>
    <div className="wp-catalog-regions" aria-label="本次全部场景">
      {world.catalog.regions.map(r => {
        const added = new Set(changes.find(c => c.regionId === r.id)!.addedSceneNames);
        return <details key={r.id} open className="wp-catalog-region">
          <summary>{r.name}<span>{r.plannedSceneNames.length} 处{added.size ? ` · 补充 ${added.size} 处` : ""}</span></summary>
          <ul>{r.plannedSceneNames.map(name => <li key={name}>{name}{added.has(name) && <span className="wp-catalog-added">本次补充</span>}</li>)}</ul>
        </details>;
      })}
    </div>
    <details className="wp-catalog-map" open={mapOpen} onToggle={event => setMapOpen(event.currentTarget.open)}>
      <summary>查看地图与通路<span>已通过连接检查</span></summary>
      <div className="relative flex h-80 overflow-hidden rounded-lg border border-white/10">
        {mapOpen && <LayeredIllustratedMapView planningMode mapSpaces={world.regionPlan.mapSpaces}
          planningRegions={world.regionPlan.regions} onSelectRegion={setSelected} onSelectMapSpace={() => setSelected("")} />
        }
      </div>
      {region && <details key={region.id} open className="mt-3 text-sm">
        <summary>{region.name}的场景与通路</summary>
        <ul className="mt-2 space-y-2">
          {world.locations.filter(l => l.regionId === region.id).map(l => <li key={l.id}>
            {l.name}<span className="text-white/50"> → {[...(l.connections || []).map(id => byId.get(id)),
              ...world.mapPortals.filter(p => [p.sourceLocationId, p.targetLocationId].includes(l.id))
                .map(p => byId.get(p.sourceLocationId === l.id ? p.targetLocationId : p.sourceLocationId))].filter(Boolean).join("、") || "无其他出口"}</span>
          </li>)}
        </ul>
      </details>}
    </details>
    {world.catalog.characters.length > 0 && <details className="mt-3 text-sm"><summary>人物名单（{world.catalog.characters.length}人）</summary>
      <p className="mt-2 leading-7 text-white/70">{world.catalog.characters.map(c => c.name).join("、")}</p>
    </details>}
    {world.catalog.notes.length > 0 && <details className="mt-3 text-sm"><summary>整理时补充的内容</summary>
      {world.catalog.notes.map((note, i) => <p className="mt-2 leading-6 text-white/60" key={i}>{note}</p>)}
    </details>}
  </section>;
}
