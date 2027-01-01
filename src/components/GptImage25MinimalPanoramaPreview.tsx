import { useEffect, useState } from "react";
import { ExternalLink, Globe2 } from "lucide-react";
import { PanoramaViewer } from "./PanoramaViewer";

type MinimalPanoramaVariant = {
  id: "image2" | "flare" | "sunburst" | "3840" | "4096";
  label: string;
  model: string;
  url: string;
  elapsed: string;
};

const isKodeChicken = new URLSearchParams(window.location.search).get("run") === "kodechicken";
const providerName = isKodeChicken ? "KodeChicken" : "TokenStation";
const OUTPUT_DIR =
  "/generated-images/tokenstation-panorama-model-ab-20260909";

const VARIANTS: MinimalPanoramaVariant[] = isKodeChicken ? [
  {
    id: "3840",
    label: "请求 3840×1920",
    model: "gpt-image-2.5-sunburst",
    url: "/generated-images/kodechicken-sunburst-4k-probe-20260910/gpt-image-2.5-sunburst.png",
    elapsed: "",
  },
  {
    id: "4096",
    label: "请求 4096×2048",
    model: "gpt-image-2.5-sunburst",
    url: "/generated-images/kodechicken-sunburst-4096-probe-20260910/gpt-image-2.5-sunburst.png",
    elapsed: "",
  },
] : [
  {
    id: "image2",
    label: "Image2",
    model: "gpt-image-2",
    url: `${OUTPUT_DIR}/gpt-image-2.png`,
    elapsed: "33.9 秒",
  },
  {
    id: "flare",
    label: "Flare",
    model: "gpt-image-2.5-flare",
    url: `${OUTPUT_DIR}/gpt-image-2.5-flare.png`,
    elapsed: "28.1 秒",
  },
  {
    id: "sunburst",
    label: "Sunburst",
    model: "gpt-image-2.5-sunburst",
    url: `${OUTPUT_DIR}/gpt-image-2.5-sunburst.png`,
    elapsed: "33.6 秒",
  },
];

function readInitialVariant(): MinimalPanoramaVariant["id"] {
  const requested = new URLSearchParams(window.location.search).get("model");
  return VARIANTS.some((variant) => variant.id === requested)
    ? (requested as MinimalPanoramaVariant["id"])
    : isKodeChicken ? "3840" : "flare";
}

type ProbeReport = {
  prompt?: string;
  quality?: string;
  requestedSize?: string;
  results?: Array<{ response?: { elapsedMs?: number; returnedSize?: string; error?: string } }>;
};

export function GptImage25MinimalPanoramaPreview() {
  const [variantId, setVariantId] =
    useState<MinimalPanoramaVariant["id"]>(readInitialVariant);
  const variant = VARIANTS.find((item) => item.id === variantId) || VARIANTS[0];
  const [probeReport, setProbeReport] = useState<ProbeReport | null>(null);
  const [reportError, setReportError] = useState("");
  const [ready, setReady] = useState(false);
  const reportUrl = isKodeChicken
    ? `${variant.url.slice(0, variant.url.lastIndexOf("/"))}/report.json`
    : `${OUTPUT_DIR}/report.json`;
  const response = probeReport?.results?.[0]?.response;

  useEffect(() => {
    document.title = `博丽神社 · ${variant.label} · ${providerName} 全景对照`;
  }, [variant.label]);

  useEffect(() => {
    setReady(false);
    if (!isKodeChicken) return;
    const controller = new AbortController();
    setProbeReport(null);
    setReportError("");
    fetch(reportUrl, { cache: "no-store", signal: controller.signal })
      .then(async (result) => {
        if (!result.ok || !result.headers.get("content-type")?.includes("json")) {
          throw new Error("测试报告尚未就绪");
        }
        return result.json() as Promise<ProbeReport>;
      })
      .then((report) => { if (!controller.signal.aborted) setProbeReport(report); })
      .catch((error) => { if (!controller.signal.aborted) setReportError(String(error)); });
    return () => controller.abort();
  }, [reportUrl, variant.url]);

  const selectVariant = (nextId: MinimalPanoramaVariant["id"]) => {
    setVariantId(nextId);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("model", nextId);
    window.history.replaceState(null, "", nextUrl);
  };

  return (
    <main data-ready={ready} data-image-url={variant.url} className="relative h-[100dvh] w-full overflow-hidden bg-[#080a0d] text-white">
      <PanoramaViewer
        src={variant.url}
        resetKey={`gpt-image-25-minimal-${variant.id}`}
        lookMode="drag"
        motionIntensity="off"
        onVisualReady={() => setReady(true)}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 p-3 sm:p-5">
        <section className="pointer-events-auto mx-auto max-h-[45dvh] w-[min(860px,100%)] overflow-y-auto border border-white/15 bg-[#0b0f14]/92 p-3 shadow-2xl backdrop-blur-xl sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white/95">
                <Globe2 size={17} className="text-sky-200" />
                {providerName} · {isKodeChicken ? "gpt-image-2.5-sunburst" : "Image2 / Image2.5 全景对照"}
              </div>
              <h1 className="mt-1 text-lg font-semibold sm:text-xl">
                博丽神社 · {variant.label}
              </h1>
              <p className="mt-1 text-xs text-white/60">
                {isKodeChicken ? "4K 输出核验 · high · 原始返回图片" : "同一提示词、同一供应商、同一 high 质量、同一请求尺寸"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={reportUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-white/70 transition hover:bg-white/10 hover:text-white"
              >
                查看报告
                <ExternalLink size={14} />
              </a>
              <a
                href={variant.url}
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

          <details className="mt-3 text-xs text-white/60">
            <summary className="cursor-pointer">请求与返回详情</summary>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">提示词</span>
              {isKodeChicken ? probeReport?.prompt?.split("\n")[0] || "读取报告中" : "画一张博丽神社的360全景图"}
            </div>
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">质量</span>
              high
            </div>
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">实际返回</span>
              {isKodeChicken ? response?.returnedSize || "尚未返回" : "1774 × 887"}
            </div>
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">供应商</span>
              {providerName}
            </div>
            <div className="border border-white/10 bg-black/20 px-3 py-2">
              <span className="block text-white/35">接口耗时</span>
              {isKodeChicken ? response?.elapsedMs ? `${(response.elapsedMs / 1000).toFixed(1)} 秒` : "尚未返回" : variant.elapsed}
            </div>
            </div>
          </details>
          {isKodeChicken && <p role="status" className="mt-2 text-xs text-amber-200">
            {reportError || response?.error || (response?.returnedSize
              ? response.returnedSize === probeReport?.requestedSize
                ? "返回尺寸符合请求；球面投影需单独验收。"
                : `未返回请求尺寸：${probeReport?.requestedSize} → ${response.returnedSize}。未进行本地放大。`
              : "读取测试报告中")}
          </p>}
        </section>
      </div>
    </main>
  );
}
