import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, Compass, MapPin, Moon, Send, Sun, RotateCcw, X } from 'lucide-react';
import { advance, eventId, names, nightRequest, threads, town, visit, type Game, type RequestData } from '../../../shared/daybook';
import seed from './opening.json';
import './style.css';

// A fresh preview tab can be tested without touching even the player's trial save.
const rehearsal = new URLSearchParams(location.search).has('rehearsal');
const storage = rehearsal ? sessionStorage : localStorage;
const key = rehearsal ? 'daybook:rehearsal' : 'daybook:harbour:1';
const spots = [[21,40],[48,19],[76,41],[36,66],[69,80]];
const initial = storage.getItem(key);
const saved: Game = initial ? JSON.parse(initial) : advance(null, seed);
type View = 'town' | 'scene' | 'night' | 'book' | 'new';

function App() {
  const [game, setGame] = useState(saved);
  const [view, setView] = useState<View>('town');
  const [at, setAt] = useState('');
  const [drafts, setDrafts] = useState<Record<string,string>>({});
  const [focus, setFocus] = useState<string[]>([]);
  const [page, setPage] = useState(game.book.length-1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [seconds, setSeconds] = useState(0);
  const request = useRef<AbortController|null>(null);
  const revision = useRef(initial);
  const body = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const {today, book, memory} = game;
  const chapter = book[page];
  const all = threads(today);
  const current = all.find(t => t.id === at);
  const turns = today.threads[at] || [];
  const writing = (drafts[at] || '').trim();
  const eventSpots = today.events.map(e => e.place);
  const navigate = (next: View, dest = '') => {
    if (request.current) return;
    setError(''); setAt(dest); setView(next);
    if (next === 'book') setPage(book.length - 1);
    if (next === 'scene' && window.innerWidth < 810) panel.current?.scrollIntoView({block:'start'});
  };
  useEffect(() => {
    if (body.current) body.current.scrollTop = view === 'scene' && turns.length ? body.current.scrollHeight : 0;
  }, [at, view, page, turns.length]);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setSeconds(s => s+1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  function commit(next: Game) {
    if (revision.current !== storage.getItem(key)) throw new Error('另一个窗口已更新试玩。请刷新后继续。');
    const value = JSON.stringify(next);
    try { storage.setItem(key,value); } catch {throw new Error('没有足够的本地空间保存这一步，旧进度已保留。');}
    revision.current = value;
    setGame(next);
  }
  async function run(data: RequestData) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setSeconds(0); setError(''); setBusy(data.kind === 'talk' ? '等对方回应' : data.kind === 'night' ? '正在写下今天的后续和明天的开头' : '正在写新的第一天');
    try {
      if (revision.current !== storage.getItem(key)) throw new Error('另一页已更新试玩，刷新后再试。');
      const res = await fetch('/api/daybook', {method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify(data), signal:controller.signal});
      if (!res.headers.get('content-type')?.includes('application/json')) throw new Error('请先确认本地服务已接入跨日试玩。');
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || '没有收到完整回答。');
      if (controller.signal.aborted) return;
      if (data.kind === 'talk') {
        commit({...game,today:{...today,threads:{...today.threads,[at]:[...turns,{input:data.input,response:result.response}]}}});
        setDrafts(prev => ({...prev, [at]:''}));
      } else {
        commit(advance(data.kind === 'night' ? game : null, result.plan));
        setDrafts({}); setFocus([]); setAt('');
        if (data.kind === 'night') { setView('book'); setPage(book.length); }
        else setView('town');
      }
    } catch (e) {
      setError(controller.signal.aborted ? '已停止等候。没有改动进度。' : `${(e as Error).message} 进度未变。`);
    } finally {request.current=null; setBusy('');}
  }
  function send() { if (writing && current) void run({kind:'talk',thread:at,today,memory,input:writing}); }
  const back = <button className="bare back" disabled={!!busy} onClick={() => navigate('town')}><ArrowLeft/>今日地图</button>;
  return <main className={view === 'book' || view === 'night' ? 'evening' : ''}>
    <header>
      <div className="name"><Compass/><h1>回潮镇</h1><span>{rehearsal ? '排练 · ' : ''}第 {view === 'book' && chapter ? chapter.day : today.day} 日</span></div>
      <nav><button onClick={() => navigate(view==='book' ? 'town' : 'book')} disabled={!!busy}><BookOpen/>{view==='book'?'回到今天':'故事书'}</button>
      <button className="end" onClick={() => navigate(view==='night'?'town':'night')} disabled={!!busy}><Moon/>{view==='night'?'再逛逛':'结束今天'}</button></nav>
    </header>
    <div className="layout">
      <section className="atlas" aria-label="回潮镇地图">
        <div className="island">
          {town.map(({name,home},i) => {
            const event = eventSpots.indexOf(home);
            const person = all.find(t => t.id === visit(name))!;
            const absent = person.place !== home;
            const id = event >= 0 ? eventId(event) : person.id;
            const active = at === id || (current?.place === home && !absent);
            return <button key={home} disabled={!!busy || view === 'book' || view === 'night'}
              style={{left:`${spots[i][0]}%`, top:`${spots[i][1]}%`}}
              className={'pin '+(active ? 'here ':'')+(absent?'away':'')}
              title={absent ? `${name}去了${person.place}，点击找人` : (today.events[event]?.title || `找${name}聊聊`)}
              onClick={() => navigate('scene',id)}>
              {event >= 0 && <b>!</b>}<strong>{home}</strong>
              <small>{absent ? `${name} → ${person.place}` : event >= 0 ? today.events[event].actors.join(' · ') : name}</small>
            </button>;
          })}
        </div>
        <div className="mapFoot"><span>{view==='book'?'过往篇章':view==='night'?'入夜':<><b>!</b> 今日有事发生</>}</span><button className="bare" disabled={!!busy} onClick={() => navigate('new')}><RotateCcw/>另开一局</button></div>
      </section>
      <aside ref={panel} aria-label="故事与对话">
        <div className="scroll" ref={body}>
          {view==='town' && <>
            <h2>今天去哪儿？</h2>
            <p className="muted">{today.day === 1 ? '你刚搬到岛上。想去凑个热闹，还是找人聊聊？' : '昨天的事已经写进故事书。今天，镇上又有了新的动静。'}</p>
            {today.events.map((e,i) => <button key={i} className="card" onClick={() => navigate('scene', eventId(i))}>
              <span className="meta"><MapPin/>{e.place}　{e.actors.join('、')}</span>
              <strong>{e.title} <ArrowRight/></strong>
              <span className="excerpt">{e.intro.split('\n')[0]}</span>
              {today.threads[eventId(i)]?.length > 0 && <small>接着聊</small>}
            </button>)}
            <h3>单独去找谁</h3>
            <div className="people">{town.map(p => <button key={p.name} onClick={() => navigate('scene', visit(p.name))}>{p.name}<small>{p.role}</small></button>)}</div>
            <p className="hint">对话和过夜会调用文字模型。试玩自动保存，不会改动正式游戏。</p>
          </>}
          {view==='scene' && current && <>
            {back}<h2>{current.title}</h2>
            <div className="meta"><MapPin/>{current.place}　{current.actors.join('、')}</div>
            {current.intro ? <p className="prose">{current.intro}</p> : <p className="muted">在{current.place}，你有机会和{current.actors[0]}单独说几句话。</p>}
            {turns.map((t,i) => <React.Fragment key={i}><p className="mine"><strong>你</strong>{t.input}</p><p className="prose">{t.response}</p></React.Fragment>)}
          </>}
          {view==='night' && <>
            {back}<h2>第 {today.day} 日 · 入夜</h2>
            <p className="muted">没去的地方也会有后续。聊过的话、做过的事，都会交给今晚的执笔人。</p>
            {all.filter(s => s.intro || today.threads[s.id]?.length).map(s => <div key={s.id} className="row"><strong>{s.title}</strong><span>{today.threads[s.id]?.length ? '已参与' : '未参与'}</span></div>)}
            <h3>明天，想多看谁的故事？</h3>
            <div className="people">{names.map(n => <button key={n} aria-pressed={focus.includes(n)} disabled={!!busy} onClick={() => setFocus(f => f.includes(n) ? f.filter(w=>w!==n) : [...f,n])}>{focus.includes(n) && <Check/>}{n}</button>)}</div>
            <p className="muted">可以不选。你选的是想见的人，不是他们会做什么。</p>
            {Object.keys(drafts).some(k=>drafts[k].trim()) && <p className="hint">还有没说出口的话。过夜后未发送的草稿不会保留。</p>}
          </>}
          {view==='book' && <>
            {back}<h2>回潮镇故事书</h2>
            {!chapter ? <p className="muted">结束第一天后，镇上发生的事会写在这里。</p> : <>
              <div className="pager"><button className="bare" aria-label="前一天" disabled={!page} onClick={()=>setPage(page-1)}><ChevronLeft/></button><strong>第 {chapter.day} 日</strong><button className="bare" aria-label="后一天" disabled={page >= book.length-1} onClick={()=>setPage(page+1)}><ChevronRight/></button></div>
              {chapter.pages.map((p,i) => <article key={`${page}-${i}`}>
                <div className="meta">{p.actors.join('、')}　·　{p.turns.length ? '你也在场':'你未参与'}</div><h3>{p.title}</h3>
                <p className="prose">{p.story}</p>
                {p.turns.length>0 && <details><summary>翻看当时的对话</summary>{p.intro && <p>{p.intro}</p>}{p.turns.map((t,k)=><p key={k}>你：{t.input}<br/>{t.response}</p>)}</details>}
              </article>)}
              {chapter.changes.length>0 && <section className="memory"><h3>这一天留下的变化</h3>{chapter.changes.map(c => <p key={c.who}><strong>{c.who}</strong>{c.memory}</p>)}</section>}
            </>}
          </>}
          {view==='new' && <>{back}<h2>另开一局？</h2><p>用文字模型重新写两则开场。生成成功后，会替换本页的试玩进度和故事书，不影响正式游戏。</p><button disabled={!!busy} onClick={()=>navigate('town')}>保留这一本</button></>}
        </div>
        {error && <div role="alert">{error}</div>}
        {busy && <div role="status">{busy} · {seconds} 秒<button className="bare" onClick={()=>request.current?.abort()}><X/>停止</button></div>}
        {view==='scene' && <footer><textarea value={drafts[at]||''} rows={2} placeholder="说点什么，或者写下你的动作……" aria-label="说话或行动" readOnly={!!busy}
          onChange={e=>setDrafts({...drafts,[at]:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send();}}}/>
          <div className="send"><button className="bare" disabled={!!busy} onClick={()=>navigate('town')}>先离开</button><button className="primary" disabled={!writing || !!busy} onClick={send}>发送<Send/></button></div></footer>}
        {view==='night' && <footer><button className="primary full" disabled={!!busy} onClick={()=>run(nightRequest(game,focus))}><Moon/>写下今天，迎接明天</button></footer>}
        {view==='book' && <footer><button className="primary full" onClick={()=>navigate('town')}><Sun/>回到第 {today.day} 日</button></footer>}
        {view==='new' && <footer><button className="primary full" disabled={!!busy} onClick={()=>run({kind:'first'})}>替换试玩，生成新的第一天</button></footer>}
      </aside>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
