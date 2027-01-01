import type { Express } from "express";
import { Agent, fetch } from "undici";

const transport = new Agent({ headersTimeout: 0, bodyTimeout: 0 });

const routes = new Set([
  "/api/expand-map-region-locations",
  "/api/generate-location-visual-briefs",
]);

// Keep the existing routes, middleware, prompts and per-request diagnostics.
// Only the browser transport is multiplexed; no model requests are combined.
export function registerCreatorParallelTransport(app: Express, localWindow?: string) {
  app.post("/api/creator-parallel", async (req, res) => {
    const requests = req.body?.requests;
    if (!Array.isArray(requests) || !requests.length || requests.length > 128
      || requests.some(item => !routes.has(item?.path)
        || !item.body || typeof item.body !== "object" || Array.isArray(item.body))) {
      res.status(400).json({ error: "Invalid creator batch" });
      return;
    }
    const port = req.socket.localPort;
    if (!port) {
      res.status(503).json({ error: "Creator service address unavailable" });
      return;
    }
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.flushHeaders();
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    const send = (event: unknown) => {
      if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(event) + "\n");
    };
    const heartbeat = setInterval(() => send({ type: "heartbeat" }), 10000);
    try {
      await Promise.all(requests.map(async (item, index) => {
        try {
          const response = await fetch(`http://127.0.0.1:${port}${item.path}`, {
            dispatcher: transport,
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(localWindow ? { "X-World-Gate-Window": localWindow } : {}),
              ...(req.headers.referer ? { Referer: req.headers.referer } : {}),
            },
            body: JSON.stringify(item.body),
            signal: controller.signal,
            redirect: "error",
          });
          const body = await response.text();
          send({ type: "result", index, status: response.status,
            contentType: response.headers.get("content-type"), body });
        } catch (error) {
          send({ type: "error", index, error: error instanceof Error ? error.message : String(error) });
        }
      }));
      send({ type: "complete" });
    } finally {
      clearInterval(heartbeat);
      res.end();
    }
  });
}
