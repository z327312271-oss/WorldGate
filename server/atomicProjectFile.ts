import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Windows readers can briefly lock the destination. Never truncate it as a fallback.
async function publish(source: string, destination: string, checkCurrent?: () => Promise<void>) {
  for (let attempt = 0; ; attempt++) {
    await checkCurrent?.();
    try {
      await fs.rename(source, destination);
      return;
    } catch (error: any) {
      if (!["EEXIST", "EPERM", "EACCES", "EBUSY"].includes(error?.code) || attempt >= 3) throw error;
      await delay(50 * (attempt + 1));
    }
  }
}

async function discardPartial(file: string, error: NodeJS.ErrnoException) {
  // An exclusive create collision means the file is not ours.
  if (error.code !== "EEXIST") {
    await fs.unlink(file).catch(cleanup => {
      if (cleanup.code !== "ENOENT") console.warn("[local-projects:cleanup]", cleanup);
    });
  }
}

async function backupCurrent(file: string, backup: string, checkCurrent?: () => Promise<void>) {
  try {
    await fs.stat(file);
  } catch (error: any) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  await fs.mkdir(dirname(backup), { recursive: true });
  const temporary = `${backup}.${randomUUID()}.tmp`;
  try {
    await fs.copyFile(file, temporary, fs.constants.COPYFILE_EXCL);
  } catch (error: any) {
    await discardPartial(temporary, error);
    throw error;
  }
  try {
    await publish(temporary, backup, checkCurrent);
  } catch (error) {
    // The source is still live. The unpublished backup is redundant.
    await fs.unlink(temporary).catch(cleanup => console.warn("[local-projects:cleanup]", cleanup));
    throw error;
  }
}

async function stage(file: string, value: string | Buffer | Iterable<Buffer>) {
  await fs.mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, value, { encoding: "utf8", flag: "wx" });
  } catch (error: any) {
    await discardPartial(temporary, error);
    throw error;
  }
  return temporary;
}

// Save files have no recovery UI for unpublished candidates. Keep the previous
// version intact on failure and discard only our own temporary file.
export async function replaceFileAtomically(file: string, value: string | Buffer) {
  const temporary = await stage(file, value);
  try {
    await publish(temporary, file);
  } catch (error) {
    await fs.unlink(temporary).catch(cleanup => console.warn("[save:cleanup]", cleanup));
    throw error;
  }
}

export async function writeAtomically(
  file: string, value: string | Iterable<Buffer>, backup: string, checkCurrent?: () => Promise<void>,
) {
  const temporary = await stage(file, value);
  // A complete candidate remains recoverable even if backup or rename fails.
  const candidate = checkCurrent ? await fs.stat(temporary, { bigint: true }) : undefined;
  await backupCurrent(file, backup, checkCurrent);
  await publish(temporary, file, checkCurrent);
  return candidate;
}
