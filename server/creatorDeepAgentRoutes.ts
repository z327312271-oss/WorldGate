import type { Express, RequestHandler } from "express";
import path from "node:path";
import { CreatorDeepAgent } from "./creatorDeepAgent";

export function registerCreatorDeepAgentRoutes(app: Express, options: { port?: number; agent?: CreatorDeepAgent } = {}) {
  if (process.env.NODE_ENV === "production") return;
  const port = options.port || 3000;
  let owner = options.agent;
  const agent = () => owner ||= new CreatorDeepAgent(path.resolve(".local/creator-deep-agent/checkpoints.sqlite"), { port });
  const localOnly: RequestHandler = (req, res, next) => {
    const origin = req.headers.origin, host = req.headers.host;
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress || "")
      || ![`localhost:${port}`, `127.0.0.1:${port}`].includes(host || "")
      || origin && ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(origin)) {
      res.status(403).json({ error: "仅限本机创作任务。" }); return;
    }
    res.setHeader("Cache-Control", "no-store");
    next();
  };
  const route = (fn: (req: any, res: any) => any): RequestHandler => async (req, res) => {
    try { await fn(req, res); }
    catch (error: any) { res.status(error?.status === 404 ? 404 : 409).json({ error: error instanceof Error ? error.message : String(error) }); }
  };
  app.post("/api/dev/creator-deep-agent/jobs", localOnly, route((req, res) => {
    const created = agent().create({ id: req.body.id, scenario: req.body.scenario, styleExamples: req.body.styleExamples }, req.body.settings);
    if (created) agent().start(req.body.id, req.body.settings);
    res.status(created ? 202 : 200).json(agent().inspect(req.body.id));
  }));
  app.get("/api/dev/creator-deep-agent/jobs/:id", localOnly, route((req, res) => res.json(agent().inspect(req.params.id, req.query.summary !== "1"))));
  app.get("/api/dev/creator-deep-agent/projects/:id", localOnly, route((req, res) => {
    const id = agent().forProject(req.params.id);
    res.json(id ? agent().inspect(id) : null);
  }));
  app.post("/api/dev/creator-deep-agent/jobs/:id/resume", localOnly, route((req, res) => {
    agent().start(req.params.id, req.body.settings, req.body.acknowledgeNewRequest === true);
    res.status(202).json(agent().inspect(req.params.id));
  }));
  app.post("/api/dev/creator-deep-agent/jobs/:id/pause", localOnly, route((req, res) => {
    agent().pause(req.params.id); res.json(agent().inspect(req.params.id));
  }));
}
