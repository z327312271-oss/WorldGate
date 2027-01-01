import { useEffect, useState } from "react";
import { ExternalLink, Globe2 } from "lucide-react";
import { PanoramaViewer } from "./PanoramaViewer";

const samples = [
  { id: "legacy-closure", label: "旧成功结构：闭合接缝合同", url: "/generated-images/panorama-prompt-repair-20260910/legacy-closure.png" },
  { id: "minimal-closure", label: "最小明确结构：只强调球面和闭合", url: "/generated-images/panorama-prompt-repair-20260910/minimal-closure.png" },
  { id: "current-plus-closure", label: "当前正式地点提示词 + 闭合接缝合同", url: "/generated-images/panorama-prompt-repair-20260910/current-plus-closure.png" },
];

function initialId() {
  const value = new URLSearchParams(window.location.search).get("sample");
  return samples.some((item) => item.id === value) ? value! : samples[0].id;
}

export function PanoramaPromptRepairPreview() {
  const [sampleId, setSampleId] = useState(initialId);
  const sample = samples.find((item) => item.id === sampleId) || samples[0];

  useEffect(() => {
    document.title = `${sample.label} · 全景提示词修复`;
  }, [sample.label]);

  const select = (id: string) => {
    setSampleId(id);
    const next = new URL(window.location.href);
    next.searchParams.set("sample", id);
    window.history.replaceState(null, "", next);
  };

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#080a0d] text-white">
      <PanoramaViewer src={sample.url} resetKey={`panorama-repair-${sample.id}`} motionIntensity="off" />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 p-3 sm:p-5">
        <section className="pointer-events-auto mx-auto w-[min(980px,100%)] border border-white/15 bg-[#0b0f14]/92 p-3 shadow-2xl backdrop-blur-xl sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold"><Globe2 size={17} className="text-sky-200" />真正 360 球面查看器</div>
              <h1 className="mt-1 text-lg font-semibold sm:text-xl">{sample.label}</h1>
              <p className="mt-1 text-xs text-white/60">拖动旋转，滚轮调整视野。这里使用项目正式的 Photo Sphere Viewer。</p>
            </div>
            <a href="/generated-images/panorama-prompt-repair-20260910/index.html" className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-white/70 hover:bg-white/10">返回对照页 <ExternalLink size={14} /></a>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {samples.map((item) => (
              <button key={item.id} type="button" onClick={() => select(item.id)} className={`border px-3 py-2 text-xs ${item.id === sample.id ? "border-sky-200/60 bg-sky-200/15 text-sky-100" : "border-white/12 text-white/60 hover:bg-white/10"}`}>
                {item.label}
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
