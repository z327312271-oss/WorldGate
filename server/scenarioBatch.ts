import type { Readable } from "node:stream";
import { addProjectId, isLibraryRevision } from "../shared/scenarioLibraryFormat.js";

export class ScenarioBatchError extends Error {
  constructor(message = "工程库数据不完整或项目编号不正确，未保存。", public status = 400) {
    super(message);
  }
}

// The first line commits to the complete order and number of changed cards.
// Keep only encoded bytes after validating each record. A truncated upload
// must never be treated as a smaller, valid replacement of the library.
export async function readScenarioBatch(stream: Readable, maxBytes = 256 * 1024 * 1024, maxLine = 50 * 1024 * 1024) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const ids = new Set<string>();
  let header: { order: string[]; expectedUpdatedAt: string | null; count: number } | undefined;
  const cards: { id: string; bytes: Buffer }[] = [];
  function accept(line: Buffer) {
    let value;
    try { value = JSON.parse(decoder.decode(line)); }
    catch { throw new ScenarioBatchError(); }
    if (!header) {
      if (!Array.isArray(value?.order) || !value.order.every((id: unknown) => addProjectId(ids, id)) ||
          !(value.expectedUpdatedAt === null || isLibraryRevision(value.expectedUpdatedAt)) ||
          !Number.isSafeInteger(value.count) || value.count < 1 || value.count > ids.size) throw new ScenarioBatchError();
      header = value;
    } else {
      if (cards.length >= header.count || !ids.delete(value?.id)) throw new ScenarioBatchError();
      cards.push({ id: value.id, bytes: line });
    }
  }
  const parts: Buffer[] = [];
  let size = 0, total = 0;
  for await (const chunk of stream.iterator({ destroyOnReturn: false })) {
    total += chunk.length;
    if (total > maxBytes) throw new ScenarioBatchError("单次保存超过 256 MiB，请分批保存。", 413);
    let start = 0;
    while (start < chunk.length) {
      const end = chunk.indexOf(10, start);
      const part = chunk.subarray(start, end < 0 ? chunk.length : end);
      size += part.length;
      if (size > maxLine) throw new ScenarioBatchError("单个项目超过 50 MiB，请先将内嵌图片移出工程数据。", 413);
      parts.push(part);
      if (end < 0) break;
      accept(Buffer.concat(parts, size));
      parts.length = size = 0;
      start = end + 1;
    }
  }
  if (!header || size || cards.length !== header.count) throw new ScenarioBatchError();
  return { order: header.order, expectedUpdatedAt: header.expectedUpdatedAt, cards };
}
