import {
  copyArchiveSource, createFileProof, creatorArchiveBudget, openCreatorArchive, sameFileProof,
  type ArchiveBudget, type FileProof,
} from "./creatorProjectArchive";

export type ProjectCommitRecord = {
  phase: "prepared" | "writing" | "closing" | "closed" | "verified" | "failed";
  target: FileSystemFileHandle;
  prepared: FileSystemFileHandle;
  backup?: FileSystemFileHandle;
  before: FileProof;
  after: FileProof;
  failurePhase?: ProjectCommitRecord["phase"];
  settled?: boolean;
  sequence?: number;
  budget?: ArchiveBudget;
};
export type ProjectCommitOptions = {
  target: FileSystemFileHandle;
  prepared: FileSystemFileHandle;
  expected: FileProof;
  preparedProof: FileProof;
  retainPrevious(file: File, proof: FileProof, budget?: ArchiveBudget): Promise<FileSystemFileHandle>;
  checkpoint(record: ProjectCommitRecord): Promise<void>;
  signal?: AbortSignal;
  locks?: Pick<LockManager, "request">;
  budget?: ArchiveBudget;
};

// File saves and directory backups share this lock; OS-level external writes still need proofs.
export async function commitCreatorProjectFile(options: ProjectCommitOptions) {
  return options.locks
    ? options.locks.request("world-gate:project-file-commit", () => performCommit(options))
    : performCommit(options);
}
async function performCommit(options: ProjectCommitOptions) {
  const { target, prepared, expected, preparedProof, signal } = options;
  const budget = creatorArchiveBudget(options.budget);
  let record: ProjectCommitRecord = { phase: "prepared", target, prepared, before: expected, after: preparedProof, budget };
  let writable: FileSystemWritableFileStream | undefined, closed = false;
  const checkpoint = async (phase: ProjectCommitRecord["phase"]) => {
    record = { ...record, phase };
    await options.checkpoint(record);
  };
  try {
    signal?.throwIfAborted();
    if (await target.isSameEntry(prepared)) throw new Error("暂存文件不能与正式目标相同。");
    const ready = await prepared.getFile();
    await openCreatorArchive(ready, undefined, signal, budget);
    if (!sameFileProof(await createFileProof(ready, signal, budget), preparedProof)) {
      throw new Error("暂存工程在校验后发生变化，未写入正式文件。");
    }
    const before = await target.getFile();
    if (!sameFileProof(await createFileProof(before, signal, budget), expected)) {
      throw new Error("工程文件已被外部修改，未覆盖。");
    }
    if (before.size) {
      const backup = await options.retainPrevious(before, expected, budget);
      record.backup = backup;
      if (await backup.isSameEntry(target) || await backup.isSameEntry(prepared) ||
          !sameFileProof(await createFileProof(await backup.getFile(), signal, budget), expected)) {
        throw new Error("上一版本的独立恢复副本校验失败，未覆盖。");
      }
    }
    await checkpoint("prepared");
    const checkTarget = async () => {
      if (!sameFileProof(await createFileProof(await target.getFile(), signal, budget), expected)) {
        throw new Error("保存期间文件发生变化，已停止覆盖。");
      }
    };
    signal?.throwIfAborted();
    await checkTarget();
    writable = await target.createWritable();
    await checkTarget();
    await checkpoint("writing");
    await copyArchiveSource(ready, writable, signal, budget);
    await checkTarget();
    await checkpoint("closing");
    signal?.throwIfAborted();
    await writable.close();
    closed = true;
    await checkpoint("closed");
    if (!sameFileProof(await createFileProof(await target.getFile(), signal, budget), preparedProof)) {
      throw new Error("写后校验失败；已保留上一版本及新暂存，请恢复或另存为。");
    }
    await checkpoint("verified");
    return { proof: preparedProof, backup: record.backup };
  } catch (error) {
    if (writable && !closed) await writable.abort().catch(() => {});
    // The earlier durable checkpoint survives even if this diagnostic update fails.
    await options.checkpoint({ ...record, phase: "failed", failurePhase: record.phase }).catch(() => {});
    throw error;
  }
}
