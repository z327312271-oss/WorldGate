import { CHARACTER_CAPACITY_REFERENCE_URL } from "./characterCapacity";
import { Compass } from "lucide-react";
import { type useImageResolutionProbe } from "./useImageResolutionProbe";
import { type useCharacterCapacityPreview } from "./useCharacterCapacityPreview";

type Props = Pick<ReturnType<typeof useCharacterCapacityPreview>,
  "characterCapacitySamples" | "characterCapacityRunning" |
  "characterCapacityMessage" | "startCharacterCapacityTest" |
  "startSingleCharacterLayeringQa" | "recutExistingCharacterLayeringQa" | "recutLatest3840CharacterLayeringQa" |
  "startCharacterCropAbTest" | "extendCharacterCapacityGroup" | "setCharacterCapacityVerdict"
> & ReturnType<typeof useImageResolutionProbe>;

export function CharacterCapacityPanel({
  characterCapacitySamples, characterCapacityRunning,
  characterCapacityMessage, startCharacterCapacityTest,
  startSingleCharacterLayeringQa, recutExistingCharacterLayeringQa,
  recutLatest3840CharacterLayeringQa, startCharacterCropAbTest, extendCharacterCapacityGroup,
  setCharacterCapacityVerdict, imageResolutionProbeSamples, imageResolutionProbeRunning,
  imageResolutionProbeMessage, runImageResolutionProbe, startImageResolutionProbe,
  repeatHighestNativeResolution,
}: Props) {
  const completed = characterCapacitySamples.filter((sample) => sample.status === "complete").length;
  const total = characterCapacitySamples.length;
  return (
    <div
      data-testid="character-capacity-test-panel"
      className="absolute inset-0 z-[160] overflow-y-auto bg-[#090a0d] text-white"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mx-auto w-full max-w-[1500px] px-4 py-5 sm:px-6">
        <div className="sticky top-0 z-10 rounded-2xl border border-white/10 bg-[#111319]/95 p-4 shadow-2xl backdrop-blur-xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-lg font-semibold">场景人物分层容量实验</div>
              <div className="mt-1 text-xs leading-relaxed text-white/55">
                固定入口图、博丽神社内部、博丽灵梦、动作顺序与位置；只改变一张图里的状态数量。
              </div>
              <div className="mt-2 text-xs text-border-gold/85" data-testid="capacity-test-message">
                {characterCapacityMessage}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="resolution-probe-start"
                onClick={startImageResolutionProbe}
                disabled={imageResolutionProbeRunning || characterCapacityRunning}
                className="rounded-lg border border-sky-200/24 bg-sky-300/10 px-4 py-2 text-xs font-semibold text-sky-100 transition hover:bg-sky-300/16 disabled:opacity-40"
              >
                {imageResolutionProbeRunning ? "分辨率测试中…" : "测试分辨率上限"}
              </button>
              <button
                type="button"
                data-testid="resolution-probe-repeat-top"
                onClick={repeatHighestNativeResolution}
                disabled={imageResolutionProbeRunning || characterCapacityRunning}
                className="rounded-lg border border-white/12 bg-white/5 px-3 py-2 text-xs text-white/68 transition hover:bg-white/10 disabled:opacity-35"
              >
                补测 3840 两张
              </button>
              <button
                type="button"
                data-testid="resolution-probe-4096"
                onClick={() => void runImageResolutionProbe(["4096x2048"])}
                disabled={imageResolutionProbeRunning || characterCapacityRunning}
                className="rounded-lg border border-amber-200/20 bg-amber-300/8 px-3 py-2 text-xs text-amber-100 transition hover:bg-amber-300/12 disabled:opacity-35"
              >
                单测 4096
              </button>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/65">
                {completed}/{total || 9} 完成
              </span>
              <button
                type="button"
                data-testid="capacity-test-crop-ab"
                onClick={startCharacterCropAbTest}
                disabled
                title="正式裁切已还原为单图矩形定位，不再运行双图裁切实验。"
                className="rounded-lg border border-emerald-200/24 bg-emerald-300/10 px-4 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-300/16 disabled:opacity-40"
              >
                旧双图 A/B（已停用）
              </button>
              <button
                type="button"
                data-testid="capacity-test-recut-existing"
                onClick={recutExistingCharacterLayeringQa}
                disabled={characterCapacityRunning}
                className="rounded-lg border border-fuchsia-200/24 bg-fuchsia-300/10 px-4 py-2 text-xs font-semibold text-fuchsia-100 transition hover:bg-fuchsia-300/16 disabled:opacity-40"
              >
                {characterCapacityRunning ? "处理中…" : "用旧素材重裁"}
              </button>
              <button
                type="button"
                data-testid="capacity-test-recut-3840"
                onClick={recutLatest3840CharacterLayeringQa}
                disabled={characterCapacityRunning}
                className="rounded-lg border border-violet-200/24 bg-violet-300/10 px-4 py-2 text-xs font-semibold text-violet-100 transition hover:bg-violet-300/16 disabled:opacity-40"
              >
                {characterCapacityRunning ? "处理中…" : "重裁本次 3840"}
              </button>
              <button
                type="button"
                data-testid="capacity-test-single"
                onClick={startSingleCharacterLayeringQa}
                disabled={characterCapacityRunning}
                className="rounded-lg border border-cyan-200/24 bg-cyan-300/10 px-4 py-2 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-300/16 disabled:opacity-40"
              >
                {characterCapacityRunning ? "生成中…" : "验证 1 张（3840）"}
              </button>
              <button
                type="button"
                data-testid="capacity-test-start"
                onClick={startCharacterCapacityTest}
                disabled={characterCapacityRunning}
                className="rounded-lg border border-border-gold/35 bg-border-gold/14 px-4 py-2 text-xs font-semibold text-border-gold transition hover:bg-border-gold/20 disabled:opacity-40"
              >
                {characterCapacityRunning ? "生成中…" : total ? "重新生成第一轮" : "开始 9 张实验"}
              </button>
            </div>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-[240px_1fr]">
            <a
              href={CHARACTER_CAPACITY_REFERENCE_URL}
              target="_blank"
              rel="noreferrer"
              className="block overflow-hidden rounded-xl border border-white/10 bg-black"
            >
              <img
                src={CHARACTER_CAPACITY_REFERENCE_URL}
                alt="固定的上一场景带框入口图"
                className="aspect-[2/1] w-full object-cover"
              />
            </a>
            <div className="rounded-xl border border-white/8 bg-black/24 p-3 text-[11px] leading-relaxed text-white/50">
              <div className="font-semibold text-white/78">统一动作与位置</div>
              <div className="mt-1">
                2 状态：整理符纸 → 抬御币；3 状态：再加查看红墨旧书；4 状态：再加倚门回头搭话。
                已有动作在三组中保持相同像素区域，不随数量重新排位。
              </div>
            </div>
          </div>
        </div>

        <section className="mt-5 rounded-2xl border border-sky-200/15 bg-[#10151c] p-4" data-testid="resolution-probe-panel">
          <div>
            <div className="text-sm font-semibold text-sky-100">Image2 原生分辨率实测</div>
            <div className="mt-1 text-xs text-white/50" data-testid="resolution-probe-message">
              {imageResolutionProbeMessage}
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {imageResolutionProbeSamples.length ? (
              imageResolutionProbeSamples.map((sample) => (
                <article
                  key={sample.id}
                  data-testid={`resolution-probe-${sample.requestedSize}`}
                  data-status={sample.status}
                  className="overflow-hidden rounded-xl border border-white/10 bg-black/25"
                >
                  {sample.result?.imageUrl ? (
                    <a href={sample.result.imageUrl} target="_blank" rel="noreferrer">
                      <img
                        src={sample.result.imageUrl}
                        alt={`${sample.requestedSize} 原始返回图`}
                        className="aspect-[2/1] w-full bg-black object-cover"
                      />
                    </a>
                  ) : (
                    <div className="flex aspect-[2/1] items-center justify-center px-3 text-center text-[11px] text-white/35">
                      {sample.status === "running"
                        ? "供应商生成中…"
                        : sample.status === "error"
                          ? "请求失败"
                          : "等待测试"}
                    </div>
                  )}
                  <div className="space-y-1 border-t border-white/8 p-3 text-[11px]">
                    <div className="font-semibold text-white/80">请求 {sample.requestedSize}</div>
                    {sample.result?.providerReportedSize ? (
                      <div className="text-white/50">
                        供应商声称 {sample.result.providerReportedSize}
                      </div>
                    ) : null}
                    <div className={sample.result?.exactMatch ? "text-emerald-300" : "text-amber-200"}>
                      文件真实像素 {sample.result?.rawReturnedSize || "—"}
                    </div>
                    {sample.result ? (
                      <div className="text-white/40">
                        {sample.result.exactMatch
                          ? "原生匹配"
                          : sample.result.providerReportedSize === sample.result.requestedSize
                            ? "供应商元数据与图片文件不一致"
                            : "供应商降档或改尺寸"} · {Math.round(sample.result.durationMs / 1000)} 秒
                      </div>
                    ) : null}
                    {sample.error ? (
                      <div className="break-words text-red-200/75">{sample.error}</div>
                    ) : null}
                  </div>
                </article>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-white/35 md:col-span-2 xl:col-span-4">
                点击“测试分辨率上限”后，这里会显示每档的原始返回图和真实像素尺寸。
              </div>
            )}
          </div>
        </section>

        <div className="mt-5 space-y-8">
          {([2, 3, 4] as const).map((stateCount) => {
            const group = characterCapacitySamples.filter(
              (sample) => sample.stateCount === stateCount,
            );
            const judged = group.filter((sample) => sample.verdict !== "pending");
            const passed = judged.filter((sample) => sample.verdict === "pass").length;
            return (
              <section key={stateCount} data-testid={`capacity-group-${stateCount}`}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-base font-semibold">{stateCount} 个状态 / 张</div>
                    <div className="mt-0.5 text-xs text-white/45">
                      人工视觉通过率：{judged.length ? `${passed}/${judged.length}` : "待判定"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => extendCharacterCapacityGroup(stateCount)}
                    disabled={characterCapacityRunning || group.length >= 5 || group.length < 3}
                    className="rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-xs text-white/68 transition hover:bg-white/10 disabled:opacity-35"
                  >
                    补到 5 张
                  </button>
                </div>
                <div className="grid gap-4 xl:grid-cols-2">
                  {group.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-xs text-white/35 xl:col-span-2">
                      等待开始
                    </div>
                  ) : (
                    group.map((sample) => {
                      const patchCount =
                        sample.result?.candidates.filter((candidate) => candidate.patchImageUrl)
                          .length || 0;
                      const pipelineComplete =
                        sample.status === "complete" &&
                        sample.result?.candidates.length === stateCount &&
                        patchCount === stateCount;
                      const debug = sample.result?.debugImages;
                      return (
                        <article
                          key={sample.id}
                          data-testid={`capacity-sample-${stateCount}-${sample.sampleNumber}`}
                          data-status={sample.status}
                          className="overflow-hidden rounded-2xl border border-white/10 bg-[#111319]"
                        >
                          <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
                            <div>
                              <span className="text-sm font-semibold">
                                {sample.comparisonMode === "full_and_clean"
                                  ? "B · 全状态图 + 空场景"
                                  : sample.comparisonMode === "full_only"
                                    ? "A · 只看全状态图"
                                    : `样本 ${sample.sampleNumber}`}
                              </span>
                              <span
                                className={`ml-2 text-[10px] ${
                                  sample.status === "error"
                                    ? "text-red-300"
                                    : sample.status === "complete"
                                      ? pipelineComplete
                                        ? "text-emerald-300"
                                        : "text-amber-300"
                                      : "text-border-gold"
                                }`}
                              >
                                {sample.status === "queued"
                                  ? "排队中"
                                  : sample.status === "running"
                                    ? "生成中"
                                    : sample.status === "error"
                                      ? "生成失败"
                                      : pipelineComplete
                                        ? "管线完整"
                                        : `贴片 ${patchCount}/${stateCount}`}
                              </span>
                            </div>
                            {sample.durationMs ? (
                              <span className="text-[10px] text-white/35">
                                {Math.round(sample.durationMs / 1000)} 秒
                              </span>
                            ) : null}
                          </div>
                          {sample.error ? (
                            <div className="m-4 rounded-lg border border-red-300/15 bg-red-950/25 p-3 text-xs leading-relaxed text-red-100/75">
                              {sample.error}
                            </div>
                          ) : sample.result ? (
                            <div className="space-y-4 p-4">
                              {sample.result.cleanBackgroundImage?.url ? (
                                <a
                                  data-testid={`capacity-panorama-preview-${sample.id}`}
                                  href="?capacityTest=1&panorama3840=1"
                                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-border-gold/35 bg-border-gold/12 px-4 py-2.5 text-xs font-semibold text-border-gold transition hover:bg-border-gold/18"
                                >
                                  <Compass className="h-4 w-4" />
                                  在游戏全景中查看
                                </a>
                              ) : null}
                              <a
                                href={sample.result.materialImage.url}
                                target="_blank"
                                rel="noreferrer"
                                className="block overflow-hidden rounded-xl border border-white/10 bg-black"
                              >
                                <img
                                  src={sample.result.materialImage.url}
                                  alt={`${stateCount} 状态样本 ${sample.sampleNumber} 完整全景`}
                                  className="aspect-[2/1] w-full object-cover"
                                />
                              </a>
                              <div className="flex flex-wrap gap-2 text-[10px] text-white/45">
                                <a
                                  href={sample.result.materialImage.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-full border border-white/10 px-2.5 py-1 hover:text-white"
                                >
                                  完整全景
                                </a>
                                {sample.result.cleanBackgroundImage?.url ? (
                                  <a
                                    href={sample.result.cleanBackgroundImage.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-full border border-white/10 px-2.5 py-1 hover:text-white"
                                  >
                                    空场景图
                                  </a>
                                ) : null}
                                {debug?.firstPassOverlayUrl ? (
                                  <a
                                    href={debug.firstPassOverlayUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-full border border-white/10 px-2.5 py-1 hover:text-white"
                                  >
                                    第一步：人物矩形定位
                                  </a>
                                ) : null}
                                {debug?.expandedFirstPassOverlayUrl ? (
                                  <a
                                    href={debug.expandedFirstPassOverlayUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-full border border-white/10 px-2.5 py-1 hover:text-white"
                                  >
                                    第一步：实际裁切范围
                                  </a>
                                ) : null}
                                {debug?.secondPassOverlayUrl ? (
                                  <a
                                    href={debug.secondPassOverlayUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-full border border-white/10 px-2.5 py-1 hover:text-white"
                                  >
                                    第二步：多余内容检查
                                  </a>
                                ) : null}
                                {debug?.fragmentAuditOverlayUrl &&
                                debug.fragmentAuditOverlayUrl !== debug.secondPassOverlayUrl ? (
                                  <a
                                    href={debug.fragmentAuditOverlayUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-full border border-white/10 px-2.5 py-1 hover:text-white"
                                  >
                                    第二步：多余内容检查
                                  </a>
                                ) : null}
                                {debug?.cleanedPatchContactSheetUrl ? (
                                  <a
                                    href={debug.cleanedPatchContactSheetUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-full border border-white/10 px-2.5 py-1 hover:text-white"
                                  >
                                    贴片总览
                                  </a>
                                ) : null}
                              </div>
                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                {sample.result.candidates.map((candidate) => (
                                  <a
                                    key={candidate.id}
                                    href={candidate.patchImageUrl || sample.result?.materialImage.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="overflow-hidden rounded-lg border border-white/10 bg-black/40"
                                  >
                                    {candidate.patchImageUrl ? (
                                      <img
                                        src={candidate.patchImageUrl}
                                        alt={candidate.stateLabel}
                                        className="aspect-square w-full object-contain"
                                      />
                                    ) : (
                                      <div className="flex aspect-square items-center justify-center text-[10px] text-white/30">
                                        无贴片
                                      </div>
                                    )}
                                    <div className="truncate border-t border-white/8 px-2 py-1.5 text-[10px] text-white/58">
                                      {candidate.stateLabel}
                                    </div>
                                  </a>
                                ))}
                              </div>
                              <div className="flex items-center justify-between gap-3 border-t border-white/8 pt-3">
                                <span className="text-[10px] text-white/35">
                                  视觉判定只看人物完整性、分离度和贴片可用性
                                </span>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setCharacterCapacityVerdict(sample.id, "pass")}
                                    className={`rounded-md border px-2.5 py-1 text-[10px] ${
                                      sample.verdict === "pass"
                                        ? "border-emerald-300/35 bg-emerald-300/15 text-emerald-100"
                                        : "border-white/10 text-white/45"
                                    }`}
                                  >
                                    通过
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCharacterCapacityVerdict(sample.id, "fail")}
                                    className={`rounded-md border px-2.5 py-1 text-[10px] ${
                                      sample.verdict === "fail"
                                        ? "border-red-300/35 bg-red-300/15 text-red-100"
                                        : "border-white/10 text-white/45"
                                    }`}
                                  >
                                    失败
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="flex aspect-[2/1] items-center justify-center text-xs text-white/35">
                              {sample.status === "running"
                                ? "正在生成全状态图、空场景，并执行人物矩形裁切与逐贴片清理…"
                                : "等待生成"}
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
