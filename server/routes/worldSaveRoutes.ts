import express, { type Express } from "express";
import crypto from "crypto";
import {
  WORLD_SAVE_DIR, WORLD_SAVE_ROUTE, WORLD_SAVE_VERSION, assertValidSave, copyThumbnailIfPresent,
  countHotspots, createSaveId, deleteSave, listSaves, readSave, sanitizeSaveId, sanitizeSaveName,
  summarizeSave, withSave, writeSaveFile, writeThumbnailIfPresent, type WorldSaveData,
} from "../worldSaveStore";

function getConfiguredAdminKey() {
  return String(process.env.WORLD_ADMIN_KEY || "").trim();
}

function hasMatchingAdminKey(providedKey: unknown) {
  const configuredKey = getConfiguredAdminKey();
  const candidate = String(providedKey || "");
  if (!configuredKey || !candidate) return false;
  const expected = Buffer.from(configuredKey, "utf8");
  const actual = Buffer.from(candidate, "utf8");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function requireAdmin(req: express.Request, res: express.Response) {
  if (!getConfiguredAdminKey()) {
    res.status(503).json({ error: "管理员通道尚未配置 WORLD_ADMIN_KEY。" });
    return false;
  }
  if (!hasMatchingAdminKey(req.header("x-world-admin-key"))) {
    res.status(401).json({ error: "管理员口令不正确。" });
    return false;
  }
  return true;
}

export function registerWorldSaveRoutes(app: Express) {
  app.use(WORLD_SAVE_ROUTE, async (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    return next();
  });

  app.use(WORLD_SAVE_ROUTE, express.static(WORLD_SAVE_DIR));

  app.get("/api/world-saves", async (_req, res) => {
    try {
      res.json({ saves: await listSaves() });
    } catch (error) {
      console.error("[world-save:list]", error);
      res.status(500).json({ error: "读取本地存档列表失败。" });
    }
  });

  app.get("/api/admin/status", (req, res) => {
    const configured = Boolean(getConfiguredAdminKey());
    res.json({
      configured,
      authenticated: configured && hasMatchingAdminKey(req.header("x-world-admin-key")),
    });
  });

  app.delete("/api/admin/world-saves/:id", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const id = sanitizeSaveId(req.params.id);
      await withSave(id, async () => {
        const save = await readSave(id);
        if (!save) {
          res.status(404).json({ error: "没有找到这个公共世界。" });
          return;
        }
        await deleteSave(save.id);
        console.log("[world-save:admin-delete]", { id: save.id, name: save.name });
        res.json({ ok: true, id: save.id });
      });
    } catch (error) {
      console.error("[world-save:admin-delete]", error);
      res.status(500).json({ error: "管理员删除公共世界失败。" });
    }
  });

  app.get("/api/world-saves/:id", async (req, res) => {
    try {
      const id = sanitizeSaveId(req.params.id);
      await withSave(id, async () => {
        const save = await readSave(id);
        if (!save) {
          res.status(404).json({ error: "没有找到这个本地存档。" });
          return;
        }
        res.json({ save });
      });
    } catch (error) {
      console.error("[world-save:read]", error);
      res.status(500).json({ error: "读取本地存档失败。" });
    }
  });

  app.post("/api/world-saves", async (req, res) => {
    if (process.env.NODE_ENV === "production" && req.body?.publish !== true) {
      res.status(403).json({ error: "公共世界只能通过明确的发布操作创建。" });
      return;
    }
    try {
      const incoming = req.body || {};
      const existingId = process.env.NODE_ENV === "production"
        ? createSaveId()
        : incoming.id
          ? sanitizeSaveId(incoming.id)
          : createSaveId();
      await withSave(existingId, async () => {
        const now = new Date().toISOString();
        const existing = await readSave(existingId);
        const save: WorldSaveData = {
          version: WORLD_SAVE_VERSION,
          id: existingId,
          name: sanitizeSaveName(incoming.name || existing?.name),
          scenarioId: String(incoming.scenarioId || incoming.session?.selectedScenarioId || ""),
          scenarioTitle: String(incoming.scenarioTitle || existing?.scenarioTitle || "未知剧本"),
          createdAt: existing?.createdAt || now,
          updatedAt: now,
          session: incoming.session,
        };
        assertValidSave(save);

        const thumbnailUrl =
          (await writeThumbnailIfPresent(save.id, incoming.thumbnailDataUrl)) ||
          existing?.thumbnailUrl ||
          incoming.thumbnailUrl;
        if (thumbnailUrl) save.thumbnailUrl = thumbnailUrl;

        await writeSaveFile(save);
        console.log("[world-save:write]", {
          id: save.id,
          name: save.name,
          scenarioId: save.scenarioId,
          scenes: save.session.sceneOrder?.length || 0,
          hotspots: countHotspots(save.session),
        });
        res.json({ save, summary: summarizeSave(save) });
      });
    } catch (error) {
      console.error("[world-save:write]", error);
      res.status(400).json({ error: (error as Error).message || "保存世界失败。" });
    }
  });

  app.patch("/api/world-saves/:id", async (req, res) => {
    if (process.env.NODE_ENV === "production") {
      res.status(403).json({ error: "公共存档不能直接改名，请复制为新分支后继续。" });
      return;
    }
    try {
      const id = sanitizeSaveId(req.params.id);
      await withSave(id, async () => {
        const save = await readSave(id);
        if (!save) {
          res.status(404).json({ error: "没有找到这个本地存档。" });
          return;
        }

        const now = new Date().toISOString();
        const name = sanitizeSaveName(req.body?.name || save.name);
        const updatedSave: WorldSaveData = {
          ...save,
          name,
          updatedAt: now,
          session: {
            ...save.session,
            activeWorldSaveId: save.id,
            activeWorldSaveName: name,
            lastWorldSavedAt: now,
          },
        };
        await writeSaveFile(updatedSave);
        console.log("[world-save:rename]", { id: updatedSave.id, name });
        res.json({ save: updatedSave, summary: summarizeSave(updatedSave) });
      });
    } catch (error) {
      console.error("[world-save:rename]", error);
      res.status(400).json({ error: (error as Error).message || "重命名本地存档失败。" });
    }
  });

  app.post("/api/world-saves/:id/duplicate", async (req, res) => {
    if (process.env.NODE_ENV === "production") {
      res.status(403).json({ error: "公共世界试玩只会创建本机分支。" });
      return;
    }
    try {
      const id = sanitizeSaveId(req.params.id);
      await withSave(id, async () => {
        const sourceSave = await readSave(id);
        if (!sourceSave) {
          res.status(404).json({ error: "没有找到这个本地存档。" });
          return;
        }

        const now = new Date().toISOString();
        const newId = createSaveId();
        const name = sanitizeSaveName(req.body?.name || `${sourceSave.name} 副本`);
        const thumbnailUrl = await copyThumbnailIfPresent(sourceSave.id, newId);
        const save: WorldSaveData = {
          ...sourceSave,
          id: newId,
          name,
          createdAt: now,
          updatedAt: now,
          thumbnailUrl: thumbnailUrl || sourceSave.thumbnailUrl,
          session: {
            ...sourceSave.session,
            activeWorldSaveId: newId,
            activeWorldSaveName: name,
            lastWorldSavedAt: now,
          },
        };
        await writeSaveFile(save);
        console.log("[world-save:duplicate]", {
          sourceId: sourceSave.id,
          id: save.id,
          name: save.name,
        });
        res.json({ save, summary: summarizeSave(save) });
      });
    } catch (error) {
      console.error("[world-save:duplicate]", error);
      res.status(400).json({ error: (error as Error).message || "复制本地存档失败。" });
    }
  });

  app.delete("/api/world-saves/:id", async (req, res) => {
    if (process.env.NODE_ENV === "production") {
      res.status(403).json({ error: "公共存档不能由普通玩家删除。" });
      return;
    }
    try {
      const id = sanitizeSaveId(req.params.id);
      await withSave(id, async () => {
        await deleteSave(id);
        console.log("[world-save:delete]", { id });
        res.json({ ok: true });
      });
    } catch (error) {
      console.error("[world-save:delete]", error);
      res.status(500).json({ error: "删除本地存档失败。" });
    }
  });
}
