/* This worker serves only verified, content-addressed project assets. */
const CACHE = "world-gate-project-assets-v1";
const DB = "world-gate-project-file-assets";
const MAX_ASSET = 64 * 1024 * 1024;
const MAX_ARCHIVE = 512 * 1024 * 1024;
const CHUNK = 1024 * 1024;
const ASSET_LOCK = "world-gate:project-assets";
const withAssetLock = action => navigator.locks ? navigator.locks.request(ASSET_LOCK, action) : action();
let verification = Promise.resolve();
async function stored(store, action, mode = "readonly") {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      for (const store of ["settings", "assets", "operations"]) request.result.createObjectStore(store);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const request = action(tx.objectStore(store));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
const fileIndex = id => stored("assets", store => store.get(id));
const operation = name => stored("operations", store => store.get(name));
const putOperation = (name, record) => stored("operations", store => store.put(record, name), "readwrite");
const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  byte => byte.toString(16).padStart(2, "0")).join("");
function verifiedSlice(asset, id) {
  const run = async () => {
    if (asset.id !== id || !Number.isSafeInteger(asset.offset) || asset.offset < 0 ||
        !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0 || asset.bytes > MAX_ASSET ||
        !/^(image\/(png|jpeg|webp|gif|avif)|audio\/(mpeg|wav|ogg)|application\/(json|gzip))$/.test(asset.mimeType)) {
      throw new Error("Invalid project asset index");
    }
    const file = await asset.handle.getFile();
    if (asset.offset + asset.bytes > file.size) throw new Error("Project asset file was changed");
    const bytes = await file.slice(asset.offset, asset.offset + asset.bytes).arrayBuffer();
    const hash = await digest(bytes);
    if (hash !== id) throw new Error("Project asset digest mismatch");
    // The response must not retain a filesystem-backed Blob after releasing the lifecycle lock.
    return bytes;
  };
  const next = verification.then(run, run);
  verification = next.then(() => {}, () => {});
  return next;
}
async function ownedDownloadHandle(name, record) {
  if (!/^prepared-[a-f0-9-]{36}\.worldproject$/.test(name) || record?.name !== name ||
      record.kind !== "prepared" || !record.createdAt || record.directory?.kind !== "directory" ||
      record.handle?.kind !== "file" || record.handle.name !== name) throw new Error("Invalid download ownership");
  const handle = await record.directory.getFileHandle(name);
  if (!await handle.isSameEntry(record.handle)) throw new Error("Download file replaced");
  return handle;
}
async function finishDownload(name, phase) {
  return withAssetLock(async () => {
    const record = await operation(name);
    if (record?.phase !== "downloading") throw new Error("Download state changed");
    await putOperation(name, { ...record, phase });
    if (phase !== "downloaded") return;
    try {
      const assets = await stored("assets", store => store.getAll());
      const operations = await stored("operations", store => store.getAll());
      const pins = [...assets.map(asset => asset.handle), ...operations.flatMap(entry =>
        entry.target ? [entry.target, entry.prepared, ...(entry.backup ? [entry.backup] : [])] : [])];
      for (const handle of pins) if (await record.handle.isSameEntry(handle)) return;
      await ownedDownloadHandle(name, record);
      await record.directory.removeEntry(name);
      await stored("operations", store => store.delete(name), "readwrite");
    } catch {
      // Completed bytes no longer depend on the source. Retry cleanup on the next app operation.
    }
  });
}
async function downloadResponse(name) {
  const { file, record } = await withAssetLock(async () => {
    const record = await operation(name);
    if (record?.phase !== "download-pending") throw new Error("Download is not pending");
    const file = await (await ownedDownloadHandle(name, record)).getFile(), proof = record.proof;
    if (proof?.version !== 1 || proof.blockSize !== CHUNK || file.size !== proof.bytes ||
        file.size <= 0 || file.size > MAX_ARCHIVE || !Array.isArray(proof.hashes) ||
        proof.hashes.length !== Math.ceil(file.size / CHUNK) ||
        proof.hashes.some(hash => !/^[a-f0-9]{64}$/.test(hash))) throw new Error("Invalid download proof");
    await putOperation(name, { ...record, phase: "downloading" });
    return { file, record };
  });
  let offset = 0, done = false;
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const end = Math.min(offset + CHUNK, file.size);
        const bytes = new Uint8Array(await file.slice(offset, end).arrayBuffer());
        if (bytes.length !== end - offset || await digest(bytes) !== record.proof.hashes[offset / CHUNK]) {
          throw new Error("Download source changed");
        }
        offset = end;
        controller.enqueue(bytes);
        if (offset === file.size) {
          await finishDownload(name, "downloaded");
          done = true;
          controller.close();
        }
      } catch (error) {
        if (!done) await finishDownload(name, "download-failed").catch(() => {});
        controller.error(error);
      }
    },
    async cancel() {
      if (!done) await finishDownload(name, "download-failed").catch(() => {});
      done = true;
    },
  }, { highWaterMark: 0 });
  const filename = encodeURIComponent(record.downloadName || "creator-project.worldproject").replace(/['()*]/g,
    value => `%${value.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(stream, { headers: {
    "Content-Type": "application/zip", "Content-Length": String(file.size),
    "Content-Disposition": `attachment; filename="creator-project.worldproject"; filename*=UTF-8''${filename}`,
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("message", event => {
  if (event.data === "worldproject-download-version") event.ports[0]?.postMessage("worldproject-download-v1");
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const download = url.pathname.match(/^\/__worldproject_downloads\/(prepared-[a-f0-9-]{36}\.worldproject)$/);
  if (download) {
    event.respondWith(event.request.method !== "GET" ? new Response(null, { status: 405 }) :
      downloadResponse(download[1]).catch(() => new Response("工程下载不可用，请重新导出；暂存材料已保留。", {
        status: 409, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      })));
    return;
  }
  if (!/^\/__worldproject_assets\/[a-f0-9]{64}$/.test(url.pathname)) return;
  event.respondWith((async () => {
    if (event.request.method !== "GET") return new Response(null, { status: 405 });
    try {
      const id = url.pathname.split("/").pop();
      const response = await withAssetLock(async () => {
        const asset = await fileIndex(id);
        if (!asset) return undefined;
        const bytes = await verifiedSlice(asset, id);
        return new Response(bytes, { headers: {
          "Content-Type": asset.mimeType, "Content-Length": String(asset.bytes),
          "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        } });
      });
      if (response) return response;
    } catch {
      return new Response("工程工作目录不可读或素材已变化，请重新授权或打开原工程文件。", {
        status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    const cached = await (await caches.open(CACHE)).match(url.pathname);
    // Never fall back to old servers or execute archive content.
    return cached || new Response("工程素材不在本机，请重新打开原工程文件。", {
      status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" },
    });
  })());
});
