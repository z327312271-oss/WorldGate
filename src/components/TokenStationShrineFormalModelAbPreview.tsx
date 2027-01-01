import { useEffect, useState } from "react";
import { ExternalLink, Globe2 } from "lucide-react";
import { PanoramaViewer } from "./PanoramaViewer";

type ModelId = "image2" | "flare" | "sunburst";

const OUTPUT_DIR =
  "/generated-images/tokenstation-shrine-courtyard-formal-model-ab-20260909";

const MODELS: Array<{
  id: ModelId;
  label: string;
  model: string;
  file: string;
  elapsed: string;
}> = [
  {
    id: "image2",
    label: "Image2",
    model: "gpt-image-2",
    file: "gpt-image-2.png",
    elapsed: "94.0 秒",
  },
  {
    id: "flare",
    label: "Flare",
    model: "gpt-image-2.5-flare",
    file: "gpt-image-2.5-flare.png",
    elapsed: "31.9 秒",
  },
  {
    id: "sunburst",
    label: "Sunburst",
    model: "gpt-image-2.5-sunburst",
    file: "gpt-image-2.5-sunburst.png",
    elapsed: "37.1 秒",
  },
];

function readModel(): ModelId {
  const value = new URLSearchParams(window.location.search).get("model");
  return MODELS.some((item) => item.id === value) ? (value as ModelId) : "image2";
}

export function TokenStationShrineFormalModelAbPreview() {
  const [modelId, setModelId] = useState<ModelId>(readModel);
  const model = MODELS.find((item) => item.id === modelId) || MODELS[0];
  const imageUrl = `${OUTPUT_DIR}/${model.file}`;

  useEffect(() => {
    document.title = `神社前庭 · ${model.label} · 正式提示词对照`;
  }, [model.label]);

  const selectModel = (next: ModelId) => {
    setModelId(next);
    const url = new URL(window.location.href);
    url.searchParams.set("model", next);
    window.history.replaceState(null, "", url);
  };

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#080a0d] text-white">
      <PanoramaViewer
        src={imageUrl}
        resetKey={`tokenstation-shrine-formal-${model.id}`}
        lookMode="drag"
        motionIntensity="off"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 p-3 sm:p-5">
        <section className="pointer-events-auto mx-auto w-[min(900px,100%)] border border-white/15 bg-[#0b0f14]/92 p-3 shadow-2xl backdrop-blur-xl sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white/95">
                <Globe2 size={17} className="text-sky-200" />
                TokenStation · 正式创作者提示词模型对照
              </div>
              <h1 className="mt-1 text-lg font-semibold sm:text-xl">
                神社前庭 · {model.label}
              </h1>
              <p className="mt-1 text-xs text-white/60">
                同一套实机“神社前庭”图片提示词、同一供应商、同一 high、同一请求尺寸 · 拖动旋转 360°
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`${OUTPUT_DIR}/report.json`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-white/70 transition hover:bg-white/10 hover:text-white"
              >
                查看报告
                <ExternalLink size={14} />
              </a>
              <a
                href={imageUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-white/70 transition hover:bg-white/10 hover:text-white"
              >
                打开原图
                <ExternalLink size={14} />
              </a>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {MODELS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === model.id}
                onClick={() => selectModel(item.id)}
                className={`border px-3 py-2 text-xs transition ${
                  item.id === model.id
                    ? "border-sky-200/60 bg-sky-200/15 text-sky-100"
                    : "border-white/12 text-white/60 hover:bg-white/8 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-3 grid gap-2 text-xs text-white/60 sm:grid-cols-5">
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">模型</span>
              {model.model}
            </div>
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">质量</span>
              high
            </div>
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">请求尺寸</span>
              3840 × 1920
            </div>
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">实际返回</span>
              1774 × 887
            </div>
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">接口耗时</span>
              {model.elapsed}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
