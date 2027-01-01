import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Globe2 } from "lucide-react";
import { PanoramaViewer } from "./PanoramaViewer";

type Sample = {
  id: string;
  label: string;
  model: string;
  repetition: number;
  file: string;
  elapsed: string;
};

const OUTPUT_DIR =
  "/generated-images/tokenstation-panorama-model-ab-repeat-20260909";

const SAMPLES: Sample[] = [
  {
    id: "image2-1",
    label: "Image2 · 第 1 次",
    model: "gpt-image-2",
    repetition: 1,
    file: "image2-1.png",
    elapsed: "42.6 秒",
  },
  {
    id: "image2-2",
    label: "Image2 · 第 2 次",
    model: "gpt-image-2",
    repetition: 2,
    file: "image2-2.png",
    elapsed: "35.4 秒",
  },
  {
    id: "flare-1",
    label: "Flare · 第 1 次",
    model: "gpt-image-2.5-flare",
    repetition: 1,
    file: "flare-1.png",
    elapsed: "33.3 秒",
  },
  {
    id: "flare-2",
    label: "Flare · 第 2 次",
    model: "gpt-image-2.5-flare",
    repetition: 2,
    file: "flare-2.png",
    elapsed: "37.3 秒",
  },
  {
    id: "sunburst-1",
    label: "Sunburst · 第 1 次",
    model: "gpt-image-2.5-sunburst",
    repetition: 1,
    file: "sunburst-1.png",
    elapsed: "41.5 秒",
  },
  {
    id: "sunburst-2",
    label: "Sunburst · 第 2 次",
    model: "gpt-image-2.5-sunburst",
    repetition: 2,
    file: "sunburst-2.png",
    elapsed: "39.2 秒",
  },
];

function readInitialSample() {
  const requested = new URLSearchParams(window.location.search).get("sample");
  return SAMPLES.some((sample) => sample.id === requested)
    ? requested!
    : "image2-1";
}

export function TokenStationPanoramaRepeatAbPreview() {
  const [sampleId, setSampleId] = useState(readInitialSample);
  const sample = useMemo(
    () => SAMPLES.find((item) => item.id === sampleId) || SAMPLES[0],
    [sampleId],
  );

  useEffect(() => {
    document.title = `${sample.label} · TokenStation 全景重复对照`;
  }, [sample.label]);

  const selectSample = (id: string) => {
    setSampleId(id);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("sample", id);
    window.history.replaceState(null, "", nextUrl);
  };

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#080a0d] text-white">
      <PanoramaViewer
        src={`${OUTPUT_DIR}/${sample.file}`}
        resetKey={`tokenstation-repeat-${sample.id}`}
        lookMode="drag"
        motionIntensity="off"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 p-3 sm:p-5">
        <section className="pointer-events-auto mx-auto w-[min(920px,100%)] border border-white/15 bg-[#0b0f14]/92 p-3 shadow-2xl backdrop-blur-xl sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white/95">
                <Globe2 size={17} className="text-sky-200" />
                TokenStation · 同一短提示词模型重复对照
              </div>
              <h1 className="mt-1 text-lg font-semibold sm:text-xl">
                {sample.label}
              </h1>
              <p className="mt-1 text-xs text-white/60">
                同一模型两次重复，用来区分模型差异和随机波动 · 拖动旋转 360°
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
                href={`${OUTPUT_DIR}/${sample.file}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-white/70 transition hover:bg-white/10 hover:text-white"
              >
                打开原图
                <ExternalLink size={14} />
              </a>
            </div>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {(["gpt-image-2", "gpt-image-2.5-flare", "gpt-image-2.5-sunburst"] as const).map(
              (model) => (
                <div key={model} className="border border-white/10 bg-black/20 p-2">
                  <div className="mb-2 text-xs font-semibold text-white/80">
                    {model === "gpt-image-2"
                      ? "Image2"
                      : model.endsWith("flare")
                        ? "Flare"
                        : "Sunburst"}
                  </div>
                  <div className="flex gap-2">
                    {SAMPLES.filter((item) => item.model === model).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={item.id === sample.id}
                        onClick={() => selectSample(item.id)}
                        className={`border px-3 py-2 text-xs transition ${
                          item.id === sample.id
                            ? "border-sky-200/60 bg-sky-200/15 text-sky-100"
                            : "border-white/12 text-white/60 hover:bg-white/8 hover:text-white"
                        }`}
                      >
                        第 {item.repetition} 次
                      </button>
                    ))}
                  </div>
                </div>
              ),
            )}
          </div>

          <div className="mt-3 grid gap-2 text-xs text-white/60 sm:grid-cols-5">
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">提示词</span>
              生成一张博丽神社的360全景图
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
              {sample.elapsed}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
