import React from "react";
import { RefreshCcw, Sparkles } from "lucide-react";
import type { StudioCharacterBatchControls } from "./studioTypes";

type PackMode = "smart_pack" | "all_assigned";

// The parent keys this section by mode and eligibility, not array identity.
// Checking a scene only reconciles this panel, never all regions and portraits.
export const StudioBatchSceneSelection = React.memo(function StudioBatchSceneSelection({
  characterBatch, packMode, setPackMode,
}: {
  characterBatch: StudioCharacterBatchControls;
  packMode: PackMode;
  setPackMode: (mode: PackMode) => void;
}) {
  const [checkedSceneIds, setCheckedSceneIds] = React.useState(() => new Set(characterBatch.scenePlans
    .filter(p => !p.alreadyPainted && p.allDesignsConfirmed && (packMode === "all_assigned" || p.isCoreOrPacked))
    .map(p => p.locationId)));
  const toggleSceneId = (locationId: string) => {
    setCheckedSceneIds(prev => {
      const next = new Set(prev);
      if (next.has(locationId)) next.delete(locationId);
      else next.add(locationId);
      return next;
    });
  };

  const selectedPlans = React.useMemo(
    () => characterBatch.scenePlans.filter((p) => checkedSceneIds.has(p.locationId)),
    [characterBatch.scenePlans, checkedSceneIds],
  );
  const estimatedCalls = selectedPlans.reduce((sum, p) => sum + p.estimatedImageCalls, 0);
  const savedCalls = selectedPlans.reduce((sum, p) => sum + p.savedImageCalls, 0);

  return (
    <div
      data-testid="studio-batch-paint-card"
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 600px" }}
      className="mt-5 rounded-lg border border-white/10 bg-[#0b0d11] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="text-xs font-semibold text-white/88">批量 3 人合画入景（省图抠贴片）</h5>
          <p className="mt-0.5 text-[11px] text-white/48">
            已选 {selectedPlans.length} 景 · 预计 {estimatedCalls} 张 max 入景图
            {savedCalls > 0 ? `（3 人合画已省 ${savedCalls} 张）` : ""}
            {characterBatch.roamOnlyDrawnCount > 0 && packMode === "smart_pack"
              ? ` · 其余 ${characterBatch.roamOnlyDrawnCount} 处次要活动地走前景路过立绘（0 图）`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-white/10 bg-[#07080a] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setPackMode("smart_pack")}
              data-testid="studio-pack-mode-smart"
              className={`rounded px-2 py-1 transition ${
                packMode === "smart_pack"
                  ? "bg-border-gold/18 text-border-gold"
                  : "text-white/55 hover:text-white/80"
              }`}
            >
              省图推荐
            </button>
            <button
              type="button"
              onClick={() => setPackMode("all_assigned")}
              data-testid="studio-pack-mode-all"
              className={`rounded px-2 py-1 transition ${
                packMode === "all_assigned"
                  ? "bg-border-gold/18 text-border-gold"
                  : "text-white/55 hover:text-white/80"
              }`}
            >
              全部分配景
            </button>
          </div>
          <button
            type="button"
            disabled={characterBatch.busy || selectedPlans.length === 0}
            onClick={() => characterBatch.onBatchPaintScenes(selectedPlans.map((p) => p.locationId))}
            data-testid="studio-batch-paint-start"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#e8c77a] px-3 text-xs font-semibold text-[#14110b] transition hover:bg-[#f2d58b] disabled:opacity-40"
          >
            {characterBatch.activeTask === "paint" ? (
              <RefreshCcw size={13} className="animate-spin" />
            ) : (
              <Sparkles size={13} />
            )}
            <span>
              {characterBatch.activeTask === "paint"
                ? `批量入景中 ${characterBatch.progress ? `${characterBatch.progress.completed}/${characterBatch.progress.total}` : ""}`
                : `开始批量入景（约 ${estimatedCalls} 张）`}
            </span>
          </button>
        </div>
      </div>

      {characterBatch.unconfirmedCharacterNames.length > 0 && (
        <p className="mt-2 text-[11px] text-amber-200/75">
          待确认人设图：{characterBatch.unconfirmedCharacterNames.join("、")}（点人物卡确认后即可勾选入景）
        </p>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {characterBatch.scenePlans.map((plan) => {
          const checked = checkedSceneIds.has(plan.locationId);
          return (
            <label
              key={plan.locationId}
              data-testid={`studio-batch-scene-${plan.locationId}`}
              className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-xs transition ${
                !plan.allDesignsConfirmed
                  ? "cursor-not-allowed border-white/8 bg-white/[0.02] opacity-50"
                  : checked
                    ? "border-border-gold/55 bg-border-gold/[0.08]"
                    : "border-white/10 bg-[#11141a] hover:border-white/25"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={!plan.allDesignsConfirmed || characterBatch.busy}
                onChange={() => toggleSceneId(plan.locationId)}
                className="mt-0.5 accent-[#e8c77a]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate font-medium text-white/90">{plan.sceneName}</span>
                  <span className="shrink-0 text-[10px] text-white/45">{plan.regionName}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {plan.characters.map((ch) => (
                    <span
                      key={ch.characterId}
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        ch.isPrimary
                          ? "bg-border-gold/18 text-border-gold"
                          : "bg-white/[0.06] text-white/75"
                      }`}
                    >
                      {ch.characterName}
                      {ch.isPrimary ? "·常驻" : ""}
                    </span>
                  ))}
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-[10px] text-white/45">
                  {plan.alreadyPainted ? (
                    <span className="text-emerald-300/85">已入景</span>
                  ) : (
                    <span>
                      {plan.estimatedImageCalls} 张图
                      {plan.savedImageCalls > 0 ? ` · 省 ${plan.savedImageCalls} 张` : ""}
                    </span>
                  )}
                  {!plan.isCoreOrPacked && !plan.alreadyPainted && (
                    <span>可走前景路过</span>
                  )}
                </div>
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
});
