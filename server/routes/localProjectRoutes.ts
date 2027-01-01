import { readScenarioBatch, ScenarioBatchError } from "../scenarioBatch";
import { addProjectId, validProjectCards } from "../../shared/scenarioLibraryFormat.js";
import { createScenarioFile, sendScenarioSnapshot } from "../scenarioFile";
import type { Express } from "express";
import fs from "fs/promises";
import path from "path";
import { writeAtomically } from "../atomicProjectFile";

const LOCAL_LIBRARY_ROOT = process.env.LOCAL_WORLD_GATE_ROOT
  ? path.resolve(process.env.LOCAL_WORLD_GATE_ROOT)
  : path.join(process.cwd(), ".local", "world-gate");
const PROJECTS_DIR = path.join(LOCAL_LIBRARY_ROOT, "projects");
const BACKUPS_DIR = path.join(LOCAL_LIBRARY_ROOT, "backups");
const SCENARIO_LIBRARY_PATH = path.join(PROJECTS_DIR, "scenarios.json");
const SCENARIO_LIBRARY_BACKUP_PATH = path.join(BACKUPS_DIR, "scenarios.previous.json");
let scenarioLibraryWriteTail: Promise<void> = Promise.resolve();

function runScenarioLibraryWrite<T>(task: () => Promise<T>) {
  const result = scenarioLibraryWriteTail.then(task, task);
  scenarioLibraryWriteTail = result.then(() => undefined, () => undefined);
  return result;
}

function sanitizeFileStem(value: unknown, fallback: string) {
  const safe = String(value || "")
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_")
    .replace(/\s+/g, " ")
    .slice(0, 100);
  return safe || fallback;
}

const scenarios = createScenarioFile(SCENARIO_LIBRARY_PATH, (parts, checkCurrent) =>
  writeAtomically(SCENARIO_LIBRARY_PATH, parts, SCENARIO_LIBRARY_BACKUP_PATH, checkCurrent));

export function registerLocalProjectRoutes(app: Express) {
  app.get("/api/local-projects/status", async (_req, res) => {
    await fs.mkdir(PROJECTS_DIR, { recursive: true });
    await fs.mkdir(BACKUPS_DIR, { recursive: true });
    res.json({
      available: true,
      root: LOCAL_LIBRARY_ROOT,
      projectLibrary: SCENARIO_LIBRARY_PATH,
    });
  });

  app.get("/api/local-projects/scenarios", async (_req, res) => {
    try {
      const snapshot = await runScenarioLibraryWrite(scenarios.read);
      res.setHeader("Accept-Patch", "application/json, application/x-ndjson");
      await sendScenarioSnapshot(res, snapshot, _req.get("Accept") === "application/x-ndjson");
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      console.error("[local-projects:read]", error);
      res.status(500).json({ error: "读取本地创作项目失败。" });
    }
  });

  app.put("/api/local-projects/scenarios", async (req, res) => {
    try {
      if (!validProjectCards(req.body?.scenarios)) {
        res.status(400).json({ error: "创作项目列表格式不正确。" });
        return;
      }
      const result = await runScenarioLibraryWrite(() => scenarios.save(req.body.expectedUpdatedAt, req.body.scenarios));
      if (result.status === "conflict") {
        res.status(409).json({
          code: "scenario_library_conflict",
          error: "另一个页面已经保存了更新版本；当前旧页面没有覆盖本地项目。",
          updatedAt: result.updatedAt,
        });
        return;
      }
      res.json({ ok: true, count: result.count, updatedAt: result.updatedAt });
    } catch (error) {
      console.error("[local-projects:write]", error);
      res.status(500).json({ error: "保存本地创作项目失败。" });
    }
  });

  // Incremental save: the client sends only changed cards plus the full id order,
  // so a large library is not re-uploaded (and rejected by the body limit) on every edit.
  app.patch("/api/local-projects/scenarios", async (req, res) => {
    try {
      const batch = req.is("application/x-ndjson") ? await readScenarioBatch(req) : null;
      const { order, upserts, expectedUpdatedAt } = req.body || {};
      if (!batch) {
        const ids = new Set<string>();
        if (!Array.isArray(order) || !order.every(id => addProjectId(ids, id)) || !Array.isArray(upserts)
            || !upserts.every(scenario => ids.delete(scenario?.id))) throw new ScenarioBatchError();
      }
      const result = await runScenarioLibraryWrite(() => batch
        ? scenarios.saveEncoded(batch.expectedUpdatedAt, batch.cards, batch.order)
        : scenarios.save(expectedUpdatedAt, upserts, order));
      if (result.status === "conflict") {
        res.status(409).json({
          code: "scenario_library_conflict",
          error: "另一个页面已经保存了更新版本；当前旧页面没有覆盖本地项目。",
          updatedAt: result.updatedAt,
        });
        return;
      }
      if (result.status === "missing") {
        res.status(400).json({ error: `增量保存缺少 ${result.missing.length} 个项目的内容。` });
        return;
      }
      res.json({ ok: true, count: result.count, updatedAt: result.updatedAt });
    } catch (error) {
      if (error instanceof ScenarioBatchError) {
        req.resume();
        res.status(error.status).json({ error: error.message });
        return;
      }
      console.error("[local-projects:patch]", error);
      res.status(500).json({ error: "保存本地创作项目失败。" });
    }
  });

  app.post("/api/local-projects/export", async (req, res) => {
    try {
      const projectPackage = req.body?.projectPackage;
      if (!projectPackage || typeof projectPackage !== "object") {
        res.status(400).json({ error: "创作工程格式不正确。" });
        return;
      }
      const scenario = (projectPackage as any).scenario;
      const scenarioId = sanitizeFileStem(
        scenario?.id || req.body?.scenarioId,
        `project_${Date.now()}`,
      );
      const title = sanitizeFileStem(
        scenario?.title || req.body?.title,
        "creator-project",
      );
      const fileName = `${title}__${scenarioId}.worldproject.json`;
      const targetPath = path.join(PROJECTS_DIR, fileName);
      const backupPath = path.join(BACKUPS_DIR, fileName);
      await writeAtomically(targetPath, JSON.stringify(projectPackage, null, 2), backupPath);
      res.json({ ok: true, path: targetPath });
    } catch (error) {
      console.error("[local-projects:export]", error);
      res.status(500).json({ error: "写入本地创作工程失败。" });
    }
  });
}
