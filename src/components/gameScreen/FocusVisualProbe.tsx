import {
  isFocusVisualCharacterTarget,
  isFocusVisualNavigationHotspot,
  getFocusVisualGenerationKey,
  hasCurrentFocusVisualPrompt,
  getFocusVisualBackgroundColor,
  getFocusVisualTimings,
  formatFocusVisualDuration,
  focusVisualPrewarmBatchSize,
  focusCutoutFallbackBackgroundColor,
  type FocusVisualGenerationSource,
} from "./focusVisuals";
import { getHotspotDisplayLabel } from "./hotspots";
import { Image as ImageIcon, RefreshCcw } from "lucide-react";
import { type Dispatch, type SetStateAction, type RefObject } from "react";
import { type SceneHotspot } from "../../types/game";
import { type GameScreenProps } from "./GameScreen.types";

type Props = Pick<GameScreenProps, "currentScene" | "updateHotspot"> & {
  regionSelectMode: boolean;
  focusVisualGenerationRef: RefObject<Set<string>>;
  canShowFocusVisualProbe: boolean;
  focusVisualProbeOpen: boolean;
  setFocusVisualProbeOpen: Dispatch<SetStateAction<boolean>>;
  sceneHotspots: SceneHotspot[];
  getFocusHotspotKindLabel: (hotspot: SceneHotspot) => string;
  startFocusVisualGeneration: (hotspot: SceneHotspot, source: FocusVisualGenerationSource, options?: { force?: boolean }) => boolean;
};

export function FocusVisualProbe({
  currentScene, updateHotspot, regionSelectMode, focusVisualGenerationRef,
  canShowFocusVisualProbe, focusVisualProbeOpen, setFocusVisualProbeOpen, sceneHotspots,
  getFocusHotspotKindLabel, startFocusVisualGeneration,
}: Props) {
  if (!canShowFocusVisualProbe || regionSelectMode) return null;
  const candidates = sceneHotspots.filter(
    (hotspot) => !isFocusVisualNavigationHotspot(hotspot) && !isFocusVisualCharacterTarget(hotspot),
  );
  const visibleCandidates = candidates.slice(0, 10);
  const readyCount = candidates.filter(
    (hotspot) => Boolean(hotspot.focusCutoutImageUrl) && hasCurrentFocusVisualPrompt(hotspot.focusCutoutMeta),
  ).length;
  const generatingCount = candidates.filter((hotspot) => {
    const generationKey = getFocusVisualGenerationKey(currentScene.id, hotspot.id);
    return focusVisualGenerationRef.current.has(generationKey);
  }).length;
  const failedCount = candidates.filter((hotspot) => hotspot.focusVisualStatus === "failed").length;
  const backgroundColors = Array.from(
    new Set(
      candidates
        .map((hotspot) => getFocusVisualBackgroundColor(hotspot.focusCutoutMeta))
        .filter(Boolean),
    ),
  ).slice(0, 4);
  const isAnyVisibleCandidateGenerating = visibleCandidates.some((hotspot) => {
    const generationKey = getFocusVisualGenerationKey(currentScene.id, hotspot.id);
    return focusVisualGenerationRef.current.has(generationKey);
  });
  const redoVisibleCandidates = () => {
    visibleCandidates.forEach((hotspot) => {
      updateHotspot(currentScene.id, hotspot.id, {
        focusImageUrl: undefined,
        focusCutoutImageUrl: undefined,
        focusCutoutMeta: undefined,
        focusVisualStatus: "idle",
        focusVisualMessage: "等待重新生成。",
      });
      void startFocusVisualGeneration(
        {
          ...hotspot,
          focusImageUrl: undefined,
          focusCutoutImageUrl: undefined,
          focusCutoutMeta: undefined,
          focusVisualStatus: "idle",
        },
        "manual",
        { force: true },
      );
    });
  };

  return (
    <div
      className={`pointer-events-auto absolute bottom-3 right-3 z-[64] rounded-lg border border-emerald-200/24 bg-black/72 text-left text-[11px] text-stone-100 shadow-[0_18px_48px_rgba(0,0,0,0.5)] backdrop-blur-md ${
        focusVisualProbeOpen ? "w-[min(360px,calc(100vw-2rem))]" : "w-auto max-w-[calc(100vw-2rem)]"
      }`}
      data-testid="focus-visual-probe"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className={`flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left ${
          focusVisualProbeOpen ? "border-b border-white/10" : ""
        }`}
        onClick={() => setFocusVisualProbeOpen((open) => !open)}
      >
        <span className="flex items-center gap-2 font-semibold tracking-[0.14em] text-emerald-100/90">
          <ImageIcon className="h-3.5 w-3.5" />
          {focusVisualProbeOpen ? "对象素材验证" : "对象"}
        </span>
        <span className="text-[10px] text-stone-100/52">
          {readyCount}/{candidates.length} 已抠图
        </span>
      </button>
      {focusVisualProbeOpen && (
        <div className="max-h-[54dvh] overflow-y-auto px-3 py-2">
          <div className="mb-2 grid grid-cols-4 gap-1 text-center text-[10px] text-stone-100/64">
            <div className="rounded border border-white/10 bg-white/5 px-1 py-1">
              背景 {backgroundColors.length ? backgroundColors.join(" ") : focusCutoutFallbackBackgroundColor}
            </div>
            <div className="rounded border border-white/10 bg-white/5 px-1 py-1">并发 {focusVisualPrewarmBatchSize}</div>
            <div className="rounded border border-white/10 bg-white/5 px-1 py-1">生成中 {generatingCount}</div>
            <div className="rounded border border-white/10 bg-white/5 px-1 py-1">失败 {failedCount}</div>
          </div>
          <button
            type="button"
            className="mb-2 inline-flex w-full items-center justify-center gap-1 rounded border border-emerald-200/20 bg-emerald-300/10 px-2 py-1.5 text-[10px] font-semibold tracking-[0.12em] text-emerald-50/86 transition hover:bg-emerald-300/18 disabled:opacity-40"
            disabled={visibleCandidates.length === 0 || isAnyVisibleCandidateGenerating}
            onClick={redoVisibleCandidates}
          >
            <RefreshCcw className="h-3 w-3" />
            重做当前场景对象素材
          </button>
          <div className="space-y-2">
            {visibleCandidates.map((hotspot) => {
              const generationKey = getFocusVisualGenerationKey(currentScene.id, hotspot.id);
              const isActivelyGenerating = focusVisualGenerationRef.current.has(generationKey);
              const meta = hotspot.focusCutoutMeta;
              const hasCurrentPrompt = hasCurrentFocusVisualPrompt(meta);
              const timings = getFocusVisualTimings(meta);
              const designDuration = formatFocusVisualDuration(timings.designMs);
              const imageDuration = formatFocusVisualDuration(timings.imageGenerationMs);
              const cutoutDuration = formatFocusVisualDuration(timings.cutoutMs);
              const backgroundColor = getFocusVisualBackgroundColor(meta);
              const qualityScore =
                typeof meta?.qualityScore === "number" ? Math.round(meta.qualityScore) : null;
              const qualityStatus =
                typeof meta?.qualityStatus === "string" ? meta.qualityStatus : "";
              const qualityWarnings = Array.isArray(meta?.qualityWarnings)
                ? meta.qualityWarnings.map(String).filter(Boolean).slice(0, 3)
                : [];
              const prompt = typeof meta?.prompt === "string" ? meta.prompt : "";
              const promptDebug = meta?.promptDebug
                ? JSON.stringify(meta.promptDebug, null, 2)
                : "";
              const cutoutDebug = meta
                ? JSON.stringify(
                    Object.fromEntries(
                      Object.entries(meta).filter(
                        ([key]) => !["prompt", "promptDebug"].includes(key),
                      ),
                    ),
                    null,
                    2,
                  )
                : "";
              const status =
                hotspot.focusVisualStatus === "generating"
                  ? isActivelyGenerating
                    ? "生成中"
                    : "待重做"
                  : hotspot.focusCutoutImageUrl
                    ? hasCurrentPrompt
                      ? "已抠图"
                      : "旧版抠图"
                    : hotspot.focusImageUrl
                      ? "有原图"
                      : hotspot.focusVisualStatus === "failed"
                        ? "失败"
                        : "待生成";
              return (
                <div key={hotspot.id} className="rounded-md border border-white/10 bg-white/[0.04] p-2">
                  <div className="mb-1 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[12px] font-semibold text-stone-50">
                        {getHotspotDisplayLabel(hotspot)}
                      </div>
                      <div className="text-[10px] text-stone-100/45">
                        {getFocusHotspotKindLabel(hotspot)} / {status}
                        {designDuration || imageDuration || cutoutDuration
                          ? ` / 设计 ${designDuration || "未知"} / 生图 ${imageDuration || "未知"} / 抠图 ${cutoutDuration || "未知"}`
                          : ""}
                        {` / 背景 ${backgroundColor}`}
                        {qualityScore !== null ? ` / 质量 ${qualityScore}${qualityStatus ? ` ${qualityStatus}` : ""}` : ""}
                        {qualityWarnings.length ? ` / ${qualityWarnings.join(", ")}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-200/20 bg-emerald-300/10 px-2 py-1 text-[10px] text-emerald-50/86 transition hover:bg-emerald-300/18 disabled:opacity-40"
                      disabled={hotspot.focusVisualStatus === "generating" && isActivelyGenerating}
                      onClick={() => {
                        updateHotspot(currentScene.id, hotspot.id, {
                          focusImageUrl: undefined,
                          focusCutoutImageUrl: undefined,
                          focusCutoutMeta: undefined,
                          focusVisualStatus: "idle",
                          focusVisualMessage: "等待重新生成。",
                        });
                        void startFocusVisualGeneration(
                          {
                            ...hotspot,
                            focusImageUrl: undefined,
                            focusCutoutImageUrl: undefined,
                            focusCutoutMeta: undefined,
                            focusVisualStatus: "idle",
                          },
                          "manual",
                          { force: true },
                        );
                      }}
                    >
                      <RefreshCcw className="h-3 w-3" />
                      重做
                    </button>
                  </div>
                  {(hotspot.focusImageUrl || hotspot.focusCutoutImageUrl) && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {hotspot.focusImageUrl && (
                        <div>
                          <div className="mb-1 text-[10px] text-stone-100/42">原始纯色图</div>
                          <img
                            src={hotspot.focusImageUrl}
                            alt="原始纯色图"
                            className="h-24 w-full rounded border border-white/10 object-contain"
                            draggable={false}
                          />
                        </div>
                      )}
                      {hotspot.focusCutoutImageUrl && (
                        <div>
                          <div className="mb-1 text-[10px] text-stone-100/42">本地抠图</div>
                          <img
                            src={hotspot.focusCutoutImageUrl}
                            alt="本地抠图"
                            className="h-24 w-full rounded border border-white/10 object-contain"
                            draggable={false}
                            style={{
                              backgroundImage:
                                "linear-gradient(45deg,rgba(255,255,255,0.12) 25%,transparent 25%),linear-gradient(-45deg,rgba(255,255,255,0.12) 25%,transparent 25%),linear-gradient(45deg,transparent 75%,rgba(255,255,255,0.12) 75%),linear-gradient(-45deg,transparent 75%,rgba(255,255,255,0.12) 75%)",
                              backgroundSize: "14px 14px",
                              backgroundPosition: "0 0,0 7px,7px -7px,-7px 0",
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                  {(prompt || promptDebug || cutoutDebug) && (
                    <details className="mt-2 rounded border border-white/8 bg-black/24 px-2 py-1 text-[10px] text-stone-100/58">
                      <summary className="cursor-pointer text-emerald-100/72">查看提示词与调试信息</summary>
                      {promptDebug && (
                        <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap break-words">
                          {promptDebug}
                        </pre>
                      )}
                      {cutoutDebug && (
                        <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap break-words text-stone-100/50">
                          {cutoutDebug}
                        </pre>
                      )}
                      {prompt && (
                        <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words">
                          {prompt}
                        </pre>
                      )}
                    </details>
                  )}
                </div>
              );
            })}
            {candidates.length === 0 && (
              <div className="rounded border border-white/10 bg-white/[0.04] px-3 py-4 text-center text-stone-100/48">
                当前场景没有可验证的非移动互动热点。
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
