import { useEffect, useMemo, useState } from "react";
import { CharacterDesignPanel } from "./creatorStudio/CharacterDesignPanel";
import { createPortal } from "react-dom";
import { Clock3, Plus, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import type { GameSettings } from "../config/defaultSettings";
import { generateCharacterDossier } from "../lib/api";
import { composeCharacterAppearanceText, composeCharacterSettingText } from "../lib/characterDossiers";
import { createInitialCharacterStatusValues, normalizeStatusPanel } from "../lib/statusPanel";
import type { Scenario, ScenarioCharacterProfile } from "../types/game";

type CharacterDossierComposerProps = {
  key?: string;
  open: boolean;
  creatorArt?: boolean;
  scenario: Scenario;
  settings: GameSettings;
  initialProfile?: ScenarioCharacterProfile | null;
  onClose: () => void;
  onSave: (profile: ScenarioCharacterProfile, approveId?: string) => void;
};

const fieldClass =
  "rounded-md border border-white/10 bg-black/35 px-3 py-2 text-[12px] text-white outline-none placeholder:text-white/25 focus:border-border-gold/45";
const textareaClass = `${fieldClass} min-h-[84px] resize-y leading-relaxed`;

function emptyProfile(initial?: ScenarioCharacterProfile | null): ScenarioCharacterProfile {
  const appearance = composeCharacterAppearanceText(initial);
  const characterSetting = composeCharacterSettingText(initial);
  return {
    id: initial?.id || `character_${Date.now()}`,
    name: initial?.name || "",
    aliases: initial?.aliases || "",
    age: initial?.age || "",
    gender: initial?.gender || "",
    heightCm: initial?.heightCm || initial?.portraitStageSettings?.heightCm || 170,
    identity: initial?.identity || initial?.role || "",
    role: initial?.role || initial?.identity || "",
    description: initial?.description || characterSetting,
    characterSetting,
    appearance,
    visualPrompt: appearance,
    personality: initial?.personality || "",
    speakingStyle: initial?.speakingStyle || "",
    speechExamples: initial?.speechExamples || [],
    dossierNotes: initial?.dossierNotes || "",
    presenceRules: initial?.presenceRules || "",
    appearanceRules: initial?.appearanceRules || "",
    mobilityMode: initial?.mobilityMode || "mobile",
    coreSchedule: initial?.coreSchedule || [],
    importance: initial?.importance || "promoted",
    statusValues: initial?.statusValues,
  };
}

function minuteToTime(value: number) {
  const minute = Math.max(0, Math.min(1439, Math.round(Number(value) || 0)));
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function timeToMinute(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return Math.max(0, Math.min(1439, (Number(hour) || 0) * 60 + (Number(minute) || 0)));
}

function createProfileDraft(
  scenario: Scenario,
  initial?: ScenarioCharacterProfile | null,
  creatorArt?: boolean,
) {
  return {
    ...emptyProfile(initial),
    ...(creatorArt && initial ? {
      referenceImages: initial.referenceImages, designReferenceImages: initial.designReferenceImages,
      portraitVariants: initial.portraitVariants, artProfile: initial.artProfile,
      characterDesignWebResearch: initial.characterDesignWebResearch, characterDesignResearchMode: initial.characterDesignResearchMode,
    } : {}),
    statusValues: createInitialCharacterStatusValues(scenario, initial?.statusValues),
  };
}

export function CharacterDossierComposer({
  open,
  creatorArt,
  scenario,
  settings,
  initialProfile,
  onClose,
  onSave,
}: CharacterDossierComposerProps) {
  const [request, setRequest] = useState("");
  const [revision, setRevision] = useState("");
  const [draft, setDraft] = useState<ScenarioCharacterProfile>(() => createProfileDraft(scenario, initialProfile, creatorArt));
  const [approveId, setApproveId] = useState("");
  const [status, setStatus] = useState<{ loading: boolean; error?: string }>({ loading: false });

  useEffect(() => {
    if (!open) return;
    setRequest(initialProfile ? `整理并补全“${initialProfile.name}”的人物设定。` : "");
    setRevision("");
    setApproveId("");
    setDraft(createProfileDraft(scenario, initialProfile, creatorArt));
    setStatus({ loading: false });
  }, [initialProfile, open, scenario, creatorArt]);

  const characterStatusItems = useMemo(
    () => normalizeStatusPanel(scenario).items.filter(
      (item) => item.group === "character" && item.type === "number",
    ),
    [scenario],
  );
  const rosterEntry = useMemo(
    () => scenario.creativeBrief?.characterRoster?.find((entry) =>
      entry.id === draft.id || entry.name.trim().toLocaleLowerCase() === draft.name.trim().toLocaleLowerCase(),
    ),
    [draft.id, draft.name, scenario.creativeBrief?.characterRoster],
  );
  const assignedLocationIds = useMemo(
    () => new Set([
      rosterEntry?.primaryLocationId,
      ...(rosterEntry?.frequentLocationIds || []),
    ].filter((locationId): locationId is string => Boolean(locationId))),
    [rosterEntry],
  );
  const assignedLocations = useMemo(
    () => (scenario.presetLocations || []).filter((location) =>
      rosterEntry ? assignedLocationIds.has(location.id) : true,
    ),
    [assignedLocationIds, rosterEntry, scenario.presetLocations],
  );
  const invalidCoreScheduleIds = useMemo(
    () => new Set((draft.coreSchedule || [])
      .filter((item) => rosterEntry && !assignedLocationIds.has(item.locationId))
      .map((item) => item.id)),
    [assignedLocationIds, draft.coreSchedule, rosterEntry],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !status.loading) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open, status.loading]);

  if (!open) return null;

  const runGeneration = async () => {
    if (!request.trim() && !draft.name.trim()) {
      setStatus({ loading: false, error: "先写一句你希望创建什么人物。" });
      return;
    }
    setStatus({ loading: true });
    try {
      const result = await generateCharacterDossier({
        settings,
        activeScenario: scenario,
        request,
        revision,
        currentProfile: draft,
        allowWebSearch: scenario.creativeBrief?.allowWebSearch !== false,
      });
      const generated = result.profile;
      const nextAppearance = composeCharacterAppearanceText(generated);
      const nextSetting = composeCharacterSettingText(generated);
      setDraft((current) => ({
        ...current,
        ...generated,
        ...(creatorArt ? { referenceImages: current.referenceImages, designReferenceImages: current.designReferenceImages,
          portraitVariants: current.portraitVariants, artProfile: current.artProfile,
          characterDesignWebResearch: current.characterDesignWebResearch, characterDesignResearchMode: current.characterDesignResearchMode } : {}),
        id: current.id,
        appearance: nextAppearance || current.appearance,
        visualPrompt: nextAppearance || current.visualPrompt,
        characterSetting: nextSetting || current.characterSetting,
        description: generated.description || nextSetting || current.description,
      }));
      setRevision("");
      setStatus({ loading: false });
    } catch (error) {
      setStatus({ loading: false, error: (error as Error).message || "人物设定生成失败。" });
    }
  };

  const update = (patch: Partial<ScenarioCharacterProfile>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const updateCoreSchedule = (
    id: string,
    patch: Partial<NonNullable<ScenarioCharacterProfile["coreSchedule"]>[number]>,
  ) => update({
    coreSchedule: (draft.coreSchedule || []).map((item) => item.id === id ? { ...item, ...patch } : item),
  });

  return createPortal(
    <div className="fixed inset-0 z-[240] flex items-center justify-center bg-black/72 p-3 backdrop-blur-sm" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="character-dossier-composer-title"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-border-gold/28 bg-[#0b0d10] shadow-[0_24px_80px_rgba(0,0,0,0.72)]"
        data-testid="character-dossier-composer"
      >
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h2 id="character-dossier-composer-title" className="text-sm font-semibold text-white/88">
              {initialProfile ? "修改人物设定" : "添加新人物"}
            </h2>
            <p className="mt-0.5 text-[11px] text-white/38">先确定人物，再继续制作参考图、立绘和主要活动地点。</p>
          </div>
          <button type="button" onClick={onClose} disabled={status.loading} className="p-2 text-white/45 hover:text-white disabled:opacity-35" title="关闭">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="overflow-y-auto p-4">
          <div className="grid gap-3">
            <label className="grid gap-1 text-[11px] text-white/48">
              你希望这个人物是什么样
              <textarea
                value={request}
                onChange={(event) => setRequest(event.target.value)}
                className={textareaClass}
                placeholder="例如：一个住在边境车站、看起来冷淡但非常熟悉旧线路的维修员。"
                data-testid="character-dossier-request"
              />
            </label>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void runGeneration()}
                disabled={status.loading}
                className="inline-flex h-9 items-center gap-2 rounded-md border border-border-gold/30 bg-border-gold/12 px-3 text-[12px] font-semibold text-border-gold hover:border-border-gold/55 disabled:opacity-45"
                data-testid="character-dossier-generate"
              >
                {status.loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {initialProfile || draft.name ? "AI 整理设定" : "生成设定"}
              </button>
            </div>

            {creatorArt && <CharacterDesignPanel scenario={scenario} settings={settings} draft={draft} update={update}
              approveId={approveId} onApprove={setApproveId} busy={status.loading} onStatus={setStatus} />}
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_130px]">
              <label className="grid gap-1 text-[11px] text-white/55">
                人物名
                <input
                  value={draft.name}
                  onChange={(event) => update({ name: event.target.value })}
                  className={fieldClass}
                  placeholder="角色名字"
                  data-testid="character-dossier-draft-name"
                />
              </label>
              <label className="grid gap-1 text-[11px] text-white/55">
                身高（cm）
                <input
                  type="number"
                  min={100}
                  max={240}
                  value={draft.heightCm || 170}
                  onChange={(event) => update({ heightCm: Math.max(100, Math.min(240, Number(event.target.value) || 170)) })}
                  className={fieldClass}
                  placeholder="170"
                  data-testid="character-dossier-draft-height"
                />
              </label>
            </div>
            <div className="grid gap-3">
              <label className="grid gap-1 text-[11px] text-white/55">
                <span>
                  角色外貌
                  <span className="ml-1.5 text-white/32">给图片模型看，决定长相、发型与衣着</span>
                </span>
                <textarea
                  rows={3}
                  value={draft.appearance || draft.visualPrompt || ""}
                  onChange={(event) => update({ appearance: event.target.value, visualPrompt: event.target.value })}
                  placeholder="描述外观、发型、衣着与随身特征…"
                  className={textareaClass}
                  data-testid="character-dossier-draft-appearance"
                />
              </label>
              <label className="grid gap-1 text-[11px] text-white/55">
                <span>
                  角色设定
                  <span className="ml-1.5 text-white/32">给文字模型看，自由写身份、性格、口吻、经历或直接粘贴酒馆角色卡</span>
                </span>
                <textarea
                  rows={7}
                  value={draft.characterSetting ?? composeCharacterSettingText(draft)}
                  onChange={(event) =>
                    update({
                      characterSetting: event.target.value,
                      description: event.target.value,
                    })
                  }
                  placeholder="自由写人物身份、性格、口吻、习惯、关系与背景…"
                  className={`${textareaClass} min-h-[168px]`}
                  data-testid="character-dossier-draft-setting"
                />
              </label>
            </div>
            <section className="border-t border-white/10 pt-3" data-testid="character-core-schedule-editor">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-white/72"><Clock3 className="h-3.5 w-3.5" />核心作息</h3>
                  <p className="mt-1 text-[11px] leading-5 text-white/38">固定事务需要到场，偏好可以放弃。没安排的时间自由活动。</p>
                </div>
                <button
                  type="button"
                  disabled={!assignedLocations.length}
                  onClick={() => {
                    const id = `core_${Date.now().toString(36)}`;
                    update({
                      coreSchedule: [
                        ...(draft.coreSchedule || []),
                        {
                          id,
                          startMinute: 23 * 60,
                          endMinute: 6 * 60,
                          locationId: assignedLocations[0]?.id || "",
                          activity: "回到住处休息",
                        },
                      ],
                    });
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 border border-white/12 bg-white/[0.04] px-2.5 text-[11px] text-white/68 hover:border-border-gold/30 hover:text-border-gold disabled:opacity-35"
                >
                  <Plus className="h-3.5 w-3.5" />增加安排
                </button>
              </div>
              <div className="mt-2 divide-y divide-white/8 border-y border-white/8">
                {(draft.coreSchedule || []).map((item) => {
                  const invalidLocation = invalidCoreScheduleIds.has(item.id);
                  return (
                    <div key={item.id} className={`grid gap-2 py-2 md:grid-cols-[80px_104px_16px_104px_minmax(105px,0.8fr)_minmax(110px,1fr)_32px] md:items-center ${invalidLocation ? "bg-red-500/[0.05]" : ""}`}>
                      <select value={item.kind || "job"} onChange={(event) => updateCoreSchedule(item.id, { kind: event.target.value === "gravity" ? "gravity" : "job" })} className={fieldClass} aria-label="作息类型">
                        <option value="job">固定</option>
                        <option value="gravity">偏好</option>
                      </select>
                      <input type="time" value={minuteToTime(item.startMinute)} onChange={(event) => updateCoreSchedule(item.id, { startMinute: timeToMinute(event.target.value) })} className={fieldClass} aria-label="开始时间" />
                      <span className="hidden text-center text-white/28 md:block">至</span>
                      <input type="time" value={minuteToTime(item.endMinute)} onChange={(event) => updateCoreSchedule(item.id, { endMinute: timeToMinute(event.target.value) })} className={fieldClass} aria-label="结束时间" />
                      <select value={item.locationId} onChange={(event) => updateCoreSchedule(item.id, { locationId: event.target.value })} className={`${fieldClass} ${invalidLocation ? "border-red-300/45 text-red-100" : ""}`} aria-label="活动地点">
                        {invalidLocation && <option value={item.locationId}>原场景已取消，请重新选择</option>}
                        {assignedLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                      </select>
                      <input value={item.activity} onChange={(event) => updateCoreSchedule(item.id, { activity: event.target.value })} className={fieldClass} placeholder="做什么" aria-label="活动内容" />
                      <button type="button" onClick={() => update({ coreSchedule: (draft.coreSchedule || []).filter((candidate) => candidate.id !== item.id) })} className="flex h-8 w-8 items-center justify-center text-white/38 hover:text-red-200" title="删除安排" aria-label="删除安排"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  );
                })}
                {!draft.coreSchedule?.length && <div className="py-3 text-[11px] text-white/32">没有固定安排：这个人物全天按活动地点偏好自由行动。</div>}
              </div>
              {!assignedLocations.length && <p className="mt-2 text-[11px] text-amber-100/55">先在第三步给人物登记活动场景，才能添加核心作息。</p>}
              {invalidCoreScheduleIds.size > 0 && <p className="mt-2 text-[11px] text-red-200/75">有 {invalidCoreScheduleIds.size} 段核心作息指向第三步已经取消的活动场景。请重新选择地点或删除安排后再保存。</p>}
            </section>
            {characterStatusItems.length > 0 ? (
              <section className="border-t border-white/10 pt-3">
                <h3 className="text-[12px] font-semibold text-white/72">角色初始数值</h3>
                <p className="mt-1 text-[11px] text-white/38">沿用世界卡的共享定义，只设置这个人物第一次登场时的初值。</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {characterStatusItems.map((item) => (
                    <label key={item.id} className="grid gap-1 text-[11px] text-white/48">
                      <span>{item.label} <span className="text-white/28">{item.min} 至 {item.max}</span></span>
                      <input
                        type="number"
                        min={item.min}
                        max={item.max}
                        step={item.step}
                        value={Number(draft.statusValues?.[item.id] ?? item.initialValue ?? 0)}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          if (!Number.isFinite(value)) return;
                          update({
                            statusValues: {
                              ...(draft.statusValues || {}),
                              [item.id]: Math.max(
                                Number(item.min ?? value),
                                Math.min(Number(item.max ?? value), value),
                              ),
                            },
                          });
                        }}
                        className={fieldClass}
                        data-testid={`character-status-${item.id}`}
                      />
                    </label>
                  ))}
                </div>
              </section>
            ) : null}
            <label className="grid gap-1 text-[11px] text-white/48">
              还想让 AI 怎么改
              <textarea value={revision} onChange={(event) => setRevision(event.target.value)} className={`${textareaClass} min-h-[64px]`} placeholder="例如：不要神秘身世，把弱点写得更具体，说话再直白一点。" />
            </label>
            {status.error ? <p className="text-[12px] text-red-200/85">{status.error}</p> : null}
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-white/10 px-4 py-3">
          <button type="button" onClick={onClose} disabled={status.loading} className="h-9 px-3 text-[12px] text-white/52 hover:text-white">取消</button>
          <button
            type="button"
            onClick={() => {
              try { onSave(draft, approveId || undefined); }
              catch (error) { setStatus({ loading: false, error: (error as Error).message || "人物保存失败。" }); }
            }}
            disabled={status.loading || !draft.name.trim() || invalidCoreScheduleIds.size > 0}
            className="h-9 rounded-md bg-border-gold px-4 text-[12px] font-semibold text-black hover:bg-[#f0d28a] disabled:opacity-40"
            data-testid="character-dossier-save"
          >
            保存人物
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
