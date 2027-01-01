import {
  CREATOR_RESEARCH_TASKS,
  mergeCreatorResearch,
  type CreatorResearchContext,
  type CreatorResearchRecord,
  type CreatorResearchReport,
} from "./creatorResearch";
import { resolveProjectAssetsForRequest } from "./creatorProjectAssets";
import { fetchCreatorTransport, type CreatorRequestInit } from "./creatorParallelTransport";

type EditorBinding = {
  getContext: () => CreatorResearchContext | null;
  onRecords: (projectId: string, records: CreatorResearchRecord[]) => void;
  onPending: (projectId: string, delta: number) => void;
  /** New knowledge entries the server extracted during a request. */
  onKnowledge?: (projectId: string, entries: unknown) => void;
};
let editor: EditorBinding | undefined;
type ServerContext = {
  fetch: (input: RequestInfo | URL, init?: CreatorRequestInit) => Promise<Response>;
  acceptResearch: (report: CreatorResearchReport | undefined) => void;
};
let serverContext: (() => ServerContext | undefined) | undefined;

function deliverReport(binding: EditorBinding, projectId: string, report: CreatorResearchReport) {
  const records = mergeCreatorResearch(report.records);
  if (records.length) binding.onRecords(projectId, records);
  if (Array.isArray(report.knowledge) && report.knowledge.length) binding.onKnowledge?.(projectId, report.knowledge);
}

// The server supplies an AsyncLocalStorage accessor, not a shared current job.
export function configureCreatorServerContext(accessor: () => ServerContext | undefined) {
  if (typeof window !== "undefined") throw new Error("Server transport cannot be installed in a browser.");
  serverContext = accessor;
}

export function acceptCreatorResearchReport(report: CreatorResearchReport | undefined) {
  const context = serverContext?.();
  if (context) { context.acceptResearch(report); return; }
  if (report?.projectId && editor && editor.getContext()?.projectId === report.projectId) {
    deliverReport(editor, report.projectId, report);
  }
}

export function bindCreatorResearch(binding: EditorBinding) {
  editor = binding;
  return () => { if (editor === binding) editor = undefined; };
}

/** Scoped to this module's API imports; never replaces window.fetch. */
export async function fetchCreatorAware(input: RequestInfo | URL, init?: CreatorRequestInit) {
  const server = serverContext?.();
  if (server) return server.fetch(input, init);
  const path = typeof input === "string" ? new URL(input, "http://local").pathname : "";
  if (init?.method === "POST" && typeof init.body === "string" &&
      (init.body.includes("/__worldproject_assets/") || init.body.includes("asset://sha256/"))) {
    const body = JSON.parse(init.body);
    // Assistant prose and its image catalog are context, not implicit image attachments.
    const resolved = path.endsWith("/creator-assistant-chat")
      ? { ...body, images: await resolveProjectAssetsForRequest(body.images) }
      : await resolveProjectAssetsForRequest(body);
    init = { ...init, body: JSON.stringify(resolved) };
  }
  const binding = editor;
  const context = CREATOR_RESEARCH_TASKS[path] && binding?.getContext();
  if (!context || init?.method !== "POST" || typeof init.body !== "string") {
    return fetchCreatorTransport(input, init);
  }
  const body = JSON.parse(init.body);
  const ownProjectId = body.scenario?.id || body.activeScenario?.id;
  if (ownProjectId && ownProjectId !== context.projectId) return fetchCreatorTransport(input, init);
  const stillCurrent = () => editor === binding && binding.getContext()?.projectId === context.projectId;
  const reportMissing = (failed: boolean) => {
    if (!stillCurrent()) return;
    binding.onRecords(context.projectId, [{
      id: globalThis.crypto?.randomUUID?.() || `request-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      createdAt: Date.now(), sources: [], task: CREATOR_RESEARCH_TASKS[path],
      status: failed ? "failed" : "unconfirmed",
    }]);
  };
  binding.onPending(context.projectId, 1);
  try {
    const response = await fetchCreatorTransport(input, {
      ...init,
      body: JSON.stringify({
        ...body,
        allowWebSearch: context.allowWebSearch !== false && body.allowWebSearch !== false,
        creatorResearch: context,
      }),
    });
    if (response.headers.get("content-type")?.includes("application/json")) {
      const envelope = await response.clone().json().catch(() => null);
      const report = envelope?.creatorResearch;
      if (!stillCurrent()) return response;
      if (report?.projectId === context.projectId) {
        deliverReport(binding, context.projectId, report);
      } else if (!report) {
        reportMissing(!response.ok);
      }
    } else if (!(body.streamProgress === true &&
        ["/api/generate-connected-region-plan", "/api/generate-map-region-plan"].includes(path) &&
        response.headers.get("content-type")?.includes("application/x-ndjson"))) {
      reportMissing(!response.ok);
    }
    return response;
  } catch (error) {
    reportMissing(true);
    throw error;
  } finally {
    if (stillCurrent()) binding.onPending(context.projectId, -1);
  }
}
