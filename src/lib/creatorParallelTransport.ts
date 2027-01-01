export type CreatorRequestInit = RequestInit & { creatorParallel?: boolean };

type Pending = {
  path: string;
  body: unknown;
  resolve: (response: Response) => void;
  reject: (reason: Error) => void;
};
let pending: Pending[] = [];
const routes = new Set([
  "/api/expand-map-region-locations",
  "/api/generate-location-visual-briefs",
]);

export async function readCreatorParallelResponse(response: Response, tasks: Pending[]) {
  const waiting = new Set(tasks.map((_, index) => index));
  const reader = response.body?.getReader();
  let complete = false;
  try {
    if (!response.ok || !reader
      || !response.headers.get("content-type")?.includes("application/x-ndjson")) {
      throw new Error(`并行生成连接失败（HTTP ${response.status}），已完成内容保留。`);
    }
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === "heartbeat") continue;
        if (event.type === "complete") { complete = true; continue; }
        if (!Number.isInteger(event.index) || !waiting.has(event.index)) {
          throw new Error("并行生成返回了重复或未知任务，未完成结果不写入。");
        }
        const task = tasks[event.index];
        if (event.type === "result" && typeof event.body === "string"
          && Number.isInteger(event.status) && event.status >= 200 && event.status <= 599) {
          task.resolve(new Response(event.body, { status: event.status,
            headers: { "Content-Type": event.contentType || "application/json" } }));
        } else if (event.type === "error") {
          task.reject(new Error(event.error || "并行生成连接失败"));
        } else {
          throw new Error("并行生成返回格式不完整。");
        }
        waiting.delete(event.index);
      }
    }
    if (!complete || waiting.size || buffer.trim()) {
      throw new Error("并行生成连接中断，已完成内容保留；未收到全部任务结果。");
    }
  } catch (error) {
    for (const index of waiting) tasks[index].reject(error instanceof Error ? error : new Error(String(error)));
  } finally {
    await reader?.cancel().catch(() => undefined);
    reader?.releaseLock();
  }
}

async function flush() {
  const tasks = pending;
  pending = [];
  try {
    const response = await globalThis.fetch("/api/creator-parallel", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requests: tasks.map(({ path, body }) => ({ path, body })) }),
    });
    await readCreatorParallelResponse(response, tasks);
  } catch (error) {
    tasks.forEach(task => task.reject(error instanceof Error ? error : new Error(String(error))));
  }
}

export function fetchCreatorTransport(input: RequestInfo | URL, init?: CreatorRequestInit): Promise<Response> {
  const path = typeof input === "string" ? new URL(input, "http://local").pathname : "";
  if (!init?.creatorParallel || !routes.has(path) || init.method !== "POST"
    || typeof init.body !== "string" || init.signal) return globalThis.fetch(input, init);
  const body = JSON.parse(init.body);
  return new Promise((resolve, reject) => {
    if (!pending.length) setTimeout(() => { void flush(); }, 0);
    pending.push({ path, body, resolve, reject });
  });
}
