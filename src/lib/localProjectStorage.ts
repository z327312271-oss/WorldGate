import { assertProjectLibrary, isLibraryRevision } from "../../shared/scenarioLibraryFormat.js";
import { captureCard, copyCard, initialCard, rememberCard, sameCardView } from "./scenarioCardSnapshot";
import { readScenarioStream, scenarioBatchBody } from "./scenarioStream";
import type { Scenario } from "../types/game";

const LOCAL_PROJECT_LIBRARY_ROUTE = "/api/local-projects/scenarios";
const LOCAL_PROJECT_EXPORT_ROUTE = "/api/local-projects/export";

export type CreatorProjectStorageLocation =
  | { kind: "project-directory"; path: string }
  | { kind: "browser" };

export async function getCreatorProjectStorageLocation(): Promise<CreatorProjectStorageLocation> {
  const response = await fetch("/api/local-projects/status", {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 404 || response.status === 405) {
    return { kind: "browser" };
  }
  if (!response.ok) throw new Error("暂时无法确认工程保存位置。");
  // Production's SPA fallback may return index.html for the development-only route.
  if (response.headers.get("content-type")?.includes("text/html")) {
    return { kind: "browser" };
  }
  const payload = await response.json();
  if (payload?.available !== true || typeof payload?.projectLibrary !== "string" || !payload.projectLibrary) {
    throw new Error("暂时无法确认工程保存位置。");
  }
  return { kind: "project-directory", path: payload.projectLibrary };
}

type ScenarioLibraryState = {
  acceptsBatch?: boolean;
  queue: Promise<unknown>;
  lastSave: Promise<void>;
  pending?: {
    order: string[];
    cards: Map<string, Scenario>;
    view: Map<string, Scenario>;
    readRevision: number;
    result: Promise<void>;
  };
  updatedAt: string | null;
  onDisk: Map<string, Scenario>;
  view: Map<string, Scenario>;
  readRevision: number;
};

// Old in-flight callbacks and new HMR imports must keep the same mutable state.
const scenarioLibrary: ScenarioLibraryState = import.meta.hot?.data.scenarioLibrary ?? {
  queue: Promise.resolve(),
  lastSave: Promise.resolve(),
  updatedAt: null,
  onDisk: new Map(),
  view: new Map(),
  readRevision: 0,
};
if (import.meta.hot) {
  // Upgrade the former id-only cache without exposing editor objects as baselines.
  if (!(scenarioLibrary.onDisk instanceof Map)) {
    const oldIds = scenarioLibrary.onDisk as Set<string>;
    scenarioLibrary.onDisk = new Map();
    for (const [id, editor] of scenarioLibrary.view) {
      const card = captureCard(editor);
      scenarioLibrary.view.set(id, card);
      if (oldIds.has(id)) scenarioLibrary.onDisk.set(id, card);
    }
  }
  import.meta.hot.data.scenarioLibrary = scenarioLibrary;
}

export function waitForLocalScenarioLibrarySave() {
  return scenarioLibrary.lastSave;
}

export function rememberLocalScenarioLibraryView(scenarios: Scenario[], replace = true) {
  if (replace) scenarioLibrary.view = new Map();
  for (const scenario of scenarios) {
    // Explicit replacement records the current display, even after an in-place
    // normalization. Initial hydration already took a private snapshot.
    scenarioLibrary.view.set(scenario.id, replace ? captureCard(scenario) : initialCard(scenario));
  }
}

export const LOCAL_SCENARIO_LIBRARY_CONFLICT_EVENT = "world-gate:scenario-library-conflict";

export class LocalScenarioLibraryConflictError extends Error {
  latestUpdatedAt: string;

  constructor(message: string, latestUpdatedAt = "") {
    super(message);
    this.name = "LocalScenarioLibraryConflictError";
    this.latestUpdatedAt = latestUpdatedAt;
  }
}

export function isLocalScenarioLibraryConflictError(
  error: unknown,
): error is LocalScenarioLibraryConflictError {
  return error instanceof LocalScenarioLibraryConflictError
    || (error instanceof Error && error.name === "LocalScenarioLibraryConflictError"
      && "latestUpdatedAt" in error && typeof error.latestUpdatedAt === "string");
}

async function readJsonResponse(response: Response) {
  const payload = await response.json().catch(() => null);
  if (response.status === 409 && payload?.code === "scenario_library_conflict") {
    throw new LocalScenarioLibraryConflictError(
      String(payload?.error || "另一个页面已经保存了更新版本。"),
      String(payload?.updatedAt || ""),
    );
  }
  if (!response.ok) {
    throw new Error(String(payload?.error || `HTTP ${response.status}`));
  }
  if (!payload || typeof payload !== "object" || payload.ok === false || payload.error) {
    throw new Error("工程库没有返回有效结果，请核对保存状态。");
  }
  return payload;
}

async function readLibraryJson(response: Response) {
  const payload = await readJsonResponse(response);
  if (payload.updatedAt !== null || payload.scenarios !== null) assertProjectLibrary(payload);
  return payload as { updatedAt: string | null; scenarios: Scenario[] | null };
}

export async function loadLocalScenarioLibrary(prepare: (scenario: Scenario) => Scenario = item => item): Promise<Scenario[] | null> {
  // Reads are ordering barriers: later edits cannot replace a pre-read save.
  scenarioLibrary.pending = undefined;
  const lastSave = scenarioLibrary.lastSave;
  const read = async () => {
    const response = await fetch(LOCAL_PROJECT_LIBRARY_ROUTE, {
      cache: "no-store",
      headers: { Accept: "application/x-ndjson" },
    });
    const originals = new Map<string, Scenario>();
    const baseline = new Map<string, Scenario>();
    const expose = (raw: Scenario) => {
      const prepared = prepare(raw);
      const editor = copyCard(prepared);
      originals.set(editor.id, raw);
      baseline.set(editor.id, prepared);
      rememberCard(editor, prepared);
      return editor;
    };
    const streamed = response.ok && response.headers.get("content-type")?.includes("application/x-ndjson");
    const { updatedAt, scenarios } = streamed ? await readScenarioStream(response, expose) : await readLibraryJson(response);
    const view = streamed ? scenarios : scenarios?.map(expose) ?? null;
    scenarioLibrary.acceptsBatch = response.headers.get("accept-patch")?.includes("application/x-ndjson");
    const changed = updatedAt !== scenarioLibrary.updatedAt;
    if (changed) scenarioLibrary.readRevision++;
    scenarioLibrary.updatedAt = updatedAt;
    // Keep both halves of the same baseline while an edit waits behind this read.
    if (changed || scenarioLibrary.lastSave === lastSave) {
      scenarioLibrary.onDisk = originals;
      scenarioLibrary.view = baseline;
    }
    return view;
  };
  const result = scenarioLibrary.queue.then(read, read);
  // Only the caller needs the editor copies. Keep an ordering barrier without
  // holding every loaded card alive in the shared queue after it settles.
  scenarioLibrary.queue = result.then(() => undefined, () => undefined);
  return result;
}

export function saveLocalScenarioLibrary(scenarios: Scenario[], view: Scenario[] = scenarios) {
  const prepared = scenarios.map(card => captureCard(card));
  const displayed = view === scenarios ? prepared : view.map(card => captureCard(card));
  return queueScenarioSnapshots(prepared, displayed);
}

// Both arrays contain only private snapshots. Retain references for unchanged
// projects so an in-flight edit or deletion can be undone even after it lands.
export function queueScenarioSnapshots(prepared: Scenario[], displayed: Scenario[]) {
  const order = prepared.map(card => card.id);
  const viewSnapshot = new Map(displayed.map(card => [card.id, card]));
  const cards = new Map<string, Scenario>();
  for (const card of prepared) {
    const prior = scenarioLibrary.view.get(card.id);
    const original = prior && sameCardView(prior, viewSnapshot.get(card.id)) && scenarioLibrary.onDisk.get(card.id);
    cards.set(card.id, original || card);
  }
  const readRevision = scenarioLibrary.readRevision;
  if (
    scenarioLibrary.pending?.readRevision === readRevision &&
    "cards" in scenarioLibrary.pending
  ) {
    scenarioLibrary.pending.order = order;
    scenarioLibrary.pending.cards = cards;
    scenarioLibrary.pending.view = viewSnapshot;
    return scenarioLibrary.pending.result;
  }
  const pending = { order, cards, view: viewSnapshot, readRevision, result: Promise.resolve() };
  scenarioLibrary.pending = pending;
  const write = async () => {
    if (scenarioLibrary.pending === pending) scenarioLibrary.pending = undefined;
    const { order, cards, view: viewSnapshot, readRevision } = pending;
    try {
      // Only our own acknowledged saves may advance a queued snapshot's CAS base.
      if (scenarioLibrary.readRevision !== readRevision) {
        throw new LocalScenarioLibraryConflictError(
          "项目库在等待保存期间已更新；当前旧快照没有覆盖本地项目，请重新加载后再编辑。",
          scenarioLibrary.updatedAt || "",
        );
      }
      // Only now is the outcome of all previous requests known.
      const upserts = new Map<string, Scenario>();
      for (const [id, card] of cards) {
        if (scenarioLibrary.onDisk.get(id) !== card) upserts.set(id, card);
      }
      const batch = scenarioLibrary.acceptsBatch && upserts.size > 1
        ? await scenarioBatchBody(order, upserts, scenarioLibrary.updatedAt) : null;
      let response = await fetch(LOCAL_PROJECT_LIBRARY_ROUTE, {
        method: "PATCH",
        headers: { "Content-Type": batch?.type ?? "application/json" },
        body: batch ?? JSON.stringify({ order, upserts: [...upserts.values()], expectedUpdatedAt: scenarioLibrary.updatedAt }),
      });
      if (response.status === 404 || response.status === 405) {
        // A server started before the incremental route existed still accepts full saves.
        // Only legacy servers need a raw snapshot. Never replace untouched disk
        // projects with their display-normalized versions, even on this fallback.
        const raw = await readLibraryJson(await fetch(LOCAL_PROJECT_LIBRARY_ROUTE, {cache: "no-store"}));
        if ((raw?.updatedAt ?? null) !== scenarioLibrary.updatedAt) {
          throw new LocalScenarioLibraryConflictError("项目库在等待保存期间已更新，请重新加载。", raw?.updatedAt);
        }
        const originals = new Map<string, Scenario>((raw?.scenarios || []).map((s: Scenario) => [s.id, s]));
        const persisted = order.map(id => upserts.get(id) ?? originals.get(id));
        if (persisted.some(card => !card)) throw new Error("项目库缺少未修改的工程，请重新加载。");
        response = await fetch(LOCAL_PROJECT_LIBRARY_ROUTE, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scenarios: persisted,
            expectedUpdatedAt: scenarioLibrary.updatedAt,
          }),
        });
      }
      const payload = await readJsonResponse(response);
      // Older servers confirm only the revision. If present, the count must
      // cover the entire submitted order, including unchanged projects.
      if (!isLibraryRevision(payload.updatedAt) || ("count" in payload && payload.count !== order.length)
          || ("ok" in payload && payload.ok !== true)) {
        throw new Error("没有收到完整的工程库保存确认，请核对保存状态。");
      }
      scenarioLibrary.updatedAt = payload.updatedAt;
      scenarioLibrary.onDisk = cards;
      scenarioLibrary.view = viewSnapshot;
    } catch (error) {
      if (isLocalScenarioLibraryConflictError(error) && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(LOCAL_SCENARIO_LIBRARY_CONFLICT_EVENT, {
          detail: { latestUpdatedAt: error.latestUpdatedAt },
        }));
      }
      throw error;
    }
  };
  const result = scenarioLibrary.queue.then(write, write);
  pending.result = result;
  scenarioLibrary.queue = result;
  scenarioLibrary.lastSave = result;
  return result;
}

export async function saveCreatorProjectPackageLocally(
  projectPackage: unknown,
  scenario: Pick<Scenario, "id" | "title">,
) {
  const response = await fetch(LOCAL_PROJECT_EXPORT_ROUTE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectPackage,
      scenarioId: scenario.id,
      title: scenario.title,
    }),
  });
  const payload = await readJsonResponse(response);
  if (typeof payload.path !== "string" || !payload.path.trim()) throw new Error("未收到工程文件保存位置。");
  return payload.path;
}
