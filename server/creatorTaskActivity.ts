export class CreatorTaskIdleError extends Error {
  constructor(idleMs: number) {
    super(`连续${Math.round(idleMs / 1000)}秒未收到文字服务的新进展，无法确认远端是否仍在处理；本次连接已停止等待。`);
    this.name = "CreatorTaskIdleError";
  }
}

// HTTP/SSE heartbeats prove transport liveness, not that the task is advancing.
export function watchCreatorTaskActivity(
  idleMs: number,
  abort: (error: Error) => void,
  onProgress?: (message: string) => void,
) {
  const startedAt = Date.now();
  let lastProgressAt = startedAt;
  let phase = "等待文字服务应答";
  let outputChars = 0;
  let completedSearches = 0;
  let lastReportAt = 0;
  let idleTimer: ReturnType<typeof setTimeout>;
  let reportTimer: ReturnType<typeof setTimeout>;
  let stopped = false;
  const milestones = new Set<string>();
  const sequences = new Set<number>();
  const report = (force = false) => {
    const now = Date.now();
    if (!force && now - lastReportAt < 5000) return;
    lastReportAt = now;
    const quietSeconds = Math.floor((now - lastProgressAt) / 1000);
    onProgress?.(`本轮已等待${Math.floor((now - startedAt) / 1000)}秒 · 已接收${outputChars}字 · ${completedSearches}次搜索完成。${
      quietSeconds >= 30
        ? `已${quietSeconds}秒没有新进展，不能确认远端是否仍在处理；仍在等待，可停止。`
        : `${phase}。`
    }`);
  };
  const arm = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => abort(new CreatorTaskIdleError(idleMs)), idleMs);
  };
  const advance = (next: string) => {
    const changed = phase !== next;
    phase = next;
    lastProgressAt = Date.now();
    arm();
    report(changed);
  };
  const milestone = (key: string, next: string) => {
    if (milestones.has(key)) return false;
    milestones.add(key);
    advance(next);
    return true;
  };
  const tick = () => {
    if (stopped) return;
    report();
    reportTimer = setTimeout(tick, 5000);
  };
  arm();
  report(true);
  reportTimer = setTimeout(tick, 5000);
  return {
    headers() { milestone("headers", "文字服务已应答，等待任务进展"); },
    event(event: any) {
      if (stopped) return;
      if (Number.isSafeInteger(event?.sequence_number)) {
        if (sequences.has(event.sequence_number)) return;
        sequences.add(event.sequence_number);
      }
      const type = String(event?.type || "");
      const id = event?.output_index ?? event?.item_id ?? event?.item?.id ?? "";
      const key = `${type}:${id}`;
      if (type === "response.output_text.delta" && typeof event.delta === "string" && event.delta.length) {
        outputChars += event.delta.length;
        advance("正在输出结果");
      } else if (type === "response.web_search_call.completed"
        || type === "response.output_item.done" && event.item?.type === "web_search_call" && event.item?.status === "completed") {
        const searchKey = `search-completed:${id}`;
        if (!milestones.has(searchKey)) completedSearches++;
        milestone(searchKey, "本次搜索动作已完成，等待后续结果");
      } else if (type === "response.web_search_call.searching") {
        milestone(key, "文字服务报告正在搜索");
      } else if (/^response\.(created|in_progress|output_item\.added|output_item\.done|completed)$/.test(type)) {
        milestone(key, type === "response.completed" ? "文字服务已返回完整结果" : "收到新的任务进展");
      }
    },
    stop() {
      stopped = true;
      clearTimeout(idleTimer);
      clearTimeout(reportTimer);
    },
  };
}
