import { createHash } from "node:crypto";
import { open } from "node:fs/promises";

// Share concurrent reads only. A later request always checks the current file.
const reading = new Map<string, Promise<string>>();
// Four concurrent file readers share 1 MiB, regardless of image size.
const available = Array.from({ length: 4 }, () => Buffer.allocUnsafe(256 * 1024));
const waiters: Array<(buffer: Buffer) => void> = [];

async function hashFile(path: string) {
  const buffer = available.pop() ?? await new Promise<Buffer>(resolve => waiters.push(resolve));
  try {
    const file = await open(path, "r");
    try {
      const hash = createHash("sha256");
      while (true) {
        const { bytesRead } = await file.read(buffer, 0, buffer.length, null);
        if (!bytesRead) return hash.digest("hex");
        hash.update(buffer.subarray(0, bytesRead));
      }
    } finally { await file.close(); }
  } finally {
    const next = waiters.shift();
    if (next) next(buffer);
    else available.push(buffer);
  }
}

export function mapFileHash(path: string) {
  const active = reading.get(path);
  if (active) return active;
  const result = hashFile(path).finally(() => reading.delete(path));
  reading.set(path, result);
  return result;
}
