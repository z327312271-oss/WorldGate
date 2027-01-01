import { useEffect, useState } from "react";
import { ExternalLink, Globe2 } from "lucide-react";
import { PanoramaViewer } from "./PanoramaViewer";

type Variant = {
  id: "ahri" | "tokenstation";
  label: string;
  provider: string;
  file: string;
  elapsed: string;
};

const AHRi_DIR =
  "/generated-images/ahriapi-flare-4k-panorama-20260909";
const TOKENSTATION_DIR =
  "/generated-images/tokenstation-panorama-model-ab-repeat-20260909";

const VARIANTS: Variant[] = [
  {
    id: "ahri",
    label: "Ahri · Flare",
    provider: "AhriAPI",
    file: `${AHRi_DIR}/gpt-image-2.5-flare.png`,
    elapsed: "45.3 秒",
  },
  {
    id: "tokenstation",
    label: "TokenStation · Flare",
    provider: "TokenStation",
    file: `${TOKENSTATION_DIR}/flare-1.png`,
    elapsed: "33.3 秒",
  },
];

function readInitialVariant(): Variant["id"] {
  const requested = new URLSearchParams(window.location.search).get("provider");
  return requested === "tokenstation" ? "tokenstation" : "ahri";
}

export function AhriFlarePanoramaComparisonPreview() {
  const [variantId, setVariantId] = useState(readInitialVariant);
  const variant = VARIANTS.find((item) => item.id === variantId) || VARIANTS[0];

  useEffect(() => {
    document.title = `${variant.label} · 4K 请求全景对照`;
  }, [variant.label]);

  const selectVariant = (id: Variant["id"]) => {
    setVariantId(id);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("provider", id);
    window.history.replaceState(null, "", nextUrl);
  };

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#080a0d] text-white">
      <PanoramaViewer
        src={variant.file}
        resetKey={`flare-provider-${variant.id}`}
        lookMode="drag"
        motionIntensity="off"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 p-3 sm:p-5">
        <section className="pointer-events-auto mx-auto w-[min(860px,100%)] border border-white/15 bg-[#0b0f14]/92 p-3 shadow-2xl backdrop-blur-xl sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white/95">
                <Globe2 size={17} className="text-sky-200" />
                Flare · 供应商对照
              </div>
              <h1 className="mt-1 text-lg font-semibold sm:text-xl">
                {variant.label}
              </h1>
              <p className="mt-1 text-xs text-white/60">
                相同模型、提示词、high 和 4K 请求尺寸 · 拖动旋转 360°
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`${AHRi_DIR}/report.json`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-white/70 transition hover:bg-white/10 hover:text-white"
              >
                Ahri 报告
                <ExternalLink size={14} />
              </a>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {VARIANTS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === variant.id}
                onClick={() => selectVariant(item.id)}
                className={`border px-3 py-2 text-xs transition ${
                  item.id === variant.id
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
              <span className="block text-white/35">提示词</span>
              生成一张博丽神社的360全景图
            </div>
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">模型</span>
              gpt-image-2.5-flare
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
              {variant.elapsed}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
