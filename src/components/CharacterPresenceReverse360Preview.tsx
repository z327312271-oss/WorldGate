import { useMemo, useState } from "react";
import { PanoramaViewer, type PanoramaViewState } from "./PanoramaViewer";

type PresenceVariant = {
  id: string;
  label: string;
  file: string;
  present: string[];
};

const variants: PresenceVariant[] = [
  {
    id: "one",
    label: "1 人在场",
    file: "/generated-images/character-presence-reverse-360-test-20260829-cdrive/one-present.jpg",
    present: ["博丽灵梦"],
  },
  {
    id: "two",
    label: "2 人在场",
    file: "/generated-images/character-presence-reverse-360-test-20260829-cdrive/two-present.jpg",
    present: ["博丽灵梦", "八云蓝"],
  },
  {
    id: "three",
    label: "3 人在场",
    file: "/generated-images/character-presence-reverse-360-test-20260829-cdrive/three-present.jpg",
    present: ["博丽灵梦", "八云蓝", "森近霖之助"],
  },
];

export function CharacterPresenceReverse360Preview() {
  const [variantId, setVariantId] = useState("one");
  const [viewState, setViewState] = useState<PanoramaViewState | null>(null);
  const active = useMemo(
    () => variants.find((variant) => variant.id === variantId) || variants[0],
    [variantId],
  );

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-black text-white">
      <PanoramaViewer
        key={active.id}
        src={active.file}
        resetKey={`character-presence-reverse-360-${active.id}`}
        initialPosition={viewState}
        onPositionChange={setViewState}
        lookMode="drag"
      />
      <section className="absolute left-1/2 top-4 z-50 w-[min(760px,calc(100%-1.5rem))] -translate-x-1/2 border border-white/15 bg-[#0b0d12]/90 p-3 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-sm font-semibold">逆向在场实验 · 神社参道</h1>
            <p className="mt-1 text-[11px] text-white/55">
              同一张带人物 360 母图，只恢复不在场人物区域。拖动画面，切换人数。
            </p>
          </div>
          <span className="border border-amber-200/25 bg-amber-200/10 px-2 py-1 text-[10px] text-amber-100/80">
            独立测试，不写正式存档
          </span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1 border border-white/10 bg-black/20 p-1" role="tablist" aria-label="在场人数">
          {variants.map((variant) => (
            <button
              key={variant.id}
              type="button"
              role="tab"
              aria-selected={active.id === variant.id}
              onClick={() => setVariantId(variant.id)}
              className={`px-3 py-2 text-xs transition ${
                active.id === variant.id
                  ? "bg-white text-black"
                  : "text-white/65 hover:bg-white/10 hover:text-white"
              }`}
            >
              {variant.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/60">
          <span>当前：{active.present.join("、")}</span>
          <span>尺寸：3840×1920</span>
          <span>视角：360°</span>
        </div>
        <p className="mt-2 text-[10px] leading-4 text-white/40">
          这是逆向方案的实机观察：3 人状态直接显示完整母图；减少人物时，才从空场景恢复对应矩形。人物相互靠近或背景重画时，仍可能出现接缝。
        </p>
      </section>
    </main>
  );
}
