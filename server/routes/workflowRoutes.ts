import express, { type Express, type Request } from "express";
import path from "node:path";
import { InvalidWorkflow, readWorkflowDocument, saveWorkflowDocument } from "../workflowDocument";
import { WorkflowConflict } from "../workflowFiles.mjs";

function workflowWorkbenchEnabled(req?: Request) {
  if (process.env.ENABLE_WORKFLOW_WORKBENCH === "true") return true;
  if (process.env.NODE_ENV === "production") return false;
  const host = String(req?.headers.host || "").toLowerCase();
  if (!host) return true;
  return (
    host.startsWith("localhost") ||
    host.startsWith("127.0.0.1") ||
    host.startsWith("[::1]") ||
    host.includes(".local")
  );
}

export function registerWorkflowRoutes(app: Express, dir = path.join(process.cwd(), "workflows")) {
  app.use("/api/workflows", express.json({ limit: "50mb" }));

  app.get("/api/workflows/enabled", (req, res) => {
    res.json({
      enabled: workflowWorkbenchEnabled(req),
      production: process.env.NODE_ENV === "production",
    });
  });

  app.get("/api/workflows", async (req, res) => {
    if (!workflowWorkbenchEnabled(req)) {
      res.status(404).json({ error: "流程工作台未启用。" });
      return;
    }
    try {
      res.json({ document: await readWorkflowDocument(dir) });
    } catch (error) {
      console.error("[workflows:read]", error);
      res.status(500).json({ error: (error as Error).message || "读取流程文件失败。" });
    }
  });

  app.put("/api/workflows", async (req, res) => {
    if (!workflowWorkbenchEnabled(req)) {
      res.status(404).json({ error: "流程工作台未启用。" });
      return;
    }
    try {
      const document = await saveWorkflowDocument(dir, req.body?.document ?? req.body);
      res.json({ document });
    } catch (error) {
      const status = error instanceof WorkflowConflict ? 409 : error instanceof InvalidWorkflow ? 400 : 500;
      if (status === 500) console.error("[workflows:write]", error);
      res.status(status).json({ error: (error as Error).message || "保存流程文件失败。" });
    }
  });
}
