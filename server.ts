import express from "express";
import path from "path";
import dotenv from "dotenv";
import { creatorResearchMiddleware } from "./server/creatorResearch";
import { registerCreatorParallelTransport } from "./server/creatorParallelTransport";
import { creatorRunTimingMiddleware, creatorTimingRun } from "./server/creatorRunTiming";
import { registerDiscoveryRoutes } from "./server/routes/discoveryRoutes";
import { registerLatencyRoutes } from "./server/routes/latencyRoutes";
import { registerRoundRoutes } from "./server/routes/roundRoutes";
import { registerScenarioImageRoutes } from "./server/routes/scenarioImageRoutes";
import { registerScenarioRoutes } from "./server/routes/scenarioRoutes";
import { registerSceneRoutes } from "./server/routes/sceneRoutes";

import { registerWorldSaveRoutes } from "./server/routes/worldSaveRoutes";
import { createDeliveryImageMiddleware } from "./server/deliveryImages";
import { registerMapDepthRoutes } from "./server/mapDepth";
import { registerPanoramaLightingRoutes } from "./server/panoramaLighting";
import {
  applyServerProviderDefaults,
  attachProviderTrace,
  runWithProviderTrace,
} from "./server/providerUtils";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && (err.type === "entity.parse.failed" || err instanceof SyntaxError)) {
      res.status(400).json({ error: "请求体不是合法的 JSON。" });
      return;
    }
    if (err && err.type === "entity.too.large") {
      res.status(413).json({ error: "请求体过大，已超出服务端限制。" });
      return;
    }
    next(err);
  });
  if (process.env.NODE_ENV !== "production") {
    (await import("./server/routes/localPlayerSaves")).registerLocalPlayerSaves(app);
  }
  app.use(creatorResearchMiddleware);
  app.use((req, res, next) => {
    applyServerProviderDefaults(req.body);
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => originalJson(attachProviderTrace(body))) as typeof res.json;
    runWithProviderTrace(Boolean(creatorTimingRun(req)) || req.body?.traceProviderRequests === true
      || process.env.NODE_ENV === "development" && req.path === "/api/generate-map-region-plan", next);
  });
  app.use(creatorRunTimingMiddleware);
  const generatedImageDir = path.join(process.cwd(), "output", "generated-images");
  app.use("/generated-images", createDeliveryImageMiddleware(generatedImageDir));
  app.use("/generated-images", express.static(generatedImageDir));
  if (process.env.NODE_ENV !== "production") {
    app.get(/^\/entrance-outline-demo(?:\/)?$/, (_req, res) => {
      res.sendFile(path.join(process.cwd(), "preview", "entrance-outline-demo.html"));
    });
  }

  registerScenarioRoutes(app);
  registerCreatorParallelTransport(app);
  registerScenarioImageRoutes(app);
  registerDiscoveryRoutes(app);
  registerLatencyRoutes(app);
  if (process.env.NODE_ENV !== "production") {
    const [{ registerCreatorDeepAgentRoutes }, { registerLocalProjectRoutes }, { registerCharacterAnimationRoutes }] = await Promise.all([
      import("./server/creatorDeepAgentRoutes"),
      import("./server/routes/localProjectRoutes"),
      import("./server/routes/characterAnimationRoutes"),
    ]);
    registerCreatorDeepAgentRoutes(app, { port: PORT });
    if (process.env.CREATOR_HARNESS_EXPERIMENT === "1") {
      const { registerCreatorHarnessRoutes } = await import("./server/creatorHarnessRoutes");
      registerCreatorHarnessRoutes(app, { port: PORT });
    }
    (await import("./server/routes/daybook")).registerDaybook(app);
    registerLocalProjectRoutes(app);
    registerCharacterAnimationRoutes(app);
  }
  if (process.env.ENABLE_LEGACY_ROUND === "true") {
    registerRoundRoutes(app);
  }
  registerSceneRoutes(app);
  registerMapDepthRoutes(app);
  registerPanoramaLightingRoutes(app);
  app.get("/api/workflows/enabled", (_req, res) => { res.json({ enabled: false }); });
  registerWorldSaveRoutes(app);

  if (process.env.NODE_ENV !== "production") {
    const [{ createServer: createViteServer }, { default: react }, { default: tailwindcss }] = await Promise.all([
      import("vite"),
      import("@vitejs/plugin-react"),
      import("@tailwindcss/vite"),
    ]);
    const vite = await createViteServer({
      configFile: false,
      root: process.cwd(),
      plugins: [react(), tailwindcss()],
      resolve: {
        alias: {
          "@": process.cwd(),
        },
      },
      server: {
        middlewareMode: true,
        hmr: { port: Number(process.env.VITE_HMR_PORT) || 24678 },
        watch: {
          ignored: [
            "**/output/**",
            "**/.local/**",
            "**/server/**",
            "**/server.ts",
            "**/SESSION_CONTEXT.md",
            "**/AGENTS.md",
            "**/docs/**",
            "**/workflows/**",
            "**/scripts/**",
            "**/experiments/**",
            "**/artifacts/**",
            "**/.playwright-cli/**",
            "**/local-dev*.log",
          ],
        },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.get(/^\/.*\.(?:cjs|map)$/i, (_req, res) => {
      res.status(404).end();
    });
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "127.0.0.1", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
  // Text generation owns its own finite provider/activity deadlines. Do not
  // let Node's default long-request boundary close a still-live creator job
  // before the route can return its checkpoint or final result.
  server.requestTimeout = 0;
  server.timeout = 0;
  server.headersTimeout = 120000;
  server.keepAliveTimeout = 65000;
}

process.on("unhandledRejection", (reason) => {
  console.error("[server] Unhandled promise rejection (kept alive):", reason);
});

startServer();
