import React from "react";
import { BookOpen, Brush, Hammer, MessageSquare, PanelRightClose, PanelRightOpen, SlidersHorizontal, Undo2, X } from "lucide-react";
import { StudioDrawToolPanel } from "./StudioDrawTool";
import { StudioRegionInspector, StudioSceneInspector } from "./StudioInspector";
import { StudioRoster } from "./StudioRoster";
import { StudioOpeningScriptEditor } from "./StudioOpeningScriptEditor";
import { StudioAddLayerForm, StudioBuildOverlay, StudioNewRegionForm, type StudioAddLayerInput, type StudioBuildProps } from "./StudioBuildBar";
import type { StudioMapControls } from "../gameScreen/studioMap3D";
import { summarizeStudioError } from "./studioErrors";
import type {
  StudioCharacter, StudioCharacterBatchControls, StudioDrawTool, StudioOpeningScriptControls, StudioRegion, StudioRegionActions, StudioRegionDraft,
  StudioScene, StudioSceneDraft, StudioStyle,
} from "./studioTypes";

// RULES G25: one screen — single compact top bar, canvas (map / roster / text), single collapsible right rail.
// Presentation only; every change goes back through the existing editor.

type Tab = "map" | "roster" | "text";
type RailTab = "detail" | "chat";

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4
      ? <strong key={i} className="font-semibold text-white">{part.slice(2, -2)}</strong>
      : <React.Fragment key={i}>{part}</React.Fragment>,
  );
}

function StudioOverviewProse({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-2.5 text-sm leading-7 text-white/80">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1.5" />;
        if (line.startsWith("### ")) {
          return <h4 key={idx} className="pt-2 text-sm font-semibold text-border-gold/90">{line.slice(4)}</h4>;
        }
        if (line.startsWith("## ")) {
          return <h3 key={idx} className="border-b border-white/10 pb-1.5 pt-4 font-serif text-base font-semibold text-border-gold first:pt-0">{line.slice(3)}</h3>;
        }
        if (line.startsWith("# ")) {
          return <h2 key={idx} className="pb-2 pt-2 font-serif text-lg font-semibold text-white">{line.slice(2)}</h2>;
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex gap-2 pl-2">
              <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-border-gold/70" />
              <p className="min-w-0 flex-1">{renderInlineBold(line.replace(/^[-*•]\s+/, ""))}</p>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}


// RULES T26 (2026-12-10 rev): creator studio only edits art styles; no time-of-day picker during world creation.
function StylePanelButton({ styles }: {
  styles: StudioStyle[];
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  const scene = styles[0];
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} data-testid="studio-style-button"
        className="flex h-8 max-w-[18rem] items-center gap-2 rounded-md border border-white/10 bg-[#11141a] px-2.5 text-xs text-white/60 transition hover:border-border-gold/45 hover:text-white/90">
        {scene?.image && <img src={scene.image} alt="" className="h-4 w-4 shrink-0 rounded object-cover" />}
        <span className="shrink-0">画风</span>
        <b className="hidden min-w-0 truncate font-normal text-white/75 xl:inline">{scene?.prompt || "未填写"}</b>
      </button>
      {open && <div role="dialog" aria-label="世界画风" data-testid="studio-style-panel"
        className="absolute left-0 top-10 z-30 w-[min(26rem,92vw)] rounded-lg border border-white/12 bg-[#11141a] p-4 shadow-2xl">
        <div className="space-y-2">
          {styles.map(style => <button key={style.label} type="button" onClick={() => { setOpen(false); style.onOpen(); }}
            className="flex w-full items-center gap-3 rounded-md border border-white/10 bg-[#0b0d11] px-3 py-2 text-left transition hover:border-border-gold/45">
            {style.image ? <img src={style.image} alt="" className="h-10 w-10 shrink-0 rounded object-cover" />
              : <span className="h-10 w-10 shrink-0 rounded bg-white/5" />}
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-white/55">{style.label}</span>
              <span className="block truncate text-sm text-white/85">{style.prompt || style.emptyText || "未填写"}</span>
            </span>
            <span className="shrink-0 text-[11px] text-border-gold">修改</span>
          </button>)}
        </div>
      </div>}
    </div>
  );
}

export type CreatorStudioProps = {
  title: string;
  styles: StudioStyle[];
  /** The existing 3D white-model map; building controls are passed in when build mode is on (RULES G28). */
  renderMap: (studio: StudioMapControls) => React.ReactNode;
  regions: StudioRegion[];
  scenes: StudioScene[];
  characters: StudioCharacter[];
  overview: string;
  selectedRegionId: string;
  selectedSceneId: string;
  onSelectRegion: (id: string) => void;
  onSelectScene: (id: string) => void;
  /** Opens a drawn scene in the real game view (entrances, travel) — no separate viewer. */
  onEnterScene: (sceneId: string) => void;
  onSaveRegion: (id: string, draft: StudioRegionDraft) => void;
  onSaveScene: (id: string, draft: StudioSceneDraft) => void;
  onEditCharacter: (id: string) => void;
  getCharacterBatch?: () => StudioCharacterBatchControls | undefined;
  openingControls?: StudioOpeningScriptControls;
  drawTool: StudioDrawTool;
  status: string;
  /** First playable scene ready while remaining panoramas keep drawing in background. */
  readyScene?: {
    locationId: string;
    locationName: string;
    readyCount: number;
    totalCount: number;
  } | null;
  error: string;
  busy: boolean;
  onUndo?: () => void;
  chat: React.ReactNode;
  /** Right-side slots consolidated from the outer modal header (RegionAtlas, save, tools, close). */
  topbarRight?: React.ReactNode;
  /** Opens 引擎与 API 设置 (used by the error box when a model is not set up). */
  onOpenSettings?: () => void;
  /** Re-runs the unfinished text step after a dropped connection; absent once the text world is done. */
  onRetryText?: () => void;
  /** Opens the old creator interface (RULES G25: kept as fallback). */
  onLegacy: () => void;
  /** RULES G27/G28: building on the 3D map (slot bar, add region, links). */
  build: StudioBuildProps;
  layerName: (spaceId: string) => string;
  regionActions: (regionId: string) => StudioRegionActions;
};

export function CreatorStudio(props: CreatorStudioProps) {
  const { regions, scenes, selectedRegionId, selectedSceneId } = props;
  const [tab, setTab] = React.useState<Tab>("map");
  // No cross-world import scan or packing work on the map and text tabs.
  const characterBatch = React.useMemo(() => tab === "roster" ? props.getCharacterBatch?.() : undefined,
    [tab, props.getCharacterBatch]);
  const [drawOpen, setDrawOpen] = React.useState(false);
  // Single collapsible right rail (详情 | 创作对话); defaults open on desktop so chat/detail are immediately reachable.
  const [railOpen, setRailOpen] = React.useState(() => (typeof window === "undefined" ? true : window.innerWidth >= 1024));
  const [railTab, setRailTab] = React.useState<RailTab>(() => (selectedRegionId || selectedSceneId ? "detail" : "chat"));
  // RULES G27/G28: building happens on the same 3D map, switched on by the 「搭建」 tool.
  const [building, setBuilding] = React.useState(false);
  const [buildMode, setBuildMode] = React.useState<"build" | "pick">("build");
  const [picked, setPicked] = React.useState<Set<string>>(() => new Set());
  const [held, setHeld] = React.useState("");
  const [newRegion, setNewRegion] = React.useState<{ spaceId: string; cell: { x: number; y: number }; at: { x: number; y: number } } | null>(null);
  // The add-layer form: opened by the vertical "+" (kind preset, near the click) or the toolbar.
  const [layerForm, setLayerForm] = React.useState<{ kind: StudioAddLayerInput["kind"]; at?: { x: number; y: number } } | null>(null);
  const setLayerFormOpen = (open: boolean) => setLayerForm(open ? { kind: "upper" } : null);
  const slotRef = React.useRef<HTMLDivElement>(null);
  const prevSelectionRef = React.useRef(`${selectedRegionId}:${selectedSceneId}`);
  React.useEffect(() => {
    const nextKey = `${selectedRegionId}:${selectedSceneId}`;
    if (nextKey !== prevSelectionRef.current) {
      prevSelectionRef.current = nextKey;
      if (selectedRegionId || selectedSceneId) {
        setRailTab("detail");
        setRailOpen(true);
      }
    }
  }, [selectedRegionId, selectedSceneId]);
  React.useEffect(() => { if (props.busy) { setNewRegion(null); setLayerForm(null); } }, [props.busy]);
  React.useEffect(() => { setLayerForm(null); }, [selectedRegionId]);
  React.useEffect(() => {
    if (!building) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setHeld(""); setNewRegion(null); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [building]);
  const build = props.build;
  const errorSummary = React.useMemo(() => summarizeStudioError(props.error), [props.error]);
  const [hiddenError, setHiddenError] = React.useState("");
  const errorHidden = Boolean(props.error) && hiddenError === props.error;
  const verticalSlots = React.useMemo(() => building && buildMode === "build" && selectedRegionId && !held
    ? build.verticalSlots(selectedRegionId) : [], [building, buildMode, selectedRegionId, held, build]);
  const heldName = build.stowed.find(item => item.regionId === held)?.name || "";
  const studioControls: StudioMapControls = React.useMemo(() => ({
    enabled: building && tab === "map", suspended: tab !== "map", disabled: props.busy, mode: buildMode,
    linkedRegionIds: build.linkedRegionIds, pickedRegionIds: picked, warningRegionIds: build.warningRegionIds, drawableRegionIds: build.drawableRegionIds, heldName,
    selectedRegionId, verticalSlots,
    stowTarget: () => slotRef.current,
    onCell: (spaceId, cell, at) => {
      if (held) { build.onPlace(held, spaceId, cell); setHeld(""); return; }
      setLayerForm(null);
      setNewRegion({ spaceId, cell, at });
    },
    onVertical: (slot, at) => {
      setNewRegion(null);
      if (slot.spaceId && slot.cell) { setLayerForm(null); setNewRegion({ spaceId: slot.spaceId, cell: slot.cell, at }); return; }
      setLayerForm({ kind: slot.direction === "up" ? "upper" : "underground", at });
    },
    onMove: build.onMove, onStow: build.onStow, onError: build.onError,
    onPick: id => setPicked(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; }),
    onSelect: id => { setNewRegion(null); props.onSelectRegion(id); },
  }), [building, tab, props.busy, buildMode, build, picked, heldName, held, selectedRegionId, verticalSlots, props.onSelectRegion]);
  const region = regions.find(item => item.id === selectedRegionId);
  const scene = scenes.find(item => item.id === selectedSceneId);
  const regionScenes = region ? scenes.filter(item => item.regionId === region.id) : [];
  const written = regions.filter(item => item.status !== "white").length;
  const drawn = regions.filter(item => item.status === "drawn").length;
  const openScene = (id: string) => props.onSelectScene(id);

  return (
    <div data-testid="creator-studio" className="relative flex h-full min-h-0 w-full flex-col bg-[#07080a] text-white">
      <header
        data-testid="creator-topbar"
        className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#0b0d11] px-3"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <h2 aria-label="创作者模式" className="flex min-w-0 items-center gap-2 text-sm font-semibold text-white/90">
            <BookOpen className="h-4 w-4 shrink-0 text-border-gold" />
            <span className="max-w-[11rem] truncate" title={props.title}>{props.title || "未命名世界"}</span>
          </h2>
          <StylePanelButton styles={props.styles} />
          {props.onUndo && <button type="button" onClick={props.onUndo} disabled={props.busy} title="撤销上次对话修改"
            className="flex h-8 items-center gap-1 rounded-md border border-white/10 bg-[#11141a] px-2 text-xs text-white/60 transition hover:border-white/25 hover:text-white disabled:opacity-35"><Undo2 size={13} />撤销</button>}
        </div>

        <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/10 bg-[#11141a] p-0.5" role="tablist" aria-label="画布">
          {([["map", "地图"], ["roster", "名单"], ["text", "正文"]] as const).map(([key, label]) =>
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition ${tab === key ? "bg-border-gold/18 text-border-gold" : "text-white/55 hover:text-white/85"}`}>{label}</button>)}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!railOpen && (
            <button
              type="button"
              data-testid="studio-chat-toggle"
              aria-pressed={railOpen}
              onClick={() => setRailOpen(true)}
              title="展开右侧详情与创作对话栏"
              className="flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-[#11141a] px-2.5 text-xs text-white/75 transition hover:border-border-gold/45 hover:text-border-gold"
            >
              <PanelRightOpen size={14} />
              <span className="hidden sm:inline">详情/对话</span>
            </button>
          )}
          {props.topbarRight}
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <nav aria-label="工具" className="flex w-12 shrink-0 flex-col items-center gap-1.5 border-r border-white/10 bg-[#0b0d11] py-2.5">
          <button type="button" aria-label="生成场景图" title="生成场景图" aria-pressed={drawOpen} data-testid="studio-tool-draw"
            onClick={() => setDrawOpen(open => {
              const next = !open;
              if (next) { setBuilding(false); setNewRegion(null); setLayerForm(null); }
              return next;
            })}
            className={`flex h-9 w-9 items-center justify-center rounded-md transition ${drawOpen ? "bg-border-gold/18 text-border-gold ring-1 ring-inset ring-border-gold/40" : "text-white/55 hover:bg-white/8 hover:text-white"}`}>
            <Brush size={17} /></button>
          <button type="button" aria-label="搭建地图" title="搭建地图：加区域、拖动换位置、收起、连接" aria-pressed={building}
            data-testid="studio-tool-build" onClick={() => {
              setTab("map");
              setBuilding(value => {
                const next = !value;
                if (next) setDrawOpen(false);
                return next;
              });
              setBuildMode("build"); setPicked(new Set()); setHeld(""); setNewRegion(null);
            }}
            className={`flex h-9 w-9 items-center justify-center rounded-md transition ${building ? "bg-border-gold/18 text-border-gold ring-1 ring-inset ring-border-gold/40" : "text-white/55 hover:bg-white/8 hover:text-white"}`}>
            <Hammer size={17} /></button>
          <button type="button" onClick={props.onLegacy} data-testid="studio-legacy" title="切换到旧版创作界面"
            className="mt-auto px-1 text-center text-[10px] leading-4 text-white/35 hover:text-white/65">旧版</button>
        </nav>
        {drawOpen && <StudioDrawToolPanel tool={props.drawTool} regions={regions} busy={props.busy} onClose={() => setDrawOpen(false)} />}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 min-w-0 flex-1 bg-[#07080a]">
            {/* The project key owns this canvas. Never retain a live build tool behind another tab. */}
            {(tab === "map" || !building) && (<div className="absolute inset-0 flex flex-col"
              style={tab === "map" ? undefined : { display: "none" }}>
              <div className={`relative flex min-h-0 w-full flex-1 flex-col ${building ? "pb-16" : ""}`}>{props.renderMap(studioControls)}</div>
              {building ? <>
                <StudioBuildOverlay build={build} busy={props.busy} mode={buildMode} picked={picked} held={held} slotRef={slotRef}
                  selectedRegion={region && { id: region.id, name: region.name }} onMode={setBuildMode} onPicked={setPicked} onHeld={setHeld}
                  onAddLayer={() => setLayerFormOpen(!layerForm)} />
                {newRegion && <StudioNewRegionForm at={newRegion.at} layerName={props.layerName(newRegion.spaceId)}
                  onCancel={() => setNewRegion(null)}
                  onSubmit={(name, idea) => { build.onAddRegion(newRegion.spaceId, newRegion.cell, name, idea); setNewRegion(null); }} />}
                {layerForm && region && <div key={`${region.id}:${layerForm.kind}`} className="absolute z-30" style={layerForm.at
                  ? { left: Math.max(8, layerForm.at.x - 176), top: Math.max(56, layerForm.at.y + (layerForm.kind === "upper" ? 20 : -250)) }
                  : { left: 12, top: 56 }}>
                  <StudioAddLayerForm anchorName={region.name} initialKind={layerForm.kind}
                    onCancel={() => setLayerForm(null)}
                    onSubmit={input => { build.onAddLayer({ ...input, anchorRegionId: region.id }); setLayerForm(null); }} /></div>}
              </> : <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-md border border-white/10 bg-[#0b0d11]/85 px-3 py-1.5 text-xs text-white/60 backdrop-blur-md">
                <span>{regions.length} 区 · {scenes.length} 景 · 已写 {written} · 已画 {drawn}</span>
              </div>}
            </div>)}
            {tab === "roster" && <StudioRoster regions={regions} scenes={scenes} characters={props.characters}
              selectedRegionId={selectedRegionId} selectedSceneId={selectedSceneId}
              onSelectRegion={props.onSelectRegion} onSelectScene={props.onSelectScene} onEditCharacter={props.onEditCharacter}
              characterBatch={characterBatch} />}
            {tab === "text" && <div className="absolute inset-0 overflow-y-auto bg-[#07080a] px-8 py-6">
              <div className="mx-auto max-w-3xl">
                {props.openingControls && <StudioOpeningScriptEditor controls={props.openingControls} />}
                {props.overview ? <StudioOverviewProse text={props.overview} /> : <p className="text-sm text-white/50">世界正文还没生成。</p>}
              </div>
              <div className="mx-auto mt-6 flex max-w-3xl items-center gap-3 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => { setRailTab("chat"); setRailOpen(true); }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border-gold/45 bg-border-gold/12 px-3 py-1.5 text-xs font-medium text-border-gold transition hover:bg-border-gold/20"
                >
                  <MessageSquare size={13} />
                  打开创作对话修改设定
                </button>
                <span className="text-xs text-white/40">直接描述想修改的世界观、地点或人物。</span>
              </div>
            </div>}
            {((tab === "map" && props.status) || (props.busy && (props.status || props.readyScene)) || (errorSummary && !errorHidden)) && <div role="status" data-testid="studio-status"
              className={`absolute right-3 ${tab === "map" ? "bottom-24" : "bottom-3"} z-20 max-w-sm rounded-md border px-3 py-2 text-xs leading-5 ${errorSummary && !errorHidden
                ? errorSummary.tone === "notice" ? "border-amber-300/30 bg-amber-950/85 text-amber-100" : "border-red-300/30 bg-red-950/85 text-red-100"
                : props.busy && props.readyScene
                  ? "border-border-gold/45 bg-[#11141a]/95 text-white/85 shadow-xl backdrop-blur-md"
                  : "border-white/12 bg-[#0b0d11]/90 text-white/75 backdrop-blur-md"}`}>
              {props.busy && props.readyScene && <div className="mb-1.5 flex items-center justify-between gap-3 border-b border-white/10 pb-2" data-testid="studio-ready-scene-bar">
                <div className="min-w-0">
                  <div className="truncate font-medium text-border-gold">「{props.readyScene.locationName}」已就绪</div>
                  <div className="text-[11px] text-white/55">其余场景后台继续画（{props.readyScene.readyCount}/{props.readyScene.totalCount}）</div>
                </div>
                <button
                  type="button"
                  data-testid="studio-enter-ready-scene"
                  onClick={() => props.onEnterScene(props.readyScene!.locationId)}
                  className="shrink-0 rounded-md bg-border-gold px-2.5 py-1.5 text-xs font-semibold text-black hover:brightness-110"
                >
                  立即进入场景
                </button>
              </div>}
              {errorSummary && !errorHidden ? <>
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1" data-testid="studio-error-title">{errorSummary.title}</p>
                  <button type="button" aria-label="关闭提示" onClick={() => setHiddenError(props.error)}
                    className="-mr-1 shrink-0 rounded px-1 text-white/50 hover:text-white">×</button>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {errorSummary.action === "settings" && props.onOpenSettings && <button type="button" onClick={props.onOpenSettings}
                    className="rounded border border-white/25 bg-white/10 px-2 py-0.5 text-white hover:bg-white/20">{errorSummary.actionLabel}</button>}
                  {errorSummary.action === "retry" && <button type="button" data-testid="studio-error-retry" onClick={() => {
                    setHiddenError(props.error);
                    if (props.onRetryText) props.onRetryText(); else { setTab("map"); setDrawOpen(true); }
                  }} className="rounded border border-white/25 bg-white/10 px-2 py-0.5 text-white hover:bg-white/20">{errorSummary.actionLabel}</button>}
                  {errorSummary.action === "draw" && <button type="button" onClick={() => { setTab("map"); setDrawOpen(true); }}
                    className="rounded border border-white/25 bg-white/10 px-2 py-0.5 text-white hover:bg-white/20">{errorSummary.actionLabel}</button>}
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer text-white/45 hover:text-white/70">详细原因</summary>
                    <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-all text-[11px] leading-4 text-white/55">{errorSummary.details}</p>
                  </details>
                </div>
                {props.status && <p className="mt-1.5 border-t border-white/10 pt-1.5 text-white/60">{props.status}</p>}
              </> : props.status}
            </div>}
          </div>

          {tab === "map" && region && !building && <div className="flex shrink-0 gap-2 overflow-x-auto border-t border-white/10 bg-[#0b0d11] px-3 py-2" data-testid="studio-scene-strip">
            {regionScenes.map(item => <button key={item.id} type="button" onClick={() => openScene(item.id)}
              className={`relative h-14 w-32 shrink-0 overflow-hidden rounded-md border text-left text-[11px] transition ${item.id === selectedSceneId ? "border-border-gold ring-1 ring-border-gold/40" : item.imageUrl ? "border-emerald-400/35 hover:border-border-gold/55" : "border-white/12 bg-[#11141a] hover:border-white/25"}`}>
              {item.imageUrl && <img src={item.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-85" />}
              <span className={`relative block truncate px-2 py-1 font-medium ${item.imageUrl ? "text-white [text-shadow:0_1px_4px_#000]" : "text-white/70"}`}>{item.name}</span>
              {!item.imageUrl && <span className="absolute bottom-1 left-2 text-[10px] text-white/35">{item.waitingFor ? `等${item.waitingFor}` : item.briefReady ? "文字好了" : "待写"}</span>}
            </button>)}
          </div>}
        </div>

        <aside
          aria-label="右侧工作栏"
          data-testid="studio-right-rail"
          className={`min-h-0 flex-col border-l border-white/10 bg-[#0b0d11] ${railOpen
            ? "absolute inset-y-0 right-0 z-30 flex w-[min(360px,92vw)] shadow-2xl md:static md:z-auto md:w-[360px] md:shrink-0 md:shadow-none"
            : "hidden"}`}
        >
          <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-2.5">
            <div className="flex items-center gap-1" role="tablist" aria-label="右侧栏切换">
              <button
                type="button"
                role="tab"
                data-testid="studio-rail-tab-detail"
                aria-selected={railTab === "detail"}
                onClick={() => setRailTab("detail")}
                className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition ${railTab === "detail"
                  ? "bg-border-gold/16 text-border-gold"
                  : "text-white/55 hover:text-white/85"}`}
              >
                <SlidersHorizontal size={13} />
                <span>详情</span>
                {(scene || region) && <span className="max-w-[6.5rem] truncate text-[11px] opacity-75">· {scene?.name || region?.name}</span>}
              </button>
              <button
                type="button"
                role="tab"
                data-testid="studio-rail-tab-chat"
                aria-selected={railTab === "chat"}
                onClick={() => setRailTab("chat")}
                className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition ${railTab === "chat"
                  ? "bg-border-gold/16 text-border-gold"
                  : "text-white/55 hover:text-white/85"}`}
              >
                <MessageSquare size={13} />
                <span>创作对话</span>
              </button>
            </div>
            <button
              type="button"
              data-testid="studio-chat-toggle"
              aria-label="收起右侧栏"
              title="收起右侧栏"
              onClick={() => setRailOpen(false)}
              className="flex h-7 w-7 items-center justify-center rounded text-white/45 transition hover:bg-white/8 hover:text-white"
            >
              <PanelRightClose size={15} />
            </button>
          </div>

          <div
            aria-label="详情"
            className={`min-h-0 flex-1 overflow-y-auto p-4 ${railTab === "detail" ? "block" : "hidden"}`}
          >
            {scene || region ? (
              <>
                <div className="mb-3 flex items-start justify-between gap-2">
                  <h4 className="min-w-0 break-words text-base font-semibold text-white/95">{scene?.name || region?.name}</h4>
                  <button type="button" aria-label="取消选中" title="取消选中" onClick={() => { props.onSelectScene(""); props.onSelectRegion(""); }}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-white/45 hover:bg-white/8 hover:text-white"><X size={15} /></button>
                </div>
                {scene ? <StudioSceneInspector scene={scene} busy={props.busy}
                  regionName={regions.find(item => item.id === scene.regionId)?.name || "区域"}
                  onSave={draft => props.onSaveScene(scene.id, draft)}
                  onBack={() => { props.onSelectScene(""); props.onSelectRegion(scene.regionId); }}
                  onOpenPanorama={scene.imageUrl ? () => props.onEnterScene(scene.id) : undefined} />
                  : region && <StudioRegionInspector region={region} scenes={regionScenes} busy={props.busy}
                    onSave={draft => props.onSaveRegion(region.id, draft)} onSelectScene={props.onSelectScene}
                    actions={props.regionActions(region.id)} />}
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
                <p className="text-sm text-white/70">未选中区域或场景</p>
                <p className="text-xs leading-relaxed text-white/45">
                  在左侧 3D 地图或「名单」里点选任意区域或场景，就能在这里查看和编辑简介、作画说明与进入预览。
                </p>
                <button
                  type="button"
                  onClick={() => setRailTab("chat")}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-border-gold/40 bg-border-gold/10 px-3 py-1.5 text-xs text-border-gold hover:bg-border-gold/20"
                >
                  <MessageSquare size={13} />
                  切换到创作对话
                </button>
              </div>
            )}
          </div>

          <div
            data-testid="studio-chat"
            className={`min-h-0 flex-1 flex-col ${railTab === "chat" ? "flex" : "hidden"}`}
          >
            {props.chat}
          </div>
        </aside>
      </div>
    </div>
  );
}
