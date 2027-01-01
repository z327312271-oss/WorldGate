import { useCallback, useEffect, useRef, useState } from "react";
import type { Scenario } from "../types/game";
import type { GameSettings } from "../config/defaultSettings";
import { creatorWorldEditRevision } from "../../shared/creatorWorldEdits";
import { normalizeOpeningSceneBlueprint } from "../lib/scenarioDefaults";
import { projectMediaSlots } from "../lib/creatorProjectMedia";

type Job = {
  id: string; projectId: string; status: string; revision: string; error?: string; styleExamples: boolean; textWorkflowReady?: boolean; scenario?: Scenario;
  counts: { regions: number; scenes: number; characters: number };
  steps: Array<{ id: string; status: string; started: number; finished?: number }>;
  review?: { completeCoverage: boolean; issues: Array<{ sceneId?: string; message: string }>; rewrittenSceneIds?: string[] };
};
const root = "/api/dev/creator-deep-agent";
type Handle = { id: string; revision: string; output?: string };
// This is the text task's snapshot, not an authoritative copy of later image
// work. Reuse the archive's media inventory instead of comparing image counts.
function wouldDiscardProgress(current: Scenario, incoming: Scenario): boolean {
  const retainsMedia = (before: unknown, after: unknown) => {
    const urls = new Set(projectMediaSlots(after).map(slot => slot.object[slot.key]));
    return projectMediaSlots(before).every(slot => urls.has(slot.object[slot.key]));
  };
  for (const field of ["mapRegions", "presetLocations", "characterProfiles", "openingScenes", "illustratedRegionMaps"] as const) {
    const next = new Map((incoming[field] || []).map(item => [item.id, item] as const));
    if ((current[field] || []).some(item => !next.has(item.id) || !retainsMedia(item, next.get(item.id)))) return true;
  }
  return !retainsMedia(current, incoming);
}
const revision = async (scenario: Scenario) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(creatorWorldEditRevision(scenario)));
  return [...new Uint8Array(bytes)].map(n => n.toString(16).padStart(2, "0")).join("");
};
export const creatorDeepAgentEditorRevision = (scenario: Scenario) => creatorWorldEditRevision({
  ...scenario, openingSceneBlueprint: normalizeOpeningSceneBlueprint(scenario.openingSceneBlueprint, scenario),
});
export const creatorDeepAgentMatchesRevision = async (scenario: Scenario, saved: Scenario | null | undefined, expected: string) =>
  await revision(scenario) === expected || !!saved && await revision(saved) === expected
    && creatorDeepAgentEditorRevision(saved) === creatorDeepAgentEditorRevision(scenario);
const request = async (path: string, body?: unknown): Promise<Job> => {
  const response = await fetch(`${root}${path}`, { signal: AbortSignal.timeout(20000), ...(body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : {}) });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || `后台任务请求失败：${response.status}`), { status: response.status });
  return result;
};

// RULES G30: issues whose scene description was already rewritten read as a notice.
function reviewText(review?: Job["review"]) {
  const issues = review?.issues || [];
  if (!issues.length) return "";
  const rewritten = new Set(review?.rewrittenSceneIds || []);
  const text = issues.map(i => i.message).join("；");
  return issues.every(i => i.sceneId && rewritten.has(i.sceneId)) ? `作画说明已按核对意见自动重写一次。${text}` : text;
}

export function useCreatorDeepAgent(params: {
  enabled: boolean; projectId?: string; settings: GameSettings;
  current: () => Scenario | null | undefined;
  saved: () => Scenario | null | undefined;
  apply: (scenario: Scenario) => Scenario | null;
  /** True while scene/map image drawing is actively running, so background text/review polls never clobber the active draw revision. */
  deferApply?: () => boolean;
}) {
  const latest = useRef(params);
  latest.current = params;
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Revision of the job result already written into (or already present in)
  // the local world, so callers can wait for the final text before drawing.
  const [settledRevision, setSettledRevision] = useState("");
  const busyRef = useRef(false);
  const applying = useRef(false);
  const observation = useRef<{ projectId?: string; handle?: Handle }>({});
  const key = useCallback(() => `creator-deep-agent:${latest.current.projectId}`, []);
  const readHandle = () => {
    if (observation.current.projectId !== latest.current.projectId) {
      const stored = localStorage.getItem(key());
      observation.current = { projectId: latest.current.projectId, handle: stored ? JSON.parse(stored) : undefined };
    }
    return observation.current.handle;
  };
  const attach = useCallback(async (incoming: Job) => {
    if (incoming.projectId !== latest.current.projectId || applying.current) return;
    applying.current = true;
    const projectId = incoming.projectId, storageKey = key();
    try {
    setJob(incoming);
    if (latest.current.deferApply?.()) return;
    const handle = readHandle();
    const current = latest.current.current();
    const savedBeforeApply = latest.current.saved();
    if (!incoming.scenario || !current || incoming.scenario.id !== current.id) return;
    // Check duplicates before checking local edits: a completed text job keeps
    // returning the same result while the creator goes on to make images.
    if (handle?.id === incoming.id && handle.output === incoming.revision
      || wouldDiscardProgress(current, incoming.scenario)
      || savedBeforeApply?.id === current.id && wouldDiscardProgress(savedBeforeApply, incoming.scenario)) {
      setError(""); setConflict(false); setSettledRevision(incoming.revision); return;
    }
    if (handle?.id !== incoming.id) return;
    const observed = creatorWorldEditRevision(current);
    const matchesRevision = await creatorDeepAgentMatchesRevision(current, savedBeforeApply, handle.revision);
    if (projectId !== latest.current.projectId) return;
    if (creatorWorldEditRevision(latest.current.current() || current) !== observed) return;
    if (!matchesRevision) {
      setConflict(true);
      setError("工程已另行修改，后台成果仍已保留，未覆盖当前编辑。");
      return;
    }
    const saved = latest.current.apply(incoming.scenario);
    if (!saved) throw new Error("后台结果尚未写回本地工程。");
    const nextHandle = { id: incoming.id, revision: await revision(saved), output: incoming.revision };
    observation.current = { projectId, handle: nextHandle };
    localStorage.setItem(storageKey, JSON.stringify(nextHandle));
    setError("");
    setConflict(false);
    setSettledRevision(incoming.revision);
    } finally { applying.current = false; }
  }, [key]);
  useEffect(() => {
    setJob(null); setError(""); setConflict(false);
    if (!params.enabled || !params.projectId) return;
    let active = true, timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let nextDelay = 3000;
      try {
        const value = localStorage.getItem(key());
        const handle = value ? JSON.parse(value) : null;
        // A recording/reopened creator page may not retain the tab's local
        // handle. Recover the durable job by project id so completion state
        // (including whether style examples were authorized) is still shown.
        const result = handle
          ? await request(`/jobs/${encodeURIComponent(handle.id)}`)
          : await request(`/projects/${encodeURIComponent(latest.current.projectId || "")}`) as Job | null;
        if (!result) return;
        if (result.status === "running") nextDelay = 1500;
        if (active) await attach(result);
      } catch (error) {
        if (active) setError(error instanceof Error ? error.message : String(error));
      } finally {
        if (active) timer = setTimeout(poll, nextDelay);
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [params.enabled, params.projectId, attach, key]);
  const start = useCallback(async (scenario: Scenario) => {
    if (busyRef.current) return;
    busyRef.current = true; setSubmitting(true); setError("");
    try {
      const handle = readHandle();
      let id = `creator-${crypto.randomUUID()}`;
      if (handle) {
        let previous: Job | undefined;
        try { previous = await request(`/jobs/${encodeURIComponent(handle.id)}`); }
        catch (error: any) {
          if (error.status !== 404) throw error;
          // Retry the same id after a lost submission, never start a duplicate job.
          if (await revision(scenario) === handle.revision) id = handle.id;
        }
        if (previous) {
        if (previous.status === "running") { await attach(previous); return; }
        if (await creatorDeepAgentMatchesRevision(scenario, latest.current.saved(), handle.revision)) {
          const resumed = await request(`/jobs/${encodeURIComponent(handle.id)}/resume`, {
            settings: latest.current.settings, acknowledgeNewRequest: true,
          });
          await attach(resumed); return;
        }
        }
      }
      // Save the handle before POST: a dropped acknowledgement must not create a second task.
      const nextHandle = { id, revision: await revision(scenario) };
      observation.current = { projectId: latest.current.projectId, handle: nextHandle };
      localStorage.setItem(key(), JSON.stringify(nextHandle));
      const result = await request("/jobs", { id, scenario, settings: latest.current.settings,
        styleExamples: !scenario.creativeBrief?.creatorInterview });
      await attach(result);
    } catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    finally { busyRef.current = false; setSubmitting(false); }
  }, [attach, key]);
  const pause = useCallback(async () => {
    if (!job) return;
    try { await request(`/jobs/${encodeURIComponent(job.id)}/pause`, {}); }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); }
  }, [job]);
  const recover = async (preserve: (scenario: Scenario) => Promise<void>) => {
    if (!job || job.status === "running" || busyRef.current || applying.current) return;
    busyRef.current = true; setSubmitting(true);
    try {
      const projectId = latest.current.projectId;
      const result = await request(`/jobs/${encodeURIComponent(job.id)}`);
      const current = latest.current.current();
      if (projectId !== latest.current.projectId || result.id !== job.id || !result.scenario || !current
        || current.id !== result.projectId || result.scenario.id !== current.id || result.status === "running") return;
      const previousHandle = readHandle();
      const savedBeforeRecovery = latest.current.saved();
      if (previousHandle?.id === result.id && previousHandle.output === result.revision
        || wouldDiscardProgress(current, result.scenario)
        || savedBeforeRecovery?.id === current.id && wouldDiscardProgress(savedBeforeRecovery, result.scenario)) {
        setError(""); setConflict(false); return;
      }
      const observed = creatorWorldEditRevision(current);
      const savedRevision = savedBeforeRecovery && creatorWorldEditRevision(savedBeforeRecovery);
      await preserve(current);
      const currentRevision = await revision(current);
      if (projectId !== latest.current.projectId || creatorWorldEditRevision(latest.current.current() || current) !== observed
        || (latest.current.saved() && creatorWorldEditRevision(latest.current.saved()!)) !== savedRevision) {
        throw new Error("保存副本期间工程又有修改，请检查后重新载入。");
      }
      const handle = { id: result.id, revision: currentRevision };
      observation.current = { projectId: current.id, handle };
      localStorage.setItem(key(), JSON.stringify(handle));
      await attach(result);
    } catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    finally { busyRef.current = false; setSubmitting(false); }
  };
  const labels: Record<string, string> = {
    queued: "后台任务已保存", running: "后台持续生成中", interrupted: "任务已中断，成果已保存",
    needs_attention: "本轮未完成，可检查后继续", content_review: "文字已生成，内容核对发现问题",
    review_incomplete: "文字已生成，内容核对未完成", awaiting_image_confirmation: job?.styleExamples === false
      ? "文字方案完成，等待确认图片" : "文字与画风实例完成，等待确认图片",
  };
  const stages: Record<string, string> = {
    "world-overview": "世界概览", "region-catalog": "区域目录", "region-layout": "区域布局",
    "scene-topology": "程序连接", "regional-scenes": "场景内容", connections: "连接核对",
    "scene-visual-briefs": "作画说明", "character-roster": "人物名单",
    "character-dossiers": "人物档案", "character-placements": "人物活动地点",
    "scene-style": "场景画风实例", "character-style": "人物画风实例",
  };
  const active = job?.status === "running" ? job.steps.filter(s => s.status === "running") : [];
  const progress = active?.length
    ? `${[...new Set(active.map(s => stages[s.id.split(":")[0]] || s.id))].join("、")} · 本阶段已等待 ${Math.floor((Date.now() - Math.min(...active.map(s => s.started))) / 1000)} 秒`
    : job?.status === "running" ? "正在读取任务与核对成果" : "";
  return { job, start, pause, recover, canRecover: conflict && !!job?.scenario && job.status !== "running",
    busy: submitting || job?.status === "running",
    /** The latest finished job result is already in the local world. */
    settled: Boolean(job && job.status !== "running" && job.status !== "queued" && settledRevision === job.revision),
    /** All deterministic text stages finished and are synced into the local world (no need to block drawing on background review). */
    textWorkflowReady: Boolean(job?.textWorkflowReady && settledRevision === job.revision),
    error: error || job?.error || reviewText(job?.review) || "",
    status: job ? [labels[job.status] || job.status, progress,
      `${job.counts.regions} 区域 · ${job.counts.scenes} 场景 · ${job.counts.characters} 人物`].filter(Boolean).join(" · ") : "" };
}
