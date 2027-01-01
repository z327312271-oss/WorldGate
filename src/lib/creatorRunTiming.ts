export function startCreatorRunTiming(scenarioId: string) {
  const enabled = import.meta.env.DEV
    && /^[a-z0-9][a-z0-9-]{0,79}$/.test(new URLSearchParams(location.search).get("creatorTiming") || "");
  const startedAt = Date.now();
  const attemptId = `${scenarioId}-${startedAt}`;
  const pending: Promise<unknown>[] = [];
  const record = (event: string, detail: Record<string, unknown> = {}) => {
    if (!enabled) return;
    pending.push(fetch("/api/dev/creator-timing", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, at: Date.now(), scenarioId, attemptId, ...detail }),
      signal: AbortSignal.timeout(5000),
    }).then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    }).catch(error => console.warn("Creator timing was not recorded:", error)));
  };
  record("run-start");
  return {
    async stage<T>(stage: string, task: () => Promise<T>) {
      const start = Date.now();
      record("stage-start", { stage });
      let status = "failed";
      try {
        const result = await task();
        status = result === false || result === null ? "failed" : "passed";
        return result;
      } finally {
        record("stage-end", { stage, status, durationMs: Date.now() - start });
      }
    },
    async finish(passed: boolean) {
      record("run-end", { status: passed ? "passed" : "failed", durationMs: Date.now() - startedAt });
      await Promise.all(pending);
    },
  };
}
