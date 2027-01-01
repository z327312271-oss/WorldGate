import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowDown, ArrowUp, Blocks, Cable, Download, Eye, Focus, Orbit, Plus, Redo2, Route, Trash2, Undo2, Volume2, VolumeX, X } from "lucide-react";
import { addRegion, COLORS, INITIAL, moveRegion, occupied, parseDraft, removeRegion, STORAGE_KEY, toggleLink,
  type Draft, type Tool } from "./model";
import { createSandbox } from "./scene";
import "./sandbox.css";

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return { draft: raw ? parseDraft(raw) : structuredClone(INITIAL), error: "" };
  } catch {
    return { draft: structuredClone(INITIAL), error: "已有草稿无法读取；本次仅在内存中编辑，可导出保留。" };
  }
}

function Sandbox() {
  const [initial] = useState(load);
  const [history, setHistory] = useState<{ past: Draft[]; present: Draft; future: Draft[] }>({
    past: [], present: initial.draft, future: [],
  });
  const historyRef = useRef(history);
  const draft = history.present;
  const [selected, setSelected] = useState(draft.regions[0]?.id || "");
  const [tool, setTool] = useState<Tool>("build");
  const [color, setColor] = useState(0);
  const [level, setLevel] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [ready, setReady] = useState(false);
  const [sound, setSound] = useState(false);
  const [message, setMessage] = useState(initial.error);
  const [name, setName] = useState("");
  const [rendererError, setRendererError] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const renderer = useRef<ReturnType<typeof createSandbox> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const region = draft.regions.find(item => item.id === selected);
  const selectedIndex = draft.regions.findIndex(item => item.id === selected);

  const clickSound = () => {
    if (!sound) return;
    try {
      audio.current ||= new AudioContext();
      void audio.current.resume().catch(() => {});
      const oscillator = audio.current.createOscillator(), gain = audio.current.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(520, audio.current.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(260, audio.current.currentTime + .09);
      gain.gain.setValueAtTime(.055, audio.current.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audio.current.currentTime + .10);
      oscillator.connect(gain); gain.connect(audio.current.destination);
      oscillator.start(); oscillator.stop(audio.current.currentTime + .11);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    } catch { setSound(false); }
  };
  const commit = (change: (current: Draft) => Draft) => {
    try {
      const old = historyRef.current, next = change(old.present);
      if (JSON.stringify(next) === JSON.stringify(old.present)) return false;
      historyRef.current = { past: [...old.past.slice(-39), old.present], present: next, future: [] };
      setHistory(historyRef.current); setMessage(""); clickSound();
      return true;
    } catch (error) { setMessage((error as Error).message || "这次操作没有完成。"); return false; }
  };
  const select = (id: string) => {
    const item = historyRef.current.present.regions.find(item => item.id === id);
    setSelected(id);
    if (item) { setLevel(item.level); setColor(item.color); }
  };
  const add = (x: number, z: number, atLevel: number) => {
    const id = crypto.randomUUID();
    if (commit(current => addRegion(current, { id, x, z, level: atLevel, color, name: "" }))) {
      setSelected(id); setLevel(atLevel);
    }
  };
  const newRegion = () => {
    const current = historyRef.current.present;
    const origin = current.regions.find(item => item.id === selected) || { x: 0, z: 0, level };
    const choices = current.regions.length
      ? [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dz]) => ({ x: origin.x + dx, z: origin.z + dz, level: origin.level }))
      : [{ x: 0, z: 0, level }];
    const cell = choices.find(item => Math.abs(item.x) <= 8 && Math.abs(item.z) <= 8 && !occupied(current, item));
    if (cell) add(cell.x, cell.z, cell.level);
    else setMessage("附近的位置已满，请选择另一块区域或直接点空位。");
  };
  const undo = (redo = false) => {
    const old = historyRef.current;
    if (!(redo ? old.future : old.past).length) return;
    historyRef.current = redo
      ? { past: [...old.past, old.present], present: old.future[0], future: old.future.slice(1) }
      : { past: old.past.slice(0, -1), present: old.past.at(-1)!, future: [old.present, ...old.future] };
    setHistory(historyRef.current); setMessage(""); clickSound();
    if (!historyRef.current.present.regions.some(item => item.id === selected)) {
      select(historyRef.current.present.regions.at(-1)?.id || "");
    }
  };
  const callbacks = useRef({ select, add, move: (id: string, position: { x: number; z: number; level: number }) => {
    if (commit(current => moveRegion(current, id, position))) setLevel(position.level);
  }, link: (a: string, b: string) => { commit(current => toggleLink(current, a, b)); } });
  callbacks.current = { select, add, move: (id, position) => {
    if (commit(current => moveRegion(current, id, position))) setLevel(position.level);
  }, link: (a, b) => { commit(current => toggleLink(current, a, b)); } };

  useEffect(() => {
    if (!stage.current) return;
    try {
      renderer.current = createSandbox(stage.current, { draft, selected, tool, color, level, reveal }, {
        select: id => callbacks.current.select(id),
        add: (x, z, h) => callbacks.current.add(x, z, h),
        move: (id, position) => callbacks.current.move(id, position),
        link: (a, b) => callbacks.current.link(a, b),
        error: setMessage, ready: () => setReady(true),
      });
    } catch { setRendererError("当前浏览器未能启动三维画布，草稿没有被删除。"); }
    return () => { renderer.current?.dispose(); void audio.current?.close().catch(() => {}); };
  }, []);
  useEffect(() => { renderer.current?.update({ draft, selected, tool, color, level, reveal }); }, [draft, selected, tool, color, level, reveal]);
  useEffect(() => {
    if (initial.error) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(draft)); }
    catch { setMessage("本机空间不足，草稿尚未保存；可使用导出按钮。"); }
  }, [draft, initial.error]);
  useEffect(() => { setName(region?.name || ""); }, [region?.id, region?.name]);
  useEffect(() => {
    if (region) { setLevel(region.level); setColor(region.color); }
  }, [region?.id, region?.level, region?.color]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input,textarea,select")) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") { event.preventDefault(); undo(event.shiftKey); }
      if (event.key === "Delete" && region) { event.preventDefault(); commit(current => removeRegion(current, region.id)); }
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  });
  const exportDraft = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "world-sandbox.json"; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const nameCommit = () => {
    if (region) commit(current => ({ ...current, regions: current.regions.map(item =>
      item.id === region.id ? { ...item, name: name.trim().slice(0, 32) } : item) }));
  };
  const icon = (label: string, Icon: typeof Plus, action: () => void, disabled = false, pressed?: boolean) =>
    <button type="button" className="sandbox-icon" title={label} aria-label={label} disabled={disabled}
      aria-pressed={pressed} onClick={action}><Icon size={19} strokeWidth={1.7} /></button>;
  return <main className="sandbox-app" data-testid="sandbox" data-regions={draft.regions.length} data-links={draft.links.length}>
    <div className="sandbox-stage" ref={stage} tabIndex={0} aria-label="世界沙盘" />
    <header className="sandbox-header">
      <div className="sandbox-heading"><h1>世界沙盘</h1><span>独立试作</span></div>
      <div className="sandbox-header-actions">
        {icon("撤销", Undo2, () => undo(), !history.past.length)}
        {icon("重做", Redo2, () => undo(true), !history.future.length)}
        {icon("导出沙盘草稿", Download, exportDraft)}
        {icon(sound ? "关闭音效" : "开启音效", sound ? Volume2 : VolumeX, () => setSound(!sound), false, sound)}
      </div>
    </header>
    <div className="sandbox-count"><strong>{draft.regions.length}</strong> 区域 <span /> <strong>{draft.links.length}</strong> 通路</div>
    <div className="sandbox-view">
      <button className="sandbox-preview" disabled={!ready} aria-pressed={reveal} title="用已有素材预览，不调用AI"
        onClick={() => setReveal(!reveal)}><Eye size={18} /><span>示例地图</span></button>
      {icon("查看整个沙盘", Focus, () => renderer.current?.fit())}
    </div>
    {region && <div className="sandbox-selection" aria-label="选中区域">
      <div className="sandbox-selection-row">
        <input aria-label="区域名称" placeholder={`区域 ${selectedIndex + 1}`} maxLength={32} value={name}
          onChange={event => setName(event.target.value)} onBlur={nameCommit}
          onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
        {icon("预览可达路线", Route, () => renderer.current?.trace())}
        {icon("移除选中区域", Trash2, () => {
          if (commit(current => removeRegion(current, region.id))) setSelected("");
        })}
      </div>
      <div className="sandbox-selection-row">
        <div className="sandbox-swatches" role="group" aria-label="区域颜色">
          {COLORS.map((item, index) => <button key={item} title={["青瓷", "雾蓝", "珊瑚", "浅金"][index]}
            aria-label={`区域颜色 ${index + 1}`} aria-pressed={region.color === index} style={{ backgroundColor: item }}
            onClick={() => { setColor(index); commit(current => ({ ...current, regions: current.regions.map(tile =>
              tile.id === region.id ? { ...tile, color: index } : tile) })); }} />)}
        </div>
        <div className="sandbox-elevation">
          {icon("降低一层", ArrowDown, () => callbacks.current.move(region.id, { ...region, level: region.level - 1 }), region.level === 0)}
          <span>{region.level === 0 ? "地表" : `上层 ${region.level}`}</span>
          {icon("升高一层", ArrowUp, () => callbacks.current.move(region.id, { ...region, level: region.level + 1 }), region.level === 4)}
        </div>
      </div>
    </div>}
    {(message || rendererError) && <div className="sandbox-message" role="status">
      <span>{rendererError || message}</span>{!rendererError && icon("关闭消息", X, () => setMessage(""))}
    </div>}
    <div className="sandbox-tools" role="group" aria-label="沙盘工具">
      {([{ id: "build", title: "搭建", Icon: Blocks }, { id: "connect", title: "连接", Icon: Cable },
        { id: "orbit", title: "环视", Icon: Orbit }] as const).map(item =>
        <button key={item.id} title={item.title} aria-pressed={tool === item.id}
          onClick={() => setTool(item.id)}><item.Icon size={22} strokeWidth={1.6} /><span>{item.title}</span></button>)}
      <span className="sandbox-divider" />
      {icon("放下新区域", Plus, newRegion, draft.regions.length >= 64)}
    </div>
  </main>;
}

createRoot(document.getElementById("root")!).render(<Sandbox />);
