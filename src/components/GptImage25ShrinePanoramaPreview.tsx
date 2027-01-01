import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, Globe2 } from "lucide-react";
import { PanoramaViewer } from "./PanoramaViewer";

type ShrinePanoramaScene = {
  id: string;
  label: string;
  type: string;
  url: string;
  note: string;
};

const SHRINE_PANORAMA_SCENES: ShrinePanoramaScene[] = [
  {
    id: "shrine_approach",
    label: "神社参道",
    type: "普通地点 · 文生全景",
    url: "/generated-images/gpt-image-25-shrine-formal-experiment-20260909/shrine_approach-text.png",
    note: "本轮唯一实际重新调用供应商生成的场景",
  },
  {
    id: "shrine_courtyard",
    label: "神社前庭",
    type: "普通地点 · 文生全景",
    url: "/generated-images/gpt-image-25-shrine-formal-experiment-20260909/shrine_courtyard-text.png",
    note: "真实幻想乡创作者存档中的正式地点提示词结果",
  },
  {
    id: "shrine_worship_hall",
    label: "博丽神社拜殿",
    type: "普通地点 · 文生全景",
    url: "/generated-images/gpt-image-25-shrine-formal-experiment-20260909/shrine_worship_hall-text.png",
    note: "同时作为正式第五步的 2.5 空场景输入",
  },
  {
    id: "shrine_residence",
    label: "巫女居所",
    type: "普通地点 · 文生全景",
    url: "/generated-images/gpt-image-25-shrine-formal-experiment-20260909/shrine_residence-text.png",
    note: "神社建筑群中的和式居住空间",
  },
  {
    id: "shrine_rear_grounds",
    label: "神社后方林地",
    type: "连接地点 · 图生全景",
    url: "/generated-images/gpt-image-25-shrine-formal-experiment-20260909/shrine_rear_grounds-connector.png",
    note: "复用正式连接图逻辑：以前庭和境界边缘作为两端参考",
  },
  {
    id: "shrine_boundary",
    label: "博丽神社境界边缘",
    type: "普通地点 · 文生全景",
    url: "/generated-images/gpt-image-25-shrine-formal-experiment-20260909/shrine_boundary-text.png",
    note: "神社与幻想乡外部林地之间的边界地点",
  },
];

function readInitialScene() {
  const requested = new URLSearchParams(window.location.search).get("scene");
  return SHRINE_PANORAMA_SCENES.some((scene) => scene.id === requested)
    ? requested!
    : "shrine_courtyard";
}

export function GptImage25ShrinePanoramaPreview() {
  const [sceneId, setSceneId] = useState(readInitialScene);
  const scene = SHRINE_PANORAMA_SCENES.find((item) => item.id === sceneId)
    || SHRINE_PANORAMA_SCENES[1];
  const sceneIndex = SHRINE_PANORAMA_SCENES.findIndex((item) => item.id === scene.id);

  useEffect(() => {
    document.title = `${scene.label} · gpt-image-2.5 神社全景`;
  }, [scene.label]);

  const selectScene = (nextSceneId: string) => {
    setSceneId(nextSceneId);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("scene", nextSceneId);
    window.history.replaceState(null, "", nextUrl);
  };

  const stepScene = (offset: number) => {
    const nextIndex =
      (sceneIndex + offset + SHRINE_PANORAMA_SCENES.length) %
      SHRINE_PANORAMA_SCENES.length;
    selectScene(SHRINE_PANORAMA_SCENES[nextIndex].id);
  };

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#080a0d] text-white">
      <PanoramaViewer
        src={scene.url}
        resetKey={`gpt-image-25-shrine-${scene.id}`}
        lookMode="drag"
        motionIntensity="off"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 p-3 sm:p-5">
        <section className="pointer-events-auto mx-auto w-[min(960px,100%)] border border-white/15 bg-[#0b0f14]/92 p-3 shadow-2xl backdrop-blur-xl sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white/95">
                <Globe2 size={17} className="text-sky-200" />
                gpt-image-2.5 · 正式神社六景全景查看
              </div>
              <h1 className="mt-1 text-lg font-semibold sm:text-xl">
                {scene.label}
              </h1>
              <p className="mt-1 text-xs text-white/60">
                {scene.type} · {scene.note} · 拖动旋转 360°，滚轮调整视野
              </p>
            </div>
            <a
              href="/generated-images/gpt-image-25-shrine-formal-experiment-20260909/index.html"
              className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              返回实验汇总
              <ExternalLink size={14} />
            </a>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {SHRINE_PANORAMA_SCENES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === scene.id}
                onClick={() => selectScene(item.id)}
                className={`border px-3 py-2 text-xs transition ${
                  item.id === scene.id
                    ? "border-sky-200/60 bg-sky-200/15 text-sky-100"
                    : "border-white/12 text-white/60 hover:bg-white/8 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              aria-label="上一处神社场景"
              onClick={() => stepScene(-1)}
              className="grid h-9 w-9 place-items-center border border-white/15 text-white/65 transition hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="min-w-0 flex-1 border border-white/12 bg-black/25 px-3 py-2 text-xs text-white/65">
              <span className="text-white/90">{sceneIndex + 1}</span>
              <span className="mx-1 text-white/35">/</span>
              {SHRINE_PANORAMA_SCENES.length}
              <span className="ml-2 text-white/45">真实 2:1 等距柱状全景投影</span>
            </div>
            <button
              type="button"
              aria-label="下一处神社场景"
              onClick={() => stepScene(1)}
              className="grid h-9 w-9 place-items-center border border-white/15 text-white/65 transition hover:bg-white/10 hover:text-white"
            >
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
      </div>

    </main>
  );
}
