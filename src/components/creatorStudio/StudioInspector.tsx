import React from "react";
import { Archive, Brush, Eye, MapPin, RefreshCw, Save, TriangleAlert, Unlink } from "lucide-react";
import type { StudioRegion, StudioRegionActions, StudioRegionDraft, StudioScene, StudioSceneDraft } from "./studioTypes";

const statusText: Record<StudioRegion["status"], string> = {
  white: "白模 · 文字未写完",
  text: "文字已写好 · 还没画",
  drawing: "正在画",
  drawn: "已画好",
};

const field = "mt-1 w-full rounded-md border border-white/12 bg-black/30 px-3 py-2 text-sm leading-6 text-white/90 outline-none focus:border-border-gold/60 disabled:opacity-50";

function useDraft<T extends Record<string, string>>(source: T, key: string) {
  const [draft, setDraft] = React.useState(source);
  // Reset when the selection changes or the saved text changes underneath.
  React.useEffect(() => { setDraft(source); }, [key, ...Object.values(source)]);
  const dirty = Object.keys(source).some(name => draft[name] !== source[name]);
  return [draft, setDraft, dirty] as const;
}

export function StudioRegionInspector({ region, scenes, busy, onSave, onSelectScene, actions }: {
  region: StudioRegion;
  scenes: StudioScene[];
  busy: boolean;
  onSave: (draft: StudioRegionDraft) => void;
  onSelectScene: (id: string) => void;
  actions?: StudioRegionActions;
}) {
  const [draft, setDraft, dirty] = useDraft({ name: region.name, description: region.description, idea: region.idea,
    lightMode: region.lightMode, fixedLight: region.fixedLight }, region.id);
  const canRegenerate = Boolean(draft.name.trim() && (draft.idea.trim() || draft.description.trim()));
  return (
    <div className="space-y-4" data-testid="studio-region-inspector">
      <div>
        <div className="text-[11px] text-white/45">区域 · {region.layerName}</div>
        <div className="mt-1 text-xs text-white/55">{region.status === "drawn" && region.waitingCount
            ? `能进 ${region.drawnCount - region.waitingCount}/${region.sceneIds.length} · ${region.waitingCount} 处等邻区`
            : region.status === "text" && region.drawnCount - region.waitingCount > 0
              ? "已画部分"
              : statusText[region.status]} · {region.sceneIds.length} 个场景，
          文字 {region.writtenCount}/{region.sceneIds.length}，图片 {region.drawnCount - region.waitingCount}/{region.sceneIds.length}</div>
      </div>
      <label className="block text-xs text-white/60">区域名称
        <input aria-label="区域名称" value={draft.name} disabled={busy}
          onChange={event => setDraft({ ...draft, name: event.target.value })} className={field} />
      </label>
      {region.warning && <div className="rounded-md border border-amber-300/30 bg-amber-300/10 p-2 text-xs leading-5 text-amber-100" data-testid="studio-region-warning">
        <TriangleAlert size={13} className="mr-1 inline" />{region.warning}
        {actions && <button type="button" disabled={busy || region.linked || !scenes.length} onClick={actions.onRelocate} data-testid="studio-relocate"
          title={region.linked ? "先解除连接" : undefined}
          className="mt-1.5 block rounded border border-amber-200/40 px-2 py-1 text-amber-100 disabled:opacity-40">按新位置改写</button>}
      </div>}
      <label className="block text-xs text-white/60">你的想法 <span className="text-white/35">（原话，AI 按这个整理）</span>
        <textarea aria-label="你的想法" rows={3} value={draft.idea} disabled={busy} placeholder="大概是什么样，随便写"
          onChange={event => setDraft({ ...draft, idea: event.target.value })} className={field} />
      </label>
      <label className="block text-xs text-white/60">区域介绍 <span className="text-white/35">（AI 整理的，可以改）</span>
        <textarea aria-label="区域介绍" rows={6} value={draft.description} disabled={busy}
          placeholder="这个区域是什么样的地方"
          onChange={event => setDraft({ ...draft, description: event.target.value })} className={field} />
      </label>
      <fieldset className="text-xs text-white/60">
        <legend>光</legend>
        <div className="mt-1 flex gap-3">
          {([["world", "跟着世界时间"], ["fixed", "固定的光"]] as const).map(([value, label]) =>
            <label key={value} className="flex items-center gap-1.5 text-white/75">
              <input type="radio" name={`light-${region.id}`} checked={draft.lightMode === value} disabled={busy}
                onChange={() => setDraft({ ...draft, lightMode: value })} />{label}</label>)}
        </div>
        {draft.lightMode === "fixed" && <textarea aria-label="固定的光" rows={2} value={draft.fixedLight} disabled={busy}
          placeholder="例：地底照不到阳光，光来自岩壁上的荧光苔藓" onChange={event => setDraft({ ...draft, fixedLight: event.target.value })} className={field} />}
      </fieldset>
      {actions && scenes.length > 0 && region.drawnCount < scenes.length && region.status !== "drawing" && actions.canDraw && <div data-testid="studio-region-draw"
        className="rounded-md border border-border-gold/40 bg-border-gold/10 p-2.5">
        <button type="button" disabled={busy} onClick={actions.onDraw}
          className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md bg-border-gold px-3 text-sm font-semibold text-black disabled:opacity-35">
          <Brush size={14} />画出来</button>
        <p className="mt-1.5 text-[11px] leading-4 text-white/55">约 {scenes.length - region.drawnCount + 1} 张图：{scenes.length - region.drawnCount} 张场景全景、1 张地图块（图片模型）。{actions.drawHint}</p>
      </div>}
      {actions && scenes.length > 0 && region.drawnCount < scenes.length && region.status !== "drawing" && !actions.canDraw
        && <p data-testid="studio-region-draw-blocked" className="rounded-md border border-white/10 bg-white/[0.03] p-2.5 text-[11px] leading-4 text-white/60">
          {actions.blockedHint}</p>}
      {region.status === "drawing" && <p className="text-xs text-sky-200" data-testid="studio-region-drawing">正在画这个区域…</p>}
      {actions && scenes.length > 0 && region.drawnCount > 0 && region.status !== "drawing" && <div data-testid="studio-region-redraw"
        className="rounded-md border border-white/12 bg-white/[0.03] p-2.5">
        <button type="button" disabled={busy} onClick={actions.onRedrawAll}
          className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md border border-border-gold/50 px-3 text-sm text-border-gold disabled:opacity-35">
          <RefreshCw size={14} />全部重画</button>
        <p className="mt-1.5 text-[11px] leading-4 text-white/55">按现在的规则重写这一区的作画说明，再重画 {scenes.length} 张场景全景和 1 张地图块（约 {scenes.length + 1} 张图）。新图画好才换掉旧图。</p>
      </div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !dirty || !draft.name.trim()} onClick={() => onSave(draft)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border-gold/50 px-3 text-xs text-border-gold disabled:opacity-35">
          <Save size={14} />保存区域文字</button>
        {actions && <button type="button" disabled={busy || region.linked || !canRegenerate} onClick={() => actions.onRegenerate(draft)}
          data-testid="studio-regenerate-region" title={region.linked ? "先解除连接才能重新生成" : undefined}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-border-gold px-3 text-xs font-semibold text-black disabled:opacity-35">
          <RefreshCw size={14} className={actions.generating ? "animate-spin" : ""} />{scenes.length ? "重新生成区域" : "生成区域"}</button>}
      </div>
      {actions && scenes.length > 0 && <p className="text-[11px] leading-4 text-white/40">
        {region.linked ? "这个区域已经和别的区域连好，锁在原位。要移动、收起或重新生成，先解除连接。" : "重新生成会换掉这个区域的全部场景，按上面的区域介绍来。会调用一次文字模型。"}</p>}
      {actions && <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
        {region.linked
          ? <button type="button" disabled={busy} onClick={actions.onUnlink} data-testid="studio-unlink"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-white/15 px-3 text-xs text-white/75 disabled:opacity-35"><Unlink size={13} />解除连接</button>
          : <button type="button" disabled={busy} onClick={actions.onStow} data-testid="studio-stow"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-white/15 px-3 text-xs text-white/75 disabled:opacity-35"><Archive size={13} />收起到格子栏</button>}
      </div>}
      <div>
        <div className="mb-2 text-xs text-white/60">这个区域的场景</div>
        <div className="flex flex-col gap-1">
          {scenes.map(scene => <button key={scene.id} type="button" onClick={() => onSelectScene(scene.id)}
            className="flex min-h-9 items-center gap-2 rounded-md px-2 text-left text-sm text-white/80 hover:bg-white/6">
            <MapPin size={14} className={scene.imageUrl ? "text-emerald-300" : scene.briefReady ? "text-border-gold" : "text-white/30"} />
            <span className="min-w-0 flex-1 truncate">{scene.name}</span>
            <span className="text-[11px] text-white/40">{scene.imageUrl ? "已画" : scene.waitingFor ? `等${scene.waitingFor}` : scene.briefReady ? "文字好了" : "待写"}</span>
          </button>)}
          {!scenes.length && <p className="text-xs text-white/40">还没有场景。</p>}
        </div>
      </div>
    </div>
  );
}

export function StudioSceneInspector({ scene, regionName, busy, onSave, onBack, onOpenPanorama }: {
  scene: StudioScene;
  regionName: string;
  busy: boolean;
  onSave: (draft: StudioSceneDraft) => void;
  onBack: () => void;
  onOpenPanorama?: () => void;
}) {
  const [draft, setDraft, dirty] = useDraft(
    {
      name: scene.name,
      description: scene.description,
      imagePromptHint: scene.imagePromptHint,
      lightMode: scene.lightMode || "",
      fixedLight: scene.fixedLight || "",
    },
    scene.id,
  );
  return (
    <div className="space-y-4" data-testid="studio-scene-inspector">
      <div>
        <button type="button" onClick={onBack} className="text-[11px] text-sky-200/80 hover:text-sky-100">‹ {regionName}</button>
        <div className="mt-1 text-xs text-white/55">
          {scene.imageUrl ? "已画好" : scene.waitingFor ? `这里是去${scene.waitingFor}的路口，${scene.waitingFor}画好后会一起补上` : scene.briefReady ? "文字已写好 · 还没画" : "作画说明还没写"}
          {scene.imageUrl && scene.outdated && <span className="ml-2 text-amber-200">文字改过，图还是旧的</span>}
        </div>
      </div>
      {scene.imageUrl && onOpenPanorama && <button type="button" onClick={onOpenPanorama}
        className="group relative block w-full overflow-hidden rounded-md border border-white/12">
        <img src={scene.imageUrl} alt={scene.name} className="aspect-[2/1] w-full object-cover" />
        <span className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/80 to-transparent px-3 py-2 text-xs text-white">
          <Eye size={14} />进入场景（游戏画面，可走入口）</span>
      </button>}
      <label className="block text-xs text-white/60">场景名称
        <input aria-label="场景名称" value={draft.name} disabled={busy}
          onChange={event => setDraft({ ...draft, name: event.target.value })} className={field} />
      </label>
      <label className="block text-xs text-white/60">场景介绍
        <textarea aria-label="场景介绍" rows={5} value={draft.description} disabled={busy}
          onChange={event => setDraft({ ...draft, description: event.target.value })} className={field} />
      </label>
      <label className="block text-xs text-white/60">画面说明（画图时照这个画）
        <textarea aria-label="画面说明" rows={8} value={draft.imagePromptHint} disabled={busy}
          placeholder="还没写。搭建世界时会自动写。"
          onChange={event => setDraft({ ...draft, imagePromptHint: event.target.value })} className={field} />
      </label>
      <fieldset className="text-xs text-white/60">
        <legend>光照</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {([["", "跟随区域"], ["world", "跟着世界时间"], ["fixed", "封闭固定光"]] as const).map(([value, label]) => (
            <label key={value || "inherit"} className="flex items-center gap-1.5 text-white/75">
              <input
                type="radio"
                name={`scene-light-${scene.id}`}
                checked={draft.lightMode === value}
                disabled={busy}
                onChange={() => setDraft({ ...draft, lightMode: value })}
              />
              {label}
            </label>
          ))}
        </div>
        {draft.lightMode === "fixed" && (
          <textarea
            aria-label="场景固定的光"
            rows={2}
            value={draft.fixedLight}
            disabled={busy}
            placeholder="例：无窗地下室，光来自墙上的提灯和桌上的蜡烛"
            onChange={event => setDraft({ ...draft, fixedLight: event.target.value })}
            className={field}
          />
        )}
      </fieldset>
      <button type="button" disabled={busy || !dirty || !draft.name.trim()} onClick={() => onSave({
        name: draft.name,
        description: draft.description,
        imagePromptHint: draft.imagePromptHint,
        lightMode: draft.lightMode as "" | "world" | "fixed",
        fixedLight: draft.fixedLight,
      })}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border-gold/50 px-3 text-xs text-border-gold disabled:opacity-35">
        <Save size={14} />保存场景文字</button>
      {scene.imageUrl && <p className="text-[11px] leading-5 text-white/40">保存后已画的图不会自动重画。</p>}
    </div>
  );
}
