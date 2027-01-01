import { useEffect, useMemo, useState } from "react";
import { PanoramaViewer, type PanoramaViewState } from "./PanoramaViewer";

type ViewerVariant = {
  id: string;
  label: string;
  src: string;
  actions: string[];
  summary: {
    image2Calls?: number;
    visualCropCalls?: number;
    elapsedMs?: number;
  };
};

type ViewerConfig = {
  title: string;
  variants: ViewerVariant[];
};

const configUrl = "/generated-images/shrine-scene-aware-multi-360-20260830/viewer.json";

export function ShrineSceneAwareMulti360Preview() {
  const [config, setConfig] = useState<ViewerConfig | null>(null);
  const [activeId, setActiveId] = useState("");
  const [viewState, setViewState] = useState<PanoramaViewState | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(configUrl)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((value: ViewerConfig) => {
        setConfig(value);
        const requestedId = new URLSearchParams(window.location.search).get("variant");
        setActiveId(
          value.variants.some((variant) => variant.id === requestedId)
            ? requestedId || ""
            : value.variants[0]?.id || "",
        );
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)));
  }, []);

  const active = useMemo(
    () => config?.variants.find((variant) => variant.id === activeId) || config?.variants[0],
    [activeId, config],
  );

  if (!active) {
    return (
      <main className="grid h-[100dvh] place-items-center bg-black px-6 text-sm text-white/70">
        {error ? `无法读取 360 测试结果：${error}` : "正在读取 360 测试结果..."}
      </main>
    );
  }

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-black text-white">
      <PanoramaViewer
        key={active.id}
        src={active.src}
        resetKey={`shrine-scene-aware-multi-360-${active.id}`}
        initialPosition={viewState}
        onPositionChange={setViewState}
        lookMode="drag"
      />
      <section className="absolute left-1/2 top-4 z-50 w-[min(860px,calc(100%-1.5rem))] -translate-x-1/2 border border-white/15 bg-[#0b0d12]/90 p-3 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-sm font-semibold">{config?.title}</h1>
            <p className="mt-1 text-[11px] text-white/55">
              最早近景版本与三张看图动作样本。拖动观察，切换版本时保留当前视角。
            </p>
          </div>
          <span className="border border-emerald-200/25 bg-emerald-200/10 px-2 py-1 text-[10px] text-emerald-100/80">
            3840×1920
          </span>
        </div>
        <div className="mt-3 flex flex-wrap gap-1" role="tablist" aria-label="360 样本">
          {config?.variants.map((variant) => (
            <button
              key={variant.id}
              type="button"
              role="tab"
              aria-selected={variant.id === active.id}
              onClick={() => setActiveId(variant.id)}
              className={`border px-3 py-1.5 text-xs transition ${
                variant.id === active.id
                  ? "border-white/35 bg-white/18 text-white"
                  : "border-white/10 bg-black/20 text-white/55 hover:bg-white/10 hover:text-white"
              }`}
            >
              {variant.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-white/45">
          {active.actions.map((action) => <span key={action}>{action}</span>)}
          <span>Image2：{active.summary.image2Calls ?? 0}</span>
          <span>视觉裁切：{active.summary.visualCropCalls ?? 0}</span>
        </div>
      </section>
    </main>
  );
}
