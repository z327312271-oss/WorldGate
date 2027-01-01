import { useEffect, useMemo, useState } from "react";
import { PanoramaViewer, type PanoramaViewState } from "./PanoramaViewer";

const reportUrl = "/generated-images/five-region-action-guide-factorial-20260901/report.json";
const outputPrefix = "/generated-images/five-region-action-guide-factorial-20260901/";
const variantOrder = ["A", "B", "C", "D"] as const;
const variantLabels: Record<string, string> = {
  A: "A 简单动作 / 无编号",
  B: "B 简单动作 / 有编号",
  C: "C 互动动作 / 无编号",
  D: "D 互动动作 / 有编号",
};

type RecordEntry = {
  sceneId: string;
  sceneName: string;
  regionName: string;
  variantId: string;
  action: "simple" | "interactive";
  guide: boolean;
  status: string;
  prompt?: string;
  inputOrder?: Array<{ index: number; label: string; url: string }>;
  outputFile?: string;
  elapsedMs?: number;
  outputSize?: { width: number; height: number };
};

type ExperimentReport = {
  records?: Record<string, RecordEntry>;
  blindOrders?: Record<string, string[]>;
};

type SceneEntry = {
  id: string;
  name: string;
  regionName: string;
  baseUrl: string;
  guideUrl?: string;
  records: Record<string, RecordEntry>;
};

function buildSceneEntries(report: ExperimentReport): SceneEntry[] {
  const grouped = new Map<string, SceneEntry>();
  for (const record of Object.values(report.records || {})) {
    if (!record?.sceneId) continue;
    const current = grouped.get(record.sceneId) || {
      id: record.sceneId,
      name: record.sceneName,
      regionName: record.regionName,
      baseUrl: record.inputOrder?.[0]?.url || "",
      records: {},
    };
    current.records[record.variantId] = record;
    const guide = record.inputOrder?.find((item) => item.label.includes("编号位置图"));
    if (guide?.url) current.guideUrl = guide.url;
    grouped.set(record.sceneId, current);
  }
  const sceneOrder = Object.keys(report.blindOrders || {});
  return [...grouped.values()].sort((left, right) => {
    const leftIndex = sceneOrder.indexOf(left.id);
    const rightIndex = sceneOrder.indexOf(right.id);
    return (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) -
      (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex);
  });
}

function toOutputUrl(file: string | undefined) {
  return file ? `${outputPrefix}${file}` : "";
}

function getQueryValue(key: string) {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get(key) || "";
}

export function FiveRegionActionGuide360Preview() {
  const [report, setReport] = useState<ExperimentReport | null>(null);
  const [sceneId, setSceneId] = useState(() => getQueryValue("scene"));
  const [variantId, setVariantId] = useState(() => getQueryValue("variant") || "A");
  const [viewState, setViewState] = useState<PanoramaViewState | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(reportUrl)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((value: ExperimentReport) => {
        setReport(value);
        const scenes = buildSceneEntries(value);
        const requestedScene = getQueryValue("scene");
        setSceneId(
          scenes.some((scene) => scene.id === requestedScene)
            ? requestedScene
            : scenes[0]?.id || "",
        );
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)));
  }, []);

  const scenes = useMemo(() => (report ? buildSceneEntries(report) : []), [report]);
  const activeScene = scenes.find((scene) => scene.id === sceneId) || scenes[0];
  const activeRecord = activeScene?.records[variantId] || activeScene?.records.A;
  const activeSrc = toOutputUrl(activeRecord?.outputFile);
  const activeLabel = variantLabels[activeRecord?.variantId || variantId] || variantId;

  useEffect(() => {
    if (!activeScene) return;
    if (!activeScene.records[variantId]) setVariantId("A");
  }, [activeScene, variantId]);

  useEffect(() => {
    if (!activeScene || typeof window === "undefined") return;
    const query = new URLSearchParams(window.location.search);
    query.set("scene", activeScene.id);
    query.set("variant", activeRecord?.variantId || "A");
    window.history.replaceState(null, "", `${window.location.pathname}?${query.toString()}`);
  }, [activeRecord?.variantId, activeScene]);

  if (!activeScene || !activeRecord || !activeSrc) {
    return (
      <main className="grid h-[100dvh] place-items-center bg-black px-6 text-sm text-white/70">
        {error ? `无法读取五区域 360 实验：${error}` : "正在读取五区域 360 实验..."}
      </main>
    );
  }

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-black text-white">
      <PanoramaViewer
        key={`${activeScene.id}-${activeRecord.variantId}`}
        src={activeSrc}
        resetKey={`five-region-action-guide-${activeScene.id}-${activeRecord.variantId}`}
        initialPosition={viewState}
        onPositionChange={setViewState}
        lookMode="drag"
      />

      <section className="absolute left-1/2 top-4 z-50 w-[min(940px,calc(100%-1.5rem))] -translate-x-1/2 border border-white/15 bg-[#0b0d12]/90 p-3 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.16em] text-white/45">360 实机体验 · 五区域实验</p>
            <h1 className="mt-1 text-sm font-semibold">{activeScene.regionName} · {activeScene.name}</h1>
          </div>
          <span className="border border-emerald-200/25 bg-emerald-200/10 px-2 py-1 text-[10px] text-emerald-100/80">
            {activeRecord.outputSize?.width || 3840}×{activeRecord.outputSize?.height || 1920}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="five-region-scene">选择场景</label>
          <select
            id="five-region-scene"
            value={activeScene.id}
            onChange={(event) => {
              setSceneId(event.target.value);
              setViewState(null);
            }}
            className="min-w-[220px] border border-white/15 bg-black/35 px-2.5 py-1.5 text-xs text-white outline-none"
          >
            {scenes.map((scene) => (
              <option key={scene.id} value={scene.id}>
                {scene.regionName} · {scene.name}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="动作与编号图对照组">
            {variantOrder.map((id) => {
              const record = activeScene.records[id];
              if (!record) return null;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={record.variantId === activeRecord.variantId}
                  onClick={() => setVariantId(id)}
                  className={`border px-2.5 py-1.5 text-[11px] transition ${
                    record.variantId === activeRecord.variantId
                      ? "border-white/35 bg-white/18 text-white"
                      : "border-white/10 bg-black/20 text-white/55 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {id}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-white/50">
          <span>{activeLabel}</span>
          <span>Image2：1</span>
          <span>规划 LLM：0</span>
          <span>裁切 LLM：0</span>
          <span>拖动画面观察全景</span>
        </div>
      </section>
    </main>
  );
}
