// Also used by the disk reader in a plain Node worker, without a TS loader.
export function isLibraryRevision(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function addProjectId(ids, id) {
  if (typeof id !== "string" || !id.trim() || ids.has(id)) return false;
  ids.add(id);
  return true;
}

export function validProjectCards(cards) {
  const ids = new Set();
  return Array.isArray(cards) && cards.every(card => addProjectId(ids, card?.id));
}

// A missing file is represented by an explicit null pair on the wire only.
export function assertProjectLibrary(value) {
  if (!isLibraryRevision(value?.updatedAt) || !validProjectCards(value?.scenarios)) {
    throw new Error("工程库版本或项目编号不完整，或编号重复。请先核对原文件。");
  }
}
