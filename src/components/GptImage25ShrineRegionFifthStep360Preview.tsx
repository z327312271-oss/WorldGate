import { useEffect, useRef, useState } from "react";
import { ExternalLink, Globe2, Image as ImageIcon, Layers, RefreshCw, Users } from "lucide-react";
import { PanoramaViewer, type PanoramaPosition } from "./PanoramaViewer";

const isModelAb = new URLSearchParams(window.location.search).get("run") === "modelab";
const is4k = isModelAb || new URLSearchParams(window.location.search).get("run") === "flare4k";
const replayBase = "/generated-images/ahri-image2-shrine-fifth-step-replay-20260910";
const emptyBase = `/generated-images/${is4k
  ? "ahri-flare-4k-shrine-region-20260910"
  : "gpt-image-25-shrine-panorama-repaired-20260910"}`;
const peopleBase = `/generated-images/${is4k
  ? "ahri-flare-4k-shrine-fifth-step-20260910"
  : "gpt-image-25-shrine-panorama-repaired-fifth-step-20260910"}`;
const scenes = [
  { id: "shrine_approach", label: "神社参道" },
  { id: "shrine_courtyard", label: "神社前庭" },
  { id: "shrine_worship_hall", label: "博丽神社拜殿" },
  { id: "shrine_residence", label: "巫女居所" },
  { id: "shrine_rear_grounds", label: "神社后方林地" },
  { id: "shrine_boundary", label: "境界边缘" },
];

type Entry = {
  ok?: boolean;
  error?: string;
  elapsedMs?: number;
  verification?: { raw4k?: boolean; sourceSize?: string; expected?: string[] };
  result?: {
    materialImage?: { url?: string; sourceSize?: string; size?: string };
    candidates?: Array<{ characterName?: string; entityName?: string; stateLabel?: string }>;
    debugImages?: { sceneIslandWarnings?: string[] };
  };
};
type Report = {
  scenes?: Record<string, Entry>;
  inputs?: Array<{
    locationId: string;
    requiredCharacters: string[];
    actions?: Array<{ characterName: string; stateLabel: string }>;
  }>;
};
type Assembly = { scenes?: Record<string, { url?: string; error?: string }> };

export function GptImage25ShrineRegionFifthStep360Preview() {
  const [sceneId, setSceneId] = useState(() => {
    const id = new URLSearchParams(window.location.search).get("scene");
    return scenes.some((scene) => scene.id === id) ? id! : scenes[0].id;
  });
  const [mode, setMode] = useState<"empty" | "material" | "image2" | "reassembled">(
    () => isModelAb
      ? new URLSearchParams(window.location.search).get("model") === "flare" ? "material"
        : new URLSearchParams(window.location.search).get("model") === "empty" ? "empty" : "image2"
      : "empty",
  );
  const [report, setReport] = useState<Report>({});
  const [replay, setReplay] = useState<Report>({});
  const [assembly, setAssembly] = useState<Assembly>({});
  const [refresh, setRefresh] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [ready, setReady] = useState(false);
  const position = useRef<PanoramaPosition | null>(null);
  const scene = scenes.find((item) => item.id === sceneId) || scenes[0];
  const entry = mode === "image2" ? replay.scenes?.[scene.id] : report.scenes?.[scene.id];
  const material = entry?.result?.materialImage;
  const reassembled = assembly.scenes?.[scene.id];
  const empty = `${emptyBase}/${scene.id}-${scene.id === "shrine_rear_grounds" ? "connector" : "text"}.png`;
  const src = mode === "empty" ? empty : mode === "reassembled" ? reassembled?.url : material?.url;
  const expected = entry?.verification?.expected
    || report.inputs?.find((input) => input.locationId === sceneId)?.requiredCharacters || [];
  const actual = entry?.result?.candidates?.map((candidate) => candidate.characterName || candidate.entityName || "") || [];

  useEffect(() => {
    document.title = `${scene.label} · ${isModelAb ? "Image2 / Flare 对照" : is4k ? "Flare 4K" : "旧版"} 整区实验`;
  }, [scene.label]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`${peopleBase}/report.json`, { cache: "no-store", signal: controller.signal });
        if (!response.ok || !response.headers.get("content-type")?.includes("json")) {
          throw new Error("人物阶段尚未返回报告");
        }
        const next: Report = await response.json();
        if (!controller.signal.aborted) {
          setReport(next);
          setLoadError("");
        }
        if (isModelAb) {
          const replayResponse = await fetch(`${replayBase}/report.json`, { cache: "no-store", signal: controller.signal });
          if (!replayResponse.ok || !replayResponse.headers.get("content-type")?.includes("json")) {
            throw new Error("Image2 对照报告尚未就绪");
          }
          const nextReplay: Report = await replayResponse.json();
          if (!controller.signal.aborted) setReplay(nextReplay);
          return;
        }
        const composed = await fetch(`${peopleBase}/reassembly.json`, { cache: "no-store", signal: controller.signal });
        if (composed.ok && composed.headers.get("content-type")?.includes("json")) {
          const nextAssembly: Assembly = await composed.json();
          if (!controller.signal.aborted) setAssembly(nextAssembly);
        }
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : String(error));
      }
    }
    void load();
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => { setReady(false); }, [src]);

  function selectMode(nextMode: typeof mode) {
    setMode(nextMode);
    if (isModelAb) {
      const next = new URL(window.location.href);
      next.searchParams.set("model", nextMode === "material" ? "flare" : nextMode);
      window.history.replaceState(null, "", next);
    }
  }

  function selectScene(id: string) {
    setSceneId(id);
    position.current = null;
    const next = new URL(window.location.href);
    next.searchParams.set("scene", id);
    window.history.replaceState(null, "", next);
  }

  const modes = [
    { id: "empty" as const, label: "空景", icon: ImageIcon, available: true },
    ...(isModelAb ? [{ id: "image2" as const, label: "Image2", icon: Users,
      available: Boolean(replay.scenes?.[scene.id]?.result?.materialImage?.url) }] : []),
    { id: "material" as const, label: isModelAb ? "2.5 Flare" : "多人母图", icon: Users,
      available: Boolean(report.scenes?.[scene.id]?.result?.materialImage?.url) },
    ...(!isModelAb ? [{ id: "reassembled" as const, label: "贴片重组", icon: Layers,
      available: Boolean(reassembled?.url) }] : []),
  ];
  return (
    <main data-ready={ready} data-image-url={src || ""} data-mode={mode}
      className="relative h-[100dvh] w-full overflow-hidden bg-neutral-950 text-white">
      {src ? <PanoramaViewer
        src={src}
        resetKey={`shrine-${scene.id}`}
        initialPosition={position.current}
        onPositionChange={(value) => {
          position.current = value;
          const main = document.querySelector("main[data-mode]");
          main?.setAttribute("data-yaw", String(value.yaw));
          main?.setAttribute("data-pitch", String(value.pitch));
        }}
        onVisualReady={(value) => { if (value.src === src) setReady(true); }}
        motionIntensity="off"
        lookMode="drag"
      /> : <div className="grid h-full place-items-center text-sm text-white/65">
        {entry?.error || loadError || "此地点的所选结果尚未完成"}
      </div>}
      <header className="absolute inset-x-0 top-0 z-10 max-h-[45dvh] overflow-y-auto border-b border-white/15 bg-neutral-950/90 p-3 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Globe2 size={18} className="text-emerald-300" />
          <h1 className="text-base font-semibold">{scene.label}</h1>
          <span className="text-xs text-white/65">{isModelAb
            ? `Ahri · ${mode === "empty" ? "同一空景" : mode === "image2" ? "gpt-image-2 · high" : "gpt-image-2.5-flare · high（已有结果）"}`
            : is4k ? "Ahri · gpt-image-2.5-flare · high" : "旧版对照"}</span>
          <span className="text-xs text-emerald-200">
            {mode === "empty" && is4k ? "空景原始 3840×1920" : material?.sourceSize ? `母图原始 ${material.sourceSize}` : "原始尺寸未记录"}
          </span>
          <button type="button" title="刷新实验结果" aria-label="刷新实验结果" onClick={() => setRefresh((value) => value + 1)} className="ml-auto grid h-8 w-8 shrink-0 place-items-center hover:bg-white/10"><RefreshCw size={16} /></button>
          <a href={isModelAb ? `${replayBase}/report.json` : `${peopleBase}/index.html`}
            title="打开实验报告" aria-label="打开实验报告" className="grid h-8 w-8 shrink-0 place-items-center hover:bg-white/10"><ExternalLink size={16} /></a>
        </div>
        <nav aria-label="地点" className="mt-2 flex flex-wrap gap-1">
          {scenes.map((item) => <button key={item.id} type="button" aria-pressed={item.id === sceneId} onClick={() => selectScene(item.id)} className={`border-b-2 px-3 py-2 text-xs ${item.id === sceneId ? "border-emerald-300 text-emerald-100" : "border-transparent text-white/65 hover:bg-white/10"}`}>{item.label}</button>)}
        </nav>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div role="group" aria-label="图层对照" className="flex border border-white/20">
            {modes.map((item) => <button key={item.id} type="button" aria-pressed={mode === item.id} disabled={!item.available} onClick={() => selectMode(item.id)} className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs disabled:opacity-30 ${mode === item.id ? "bg-white/20" : "hover:bg-white/10"}`}><item.icon size={14} />{item.label}</button>)}
          </div>
          <span className="text-xs text-white/70">{expected.length ? `要求 ${expected.length} 人：${expected.join("、")}` : actual.join("、") || loadError}</span>
          {src && !ready && <span className="text-xs text-amber-200">图片加载中</span>}
        </div>
        {entry?.error && <p role="alert" className="mt-2 text-xs text-amber-200">{entry.error}</p>}
        {isModelAb && <details className="mt-2 text-xs text-white/65">
          <summary className="cursor-pointer">共同动作要求</summary>
          {replay.inputs?.find((input) => input.locationId === sceneId)?.actions?.map((action) =>
            <p key={action.characterName} className="mt-1">{action.characterName}：{action.stateLabel}</p>)}
        </details>}
        {!isModelAb && !!entry?.result?.candidates?.length && <details className="mt-2 text-xs text-white/65">
          <summary className="cursor-pointer">人物动作与验收（提取 {actual.length} 人）</summary>
          {entry.result.candidates.map((candidate, index) => <p key={index} className="mt-1">{candidate.characterName || candidate.entityName}：{candidate.stateLabel || "未记录动作"}</p>)}
          {entry.result.debugImages?.sceneIslandWarnings?.map((warning, index) => <p key={index} className="mt-1 text-amber-200">{warning}</p>)}
        </details>}
      </header>
    </main>
  );
}
