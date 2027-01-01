import React from "react";
import { Save, X } from "lucide-react";
import type { Scenario } from "../../types/game";
import { IllustratedMapBlueprintEditor } from "./IllustratedMapBlueprintEditor";
import { syncCreatorManualBlueprint } from "../../../shared/creatorManualBlueprint";
import { validateCreatorWorldEditStructure } from "../../../shared/creatorWorldEditValidation";
import { creatorWorldEditRevision } from "../../../shared/creatorWorldEdits";
import { removeCreatorMapContent } from "../../lib/creatorLocationEditing";

export function CreatorWorldContentEditor({ source, onSave, onClose }: {
  source: Scenario;
  onSave: (scenario: Scenario, revision: string) => void;
  onClose: () => void;
}) {
  const [baseline] = React.useState(() => structuredClone(source));
  const [draft, setDraft] = React.useState(() => structuredClone(source));
  const [view, setView] = React.useState<"overview" | "map">("map");
  const [error, setError] = React.useState("");
  const regionsOnly = !draft.presetLocations?.length;
  const set = <K extends "mapRegions" | "presetLocations" | "mapSpaces" | "mapPortals">(
    key: K,
  ): React.Dispatch<React.SetStateAction<NonNullable<Scenario[K]>>> => action => {
    setDraft(current => {
      const value = current[key] || [];
      return { ...current, [key]: typeof action === "function" ? action(value as NonNullable<Scenario[K]>) : action };
    });
  };
  const save = () => {
    try {
      const next = syncCreatorManualBlueprint(baseline, draft);
      if (next.mapRegions?.some(r => !r.name.trim()) || next.mapSpaces?.some(s => !s.name.trim())
        || next.presetLocations?.some(l => !l.name.trim())) throw new Error("名称不能为空。");
      const issues = validateCreatorWorldEditStructure(baseline, next);
      if (issues.length) throw new Error(issues.slice(0, 4).join("；"));
      onSave(next, creatorWorldEditRevision(baseline));
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，修改仍保留在当前窗口。");
    }
  };
  return <section role="dialog" aria-modal="true" aria-label="编辑世界"
    className="fixed inset-0 z-[80] flex min-h-0 flex-col bg-[#111315] text-white">
    <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/15 px-3 py-2">
      <h3 className="text-sm font-medium">编辑世界 · {draft.title}</h3>
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="flex min-h-8 items-center gap-1 px-2 text-xs text-white/60"><X size={15} />取消</button>
        <button type="button" onClick={save} className="flex min-h-8 items-center gap-1 rounded border border-emerald-300/30 bg-emerald-300/10 px-3 text-xs text-emerald-200"><Save size={15} />保存修改</button>
      </div>
    </header>
    <nav role="tablist" aria-label="世界内容" className="flex shrink-0 gap-4 border-b border-white/10 px-3">
      {([["overview", "世界概览"], ["map", "区域与场景"]] as const).map(([key, label]) =>
        <button type="button" role="tab" aria-selected={view === key} key={key} onClick={() => setView(key)}
          className={`min-h-10 border-b-2 px-1 text-xs ${view === key ? "border-sky-300 text-sky-200" : "border-transparent text-white/55"}`}>{label}</button>)}
    </nav>
    {error && <p role="alert" className="max-h-24 shrink-0 overflow-auto border-b border-red-300/20 px-3 py-2 text-xs text-red-200">{error}</p>}
    {view === "overview" ? <div className="min-h-0 flex-1 overflow-auto p-4">
      <div className="mx-auto max-w-3xl space-y-4">
        <label className="block text-xs text-white/60">世界名称<input value={draft.title}
          onChange={e => setDraft(d => ({ ...d, title: e.target.value }))}
          className="mt-1 block w-full border border-white/15 bg-black/20 p-2 text-sm text-white" /></label>
        {([["wish", "世界想法"], ["planText", "世界概览"], ["worldSpaceStructure", "空间与层级"], ["worldCharacterStructure", "人物构成"]] as const).map(([key, label]) =>
          <label key={key} className="block text-xs text-white/60">{label}<textarea rows={5} value={draft.creativeBrief?.[key] || ""}
            onChange={e => setDraft(d => ({ ...d, creativeBrief: { ...d.creativeBrief, [key]: e.target.value } }))}
            className="mt-1 block w-full resize-y border border-white/15 bg-black/20 p-2 text-sm leading-6 text-white" /></label>)}
      </div>
    </div> : <div className="flex min-h-0 flex-1 flex-col overflow-auto">
      <IllustratedMapBlueprintEditor regionPlanningOnly={regionsOnly} tiles={draft.illustratedRegionMaps}
        regions={draft.mapRegions || []} setRegions={set("mapRegions")}
        locations={draft.presetLocations || []} setLocations={set("presetLocations")}
        spaces={draft.mapSpaces || []} setSpaces={set("mapSpaces")}
        portals={draft.mapPortals || []} setPortals={set("mapPortals")}
        characterRoster={draft.creativeBrief?.characterRoster || []}
        setCharacterRoster={action => setDraft(d => ({ ...d, creativeBrief: { ...d.creativeBrief,
          characterRoster: typeof action === "function" ? action(d.creativeBrief?.characterRoster || []) : action } }))}
        itemDefinitions={draft.itemDefinitions || []} playerStatusItems={draft.statusPanel?.items || []}
        onRemoveContent={(regionIds, locationIds, spaceIds) => setDraft(d => removeCreatorMapContent(d, regionIds, locationIds, spaceIds).scenario)}
      />
    </div>}
  </section>;
}
