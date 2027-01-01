import { useState, useSyncExternalStore } from "react";
import { ArrowLeft, LoaderCircle, Save, X } from "lucide-react";
import type { useSceneSession } from "../hooks/useSceneSession";
import { creationRegionRequest, creationSceneImage, initialCreationTile } from "../lib/worldCreation";
import { WorldCreationPanel } from "./gameScreen/WorldCreationPanel";

export function WorldCreationWorkspace({ session, onExit }: {
  session: ReturnType<typeof useSceneSession>;
  onExit: () => void;
}) {
  const [previewId, setPreviewId] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);
  const [wish, setWish] = useState("");
  const reviews = useSyncExternalStore(session.reviewDesk.subscribe, session.reviewDesk.get);
  const waiting = reviews.some(j => j.respond);
  const busy = reviews.some(j => !j.done) || session.isGenerating || session.backgroundTasks.some(task => task.status === "generating");
  const preview = session.scenesById[previewId];
  const extensions = session.worldExtensions;
  const save = async (exit = false) => {
    if (busy || saving) return;
    setSaving(true); setMessage("");
    try {
      if (!await session.saveCurrentWorld()) throw new Error("当前世界尚未保存，请稍后重试。");
      setMessage("已保存。回到首页后可以继续游玩。");
      if (exit) onExit();
    } catch (error) { setMessage((error as Error).message); }
    finally { setSaving(false); }
  };
  return <main className="fixed inset-0 flex flex-col bg-[#101416] text-white" data-testid="creation-workspace">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3">
      <div><div className="text-xs tracking-widest text-emerald-200">创造模式</div>
        <h1 className="text-lg">{session.activeWorldSaveName || session.activeScenario.title}</h1></div>
      <div className="flex items-center gap-2 text-sm">
        <span className="mr-3 text-white/50">{extensions.illustratedRegionMaps?.length || 0} 区域 · {Object.keys(session.scenesById).length} 地点 · {Object.keys(session.worldCharacters).length} 人物</span>
        <button className="wg-build-primary" disabled={busy || saving} onClick={() => setAdding(true)}>＋ 捏人</button>
        <button className="wg-build-primary" disabled={busy || saving} onClick={() => void save()}>
          {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />}保存</button>
        <button className="wg-build-primary" disabled={busy || saving} onClick={() => void save(true)}><ArrowLeft size={16} />保存并回到首页</button>
      </div>
    </header>
    <div className="relative flex min-h-0 flex-1">
      {extensions.illustratedRegionMaps?.length ? <WorldCreationPanel
        initialTileId={initialCreationTile(extensions.illustratedRegionMaps, session.currentSceneId, session.backgroundTasks)}
        tiles={extensions.illustratedRegionMaps} mapSpaces={extensions.mapSpaces} mapPortals={extensions.mapPortals}
        scenes={session.scenesById} characters={session.worldCharacters} currentSceneId={session.currentSceneId || ""}
        busy={busy || saving} tasks={session.backgroundTasks}
        onTiles={tiles => session.updateWorldExtensions(current => ({ ...current, illustratedRegionMaps: tiles, updatedAt: Date.now() }))}
        onGenerate={(tile, scene, cell, wish, size, options) => session.handleRegionAction(creationRegionRequest(tile, scene, cell, wish, size, options))}
        onVisitScene={setPreviewId}
      /> : <p className="p-8">这个存档尚未制作区域地图。请先在原创作工程中完成地图素材。</p>}
    </div>
    <footer className="border-t border-white/10 px-5 py-2 text-xs text-white/60" role="status">
      {waiting ? "设计已完成，点击左侧「查看设计」确认或修改。" : busy ? "正在制作，请保持页面打开。完成后再保存退出。" : message || session.worldSaveStatus.message || "地点生成会使用当前配置的文字和图片 API。"}
    </footer>
    {adding && <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <form className="w-full max-w-sm space-y-3 rounded-xl bg-[#171e20] p-5" onSubmit={e => {
        e.preventDefault();
        if (!wish.trim() || busy) return;
        session.startResidentDesign(wish); setWish(""); setAdding(false);
      }}>
        <label htmlFor="resident-wish">捏新人物</label>
        <textarea id="resident-wish" className="w-full rounded-lg bg-black/40 p-3" rows={4} value={wish} maxLength={2000}
          onChange={e => setWish(e.target.value)} placeholder="想让谁来到这里？平时会去哪里？" />
        <div className="flex justify-end gap-4"><button type="button" onClick={() => setAdding(false)}>取消</button>
          <button className="wg-build-primary" disabled={busy || !wish.trim()}>设计人物</button></div>
      </form>
    </div>}
    {preview && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6" role="dialog" aria-label="地点预览">
      <div className="relative max-h-full w-full max-w-5xl overflow-auto rounded-xl bg-[#171e20]">
        <button className="absolute right-3 top-3 z-10 rounded-full bg-black/75 p-2" aria-label="关闭地点预览" onClick={() => setPreviewId("")}><X /></button>
        <img className="max-h-[65dvh] w-full object-contain" src={creationSceneImage(preview)?.url} alt={preview.title} />
        <div className="p-5"><h2 className="text-xl">{preview.title}</h2>
          <div className="mt-3 flex flex-wrap gap-2">{preview.hotspots.filter(hotspot => hotspot.targetSceneId).map(hotspot =>
            <button key={hotspot.id} className="wg-build-primary" onClick={() => setPreviewId(hotspot.targetSceneId!)}>{hotspot.label}</button>)}</div>
          <p className="mt-3 text-xs text-white/45">预览地点不会移动玩家或推进游戏时间。</p>
        </div>
      </div>
    </div>}
  </main>;
}
