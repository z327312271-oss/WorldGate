// Checkpoints contain world content and asset URLs, never provider settings or keys.
export async function creationDraft<T>(key: string, value?: T | null): Promise<T | undefined> {
  if (!globalThis.indexedDB) return undefined;
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("world-gate-creation-drafts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = db.transaction("drafts", value === undefined ? "readonly" : "readwrite");
      const store = transaction.objectStore("drafts");
      const request = value === undefined ? store.get(key) : value === null ? store.delete(key) : store.put(value, key);
      transaction.oncomplete = () => resolve(value === undefined ? request.result : value ?? undefined);
      transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error("创作进度保存失败。"));
    });
  } finally { db.close(); }
}
