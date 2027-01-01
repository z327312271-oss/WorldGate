import type { Express, RequestHandler } from "express";
import path from "node:path";
import { Agent, fetch } from "undici";
import { defaultSettings } from "../src/config/defaultSettings";
import { CreatorHarness, HarnessError, type HarnessExecutor } from "./creatorHarness";

const transport = new Agent({ headersTimeout: 0, bodyTimeout: 0 });

export const executeCreatorHarnessRequest = (port: number): HarnessExecutor => async (request, signal, jobId) => {
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${port}${request.path}`, {
      dispatcher: transport, method: "POST", signal, redirect: "error",
      headers: { "Content-Type": "application/json", Referer: `http://localhost:${port}/?creatorTiming=${jobId}` },
      body: JSON.stringify({ ...request.body, settings: defaultSettings, traceProviderRequests: true }),
    });
  } catch (error: any) {
    // Only connection refusal establishes that this local route was not reached.
    if (error?.cause?.code === "ECONNREFUSED") throw new HarnessError("local_unavailable", "Local service refused the connection.", true);
    throw new HarnessError("transport_unknown", "Connection interrupted; the existing route may still be generating.", false, true);
  }
  let body: any;
  try { body = JSON.parse(await response.text()); }
  catch { throw new HarnessError("transport_unknown", "No complete route response was received.", false, true); }
  // The existing route owns its provider retries. Never multiply them here.
  if (!response.ok) throw new HarnessError(
    response.status === 429 ? "rate_limit" : "route_failure",
    `HTTP ${response.status}: ${String(body?.error || "Existing route failed.").slice(0, 500)}`,
  );
  return { status: response.status, body };
};

export function registerCreatorHarnessRoutes(app: Express, options?: {
  harness?: CreatorHarness; databasePath?: string; port?: number;
}) {
  if (process.env.NODE_ENV === "production") return;
  let harness = options?.harness;
  const getHarness = () => harness ||= new CreatorHarness(
    options?.databasePath || path.resolve(".local/creator-harness/checkpoints.sqlite"),
    executeCreatorHarnessRequest(options?.port || 3000),
  );
  const localOnly: RequestHandler = (req, res, next) => {
    const address = req.socket.remoteAddress || "";
    const origin = req.headers.origin;
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address)
      || origin && ![`http://localhost:${options?.port || 3000}`, `http://127.0.0.1:${options?.port || 3000}`].includes(origin)) {
      res.status(403).json({ error: "Local development experiment only." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    next();
  };
  const route = (action: (req: any, res: any) => Promise<void>): RequestHandler => async (req, res) => {
    try { await action(req, res); }
    catch (error) {
      const category = error instanceof HarnessError ? error.category : "input";
      res.status(category === "not_found" ? 404 : ["conflict", "ack_required"].includes(category) ? 409 : 400)
        .json({ category, error: error instanceof Error ? error.message : String(error) });
    }
  };
  app.post("/api/dev/creator-harness/jobs", localOnly, route(async (req, res) => {
    const job = getHarness();
    const created = job.create(req.body);
    if (created) job.start(req.body.id);
    res.status(created ? 202 : 200).json(await job.inspect(req.body.id, false));
  }));
  app.get("/api/dev/creator-harness/jobs/:id", localOnly, route(async (req, res) => {
    res.json(await getHarness().inspect(req.params.id, req.query.results === "1"));
  }));
  app.post("/api/dev/creator-harness/jobs/:id/resume", localOnly, route(async (req, res) => {
    getHarness().start(req.params.id, req.body?.acknowledgeNewRequest === true);
    res.status(202).json(await getHarness().inspect(req.params.id, false));
  }));
}
