import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { buildContext } from "./workflowContext.mjs";

const digest = value => createHash("sha256").update(value).digest("hex");
const sourcePath = dir => path.join(dir, "project-workflows.json");

export class WorkflowConflict extends Error {}

export async function readWorkflowSource(dir) {
  const text = await fs.readFile(sourcePath(dir), "utf8");
  return { document: JSON.parse(text), revision: digest(text) };
}

async function optionalText(file) {
  try { return await fs.readFile(file, "utf8"); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

// The CLI and the local editor share this writer. Stage both files before
// publication. JSON is authoritative and is replaced last, never truncated.
export async function publishWorkflow(dir, document, revision) {
  const source = sourcePath(dir);
  const context = path.join(dir, "AI_WORKFLOW_CONTEXT.md");
  const lock = `${source}.lock`;
  const suffix = `.${randomUUID()}.tmp`;
  const json = `${JSON.stringify(document, null, 2)}\n`;
  const markdown = buildContext(document);
  const checkRevision = async () => {
    if (revision !== digest(await fs.readFile(source, "utf8"))) {
      throw new WorkflowConflict("流程已被其他窗口修改。请先复制自己的改动，再重新读取。");
    }
  };
  try {
    await fs.writeFile(lock, String(process.pid), { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw new WorkflowConflict("另一个窗口正在保存流程，请稍后重试。");
  }
  try {
    await checkRevision();
    const previous = await optionalText(context);
    await fs.writeFile(source + suffix, json, { flag: "wx" });
    await fs.writeFile(context + suffix, markdown, { flag: "wx" });
    await checkRevision();
    if (previous !== await optionalText(context)) throw new WorkflowConflict("快速阅读版已变更，请重新读取。");
    await fs.rename(context + suffix, context);
    try {
      await checkRevision();
      await fs.rename(source + suffix, source);
    } catch (error) {
      if (await optionalText(context) === markdown) {
        if (previous === null) await fs.unlink(context);
        else {
          await fs.writeFile(context + suffix, previous, { flag: "wx" });
          await fs.rename(context + suffix, context);
        }
      }
      throw error;
    }
    return digest(json);
  } finally {
    await Promise.all([source + suffix, context + suffix, lock].map(file =>
      fs.rm(file, { force: true }).catch(error => console.warn("[workflows:cleanup]", error))));
  }
}
