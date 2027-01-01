import React from "react";
import { CreatorStart } from "./CreatorStart";
import { CreatorWorldDesignTargetSelect } from "./CreatorWorldDesignTargetSelect";
import type { CreatorWorldDesignTarget } from "../../../shared/creatorWorldDesignTarget";
import { describeWorldRegionCount, estimateCreatorWorldScale } from "../../lib/creativeWorldSize";
import {
  ArrowUpRight, Check, ChevronRight, CircleAlert, CircleDashed, Eye, Gamepad2, ImageIcon, Link2, LoaderCircle,
  Map, MapPin, Palette, Pause, Pencil, Play, SlidersHorizontal, Sparkles, Users, X,
} from "lucide-react";

export type CreatorWorkspaceView = "world" | "scenes" | "characters" | "interaction";

export type CreatorWorkspaceScene = {
  id: string;
  name: string;
  regionId?: string;
  regionName: string;
  imageUrl?: string;
  ready: boolean;
  outdated?: boolean;
  hasInteraction?: boolean;
  // People painted into this scene whose design or scene image changed since
  // they were drawn (RULES.md P13). Shown as "人物待更新".
  staleCharacters?: Array<{ id?: string; name: string; reason: string }>;
  connections: string[];
};

export type CreatorWorkspaceRegion = {
  id: string;
  name: string;
  mapReady: boolean;
  // Parent verifies that the depth asset matches the current map image.
  depthReady: boolean;
};

export type CreatorWorkspaceProps = {
  reviewFlow?: {
    content: React.ReactNode;
    textReady: boolean;
    /** RULES G19: at least one region can already be drawn, even if the whole world is not finished. */
    regionImagesReady?: boolean;
    styleExamplesRequired: boolean;
    baseImagesReady: boolean;
    referencesConfirmed: boolean;
    onGenerateBase: () => void;
  };
  view: CreatorWorkspaceView;
  onViewChange: (view: CreatorWorkspaceView) => void;
  title: string;
  wish: string;
  onWishChange: (text: string) => void;
  regionCountTarget: string;
  onRegionCountTargetChange: (text: string) => void;
  regionCountTargetError?: string;
  characterCountTarget?: string;
  onCharacterCountTargetChange?: (text: string) => void;
  onScalePreset?: (regions: number, people: number) => void;
  characterCountTargetError?: string;
  busy: boolean;
  hasPlan: boolean;
  playable: boolean;
  planLabel: string;
  planDisabled?: boolean;
  designTarget?: CreatorWorldDesignTarget;
  completedDesignTargets?: readonly CreatorWorldDesignTarget[];
  onDesignTargetChange?: (target: CreatorWorldDesignTarget) => void;
  buildLabel: string;
  buildDisabled?: boolean;
  status: string;
  error?: string;
  onPlan: () => void;
  onRegenerateStage?: (target: CreatorWorldDesignTarget) => void;
  connectionReview?: {
    beforeCount: number;
    afterCount: number;
    added: string[];
    removed: string[];
    affectedCount: number;
    onApply: () => void;
    onCancel: () => void;
  };
  onCancelPlan?: () => void;
  onBuild: () => void;
  onDetails: () => void;
  onManualEdit?: () => void;
  onStyles: () => void;
  onEnter: () => void;
  onPause?: () => void;
  pauseLabel?: string;
  map: React.ReactNode;
  scenes: CreatorWorkspaceScene[];
  regions?: CreatorWorkspaceRegion[];
  imageProduction?: {
    selectedRegionIds: ReadonlySet<string>;
    onSelectionChange: (ids: Set<string>) => void;
    briefCount: number;
    generating: boolean;
    canGenerate: boolean;
    /** RULES G19: regions whose own scenes are already written; others stay unticked until they are. */
    readyRegionIds?: ReadonlySet<string>;
    generateLabel: string;
    generateHint?: string;
    onGenerate: () => void;
  };
  characters: Array<{
    id: string;
    name: string;
    role?: string;
    imageUrl?: string;
    locationNames: string[];
    ready: boolean;
    dossierReady?: boolean;
    editable?: boolean;
    confirmed?: boolean;
    variantCount?: number;
    variantTarget?: number;
    animationCount?: number;
    references?: Array<{ id: string; imageUrl: string }>;
    selectedReferenceId?: string;
  }>;
  characterProduction?: {
    canPlan: boolean;
    selectedIds: ReadonlySet<string>;
    onSelectionChange: (ids: Set<string>) => void;
    onDesign: () => void;
    onPortraits: () => void;
    onConfirm: (id: string, referenceId: string) => void;
    onOptions: () => void;
  };
  interactionProduction?: {
    locations: Array<{ id: string; name: string; regionName: string; ready: boolean }>;
    selectedIds: ReadonlySet<string>;
    onSelectionChange: (ids: Set<string>) => void;
    onGenerate: () => void;
  };
  onGenerateCharacters?: () => void;
  /** Redraw only this person in this scene; everyone else keeps their picture (RULES.md P14). */
  onRedrawCharacter?: (locationId: string, characterId: string, characterName: string) => void;
  onScenePreview: (id: string) => void;
  onSceneEdit: (id: string) => void;
  onCharacterEdit: (id: string) => void;
  onImagePreview?: (image: string, title: string) => void;
  onFocus?: (selection: {
    focusedRegionId?: string;
    focusedLocationId?: string;
    selectedCharacterId?: string;
  }) => void;
};

const legacyTabs = [
  { id: "world", label: "世界", Icon: Map },
  { id: "scenes", label: "场景", Icon: ImageIcon },
  { id: "characters", label: "人物", Icon: Users },
  { id: "interaction", label: "互动", Icon: Gamepad2 },
] as const;

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-300";
const iconButton = `inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-neutral-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 ${focus}`;
const command = `inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${focus}`;
const headerCommand = `inline-flex min-h-9 min-w-0 max-w-full items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium leading-4 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${focus}`;
const select = `h-11 min-w-0 max-w-full rounded-md border border-white/15 bg-[#191b1c] px-2 text-sm text-neutral-200 ${focus}`;
const emptyRegions: CreatorWorkspaceRegion[] = [];

function hasSceneImage(scene: CreatorWorkspaceScene) {
  return Boolean(scene.imageUrl?.trim()) && !scene.outdated;
}

function SceneImageStatus({ scene }: { scene: CreatorWorkspaceScene }) {
  if (scene.outdated && scene.imageUrl?.trim()) return <Readiness ready={false} label="画面待更新" />;
  return <Readiness ready={hasSceneImage(scene)} label={hasSceneImage(scene) ? "已有空景" : "待制作"} />;
}

function Thumbnail({ src, name, portrait = false }: {
  src?: string;
  name: string;
  portrait?: boolean;
}) {
  const [failedSrc, setFailedSrc] = React.useState<string>();
  const visible = Boolean(src && src !== failedSrc);
  return (
    <span className={`relative block w-full overflow-hidden bg-[#191b1c] ${portrait ? "aspect-[4/5]" : "aspect-video"}`}>
      {visible ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailedSrc(src)}
          className="absolute inset-0 h-full w-full object-contain"
        />
      ) : (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-2 text-xs text-neutral-400">
          <ImageIcon aria-hidden="true" className="h-6 w-6 text-neutral-500" />
          <span>{src ? "图片加载失败" : "暂无图片"}</span>
        </span>
      )}
    </span>
  );
}

function Readiness({ ready, label }: { ready: boolean; label?: string }) {
  const Icon = ready ? Check : CircleDashed;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-xs ${ready ? "text-emerald-300" : "text-neutral-400"}`}>
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {label || (ready ? "已就绪" : "未就绪")}
    </span>
  );
}

export function CreatorWorkspace({
  view: requestedView, onViewChange, title, wish, onWishChange, regionCountTarget, onRegionCountTargetChange,
  regionCountTargetError, characterCountTarget = "", onCharacterCountTargetChange, onScalePreset,
  characterCountTargetError, busy, hasPlan, playable,
  planLabel, planDisabled = false, designTarget, completedDesignTargets, onDesignTargetChange,
  buildLabel, buildDisabled = false, status, error, onPlan, onRegenerateStage, connectionReview, onCancelPlan, onBuild, onDetails, onManualEdit, onStyles,
  onEnter, onPause, pauseLabel = "本阶段后暂停", map, scenes, regions = emptyRegions, imageProduction,
  characters, characterProduction, interactionProduction, onGenerateCharacters, onRedrawCharacter, onScenePreview, onSceneEdit, onCharacterEdit, onImagePreview, onFocus, reviewFlow,
}: CreatorWorkspaceProps) {
  const id = React.useId();
  const [reviewStage, setReviewStage] = React.useState<"plan" | "images" | "finish">("plan");
  const tabs = !reviewFlow ? legacyTabs : reviewStage === "plan" ? [] : reviewStage === "images" ? [
    { id: "scenes" as const, label: "场景图片", Icon: ImageIcon },
    { id: "characters" as const, label: "人物人设", Icon: Users },
    { id: "world" as const, label: "区域地图", Icon: Map },
  ] : [
    { id: "characters" as const, label: "差分与动态", Icon: Users },
    { id: "interaction" as const, label: "人物入景", Icon: Gamepad2 },
  ];
  const view = reviewFlow && reviewStage === "plan" ? "world"
    : tabs.some(tab => tab.id === requestedView) ? requestedView : tabs[0]?.id || "world";
  // RULES G19: one place at a time. Image production opens for the regions that
  // are already written, not only once the whole world is finished.
  const productionAllowed = !reviewFlow || reviewFlow.textReady || Boolean(reviewFlow.regionImagesReady);
  const finishAllowed = !reviewFlow || reviewFlow.textReady && reviewFlow.baseImagesReady && reviewFlow.referencesConfirmed;
  const contentPanel = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { contentPanel.current?.scrollTo({ top: 0 }); }, [view, reviewStage]);
  const [region, setRegion] = React.useState<string | null>(null);
  const [expandedRegions, setExpandedRegions] = React.useState(() => new globalThis.Map<string, boolean>());
  const [sceneFilter, setSceneFilter] = React.useState("all");
  const [connectionSceneId, setConnectionSceneId] = React.useState<string | null>(null);
  const [focusedSceneId, setFocusedSceneId] = React.useState<string | null>(null);
  const pendingSceneFocus = React.useRef<string | null>(null);
  const [characterId, setCharacterId] = React.useState<string | null>(null);
  const [confirmRebuild, setConfirmRebuild] = React.useState<CreatorWorldDesignTarget | null>(null);
  const [statusExpanded, setStatusExpanded] = React.useState(false);
  const statusText = React.useRef<HTMLSpanElement | null>(null);
  const [errorExpanded, setErrorExpanded] = React.useState(false);
  const errorText = React.useRef<HTMLSpanElement | null>(null);
  React.useEffect(() => { setErrorExpanded(false); }, [error]);
  const regionGroups = React.useMemo(() => {
    const groups = new globalThis.Map<string, {
      id: string;
      name: string;
      scenes: CreatorWorkspaceScene[];
      imageCount: number;
    }>();
    for (const item of regions) {
      if (item.id && !groups.has(item.id)) {
        groups.set(item.id, { id: item.id, name: item.name || "未命名区域", scenes: [], imageCount: 0 });
      }
    }
    for (const scene of scenes) {
      const key = scene.regionId || "";
      let group = groups.get(key);
      if (!group) {
        group = { id: key, name: key ? scene.regionName || "未命名区域" : "未分配", scenes: [], imageCount: 0 };
        groups.set(key, group);
      }
      group.scenes.push(scene);
      if (hasSceneImage(scene)) group.imageCount++;
    }
    const unassigned = groups.get("");
    groups.delete("");
    return [...groups.values(), ...(unassigned ? [unassigned] : [])];
  }, [scenes, regions]);
  const activeRegion = region !== null && regionGroups.some((group) => group.id === region) ? region : null;
  const sceneImageCount = regionGroups.reduce((count, group) => count + group.imageCount, 0);
  const populatedRegionIds = new Set(regionGroups.filter((group) => group.scenes.length > 0).map((group) => group.id));
  const populatedRegionCount = regions.filter((item) => populatedRegionIds.has(item.id)).length;
  const mapCount = regions.filter((item) => item.mapReady === true).length;
  const depthCount = regions.filter((item) => item.mapReady === true && item.depthReady === true).length;
  const selectedCharacter = characters.find((character) => character.id === characterId);
  const matchesSceneFilter = (scene: CreatorWorkspaceScene) => sceneFilter === "all"
    || (sceneFilter === "image" ? hasSceneImage(scene) : !hasSceneImage(scene));
  const visibleGroups = regionGroups.filter((group) => activeRegion === null || group.id === activeRegion)
    .map((group) => ({ ...group, visibleScenes: group.scenes.filter(matchesSceneFilter) }))
    .filter((group) => sceneFilter === "all" || group.visibleScenes.length > 0)
    .sort((a, b) => Number(b.visibleScenes.length > 0) - Number(a.visibleScenes.length > 0));
  const visibleScenes = view === "interaction" ? scenes.filter((scene) => scene.hasInteraction)
    : visibleGroups.flatMap((group) => group.visibleScenes);
  const sceneById = new globalThis.Map(scenes.map((scene) => [scene.id, scene]));
  const productionGroups = regionGroups.filter(group => group.id && group.scenes.length > 0);
  const selectedProductionGroups = productionGroups.filter(group => imageProduction?.selectedRegionIds.has(group.id));
  const selectedProductionSceneCount = selectedProductionGroups.reduce((total, group) => total + group.scenes.length, 0);
  const selectedPeople = characters.filter(person => characterProduction?.selectedIds.has(person.id));
  const regionCountHint = (() => {
    const value = regionCountTarget.trim();
    if (!value) return "留空后由 AI 按世界范围规划，不是制作上限";
    if (!/^\d+$/.test(value)) return "请输入整数，或留空自动规划";
    return describeWorldRegionCount(Number(value));
  })();
  const scaleEstimate = /^\d+$/.test(regionCountTarget) && Number(regionCountTarget) >= 1
    && Number(regionCountTarget) <= 99 ? estimateCreatorWorldScale(Number(regionCountTarget)) : null;
  const scaleInputs = (
    <section aria-label="世界规模" className="mt-5 border-t border-white/10 pt-5">
      <div className="grid grid-cols-2 gap-4">
        <label className="flex min-w-0 flex-col gap-2 text-sm text-neutral-300">
          区域数量
          <input aria-label="区域数量" type="number" min={1} max={99} step={1} inputMode="numeric"
            value={regionCountTarget} onChange={event => onRegionCountTargetChange(event.target.value)}
            disabled={busy} aria-invalid={Boolean(regionCountTargetError)} placeholder="1–99"
            className={`${select} w-full`} />
        </label>
        <label className="flex min-w-0 flex-col gap-2 text-sm text-neutral-300">
          人物数量
          <input aria-label="人物数量" type="number" min={1} max={99} step={1} inputMode="numeric"
            value={characterCountTarget} onChange={event => onCharacterCountTargetChange?.(event.target.value)}
            disabled={busy} aria-invalid={Boolean(characterCountTargetError)}
            placeholder={scaleEstimate ? `建议 ${scaleEstimate.characterCount}` : "1–99"}
            className={`${select} w-full`} />
        </label>
      </div>
      {(regionCountTargetError || characterCountTargetError) && <p role="alert" className="mt-2 text-sm text-rose-300">
        {regionCountTargetError || characterCountTargetError}
      </p>}
      <p className="mt-3 text-sm leading-6 text-neutral-300">
        {scaleEstimate
          ? `预计约 ${scaleEstimate.sceneMin}–${scaleEstimate.sceneMax} 个场景 · 建议 ${scaleEstimate.characterCount} 位人物`
          : "小型 5 区 / 10 人 · 中型 12 区 / 24 人 · 大型 20 区 / 40 人"}
      </p>
      <p className="mt-1 text-xs leading-5 text-neutral-500">人物与场景建议约 1∶3；场景数为估算，按区域内容浮动。</p>
    </section>
  );
  React.useEffect(() => {
    const target = pendingSceneFocus.current;
    if (view !== "scenes" || !target) return;
    pendingSceneFocus.current = null;
    const element = document.getElementById(`${id}-scene-${encodeURIComponent(target)}`);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest" });
  });
  const focusScene = (target: CreatorWorkspaceScene) => {
    onFocus?.({ focusedLocationId: target.id, focusedRegionId: target.regionId });
    pendingSceneFocus.current = target.id;
    setSceneFilter("all");
    if (activeRegion !== null) setRegion(target.regionId || "");
    setExpandedRegions(current => new globalThis.Map(current).set(target.regionId || "", true));
    setConnectionSceneId(target.id);
    setFocusedSceneId(target.id);
  };
  const sceneCards = (items: CreatorWorkspaceScene[]) => (
    <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((scene) => (
        <article
          key={scene.id} id={`${id}-scene-${encodeURIComponent(scene.id)}`} tabIndex={-1}
          data-testid={`creator-result-scene-${scene.id}`} data-has-image={hasSceneImage(scene)}
          className={`min-w-0 overflow-hidden rounded-md border bg-[#151718] ${focus} ${view === "scenes" && focusedSceneId === scene.id ? "border-sky-300/70" : "border-white/10"}`}
        >
          <button
            type="button" onClick={() => {
              onFocus?.({ focusedLocationId: scene.id, focusedRegionId: scene.regionId });
              onScenePreview(scene.id);
            }}
            disabled={busy || !scene.imageUrl?.trim()} aria-label={`预览场景：${scene.name}`}
            className={`block w-full min-w-0 text-left enabled:hover:bg-white/5 disabled:cursor-default ${focus}`}
          >
            {scene.imageUrl?.trim() && <Thumbnail src={scene.imageUrl} name={scene.name} />}
            <span className="block px-3 pt-3">
              {view === "interaction" && <span className="block truncate text-xs text-neutral-400" title={scene.regionName}>{scene.regionName || "未分配"}</span>}
              <span className="block min-h-6 truncate text-sm font-medium" title={scene.name}>{scene.name}</span>
            </span>
          </button>
          <div className="flex min-h-12 min-w-0 flex-wrap items-center justify-between gap-x-2 px-3 pb-1">
            {view === "interaction" ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-sky-300"><Eye aria-hidden="true" className="h-3.5 w-3.5" />预览</span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onFocus?.({ focusedLocationId: scene.id, focusedRegionId: scene.regionId });
                  setFocusedSceneId(scene.id);
                  setConnectionSceneId(current => current === scene.id ? null : scene.id);
                }}
                disabled={!scene.connections.length}
                aria-label={`查看连接：${scene.name}`}
                aria-expanded={connectionSceneId === scene.id}
                aria-controls={`${id}-connections-${encodeURIComponent(scene.id)}`}
                className={`inline-flex min-h-11 min-w-0 items-center gap-1 text-xs text-neutral-400 enabled:hover:text-sky-200 disabled:cursor-default ${focus}`}
                title={scene.connections.length ? `连接：${scene.connections.map((target) => sceneById.get(target)?.name || "地点不可用").join("、")}` : "暂无连接"}
              >
                <Link2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{scene.connections.length} 条连接</span>
                {scene.connections.length > 0 && <ChevronRight aria-hidden="true" className={`h-3 w-3 shrink-0 ${connectionSceneId === scene.id ? "rotate-90" : ""}`} />}
              </button>
            )}
            <div className="flex shrink-0 items-center gap-1">
              {view === "interaction"
                ? scene.staleCharacters?.length
                  ? <Readiness ready={false} label={`人物待更新 ${scene.staleCharacters.length}`} />
                  : <Readiness ready={scene.ready} label={scene.ready ? "贴片就绪" : "部分贴片"} />
                : <SceneImageStatus scene={scene} />}
              {view === "scenes" && (
                <button
                  type="button" disabled={busy} onClick={() => {
                    onFocus?.({ focusedLocationId: scene.id, focusedRegionId: scene.regionId });
                    onSceneEdit(scene.id);
                  }}
                  aria-label={`编辑场景：${scene.name}`} title="编辑场景" className={iconButton}
                >
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          {view === "interaction" && scene.staleCharacters?.length ? (
            <ul aria-label={`${scene.name}待更新的人物`} className="border-t border-amber-300/15 bg-amber-300/[0.04] px-3 py-1.5">
              {scene.staleCharacters.map((person) => (
                <li key={person.id || person.name} className="flex min-h-10 items-center justify-between gap-2 text-xs">
                  <span className="min-w-0">
                    <span className="text-neutral-100">{person.name}</span>
                    <span className="ml-1.5 text-amber-200/80">{person.reason}</span>
                  </span>
                  {onRedrawCharacter && person.id && (
                    <button
                      type="button" disabled={busy}
                      onClick={() => onRedrawCharacter(scene.id, person.id!, person.name)}
                      aria-label={`只重画${person.name}在${scene.name}中的画面`}
                      title="只重画这个人，同场景其他人物保持原样"
                      className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded border border-amber-300/30 px-2 text-amber-100 transition-colors enabled:hover:border-amber-200/60 enabled:hover:bg-amber-300/10 disabled:opacity-45 ${focus}`}
                    >
                      <Sparkles aria-hidden="true" className="h-3 w-3" />只重画此人
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {view === "scenes" && (
            <ul
              id={`${id}-connections-${encodeURIComponent(scene.id)}`}
              aria-label={`${scene.name}的连接`}
              hidden={connectionSceneId !== scene.id}
              className="border-t border-white/10 px-3 py-1"
            >
              {scene.connections.map(targetId => {
                const target = sceneById.get(targetId);
                return (
                  <li key={targetId}>
                    <button
                      type="button" disabled={!target} onClick={() => target && focusScene(target)}
                      aria-label={target ? `定位场景：${target.name}` : "地点不可用"}
                      className={`flex min-h-11 w-full min-w-0 items-center gap-2 text-left text-xs text-sky-200 enabled:hover:text-sky-100 disabled:text-rose-300 ${focus}`}
                    >
                      <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                        {target?.name || "地点不可用"}
                        {target && target.regionId !== scene.regionId && (
                          <span className="mt-0.5 block text-neutral-400">{target.regionName || "未分配"}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
  const wishInput = (
    <textarea
      id={`${id}-wish`} aria-label="世界想法" value={wish}
      onChange={(event) => onWishChange(event.target.value)} disabled={busy}
      rows={3} placeholder="用一句话描述你的世界"
      className={`block h-28 w-full resize-none rounded-md border border-white/20 bg-[#191b1c] px-3 py-3 text-sm leading-6 text-neutral-100 placeholder:text-neutral-500 disabled:opacity-50 ${focus}`}
    />
  );

  return (
    <section
      data-testid="creator-result-workspace"
      aria-labelledby={`${id}-title`}
      className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-[#101112] text-neutral-100 [letter-spacing:0]"
    >
      {reviewFlow ? <header className="shrink-0 border-b border-white/10 px-3 py-1 sm:px-5">
        <h2 id={`${id}-title`} className="sr-only">{title || "未命名世界"}</h2>
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            <span className="sr-only" role={error ? "alert" : "status"} aria-live="polite">
              {error ? "生成未完成，请查看任务详情" : busy ? "正在生成" : ""}
            </span>
            {(status || error || busy) && <details key={error || "task"} data-testid="creator-task-details">
              <summary className={`flex min-h-9 cursor-pointer list-none items-center gap-2 text-xs focus-visible:outline-sky-300 [&::-webkit-details-marker]:hidden ${error ? "text-amber-200" : "text-neutral-400"}`}>
                {error ? <CircleAlert size={14} aria-hidden="true" className="shrink-0" />
                  : busy ? <LoaderCircle size={14} aria-hidden="true" className="shrink-0 animate-spin motion-reduce:animate-none" />
                    : <ChevronRight size={14} aria-hidden="true" className="shrink-0" />}
                {error ? /同场锁定核心最多|这是安排冲突/.test(error) ? "人物安排冲突，生成未完成" : "生成未完成"
                  : busy ? "正在生成" : "生成记录"}
                <span className="text-neutral-500">详情</span>
              </summary>
              <div className="mb-2 max-h-48 overflow-y-auto border-l border-white/15 pl-3 text-xs leading-6">
                {status && <p className="whitespace-pre-wrap break-words text-neutral-400 [overflow-wrap:anywhere]">{status}</p>}
                {error && <p className="mt-2 whitespace-pre-wrap break-words text-amber-200/90 [overflow-wrap:anywhere]">{error}</p>}
              </div>
            </details>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {busy && onPause && <button type="button" onClick={onPause} aria-label={pauseLabel} title={pauseLabel} className={iconButton}>
              <Pause aria-hidden="true" className="h-4 w-4" />
            </button>}
            {busy && onCancelPlan && <button type="button" onClick={onCancelPlan} aria-label="停止本次等待" title="停止本次等待，保留已收到的资料" className={iconButton}>
              <X aria-hidden="true" className="h-4 w-4" />
            </button>}
            <button type="button" onClick={onDetails} disabled={busy} data-testid="creator-detail-editor"
              aria-label="详细编辑" title="详细编辑" className={iconButton}>
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
            </button>
            <button type="button" onClick={onStyles} disabled={busy} aria-label="画风" title="画风" className={iconButton}>
              <Palette aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header> : <header className="shrink-0 border-b border-white/10 px-3 py-2 sm:px-5">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h2 id={`${id}-title`} title={title || "未命名世界"} className="min-w-0 truncate text-sm font-medium leading-6">
            {title || "未命名世界"}
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            {busy && onPause && (
              <button
                type="button" onClick={onPause}
                aria-label={pauseLabel} title={pauseLabel} className={`${iconButton} text-amber-200`}
              >
                <Pause aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
            <button
              type="button" onClick={onDetails} disabled={busy}
              data-testid="creator-detail-editor"
              aria-label="详细编辑" title="详细编辑" className={iconButton}
            >
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
            </button>
            <button
              type="button" onClick={onStyles} disabled={busy}
              aria-label="画风" title="画风" className={`${iconButton} text-amber-200`}
            >
              <Palette aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>
          {busy && onCancelPlan && <button type="button" onClick={onCancelPlan}
            aria-label="停止本次等待" title="停止本次等待，保留已收到的资料"
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-neutral-300 hover:bg-white/10 ${focus}`}>
            <X aria-hidden="true" className="h-4 w-4" />
          </button>}
          {playable && (
            <button
              type="button" onClick={onEnter} disabled={busy}
              className={`${headerCommand} border-sky-300/30 bg-sky-300 text-neutral-950 enabled:hover:bg-sky-200 sm:ml-auto`}
            >
              <Play aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />进入世界
            </button>
          )}
        <div role="status" aria-live="polite" aria-atomic="true" className="mt-1 flex min-h-5 items-start gap-2 text-xs leading-5 text-neutral-400">
          {busy && <LoaderCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" />}
          <span ref={statusText} id={`${id}-status`} className={`min-w-0 flex-1 break-words [overflow-wrap:anywhere] ${statusExpanded || busy && onCancelPlan ? "max-h-28 overflow-y-auto whitespace-pre-wrap" : "line-clamp-2"}`}>
            {status || (busy ? "处理中" : "")}
          </span>
          {status.length > 120 && !(busy && onCancelPlan) && (
            <button
              type="button" onClick={() => {
                statusText.current?.scrollTo(0, 0);
                setStatusExpanded(value => !value);
              }}
              aria-label={statusExpanded ? "收起任务详情" : "展开任务详情"}
              title={statusExpanded ? "收起任务详情" : "展开任务详情"}
              aria-expanded={statusExpanded} aria-controls={`${id}-status`}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded hover:bg-white/10 hover:text-white ${focus}`}
            >
              <ChevronRight aria-hidden="true" className={`h-4 w-4 transition-transform motion-reduce:transition-none ${statusExpanded ? "rotate-90" : ""}`} />
            </button>
          )}
        </div>
        {error && (
          <div role="alert" className="mt-1 flex items-start gap-2 text-sm leading-5 text-rose-300">
            <span ref={errorText} id={`${id}-error`} className={`min-w-0 flex-1 whitespace-pre-line break-words [overflow-wrap:anywhere] ${errorExpanded ? "max-h-32 overflow-y-auto" : "line-clamp-2"}`}>
              {error}
            </span>
            <button
              type="button" onClick={() => {
                errorText.current?.scrollTo(0, 0);
                setErrorExpanded(value => !value);
              }}
              aria-label={errorExpanded ? "收起错误详情" : "展开错误详情"}
              title={errorExpanded ? "收起错误详情" : "展开错误详情"}
              aria-expanded={errorExpanded} aria-controls={`${id}-error`}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded hover:bg-white/10 hover:text-rose-100 ${focus}`}
            >
              <ChevronRight aria-hidden="true" className={`h-4 w-4 transition-transform motion-reduce:transition-none ${errorExpanded ? "rotate-90" : ""}`} />
            </button>
          </div>
        )}
      </header>}

      {reviewFlow && <nav aria-label="制作阶段" className="grid shrink-0 grid-cols-3 border-b border-white/10 px-3 sm:px-5">
        {([["plan", "文字方案"], ["images", "基础图片"], ["finish", "后续制作"]] as const).map(([key, label], index) => (
          <button key={key} type="button" aria-current={reviewStage === key ? "step" : undefined}
            onClick={() => {
              setReviewStage(key);
              onViewChange(key === "plan" ? "world" : key === "images" ? "scenes" : "characters");
            }}
            className={`flex min-h-9 min-w-0 items-center justify-center gap-2 border-b-2 px-1 text-xs ${focus} ${reviewStage === key ? "border-emerald-300 text-emerald-200" : "border-transparent text-neutral-400 hover:text-white"}`}>
            <span className="text-xs text-neutral-500">{index + 1}</span>{label}
          </button>
        ))}
      </nav>}
      {tabs.length > 0 && <div
        role="tablist" aria-label="创作成果" data-testid="creator-result-tabs"
        className={`grid shrink-0 ${tabs.length === 2 ? "grid-cols-2" : tabs.length === 3 ? "grid-cols-3" : "grid-cols-4"} border-b border-white/10 px-3 sm:flex sm:px-5`}
      >
        {tabs.map(({ id: key, label, Icon }, index) => (
          <button
            key={key} type="button" role="tab"
            id={`${id}-tab-${key}`} aria-controls={`${id}-panel`}
            aria-selected={view === key} tabIndex={view === key ? 0 : -1}
            onClick={() => onViewChange(key)}
            onKeyDown={(event) => {
              const next = event.key === "ArrowRight" ? (index + 1) % tabs.length
                : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length
                  : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
              if (next < 0) return;
              event.preventDefault();
              onViewChange(tabs[next].id);
              document.getElementById(`${id}-tab-${tabs[next].id}`)?.focus();
            }}
            className={`inline-flex min-h-12 min-w-0 items-center justify-center gap-1.5 border-b-2 px-1 text-sm sm:min-w-28 sm:px-5 ${focus} ${view === key ? "border-emerald-300 text-emerald-200" : "border-transparent text-neutral-400 hover:text-neutral-100"}`}
          >
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />{label}
          </button>
        ))}
      </div>}

      <div
        role={tabs.length ? "tabpanel" : "region"} id={`${id}-panel`}
        aria-labelledby={tabs.length ? `${id}-tab-${view}` : `${id}-title`} tabIndex={0}
        ref={contentPanel}
        className={`min-h-0 min-w-0 flex-1 overflow-y-auto ${view === "world" && hasPlan ? "flex flex-col" : ""} ${focus}`}
      >
        {reviewFlow && reviewStage !== "plan" && !productionAllowed && <div className="m-4 rounded-lg border border-[#d6bd82]/25 bg-[#d6bd82]/5 p-4">
          <p className="text-sm text-neutral-200">先把世界里的地方和人物确定下来</p>
          <button type="button" onClick={() => { setReviewStage("plan"); onViewChange("world"); }}
            className={`${headerCommand} mt-3 border-[#d6bd82]/30 text-[#d6bd82]`}>回到文字方案<ChevronRight size={14} aria-hidden="true" /></button>
        </div>}
        {view === "world" && !reviewFlow && (
          <section aria-label="世界文字规划" data-testid="creator-world-planning" className="shrink-0 border-b border-white/10 px-3 py-3 sm:px-5">
            {designTarget && onDesignTargetChange && <CreatorWorldDesignTargetSelect
              value={designTarget} onChange={onDesignTargetChange} completedTargets={completedDesignTargets} disabled={busy}
              onRegenerate={onRegenerateStage ? setConfirmRebuild : undefined}
              regenerableTargets={[
                ...(hasPlan ? ["foundation" as const] : []),
                ...(regions.length ? ["regions" as const] : []),
                ...(scenes.length ? ["scenes" as const] : []),
              ]} />}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {designTarget && completedDesignTargets?.includes(designTarget) && planDisabled
                ? <Readiness ready label={`${designTarget === "scenes" ? "场景文字规划" : designTarget === "regions" ? "区域规划" : "世界概览"}已完成`} />
                : <button type="button" onClick={onPlan} disabled={busy || planDisabled || !wish.trim()}
                    data-testid="creator-plan-world"
                    className={`${headerCommand} border-emerald-300/25 bg-emerald-300/10 text-emerald-200`}>
                    <Sparkles aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{planLabel}
                  </button>}
              {onManualEdit && hasPlan && <button type="button" onClick={onManualEdit} disabled={busy}
                className={`${headerCommand} border-white/15 text-neutral-200`}>
                <Pencil aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />查看与编辑文字规划
              </button>}
              {imageProduction && scenes.length > 0 && <span className="text-xs tabular-nums text-neutral-400">
                场景 {scenes.length} · 作画说明 {imageProduction.briefCount}/{scenes.length}
              </span>}
            </div>
            {connectionReview && <div role="region" aria-label="连接修改预览"
              className="mt-3 border-l-2 border-amber-300 px-3 py-2 text-sm">
              <p>连接 {connectionReview.beforeCount} → {connectionReview.afterCount} 条 · 确认后自动更新 {connectionReview.affectedCount} 个场景的作画说明，图片另行生成</p>
              <details className="mt-2 text-xs">
                <summary className={`cursor-pointer py-1 ${focus}`}>连接变更：新增 {connectionReview.added.length} · 移除 {connectionReview.removed.length}</summary>
                <ul className="max-h-64 overflow-y-auto break-words leading-6">
                  {connectionReview.removed.map(label => <li key={`remove-${label}`} className="text-rose-200">移除：{label}</li>)}
                  {connectionReview.added.map(label => <li key={`add-${label}`} className="text-emerald-200">新增：{label}</li>)}
                </ul>
              </details>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={connectionReview.onApply}
                  className={`${headerCommand} border-amber-300/40 text-amber-200`}>确认应用连接</button>
                <button type="button" disabled={busy} onClick={connectionReview.onCancel}
                  className={`${headerCommand} border-white/15`}>取消</button>
              </div>
            </div>}
            {confirmRebuild && <div role="alert" className="mt-3 border-l-2 border-amber-300 px-3 py-2 text-sm">
              <p>{confirmRebuild === "foundation" ? "重新设计世界概览；区域、场景和素材保留，应用后需复核。"
                : confirmRebuild === "regions" ? "重新设计区域规划；已有场景与素材保留，不能安全匹配的结构变更不会应用。"
                : "保留区域与已有场景名单，重新设计场景说明和连接，并自动生成新版作画说明。旧图片标记待更新，图片另行生成。"}
                生成通过检查后自动替换；生成失败保留原内容。</p>
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={busy} onClick={() => { setConfirmRebuild(null); onRegenerateStage?.(confirmRebuild); }}
                  className={`${headerCommand} border-amber-300/40 text-amber-200`}>确认重新生成</button>
                <button type="button" onClick={() => setConfirmRebuild(null)} className={`${headerCommand} border-white/15`}>取消</button>
              </div>
            </div>}
            <details className="mt-2">
              <summary className={`w-fit cursor-pointer py-1 text-xs text-neutral-400 ${focus}`}>整套制作</summary>
              <button type="button" onClick={onBuild} disabled={busy || !hasPlan || buildDisabled}
                data-testid="creator-build-world" title="连续补齐制作内容，遇到未确认人设时暂停"
                className={`${headerCommand} mt-2 border-white/15 text-neutral-200`}>
                <Gamepad2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{buildLabel}
              </button>
            </details>
          </section>
        )}
        {view === "world" && (
          reviewFlow ? (
            reviewStage === "plan" ? hasPlan ? reviewFlow.content : (
              <CreatorStart wish={wish} wishInput={wishInput} scaleInputs={scaleInputs}
                regionCount={regionCountTarget} peopleCount={characterCountTarget} busy={busy}
                error={regionCountTargetError || characterCountTargetError}
                onWish={onWishChange} onScale={onScalePreset} />
            ) : (
              <div className="relative isolate min-h-96 w-full min-w-0 flex-1 overflow-hidden [&>*]:h-full [&>*]:min-w-0">{map}</div>
            )
          ) : hasPlan ? (
            <>
              <details className="group shrink-0 border-b border-white/10 px-3 sm:px-5">
                <summary className={`flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm text-neutral-300 [&::-webkit-details-marker]:hidden ${focus}`}>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" />
                  世界想法
                </summary>
                <p className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words pb-3 text-sm leading-6 text-neutral-300">{wish}</p>
              </details>
              <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 px-3 py-2 text-xs sm:px-5">
                <label className="flex min-w-0 items-center gap-2 text-neutral-400" htmlFor={`${id}-region-count`}>
                  <span>完整世界区域数</span>
                  <input
                    id={`${id}-region-count`}
                    aria-label="完整世界区域数（可选）"
                    inputMode="numeric"
                    type="text"
                    value={regionCountTarget}
                    onChange={(event) => onRegionCountTargetChange(event.target.value)}
                    disabled={busy}
                    placeholder="自动规划"
                    className={`h-8 w-24 rounded border bg-[#191b1c] px-2 text-neutral-100 outline-none ${regionCountTargetError ? "border-rose-300/60" : "border-white/15 focus:border-sky-300/60"}`}
                  />
                </label>
                <span className="text-neutral-500">
                  {regionCountTargetError || regionCountHint}
                </span>
              </div>
              <dl
                aria-label="真实制作成果" data-testid="creator-world-results"
                className="flex shrink-0 flex-wrap gap-x-5 gap-y-2 border-b border-white/10 px-3 py-2 text-xs leading-5 sm:px-5"
              >
                {[
                  ...(regions.length ? [
                    { label: "已规划区域", count: regions.length },
                    { label: "有场景区域", count: populatedRegionCount, total: regions.length },
                  ] : []),
                  { label: "已有空景", count: sceneImageCount, total: scenes.length },
                  ...(regions.length ? [
                    { label: "地图图块", count: mapCount, total: regions.length },
                    { label: "深度", count: depthCount, total: regions.length },
                  ] : []),
                ].map((item) => (
                  <div key={item.label} className="min-w-0">
                    <dt className="inline text-neutral-400">{item.label}</dt>
                    <dd className="ml-2 inline tabular-nums text-neutral-200">
                      {item.count}{item.total !== undefined && <span className="text-neutral-500"> / {item.total}</span>}
                      {item.total !== undefined && item.total > 0 && (
                        <progress
                          aria-label={item.label} value={item.count} max={item.total}
                          className="block h-0.5 w-full overflow-hidden rounded-none bg-white/10 accent-emerald-300 [&::-moz-progress-bar]:bg-emerald-300 [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:bg-emerald-300"
                        />
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="relative isolate min-h-96 w-full min-w-0 flex-1 shrink-0 overflow-hidden [&>*]:h-full [&>*]:max-w-full [&>*]:min-w-0">
                {map ?? <div className="flex h-full items-center justify-center text-sm text-neutral-400">暂无地图</div>}
              </div>
            </>
          ) : (
            <div className="mx-auto flex min-h-80 max-w-2xl flex-col justify-center px-4 py-8 sm:px-5">
              <label htmlFor={`${id}-wish`} className="mb-3 text-base font-medium">你想创造怎样的世界？</label>
              {wishInput}
              {scaleInputs}
            </div>
          )
        )}

        {(view === "scenes" || view === "interaction") && (
          <div className="px-3 py-4 sm:px-5">
            {view === "interaction" && interactionProduction && <section aria-label="人物入景制作" className="mb-5 border-b border-white/10 pb-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">人物入景</h3>
                <button type="button" onClick={interactionProduction.onGenerate}
                  disabled={busy || !finishAllowed || !interactionProduction.locations.some(item => item.ready && interactionProduction.selectedIds.has(item.id))
                    || interactionProduction.locations.some(item => !item.ready && interactionProduction.selectedIds.has(item.id))}
                  data-testid="creator-generate-interaction"
                  className={`${headerCommand} border-emerald-300/25 text-emerald-200`}>
                  <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />生成所选场景的人物入景
                </button>
              </div>
              <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-neutral-400">
                <span>已选 {interactionProduction.locations.filter(item => interactionProduction.selectedIds.has(item.id)).length} 个场景</span>
                <button type="button" disabled={busy} className={focus}
                  onClick={() => interactionProduction.onSelectionChange(new Set(interactionProduction.locations.filter(item => item.ready).map(item => item.id)))}>全选可制作场景</button>
                <button type="button" disabled={busy} className={focus}
                  onClick={() => interactionProduction.onSelectionChange(new Set())}>清空选择</button>
              </div>
              <div className="max-h-56 overflow-y-auto">
                {regionGroups.map(group => {
                  const locations = interactionProduction.locations.filter(item => group.scenes.some(scene => scene.id === item.id));
                  if (!locations.length) return null;
                  return <details key={group.id} className="border-t border-white/10">
                    <summary className="cursor-pointer py-2 text-sm">{group.name} <span className="text-xs text-neutral-400">{locations.length} 场景</span></summary>
                    <div className="grid gap-x-4 sm:grid-cols-2">
                      {locations.map(item => <label key={item.id} className="flex min-h-10 items-start gap-2 py-2 text-xs">
                        <input type="checkbox" aria-label={`选择入景${item.name}`} disabled={busy || !item.ready}
                          checked={interactionProduction.selectedIds.has(item.id)}
                          onChange={event => {
                            const ids = new Set(interactionProduction.selectedIds);
                            if (event.target.checked) ids.add(item.id); else ids.delete(item.id);
                            interactionProduction.onSelectionChange(ids);
                          }} className="h-4 w-4 shrink-0 accent-emerald-300" />
                        <span className="min-w-0 break-words">{item.name}{!item.ready && <span className="ml-2 text-neutral-500">等待空景、人物安排或人设确认</span>}</span>
                      </label>)}
                    </div>
                  </details>;
                })}
              </div>
            </section>}
            {view === "scenes" && imageProduction && (
              <details open={reviewFlow && reviewFlow.textReady ? undefined : true} className="mb-5 border-b border-white/15">
                {reviewFlow ? <summary className="cursor-pointer py-3 text-sm text-neutral-300">分区域制作与重画</summary> : <summary className="hidden" />}
                <section
                tabIndex={-1} aria-label="区域图片制作"
                data-testid="creator-image-production"
                className={`min-w-0 pb-4 ${focus}`}
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-medium text-neutral-100">区域图片</h3>
                    <p className="mt-1 text-xs text-neutral-400">场景全景 · 区域地图 · 可点击入口</p>
                    {!imageProduction.canGenerate && <button type="button" onClick={() => onViewChange("world")}
                      className={`mt-2 text-xs text-amber-200 underline ${focus}`}>场景文字规划尚未完成，返回世界</button>}
                  </div>
                  <button
                    type="button" onClick={imageProduction.onGenerate}
                    disabled={busy || !productionAllowed || !imageProduction.canGenerate || !selectedProductionGroups.length}
                    title={!selectedProductionGroups.length ? "请先选择生图区域"
                      : !imageProduction.canGenerate ? "请先完成世界栏目中的场景文字规划" : imageProduction.generateHint}
                    data-testid="creator-generate-region-images"
                    className={`${headerCommand} border-sky-300/30 bg-sky-300/10 text-sky-200 enabled:hover:bg-sky-300/20`}
                  >
                    <ImageIcon aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 ${imageProduction.generating ? "animate-pulse" : ""}`} />
                    <span className="min-w-0 break-words">{imageProduction.generating ? "正在生成区域图片" : imageProduction.generateLabel}</span>
                  </button>
                </div>
                <fieldset disabled={busy} className="min-w-0">
                  <legend className="mb-2 text-xs text-neutral-300">生图范围</legend>
                  <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <span data-testid="creator-image-selection-count" className="tabular-nums text-sky-200">
                      已选 {selectedProductionGroups.length} 个区域，共 {selectedProductionSceneCount} 个场景
                    </span>
                    <div className="flex items-center gap-3">
                      <button type="button"
                        onClick={() => imageProduction.onSelectionChange(new Set(productionGroups
                          .filter(group => !imageProduction.readyRegionIds || imageProduction.readyRegionIds.has(group.id))
                          .map(group => group.id)))}
                        disabled={busy || !productionGroups.length}
                        className={`min-h-8 text-neutral-300 hover:text-white disabled:opacity-40 ${focus}`}>全选区域</button>
                      <button type="button" onClick={() => imageProduction.onSelectionChange(new Set())}
                        disabled={busy || !selectedProductionGroups.length}
                        className={`min-h-8 text-neutral-300 hover:text-white disabled:opacity-40 ${focus}`}>清空选择</button>
                    </div>
                  </div>
                  <div className="grid max-h-56 grid-cols-1 gap-x-3 overflow-y-auto border-y border-white/10 sm:grid-cols-2 xl:grid-cols-3">
                    {regionGroups.filter(group => group.id).map(group => {
                      const regionReady = !imageProduction.readyRegionIds || imageProduction.readyRegionIds.has(group.id);
                      return (
                      <label key={group.id} className="flex min-h-14 min-w-0 cursor-pointer items-start gap-2 border-b border-white/5 px-1 py-2 hover:bg-white/5 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-40">
                        <input type="checkbox" checked={imageProduction.selectedRegionIds.has(group.id)}
                          aria-label={`选择生成${group.name}`} disabled={busy || !group.scenes.length || !regionReady}
                          onChange={event => {
                            const next = new Set(imageProduction.selectedRegionIds);
                            if (event.target.checked) next.add(group.id);
                            else next.delete(group.id);
                            imageProduction.onSelectionChange(next);
                          }}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-sky-300" />
                        <span className="min-w-0 text-xs leading-5">
                          <span className="block break-words text-neutral-100">{group.name}</span>
                          <span className="block break-words tabular-nums text-neutral-400">
                            {group.scenes.length ? `${group.scenes.length} 场景 · 空景 ${group.imageCount}/${group.scenes.length} · ${regions.find(item => item.id === group.id)?.mapReady ? "地图已有" : "地图待制作"}` : "尚无场景"}
                            {group.scenes.length > 0 && !regionReady && " · 作画说明待补"}
                          </span>
                        </span>
                      </label>
                      );
                    })}
                  </div>
                </fieldset>
              </section>
              </details>
            )}
            <div className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-medium">
                {view === "interaction" ? "场景预览" : "场景列表"}
                <span className="ml-2 font-normal tabular-nums text-neutral-400">{visibleScenes.length}</span>
              </h3>
              {view === "scenes" && regionGroups.length > 0 && (
                <div className="flex w-full min-w-0 gap-2 sm:w-auto">
                  <select
                    aria-label="按区域筛选"
                    value={activeRegion === null ? "" : JSON.stringify(activeRegion)}
                    onChange={(event) => {
                      const next: string | null = event.target.value === "" ? null : JSON.parse(event.target.value);
                      setRegion(next);
                      onFocus?.({ focusedRegionId: next || undefined });
                      if (next !== null) setExpandedRegions((current) => new globalThis.Map(current).set(next, true));
                    }}
                    className={`${select} w-44 flex-1 sm:flex-none`}
                  >
                    <option value="">查看全部区域</option>
                    {regionGroups.map((group) => (
                      <option key={group.id} value={JSON.stringify(group.id)}>{group.name} ({group.scenes.length})</option>
                    ))}
                  </select>
                  <select
                    aria-label="按制作状态筛选" value={sceneFilter}
                    onChange={(event) => setSceneFilter(event.target.value)}
                    className={`${select} w-32`}
                  >
                    <option value="all">全部状态</option>
                    <option value="image">已有空景</option>
                    <option value="pending">待制作</option>
                  </select>
                </div>
              )}
            </div>
            {view === "scenes" ? (
              visibleGroups.length ? visibleGroups.map((group) => {
                const expanded = expandedRegions.get(group.id) ?? (activeRegion !== null || group.id === visibleGroups[0]?.id);
                const contentId = `${id}-region-${encodeURIComponent(group.id)}`;
                return (
                  <section key={group.id} data-testid="creator-scene-region" data-region-id={group.id} className="border-t border-white/10 pb-3">
                    <h4>
                      <button
                        type="button" aria-expanded={expanded} aria-controls={contentId}
                        onClick={() => {
                          onFocus?.({ focusedRegionId: group.id || undefined });
                          setExpandedRegions((current) => new globalThis.Map(current).set(group.id, !expanded));
                        }}
                        className={`flex min-h-14 w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-3 text-left ${focus}`}
                      >
                        <span className="flex min-w-0 flex-1 items-center gap-2">
                          <ChevronRight aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "rotate-90" : ""}`} />
                          <span className="min-w-0 break-words text-sm font-medium [overflow-wrap:anywhere]">{group.name}</span>
                          <span className="shrink-0 text-xs tabular-nums text-neutral-400">{group.scenes.length} 场景</span>
                        </span>
                        <span className="flex flex-wrap gap-x-3 text-xs tabular-nums">
                          <span className={group.imageCount ? "text-emerald-300" : "text-neutral-400"}>空景 {group.imageCount}/{group.scenes.length}</span>
                          {group.scenes.length > group.imageCount && <span className="text-neutral-400">待制作 {group.scenes.length - group.imageCount}</span>}
                        </span>
                      </button>
                    </h4>
                    <div id={contentId} hidden={!expanded}>
                      {expanded && (group.visibleScenes.length ? sceneCards(group.visibleScenes)
                        : <p className="py-4 text-xs text-neutral-400">暂无场景</p>)}
                    </div>
                  </section>
                );
              }) : <div className="flex min-h-64 items-center justify-center text-sm text-neutral-400">{sceneFilter === "all" ? "暂无场景" : "没有符合条件的场景"}</div>
            ) : visibleScenes.length ? sceneCards(visibleScenes)
              : <div className="flex min-h-64 items-center justify-center text-sm text-neutral-400">暂无就绪场景</div>}
          </div>
        )}

        {view === "characters" && (
          <div className="px-3 py-4 sm:px-5">
            <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium">人物<span className="ml-2 font-normal tabular-nums text-neutral-400">{characters.length}</span></h3>
              {!reviewFlow && onGenerateCharacters && (!characters.length || characters.some(character => !(character.dossierReady ?? character.ready) || character.locationNames.length < 3)) && (
                <button type="button" onClick={onGenerateCharacters} disabled={busy || scenes.length < 3 || characterProduction?.canPlan === false}
                  data-testid="creator-generate-character-text"
                  className={`${command} border-emerald-300/25 bg-emerald-300/10 text-emerald-200 enabled:hover:bg-emerald-300/20`}>
                  <Users aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span>{characters.length ? "继续人物设定与活动安排" : "生成人物设定与活动安排"}</span>
                </button>
              )}
            </div>
            {characterProduction && <section aria-label="人物图片制作" className="mb-4 border-y border-white/10 py-3">
              <div className="flex flex-wrap items-center gap-2">
                {(!reviewFlow || reviewStage === "images") && <button type="button" onClick={characterProduction.onDesign}
                  disabled={busy || !productionAllowed || !selectedPeople.length || selectedPeople.some(person => !person.dossierReady)}
                  data-testid="creator-generate-designs" className={`${headerCommand} border-sky-300/30 text-sky-200`}>
                  <ImageIcon aria-hidden="true" className="h-3.5 w-3.5" />生成人设图
                </button>}
                {(!reviewFlow || reviewStage === "finish") && <button type="button" onClick={characterProduction.onPortraits}
                  disabled={busy || !selectedPeople.length || selectedPeople.some(person =>
                    !(person.dossierReady ?? person.ready) || !person.confirmed || !person.imageUrl?.trim())}
                  data-testid="creator-generate-portraits" className={`${headerCommand} border-emerald-300/25 text-emerald-200`}>
                  <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />生成立绘差分与动态
                </button>}
                <button type="button" onClick={characterProduction.onOptions} disabled={busy}
                  aria-label="人物制作选项" title="差分数量、状态偏好与参考图" className={iconButton}>
                  <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-neutral-400">
                <span>已选 {selectedPeople.length} 人 · 人设已确认 {selectedPeople.filter(person => person.confirmed).length} 人</span>
                <button type="button" disabled={busy} className={focus}
                  onClick={() => characterProduction.onSelectionChange(new Set(characters.filter(person => person.dossierReady).map(person => person.id)))}>全选人物</button>
                <button type="button" disabled={busy} className={focus}
                  onClick={() => characterProduction.onSelectionChange(new Set())}>清空选择</button>
              </div>
            </section>}
            {characters.length ? (
              <>
                <dl aria-label="人物制作成果" className="mb-3 flex flex-wrap gap-x-5 gap-y-2 text-xs tabular-nums">
                  {[
                    ["名单", characters.length],
                    ["活动安排", characters.filter(character => character.locationNames.length >= 3).length],
                    ["完整档案", characters.filter(character => character.dossierReady ?? character.ready).length],
                    ["主人设图", characters.filter(character => character.imageUrl).length],
                  ].map(([label, count]) => (
                    <div key={label} className="flex items-center gap-2">
                      <dt className="text-neutral-400">{label}</dt>
                      <dd>{count}{label === "名单" ? "" : `/${characters.length}`}</dd>
                    </div>
                  ))}
                </dl>
                <div role="region" aria-label="人物详情" aria-live="polite" className="mb-4 h-28 overflow-y-auto border-y border-white/10 py-2">
                  {selectedCharacter ? (
                    <>
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <h4 className="min-w-0 truncate text-sm font-medium" title={selectedCharacter.name}>{selectedCharacter.name}<span className="ml-2 text-xs font-normal text-neutral-400">活动地点</span></h4>
                        <button type="button" onClick={() => { setCharacterId(null); onFocus?.({}); }} title="收起人物详情" aria-label="收起人物详情" className={iconButton}><X aria-hidden="true" className="h-4 w-4" /></button>
                      </div>
                      {selectedCharacter.locationNames.length ? (
                        <ul className="flex flex-wrap gap-x-4 gap-y-1 pb-1">
                          {selectedCharacter.locationNames.map((name, index) => (
                            <li key={`${index}-${name}`} className="flex min-w-0 max-w-full items-start gap-1.5 text-xs leading-5 text-neutral-300">
                              <MapPin aria-hidden="true" className="mt-1 h-3 w-3 shrink-0 text-sky-300" />
                              <span className="min-w-0 break-words [overflow-wrap:anywhere]">{name}</span>
                            </li>
                          ))}
                        </ul>
                      ) : <p className="text-xs text-neutral-400">尚未安排活动地点</p>}
                    </>
                  ) : <p className="flex h-full items-center text-xs text-neutral-400">未选择人物</p>}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {characters.map((character) => (
                    <article
                      key={character.id} data-testid={`creator-result-character-${character.id}`}
                      className={`min-w-0 overflow-hidden rounded-md border bg-[#151718] ${selectedCharacter?.id === character.id ? "border-sky-300/70" : "border-white/10"}`}
                    >
                      {characterProduction && <label className="flex min-h-9 items-center gap-2 px-2 text-xs text-neutral-300">
                        <input type="checkbox" aria-label={`选择制作${character.name}`}
                          disabled={busy || !character.dossierReady} checked={characterProduction.selectedIds.has(character.id)}
                          onChange={event => {
                            const ids = new Set(characterProduction.selectedIds);
                            if (event.target.checked) ids.add(character.id); else ids.delete(character.id);
                            characterProduction.onSelectionChange(ids);
                          }} className="h-4 w-4 accent-sky-300" />选择制作
                      </label>}
                      <button
                        type="button" onClick={() => {
                          setCharacterId(character.id);
                          onFocus?.({ selectedCharacterId: character.id });
                        }}
                        aria-label={`查看人物：${character.name}`} aria-pressed={selectedCharacter?.id === character.id}
                        className={`block w-full min-w-0 text-left hover:bg-white/5 ${focus}`}
                      >
                        {character.imageUrl ? <Thumbnail src={character.imageUrl} name={character.name} portrait />
                          : <span className="flex h-14 items-center px-3 text-neutral-500"><Users aria-hidden="true" className="h-6 w-6" /></span>}
                        <span className="block break-words px-2 pt-2 text-sm font-medium [overflow-wrap:anywhere]">{character.name}</span>
                        {character.role && <span className="mt-1 block break-words px-2 text-xs leading-5 text-neutral-400 [overflow-wrap:anywhere]">{character.role}</span>}
                      </button>
                      <div className="flex min-h-12 flex-wrap items-center justify-between gap-1 px-2">
                        <Readiness ready={character.dossierReady ?? character.ready}
                          label={(character.dossierReady ?? character.ready) ? "档案已完成" : "档案待生成"} />
                        {character.imageUrl && onImagePreview && <button type="button"
                          onClick={() => onImagePreview(character.imageUrl!, `${character.name}人设`)}
                          title="放大人设图" aria-label={`放大${character.name}人设图`} className={iconButton}>
                          <Eye size={16} />
                        </button>}
                        <button
                          type="button" onClick={() => {
                            onFocus?.({ selectedCharacterId: character.id });
                            onCharacterEdit(character.id);
                          }} disabled={busy || character.editable === false}
                          aria-label={`编辑人物：${character.name}`} title={character.editable === false ? "档案待生成" : "编辑人物"} className={iconButton}
                        >
                          <Pencil aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                      {characterProduction && Boolean(character.references?.length) && <div className="border-t border-white/10 px-2 py-2">
                        <Readiness ready={Boolean(character.confirmed)} label={character.confirmed ? "人设已确认" : "人设待确认"} />
                        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
                          {character.references!.map(reference => <button key={reference.id} type="button"
                            disabled={busy} aria-label={`确认${character.name}的人设${reference.id}`}
                            title="选定这张人设图"
                            onClick={() => characterProduction.onConfirm(character.id, reference.id)}
                            aria-pressed={character.confirmed && reference.id === character.selectedReferenceId}
                            className={`h-20 w-14 shrink-0 overflow-hidden rounded border ${focus} ${reference.id === character.selectedReferenceId && character.confirmed ? "border-emerald-300" : "border-white/20"}`}>
                            <img src={reference.imageUrl} alt={`${character.name}人设候选`} className="h-full w-full object-contain" />
                          </button>)}
                        </div>
                        <p className="mt-1 text-xs tabular-nums text-neutral-400">差分 {character.variantCount || 0}/{character.variantTarget || 2} · 动态 {character.animationCount || 0}/{(character.variantTarget || 2) + 1}</p>
                      </div>}
                    </article>
                  ))}
                </div>
              </>
            ) : <div className="flex min-h-64 items-center justify-center text-sm text-neutral-400">暂无人物</div>}
          </div>
        )}
      </div>
      {reviewFlow && <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/15 bg-[#151718] px-3 py-3 sm:px-5">
        <p className="min-w-0 flex-1 text-xs leading-5 text-neutral-400">
          {reviewStage === "plan" ? reviewFlow.textReady
            ? reviewFlow.styleExamplesRequired ? "文字规划与画风实例已完成" : "文字规划已完成，画风实例尚未执行"
            : busy ? "正在生成 · 已返回内容持续保存" : hasPlan ? "文字规划尚未完成" : reviewFlow.styleExamplesRequired ? "完整文字规划 · 画风实例" : "完整文字规划"
            : reviewStage === "images" ? !productionAllowed ? "文字规划尚未完成，基础图片制作未开放"
              : `${reviewFlow.textReady ? "" : "仅已写好的区域可勾选 · "}${sceneImageCount}/${scenes.length} 空景 · ${mapCount}/${regions.length} 地图 · ${characters.filter(person => person.imageUrl).length}/${characters.length} 人设 · ${characters.filter(person => person.confirmed).length}/${characters.length} 人设已确认`
            : !finishAllowed ? "等待基础图片完成与人设确认" : playable ? "世界已通过可玩检查" : "人物差分 · THA3 动态 · 人物入景"}
        </p>
        {reviewStage === "plan" ? (
          reviewFlow.textReady ? <button type="button" disabled={busy || buildDisabled}
            onClick={() => { setReviewStage("images"); onViewChange("scenes"); reviewFlow.onGenerateBase(); }}
            data-testid="creator-confirm-text" className={`${command} border-emerald-300/40 bg-emerald-300 text-neutral-950`}>
            <ImageIcon size={16} />确认文字，生成基础图片
          </button> : reviewFlow.regionImagesReady ? <button type="button" disabled={busy}
            onClick={() => { setReviewStage("images"); onViewChange("scenes"); }}
            data-testid="creator-draw-ready-region"
            className={`${command} border-sky-300/40 bg-sky-300/10 text-sky-200`}>
            <ImageIcon size={16} />先画已写好的区域
          </button> : <button type="button" onClick={onPlan} disabled={busy || planDisabled || !wish.trim()}
            data-testid="creator-plan-world" className={`${command} border-emerald-300/40 bg-emerald-300 text-neutral-950`}>
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {busy ? "生成中" : hasPlan ? "继续生成完整文字规划" : "生成完整文字规划"}
          </button>
        ) : reviewStage === "images" ? (
          reviewFlow.baseImagesReady ? <button type="button" disabled={busy || !finishAllowed || buildDisabled}
            onClick={() => { setReviewStage("finish"); onViewChange("characters"); onBuild(); }}
            data-testid="creator-confirm-images" className={`${command} border-emerald-300/40 bg-emerald-300 text-neutral-950`}>
            <Check size={16} />确认图片，继续制作
          </button> : <button type="button" disabled={busy || !reviewFlow.textReady || buildDisabled}
            onClick={reviewFlow.onGenerateBase} data-testid="creator-generate-base"
            className={`${command} border-sky-300/30 text-sky-200`}>
            <ImageIcon size={16} />{busy ? "正在制作" : "生成缺少的基础图片"}
          </button>
        ) : <button type="button" onClick={playable ? onEnter : onBuild}
          disabled={busy || !finishAllowed || buildDisabled}
          data-testid="creator-continue-production" className={`${command} border-emerald-300/40 text-emerald-200`}>
          <Play size={16} />{playable ? "进入世界" : busy ? "正在制作" : "继续后续制作"}
        </button>}
      </footer>}
    </section>
  );
}
