import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PanoramaViewer } from "./PanoramaViewer";

type ExperimentResult = {
  sceneId: string;
  sceneTitle: string;
  sceneSlug: string;
  groupLabel: string;
  size: string;
  imageUrl?: string;
  actualSize?: string;
  bytes?: number;
  elapsedMs?: number;
  error?: string;
};

type ExperimentScene = {
  sceneId: string;
  sceneTitle: string;
  sceneSlug: string;
  groupLabel: string;
  locationKey?: string;
  finalPrompt?: string;
  results: ExperimentResult[];
};

type ExperimentReport = {
  controls?: { sceneCount?: number; totalRequests?: number; requestedSizes?: string[] };
  scenes?: ExperimentScene[];
};

const REPORT_URL = "/generated-images/panorama-resolution-region-ab-20260902/report.json";

function readQuery() {
  const params = new URLSearchParams(window.location.search);
  return {
    sceneId: params.get("scene") || "",
    size: params.get("size") || "",
  };
}

function formatMegabytes(bytes: number) {
  return `${(Math.max(0, Number(bytes) || 0) / 1024 / 1024).toFixed(2)} MB`;
}

export function PanoramaResolutionAbViewer() {
  const [report, setReport] = useState<ExperimentReport | null>(null);
  const [error, setError] = useState("");
  const query = useMemo(readQuery, []);

  useEffect(() => {
    let active = true;
    fetch(REPORT_URL, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (active) setReport(data);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      active = false;
    };
  }, []);

  const samples = useMemo(() => {
    return (report?.scenes || []).flatMap((scene) =>
      (scene.results || [])
        .filter((result) => result.imageUrl && !result.error)
        .map((result) => ({ ...result, scene })),
    );
  }, [report]);

  const initialIndex = useMemo(() => {
    const exact = samples.findIndex(
      (sample) => sample.sceneId === query.sceneId && (!query.size || sample.size === query.size),
    );
    if (exact >= 0) return exact;
    const sceneOnly = samples.findIndex((sample) => sample.sceneId === query.sceneId);
    return sceneOnly >= 0 ? sceneOnly : 0;
  }, [query.sceneId, query.size, samples]);
  const [sampleIndex, setSampleIndex] = useState(0);

  useEffect(() => {
    setSampleIndex(initialIndex);
  }, [initialIndex]);

  const sample = samples[sampleIndex];
  const selectSample = (nextIndex: number) => {
    if (!samples.length) return;
    const normalized = (nextIndex + samples.length) % samples.length;
    setSampleIndex(normalized);
    const next = samples[normalized];
    const url = new URL(window.location.href);
    url.searchParams.set("scene", next.sceneId);
    url.searchParams.set("size", next.size);
    window.history.replaceState(null, "", url);
  };

  if (error) {
    return <main className="grid min-h-[100dvh] place-items-center bg-neutral-950 p-6 text-white">加载实验报告失败：{error}</main>;
  }
  if (!report || !sample) {
    return <main className="grid min-h-[100dvh] place-items-center bg-neutral-950 text-white">正在加载全景实验…</main>;
  }

  const sceneNumber = (report.scenes || []).findIndex((scene) => scene.sceneId === sample.sceneId) + 1;
  const sampleNumber = sampleIndex + 1;
  const prompt = sample.scene.finalPrompt || "";

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-black text-white">
      <PanoramaViewer src={sample.imageUrl!} resetKey={`resolution-ab-${sample.sceneId}-${sample.size}`} />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-50 flex justify-center p-3 sm:p-4">
        <div className="pointer-events-auto flex w-full max-w-4xl items-center gap-2 rounded-lg border border-white/15 bg-black/82 p-2 shadow-2xl backdrop-blur-md">
          <button type="button" aria-label="上一个样本" title="上一个样本" onClick={() => selectSample(sampleIndex - 1)} className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-white/15 text-white/80 hover:bg-white/10 hover:text-white">
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <select aria-label="选择全景实验样本" value={`${sample.sceneId}::${sample.size}`} onChange={(event) => {
              const next = samples.findIndex((item) => `${item.sceneId}::${item.size}` === event.target.value);
              if (next >= 0) selectSample(next);
            }} className="h-10 w-full rounded-md border border-white/15 bg-neutral-950 px-3 text-sm text-white outline-none focus:border-white/40">
              {samples.map((item, index) => (
                <option key={`${item.sceneId}-${item.size}-${index}`} value={`${item.sceneId}::${item.size}`}>
                  {item.scene.groupLabel} · {item.scene.sceneTitle} · {item.size}
                </option>
              ))}
            </select>
            <div className="mt-1 flex min-w-0 items-center gap-2 px-1 text-[11px] text-white/60">
              <span className="truncate">{sample.scene.groupLabel} · {sample.scene.locationKey || ""}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">场景 {sceneNumber}/{report.scenes?.length || 0}</span>
              <span className="ml-auto shrink-0">样本 {sampleNumber}/{samples.length}</span>
            </div>
          </div>
          <button type="button" aria-label="下一个样本" title="下一个样本" onClick={() => selectSample(sampleIndex + 1)} className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-white/15 text-white/80 hover:bg-white/10 hover:text-white">
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-50 flex justify-center p-3 sm:p-4">
        <div className="pointer-events-auto w-full max-w-4xl rounded-lg border border-white/10 bg-black/72 p-3 text-xs text-white/70 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <strong className="text-white">{sample.scene.sceneTitle}</strong>
            <span>{sample.size} · 实际 {sample.actualSize || "未知"}</span>
            <span>{formatMegabytes(sample.bytes || 0)} · {Math.round((sample.elapsedMs || 0) / 1000)} 秒</span>
          </div>
          <details className="mt-2">
            <summary className="cursor-pointer text-white/80">查看当前场景最终提示词</summary>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-5 text-white/60">{prompt}</pre>
          </details>
        </div>
      </div>
    </main>
  );
}
