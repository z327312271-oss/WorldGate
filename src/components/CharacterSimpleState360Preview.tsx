import { useState } from "react";
import { PanoramaViewer, type PanoramaViewState } from "./PanoramaViewer";

const panoramaSrc = "/generated-images/step5-simple-character-state-experiment-20260829/composited.png";

export function CharacterSimpleState360Preview() {
  const [viewState, setViewState] = useState<PanoramaViewState | null>(null);

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-black text-white">
      <PanoramaViewer
        src={panoramaSrc}
        resetKey="step5-simple-character-state-experiment-20260829"
        initialPosition={viewState}
        onPositionChange={setViewState}
        lookMode="drag"
      />
      <section className="absolute left-1/2 top-4 z-50 w-[min(760px,calc(100%-1.5rem))] -translate-x-1/2 border border-white/15 bg-[#0b0d12]/90 p-3 shadow-2xl backdrop-blur-xl">
        <h1 className="text-sm font-semibold">旧矩形流程 · 神社参道 360° 实测</h1>
        <p className="mt-1 text-[11px] text-white/60">
          空场景作为底图，Image2 生成带人物完整图，再按矩形裁切人物并贴回原坐标。没有遮罩，也没有拉伸。
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/55">
          <span>人物：博丽灵梦、八云蓝、森近霖之助</span>
          <span>原生尺寸：3840×1920</span>
          <span>Image2：1 次</span>
        </div>
      </section>
    </main>
  );
}
