import React from "react";
import { LoaderCircle, RefreshCw, RotateCcw } from "lucide-react";
import type { Scenario } from "../../types/game";
import type { GameSettings } from "../../config/defaultSettings";
import { PanoramaViewer } from "../PanoramaViewer";
import { checkCreatorSceneRedrawSupport, generateSceneImage, placeOpeningHotspots } from "../../lib/api";
import { creatorWorldEditRevision } from "../../../shared/creatorWorldEdits";
import {
  prepareCreatorSceneRedraw, creatorSceneRedrawRequest, acceptCreatorSceneRedrawResult,
  applyCreatorSceneRedraw, restoreCreatorSceneImage,
  creatorSceneRedrawEntranceRequests,
  type CreatorSceneRedrawSnapshot, type CreatorSceneRedrawCandidate,
} from "../../lib/creatorSceneRedraw";

export function CreatorSceneRedraw({ scenario, locationId, imageUrl, settings, busy, current, onBusyChange, onSave }: {
  key?: string;
  scenario: Scenario; locationId: string; imageUrl: string; settings: GameSettings; busy: boolean;
  current: () => Scenario | null;
  onBusyChange: (busy: boolean) => void;
  onSave: (scenario: Scenario, expectedRevision: string) => Promise<void>;
}) {
  const [snapshot, setSnapshot] = React.useState<CreatorSceneRedrawSnapshot | null>(null);
  const [candidate, setCandidate] = React.useState<CreatorSceneRedrawCandidate | null>(null);
  const [showCandidate, setShowCandidate] = React.useState(true);
  const [instruction, setInstruction] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [error, setError] = React.useState("");
  const [running, setRunning] = React.useState(false);
  const run = React.useRef(false);
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; onBusyChange(false); };
  }, [onBusyChange]);
  const perform = async (work: () => Promise<void>) => {
    if (run.current || busy) return;
    run.current = true; setRunning(true); onBusyChange(true); setError("");
    try { await work(); }
    catch (cause) { if (alive.current) { setStatus(""); setError(cause instanceof Error ? cause.message : "操作失败，原图保留。"); } }
    finally { run.current = false; if (alive.current) { setRunning(false); onBusyChange(false); } }
  };
  const getCurrent = () => {
    const value = current();
    if (!alive.current || !value || value.id !== scenario.id) throw new Error("工程已关闭或切换，本次结果未应用。");
    return value;
  };
  const open = () => {
    setError(""); setStatus("");
    try { setSnapshot(prepareCreatorSceneRedraw(getCurrent(), locationId)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "此场景暂不能重画。"); }
  };
  const generate = () => perform(async () => {
    const before = getCurrent();
    const prepared = prepareCreatorSceneRedraw(before, locationId);
    setSnapshot(prepared); setStatus("正在检查图片服务…");
    await checkCreatorSceneRedrawSupport();
    const request = creatorSceneRedrawRequest(prepared, getCurrent(), settings, instruction);
    setStatus(`正在生成新图 · 参考 ${prepared.references.length} 张图片`);
    const image = await generateSceneImage(request);
    getCurrent();
    setCandidate(acceptCreatorSceneRedrawResult(prepared, image, instruction));
    setShowCandidate(true); setStatus("新图已生成，尚未替换。");
  });
  const adopt = () => perform(async () => {
    if (!candidate) return;
    const before = getCurrent();
    // Validate the revision before paying for entrance recognition as well as after it.
    creatorSceneRedrawRequest(candidate.snapshot, before, settings, instruction);
    const requests = creatorSceneRedrawEntranceRequests(candidate, before, settings);
    const placements = [];
    for (const [index, request] of requests.entries()) {
      setStatus(`正在识别入口 ${index + 1}/${requests.length} · ${request.destinations[0].name}`);
      placements.push(...await placeOpeningHotspots(request));
    }
    const result = applyCreatorSceneRedraw(getCurrent(), candidate, placements);
    setStatus("正在保存新版本…");
    await onSave(result, candidate.snapshot.revision);
    if (!alive.current) return;
    setCandidate(null); setSnapshot(null); setStatus("已采用新图。旧版本已保留；原人物入景需要检查更新。");
  });
  const restore = (imageId: string) => perform(async () => {
    const before = getCurrent();
    const restored = restoreCreatorSceneImage(before, locationId, imageId);
    setStatus("正在换回并保存…");
    await onSave(restored, creatorWorldEditRevision(before));
    if (alive.current) { setSnapshot(null); setCandidate(null); setStatus("已换回所选图片和对应入口。"); }
  });
  const scene = scenario.openingScenes?.flatMap(opening => [opening.scene, ...(opening.scenes || [])])
    .find(item => item.state.flags.presetLocationId === locationId);
  const history = scene?.imageVariants.filter(image => image.creatorSavedNavigation && image.id !== scene.activeImageId) || [];
  const previewUrl = candidate && showCandidate ? candidate.image.url : imageUrl;
  const disabled = busy || running;
  const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded border border-white/15 px-3 text-xs text-white/75 hover:bg-white/10 disabled:opacity-40";
  return <div data-testid="creator-scene-redraw">
    {candidate && <div className="mb-2 flex gap-2">
      <button type="button" className={button} aria-pressed={!showCandidate} onClick={() => setShowCandidate(false)}>当前使用</button>
      <button type="button" className={button} aria-pressed={showCandidate} onClick={() => setShowCandidate(true)}>新图 · 未采用</button>
    </div>}
    <div className="relative h-[min(52dvh,420px)] w-full overflow-hidden" data-testid="creator-result-panorama">
      <PanoramaViewer src={previewUrl} resetKey={previewUrl} motionIntensity="off" />
    </div>
    {!snapshot && <button type="button" className={`${button} mt-3`} disabled={disabled} onClick={open}>
      <RefreshCw size={14} />重新生成
    </button>}
    {snapshot && <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
      <div className="flex items-center justify-between text-xs text-white/55">
        <span>参考图片</span>
        <button type="button" className="min-h-8 px-2 hover:text-white disabled:opacity-40" disabled={disabled}
          onClick={() => { setSnapshot(null); setCandidate(null); setStatus(""); }}>收起</button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {snapshot.references.map((reference, index) => <figure key={reference.locationId} className="min-w-0">
          <img src={reference.url} alt={`${index ? "邻接场景" : "当前场景"}：${reference.name}`}
            className="aspect-[2/1] w-full rounded border border-white/10 object-cover" />
          <figcaption className="mt-1 truncate text-xs text-white/65" title={reference.name}>
            {index ? "相邻 · " : "当前 · "}{reference.name}
          </figcaption>
        </figure>)}
      </div>
      <textarea aria-label="希望怎么改（可选）" placeholder="希望怎么改？（可选）" rows={2}
        value={instruction} maxLength={1200} disabled={disabled}
        onChange={event => setInstruction(event.target.value)}
        className="w-full resize-y rounded border border-white/15 bg-black/25 px-3 py-2 text-sm text-white placeholder:text-white/35" />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={disabled} onClick={() => void generate()}>
          {running ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          {candidate ? "再生成一张" : "生成新图"}
        </button>
        {candidate && <button type="button" disabled={disabled} onClick={() => void adopt()}
          className={`${button} border-emerald-400/30 bg-emerald-400/10 text-emerald-200`}>采用这张</button>}
      </div>
      <p className="text-xs text-white/40">生成会调用图片 AI。采用时识别入口并保存，旧图保留。</p>
    </div>}
    {status && <p role="status" className="mt-2 text-xs text-emerald-200/80">{status}</p>}
    {error && <p role="alert" className="mt-2 text-xs text-rose-200">{error}</p>}
    {history.length > 0 && <details className="mt-3 border-t border-white/10 pt-3">
      <summary className="cursor-pointer text-xs text-white/60">旧版本（{history.length}）</summary>
      <div className="mt-2 space-y-2">{history.slice().reverse().map(image => <div key={image.id} className="flex items-center gap-3">
        <img src={image.url} alt="保留的场景版本" className="h-12 w-24 rounded object-cover" />
        <span className="min-w-0 flex-1 text-xs text-white/50">{new Date(image.createdAt).toLocaleString("zh-CN")}</span>
        <button type="button" className={button} disabled={disabled} onClick={() => void restore(image.id)}>
          <RotateCcw size={14} />换回
        </button>
      </div>)}</div>
    </details>}
  </div>;
}
