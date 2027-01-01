import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { attachProviderTrace } from "./providerUtils";

export function creatorTimingRun(req: Pick<Request, "headers">) {
  if (process.env.NODE_ENV === "production") return "";
  try {
    const referrer = new URL(String(req.headers.referer || ""));
    if (!["localhost", "127.0.0.1"].includes(referrer.hostname)) return "";
    const run = referrer.searchParams.get("creatorTiming") || "";
    return /^[a-z0-9][a-z0-9-]{0,79}$/.test(run) ? run : "";
  } catch {
    return "";
  }
}

function record(run: string, event: Record<string, unknown>) {
  try {
    const directory = path.resolve("output/inspection/creator-run-timing", run);
    mkdirSync(directory, { recursive: true });
    appendFileSync(path.join(directory, "events.ndjson"), JSON.stringify(event) + "\n");
  } catch (error) {
    console.error("Creator timing could not be saved:", error);
  }
}

// Opt-in local measurements only. No request bodies, settings or credentials.
export const creatorRunTimingMiddleware: RequestHandler = (req, res, next) => {
  const run = creatorTimingRun(req);
  if (!run) return next();
  if (req.path === "/api/dev/creator-timing" && req.method === "POST") {
    const { event, stage, at, durationMs, status, scenarioId, attemptId } = req.body || {};
    if (!["run-start", "run-end", "stage-start", "stage-end"].includes(event)
      || !Number.isFinite(at) || typeof scenarioId !== "string"
      || typeof attemptId !== "string") {
      res.status(400).json({ error: "Invalid timing event" });
      return;
    }
    record(run, {
      type: "stage", event, stage: String(stage || "").slice(0, 80), at,
      durationMs: Number.isFinite(durationMs) ? durationMs : undefined,
      status: ["passed", "failed"].includes(status) ? status : undefined,
      scenarioId: scenarioId.slice(0, 160), attemptId: attemptId.slice(0, 80),
    });
    res.status(204).end();
    return;
  }
  if (!req.path.startsWith("/api/") || req.method !== "POST") return next();
  const startedAt = Date.now();
  const id = randomUUID();
  const metadata = {
    id, route: req.path, startedAt,
    scenarioId: String(req.body?.creatorResearch?.projectId || req.body?.scenario?.id || "").slice(0, 160),
    regionId: String(req.body?.targetRegion?.id || req.body?.regionId || "").slice(0, 160),
    regionName: String(req.body?.targetRegion?.name || "").slice(0, 160),
    ...(Array.isArray(req.body?.targetRegions) ? {
      regionIds: req.body.targetRegions.map((region: any) => String(region?.id || "").slice(0, 80)),
      regionNames: req.body.targetRegions.map((region: any) => String(region?.name || "").slice(0, 80)),
    } : {}),
    characterId: String(req.body?.characterId || req.body?.character?.id || "").slice(0, 160),
  };
  record(run, { type: "request-start", ...metadata });
  let semanticError = false;
  let providerTrace: unknown;
  const captureTrace = () => {
    providerTrace = attachProviderTrace({}).providerTrace?.map(({ keyFingerprint, keySlot, ...trace }) => trace);
  };
  const json = res.json.bind(res);
  res.json = ((body: any) => {
    semanticError = Boolean(body?.error
      || Array.isArray(body?.regionalResults) && body.regionalResults.some((region: any) => region.error)
      || Array.isArray(body?.failures) && body.failures.length);
    captureTrace();
    return json(body);
  }) as typeof res.json;
  const end = res.end.bind(res);
  res.end = ((...args: any[]) => {
    captureTrace();
    return (end as (...values: any[]) => typeof res)(...args);
  }) as typeof res.end;
  let recorded = false;
  const finish = () => {
    if (recorded) return;
    recorded = true;
    const finishedAt = Date.now();
    record(run, {
      type: "request-end", ...metadata, finishedAt, durationMs: finishedAt - startedAt,
      httpStatus: res.statusCode, aborted: !res.writableFinished, semanticError, providerTrace,
    });
  };
  res.once("finish", finish);
  res.once("close", finish);
  next();
};
