// Figure masks for character scene-island patches (G42). Local YOLOE-26s-seg, no AI service.
// The worker process is started early (while the scene-island vision call runs) so the
// ~10 s model load is hidden; patches are sent once they exist, ~1.3–2.3 s per character.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { GENERATED_IMAGE_DIR, GENERATED_IMAGE_ROUTE } from "./scene/breachCutout";

const WORKER_PATH = path.resolve("server/character-silhouette-worker.py");
const MODEL_PATH = path.resolve(".local/person-segmentation/yoloe26/yoloe-26s-seg.pt");

function pythonPath() {
  const bundled = path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe");
  return process.env.CHARACTER_SCENE_LOCAL_PYTHON || (process.platform === "win32" && existsSync(bundled) ? bundled : "python3");
}

type WorkerReply = { loadMs: number; items: Array<{ outPath: string; ok: boolean; ms: number; reason: string }> };

/** Starts loading the model now; call run(patchUrls) later. Never throws: failures resolve to no masks. */
export function startCharacterSilhouetteWorker() {
  if (!existsSync(MODEL_PATH) || !existsSync(WORKER_PATH)) {
    return { run: async (_urls: string[]) => new Map<string, string>(), cancel: () => {} };
  }
  const startedAt = Date.now();
  const child = spawn(pythonPath(), [WORKER_PATH], {
    cwd: process.cwd(), windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, PYTHONIOENCODING: "utf-8" },
  });
  let output = "", errors = "";
  child.stdout.on("data", (data) => { output += data.toString(); });
  child.stderr.on("data", (data) => { errors = (errors + data.toString()).slice(-4000); });
  child.stdin.on("error", () => {});
  const closed = new Promise<number | null>((resolve) => {
    child.once("error", () => resolve(-1));
    child.once("close", (code) => resolve(code));
  });
  let sent = false;
  const cancel = () => { if (!sent) { sent = true; child.stdin.end(JSON.stringify({ items: [] })); } };
  const run = async (patchUrls: string[]) => {
    const result = new Map<string, string>();
    const items = patchUrls.flatMap((url) => {
      if (!url.startsWith(`${GENERATED_IMAGE_ROUTE}/`)) return [];
      const name = path.basename(url);
      const id = name.replace(/^.*?_(\d+_[0-9a-f]+)\.png$/, "$1");
      return [{ url, patchPath: path.join(GENERATED_IMAGE_DIR, name), outPath: path.join(GENERATED_IMAGE_DIR, `character_silhouette_${id}.png`) }];
    });
    if (sent) return result;
    sent = true;
    child.stdin.end(JSON.stringify({ items: items.map(({ patchPath, outPath }) => ({ patchPath, outPath })) }));
    const timeout = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 90000));
    const code = await Promise.race([closed, timeout]);
    if (code === "timeout") { child.kill(); console.warn("[character-silhouette] timed out"); return result; }
    try {
      const reply = JSON.parse(output) as WorkerReply;
      for (const [index, item] of reply.items.entries()) {
        if (item.ok && items[index]) result.set(items[index].url, `${GENERATED_IMAGE_ROUTE}/${path.basename(items[index].outPath)}`);
      }
      console.log("[character-silhouette]", {
        loadMs: reply.loadMs, totalMs: Date.now() - startedAt, ok: result.size, of: items.length,
        perCharacterMs: reply.items.map((item) => item.ms), rejected: reply.items.filter((item) => !item.ok).map((item) => item.reason),
      });
    } catch {
      console.warn("[character-silhouette] failed", { code, errors: errors.slice(-600) });
    }
    return result;
  };
  return { run, cancel };
}
