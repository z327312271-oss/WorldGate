import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Battery, BookOpen, Check, Compass, Flag, Info, Radio, RotateCcw, Utensils, Wrench, X } from 'lucide-react';
import { PanoramaViewer } from '../components/PanoramaViewer';
import { LayeredIllustratedMapView } from '../components/gameScreen/LayeredIllustratedMapView';
import { RoadScene } from './RoadScene';
import { ATLAS_SPACES, buildAtlas } from './atlas';
import { DISTRICTS, EVENTS, SAVE_KEY, choiceBlocked, itinerary, newExpedition, parseExpedition, reduceExpedition, townById, travelerName, type Action, type District, type TownId } from './model';
import './expedition.css';
function readSave() {
  try {
    const raw = sessionStorage.getItem(SAVE_KEY) || localStorage.getItem(SAVE_KEY);
    return { state: parseExpedition(raw) || newExpedition(), message: raw && !parseExpedition(raw) ? '旧记录无法恢复，已开启新旅程。' : '' };
  } catch { return { state: newExpedition(), message: '浏览器存储不可用；请保持此页面开启。' }; }
}
function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog className="ex-dialog" ref={ref} onCancel={onClose} aria-label={title} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <header><h2>{title}</h2><button className="ex-icon-button" aria-label="关闭弹窗" onClick={onClose}><X size={20}/></button></header>{children}
  </dialog>;
}
export default function ExpeditionDemo() {
  const [loaded] = useState(readSave);
  const [state, dispatch] = useReducer((s: typeof loaded.state, a: Action | { type: 'reset' }) => a.type === 'reset' ? newExpedition() : reduceExpedition(s, a), loaded.state);
  const [selected, setSelected] = useState<TownId | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [modal, setModal] = useState<'notes' | 'info' | 'reset' | 'retreat' | null>(null);
  const [saveMessage, setSaveMessage] = useState(loaded.message);
  const [mapKey, setMapKey] = useState(0);
  const selectedId = selected && state.pool.includes(selected) ? selected : null;
  const atlas = useMemo(() => buildAtlas(state, selectedId), [state, selectedId]);
  const town = townById(state.town), trip = state.trip;
  const eventId = trip?.events[trip.index], event = eventId ? EVENTS[eventId] : null;
  const district = DISTRICTS.find(d => d.id === state.district)!;
  const selectedRoute = selectedId ? itinerary(selectedId) : null;
  const remaining = trip ? trip.events.length - trip.index - 1 : 0;
  const spare = state.supplies - remaining;
  const arrival = state.journal.at(-1);
  useEffect(() => {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); sessionStorage.removeItem(SAVE_KEY); }
    catch {
      try { sessionStorage.setItem(SAVE_KEY, JSON.stringify(state)); setSaveMessage('记录暂存在本标签页，关闭前可到手记导出。'); }
      catch { setSaveMessage('自动保存失败，请保持页面开启，或在手记中导出。'); }
    }
  }, [state]);
  useEffect(() => { const old = document.title; document.title = '灯火之间 · 大地图远行'; return () => { document.title = old; }; }, []);
  function goDistrict(id: District) { dispatch({ type: 'district', district: id }); setSelected(null); setDetailOpen(id !== 'gate'); }
  function pickRegion(id: string) {
    const action = atlas.actions.get(id);
    if (!action) return;
    if (action.type === 'route') { dispatch({ type: 'district', district: 'gate' }); setSelected(action.destination); setDetailOpen(false); }
    if (action.type === 'district') goDistrict(action.district);
    if (action.type === 'current') setDetailOpen(true);
    if (action.type === 'advance') { dispatch({ type: 'advance' }); setDetailOpen(false); }
    if (action.type === 'enter') { dispatch({ type: 'enterTown' }); setDetailOpen(false); }
  }
  function exportJourney() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = '灯火之间-旅途记录.json'; a.click(); URL.revokeObjectURL(url);
  }
  return <main className="expedition ex-map-first">
    <header className="ex-topbar">
      <a className="ex-back" href="/"><ArrowLeft size={17}/><span>世界之门</span></a>
      <div className="ex-brand"><Compass size={22}/><span>灯火之间<small>居住脊外缘 / 远行地图</small></span></div>
      <div className="ex-tools"><button onClick={() => setModal('notes')} aria-label="旅途手记"><BookOpen size={18}/><span>手记</span></button><button onClick={() => setModal('info')} aria-label="演示说明"><Info size={18}/></button><button onClick={() => setModal('reset')} aria-label="重新开始演示"><RotateCcw size={17}/></button></div>
    </header>
    <div className="ex-statusbar">
      <div className="ex-place"><span className="ex-live-dot"/>{state.phase === 'road' ? event?.title : town.name}<i>/</i>{state.phase === 'road' ? `路途 ${trip!.index + 1} / ${trip!.events.length}` : '安全城镇'}</div>
      <div className="ex-resources" aria-label="携行资源">
        <span title="每进入一个路途区域消耗一份"><Utensils size={16}/><span className="ex-resource-pips" aria-label={`口粮 ${state.supplies}/6`}>{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < state.supplies ? 'filled' : ''}/>)}</span><b>{state.supplies}</b></span>
        <span title="电芯"><Battery size={17}/><b>{state.cells}/{state.upgraded ? 2 : 1}</b></span><span title="零件"><Wrench size={16}/><b>{state.parts}</b></span>
      </div>
    </div>
    {saveMessage && <p className="ex-save-warning" role="status">{saveMessage}</p>}
    <div className={`ex-atlas-stage ${detailOpen ? 'has-detail' : ''}`}>
      <section className="ex-atlas" aria-label="可行走的区域大地图">
        <div className="ex-map-renderer" key={mapKey}><LayeredIllustratedMapView mapSpaces={ATLAS_SPACES} tiles={atlas.tiles} planningRegions={atlas.regions} travel={{ nodes: atlas.nodes, paths: atlas.paths, onSelect: pickRegion }}/></div>
        <div className="ex-map-caption"><span className="ex-eyebrow">{state.phase === 'road' ? `前往未知城镇 ${trip!.destination.toUpperCase()}` : '从灯火处出发'}</span><p>{state.phase === 'arrival' ? '到了。新的城区就在脚下。' : state.phase === 'road' ? trip!.resolved ? '路已通，点亮起的下一格。' : '点「你」所在的区域，看看眼前的路。' : selectedId ? '这条路，通往你选中的城镇。' : state.pool.length ? '点一座黑色城镇，看看怎么走。' : '这张地图留下了你的六段旅程。'}</p></div>
        <div className="ex-map-legend" aria-label="地图图例"><span><i className="you"/>你</span><span><i className="lit"/>城镇</span><span><i className="fog"/>未抵达</span><small>数字格 = 1 个路途区域</small></div>
        {state.phase === 'town' && selectedRoute && selectedId && <div className="ex-map-dock" aria-label="选定路线">
          <div className="ex-dock-heading"><Flag size={24}/><div><b>未知城镇 {selectedId.toUpperCase()}</b><small>{selectedRoute.events.length} 个区域 · {selectedRoute.risk}风险</small></div></div>
          <div className="ex-dock-cost"><span><Utensils size={15}/>{selectedRoute.events.length}</span><ArrowRight size={16}/><span><Wrench size={15}/>+{selectedRoute.reward}</span><small>行路 / 抵达报酬</small></div>
          <button className="ex-primary" disabled={state.supplies < selectedRoute.events.length} onClick={() => { dispatch({ type: 'depart', destination: selectedId }); setSelected(null); }}>出发<ArrowRight size={18}/></button>
          <button className="ex-icon-button" aria-label="取消路线选择" onClick={() => setSelected(null)}><X size={17}/></button>
          {state.supplies < selectedRoute.events.length && <small className="ex-choice-warning">口粮不足，点城区里的「歇脚住区」补给。</small>}
        </div>}
        {state.phase === 'road' && !detailOpen && <div className="ex-field-note" aria-live="polite"><span>{trip!.resolved ? <Check size={19}/> : <Compass size={19}/>}</span><p>{trip!.resolved ? trip!.outcome : '先到眼前的现场，观察并决定怎么通过。'}</p><button className="ex-secondary" onClick={() => setDetailOpen(true)}>{trip!.resolved ? '查看现场' : '查看当前区域'}</button>{trip!.resolved && remaining > 0 && state.supplies === 0 && <button className="ex-secondary" onClick={() => setModal('retreat')}>口粮用尽 · 撤回</button>}</div>}
        {state.phase === 'arrival' && arrival && <div className="ex-map-dock ex-arrival-dock"><Flag size={26}/><div><b>{town.name}</b><small>零件 +{arrival.reward + arrival.salvaged}{arrival.added ? ` · 电台收到了新的信号 ${arrival.added.toUpperCase()}` : ''}</small></div><button className="ex-primary" onClick={() => { dispatch({ type: 'enterTown' }); setDetailOpen(false); }}>走进城镇<ArrowRight size={18}/></button></div>}
      </section>
      {detailOpen && <aside className="ex-detail" aria-label="当前区域现场">
        <header><div><span className="ex-eyebrow">{state.phase === 'road' ? '路途现场' : town.name}</span><h2>{state.phase === 'road' ? event?.title : district.name}</h2></div><button className="ex-icon-button" aria-label="收起现场，回到地图" onClick={() => setDetailOpen(false)}><X size={20}/></button></header>
        <div className="ex-detail-scene">{state.phase === 'road' && eventId ? <RoadScene event={eventId} inspected={!!trip?.inspected} resolved={!!trip?.resolved} decision={trip?.decision || ''} accompanied={!!trip?.rescued} onInspect={() => dispatch({ type: 'inspect' })}/> : <PanoramaViewer src={`/expedition-demo/${town.image}.webp`} resetKey={state.town} motionIntensity="off" lookMode="drag"/>}</div>
        <div className="ex-detail-body">
          {state.phase === 'road' && event && trip && <><p className="ex-muted">{event.text}</p>{(trip.inspected || state.knowledge.includes(eventId!)) && <div className="ex-clue"><span>{trip.inspected ? '观察到了' : '你曾见过'}</span><p>{event.clue}</p></div>}
            {!trip.resolved ? <div className="ex-choices">{event.choices.map(c => { const blocked = choiceBlocked(state, c); return <button key={c.id} disabled={!!blocked} onClick={() => { dispatch({ type: 'choose', id: c.id }); setDetailOpen(false); }}><span>{blocked === '先观察现场' ? '先观察现场' : c.label}<ArrowRight size={16}/></span><small>{blocked || c.detail}</small>{!blocked && (c.supplies || 0) + (c.detour ? 1 : 0) > spare && <em className="ex-choice-warning">会用到之后行路的口粮</em>}</button>; })}</div> : <div className="ex-outcome"><p>{trip.outcome}</p><button className="ex-primary" onClick={() => setDetailOpen(false)}>回到地图，继续走<ArrowRight size={17}/></button></div>}
            <button className="ex-retreat" onClick={() => setModal('retreat')}>发出撤返信号</button></>}
          {state.phase === 'town' && <>
            {state.district === 'inn' && <><p>热饭、干粮，还有充满的电芯。</p><div className="ex-service-icons"><Utensils/>6 <Battery/>{state.upgraded ? 2 : 1}</div><button className="ex-primary" disabled={state.provisioned} onClick={() => dispatch({ type: 'rest' })}>{state.provisioned ? '已经休整好了' : '休整并补给'}</button></>}
            {state.district === 'workshop' && <><p>用带回来的零件，安装第二个电芯槽。</p><div className="ex-service-icons"><Wrench/>4 <ArrowRight/><Battery/><Battery/></div><button className="ex-primary" disabled={state.upgraded || state.parts < 4} onClick={() => dispatch({ type: 'upgrade' })}>{state.upgraded ? '双电芯已安装' : state.parts < 4 ? `还差 ${4 - state.parts} 枚零件` : '安装并充电'}</button></>}
            {state.district === 'market' && <><h3>{town.resident}</h3><p>{town.description}</p>{arrival?.rescued && <p className="ex-human-consequence">{travelerName(arrival.destination)}和你一起进了城，在修理铺前给你留了座。</p>}{arrival?.callsForHelp && <p className="ex-human-consequence">巡路站收到坐标，救援队带着担架出发了。</p>}<button className="ex-primary" onClick={() => dispatch({ type: 'talk' })}>和当地人打个招呼</button></>}
            {state.district === 'radio' && <><Radio size={32}/><p>{state.pool.length ? '陌生的声音还在回应。' : '所有陌生的声音都变得熟悉。'}</p><button className="ex-primary" onClick={() => { setDetailOpen(false); setMapKey(k => k + 1); }}>在地图上看看</button></>}
            {state.notice && <div className="ex-notice" role="status">{state.notice}</div>}
          </>}
        </div>
      </aside>}
    </div>
    <footer className="ex-footer"><span>拖动旋转 · 右键拖动平移 · 滚轮缩放</span><span>可玩原型 · 固定内容 · 独立保存</span></footer>
    {modal === 'notes' && <Dialog title="旅途手记" onClose={() => setModal(null)}>{!state.journal.length && <p>走到下一盏灯时，这里会留下你的第一段旅程。</p>}{state.journal.map((j, i) => <article className="ex-journal" key={j.destination}><span className="ex-eyebrow">第 {i + 1} 程 · {j.regions} 个区域</span><h3>{townById(j.origin).name} → {townById(j.destination).name}</h3><ul>{j.choices.map((c, k) => <li key={k}>{c}</li>)}</ul><p>入库 {j.reward + j.salvaged} 枚零件。{j.rescued ? travelerName(j.destination) + '平安抵达。' : j.callsForHelp ? '求援坐标已交给巡路站。' : ''}</p></article>)}{state.knowledge.length > 0 && <div className="ex-journal"><h3>我已经知道</h3>{state.knowledge.map(id => <details key={id}><summary>{EVENTS[id as keyof typeof EVENTS].title}</summary><p>{EVENTS[id as keyof typeof EVENTS].clue}</p></details>)}</div>}<button className="ex-secondary" onClick={exportJourney}>导出旅途记录</button></Dialog>}
    {modal === 'info' && <Dialog title="大地图远行原型" onClose={() => setModal(null)}><p>点黑色城镇选路 → 出发 → 点脚下区域处理遭遇 → 点下一格移动 → 抵达城镇 → 补给再出发。</p><p>城镇坐标固定，去过的路留在地图上。抵达 A 后，B、C 保留，新增 D。每个数字格是一个会消耗口粮的路途区域；地图是区域连接图，不按米计量。</p><p>使用本体的区域大地图渲染器。城镇与路途图块是示意绘图，现场复用已有全景与交互示意；内容为预写的六座目的地、七类事件，没有调用 AI，也未接入框选生成。此演示不替换本体存档。</p></Dialog>}
    {modal === 'reset' && <Dialog title="重新开始这段演示？" onClose={() => setModal(null)}><p>仅重置本原型。当前旅程可先到手记导出。</p><div className="ex-dialog-actions"><button className="ex-secondary" onClick={() => setModal(null)}>继续当前旅程</button><button className="ex-primary" onClick={() => { dispatch({ type: 'reset' }); setSelected(null); setDetailOpen(false); setModal(null); setMapKey(k => k + 1); }}>重新出发</button></div></Dialog>}
    {modal === 'retreat' && <Dialog title="放下打捞物，回城休整？" onClose={() => setModal(null)}><p>返回{town.name}。放弃本程打捞的 {trip?.found || 0} 枚零件和剩余补给，保留认识与目的地。</p><div className="ex-dialog-actions"><button className="ex-secondary" onClick={() => setModal(null)}>留在路上</button><button className="ex-primary" onClick={() => { dispatch({ type: 'retreat' }); setModal(null); setDetailOpen(true); }}>确认撤回并去休整</button></div></Dialog>}
  </main>;
}
