import React from "react";
import { BookOpen, Check, ImagePlus, Loader2, MessageSquare, Play, Send, X } from "lucide-react";
import type { WorldReport } from "../../../shared/worldReport";
import "./worldReport.css";

interface Props {
  projectId: string;
  report: WorldReport;
  busy: boolean;
  progress: string;
  error: string;
  playable: boolean;
  textReady: boolean;
  map?: React.ReactNode;
  onInput: (wish: string, referenceImage?: string) => void;
  onGenerate: (wish: string, referenceImage?: string, revision?: string) => void;
  onConfirm: () => void;
  onEnter: () => void;
}

export function WorldReportWorkspace({ projectId, report, busy, progress, error, playable, textReady, map, onInput, onGenerate, onConfirm, onEnter }: Props) {
  const [wish, setWish] = React.useState(report.wish);
  const [reference, setReference] = React.useState(report.referenceImage);
  const [message, setMessage] = React.useState("");
  const [uploadError, setUploadError] = React.useState("");
  const [chatOpen, setChatOpen] = React.useState(false);
  const uploadVersion = React.useRef(0);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const c = report.content;
  const approved = report.approvedRevision !== undefined;
  React.useEffect(() => { setWish(report.wish); setReference(report.referenceImage); }, [report.wish, report.referenceImage]);
  React.useEffect(() => { setMessage(""); setUploadError(""); setChatOpen(false); uploadVersion.current++; }, [projectId]);
  React.useEffect(() => () => { uploadVersion.current++; }, []);
  const upload = async (file?: File) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
      setUploadError("请选择8MB以内的PNG、JPEG或WebP图片。"); return;
    }
    const version = ++uploadVersion.current;
    try {
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("参考图读取失败。"));
        reader.readAsDataURL(file);
      });
      if (uploadVersion.current !== version) return;
      setReference(image); onInput(wish, image); setUploadError("");
    } catch (e) { setUploadError((e as Error).message); }
  };
  const send = (event: React.FormEvent) => {
    event.preventDefault();
    if (!message.trim() || busy) return;
    onGenerate(report.wish, report.referenceImage, message.trim());
    setMessage("");
  };
  return <div className="world-report" data-testid="world-report">
    <div className="world-report__bar">
      <span><BookOpen size={16} />世界报告{report.revision > 0 && <small>第 {report.revision} 版</small>}</span>
      <span>{busy ? "正在自动准备文字世界" : textReady ? <><Check size={15} />文字世界已完成</> : approved ? "正在准备文字世界" : "世界规划"}
        {c && !approved && <button title="讨论方案" aria-label="讨论方案" className="world-report__chat-toggle" onClick={() => setChatOpen(v => !v)}><MessageSquare size={17} /></button>}
      </span>
    </div>
    {(error || uploadError) && <p className="world-report__error" role="alert">{error || uploadError}</p>}
    {busy && <p className="world-report__progress" role="status"><Loader2 size={16} className="animate-spin" />{progress || "正在整理报告…"}</p>}
    <div className={`world-report__body ${c && !approved ? "world-report__body--discussion" : ""} ${chatOpen ? "world-report__body--chat" : ""}`}>
      <article className="world-report__paper">
        {!c ? <form className="world-report__idea" onSubmit={e => { e.preventDefault(); onGenerate(wish, reference); }}>
          <h1>一个世界，从这里开始</h1>
          <label htmlFor="report-wish">想创建怎样的世界？</label>
          <textarea id="report-wish" value={wish} maxLength={12000} disabled={busy}
            placeholder="幻想乡，从博丽神社开始。先有神社、雾之湖和人间之里……"
            onChange={e => setWish(e.target.value)} onBlur={() => onInput(wish, reference)} />
          <div className="world-report__reference">
            <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}><ImagePlus size={17} />参考图</button>
            <input ref={fileInput} aria-label="世界参考图" type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={e => void upload(e.target.files?.[0])} />
            {reference && <><img src={reference} alt="世界参考图" /><button type="button" title="移除参考图" aria-label="移除参考图" disabled={busy}
              onClick={() => { uploadVersion.current++; setReference(undefined); onInput(wish, undefined); }}><X size={16} /></button></>}
          </div>
          <button className="world-report__primary" disabled={busy || (!wish.trim() && !reference)}><BookOpen size={17} />生成世界报告</button>
          <small>后台会依次规划世界、区域、场景和人物，并自动写入真实地点、连接和白模地图；图片素材稍后再生成。</small>
        </form> : <>
          <header className="world-report__heading"><h1>{c.title}</h1><p>{c.regions.length} 个区域 · {c.regions.reduce((s, r) => s + (r.plannedSceneNames?.length || 0), 0)} 个拟定场景 · {c.characters.length} 位人物</p></header>
          <section><h2>世界概览</h2><p>{c.overview}</p></section>
          <section><h2>你的起点</h2><p>{c.playerIdentity}</p><p className="world-report__start">{c.regions.find(r => r.id === c.startingRegionId)?.name} / {c.startingSceneName}</p></section>
          {map && <section className="world-report__map-section"><h2>游戏白模地图</h2><p>区域、地点和连接已经写入游戏地图结构；图片素材生成后会替换对应白模。</p><div className="world-report__map-preview" data-testid="world-report-real-map">{map}</div></section>}
          <section><h2>地域与地点</h2>
            {c.mapSpaces.map(space => {
              const regions = c.regions.filter(r => r.mapSpaceId === space.id);
              if (!regions.length) return null;
              const minX = Math.min(...regions.map(r => r.gridX || 0)), maxX = Math.max(...regions.map(r => r.gridX || 0));
              const minY = Math.min(...regions.map(r => r.gridY || 0));
              return <div key={space.id} className="world-report__space">
                <h3>{space.name}{space.parentSpaceId && <small> / {c.mapSpaces.find(s => s.id === space.parentSpaceId)?.name}</small>}</h3>
                <div className="world-report__map-scroll"><div aria-label={`${space.name}区域布局`} className="world-report__map"
                  style={{ gridTemplateColumns: `repeat(${maxX - minX + 1}, 120px)` }}>
                  {regions.map(r => <div key={r.id} className={r.id === c.startingRegionId ? "is-start" : ""}
                    style={{ gridColumn: (r.gridX || 0) - minX + 1, gridRow: (r.gridY || 0) - minY + 1 }}>{r.name}</div>)}
                </div></div>
                {regions.map(r => <div key={r.id} className="world-report__region"><h3>{r.name}</h3><p>{r.description}</p>
                  <p className="world-report__places">{r.plannedSceneNames?.join(" · ")}</p>
                  <small>相通：{c.passages.filter(p => p.sourceRegionId === r.id || p.targetRegionId === r.id).map(p =>
                    c.regions.find(n => n.id === (p.sourceRegionId === r.id ? p.targetRegionId : p.sourceRegionId))?.name).join("、") || "无外部区域"}</small>
                </div>)}
              </div>;
            })}
          </section>
          <section><h2>生活在这里的人</h2>{c.characters.map(p => <div key={p.id} className="world-report__person"><h3>{p.name}<small>{c.regions.find(r => r.id === p.homeRegionId)?.name}</small></h3><p>{p.role}</p></div>)}</section>
          <section><h2>画面风格</h2><dl><dt>场景</dt><dd>{c.sceneStyle}</dd><dt>人物</dt><dd>{c.characterStyle}</dd><dt>地图</dt><dd>{c.mapStyle}</dd></dl></section>
          <details><summary>世界规则与待确定事项</summary><p>{c.worldRules}</p>{c.notes.map((n, i) => <p key={i}>{n}</p>)}</details>
        </>}
      </article>
      {c && !approved && <aside className="world-report__discussion" aria-label="报告讨论">
        <h2><MessageSquare size={16} />讨论方案<button className="world-report__chat-toggle" aria-label="返回报告" onClick={() => setChatOpen(false)}><X size={17} /></button></h2>
        <div className="world-report__messages">{report.messages.map((m, i) => <p key={i} className={m.role === "user" ? "is-user" : ""}><small>{m.role === "user" ? "你" : "方案"}</small>{m.text}</p>)}</div>
        <form onSubmit={send}><textarea aria-label="修改报告" placeholder="保留神社，湖边再加一处码头。人物先只留下两位。" disabled={busy} value={message} maxLength={8000} onChange={e => setMessage(e.target.value)} />
          <button type="submit" disabled={busy || !message.trim()}><Send size={16} />发送修改</button>
        </form>
      </aside>}
    </div>
    {c && <footer className="world-report__footer">
      <div><strong>{approved ? playable ? "世界已就绪" : textReady ? busy ? "正在准备图片素材" : "文字世界与白模地图已准备" : busy ? "正在自动准备文字世界" : "等待继续准备文字世界" : "自动制作范围"}</strong>
        <small>{approved
          ? textReady
            ? "区域、场景、连接、人物与作画说明已经保存；图片素材尚未生成。"
            : "系统会自动完成文字规划、真实地点、连接和白模地图。"
          : "输入后自动运行世界、区域、场景、连接、人物与作画说明流程；图片稍后再生成。"}</small></div>
      {playable ? <button className="world-report__primary" onClick={onEnter}><Play size={17} />进入世界</button> :
        <button className="world-report__primary" disabled={busy} onClick={onConfirm}><Check size={17} />{textReady ? "生成图片素材" : approved ? "继续准备文字世界" : "开始自动准备文字世界"}</button>}
    </footer>}
  </div>;
}
