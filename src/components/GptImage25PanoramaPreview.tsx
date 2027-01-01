import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, Globe2, Image as ImageIcon } from "lucide-react";
import { PanoramaViewer } from "./PanoramaViewer";

type PanoramaVariant = {
  id: string;
  label: string;
  url: string;
  note: string;
};

type PanoramaExperiment = {
  id: string;
  label: string;
  locationType: string;
  variants: PanoramaVariant[];
};

const EXPERIMENTS: PanoramaExperiment[] = [
  {
    id: "shrine-courtyard",
    label: "神社前庭",
    locationType: "室外前庭",
    variants: [
      {
        id: "source",
        label: "正式存档原图",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/shrine-courtyard-source.jpg",
        note: "幻想乡真实创作者存档中的原始全景",
      },
      {
        id: "text",
        label: "2.5 文生全景",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/shrine-courtyard-text.png",
        note: "只使用真实存档地点提示词，从零生成",
      },
      {
        id: "edit",
        label: "2.5 参考图生图",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/shrine-courtyard-edit.png",
        note: "以正式存档原图作为参考重新绘制",
      },
      {
        id: "character",
        label: "2.5 人物画入全景",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/shrine-courtyard-character.png",
        note: "将博丽灵梦一次性绘入整张全景",
      },
    ],
  },
  {
    id: "human-village-main-street",
    label: "人间之里主街",
    locationType: "室外街道",
    variants: [
      {
        id: "source",
        label: "正式存档原图",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/human-village-main-street-source.jpg",
        note: "幻想乡真实创作者存档中的原始全景",
      },
      {
        id: "text",
        label: "2.5 文生全景",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/human-village-main-street-text.png",
        note: "只使用真实存档地点提示词，从零生成",
      },
      {
        id: "edit",
        label: "2.5 参考图生图",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/human-village-main-street-edit.png",
        note: "以正式存档原图作为参考重新绘制",
      },
      {
        id: "character",
        label: "2.5 人物画入全景",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/human-village-main-street-character.png",
        note: "将雾雨魔理沙一次性绘入整张全景",
      },
    ],
  },
  {
    id: "old-capital-drinking-house",
    label: "旧都酒肆",
    locationType: "室内酒馆",
    variants: [
      {
        id: "source",
        label: "正式存档原图",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/old-capital-drinking-house-source.jpg",
        note: "幻想乡真实创作者存档中的原始全景",
      },
      {
        id: "text",
        label: "2.5 文生全景",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/old-capital-drinking-house-text.png",
        note: "只使用真实存档地点提示词，从零生成",
      },
      {
        id: "edit",
        label: "2.5 参考图生图",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/old-capital-drinking-house-edit.png",
        note: "以正式存档原图作为参考重新绘制",
      },
      {
        id: "character",
        label: "2.5 人物画入全景",
        url: "/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/old-capital-drinking-house-character.png",
        note: "将伊吹萃香一次性绘入整张全景",
      },
    ],
  },
];

function readInitialValue<T extends string>(key: string, values: T[], fallback: T) {
  const value = new URLSearchParams(window.location.search).get(key) as T | null;
  return value && values.includes(value) ? value : fallback;
}

export function GptImage25PanoramaPreview() {
  const [experimentId, setExperimentId] = useState(() =>
    readInitialValue("scene", EXPERIMENTS.map((item) => item.id), EXPERIMENTS[0].id),
  );
  const experiment = EXPERIMENTS.find((item) => item.id === experimentId) || EXPERIMENTS[0];
  const [variantId, setVariantId] = useState(() =>
    readInitialValue("variant", EXPERIMENTS[0].variants.map((item) => item.id), "text"),
  );
  const variant = experiment.variants.find((item) => item.id === variantId) || experiment.variants[1];
  const variantIndex = experiment.variants.findIndex((item) => item.id === variant.id);

  useEffect(() => {
    document.title = `${experiment.label} · gpt-image-2.5 全景实机`;
  }, [experiment.label]);

  const changeUrl = (scene: string, nextVariant: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("scene", scene);
    url.searchParams.set("variant", nextVariant);
    window.history.replaceState(null, "", url);
  };

  const selectScene = (nextScene: string) => {
    const nextExperiment = EXPERIMENTS.find((item) => item.id === nextScene) || EXPERIMENTS[0];
    const nextVariant = nextExperiment.variants.some((item) => item.id === variantId) ? variantId : "text";
    setExperimentId(nextExperiment.id);
    setVariantId(nextVariant);
    changeUrl(nextExperiment.id, nextVariant);
  };

  const selectVariant = (nextVariant: string) => {
    setVariantId(nextVariant);
    changeUrl(experiment.id, nextVariant);
  };

  const stepVariant = (offset: number) => {
    const nextIndex = (variantIndex + offset + experiment.variants.length) % experiment.variants.length;
    selectVariant(experiment.variants[nextIndex].id);
  };

  const pageUrl = useMemo(
    () => `/generated-images/gpt-image-25-gensokyo-panorama-ab-20260909-v2/index.html`,
    [],
  );

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#080a0d] text-white">
      <PanoramaViewer src={variant.url} resetKey={`${experiment.id}-${variant.id}`} />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 p-4 sm:p-6">
        <section className="pointer-events-auto mx-auto w-[min(920px,100%)] border border-white/15 bg-[#0b0f14]/90 p-4 shadow-2xl backdrop-blur-xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white/95">
                <Globe2 size={17} className="text-sky-200" />
                gpt-image-2.5 · 幻想乡全景实机
              </div>
              <h1 className="mt-1 text-lg font-semibold sm:text-xl">
                {experiment.label} · {variant.label}
              </h1>
              <p className="mt-1 text-xs text-white/60">
                {experiment.locationType} · {variant.note} · 拖动画面环绕观察，滚轮改变视野
              </p>
            </div>
            <a
              href={pageUrl}
              className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 text-xs text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              实验对比页
              <ExternalLink size={14} />
            </a>
            <a
              href="/gpt-image-25-shrine-panorama?scene=shrine_courtyard"
              className="inline-flex items-center gap-1.5 border border-sky-200/30 bg-sky-200/10 px-3 py-2 text-xs text-sky-100 transition hover:bg-sky-200/20"
            >
              神社六景全景
              <Globe2 size={14} />
            </a>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {EXPERIMENTS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === experiment.id}
                onClick={() => selectScene(item.id)}
                className={`border px-3 py-2 text-xs transition ${
                  item.id === experiment.id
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
              aria-label="上一种图像"
              onClick={() => stepVariant(-1)}
              className="grid h-9 w-9 place-items-center border border-white/15 text-white/65 transition hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft size={16} />
            </button>
            <label className="flex min-w-0 flex-1 items-center gap-2 border border-white/12 bg-black/25 px-3 py-2 text-xs text-white/65">
              <ImageIcon size={15} />
              <select
                aria-label="选择图像版本"
                value={variant.id}
                onChange={(event) => selectVariant(event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none"
              >
                {experiment.variants.map((item) => (
                  <option key={item.id} value={item.id} className="bg-[#11151a]">
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              aria-label="下一种图像"
              onClick={() => stepVariant(1)}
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
