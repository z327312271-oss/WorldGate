import fs from "node:fs/promises";
import type { BigIntStats } from "node:fs";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { parseScenarioSnapshot } from "./scenarioSnapshot.js";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Response } from "express";

// Keep a single immutable encoded snapshot. PATCH reuses every untouched project,
// while external tools and older clients can still read the ordinary JSON file.
type Card = { id?: string; bytes: Buffer };
type Snapshot = { updatedAt: string | null; cards: Card[] | null };
const comma = Buffer.from(",");
const newline = Buffer.from("\n");
function encode(value: any): Card {
  return { id: value?.id, bytes: Buffer.from(JSON.stringify(value)) };
}

type DecodedSnapshot = {
  updatedAt: string | null;
  cards: Array<{ id?: string; bytes: Uint8Array }> | null;
};

async function loadSnapshot(filePath: string, size: bigint): Promise<Snapshot> {
  // Avoid worker startup for small libraries. Only cache misses reach here,
  // and the existing project queue allows at most one decode at a time.
  const decoded: DecodedSnapshot = size < 4n * 1024n * 1024n
    ? parseScenarioSnapshot(await fs.readFile(filePath, "utf8"))
    : await new Promise<DecodedSnapshot>((resolve, reject) => {
      // The packaged server and its worker both use the private server-only
      // .cjs output format. Development runs the original ESM file directly.
      const script = typeof __dirname === "string"
        ? join(__dirname, "scenarioSnapshotWorker.cjs")
        : join(import.meta.dirname, "scenarioSnapshotWorker.mjs");
      const worker = new Worker(script, {
        workerData: filePath, execArgv: [],
      });
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.once("exit", code => reject(new Error(`工程库读取线程意外退出 (${code})`)));
    });
  return {
    updatedAt: decoded.updatedAt,
    cards: decoded.cards?.map(({id, bytes}) => ({
      id, bytes: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    })) ?? null,
  };
}

function* chunks(snapshot: Snapshot, mode: "disk" | "json" | "stream") {
  const { updatedAt, cards } = snapshot;
  if (mode === "stream") {
    yield Buffer.from(JSON.stringify({ updatedAt, count: cards?.length ?? null }) + "\n");
    for (const card of cards || []) { yield card.bytes; yield newline; }
    return;
  }
  const meta = mode === "disk" ? { version: 1, updatedAt } : { updatedAt };
  yield Buffer.from(JSON.stringify(meta).slice(0, -1) + ',"scenarios":');
  if (!cards) { yield Buffer.from("null}"); return; }
  yield Buffer.from("[");
  for (const [index, card] of cards.entries()) {
    if (index) yield comma;
    yield card.bytes;
  }
  yield Buffer.from("]}");
}

export async function sendScenarioSnapshot(res: Response, snapshot: Snapshot, stream: boolean) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", stream ? "application/x-ndjson; charset=utf-8" : "application/json; charset=utf-8");
  await pipeline(Readable.from(chunks(snapshot, stream ? "stream" : "json"), {objectMode: false}), res);
}

export function createScenarioFile(filePath: string, replace: (parts: Iterable<Buffer>, checkCurrent: () => Promise<void>) => Promise<BigIntStats | void>) {
  let cache: { stamp: string; snapshot: Snapshot } | undefined;
  const stamp = async () => {
    const s = await fs.stat(filePath, {bigint: true});
    return { stats: s, size: s.size, key: `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}` };
  };
  const currentStamp = () => stamp().catch(error => {
    if (error?.code !== "ENOENT") throw error;
    return null;
  });
  const read = async (): Promise<Snapshot> => {
    const metadata = await currentStamp();
    if (!metadata) {
      cache = undefined;
      return { updatedAt: null, cards: null };
    }
    const { key, size } = metadata;
    if (cache?.stamp === key) return cache.snapshot;
    // A missing file after the first stat is a concurrent change, not an empty library.
    const snapshot = await loadSnapshot(filePath, size);
    if (key !== (await stamp()).key) throw new Error("读取期间工程库已被其他程序更新，请重新加载。");
    cache = { stamp: key, snapshot };
    return snapshot;
  };
  // Called under the same queue as read. Publish the new snapshot only after rename.
  function save(expected: unknown, changes: unknown[], order?: string[]) {
    return commit(expected, () => changes.map(encode), order);
  }
  function saveEncoded(expected: unknown, cards: Card[], order: string[]) {
    return commit(expected, () => cards, order);
  }
  async function commit(expected: unknown, changes: () => Card[], order?: string[]) {
    const current = await read();
    if (current.updatedAt !== (expected ?? null)) {
      return {status: "conflict" as const, updatedAt: current.updatedAt};
    }
    let cards = changes();
    if (order) {
      const byId = new Map([...current.cards || [], ...cards].map(c => [c.id, c]));
      const missing = order.filter(id => !byId.has(id));
      if (missing.length) return {status: "missing" as const, missing};
      cards = order.map(id => byId.get(id)!);
    }
    // Identical saves in either format must preserve the last useful backup.
    const previous = current.cards;
    if (current.updatedAt && previous && cards.length === previous.length &&
        cards.every((card, index) => card === previous[index] || card.bytes.equals(previous[index].bytes))) {
      return { status: "saved" as const, updatedAt: current.updatedAt, count: cards.length };
    }
    const last = Date.parse(current.updatedAt || "");
    const updatedAt = new Date(Math.max(Date.now(), Number.isFinite(last) ? last + 1 : 0)).toISOString();
    const snapshot = {updatedAt, cards};
    const expectedStamp = cache?.stamp;
    const changed = new Error("工程库在保存期间已被其他程序更新。");
    let candidate: BigIntStats | void;
    try {
      candidate = await replace(chunks(snapshot, "disk"), async () => {
        if ((await currentStamp())?.key !== expectedStamp) throw changed;
      });
    } catch (error) {
      if (error !== changed) throw error;
      return { status: "conflict" as const, updatedAt: (await read()).updatedAt };
    }
    cache = undefined;
    const saved = await stamp().catch(() => null);
    // A different editor may publish immediately after our rename. Never tag
    // our in-memory bytes with the replacement file’s identity.
    if (candidate && (!saved || candidate.dev !== saved.stats.dev || candidate.ino !== saved.stats.ino ||
        candidate.size !== saved.stats.size || candidate.mtimeNs !== saved.stats.mtimeNs)) {
      return { status: "conflict" as const, updatedAt: (await read()).updatedAt };
    }
    if (saved && candidate && candidate.ino !== 0n) cache = { stamp: saved.key, snapshot };
    return {status: "saved" as const, updatedAt, count: cards.length};
  }
  return {read, save, saveEncoded};
}
