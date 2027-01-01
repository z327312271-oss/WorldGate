import { useState } from "react";
import { PanoramaViewer, type PanoramaViewState } from "./PanoramaViewer";

const panoramaSrc = "/generated-images/step5-llm-mask-character-state-experiment-v2-20260829/composited.png";

export function CharacterMaskLlm360Preview() {
  const [viewState, setViewState] = useState<PanoramaViewState | null>(null);

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-black text-white">
      <PanoramaViewer
        src={panoramaSrc}
        resetKey="llm-mask-character-state-experiment-v2"
        initialPosition={viewState}
        onPositionChange={setViewState}
        lookMode="drag"
      />
      <section className="absolute left-1/2 top-4 z-50 w-[min(720px,calc(100%-1.5rem))] -translate-x-1/2 border border-white/15 bg-[#0b0d12]/90 p-3 shadow-2xl backdrop-blur-xl">
        <h1 className="text-sm font-semibold">LLM 设计动作与遮罩后的真实 360° 场景</h1>
        <p className="mt-1 text-[11px] text-white/60">
          空场景作为底图，三个人物按 LLM 设计的动作生成，再从 Image2 原始返回中按受限矩形裁切并贴回同一坐标。拖动画面查看结果。
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/55">
          <span>场景：神社参道</span>
          <span>尺寸：3840×1920</span>
          <span>人物：3</span>
          <span>生成后视觉检查：0 次</span>
        </div>
      </section>
    </main>
  );
}
