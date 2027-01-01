import { useEffect, useRef, useState } from "react";
import { ArrowLeft, LoaderCircle, RefreshCw, Sparkles, Square, Upload, X } from "lucide-react";
import type { GameSettings } from "../config/defaultSettings";
import { loadSettings } from "../lib/storage";
import type { Scenario } from "../types/game";
import "./characterAnimationStudio.css";
import { CharacterAnimationPlayer } from "./CharacterAnimationPlayer";
import { createAnimationBinding, resolveProjectAssetsForRequest } from "../lib/creatorProjectAssets";
import type { CharacterAnimationBinding } from "../lib/characterAnimationAssets";

export type AnimationSource = { image: string; name: string; characterId?: string; portraitId?: string; portraitKind?: "reference" | "variant"; binding?: CharacterAnimationBinding };
type Source = AnimationSource;
type Job = { id: string; name: string; status: string; stage: string; progress: number; error?: string; elapsedMs?: number; manifestUrl?: string };
type Props = { source?: Source; portraits?: Source[]; settings?: GameSettings; onClose?: () => void; onBinding?: (binding: CharacterAnimationBinding) => void };
const busy = (job: Job | null) => Boolean(job && ["queued", "analyzing", "rendering"].includes(job.status));

async function request(url: string, body?: unknown, options: RequestInit = {}) {
  if (body !== undefined) body = await resolveProjectAssetsForRequest(body);
  const response = await fetch(url, {
    ...options, method: options.method || (body === undefined ? "GET" : "POST"),
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    signal: options.signal || AbortSignal.timeout(20_000),
  });
  const value = await response.json().catch(() => ({ error: "当前服务尚未启用人物动画 API。" }));
  if (!response.ok || value.error) throw new Error(value.error || "请求失败。");
  return value;
}

export function CharacterAnimationStudio({ source: fixedSource, portraits, settings, onClose, onBinding }: Props) {
  const [projects, setProjects] = useState<Scenario[]>([]);
  const [projectId, setProjectId] = useState("");
  const [profileId, setProfileId] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [portraitKey, setPortraitKey] = useState("");
  const [uploaded, setUploaded] = useState<Source | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [animation, setAnimation] = useState<CharacterAnimationBinding | null>(null);
  const [available, setAvailable] = useState(false);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [libraryError, setLibraryError] = useState("");
  const [localSettings] = useState(() => settings || loadSettings());
  const dialog = useRef<HTMLDialogElement>(null);
  const revision = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const project = projects.find((item) => item.id === projectId);
  const profile = project?.characterProfiles?.find((item) => item.id === profileId);
  const reference = profile?.referenceImages?.find((item) => item.id === referenceId);
  const selected: Source = (fixedSource && portraits?.find(p => `${p.portraitKind}:${p.portraitId}` === portraitKey)) || fixedSource || uploaded || {
    image: reference?.cutoutImage || reference?.image || "", name: profile?.name || "",
    characterId: profile?.id, portraitId: reference?.id, portraitKind: "reference",
    binding: project?.characterAnimations?.find(b => b.characterId === profile?.id && b.portraitId === reference?.id && b.portraitKind === "reference"),
  };
  const callbacks = useRef({ onBinding, selected });
  callbacks.current = { onBinding, selected };
  const selectProfile = (world: Scenario | undefined, id?: string) => {
    const item = world?.characterProfiles?.find((p) => p.id === id) || world?.characterProfiles?.find((p) => p.referenceImages?.length);
    setProfileId(item?.id || "");
    setReferenceId(item?.artProfile?.selectedReferenceId || item?.referenceImages?.[0]?.id || "");
    setUploaded(null);
  };
  useEffect(() => {
    if (onClose) dialog.current?.showModal();
  }, [onClose]);
  useEffect(() => {
    if (selected.binding || !import.meta.env.DEV) return;
    const controller = new AbortController();
    request("/api/character-animations/status", undefined, { signal: controller.signal })
      .then((value) => { setAvailable(value.available === true); if (!value.available) setError(value.reason); })
      .catch((reason) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [refresh, selected.binding]);
  useEffect(() => {
    if (fixedSource) return;
    const controller = new AbortController();
    setLibraryError("");
    request("/api/local-projects/scenarios", undefined, { signal: controller.signal }).then((value) => {
      const list: Scenario[] = (value.scenarios || []).filter((item: Scenario) => item.characterProfiles?.some((p) => p.referenceImages?.length));
      setProjects(list);
      const query = new URLSearchParams(location.search);
      const initial = list.find((item) => item.id === query.get("world")) ||
        list.reduce<Scenario | undefined>((best, item) => !best || (item.characterProfiles?.length || 0) > (best.characterProfiles?.length || 0) ? item : best, undefined);
      setProjectId(initial?.id || ""); selectProfile(initial, query.get("character") || undefined);
      const requestedProfile = initial?.characterProfiles?.find((item) => item.id === query.get("character"));
      if (requestedProfile?.referenceImages?.some((item) => item.id === query.get("reference"))) setReferenceId(query.get("reference")!);
    }).catch((reason) => { if (!controller.signal.aborted) setLibraryError(reason.message); });
    return () => controller.abort();
  }, [Boolean(fixedSource)]);
  useEffect(() => {
    if (fixedSource || uploaded || !projectId || !profileId || !referenceId) return;
    const url = new URL(location.href);
    url.searchParams.set("world", projectId); url.searchParams.set("character", profileId); url.searchParams.set("reference", referenceId);
    history.replaceState(null, "", url);
  }, [fixedSource, uploaded, projectId, profileId, referenceId]);
  useEffect(() => {
    revision.current++;
    const controller = new AbortController();
    setJob(null); setAnimation(selected.binding || null); setError(""); setSubmitting(false); setChecking(false);
    if (!selected.image) return;
    if (selected.binding || !import.meta.env.DEV) return;
    setChecking(true);
    request("/api/character-animations/lookup", { image: selected.image }, { signal: controller.signal })
      .then((value) => setJob(value.job))
      .catch((reason) => { if (!controller.signal.aborted) setError(reason.message); })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [selected.image, selected.binding?.report, refresh]);
  useEffect(() => {
    if (job?.status !== "ready" || !job.manifestUrl) return;
    let active = true;
    const { selected: source } = callbacks.current;
    void createAnimationBinding({
      characterId: source.characterId || "uploaded",
      portraitId: source.portraitId || "uploaded", portraitKind: source.portraitKind || "reference",
      source: source.image,
    }, job.manifestUrl).then(binding => {
      if (!active) return;
      setAnimation(binding); callbacks.current.onBinding?.(binding);
    }).catch(reason => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [job?.status, job?.manifestUrl]);
  useEffect(() => {
    if (!busy(job)) return;
    let alive = true, timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const poll = async () => {
      try {
        const value = await request(`/api/character-animations/jobs/${job!.id}`, undefined, { signal: controller.signal });
        if (!alive) return;
        setJob(value.job); setError("");
        if (busy(value.job)) timer = setTimeout(poll, 1500);
      } catch (reason) {
        if (alive) { setError((reason as Error).message); timer = setTimeout(poll, 4000); }
      }
    };
    timer = setTimeout(poll, 500);
    return () => { alive = false; clearTimeout(timer); controller.abort(); };
  }, [job?.id, busy(job)]);
  const generate = async () => {
    const currentRevision = revision.current;
    setSubmitting(true); setError("");
    try {
      const result = await request("/api/character-animations/jobs", { ...selected, settings: settings || localSettings });
      if (revision.current === currentRevision) setJob(result.job);
    } catch (reason) { if (revision.current === currentRevision) setError((reason as Error).message); }
    finally { if (revision.current === currentRevision) setSubmitting(false); }
  };
  const cancel = async () => {
    if (!job) return;
    const id = job.id, currentRevision = revision.current;
    try {
      await request(`/api/character-animations/jobs/${id}`, undefined, { method: "DELETE" });
      const value = await request(`/api/character-animations/jobs/${id}`);
      if (revision.current === currentRevision) setJob(value.job);
    } catch (reason) { if (revision.current === currentRevision) setError((reason as Error).message); }
  };
  const upload = async (file?: File) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20 * 1024 ** 2) { setError("请选择不超过 20MB 的 PNG、JPEG 或 WebP。"); return; }
    try {
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("读取图片失败。"));
        reader.readAsDataURL(file);
      });
      setUploaded({ image, name: file.name.replace(/\.[^.]+$/, "") }); setError("");
    } catch (reason) { setError((reason as Error).message); }
  };
  const content = <div className="character-animation-studio">
    <header className="animation-heading">
      <div><span>人物素材</span><h1>动态立绘</h1></div>
      {onClose ? <button title="关闭动态立绘" aria-label="关闭动态立绘" onClick={onClose}><X size={20} /></button> :
        <a href="/" title="返回游戏" aria-label="返回游戏"><ArrowLeft size={20} /></a>}
    </header>
    <div className="animation-layout">
      <aside className="animation-source">
        {fixedSource && portraits && portraits.length > 1 && <label className="animation-selection">
          立绘版本
          <select aria-label="立绘版本" value={`${selected.portraitKind}:${selected.portraitId}`} onChange={e => setPortraitKey(e.target.value)}>
            {portraits.map(p => <option key={`${p.portraitKind}:${p.portraitId}`} value={`${p.portraitKind}:${p.portraitId}`}>{p.name}</option>)}
          </select>
        </label>}
        {!fixedSource && <div className="animation-selection">
          <label>世界<select aria-label="世界" value={projectId} onChange={(event) => { setProjectId(event.target.value); selectProfile(projects.find((item) => item.id === event.target.value)); }}>
            {projects.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select></label>
          <label>人物<select aria-label="人物" value={profileId} onChange={(event) => selectProfile(project, event.target.value)}>
            {(project?.characterProfiles || []).filter((p) => p.referenceImages?.length).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>人设版本<select aria-label="人设版本" value={referenceId} onChange={(event) => { setReferenceId(event.target.value); setUploaded(null); }}>
            {(profile?.referenceImages || []).map((item, index) => <option key={item.id} value={item.id}>第 {index + 1} 版{item.id === profile?.artProfile?.selectedReferenceId ? " · 当前" : ""}</option>)}
          </select></label>
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} />
          <button className="animation-upload" onClick={() => fileInput.current?.click()}><Upload size={16} />上传人物图</button>
        </div>}
        <figure>{selected.image ? <img src={selected.image} alt={`${selected.name}原图`} /> : <span>未选择人物图片</span>}<figcaption>{selected.name || "人物"}</figcaption></figure>
        <div className="animation-task">
          <button className="animation-generate" disabled={!available || !selected.image || checking || submitting || busy(job) || Boolean(animation) || job?.status === "ready"} onClick={() => void generate()}>
            {submitting || busy(job) ? <LoaderCircle size={17} className="animation-spinner" /> : <Sparkles size={17} />}
            {animation || job?.status === "ready" ? "已生成" : busy(job) || submitting ? "生成中" : job?.status === "error" || job?.status === "cancelled" ? "重新生成" : "生成动态立绘"}
          </button>
          <div className="animation-task-tools">
            <button aria-label="刷新任务状态" title="刷新任务状态" onClick={() => setRefresh((n) => n + 1)}><RefreshCw size={16} /></button>
            {busy(job) && <button title="取消生成" onClick={() => void cancel()}><Square size={14} />取消</button>}
          </div>
          <p role="status">{animation ? "已登记动画资源" : checking ? "检查已有资源" : submitting ? "提交任务" : job?.stage || (available ? "本地动画模型就绪" : "本地动画模型未就绪")}</p>
          {busy(job) && <progress aria-label="动态立绘生成进度" max={1} value={job?.progress || 0} />}
          {job?.elapsedMs !== undefined && <p className="animation-duration">本次任务 {(job.elapsedMs / 1000).toFixed(1)} 秒</p>}
          {(error || job?.error || libraryError) && <p className="animation-error" role="alert">{error || job?.error || libraryError}</p>}
        </div>
      </aside>
      <section className="animation-result" aria-label="动态立绘结果" data-job-id={job?.id || ""} data-status={job?.status || "empty"}>
        {animation ? <CharacterAnimationPlayer binding={animation} onSettings={nextSettings => {
          const next = { ...animation, settings: nextSettings };
          setAnimation(next); onBinding?.(next);
        }} /> :
          <div className="animation-empty">{busy(job) || submitting ? <LoaderCircle className="animation-spinner" size={28} /> : <Sparkles size={28} />}<span>{job?.status === "error" ? "本次未生成动态立绘" : busy(job) ? job?.stage : "暂无动态立绘"}</span></div>}
      </section>
    </div>
  </div>;
  return onClose ? <dialog className="character-animation-dialog" ref={dialog} onCancel={(event) => { event.preventDefault(); onClose(); }}>{content}</dialog> : content;
}
