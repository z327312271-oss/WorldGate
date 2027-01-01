import { useState } from "react";
import { PanoramaViewer } from "./PanoramaViewer";
import { ABORTED_PANORAMA_RECOVERY_SAMPLES } from "../data/abortedPanoramaRecoverySamples";

const PANORAMA_FACTORIAL_SAMPLES = [
  ...["森林 × 动漫厚涂", "森林 × 电影概念", "巨构 × 动漫厚涂", "巨构 × 电影概念"].flatMap(
    (groupLabel, groupIndex) => {
      const groupId = [
        "forest_anime",
        "forest_cinematic",
        "industrial_anime",
        "industrial_cinematic",
      ][groupIndex];
      return [1, 2, 3].map((sampleNumber) => {
        const id = `${groupId}_${sampleNumber}`;
        return {
          id,
          label: `${groupLabel} · 第 ${sampleNumber} 张`,
          url: `/generated-images/panorama-factorial-2026-07-26/${id}.png`,
        };
      });
    },
  ),
  ...[1, 2, 3].flatMap((sampleNumber) => [
    {
      id: `outdoor_state_${sampleNumber}_full`,
      label: `室外三状态重互动 · 第 ${sampleNumber} 组 · 全状态图`,
      url: `/generated-images/outdoor-state-package-ab-2026-07-26/state_${sampleNumber}_full.png`,
    },
    {
      id: `outdoor_state_${sampleNumber}_clean`,
      label: `室外三状态重互动 · 第 ${sampleNumber} 组 · 同构空场景`,
      url: `/generated-images/outdoor-state-package-ab-2026-07-26/state_${sampleNumber}_clean.png`,
    },
  ]),
  {
    id: "reference_visibility_source",
    label: "参考图可见性 A/B · 原图",
    url: "/generated-images/panorama-reference-visibility-ab-2026-07-27/source.png",
  },
  {
    id: "reference_visibility_A",
    label: "参考图可见性 A/B · 第 1 对 A：Image2 不看原图",
    url: "/generated-images/panorama-reference-visibility-ab-2026-07-27/A_text_only.png",
  },
  {
    id: "reference_visibility_B",
    label: "参考图可见性 A/B · 第 1 对 B：Image2 看原图",
    url: "/generated-images/panorama-reference-visibility-ab-2026-07-27/B_with_previous_image.png",
  },
  {
    id: "reference_visibility_A_2",
    label: "参考图可见性 A/B · 第 2 对 A：Image2 不看原图",
    url: "/generated-images/panorama-reference-visibility-ab-2026-07-27/A_text_only_2.png",
  },
  {
    id: "reference_visibility_B_2",
    label: "参考图可见性 A/B · 第 2 对 B：Image2 看原图",
    url: "/generated-images/panorama-reference-visibility-ab-2026-07-27/B_with_previous_image_2.png",
  },
  {
    id: "reference_visibility_A_3",
    label: "参考图可见性 A/B · 第 3 对 A：Image2 不看原图",
    url: "/generated-images/panorama-reference-visibility-ab-2026-07-27/A_text_only_3.png",
  },
  {
    id: "reference_visibility_B_3",
    label: "参考图可见性 A/B · 第 3 对 B：Image2 看原图",
    url: "/generated-images/panorama-reference-visibility-ab-2026-07-27/B_with_previous_image_3.png",
  },
  {
    id: "two_reference_state",
    label: "双参考图测试 · 上一场景 + 灵梦人设图 · 三状态全状态图",
    url: "/generated-images/panorama-two-reference-state-test-2026-07-27/result.png",
  },
  {
    id: "two_reference_state_high",
    label: "双参考图 high · 3840 查看版（原始 1774×887）",
    url: "/generated-images/panorama-two-reference-state-test-3840-high-2026-07-27/result.png",
  },
  {
    id: "continuity_chain_source",
    label: "连续重互动实验 · 起点杉林",
    url: "/generated-images/heavy-interaction-continuity-chain-2026-07-27/source.png",
  },
  ...["A", "B", "C", "D"].flatMap((generation) => [
    {
      id: `continuity_chain_${generation}_full`,
      label: `连续重互动实验 · ${generation} 代全状态图`,
      url: `/generated-images/heavy-interaction-continuity-chain-2026-07-27/${generation}_full.png`,
    },
    {
      id: `continuity_chain_${generation}_clean`,
      label: `连续重互动实验 · ${generation} 代空场景图`,
      url: `/generated-images/heavy-interaction-continuity-chain-2026-07-27/${generation}_clean.png`,
    },
  ]),
  ...[
    ["00_control", "0 · 原成功提示词复现"],
    ["01_region_context", "1 · 增加五场景区域背景"],
    ["02_rest", "2 · 增加休息设施"],
    ["03_storage", "3 · 增加共享储物箱"],
    ["04_workshop_overload", "4 · 再塞工作站（超载）"],
    ["05_resources_routes_overload", "5 · 再塞资源与路线（极限超载）"],
  ].map(([id, label]) => ({
    id: `additive_${id}`,
    label: `递增负担实验 · ${label}`,
    url: `/generated-images/panorama-additive-load-test-2026-07-27/${id}.png`,
  })),
  ...[1, 3, 5].flatMap((sceneCount) => [
    {
      id: `planning_width_${sceneCount}_full`,
      label: `规划宽度实验 · 一次规划 ${sceneCount} 个场景 · 全状态图`,
      url: `/generated-images/region-planning-width-test-2026-07-27/width_${sceneCount}_full.png`,
    },
    {
      id: `planning_width_${sceneCount}_clean`,
      label: `规划宽度实验 · 一次规划 ${sceneCount} 个场景 · 空场景图`,
      url: `/generated-images/region-planning-width-test-2026-07-27/width_${sceneCount}_clean.png`,
    },
  ]),
  ...["A", "B"].flatMap((variant) => [
    {
      id: `spatial_handoff_${variant}_full`,
      label: `空间合同传递 A/B · ${variant} · 三状态全状态图`,
      url: `/generated-images/spatial-contract-handoff-ab-2026-07-27/${variant}_full.png`,
    },
    {
      id: `spatial_handoff_${variant}_clean`,
      label: `空间合同传递 A/B · ${variant} · 同构空场景`,
      url: `/generated-images/spatial-contract-handoff-ab-2026-07-27/${variant}_clean.png`,
    },
  ]),
  ...[
    ["raw_no_previous", "原始提示词 · 不看上一场景"],
    ["raw_with_previous", "原始提示词 · 看上一场景"],
    ["refined_no_previous", "完善提示词 · 不看上一场景"],
    ["refined_with_previous", "完善提示词 · 看上一场景"],
  ].map(([id, label]) => ({
    id: `prompt_reference_${id}`,
    label: `正式区域提示词 × 参考图 · ${label}`,
    url: `/generated-images/runtime-region-prompt-reference-factorial-2026-07-27/${id}.png`,
  })),
  ...[
    ["with_crop", "框内局部 + 人物图"],
    ["character_only", "只有人物图"],
  ].map(([id, label]) => ({
    id: `local_crop_reference_${id}`,
    label: `局部框选参考 A/B · ${label}`,
    url: `/generated-images/local-crop-reference-ab-2026-07-27/${id}.png`,
  })),
  ...[
    ["street", "人间之里主街"],
    ["terakoya", "寺子屋教室内部"],
    ["geidontei", "鲵吞亭内部"],
  ].map(([id, label]) => ({
    id: `human_village_${id}`,
    label: `人间之里建筑连续性 · ${label}`,
    url: `/generated-images/human-village-building-continuity-2026-07-27/${id}.png`,
  })),
  {
    id: "human_village_street_no_common_negative",
    label: "人间之里主街 · 去掉整条通用负面限制",
    url: "/generated-images/human-village-building-continuity-no-common-negative-2026-07-27/street.png",
  },
  {
    id: "human_village_street_architecture_only",
    label: "人间之里主街 · 仅保留建筑合理性限制",
    url: "/generated-images/human-village-building-continuity-architecture-only-2026-07-27/street.png",
  },
  ...[
    ["geidontei", "鲵吞亭前厅"],
    ["geidontei_kitchen", "鲵吞亭后厨"],
    ["geidontei_storehouse", "鲵吞亭后院储藏间"],
  ].map(([id, label]) => ({
    id: `human_village_${id}_architecture_only`,
    label: `连续重互动 · ${label}`,
    url: `/generated-images/human-village-building-continuity-architecture-only-2026-07-27/${id}.png`,
  })),
  ...ABORTED_PANORAMA_RECOVERY_SAMPLES,
];

export function PanoramaFactorialPreview({ requestedId }: { requestedId: string }) {
  const [sampleId, setSampleId] = useState(() =>
    PANORAMA_FACTORIAL_SAMPLES.some((sample) => sample.id === requestedId)
      ? requestedId
      : PANORAMA_FACTORIAL_SAMPLES[0].id,
  );
  const isRecoveryBatch = sampleId.startsWith("aborted_recovery_");
  const activeSamples = PANORAMA_FACTORIAL_SAMPLES.filter((sample) =>
    isRecoveryBatch
      ? sample.id.startsWith("aborted_recovery_")
      : !sample.id.startsWith("aborted_recovery_"),
  );
  const sampleIndex = activeSamples.findIndex((sample) => sample.id === sampleId);
  const sample = activeSamples[sampleIndex] || activeSamples[0];
  const recoveryDimensions = "width" in sample && "height" in sample
    ? `${sample.width}×${sample.height}`
    : "";
  const reportUrl = isRecoveryBatch
    ? null
    : sample.id.startsWith("reference_visibility_")
    ? "/generated-images/panorama-reference-visibility-ab-2026-07-27.html"
    : sample.id.startsWith("continuity_chain_")
      ? "/generated-images/heavy-interaction-continuity-chain-2026-07-27.html"
      : sample.id.startsWith("additive_")
        ? "/generated-images/panorama-additive-load-test-2026-07-27.html"
      : sample.id.startsWith("planning_width_")
        ? "/generated-images/region-planning-width-test-2026-07-27.html"
      : sample.id.startsWith("spatial_handoff_")
        ? "/generated-images/spatial-contract-handoff-ab-2026-07-27.html"
      : sample.id.startsWith("prompt_reference_")
        ? "/generated-images/runtime-region-prompt-reference-factorial-2026-07-27.html"
      : sample.id.startsWith("local_crop_reference_")
        ? "/generated-images/local-crop-reference-ab-2026-07-27.html"
      : sample.id.endsWith("_architecture_only")
        ? "/generated-images/human-village-building-continuity-architecture-only-2026-07-27.html"
      : sample.id.startsWith("human_village_")
        ? "/generated-images/human-village-building-continuity-2026-07-27.html"
    : "/generated-images/panorama-factorial-2026-07-26.html";
  const selectSample = (nextId: string) => {
    setSampleId(nextId);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("factorialPanorama", nextId);
    window.history.replaceState(null, "", nextUrl);
  };
  const stepSample = (offset: number) =>
    selectSample(
      activeSamples[
        (sampleIndex + offset + activeSamples.length) %
          activeSamples.length
      ].id,
    );

  return (
    <main
      data-testid="panorama-factorial-preview"
      className="relative h-[100dvh] w-full overflow-hidden bg-black text-white"
    >
      <PanoramaViewer src={sample.url} resetKey="panorama-factorial-preview" />
      <div
        data-testid="panorama-factorial-toolbar"
        className="absolute left-1/2 top-4 z-50 w-[min(760px,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border border-white/14 bg-[#0b0d12]/90 p-3 shadow-2xl backdrop-blur-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold">
              {isRecoveryBatch ? "本次中止批次 · 全景质量查看" : "Image2 全景能力实验 · 游戏实机视角"}
            </div>
            <div className="mt-0.5 text-[10px] text-white/45">
              {isRecoveryBatch
                ? `本批 92 张均生成于连接场景阶段之前，连接全景 0 张 · 当前 ${recoveryDimensions}`
                : "3840×1920 · 拖动画面旋转，滚轮缩放"}
              {" · "}{sampleIndex + 1}/{activeSamples.length}
            </div>
          </div>
          {reportUrl ? (
            <a
              href={reportUrl}
              className="rounded-lg border border-white/12 px-3 py-1.5 text-[11px] text-white/65 transition hover:bg-white/8 hover:text-white"
            >
              返回实验图表
            </a>
          ) : (
            <span className="border border-sky-300/25 bg-sky-400/10 px-3 py-1.5 text-[11px] text-sky-100">
              普通全景（非连接）
            </span>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            aria-label="上一张实验图"
            data-testid="panorama-factorial-previous"
            onClick={() => stepSample(-1)}
            className="rounded-lg border border-white/12 px-3 py-2 text-sm text-white/65 transition hover:bg-white/8 hover:text-white"
          >
            ←
          </button>
          <select
            aria-label="选择实验图"
            data-testid="panorama-factorial-select"
            value={sample.id}
            onChange={(event) => selectSample(event.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-white/12 bg-black/35 px-3 py-2 text-xs text-white outline-none"
          >
            {activeSamples.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="下一张实验图"
            data-testid="panorama-factorial-next"
            onClick={() => stepSample(1)}
            className="rounded-lg border border-white/12 px-3 py-2 text-sm text-white/65 transition hover:bg-white/8 hover:text-white"
          >
            →
          </button>
        </div>
      </div>
    </main>
  );
}
