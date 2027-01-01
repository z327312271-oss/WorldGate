import { useCreatorStyleSamples } from "../../hooks/useCreatorStyleSamples";
import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, ArrowRight, BookOpen, Check, Compass, Globe, Image as ImageIcon, LoaderCircle, MessageCircle, Pencil, RotateCcw, Save, X } from "lucide-react";
import type { GameSettings } from "../../config/defaultSettings";
import type { Scenario } from "../../types/game";
import { finalizeCreatorPlanningWorld, generateCreatorConceptImage, sendCreatorAssistantMessage } from "../../lib/api";
import { isLocalScenarioLibraryConflictError, waitForLocalScenarioLibrarySave } from "../../lib/localProjectStorage";
import { applyCreatorPlanningReply, confirmCreatorInterview, confirmCreatorPlanningCatalog, editCreatorPlanningDraft,
  creatorPlanningNeedsSync, creatorPlanningScope, creatorPlanningStylePreview, sendCreatorPlanningMessage, upgradeCreatorInterview,
  type CreatorInterview as Interview, type CreatorPlanningSession as Planning } from "../../../shared/creatorInterview";
import "./creatorPlanning.css";
import { CreatorPlanningDocument, PlanningResearch, PlanningText } from "./CreatorPlanningDocument";
import { loadCreatorPlanningDraft, saveCreatorPlanningDraft } from "./creatorPlanningDraft";
import { creatorPlanningSourceKey, currentCreatorFinalization, finalizedPlanningWorld } from "../../../shared/creatorPlanningFinalization";
import { creatorPlanningPlaces } from "../../../shared/creatorPlanningDocument";
import { EMPTY_CREATOR_SETUP_FIELDS, creatorSetupChangeMessage, creatorSetupFieldsFromSuggestion, creatorSetupFirstMessage,
  type CreatorSetupFields } from "../../../shared/creatorSetupFields";
import { CreatorSetupFieldsForm } from "./CreatorSetupFields";
import { summarizeStudioError } from "../creatorStudio/studioErrors";

const PlanningConnections = React.lazy(() => import("./CreatorPlanningConnections"));
// The 360° viewer is heavy; load it only when the player opens the style sample.
const PanoramaViewer = React.lazy(() => import("../PanoramaViewer").then(module => ({ default: module.PanoramaViewer })));

/** Full-screen 360° look at the style-sample panorama, the same way the game shows scenes. */
function StyleSamplePanorama({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return <div className="wp-pano-overlay" role="dialog" aria-modal="true" aria-label="画风示意全景" data-testid="studio-style-sample-360">
    <div className="wp-pano-stage"><React.Suspense fallback={<div className="wp-pano-loading"><LoaderCircle size={18} className="wp-spin" />正在打开全景…</div>}>
      <PanoramaViewer src={src} resetKey={src} motionIntensity="off" lookMode="drag" />
    </React.Suspense></div>
    <div className="wp-pano-bar"><span>拖动转头看一圈，滚轮缩放。图里的地方不会加进世界。</span>
      <button type="button" className="wp-pano-close" aria-label="关闭全景" onClick={onClose}><X size={18} /></button></div>
  </div>;
}

function planningError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (isLocalScenarioLibraryConflictError(error)) return "保存暂时中断。你的输入还在这里，保存草稿后就能继续。";
  return /timeout|timed out|超时/i.test(message) ? "这次回复等得有点久。你的想法仍在本页，可以重试。"
    : /valid JSON|Zod|invalid_type/i.test(message) ? "这次草案没有整理完整。你的对话和上一版草案仍在本页，可以重试。"
      : /联网文字任务失败|连续3次文字请求未完成/i.test(message) ? "这次联网服务没有完成回复。你的对话和草案仍在，可以重试；也可以关闭「联网」后继续整理。"
      : /Failed to fetch|NetworkError/i.test(message) ? "暂时连接不上服务。你的输入仍在本页，可以稍后重试。" : message;
}
/** RULES R1 (2026-11-15): a fan world looks up the source work by default; the player's own 「联网」 choice always wins. */
function withFanworkSearch(state: Planning, fanwork: boolean): Planning {
  if (state.webSearchChosen || state.allowWebSearch === fanwork) return state;
  return { ...state, allowWebSearch: fanwork };
}
export type CreatorInterviewHandle = { flush: () => Promise<void>; save: () => Promise<void> };
export const CreatorInterview = React.forwardRef<CreatorInterviewHandle, {
  scenario: Scenario; settings: GameSettings;
  onSave: (state: Interview) => void; onConfirm: (state: Interview) => Promise<void>;
  onRecover: (state: Interview, forceCopy?: boolean) => Promise<boolean>;
  /** RULES G39: called once when 「搭建世界」 starts, so the world-settings call can run alongside organizing. */
  onBuildStart?: (state: Interview) => void;
  recoveryNotice?: string; resumeAfterRecovery?: boolean; onRecoveryResumed: () => void;
  /** RULES G25/G26: same editor layout as existing worlds — canvas middle, chat right, one build button. */
  layout?: "classic" | "studio";
}>(function CreatorInterview({ scenario, settings, onSave, onConfirm, onRecover, onBuildStart, recoveryNotice, resumeAfterRecovery, onRecoveryResumed, layout = "classic" }, ref) {
  const studio = layout === "studio";
  const [initial] = useState(() => {
    const baseline = upgradeCreatorInterview(scenario.creativeBrief?.creatorInterview);
    try { return { baseline, ...loadCreatorPlanningDraft(window.sessionStorage, scenario.id, baseline), error: "" }; }
    catch { return { baseline, state: baseline, recovery: undefined, error: "之前暂存的草稿暂时无法读取。当前显示工程中已保存的内容。" }; }
  });
  const [state, setState] = useState<Planning>(initial.state);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [finalizing, setFinalizing] = useState("");
  const [saved, setSaved] = useState<false | "draft" | "project">(initial.state !== initial.baseline ? "draft" : false), [editing, setEditing] = useState(false);
  const [draftError, setDraftError] = useState(initial.error);
  const [recoveryDraft, setRecoveryDraft] = useState(initial.recovery);
  const baseline = useRef(initial.baseline), closing = useRef(false);
  const [saveConflict, setSaveConflict] = useState(false);
  const [pane, setPane] = useState<"chat" | "plan">("chat");
  const latest = useRef(state), callbacks = useRef({ onSave, onConfirm, onRecover, onRecoveryResumed }), request = useRef(0);
  const recovering = useRef(false);
  const previewing = useRef(false);
  const running = useRef(false), submitting = useRef(false), mounted = useRef(true);
  const finalizeAbort = useRef<AbortController | null>(null);
  const chatScroll = useRef<HTMLDivElement>(null), followChat = useRef(true), composer = useRef<HTMLTextAreaElement>(null);
  const paperScroll = useRef<HTMLDivElement>(null);
  callbacks.current = { onSave, onConfirm, onRecover, onRecoveryResumed, onBuildStart };
  const reportError = (err: unknown) => {
    if (!mounted.current) return;
    const conflict = isLocalScenarioLibraryConflictError(err);
    setSaveConflict(conflict); if (conflict) setSaved(false);
    setError(planningError(err));
  };
  const stageDraft = (next: Planning) => {
    try {
      saveCreatorPlanningDraft(window.sessionStorage, scenario.id, baseline.current, next, recoveryDraft);
      if (mounted.current) setDraftError(""); return true;
    } catch {
      if (mounted.current) setDraftError("草稿暂存失败，输入仍在本页。请先复制文字，或关闭此页尝试保存到工程。"); return false;
    }
  };
  const change = (next: Planning) => {
    if (closing.current) return;
    latest.current = next;
    setSaved(stageDraft(next) ? "draft" : false); setState(next);
  };
  const persist = async (next: Planning) => {
    if (next === baseline.current) {
      await waitForLocalScenarioLibrarySave();
      if (mounted.current && latest.current === next) setSaved("project");
      return;
    }
    callbacks.current.onSave(next);
    await waitForLocalScenarioLibrarySave();
    baseline.current = next;
    // Saving an earlier snapshot must retain anything typed while that save was in flight.
    stageDraft(latest.current);
    if (mounted.current && latest.current === next) { setSaved("project"); setSaveConflict(false); }
  };
  React.useImperativeHandle(ref, () => ({ save: async () => {
    try { if (closing.current) await waitForLocalScenarioLibrarySave(); else await persist(latest.current); }
    catch (err) { reportError(err); throw err; }
  }, flush: async () => {
    try {
      if (closing.current) throw new Error("正在保存并关闭，请稍等片刻。");
      if (recovering.current) throw new Error("正在保存草稿，请稍等片刻。");
      if (submitting.current) throw new Error("正在启动世界生成，请稍等片刻。");
      closing.current = true;
      finalizeAbort.current?.abort();
      request.current += 1; running.current = true; previewing.current = false; setBusy(true);
      await persist(latest.current);
    } catch (err) { reportError(err); throw err; }
    finally { closing.current = false; running.current = false; if (mounted.current) setBusy(false); }
  } }));
  useEffect(() => {
    mounted.current = true;
    const warn = (event: BeforeUnloadEvent) => {
      if (latest.current === baseline.current) return;
      event.preventDefault(); event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => { mounted.current = false; request.current += 1; finalizeAbort.current?.abort(); window.removeEventListener("beforeunload", warn); };
  }, []);
  useEffect(() => {
    if (followChat.current && chatScroll.current) chatScroll.current.scrollTop = chatScroll.current.scrollHeight;
  }, [state.messages.length, busy]);
  useEffect(() => {
    if (pane !== "chat" || !state.focusPath) return;
    const frame = window.requestAnimationFrame(() => composer.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [pane, state.focusPath]);

  const ask = async (next: Planning) => {
    if (running.current || !next.pendingMessageId) return;
    running.current = true; setBusy(true); setError(""); setEditing(false);
    const token = ++request.current, messageId = next.pendingMessageId;
    change(next);
    try {
      await persist(next);
      if (!mounted.current || token !== request.current) return;
      const result = await sendCreatorAssistantMessage({
        mode: "interview", message: next.messages.find(message => message.id === messageId)?.content || "继续整理当前世界草案。", activeStep: 1,
        creatorSession: { version: 1, messages: [], updatedAt: Date.now() },
        scenario: { ...scenario, creativeBrief: { ...scenario.creativeBrief, creatorInterview: next } }, settings, allowWebSearch: next.allowWebSearch,
      });
      if (!mounted.current || token !== request.current) return;
      if (!result.interview) throw new Error("没有收到完整的回复，你可以重试这一轮。");
      const replied = applyCreatorPlanningReply(latest.current, messageId, result.interview, result.planningResearch);
      const updated = replied.suggestion?.worldSourceMode === "fanwork" ? withFanworkSearch(replied, true) : replied;
      change(updated); await persist(updated);
    } catch (err) { if (mounted.current && token === request.current) reportError(err); }
    finally { if (mounted.current && token === request.current) { running.current = false; setBusy(false); } }
  };
  const recover = async (snapshot = latest.current, forceCopy = false) => {
    if (running.current) return;
    recovering.current = true; running.current = true; setBusy(true); setError("");
    try {
      const reopened = await callbacks.current.onRecover(snapshot, forceCopy);
      if (forceCopy) {
        saveCreatorPlanningDraft(window.sessionStorage, scenario.id, baseline.current, latest.current);
        if (mounted.current) setRecoveryDraft(undefined);
      }
      if (!mounted.current || reopened) return;
      baseline.current = snapshot; stageDraft(latest.current);
      setSaved("project"); setSaveConflict(false);
      recovering.current = false; running.current = false;
      if (snapshot.pendingMessageId) await ask(snapshot);
    } catch (err) {
      if (mounted.current) { setSaveConflict(true); setError(planningError(err)); }
    } finally {
      recovering.current = false; running.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  useEffect(() => {
    if (!resumeAfterRecovery) return;
    const timer = window.setTimeout(() => {
      callbacks.current.onRecoveryResumed();
      if (latest.current.pendingMessageId) void ask(latest.current);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [resumeAfterRecovery]);
  const send = (content?: string) => {
    if (running.current || saveConflict) return;
    try {
      followChat.current = true;
      void ask(sendCreatorPlanningMessage({ ...latest.current, draft: content ?? latest.current.draft }, crypto.randomUUID()));
    } catch (err) { reportError(err); }
  };
  // RULES G30 (revised 2026-11-13): before the first message the fields ride along with the free text.
  const submit = () => {
    const current = latest.current;
    if (current.messages.length) { send(); return; }
    const content = creatorSetupFirstMessage(current.draft, (current.setupFields || EMPTY_CREATOR_SETUP_FIELDS) as CreatorSetupFields);
    if (content) send(content);
  };
  const commit = async () => {
    if (running.current) return;
    try {
      const confirmed = confirmCreatorInterview(latest.current);
      finalizedPlanningWorld(confirmed);
      if (!currentCreatorFinalization(confirmed)?.confirmedAt) throw new Error("请先确认本次名单，再生成文字世界。");
      running.current = true; submitting.current = true; setBusy(true); setError("");
      await persist(latest.current); await callbacks.current.onConfirm(confirmed);
    } catch (err) { if (mounted.current) reportError(err); }
    finally { running.current = false; submitting.current = false; if (mounted.current) setBusy(false); }
  };
  const confirmCatalog = async () => {
    if (running.current || saveConflict) return;
    try {
      const next = confirmCreatorPlanningCatalog(latest.current);
      running.current = true; setBusy(true); setError(""); setFinalizing("正在保存名单…");
      change(next); await persist(next);
    } catch (err) { reportError(err); }
    finally { running.current = false; if (mounted.current) { setBusy(false); setFinalizing(""); } }
  };
  const finalize = async () => {
    if (running.current || saveConflict) return;
    const snapshot = latest.current;
    try { confirmCreatorInterview(snapshot); } catch (err) { reportError(err); return; }
    running.current = true; setBusy(true); setError(""); setEditing(false); setFinalizing("正在整理名单…");
    const token = ++request.current, sourceKey = creatorPlanningSourceKey(snapshot);
    const controller = new AbortController(); finalizeAbort.current = controller;
    try {
      await persist(snapshot);
      await finalizeCreatorPlanningWorld({
        mode: "interview", message: "整理当前草案的名单与连接。", activeStep: 1,
        creatorSession: { version: 1, messages: [], updatedAt: Date.now() },
        scenario: { ...scenario, creativeBrief: { ...scenario.creativeBrief, creatorInterview: snapshot } }, settings,
      }, event => {
        if (!mounted.current || token !== request.current || creatorPlanningSourceKey(latest.current) !== sourceKey) return;
        if (event.type === "progress") setFinalizing(event.message);
        if (event.type === "checkpoint" || event.type === "result") {
          change({ ...latest.current, finalization: event.finalization });
          if (event.type === "result") setPane("plan");
        }
      }, controller.signal);
      if (mounted.current && token === request.current) await persist(latest.current);
    } catch (err) {
      if (mounted.current && token === request.current) {
        reportError(err);
        try { await persist(latest.current); } catch (saveError) { reportError(saveError); }
      }
    } finally {
      if (token === request.current) { running.current = false; finalizeAbort.current = null; setFinalizing(""); if (mounted.current) setBusy(false); }
    }
  };
  // RULES G25: one button runs organize roster → confirm → write text world.
  // RULES G62: the button pressed says what gets drawn once the text is written.
  const build = async (drawScope: "start" | "all" = "start") => {
    if (running.current || saveConflict) return;
    if (latest.current.drawScope !== drawScope) change({ ...latest.current, drawScope });
    try { confirmCreatorInterview(latest.current); } catch (err) { reportError(err); return; }
    callbacks.current.onBuildStart?.(latest.current);
    const isFinalized = () => {
      if (!currentCreatorFinalization(latest.current)?.completedAt) return false;
      try { finalizedPlanningWorld(latest.current); return true; } catch { return false; }
    };
    if (!isFinalized()) {
      await finalize();
      if (!mounted.current || !isFinalized()) return;
    }
    if (!currentCreatorFinalization(latest.current)?.confirmedAt) {
      await confirmCatalog();
      if (!mounted.current || !currentCreatorFinalization(latest.current)?.confirmedAt) return;
    }
    await commit();
  };
  const previewStyle = async () => {
    const snapshot = latest.current, artGuide = snapshot.suggestion?.artGuide.trim();
    if (running.current || saveConflict || !artGuide || creatorPlanningNeedsSync(snapshot) || snapshot.pendingMessageId || snapshot.draft.trim()) return;
    running.current = true; previewing.current = true; setBusy(true); setError(""); setEditing(false);
    const token = ++request.current;
    try {
      await persist(snapshot);
      if (!mounted.current || token !== request.current) return;
      // Reuse the existing style-sample API and prompt, without turning the sample into a world location.
      const result = await generateCreatorConceptImage({ settings, kind: "scene-style-reference",
        activeScenario: { ...scenario, title: snapshot.suggestion!.title, imagePrompt: artGuide } });
      if (!mounted.current || token !== request.current) return;
      const updated = { ...latest.current, stylePreview: {
        artGuide, image: result.image, prompt: result.prompt, createdAt: result.createdAt,
      } };
      change(updated); await persist(updated);
    } catch (err) { if (mounted.current && token === request.current) reportError(err); }
    finally { if (mounted.current && token === request.current) { running.current = false; previewing.current = false; setBusy(false); } }
  };
  const [panoramaOpen, setPanoramaOpen] = useState(false);
  const { styleSamples, panorama, map, sampling, sampleError, sampleFailures, retrySamples } = useCreatorStyleSamples({
    state, scenario, settings, studio, latest, running, closing, change, persist, reportError,
  });
  const setup = state.suggestion, hasPlan = Boolean(state.plan.trim()), hasConversation = state.messages.length > 0;
  const assistantName = settings.textApiType === "custom" ? settings.textModel.trim() || "AI" : "Gemini";
  const needsSync = creatorPlanningNeedsSync(state), stylePreview = creatorPlanningStylePreview(state);
  const samplesBlock = studio && setup?.artGuide.trim() ? <div className="wp-style-preview wp-style-samples" data-testid="studio-style-samples">
    <h3>画风示意</h3>
    <div className="wp-style-sample-grid">
      {([["panorama", "场景全景"], ["map", "大地图块"]] as const).map(([kind, label]) => {
        const image = styleSamples?.[kind]?.image;
        const status = kind === "map" ? map : panorama;
        return <figure key={kind} data-kind={kind}>
          {image ? kind === "panorama"
            ? <button type="button" className="wp-pano-open" title="用全景方式查看" onClick={() => setPanoramaOpen(true)}>
                <img src={image} alt={`当前画风的${label}示意`} /><span>360° 查看</span></button>
            : <img src={image} alt={`当前画风的${label}示意`} />
            : <div className="wp-style-sample-empty">{status.busy ? <><LoaderCircle size={16} className="wp-spin" />正在画…</> : status.error ? "这张没有画好" : "还没画"}</div>}
          <figcaption>{label}{setup.styleSample?.regionName && kind === "map" ? ` · ${setup.styleSample.regionName}` : ""}</figcaption>
        </figure>;
      })}
    </div>
    <p className="wp-scope-note">{sampling ? "正在画示意图，可以继续聊天。"
      : sampleError ? `这次${panorama.error ? "全景示意没有画好。" : "地图示意没有画好，不影响开始搭建。"}${summarizeStudioError(sampleError)?.title || ""}`
      : styleSamples ? "只看画风感觉，图里的地方不会加进世界。不满意就在聊天里说想怎么改，会重画。"
      : setup.styleSample?.sceneContent.trim() ? "" : "AI 下一次回复后会自动画两张示意。"}
      {sampleError && <button type="button" className="wp-text-button" onClick={retrySamples}>再画一次</button>}</p>
    {panoramaOpen && styleSamples?.panorama?.image && <StyleSamplePanorama src={styleSamples.panorama.image} onClose={() => setPanoramaOpen(false)} />}
    {sampleError && <details className="wp-scope-note"><summary>详细原因</summary>{sampleError}</details>}
    {studio && !styleSamples?.panorama?.image && !panorama.busy && sampleFailures >= 2 && !state.styleSamplesSkipped
      && <button type="button" className="wp-text-button" data-testid="studio-style-skip" onClick={() => {
        const next = { ...latest.current, styleSamplesSkipped: true }; change(next); void persist(next).catch(reportError);
      }}>图片模型一直画不出来，先不看图直接搭建</button>}
  </div> : null;
  const finalized = React.useMemo(() => {
    if (!currentCreatorFinalization(state)?.completedAt) return false;
    try { finalizedPlanningWorld(state); return true; } catch { return false; }
  }, [state.finalization, state.plan, state.suggestion]);
  const catalogConfirmed = finalized && Boolean(currentCreatorFinalization(state)?.confirmedAt);
  // RULES G37: a scenes-only draft (no people planned) is a finished list, not a list in progress.
  const scenesOnlyDraft = setup?.characterCount === 0;
  const listedSceneCount = React.useMemo(() => creatorPlanningPlaces(state.plan).filter(p => p.kind === "场景").length, [state.plan]);
  // RULES G62: picture estimates for the two build buttons — scenes plus one map tile per region.
  const drawEstimate = React.useMemo(() => {
    const regions = creatorPlanningPlaces(state.plan).filter(p => p.kind !== "场景"
      && p.children.some(child => child.type === "place" && child.kind === "场景"));
    const scenesOf = (region: typeof regions[number]) => region.children.filter(child => child.type === "place" && child.kind === "场景").length;
    return { start: regions[0] ? scenesOf(regions[0]) + 1 : 0, startName: regions[0]?.name || "",
      all: regions.reduce((sum, region) => sum + scenesOf(region) + 1, 0), regions: regions.length };
  }, [state.plan]);
  useEffect(() => { if (finalized) paperScroll.current?.scrollTo({ top: 0 }); }, [finalized]);
  const blocked = busy || saveConflict || editing || !!state.pendingMessageId || !!state.draft.trim();
  // RULES G25: only three things must be settled before building; the rest AI guesses.
  const essentials = [
    { label: "世界与来源", ok: setup?.worldSourceMode === "original" || (setup?.worldSourceMode === "fanwork" && !!setup.worldSourceName.trim()) },
    // RULES G63 (owner 2026-11-28): the style counts once a real picture of it has been drawn.
    { label: studio ? "画风（看到示意图）" : "画风", ok: !!setup?.artGuide.trim()
      && (!studio || Boolean(styleSamples?.panorama?.image) || Boolean(state.styleSamplesSkipped)) },
    { label: "世界大小", ok: (setup?.regionCount || 0) > 0 },
  ];
  const essentialsReady = essentials.every(item => item.ok);
  const setupFields = (state.setupFields || EMPTY_CREATOR_SETUP_FIELDS) as CreatorSetupFields;
  const hasDraftContent = Boolean(state.draft.trim() || state.wish.trim() || state.plan.trim() || state.messages.length || Object.values(setupFields).some(value => value.trim()));
  const firstMessage = hasConversation ? "" : creatorSetupFirstMessage(state.draft, setupFields);
  const settledFields = React.useMemo(() => creatorSetupFieldsFromSuggestion(setup),
    [setup?.worldSourceMode, setup?.worldSourceName, setup?.artGuide, setup?.regionCount]);
  const [editFields, setEditFields] = useState<CreatorSetupFields>(settledFields);
  useEffect(() => setEditFields(settledFields), [settledFields]);
  const setupChange = creatorSetupChangeMessage(settledFields, editFields);
  const essentialChips = <div className="wp-essentials" aria-label="开始搭建前需要的三样">
    {essentials.map(item => <span key={item.label} data-ok={item.ok}>{item.ok ? <Check size={12} /> : null}{item.label}</span>)}
  </div>;
  return <section aria-label="世界策划" className={`world-planner ${hasPlan ? "wp-with-plan" : ""} ${hasConversation ? "" : "wp-new"} ${studio ? "wp-studio" : ""}`} data-pane={pane}>
    {(hasPlan || studio) && <nav className="wp-mobile-tabs" aria-label="策划视图">
      <button type="button" aria-pressed={pane === "chat"} onClick={() => setPane("chat")}><MessageCircle size={16} />对话</button>
      <button type="button" aria-pressed={pane === "plan"} onClick={() => setPane("plan")}><BookOpen size={16} />世界草案</button>
    </nav>}
    <div className="wp-layout">
      <div className="wp-conversation">
        {hasConversation && <div className="wp-section-heading"><MessageCircle size={17} /><span>对话</span>
          </div>}
        <div className="wp-messages" ref={chatScroll} onScroll={event => {
          const node = event.currentTarget; followChat.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100;
        }}>
          {!hasConversation ? <div className="wp-welcome"><div className="wp-welcome-copy">
            <span className="wp-welcome-icon"><Compass size={23} strokeWidth={1.3} /></span>
            <h1>新建世界</h1>
          </div></div> : state.messages.map(message => <article key={message.id} className={`wp-message wp-message-${message.role}`}>
            <span className="wp-speaker">{message.role === "user" ? "你" : assistantName}</span>
            {message.targetPath && <p className="wp-message-target">{message.targetPath}</p>}
            <PlanningText text={message.content} /><PlanningResearch research={message.research} />
          </article>)}
          {recoveryNotice && !error && !recovering.current && <p role="status" className="wp-recovery-note">{recoveryNotice}</p>}
          {recoveryDraft && <div className="wp-retry"><p role="status">工程已有更新。之前暂存的文字也保留着，可以另存一份继续。</p>
            <button type="button" disabled={busy} onClick={() => void recover(recoveryDraft, true)}><RotateCcw size={14} />另存恢复草稿</button></div>}
          {busy && <div role="status" className="wp-thinking"><span /><span /><span />{closing.current ? "正在保存并关闭…" : recovering.current ? "正在保存草稿…" : submitting.current ? "正在交给世界生成…" : finalizing || (previewing.current ? "正在绘制画风示意…" : "正在构思…")}</div>}
          {!busy && saveConflict ? <div className="wp-retry">
            <p role="alert">{error || "保存暂时中断。你的输入还在这里，保存草稿后就能继续。"}</p>
            <button type="button" className="wp-primary" onClick={() => void recover()}><RotateCcw size={14} />保存草稿并继续</button>
          </div> : !busy && state.pendingMessageId && <div className="wp-retry">
            <p role={error ? "alert" : "status"}>{error || "上一轮尚未完成，可以继续整理。"}</p>
            <button type="button" onClick={() => void ask(latest.current)}><RotateCcw size={14} />继续整理</button>
          </div>}
          {error && !state.pendingMessageId && !saveConflict && <p role="alert" className="wp-error">{error}</p>}
          {draftError && <p role="alert" className="wp-error">{draftError}</p>}
        </div>
        <div className="wp-composer-wrap">
          {state.focusPath && <div className="wp-focus" role="status"><MessageCircle size={14} /><span>{state.focusPath}</span>
            <button type="button" aria-label="取消讨论对象" disabled={busy} onClick={() => change({ ...latest.current, focusPath: undefined })}><X size={14} /></button></div>}
          {!!state.quickReplies.length && !busy && <div className="wp-suggestions" aria-label="回复建议">
            {state.quickReplies.map((reply, i) => <button type="button" key={i} onClick={() => { change({ ...latest.current, draft: reply }); composer.current?.focus(); }}>{reply}<ArrowRight size={12} /></button>)}
          </div>}
          {studio && !hasConversation && <CreatorSetupFieldsForm compact value={setupFields} disabled={busy}
            onChange={next => change(withFanworkSearch({ ...latest.current, setupFields: next }, next.source === "fanwork"))} />}
          <form className="wp-composer" onSubmit={event => { event.preventDefault(); submit(); }}>
            <label className="sr-only" htmlFor="creator-planning-message">{hasConversation ? "继续讨论世界" : "你想创造什么世界？"}</label>
            <textarea id="creator-planning-message" ref={composer} rows={hasConversation ? 3 : 4} maxLength={4000}
              placeholder={hasConversation ? "补充或修改世界设定" : "输入世界设定或作品名称"}
              value={state.draft} disabled={closing.current || submitting.current || recovering.current} onChange={event => change({ ...latest.current, draft: event.target.value })}
              onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); submit(); } }} />
            <div className="wp-composer-bottom"><div className="wp-composer-tools">
              <button type="button" className="wp-search-toggle" aria-label="联网" aria-pressed={state.allowWebSearch}
                title={state.allowWebSearch ? "已开启联网，AI 可按需查资料" : "已关闭联网，本轮只构思"}
                disabled={busy} onClick={() => change({ ...latest.current, allowWebSearch: !latest.current.allowWebSearch, webSearchChosen: true })}>
                <Globe size={14} /><span>联网</span>{state.allowWebSearch && <Check size={12} />}
              </button>
              <span className="wp-composer-hint">Enter 发送 · Shift + Enter 换行</span>
            </div>
              <button type="submit" className="wp-send" aria-label={hasConversation ? "发送" : "开始构思"} disabled={busy || saveConflict || !(hasConversation ? state.draft.trim() : firstMessage)}>
                {!hasConversation && <span>开始构思</span>}{busy ? <LoaderCircle size={17} className="wp-spin" /> : <ArrowUp size={18} />}
              </button></div>
          </form>
          <div className="wp-draft-save">
            <button type="button" disabled={!hasDraftContent || busy || saveConflict}
              onClick={() => void persist(latest.current).catch(reportError)}>
              <Save size={14} />保存草稿
            </button>
            <span role="status">{saveConflict ? "请先处理上方的保存提示" : saved === "project" && hasDraftContent
              ? "已保存到「继续创作」" : saved === "draft" && hasDraftContent
                ? "有修改，点保存后可从「继续创作」打开" : "保存位置：创作世界 → 继续创作"}</span>
          </div>
          {hasPlan && <button type="button" className="wp-open-plan" onClick={() => setPane("plan")}><BookOpen size={15} />查看世界草案<ArrowRight size={14} /></button>}
        </div>
      </div>
      {studio && !hasPlan && <aside className="wp-plan" aria-label="画布">
        <div className="wp-canvas-empty" data-testid="studio-empty-canvas">
          <strong>世界会在这里长出来</strong>
          <span>{hasConversation ? "AI 正在按你说的整理草案，好了会显示在这里。"
            : "在右边选好来源、画风和大小（都可以不选），写一句你想做什么世界，点「开始构思」。"}</span>
        </div>
        <footer className="wp-plan-footer">
          <span>其他的（名字、时刻）AI 会先定，之后随时能改。人物在场景做好以后另做。</span>
          <button type="button" className="wp-primary" disabled>搭建世界<ArrowRight size={16} /></button>
        </footer>
      </aside>}
      {hasPlan && <aside className="wp-plan" aria-label="世界草案">
        <div className="wp-plan-heading"><span><BookOpen size={17} />世界草案</span>{studio && essentialChips}
          <button type="button" className="wp-icon-button ml-auto" title={editing ? "完成编辑" : "编辑草案"} aria-label={editing ? "完成编辑" : "编辑草案"}
            disabled={busy} onClick={() => setEditing(!editing)}>{editing ? <Check size={17} /> : <Pencil size={16} />}</button></div>
        <div className="wp-paper-scroll" ref={paperScroll}>
          <div className="wp-paper">
            <h2>{setup?.title || "新的世界"}</h2>
            {studio && !finalized && <section className="wp-setup-settled" aria-label="基本设定（AI 已定，可改）">
              <h3>基本设定<span>AI 已经定好，想改直接点</span></h3>
              <CreatorSetupFieldsForm value={editFields} disabled={busy} emptyHint="还没定" onChange={setEditFields} />
              {setupChange && <div className="wp-setup-actions">
                <button type="button" className="wp-primary" disabled={blocked} onClick={() => send(setupChange)}>改用这些设定</button>
                <button type="button" className="wp-text-button" disabled={busy} onClick={() => setEditFields(settledFields)}>还原</button>
                {state.draft.trim() && <span className="wp-setup-hint">右边还有没发送的文字，发送或清空后才能改。</span>}
              </div>}
            </section>}
            {finalized && !editing && <React.Suspense fallback={<p role="status">正在打开名单…</p>}><PlanningConnections state={state} /></React.Suspense>}
            {!finalized && !editing && (scenesOnlyDraft ? <div className="wp-catalog-draft" role="status">
              <strong>共 {listedSceneCount} 个场景</strong>
              <span>{studio ? "这就是本次要做的全部场景。想增减就在右边说，确认后点下方按钮就会照这份开画。" : "这就是本次要做的全部场景。想增减就在左侧对话里说，确认后点下方按钮进入下一步。"}</span>
            </div> : <div className="wp-catalog-draft" role="status">
              <strong>场景名单尚在讨论</strong>
              <span>目前明确列出 {listedSceneCount} 处场景，整理时可能继续补充。各区下方标明了当前进度。</span>
            </div>)}
            {editing ? <><label className="sr-only" htmlFor="creator-planning-document">编辑世界草案</label>
              <textarea id="creator-planning-document" className="wp-document-editor" value={state.plan} maxLength={10000} disabled={busy}
                onChange={event => change(editCreatorPlanningDraft(latest.current, event.target.value))} />
              <button type="button" className="wp-text-button" onClick={() => setEditing(false)}><Check size={14} />完成编辑</button></>
              : finalized ? <details className="wp-discussion-draft"><summary>查看讨论草案</summary>
                <CreatorPlanningDocument text={state.plan} focusPath={state.focusPath} disabled={busy}
                  onSelect={path => { change({ ...latest.current, focusPath: path }); setPane("chat"); composer.current?.focus(); }} />
              </details> : <CreatorPlanningDocument text={state.plan} focusPath={state.focusPath} disabled={busy} showSceneListStatus={!scenesOnlyDraft}
                  onSelect={path => { change({ ...latest.current, focusPath: path }); setPane("chat"); composer.current?.focus(); }} />}
            <section className="wp-scope wp-prose" aria-label="制作范围">
              <h3>制作范围</h3>
              {creatorPlanningScope(state).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
              {needsSync && <p className="wp-scope-note">草案有待整理的修改，制作范围会在整理后同步。</p>}
              {samplesBlock}
              {!studio && setup?.artGuide.trim() && <div className="wp-style-preview">
                <button type="button" className="wp-text-button" disabled={blocked || needsSync} onClick={() => void previewStyle()}>
                  {previewing.current ? <LoaderCircle size={15} className="wp-spin" /> : <ImageIcon size={15} />}
                  {previewing.current ? "正在绘制…" : stylePreview ? "重新预览画风" : "预览画风"}
                  <span>可选 · 生成一张示意图</span>
                </button>
                {stylePreview ? <figure>
                  <img src={stylePreview.image} alt="当前画风的场景示意" />
                  <figcaption>只看画风，图中地点不会加入世界。</figcaption>
                </figure> : <p className="wp-scope-note">{state.stylePreview ? "画风已修改，可以重新预览。" : "点击才调用图片 AI，不影响继续生成文字。"}</p>}
              </div>}
            </section>
          </div>
        </div>
        <footer className="wp-plan-footer">
          <span>{studio && !needsSync && !state.draft.trim() ? (essentialsReady
              ? (drawEstimate.regions > 1 ? "先排好区域、写好场景，再按上面的画风画图（图片模型）。先画起点区域最快，画好就能进去走；其余区域之后点开再画。"
                : "先排好场景，再按上面的画风画图（图片模型），画好就能进去走。")
              : styleSamples?.panorama?.image || !setup?.artGuide.trim() ? "还差上面没打勾的几样，在右边聊天里说一下就行。"
              : sampling ? "正在画画风示意图，画好就能开始。" : "要先看到画风示意图才能开始，图在上面。")
            : state.draft.trim() ? "还有未发送的想法，发送或清空后再继续。"
            : needsSync ? "先同步草案中的修改，再开始制作。" : catalogConfirmed ? "名单已确认，接下来展开详细文字；图片稍后制作。"
              : finalized ? "确认只保存本次名单，不调用 AI。还想修改可以继续对话。" : "整理会补齐名单并检查通路，完成后由你确认。"}</span>
          {studio && !needsSync && drawEstimate.regions > 1 && <button type="button" className="wp-secondary" data-testid="studio-build-all"
            disabled={blocked || !essentialsReady} onClick={() => void build("all")}>
            全部画出来<small>{drawEstimate.regions} 个区域 · 约 {drawEstimate.all} 张图</small></button>}
          <button type="button" className="wp-primary" data-testid={studio ? "studio-build-world" : undefined}
            disabled={blocked || (studio && !needsSync && !essentialsReady)} onClick={() => {
            if (needsSync) { setPane("chat"); send("请按当前草案整理制作范围，同步名称、区域数、人物数、来源和画风；以我手动修改的草案为准，不增加未要求的内容。"); }
            else if (studio) void build("start");
            else if (catalogConfirmed) void commit();
            else if (finalized) void confirmCatalog();
            else void finalize();
          }}>{needsSync ? "整理草案" : studio ? <>{drawEstimate.regions > 1 ? "先画起点区域" : "画出这个世界"}{drawEstimate.start
              ? <small>{drawEstimate.regions > 1 && drawEstimate.startName ? `${drawEstimate.startName} · ` : ""}约 {drawEstimate.regions > 1 ? drawEstimate.start : drawEstimate.all} 张图</small> : null}</>
            : catalogConfirmed ? "生成文字世界" : finalized ? "确认名单" : currentCreatorFinalization(state) ? "继续整理名单与连接" : "整理名单与连接"}<ArrowRight size={16} /></button>
        </footer>
        {error && !saveConflict && <p role="alert" className="wp-error wp-plan-error">{error}</p>}
      </aside>}
    </div>
  </section>;
});
