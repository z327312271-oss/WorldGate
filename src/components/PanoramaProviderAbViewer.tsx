import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Viewer } from "@photo-sphere-viewer/core";
import { ReactPhotoSphereViewer } from "react-photo-sphere-viewer";
import { PanoramaViewer } from "./PanoramaViewer";

const PROVIDER_PANORAMA_SAMPLES = [
  ...[
    ["hakurei_veranda", "博丽神社侧廊"],
    ["human_village_lane", "人间之里雨后小巷"],
    ["voile_library", "红魔馆地下图书馆"],
  ].flatMap(([sceneId, sceneLabel]) =>
    [
      ["chinese", "中文"],
      ["english", "英文"],
    ].flatMap(([languageId, languageLabel]) =>
      [1781283667, 1781283668, 1781283669].map((seed, seedIndex) => ({
        id: `language-matrix-${sceneId}_${languageId}_seed_${seed}`,
        label: `中英文矩阵 · ${sceneLabel} · ${languageLabel} · 第 ${seedIndex + 1} 张`,
        provider: "Ahri · gpt-image-2 · High",
        round: `${sceneLabel} · ${languageLabel} · Seed ${seed}`,
        resolution: "3840 × 1920",
        imageUrl: `/generated-images/gensokyo-language-matrix-2026-08-19/${sceneId}_${languageId}_seed_${seed}.jpg`,
      })),
    ),
  ),
  ...[
    ["a_minimal", "A · 地点名与极简要求"],
    ["b_place", "B · 增加地点可见描述"],
    ["c_style_constraints", "C · 增加画风与固定约束"],
    ["d_connections", "D · 再增加当前连接段"],
  ].flatMap(([groupId, groupLabel]) =>
    [118260801, 118260802, 118260803].map((seed, seedIndex) => ({
      id: `terakoya-${groupId}_seed_${seed}`,
      label: `寺子屋提示词实验 · ${groupLabel} · 第 ${seedIndex + 1} 张`,
      provider: "Ahri · gpt-image-2",
      round: `${groupLabel} · Seed ${seed}`,
      resolution: "3840 × 1920",
      imageUrl: `/generated-images/terakoya-prompt-ladder-2026-08-18/${groupId}_seed_${seed}.jpg`,
    })),
  ),
  ...[118260801, 118260802, 118260803].map((seed, seedIndex) => ({
    id: `terakoya-c_style_constraints_low_seed_${seed}`,
    label: `寺子屋质量实验 · C 组 Low · 第 ${seedIndex + 1} 张`,
    provider: "Ahri · gpt-image-2 · Low",
    round: `C · 增加画风与固定约束 · Low · Seed ${seed}`,
    resolution: "3840 × 1920",
    imageUrl: `/generated-images/terakoya-prompt-ladder-2026-08-18-low-c_style_constraints/c_style_constraints_seed_${seed}.jpg`,
  })),
  ...[
    ["e_clean_anime_background", "E · 日式奇幻动画背景"],
    ["f_clear_fantasy_game", "F · 写实奇幻游戏场景"],
  ].flatMap(([groupId, groupLabel]) =>
    [118260801, 118260802, 118260803].map((seed, seedIndex) => ({
      id: `terakoya-${groupId}_high_seed_${seed}`,
      label: `寺子屋画风实验 · ${groupLabel} · High · 第 ${seedIndex + 1} 张`,
      provider: "Ahri · gpt-image-2 · High",
      round: `${groupLabel} · Seed ${seed}`,
      resolution: "3840 × 1920",
      imageUrl: `/generated-images/terakoya-prompt-ladder-2026-08-18-high-e_clean_anime_background_f_clear_fantasy_game/${groupId}_seed_${seed}.jpg`,
    })),
  ),
  {
    id: "terakoya-g_horizontal_360_band_high_seed_118260802",
    label: "寺子屋投影实验 · 横向360环景带 · High",
    provider: "Ahri · gpt-image-2 · High",
    round: "G · 原画风横向360环景带 · Seed 118260802",
    resolution: "3840 × 960",
    imageUrl: "/generated-images/terakoya-prompt-ladder-2026-08-18-high-g_horizontal_360_band-3840x960/g_horizontal_360_band_seed_118260802.jpg",
    projection: "horizontal-band",
  },
  {
    id: "ahri-format-default-png",
    label: "Ahri 格式测试 · 默认 PNG · 10.87 MiB",
    provider: "Ahri",
    round: "默认 PNG · 10.87 MiB",
    resolution: "3840 × 1920",
    imageUrl: "/generated-images/ahri-output-format-20260817184951/default-png.png",
  },
  {
    id: "ahri-format-webp-q95",
    label: "Ahri 格式测试 · WebP 95 · 1.96 MiB",
    provider: "Ahri",
    round: "WebP 95 · 1.96 MiB",
    resolution: "3840 × 1920",
    imageUrl: "/generated-images/ahri-output-format-20260817184951/webp-q95.webp",
  },
  {
    id: "ahri-format-jpeg-q95",
    label: "Ahri 格式测试 · JPEG 95 · 2.26 MiB",
    provider: "Ahri",
    round: "JPEG 95 · 2.26 MiB",
    resolution: "3840 × 1920",
    imageUrl: "/generated-images/ahri-output-format-20260817184951/jpeg-q95.jpg",
  },
  {
    id: "ahri-1k-3840",
    label: "AhriAPI 1K 分组 · 新 A/B · 3840 × 1920",
    provider: "AhriAPI 1K 分组",
    round: "新 A/B",
    resolution: "3840 × 1920",
    imageUrl: "/generated-images/direct_image_test_1786875793702_b259a5befaf58e1e.png",
  },
  {
    id: "ahri-4k-3840",
    label: "AhriAPI 4K 分组 · 新 A/B · 3840 × 1920",
    provider: "AhriAPI 4K 分组",
    round: "新 A/B",
    resolution: "3840 × 1920",
    imageUrl: "/generated-images/direct_image_test_1786875795722_cceb3d9fac0ec476.png",
  },
  {
    id: "tokenstation-round-1",
    label: "TokenStation · 第 1 张 · 1774 × 887",
    provider: "TokenStation",
    round: "第 1 张",
    resolution: "1774 × 887",
  },
  {
    id: "tokenstation-round-2",
    label: "TokenStation · 第 2 张 · 1774 × 887",
    provider: "TokenStation",
    round: "第 2 张",
    resolution: "1774 × 887",
  },
  {
    id: "tokenstation-round-3",
    label: "TokenStation · 第 3 张 · 1774 × 887",
    provider: "TokenStation",
    round: "第 3 张",
    resolution: "1774 × 887",
  },
  {
    id: "vectorengine-round-1",
    label: "VectorEngine · 第 1 张 · 1774 × 887",
    provider: "VectorEngine",
    round: "第 1 张",
    resolution: "1774 × 887",
  },
  {
    id: "vectorengine-round-2",
    label: "VectorEngine · 第 2 张 · 3840 × 1920",
    provider: "VectorEngine",
    round: "第 2 张",
    resolution: "3840 × 1920",
  },
  {
    id: "vectorengine-round-3",
    label: "VectorEngine · 第 3 张 · 3840 × 1920",
    provider: "VectorEngine",
    round: "第 3 张",
    resolution: "3840 × 1920",
  },
] as const;

const SAMPLE_BASE_URL = "/generated-images/provider-panorama-ab-1786807453802";

function HorizontalBandPanorama({ src }: { src: string }) {
  const viewerRef = useRef<Viewer | null>(null);

  return (
    <div className="absolute inset-0 bg-neutral-950">
      <ReactPhotoSphereViewer
        key={src}
        src={src}
        height="100%"
        width="100%"
        littlePlanet={false}
        hideNavbarButton={true}
        navbar={false}
        lang={{ twoFingers: "", ctrlZoom: "", loading: "" }}
        loadingTxt={null}
        minFov={35}
        maxFov={70}
        defaultZoomLvl={42}
        zoomSpeed={0.36}
        moveSpeed={0.72}
        moveInertia={0.92}
        canvasBackground="#0a0a0a"
        rendererParameters={{ preserveDrawingBuffer: true }}
        touchmoveTwoFingers={false}
        panoData={(image) => {
          const fullHeight = image.width / 2;
          return {
            fullWidth: image.width,
            fullHeight,
            croppedWidth: image.width,
            croppedHeight: image.height,
            croppedX: 0,
            croppedY: Math.max(0, (fullHeight - image.height) / 2),
          };
        }}
        onPositionChange={(pitch: number, yaw: number) => {
          const clampedPitch = Math.max(-0.2, Math.min(0.2, pitch));
          if (clampedPitch !== pitch) {
            viewerRef.current?.rotate({ yaw, pitch: clampedPitch });
          }
        }}
        onReady={(viewer: Viewer) => {
          viewerRef.current = viewer;
        }}
      />
    </div>
  );
}

function readRequestedSampleId() {
  const requestedId = new URLSearchParams(window.location.search).get("sample");
  return PROVIDER_PANORAMA_SAMPLES.some((sample) => sample.id === requestedId)
    ? requestedId!
    : PROVIDER_PANORAMA_SAMPLES[0].id;
}

export function PanoramaProviderAbViewer() {
  const [sampleId, setSampleId] = useState(readRequestedSampleId);
  const sampleIndex = PROVIDER_PANORAMA_SAMPLES.findIndex((sample) => sample.id === sampleId);
  const sample = PROVIDER_PANORAMA_SAMPLES[sampleIndex];
  const imageUrl = useMemo(
    () => "imageUrl" in sample ? sample.imageUrl : `${SAMPLE_BASE_URL}/${sample.id}.png`,
    [sample],
  );

  const selectSample = (nextId: string) => {
    if (!PROVIDER_PANORAMA_SAMPLES.some((sampleOption) => sampleOption.id === nextId)) return;
    setSampleId(nextId as (typeof PROVIDER_PANORAMA_SAMPLES)[number]["id"]);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("sample", nextId);
    window.history.replaceState(null, "", nextUrl);
  };

  const stepSample = (offset: number) => {
    const nextIndex =
      (sampleIndex + offset + PROVIDER_PANORAMA_SAMPLES.length) %
      PROVIDER_PANORAMA_SAMPLES.length;
    selectSample(PROVIDER_PANORAMA_SAMPLES[nextIndex].id);
  };

  return (
    <main
      data-testid="provider-panorama-ab-viewer"
      className="relative h-[100dvh] w-full overflow-hidden bg-black text-white"
    >
      {"projection" in sample && sample.projection === "horizontal-band" ? (
        <HorizontalBandPanorama src={imageUrl} />
      ) : (
        <PanoramaViewer src={imageUrl} resetKey={`provider-panorama-ab-${sample.id}`} />
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-50 flex justify-center p-3 sm:p-4">
        <div className="pointer-events-auto flex w-full max-w-3xl items-center gap-2 rounded-lg border border-white/15 bg-black/80 p-2 shadow-2xl backdrop-blur-md">
          <button
            type="button"
            aria-label="上一张全景图"
            title="上一张"
            onClick={() => stepSample(-1)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-white/15 text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1">
            <select
              aria-label="选择全景图样本"
              value={sample.id}
              onChange={(event) => selectSample(event.target.value)}
              className="h-10 w-full rounded-md border border-white/15 bg-neutral-950 px-3 text-sm text-white outline-none focus:border-white/40"
            >
              {PROVIDER_PANORAMA_SAMPLES.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <div className="mt-1 flex min-w-0 items-center gap-2 px-1 text-[11px] text-white/60">
              <span className="truncate">{sample.provider} · {sample.round}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">原图 {sample.resolution}</span>
              <span className="ml-auto shrink-0">{sampleIndex + 1} / {PROVIDER_PANORAMA_SAMPLES.length}</span>
            </div>
          </div>

          <button
            type="button"
            aria-label="下一张全景图"
            title="下一张"
            onClick={() => stepSample(1)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-white/15 text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
    </main>
  );
}
