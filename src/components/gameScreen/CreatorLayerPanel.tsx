import { normalizeWorldCharacterStateLabel, getWorldCharacterHotspotHiddenReason } from "../../lib/worldCharacters";
import { getHotspotLayerKind, type SceneLayerKind, getHotspotDisplayLabel, sceneLayerLabels } from "./hotspots";
import { Layers, EyeOff, Eye } from "lucide-react";
import { type Dispatch, type SetStateAction } from "react";
import { type normalizeStatusPanel } from "../../lib/statusPanel";
import {
  type SceneHotspot,
  type SceneImageVariant,
  type StatusPanelItem,
  type WorldCharacterState,
} from "../../types/game";

type Props = {
  statusPanel: ReturnType<typeof normalizeStatusPanel>;
  visibleStatusItems: StatusPanelItem[];
  isCreatorMode: boolean;
  creatorCharacterPatchesVisible: boolean;
  setCreatorCharacterPatchesVisible: Dispatch<SetStateAction<boolean>>;
  creatorPreviewPatchId: string | null;
  setCreatorPreviewPatchId: Dispatch<SetStateAction<string | null>>;
  activeSceneImageVersion?: SceneImageVariant;
  hotspotsById: Map<string, SceneHotspot>;
  characterVisibilityContext: { currentSceneId: string; currentLocationKey: string; worldCharacters: Record<string, WorldCharacterState> };
  layerSummary: {
    playerVisibleHotspots: number;
    activeVisualPatchCount: number;
    layerCounts: Record<SceneLayerKind, number>;
    inactiveVisualStateCount: number;
    inactiveLinkedDialogueCount: number;
    archivedPackageCount: number;
    sceneWorldCharacters: WorldCharacterState[];
    worldCharacterCount: number;
    hiddenStatusItems: StatusPanelItem[];
    hiddenHotspots: SceneHotspot[];
    latestPackage: {
      id: string; source: string; visibleStates: number; visualStates: number; dialogueHotspots: number;
      materialImageUrl?: string; cleanBackgroundImageUrl?: string; visualStateHotspots: SceneHotspot[];
    } | null;
  };
};

export function CreatorLayerPanel({
  statusPanel, visibleStatusItems, isCreatorMode, creatorCharacterPatchesVisible,
  setCreatorCharacterPatchesVisible, creatorPreviewPatchId, setCreatorPreviewPatchId,
  activeSceneImageVersion, hotspotsById, characterVisibilityContext, layerSummary,
}: Props) {
  if (!isCreatorMode) return null;
  const rows = [
    {
      label: "玩家交互",
      value: layerSummary.playerVisibleHotspots,
      detail: "玩家模式可见",
    },
    {
      label: "视觉贴片",
      value: `${layerSummary.activeVisualPatchCount}/${layerSummary.layerCounts.visual_state}`,
      detail: "显示中 / 总数",
    },
    {
      label: "隐藏候选",
      value:
        layerSummary.inactiveVisualStateCount +
        layerSummary.inactiveLinkedDialogueCount +
        layerSummary.layerCounts.system_hidden,
      detail: "后台调度或未显示",
    },
    {
      label: "状态栏",
      value: `${visibleStatusItems.length}/${statusPanel.items.length}`,
      detail: "玩家可见 / 总数",
    },
  ];

  return (
    <div className="w-[min(420px,calc(100vw-2rem))] rounded-lg border border-cyan-100/18 bg-[#071016]/72 p-3 text-left shadow-[0_18px_42px_rgba(0,0,0,0.42)] backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between gap-3 border-b border-white/10 pb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.18em] text-cyan-100/76">
            <Layers className="h-3.5 w-3.5" />
            创作者分层
          </div>
          <div className="mt-0.5 truncate text-[10px] text-white/38">
            玩家看到玩法；创作者看到后台结构
          </div>
        </div>
        {layerSummary.archivedPackageCount > 0 && (
          <div className="shrink-0 rounded-full border border-white/10 bg-black/22 px-2 py-0.5 text-[10px] text-white/42">
            旧包 {layerSummary.archivedPackageCount}
            </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {rows.map((row) => (
          <div
            key={row.label}
            className="rounded-lg border border-white/8 bg-white/[0.035] px-2.5 py-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-white/46">{row.label}</span>
              <span className="font-mono text-[12px] font-semibold text-cyan-50/88">
                {row.value}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[9px] text-white/28">{row.detail}</div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => {
          if (creatorPreviewPatchId) {
            setCreatorPreviewPatchId(null);
            setCreatorCharacterPatchesVisible(false);
            return;
          }
          setCreatorCharacterPatchesVisible((visible) => !visible);
        }}
        data-testid="creator-character-patch-toggle"
        className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-100/14 bg-cyan-950/18 px-3 py-2 text-[10px] font-semibold text-cyan-50/78 transition hover:bg-cyan-900/24"
      >
        {creatorCharacterPatchesVisible ? (
          <EyeOff className="h-3.5 w-3.5" />
        ) : (
          <Eye className="h-3.5 w-3.5" />
        )}
        {creatorCharacterPatchesVisible ? "隐藏人物贴片" : "显示人物贴片"}
      </button>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {(Object.keys(sceneLayerLabels) as SceneLayerKind[]).map((kind) => (
          <span
            key={kind}
            className="rounded-full border border-white/8 bg-black/24 px-2 py-0.5 text-[9px] text-white/42"
          >
            {sceneLayerLabels[kind]} {layerSummary.layerCounts[kind]}
          </span>
        ))}
      </div>

      {activeSceneImageVersion?.prompt && (
        <details
          data-testid="creator-current-scene-image-prompt"
          className="mt-2 rounded-lg border border-white/8 bg-black/20 px-2.5 py-2"
        >
          <summary className="cursor-pointer text-[10px] font-semibold text-cyan-50/68">
            当前全景实际提示词
          </summary>
          <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words text-[9px] leading-relaxed text-white/48">
            {activeSceneImageVersion.prompt}
          </pre>
        </details>
      )}

      <div className="mt-2 rounded-lg border border-emerald-100/14 bg-emerald-950/12 px-2.5 py-2">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold tracking-[0.14em] text-emerald-100/68">
            角色动态
          </span>
          <span className="rounded-full border border-white/10 bg-black/24 px-2 py-0.5 text-[9px] text-white/42">
            本场景 {layerSummary.sceneWorldCharacters.length} / 全局 {layerSummary.worldCharacterCount}
          </span>
        </div>
        {layerSummary.sceneWorldCharacters.length > 0 ? (
          <div className="space-y-1">
            {layerSummary.sceneWorldCharacters.slice(0, 4).map((character) => (
              <div
                key={character.id}
                className="flex items-center justify-between gap-2 rounded-md border border-white/8 bg-black/18 px-2 py-1"
              >
                <span className="min-w-0 truncate text-[10px] text-emerald-50/72">
                  {character.name}
                </span>
                <span className="max-w-[170px] truncate text-right text-[9px] text-white/42">
                  {normalizeWorldCharacterStateLabel(
                    character.currentStateLabel,
                    character.name,
                    "未指定动作",
                  )}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[10px] text-white/34">
            当前场景没有登记为在场的角色。
          </div>
        )}
      </div>

      {layerSummary.latestPackage && (
        <div className="mt-2 rounded-lg border border-fuchsia-100/14 bg-fuchsia-950/14 px-2.5 py-2">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold tracking-[0.14em] text-fuchsia-100/68">
              场景人物分层
            </span>
            <span className="rounded-full border border-white/10 bg-black/26 px-2 py-0.5 text-[9px] text-white/44">
              {layerSummary.latestPackage.source || "未知来源"}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[10px]">
            <div className="rounded-md border border-white/8 bg-black/20 px-2 py-1">
              <div className="text-white/32">视觉状态</div>
              <div className="font-mono text-fuchsia-50/84">
                {layerSummary.latestPackage.visibleStates}/{layerSummary.latestPackage.visualStates}
              </div>
            </div>
            <div className="rounded-md border border-white/8 bg-black/20 px-2 py-1">
              <div className="text-white/32">互动点</div>
              <div className="font-mono text-fuchsia-50/84">
                {layerSummary.latestPackage.dialogueHotspots}
              </div>
            </div>
            <div className="rounded-md border border-white/8 bg-black/20 px-2 py-1">
              <div className="text-white/32">素材</div>
              <div className="font-mono text-fuchsia-50/84">
                {layerSummary.latestPackage.materialImageUrl ? "有" : "无"} /{" "}
                {layerSummary.latestPackage.cleanBackgroundImageUrl ? "净图" : "无净图"}
              </div>
            </div>
          </div>
          <div className="mt-1 truncate font-mono text-[9px] text-white/28">
            {layerSummary.latestPackage.id}
          </div>
          <div className="mt-2 space-y-1 border-t border-white/8 pt-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-fuchsia-50/62">逐张预览</span>
              {creatorPreviewPatchId && (
                <button
                  type="button"
                  onClick={() => {
                    setCreatorPreviewPatchId(null);
                    setCreatorCharacterPatchesVisible(true);
                  }}
                  className="text-[9px] text-cyan-100/62 transition hover:text-cyan-50"
                >
                  恢复作息显示
                </button>
              )}
            </div>
            {layerSummary.latestPackage.visualStateHotspots.map((hotspot) => {
              const isPreviewing = creatorPreviewPatchId === hotspot.id;
              return (
                <button
                  key={hotspot.id}
                  type="button"
                  aria-pressed={isPreviewing}
                  data-testid={`creator-preview-patch-${hotspot.id}`}
                  onClick={() => {
                    setCreatorPreviewPatchId(isPreviewing ? null : hotspot.id);
                    setCreatorCharacterPatchesVisible(true);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left transition ${
                    isPreviewing
                      ? "border-cyan-100/32 bg-cyan-400/12 text-cyan-50"
                      : "border-white/8 bg-black/18 text-white/58 hover:border-white/16 hover:text-white/78"
                  }`}
                >
                  <span className="min-w-0 truncate text-[10px]">
                    {getHotspotDisplayLabel(hotspot)}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[9px]">
                    {isPreviewing ? <Eye className="h-3 w-3" /> : null}
                    {isPreviewing ? "预览中" : "单独预览"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(layerSummary.hiddenStatusItems.length > 0 || layerSummary.hiddenHotspots.length > 0) && (
        <div className="mt-2 space-y-1.5 rounded-lg border border-white/8 bg-black/20 px-2.5 py-2">
          {layerSummary.hiddenStatusItems.length > 0 && (
            <div className="text-[10px] leading-relaxed text-white/42">
              状态栏隐藏项：
              {layerSummary.hiddenStatusItems.map((item) => item.label).join("、")}
            </div>
          )}
          {layerSummary.hiddenHotspots.length > 0 && (
            <div className="text-[10px] leading-relaxed text-white/42">
              后台项：
              {layerSummary.hiddenHotspots
                .map((hotspot) => {
                  const reason = getWorldCharacterHotspotHiddenReason({
                    hotspot,
                    ...characterVisibilityContext,
                    hotspotsById,
                  });
                  return `${sceneLayerLabels[getHotspotLayerKind(hotspot)]}/${getHotspotDisplayLabel(hotspot)}${
                    reason ? `（${reason}）` : ""
                  }`;
                })
                .join("、")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
