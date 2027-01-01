import type { SceneEventParticipant } from "../types/game";

// The director consumes portrait labels/moods, never the UI's image bytes. Scene photos
// are an explicit, separate input and must still reach the vision model unchanged.
export function dialogueCastForRequest(cast: SceneEventParticipant[] = []) {
  return cast.map(({ visualUrl, portraitOptions, ...actor }) => ({
    ...actor,
    portraitOptions: portraitOptions?.map(({ id, label, mood, note }) => ({ id, label, mood, note })),
  }));
}

// This endpoint sends cumulative text, not token fragments. Only the newest snapshot
// in a network read can be painted; no intermediate snapshots belong in history.
export async function readDialogueStream(
  body: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
  signal?: AbortSignal,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let displayed = "";
  let latest = "";
  let frame: number | undefined;
  const unschedule = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  };
  const flush = () => {
    unschedule();
    if (signal?.aborted || latest === displayed) return;
    displayed = latest;
    onText(latest);
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      signal?.throwIfAborted();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split(/\r?\n/);
      buffer = done ? "" : lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        let event;
        try { event = JSON.parse(line); } catch { continue; }
        if (event?.type === "error") throw Error(String(event.error || "对话流式响应失败"));
        if (event?.type === "delta" && typeof event.text === "string") latest = event.text;
        if (event?.type === "final" && event.result) {
          flush();
          return event.result;
        }
      }
      if (done) throw Error("对话流提前结束，未收到完整回复。");
      if (latest === displayed) continue;
      // Do not wait for a frame to show the opening (which may start with a speaker tag).
      if (displayed.length < 24 || typeof requestAnimationFrame !== "function") flush();
      else if (frame === undefined) frame = requestAnimationFrame(flush);
    }
  } finally {
    unschedule();
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
