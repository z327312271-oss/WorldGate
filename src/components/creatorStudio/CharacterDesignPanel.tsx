import { useState, useRef } from "react";
import type { GameSettings } from "../../config/defaultSettings";
import type { Scenario, ScenarioCharacterProfile } from "../../types/game";
import { generateCharacterDesignImage } from "../../lib/api";
import { getCharacterReferenceDisplayImage } from "../../lib/characterDossiers";
import { isCreatorCharacterDesignConfirmed } from "../../lib/creatorCharacterApproval";
import { characterResearchReceipt, creatorCharacterResearch, getScenarioCharacterSelectedReferenceId, getScenarioCharacterAvatarImage } from "../../lib/creatorCharacterArt";

export function CharacterDesignPanel({ scenario, settings, draft, update, busy, onStatus, approveId, onApprove }: {
  scenario: Scenario;
  settings: GameSettings;
  draft: ScenarioCharacterProfile;
  update: (patch: Partial<ScenarioCharacterProfile>) => void;
  busy: boolean;
  approveId: string;
  onApprove: (id: string) => void;
  onStatus: (status: { loading: boolean; error?: string }) => void;
}) {
  const [previewId, setPreviewId] = useState("");
  const running = useRef(false);
  const options = creatorCharacterResearch(scenario, draft);
  const refs = draft.referenceImages || [];
  const selected = getScenarioCharacterSelectedReferenceId(draft);
  const ref = refs.find(r => r.id === previewId) || refs.find(r => r.id === selected);
  const confirmed = ref?.id === selected && isCreatorCharacterDesignConfirmed(draft, selected);
  const image = getCharacterReferenceDisplayImage(ref) || getScenarioCharacterAvatarImage(draft);
  const enabled = scenario.creativeBrief?.allowWebSearch !== false;
  async function draw() {
    if (running.current || busy || !draft.name.trim()) return;
    running.current = true;
    onStatus({ loading: true });
    try {
      const { referenceImage } = await generateCharacterDesignImage({ settings, activeScenario: scenario, characterProfile: draft, ...options });
      update({ referenceImages: [...refs, referenceImage] });
      setPreviewId(referenceImage.id);
      onStatus({ loading: false });
    } catch (error) {
      onStatus({ loading: false, error: (error as Error).message || "人设图生成失败。" });
    } finally {
      running.current = false;
    }
  }
  return <section className="flex gap-4 rounded-lg border border-white/10 p-3 text-xs text-white/70" data-testid="studio-character-art">
    {image && <img className="h-40 w-28 shrink-0 rounded bg-black/20 object-contain" alt={`${draft.name}的人设图`} src={image} />}
    <div className="grid min-w-0 flex-1 content-center gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !draft.name.trim()} onClick={() => void draw()}
          className="rounded border border-border-gold/40 px-3 py-2 text-border-gold disabled:opacity-40">
          {running.current ? "正在生成人设图…" : refs.length ? "再画一张人设图" : "生成人设图"}</button>
        <label>联网找图 <select className="rounded bg-[#15191e] p-1" disabled={busy || !enabled}
          value={draft.characterDesignWebResearch == null ? "auto" : draft.characterDesignWebResearch ? "yes" : "no"}
          onChange={e => update({ characterDesignWebResearch: e.target.value === "auto" ? undefined : e.target.value === "yes" })}>
          <option value="auto">自动</option><option value="yes">开启</option><option value="no">关闭</option>
        </select></label>
      </div>
      <p className="leading-5 text-white/50">{!enabled ? "本世界已关闭联网。" : !options.webResearch ? "会使用档案和已有素材。" : draft.characterDesignWebResearch ? "会重新联网找图并核对。" : "自动找图，近期核对过的图会沿用。选“开启”可重新查找。"}绘制会调用图片模型。保存人物后才保留新图和主图选择。</p>
      {refs.length > 1 && <div className="flex flex-wrap gap-1">{refs.map((r, i) => <button key={r.id} type="button"
        className={`rounded border px-2 py-1 ${r === ref ? "border-border-gold text-border-gold" : "border-white/10"}`}
        onClick={() => setPreviewId(r.id)}>{r.id === approveId ? "待保存主图" : r.id === selected ? "主图" : `候选 ${i + 1}`}</button>)}</div>}
      {ref?.image && <div className="flex flex-wrap items-center gap-2">
        {approveId === ref.id ? <span>保存后将用这张主图制作立绘</span> : confirmed && !approveId ? <span>已确认主图</span> :
          <button type="button" disabled={busy} className="rounded border border-border-gold/40 px-2 py-1 text-border-gold disabled:opacity-40"
            onClick={() => onApprove(ref.id)}>确认用这张主图</button>}
        {approveId && <button type="button" disabled={busy} className="text-white/55 underline" onClick={() => onApprove("")}>撤销选择</button>}
      </div>}
      {ref && <p>{characterResearchReceipt(ref)}</p>}
      {!!ref?.researchSources?.length && <details><summary className="cursor-pointer">查看资料来源（{ref.researchSources.length}）</summary>
        {ref.researchSources.filter(s => /^https?:\/\//i.test(s.url)).map(s => <a key={s.url} className="mt-1 block truncate text-sky-200" href={s.url} target="_blank" rel="noreferrer">{s.title || s.url}</a>)}</details>}
    </div>
  </section>;
}
