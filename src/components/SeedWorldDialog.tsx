import { useEffect, useRef, useState } from "react";
import { ArrowRight, LoaderCircle, X } from "lucide-react";
import type { GameSettings } from "../config/defaultSettings";
import type { Scenario, WorldSaveData } from "../types/game";
import { creationDraft } from "../lib/creationDraftStorage";
import { createInitialWorldSaveFromScenario } from "../lib/generatedWorldShare";
import { writeWorldSave } from "../lib/api";
import { readLocalWorldSave } from "../lib/localWorldSaves";
import { seedWorldErrorMessage } from "../../shared/worldSeed";

type Draft = { scenario?: Scenario; wish: string; artGuide: string; regionCount: number; startedAt: number; attempts: number };
const draftKey = "current-world-seed";
type DraftLink = { key: string; wish: string; startedAt: number };
const historyKey = "world-seed-history";

export function SeedWorldDialog({ settings, onClose, onReady }: {
  settings: GameSettings;
  onClose: () => void;
  onReady: (scenario: Scenario, save: WorldSaveData) => Promise<void>;
}) {
  const [wish, setWish] = useState("");
  const [artGuide, setArtGuide] = useState("干净整洁的动漫厚涂画风，色彩明快柔和。");
  const [regionCount, setRegionCount] = useState(2);
  const [draft, setDraft] = useState<Draft>();
  const [history, setHistory] = useState<DraftLink[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const running = useRef(false);
  useEffect(() => {
    let cancelled = false;
    void creationDraft<DraftLink[]>(historyKey).then(value => { if (!cancelled) setHistory(value || []); }).catch(error => setError(seedWorldErrorMessage(error)));
    void creationDraft<Draft>(draftKey).then(value => {
      if (cancelled || !value) return;
      setDraft(value); setWish(value.wish); setArtGuide(value.artGuide); setRegionCount(value.regionCount);
      setProgress("找到了上次的制作进度，可以继续。");
    }).catch(error => setError(seedWorldErrorMessage(error))).finally(() => setLoaded(true));
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!busy || !draft?.startedAt) return;
    const update = () => setElapsed(Math.floor((Date.now() - draft.startedAt) / 1000));
    update(); const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [busy, draft?.startedAt]);
  const generate = async () => {
    if (running.current || !loaded || !wish.trim()) return;
    running.current = true; setBusy(true); setError("");
    let current: Draft = { ...(draft || { wish: wish.trim(), artGuide, regionCount, startedAt: Date.now(), attempts: 0 }), attempts: (draft?.attempts || 0) + 1 };
    setDraft(current);
    try {
      await creationDraft(draftKey, current);
      const { generateSeedWorld } = await import("../lib/seedWorld");
      const scenario = await generateSeedWorld({ ...current, checkpoint: current.scenario, settings,
        onProgress: setProgress,
        onCheckpoint: async scenario => { current = { ...current, scenario }; await creationDraft(draftKey, current); setDraft(current); },
      });
      setProgress("正在保存可玩的世界");
      const initial = createInitialWorldSaveFromScenario(scenario);
      const save = await writeWorldSave({ ...initial, id: `seed-save-${scenario.id}`, storage: "local" });
      await onReady(scenario, save);
      await creationDraft(draftKey, null);
      await creationDraft(historyKey, history.filter(item => item.startedAt !== current.startedAt));
      await creationDraft(`seed-history:${current.startedAt}`, null);
    } catch (error) { setError(seedWorldErrorMessage(error)); }
    finally { running.current = false; setBusy(false); }
  };
  return <div className="wg-game-modal-overlay fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="创建新世界">
    <section className="max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-xl border border-white/15 bg-[#121b1b] p-6 text-white">
      <header className="mb-6 flex items-start justify-between"><div><p className="text-xs tracking-widest text-emerald-200">世界种子</p>
        <h2 className="mt-2 text-2xl">先有一个可以走进去的世界</h2></div>
        <button aria-label="关闭创建新世界" className="p-2" disabled={busy} onClick={onClose}><X size={20} /></button></header>
      <label className="block text-sm">你想从哪里开始？<textarea aria-label="世界想法" rows={3} maxLength={2000}
        className="mt-2 w-full rounded-lg border border-white/20 bg-black/20 p-3" value={wish} disabled={busy || Boolean(draft)}
        onChange={event => setWish(event.target.value)} placeholder="例如：幻想乡，从博丽神社和附近的山林开始，希望遇到灵梦和魔理沙。" /></label>
      <div className="my-5"><p className="mb-2 text-sm">起始范围</p><div className="grid grid-cols-3 gap-2" role="group" aria-label="起始范围">
        {[[1, "一片区域", "7 个地点"], [2, "相邻两区", "10 个地点"], [3, "三个区域", "15 个地点"]].map(([count, title, hint]) =>
          <button key={count} disabled={busy || Boolean(draft)} aria-pressed={regionCount === count} onClick={() => setRegionCount(Number(count))}
            className={`rounded-lg border p-3 text-left ${regionCount === count ? "border-emerald-200 bg-emerald-100/10" : "border-white/15"}`}>
            <span className="block text-sm">{title}</span><span className="text-xs text-white/45">{hint}</span></button>)}
      </div><p className="mt-2 text-xs text-white/45">包含场景、人物与可走通的地图。以后可在创造模式继续扩建。</p></div>
      <label className="block text-sm">画风<input aria-label="世界画风" className="mt-2 w-full rounded-lg border border-white/20 bg-black/20 p-3"
        value={artGuide} maxLength={500} disabled={busy || Boolean(draft)} onChange={event => setArtGuide(event.target.value)} /></label>
      {draft?.scenario?.mapRegions?.length ? <div className="mt-5 flex flex-wrap gap-2">{draft.scenario.mapRegions.map(region =>
        <span key={region.id} className="rounded-md border border-emerald-200/30 px-3 py-2 text-sm text-emerald-100">{region.name}</span>)}</div> : null}
      {progress && <p role="status" className="mt-5 text-sm text-emerald-100">{progress}{busy ? ` · 从首次开始已过 ${Math.floor(elapsed / 60)}分${elapsed % 60}秒` : ""}</p>}
      {error && <p role="alert" className="mt-4 whitespace-pre-wrap text-sm text-red-200">{error}</p>}
      <p className="mt-5 text-xs text-white/45">将调用当前配置的文字与图片服务。生成期间请保持页面打开；已保存的规划和场景图片可以继续使用。</p>
      <button className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-200 px-4 py-3 font-semibold text-emerald-950 disabled:opacity-40"
        disabled={busy || !loaded || !wish.trim()} onClick={() => void generate()}>
        {busy ? <LoaderCircle size={18} className="animate-spin" /> : <ArrowRight size={18} />}{busy ? "正在制作" : draft ? "继续制作并进入世界" : "生成并进入世界"}</button>
      {draft && !busy && <button className="mt-3 text-xs text-white/50 underline" onClick={async () => {
        try {
          const key = `seed-history:${draft.startedAt}`;
          await creationDraft(key, draft);
          const next = [...history.filter(item => item.key !== key), { key, wish: draft.wish, startedAt: draft.startedAt }];
          await creationDraft(historyKey, next); await creationDraft(draftKey, null);
          setHistory(next); setDraft(undefined); setProgress(""); setError("");
        } catch (error) { setError(seedWorldErrorMessage(error)); }
      }}>保留这份进度，另建新世界</button>}
      {!draft && !busy && history.length > 0 && <div className="mt-5 border-t border-white/15 pt-3">
        <p className="mb-2 text-sm">继续保留的制作进度</p>
        {history.map(item => <button key={item.key} className="mt-2 block w-full rounded border border-white/15 p-3 text-left text-xs" onClick={async () => {
          try {
            const value = await creationDraft<Draft>(item.key);
            if (!value) throw new Error("这份制作进度已不存在。");
            if (value.scenario && await readLocalWorldSave(`seed-save-${value.scenario.id}`)) {
              const next = history.filter(link => link.key !== item.key);
              await creationDraft(historyKey, next); await creationDraft(item.key, null); setHistory(next);
              setProgress("这个世界已制作完成，请回到首页打开对应的本机存档。");
              return;
            }
            await creationDraft(draftKey, value);
            setDraft(value); setWish(value.wish); setArtGuide(value.artGuide); setRegionCount(value.regionCount);
            setProgress("已恢复这份制作进度，可以继续。"); setError("");
          } catch (error) { setError(seedWorldErrorMessage(error)); }
        }}>{new Date(item.startedAt).toLocaleString()} · {item.wish.slice(0, 70)}</button>)}
      </div>}
    </section>
  </div>;
}
