import { mkdirSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { assertCreatorRegionRequest } from "../shared/creatorRegionRequests";
import { stringifyCreatorTextRequest } from "../shared/creatorTextRequests";
import {
  briefContextRequest, briefOutcome, contextBriefBatches, contextFor, contextRevision,
  fillContextRequest, mergeContextBriefs, mergeContextScenes, validateContextPlan,
  type HarnessContext, type HarnessContextPlan,
} from "./creatorHarnessContext";

export const HARNESS_PATH = "/api/expand-map-region-locations";
export type HarnessRequest = { id: string; path: typeof HARNESS_PATH | "/api/generate-location-visual-briefs"; body: Record<string, any> };
export type HarnessPlan = { id: string; requests: HarnessRequest[] };
type AnyHarnessPlan = HarnessPlan | HarnessContextPlan;
export type HarnessReply = { status: number; body: any };
export type HarnessOutcome = HarnessReply & { acceptedRegionIds: string[]; issues: string[] };
export type HarnessExecutor = (request: HarnessRequest, signal: AbortSignal, jobId: string) => Promise<HarnessReply>;

export class HarnessError extends Error {
  constructor(public category: string, message: string, public retryable = false, public remoteUnknown = false) {
    super(safeMessage(message));
    this.name = "HarnessError";
  }
}

function safeMessage(error: unknown) {
  return (error instanceof Error ? error.message : String(error))
    .replace(/sk-[a-zA-Z0-9_-]+/g, "[redacted]")
    .replace(/Bearer\s+[^\s"',;]+/gi, "Bearer [redacted]").slice(0, 800);
}

export function classifyHarnessError(error: unknown): HarnessError {
  if (error instanceof HarnessError) return error;
  const message = safeMessage(error);
  if (/401|403|invalid.api.key|unauthori[sz]ed/i.test(message)) return new HarnessError("authentication", message);
  if (/402|quota|billing|余额|配额/i.test(message)) return new HarnessError("quota", message);
  if (/incomplete.*length|finish_reason.*length/i.test(message)) return new HarnessError("output_limit", message);
  if (/timeout|timed out|deadline|超时/i.test(message)) return new HarnessError("timeout", message, false, true);
  return new HarnessError("unknown", message, false, true);
}

const State = Annotation.Root({
  outcomes: Annotation<Record<string, HarnessOutcome>>({
    reducer: (old, next) => ({ ...old, ...next }), default: () => ({}),
  }),
  context: Annotation<HarnessContext | null>({ reducer: (_old, next) => next, default: () => null }),
});
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-z][a-z0-9-]{0,79}$/.test(id);

function assertNoCredentials(value: any) {
  if (!value || typeof value !== "object") return;
  for (const [key, item] of Object.entries(value)) {
    if (/^(settings|authorization|cookie|password|.*api.?key|access.?token|refresh.?token|__proto__|constructor|prototype)$/i.test(key)) {
      throw new HarnessError("input", "Credentials/settings are not accepted by this experiment.");
    }
    assertNoCredentials(item);
  }
}

function validatePlan(plan: AnyHarnessPlan) {
  assertNoCredentials(plan);
  if (/sk-[a-zA-Z0-9_-]{20,}|Bearer\s+\S{10,}/i.test(JSON.stringify(plan))) {
    throw new HarnessError("input", "Credential-like text cannot be checkpointed.");
  }
  if ("version" in plan) {
    if (!validId(plan.id)) throw new HarnessError("input", "Invalid experiment ID.");
    validateContextPlan(plan);
    return;
  }
  if (!validId(plan?.id) || !Array.isArray(plan.requests) || !plan.requests.length || plan.requests.length > 8) {
    throw new HarnessError("input", "Invalid experiment ID or request count (1-8).");
  }
  const ids = new Set<string>(), regions = new Set<string>();
  for (const request of plan.requests) {
    if (!validId(request?.id) || ids.has(request.id) || request.path !== HARNESS_PATH
      || !request.body || typeof request.body !== "object" || Array.isArray(request.body)) {
      throw new HarnessError("input", "Invalid or duplicate experiment step.");
    }
    ids.add(request.id);
    assertCreatorRegionRequest(request.body.targetRegions, request.body.currentRegions);
    if (request.body.automaticSceneCount !== true) throw new HarnessError("input", "Only automatic regional fill is allowed.");
    for (const region of request.body.targetRegions) {
      if (regions.has(region.id)) throw new HarnessError("input", "A region cannot be submitted twice in one job.");
      regions.add(region.id);
    }
  }
}

function outcomeFor(request: HarnessRequest, reply: HarnessReply): HarnessOutcome {
  if (request.path === "/api/generate-location-visual-briefs") {
    try { return briefOutcome(request, reply); }
    catch (error) {
      return { status: reply.status, body: { briefs: [], rejectedReply: reply.body },
        acceptedRegionIds: [], issues: [safeMessage(error)] };
    }
  }
  const ids: string[] = request.body.targetRegions.map((r: any) => r.id);
  const rows = reply.body?.regionalResults;
  const issues: string[] = [];
  const acceptedRegionIds: string[] = [];
  if (reply.status !== 200 || !Array.isArray(rows)) {
    issues.push(safeMessage(reply.body?.error || `HTTP ${reply.status}: missing regional results`));
  } else {
    for (const id of ids) {
      const matches = rows.filter((row: any) => row?.regionId === id);
      const row = matches[0];
      if (matches.length !== 1 || row.error || !Array.isArray(row.locations) || !row.locations.length) {
        issues.push(`${id}: ${safeMessage(row?.error || "missing/duplicate/incomplete region result")}`);
      } else acceptedRegionIds.push(id);
    }
    if (rows.some((row: any) => !ids.includes(row?.regionId))) issues.push("Unknown region in response.");
  }
  return { ...reply, acceptedRegionIds, issues };
}

// A single local owner, not a distributed queue. LangGraph owns execution checkpoints;
// these two small tables store the immutable input and a restart-safe attempt budget.
export class CreatorHarness {
  readonly saver: SqliteSaver;
  private active = new Map<string, Promise<void>>();
  constructor(
    databasePath: string,
    private execute: HarnessExecutor,
    private options: { maxAttempts?: number; retryDelayMs?: number; budgetMs?: number } = {},
  ) {
    if (["LANGSMITH_TRACING", "LANGCHAIN_TRACING", "LANGCHAIN_TRACING_V2"]
      .some(key => /^(true|1)$/i.test(process.env[key] || ""))) {
      throw new HarnessError("configuration", "External tracing must be disabled for this local experiment.");
    }
    mkdirSync(path.dirname(databasePath), { recursive: true });
    this.saver = SqliteSaver.fromConnString(databasePath);
    this.saver.db.pragma("journal_mode = WAL");
    this.saver.db.pragma("synchronous = FULL");
    this.saver.db.exec(`
      CREATE TABLE IF NOT EXISTS harness_jobs (
        id TEXT PRIMARY KEY, hash TEXT NOT NULL, plan TEXT NOT NULL,
        status TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, error TEXT
      );
      CREATE TABLE IF NOT EXISTS harness_attempts (
        job_id TEXT NOT NULL, step_id TEXT NOT NULL, attempt INTEGER NOT NULL,
        started_at INTEGER NOT NULL, finished_at INTEGER, status TEXT NOT NULL, error TEXT,
        PRIMARY KEY(job_id, step_id, attempt)
      );
      CREATE TABLE IF NOT EXISTS harness_inputs (
        job_id TEXT NOT NULL, step_id TEXT NOT NULL, hash TEXT NOT NULL,
        context_revision TEXT, request TEXT NOT NULL, created_at INTEGER NOT NULL,
        PRIMARY KEY(job_id, step_id)
      );
      CREATE TABLE IF NOT EXISTS harness_receipts (
        job_id TEXT NOT NULL, step_id TEXT NOT NULL, outcome TEXT NOT NULL,
        PRIMARY KEY(job_id, step_id)
      );
    `);
    this.saver.db.prepare("UPDATE harness_jobs SET status='interrupted' WHERE status='running'").run();
    this.saver.db.prepare("UPDATE harness_attempts SET status='remote_unknown' WHERE status='running'").run();
  }

  create(plan: AnyHarnessPlan) {
    validatePlan(plan);
    const serialized = "version" in plan ? stringifyCreatorTextRequest(plan) : JSON.stringify(plan);
    const hash = createHash("sha256").update(serialized).digest("hex");
    const existing = this.row(plan.id, false);
    if (existing) {
      if (existing.hash !== hash) throw new HarnessError("conflict", "This job ID already belongs to different input.");
      return false;
    }
    const now = Date.now();
    this.saver.db.prepare("INSERT INTO harness_jobs VALUES (?, ?, ?, 'queued', ?, ?, NULL)")
      .run(plan.id, hash, serialized, now, now);
    return true;
  }

  private row(id: string, required = true): any {
    if (!validId(id)) throw new HarnessError("input", "Invalid job ID.");
    const row = this.saver.db.prepare("SELECT * FROM harness_jobs WHERE id=?").get(id);
    if (!row && required) throw new HarnessError("not_found", "Experiment job not found.");
    return row;
  }

  private graph(plan: AnyHarnessPlan) {
    const builder = new StateGraph<typeof State, typeof State.State, typeof State.Update, string>(State);
    const addRequest = (id: string, prepare: (state: typeof State.State) => HarnessRequest | null) => {
      return builder.addNode(id, async (state, config) => {
        const request = prepare(state as typeof State.State);
        if (!request) return { outcomes: { [id]: { status: 200, body: { briefs: [], skipped: true }, acceptedRegionIds: [], issues: [] } } };
        const serialized = JSON.stringify(request);
        const hash = contextRevision(request);
        const previous: any = this.saver.db.prepare("SELECT hash FROM harness_inputs WHERE job_id=? AND step_id=?").get(plan.id, id);
        if (previous && previous.hash !== hash) throw new HarnessError("context_changed", "Prepared input changed; no request was sent.");
        this.saver.db.prepare("INSERT OR IGNORE INTO harness_inputs VALUES (?, ?, ?, ?, ?, ?)")
          .run(plan.id, id, hash, state.context?.revision || null, serialized, Date.now());
        const receipt: any = this.saver.db.prepare("SELECT outcome FROM harness_receipts WHERE job_id=? AND step_id=?").get(plan.id, id);
        if (receipt) return { outcomes: { [id]: JSON.parse(receipt.outcome) } };
        const count = (this.saver.db.prepare(
          "SELECT COUNT(*) AS n FROM harness_attempts WHERE job_id=? AND step_id=?",
        ).get(plan.id, request.id) as any).n;
        if (count >= (this.options.maxAttempts ?? 2)) {
          throw new HarnessError("attempt_limit", "Attempt budget exhausted; no new request was sent.");
        }
        const attempt = count + 1;
        this.saver.db.prepare("INSERT INTO harness_attempts VALUES (?, ?, ?, ?, NULL, 'running', NULL)")
          .run(plan.id, request.id, attempt, Date.now());
        try {
          config.signal?.throwIfAborted();
          const reply = await this.execute(structuredClone(request), config.signal!, plan.id);
          const outcome = outcomeFor(request, reply);
          // A received result survives even a crash before LangGraph's next checkpoint.
          this.saver.db.transaction(() => {
            this.saver.db.prepare("INSERT INTO harness_receipts VALUES (?, ?, ?)")
              .run(plan.id, id, JSON.stringify(outcome));
            this.saver.db.prepare("UPDATE harness_attempts SET status=?, finished_at=? WHERE job_id=? AND step_id=? AND attempt=?")
              .run(outcome.issues.length ? "content_error" : "received", Date.now(), plan.id, request.id, attempt);
          })();
          return { outcomes: { [request.id]: outcome } };
        } catch (caught) {
          const error = classifyHarnessError(caught);
          this.saver.db.prepare("UPDATE harness_attempts SET status=?, finished_at=?, error=? WHERE job_id=? AND step_id=? AND attempt=?")
            .run(error.remoteUnknown ? "remote_unknown" : error.category, Date.now(), safeMessage(error), plan.id, request.id, attempt);
          throw error;
        }
      }, {
        retryPolicy: {
          maxAttempts: this.options.maxAttempts ?? 2,
          initialInterval: this.options.retryDelayMs ?? 1000, backoffFactor: 2, jitter: false,
          retryOn: error => error instanceof HarnessError && error.retryable && !error.remoteUnknown,
        },
      });
    };
    if (!("version" in plan)) {
      for (const request of plan.requests) addRequest(request.id, () => request).addEdge(START, request.id).addEdge(request.id, END);
    } else {
      const fillIds = plan.regionBatches.map((_, index) => `fill-${index}`);
      const batches = contextBriefBatches(plan);
      for (let index = 0; index < fillIds.length; index++) {
        addRequest(fillIds[index], () => fillContextRequest(plan, index)).addEdge(START, fillIds[index]);
      }
      const merge = builder.addNode("context-scenes", state => {
        try { return { context: mergeContextScenes(plan, state.outcomes) }; }
        catch (error) {
          return { outcomes: { "context-scenes": { status: 422, body: {}, acceptedRegionIds: [], issues: [safeMessage(error)] } } };
        }
      });
      // These nodes share one superstep. A surviving completion must still trigger
      // the join when a sibling's pending result was saved just before cancellation.
      for (const id of fillIds) merge.addEdge(id, "context-scenes");
      merge.addConditionalEdges("context-scenes", state => Object.values(state.outcomes).some(row => row.issues.length)
        ? END : batches.map((_, index) => `brief-${index}`));
      batches.forEach((batch, index) => {
        addRequest(`brief-${index}`, state => briefContextRequest(state.context!, batch, index))
          .addEdge(`brief-${index}`, "context-briefs");
      });
      builder.addNode("context-briefs", state => ({ context: mergeContextBriefs(state.context!, state.outcomes) }))
        .addEdge("context-briefs", END);
    }
    return builder.compile({ checkpointer: this.saver });
  }

  start(id: string, acknowledgeNewRequest = false) {
    const row = this.row(id);
    if (this.active.has(id) || ["completed", "needs_attention"].includes(row.status)) return;
    const unknown = this.saver.db.prepare(
      `SELECT 1 FROM harness_attempts a WHERE job_id=? AND status IN ('remote_unknown', 'received')
       AND NOT EXISTS (SELECT 1 FROM harness_receipts r WHERE r.job_id=a.job_id AND r.step_id=a.step_id) LIMIT 1`,
    ).get(id);
    if (row.status !== "queued" && unknown && !acknowledgeNewRequest) {
      throw new HarnessError("ack_required", "Unfinished steps may create new provider calls; explicit acknowledgement required.");
    }
    this.saver.db.prepare("UPDATE harness_jobs SET status='running', updated_at=?, error=NULL WHERE id=?").run(Date.now(), id);
    const work = Promise.resolve().then(async () => {
      const plan: AnyHarnessPlan = JSON.parse(row.plan);
      const graph = this.graph(plan);
      const config = { configurable: { thread_id: id } };
      const state = await graph.getState(config);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(
        new HarnessError("timeout", "Experiment active-run budget reached; remote status is unknown.", false, true),
      ), this.options.budgetMs ?? 600_000);
      try {
        const result = state.createdAt && !state.next.length
          ? state.values as typeof State.State
          : await graph.invoke(state.createdAt ? null : { outcomes: {},
            ...("version" in plan ? { context: contextFor(plan.scenario) } : {}) }, {
            ...config, durability: "sync", signal: controller.signal, callbacks: [],
          });
        const status = Object.values(result.outcomes || {}).some(value => value.issues.length) ? "needs_attention" : "completed";
        if ("version" in plan && status === "completed") {
          const expected = [...plan.regionBatches.map((_, i) => `fill-${i}`),
            ...contextBriefBatches(plan).map((_, i) => `brief-${i}`)];
          if (expected.some(id => !result.outcomes[id])) {
            throw new HarnessError("incomplete_workflow", "Dependent steps were not all completed; task is not accepted.");
          }
          const verified = mergeContextBriefs(mergeContextScenes(plan, result.outcomes), result.outcomes);
          if (result.context?.revision !== verified.revision) {
            throw new HarnessError("incomplete_context", "Final shared context differs from the accepted results; task is not accepted.");
          }
        }
        this.saver.db.prepare("UPDATE harness_jobs SET status=?, updated_at=? WHERE id=?").run(status, Date.now(), id);
      } catch (error) {
        throw controller.signal.aborted ? controller.signal.reason : error;
      } finally { clearTimeout(timer); }
    }).catch(error => {
      this.saver.db.prepare("UPDATE harness_jobs SET status='failed', updated_at=?, error=? WHERE id=?")
        .run(Date.now(), JSON.stringify({ category: classifyHarnessError(error).category, message: safeMessage(error) }), id);
    }).finally(() => { this.active.delete(id); });
    this.active.set(id, work);
  }

  async inspect(id: string, includeResults = true) {
    const row = this.row(id);
    const state = await this.graph(JSON.parse(row.plan)).getState({ configurable: { thread_id: id } });
    const outcomes = (state.values as typeof State.State)?.outcomes || {};
    const context = (state.values as typeof State.State)?.context;
    const visibleOutcomes: Record<string, Pick<HarnessOutcome, "acceptedRegionIds" | "issues"> & Partial<HarnessReply>>
      = includeResults ? outcomes : Object.fromEntries(Object.entries(outcomes).map(([key, value]) =>
        [key, { acceptedRegionIds: value.acceptedRegionIds, issues: value.issues }]));
    return {
      id, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at,
      error: row.error ? JSON.parse(row.error) : null, pending: state.next,
      attempts: this.saver.db.prepare("SELECT * FROM harness_attempts WHERE job_id=? ORDER BY started_at, step_id").all(id),
      outcomes: visibleOutcomes,
      ...(context ? { context: includeResults ? context : {
        revision: context.revision, projectId: context.scenario.id,
        scenes: context.scenario.presetLocations?.length || 0,
        researchRecords: context.scenario.creativeBrief?.researchRecords?.length || 0,
      } } : {}),
      inputs: this.saver.db.prepare(`SELECT step_id, hash, context_revision, created_at${includeResults ? ", request" : ""}
        FROM harness_inputs WHERE job_id=? ORDER BY created_at, step_id`).all(id).map((item: any) =>
        includeResults ? { ...item, request: JSON.parse(item.request) } : item),
    };
  }

  async wait(id: string) { await this.active.get(id); return this.inspect(id); }
  async close() { await Promise.all(this.active.values()); this.saver.db.close(); }
}
