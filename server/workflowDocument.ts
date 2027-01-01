import { isDeepStrictEqual as equal } from "node:util";
import { publishWorkflow, readWorkflowSource, WorkflowConflict } from "./workflowFiles.mjs";

export class InvalidWorkflow extends Error {}

function checkIds(items: any[], label: string) {
  if (!Array.isArray(items)) throw new InvalidWorkflow(`${label}必须是列表。`);
  const ids = new Set<string>();
  for (const item of items) {
    if (typeof item?.id !== "string" || !item.id.trim() || ids.has(item.id)) {
      throw new InvalidWorkflow(`${label}中有空白或重复的编号。`);
    }
    ids.add(item.id);
  }
}

// Defaults belong to the graph editor only. Older records also include plain
// strings for calls, an alternate title field and links to other graphs.
export function workflowView(raw: any, revision: string) {
  checkIds(raw?.workflows, "流程");
  if (!raw.workflows.length) throw new InvalidWorkflow("至少需要保留一个流程。");
  const workflows = raw.workflows.map((workflow: any) => {
    checkIds(workflow.steps, "步骤");
    if (!workflow.steps.length) throw new InvalidWorkflow(`流程 ${workflow.id} 至少需要一个步骤。`);
    if (workflow.connections !== undefined && !Array.isArray(workflow.connections)) {
      throw new InvalidWorkflow("连接必须是列表。");
    }
    const steps = workflow.steps.map((step: any, index: number) => {
      if (step.aiCalls !== undefined && !Array.isArray(step.aiCalls)) throw new InvalidWorkflow("调用必须是列表。");
      const aiCalls = (step.aiCalls ?? []).map((record: any, i: number) => {
        const call = typeof record === "string" ? { label: record } : record;
        if (!call || typeof call !== "object" || Array.isArray(call)) throw new InvalidWorkflow("调用内容有误。");
        return { kind: "system", label: "", purpose: "", inputs: "", outputs: "", ...call,
          id: call.id ?? `${step.id}-legacy-${i + 1}` };
      });
      checkIds(aiCalls, "调用");
      return {
        title: step.name || step.id, playerAction: "", trigger: "", systemProcess: "", playerOutput: "",
        ...step, aiCalls,
        technicalDetails: { files: [], apiPaths: [], functions: [], ...step.technicalDetails },
        position: { x: 80 + index * 320, y: 120, ...step.position },
      };
    });
    return { title: workflow.name || workflow.id, connections: [], status: "", summary: "",
      playerEntry: "", trigger: "", finalPlayerOutput: "", ...workflow, steps };
  });
  return { ...raw, workflows, workbenchRevision: revision };
}

// Restore the exact source for unchanged fields, even after moving/removing
// a step or call. Only an edited legacy string needs an object representation.
function applyEdits(source: any, view: any, edited: any, field = ""): any {
  if (equal(view, edited)) return source;
  if (Array.isArray(view) && Array.isArray(edited) && ["workflows", "steps", "aiCalls"].includes(field)) {
    const positions = new Map(view.map((item, i) => [item.id, i]));
    return edited.map(item => {
      const i = positions.get(item.id);
      return i === undefined ? item : applyEdits(source?.[i], view[i], item);
    });
  }
  if (!view || !edited || typeof view !== "object" || typeof edited !== "object" || Array.isArray(edited)) return edited;
  if (typeof source === "string") return edited;
  const result = { ...source };
  for (const key of Object.keys(edited)) {
    if (!equal(view[key], edited[key])) {
      Object.defineProperty(result, key, { value: applyEdits(source?.[key], view[key], edited[key], key), enumerable: true });
    }
  }
  return result;
}

export async function readWorkflowDocument(dir: string) {
  const { document, revision } = await readWorkflowSource(dir);
  return workflowView(document, revision);
}

export async function saveWorkflowDocument(dir: string, edited: any) {
  const { document, revision } = await readWorkflowSource(dir);
  if (revision !== edited?.workbenchRevision) throw new WorkflowConflict("流程版本已变化。请先复制自己的改动，再重新读取。");
  const view = workflowView(document, revision);
  const submitted = workflowView(edited, revision);
  // The editor supports deleting individual steps and calls, never whole workflows.
  if (view.workflows.some((w: any, i: number) => w.id !== submitted.workflows[i]?.id)) {
    throw new InvalidWorkflow("流程目录不完整，请重新读取。");
  }
  const workflows = applyEdits(document.workflows, view.workflows, submitted.workflows, "workflows");
  if (equal(workflows, document.workflows)) return view;
  const next = { ...document, workflows, updatedAt: new Date().toISOString() };
  const result = workflowView(next, revision);
  result.workbenchRevision = await publishWorkflow(dir, next, revision);
  return result;
}
