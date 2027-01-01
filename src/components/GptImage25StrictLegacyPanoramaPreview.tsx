import { useEffect, useState } from "react";
import { ExternalLink, Globe2 } from "lucide-react";
import { PanoramaViewer } from "./PanoramaViewer";

const samples = [
  { id: "shrine_approach", label: "神社参道", file: "scene_1788993361351_688afedd6f0e6a2b.jpg" },
  { id: "shrine_courtyard", label: "神社前庭", file: "scene_1788993357838_a1523741df449c68.jpg" },
  { id: "shrine_worship_hall", label: "博丽神社拜殿", file: "scene_1788993370706_692ee1db856de6e9.jpg" },
  { id: "shrine_residence", label: "巫女居所", file: "scene_1788993357545_bd42de4c3063b25b.jpg" },
  { id: "shrine_rear_grounds", label: "神社后方林地", file: "context_scene_1788993413425_6e4f2e19abdccfd5.jpg" },
  { id: "shrine_boundary", label: "博丽神社境界边缘", file: "scene_1788993357446_31dca887aaa57bfe.jpg" },
].map((item) => ({
  ...item,
  url: `/generated-images/${item.file}`,
}));

function initialId() {
  const value = new URLSearchParams(window.location.search).get("scene");
  return samples.some((item) => item.id === value) ? value! : samples[0].id;
}

export function GptImage25StrictLegacyPanoramaPreview() {
  const [sceneId, setSceneId] = useState(initialId);
  const sample = samples.find((item) => item.id === sceneId) || samples[0];

  useEffect(() => {
    document.title = `${sample.label} · 严格旧流程 360`;
  }, [sample.label]);

  const select = (id: string) => {
    setSceneId(id);
    const next = new URL(window.location.href);
    next.searchParams.set("scene", id);
    window.history.replaceState(null, "", next);
  };

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#080a0d] text-white">
      <PanoramaViewer
        src={sample.url}
        resetKey={`strict-legacy-shrine-${sample.id}`}
        motionIntensity="off"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 p-3 sm:p-5">
        <section className="pointer-events-auto mx-auto w-[min(1120px,100%)] border border-white/15 bg-[#0b0f14]/92 p-3 shadow-2xl backdrop-blur-xl sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Globe2 size={17} className="text-sky-200" />
                博丽神社区域 · 严格旧流程真实返回图
              </div>
              <h1 className="mt-1 text-lg font-semibold sm:text-xl">{sample.label}</h1>
              <p className="mt-1 text-xs text-white/60">
                这是供应商实际返回的 1774×887 图片，直接放入项目 360 球面查看器；不是放大后冒充 4K。
              </p>
            </div>
            <a
              href="/generated-images/gpt-image-25-shrine-strict-legacy-20260910/index.html"
              className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-white/70 hover:bg-white/10"
            >
              返回实验报告 <ExternalLink size={14} />
            </a>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {samples.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => select(item.id)}
                className={`border px-3 py-2 text-xs ${
                  item.id === sample.id
                    ? "border-sky-200/60 bg-sky-200/15 text-sky-100"
                    : "border-white/12 text-white/60 hover:bg-white/10"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
