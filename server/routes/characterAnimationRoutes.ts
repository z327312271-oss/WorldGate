import type { Express } from "express";
import { animationAvailability, cancelAnimation, getAnimationJob, lookupAnimation, startAnimation } from "../characterAnimation";

export function registerCharacterAnimationRoutes(app: Express) {
  app.use("/api/character-animations", (req, res, next) => {
    const origin = req.get("origin");
    const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress || "");
    let sameOrigin = !origin;
    try {
      const host = new URL(`http://${req.get("host")}`);
      sameOrigin = ["localhost", "127.0.0.1", "[::1]"].includes(host.hostname) && (!origin || new URL(origin).host === host.host);
    } catch { sameOrigin = false; }
    if (!local || !sameOrigin || process.env.NODE_ENV === "production") {
      res.status(403).json({ error: "人物动画实验仅允许本机游戏页面访问。" }); return;
    }
    if (req.method === "POST" && !req.is("application/json")) {
      res.status(415).json({ error: "请使用 JSON 提交人物任务。" }); return;
    }
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.get("/api/character-animations/status", async (_req, res) => {
    res.json(await animationAvailability());
  });
  app.post("/api/character-animations/lookup", async (req, res) => {
    try { res.json({ job: await lookupAnimation(req.body?.image) }); }
    catch { res.status(400).json({ error: "无法读取这张本地人物图。" }); }
  });
  app.post("/api/character-animations/jobs", async (req, res) => {
    try { res.status(202).json({ job: await startAnimation(req.body) }); }
    catch (error: any) { res.status(400).json({ error: error?.message || "无法创建人物动画任务。" }); }
  });
  app.get("/api/character-animations/jobs/:id", async (req, res) => {
    try {
      const job = await getAnimationJob(req.params.id);
      if (!job) { res.status(404).json({ error: "任务不存在。" }); return; }
      res.json({ job });
    } catch { res.status(400).json({ error: "任务编号或任务记录无效。" }); }
  });
  app.delete("/api/character-animations/jobs/:id", async (req, res) => {
    try { res.json({ cancelled: await cancelAnimation(req.params.id) }); }
    catch { res.status(400).json({ error: "任务编号无效。" }); }
  });
}
