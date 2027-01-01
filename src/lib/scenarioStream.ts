import { addProjectId, isLibraryRevision } from "../../shared/scenarioLibraryFormat.js";
import type { Scenario } from "../types/game";

// A record is one whole world. Never publish partial data or its revision if a
// connection breaks, a UTF-8 character is split, or the final record is missing.
export async function readScenarioStream(response: Response, prepare: (card: Scenario) => Scenario) {
  if (!response.body) throw new Error("没有收到项目库数据。");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let header: { updatedAt: string | null; count: number | null } | undefined;
  const ids = new Set<string>();
  const cards: Scenario[] = [];
  let parts: string[] = [];
  // Parsing and preparing a large card can each take a whole frame. Give
  // input and paint a turn between them when the current slice is spent.
  let started = performance.now();
  const needsPause = () => typeof window !== "undefined" && performance.now() - started >= 6;
  async function pause() {
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    started = performance.now();
  }
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      const lines = decoder.decode(value, {stream: true}).split("\n");
      const tail = lines.pop()!;
      for (const line of lines) {
        parts.push(line);
        const record = JSON.parse(parts.join(""));
        parts = [];
        if (!header) {
          const absent = record?.updatedAt === null && record?.count === null;
          if (!absent && !(isLibraryRevision(record?.updatedAt) && Number.isSafeInteger(record.count) && record.count >= 0)) {
            throw new Error("项目库版本或数量格式不正确。");
          }
          header = record;
        } else {
          if (cards.length >= (header.count ?? 0) || !addProjectId(ids, record?.id)) {
            throw new Error("工程库数量或项目编号有误，请重新加载。");
          }
          if (needsPause()) await pause();
          cards.push(prepare(record));
          if (needsPause()) await pause();
        }
      }
      if (tail) parts.push(tail);
    }
    if (decoder.decode() || parts.length || !header || cards.length !== (header.count ?? 0)) {
      throw new Error("工程库传输不完整，请重新加载。");
    }
    return { updatedAt: header.updatedAt, scenarios: header.count === null ? null : cards };
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

// Blob parts let the browser upload one atomic PATCH without constructing a
// giant JSON string on the UI thread. The queue owns these private snapshots.
export async function scenarioBatchBody(order: string[], changes: Map<string, Scenario>, expectedUpdatedAt: string | null) {
  const parts: BlobPart[] = [JSON.stringify({ order, count: changes.size, expectedUpdatedAt }), "\n"];
  let started = performance.now();
  for (const card of changes.values()) {
    parts.push(new Blob([JSON.stringify(card), "\n"]));
    if (performance.now() - started >= 10) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      started = performance.now();
    }
  }
  return new Blob(parts, { type: "application/x-ndjson" });
}
