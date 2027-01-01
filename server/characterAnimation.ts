import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import sharp from "sharp";
import { callCharacterTextJsonWithImages, createBreachVisualCutout } from "./routes/sceneRoutes";

const VERSION = "factorized-tha3-operators-v6";
const LEGACY_V5_VERSION = "factorized-tha3-operators-v5";
const ROOT = path.resolve("output/generated-images/character-animations");
const V6_SHOWCASE_ROOT = path.resolve("output/generated-images/character-animations-v6");
const LOCAL = path.resolve(".local/character-performance");
const MAX_BYTES = 20 * 1024 * 1024;
const active = new Map<string, { job: AnimationJob; controller: AbortController; started: boolean }>();
// One GPU worker at a time on this local host; no distributed queue in this experiment.
let queue: Promise<unknown> = Promise.resolve();

export type AnimationJob = {
  id: string; name: string; status: "queued" | "analyzing" | "rendering" | "ready" | "error" | "cancelled";
  progress: number; stage: string; createdAt: number; updatedAt: number; error?: string;
  sourceHash: string; manifestUrl?: string; elapsedMs?: number;
};
export type HeadRegistration = {
  headBox: { x: number; y: number; width: number; height: number };
  scale: number; translateX: number; translateY: number; reason: string;
};

function pythonPath() {
  const candidates = [
    process.env.CHARACTER_ANIMATION_PYTHON,
    path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe"),
    path.join(os.homedir(), "AppData/Local/Programs/Python/Python312/python.exe"),
    path.join(os.homedir(), "AppData/Local/Programs/Python/Python311/python.exe"),
  ].filter((candidate): candidate is string => Boolean(candidate && candidate.trim()));
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return candidates[0] || "python";
}
export async function animationAvailability() {
  const required = [
    pythonPath(), path.join(LOCAL, "python/torch/__init__.py"),
    path.join(LOCAL, "source/talking-head-anime-3-demo-main/tha3/poser/modes/standard_half.py"),
    path.join(LOCAL, "models/standard_half/face_morpher.pt"),
    path.resolve("scripts/character-interaction/prepare_v6.py"),
  ];
  const checks = await Promise.all(required.map((file) => fs.access(file).then(() => true, () => false)));
  return { available: checks.every(Boolean), model: "THA3 standard_half (V6)",
    reason: checks.every(Boolean) ? "" : "本机尚未准备好人物动画 Python 环境与模型。",
    activeJobs: active.size };
}
function inside(root: string, file: string) {
  const relative = path.relative(root, file);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}
export async function readAnimationImage(value: unknown): Promise<Buffer> {
  if (typeof value !== "string" || value.length > MAX_BYTES * 1.4) throw new Error("人物图片过大或格式不正确。");
  let bytes: Buffer;
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(value)) {
    bytes = Buffer.from(value.slice(value.indexOf(",") + 1), "base64");
  } else {
    const prefix = value.startsWith("/generated-images/") ? "/generated-images/" : value.startsWith("/src/assets/") ? "/src/assets/" : "";
    if (!prefix) throw new Error("只接受项目本地人物图或上传的 PNG、JPEG、WebP，不读取外部地址。");
    const root = await fs.realpath(path.resolve(prefix === "/src/assets/" ? "src/assets" : "output/generated-images"));
    const file = path.resolve(root, decodeURIComponent(value.slice(prefix.length)));
    if (!inside(root, file)) throw new Error("人物图片路径越界。");
    const real = await fs.realpath(file);
    if (!inside(root, real) || !/\.(png|jpe?g|webp)$/i.test(real)) throw new Error("人物图片路径不允许。");
    const info = await fs.stat(real);
    if (!info.isFile() || info.size > MAX_BYTES) throw new Error("人物图片超过 20MB。");
    bytes = await fs.readFile(real);
  }
  if (!bytes.length || bytes.length > MAX_BYTES) throw new Error("人物图片为空或超过 20MB。");
  const normalized = await sharp(bytes, { limitInputPixels: 20_000_000, animated: false }).rotate().png().toBuffer();
  if (normalized.length > MAX_BYTES) throw new Error("规范化人物图超过 20MB。");
  return normalized;
}

export const HEAD_REGISTRATION_PROMPT = [
  "只定位这张图片中主要角色本人的头部，不设计新内容。判断是否能明确识别主要角色，及其脸是否接近正面、双眼和嘴是否清楚可见。",
  "玩偶、面具、挂饰、雨伞或阳伞上的眼睛/人脸图案及衣服图案均属于配件，不因它们出现而拒绝图片，也绝对不要把伞面或配件上的图案框成主角头部。若有多位同等主体且无法明确区分主角，mainSubjectClear 返回 false；不要仅按人脸数量判断。",
  "只紧贴框出主角头颅到下巴的范围，包含头顶贴近头颅的头发；严格排除雨伞/阳伞伞面、背后光环/披帛/翅膀/武器等道具、帽子、蝴蝶结、兽耳、大幅外扩或垂到下巴以下的长发、脖子和身体。不要用整个人物或宽大饰品的框。",
  "坐标以整张图片左上角为原点，横纵分别归一化到 0 到 1000，headBox 使用 x、y、width、height。",
  "只返回 JSON：{\"mainSubjectClear\":true,\"nearFrontal\":true,\"featuresVisible\":true,\"headBox\":{\"x\":0,\"y\":0,\"width\":0,\"height\":0},\"reason\":\"简短中文可见依据\"}。",
].join("\n");

export function normalizeHeadRegistration(value: any, width: number, height: number): HeadRegistration {
  if (value?.mainSubjectClear !== true || value?.nearFrontal !== true || value?.featuresVisible !== true) {
    throw new Error(`当前图片不适合自动演出：${String(value?.reason || "需要能明确定位主角，且主角接近正面、五官清楚的图片。").slice(0, 200)}`);
  }
  const box = value.headBox;
  if (!box || !["x", "y", "width", "height"].every((key) => typeof box[key] === "number" && Number.isFinite(box[key])) ||
    box.x < 0 || box.y < 0 || box.width <= 0 || box.height <= 0 || box.x + box.width > 1000 || box.y + box.height > 1000) {
    throw new Error("看图模型没有返回有效的头部坐标，未采用手工兜底位置。");
  }
  const headBox = { x: box.x * width / 1000, y: box.y * height / 1000, width: box.width * width / 1000, height: box.height * height / 1000 };
  if (Math.min(headBox.width, headBox.height) < 40 || headBox.width / headBox.height < 0.45 || headBox.width / headBox.height > 1.8 || headBox.height > height * 0.8) {
    throw new Error("头部坐标或清晰度未通过检查，未继续生成动作。");
  }
  const scale = 120 / Math.max(headBox.width, headBox.height);
  return { headBox, scale, translateX: 256 - (headBox.x + headBox.width / 2) * scale,
    translateY: 132 - (headBox.y + headBox.height / 2) * scale, reason: String(value.reason || "").slice(0, 200) };
}

async function writeJson(file: string, value: unknown) {
  const temporary = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(value, null, 2) + "\n");
  await fs.rename(temporary, file);
}
function folder(id: string) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error("任务编号无效。");
  return path.join(ROOT, id);
}
function manifestUrl(id: string) {
  return `/generated-images/character-animations/${id}/v6/${id}/report.json`;
}
async function completeManifest(id: string) {
  try {
    const dir = path.join(folder(id), "v6", id);
    const report = JSON.parse(await fs.readFile(path.join(dir, "report.json"), "utf8"));
    if (report.version !== VERSION || report.face?.layers !== 36 || report.body?.layers !== 32) return false;
    const files = ["source.webp", "brows.webp", report.face.file, report.body.file];
    return (await Promise.all(files.map((file: string) =>
      /^[a-z0-9_.-]+\.(bin\.gz|webp)$/.test(file) ? fs.access(path.join(dir, file)).then(() => true, () => false) : false))).every(Boolean);
  } catch { return false; }
}
export async function getAnimationJob(id: string): Promise<AnimationJob | null> {
  const running = active.get(id);
  if (running) return { ...running.job };
  try {
    const job: AnimationJob = JSON.parse(await fs.readFile(path.join(folder(id), "job.json"), "utf8"));
    if (job.status === "ready") {
      if (!await completeManifest(id)) return { ...job, status: "error", error: "动作资源缺失，请重试。", manifestUrl: undefined };
      return { ...job, manifestUrl: manifestUrl(id), error: undefined };
    }
    if (["queued", "analyzing", "rendering"].includes(job.status)) return { ...job, status: "error", error: "上次本地服务已中断，可以重试。", manifestUrl: undefined };
    return job;
  } catch (error: any) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}
async function identifySource(image: unknown) {
  const buffer = await readAnimationImage(image);
  const sourceHash = createHash("sha256").update(buffer).digest("hex");
  const id = createHash("sha256").update(`${VERSION}:${sourceHash}`).digest("hex").slice(0, 32);
  return { buffer, sourceHash, id };
}
export async function lookupAnimation(image: unknown) {
  const { id, sourceHash } = await identifySource(image);
  const current = await getAnimationJob(id);
  if (current) return current;
  // Check existing V6 exports (including pre-baked V6 showcase directory) before legacy V5 fallback.
  const roots = [
    { directory: ROOT, url: "/generated-images/character-animations/", suffixes: (name: string) => [`${name}/v6/${name}/`] },
    { directory: V6_SHOWCASE_ROOT, url: "/generated-images/character-animations-v6/", suffixes: (name: string) => [`${name}/`] },
  ];
  for (const root of roots) {
    const entries = await fs.readdir(root.directory, { withFileTypes: true }).catch(() => []);
    for (const entry of entries.filter(e => e.isDirectory() && /^[a-f0-9]{32}$/.test(e.name)).slice(0, 4096)) {
      for (const suffix of root.suffixes(entry.name)) {
        const reportPath = path.join(root.directory, suffix, "report.json");
        const info = await fs.stat(reportPath).catch(() => null);
        if (!info || info.size > 1024 * 1024) continue;
        const report = await fs.readFile(reportPath, "utf8").then(JSON.parse).catch(() => null);
        if (!report || report.sourceHash !== sourceHash || report.version !== VERSION) continue;
        const files = ["source.webp", "brows.webp", report.face?.file, report.body?.file, ...(report.runtimeFiles || [])];
        const complete = report.face?.layers === 36 && report.body?.layers === 32 &&
          files.every(file => typeof file === "string" && /^[a-z0-9_.-]+\.(webp|bin\.gz)$/.test(file)) &&
          (await Promise.all(files.map(file => fs.access(path.join(root.directory, suffix, file)).then(() => true, () => false)))).every(Boolean);
        if (!complete) continue;
        return {
          id: entry.name, name: String(report.name || ""), sourceHash,
          status: "ready" as const, stage: "V6 动态立绘已登记", createdAt: 0, updatedAt: 0, progress: 1,
          manifestUrl: `${root.url}${suffix}report.json`,
        };
      }
    }
  }
  return null;
}

async function findCachedVisionForSourceHash(sourceHash: string) {
  const legacyV5Id = createHash("sha256").update(`${LEGACY_V5_VERSION}:${sourceHash}`).digest("hex").slice(0, 32);
  const candidates = [path.join(ROOT, legacyV5Id, "request.json")];
  for (const file of candidates) {
    const cached = await fs.readFile(file, "utf8").then(JSON.parse).catch(() => null);
    if (cached && cached.sourceHash === sourceHash && !cached.cutoutApplied && cached.vision?.result) {
      return { ...cached.vision, reused: true };
    }
  }
  return null;
}
export async function cancelAnimation(id: string) {
  folder(id);
  const running = active.get(id);
  if (running) {
    running.controller.abort();
    running.job.status = "cancelled"; running.job.stage = "已取消"; running.job.updatedAt = Date.now();
    if (!running.started) {
      running.job.elapsedMs = running.job.updatedAt - running.job.createdAt;
      await writeJson(path.join(folder(id), "job.json"), running.job);
      active.delete(id);
    }
  }
  return Boolean(running);
}

async function runWorker(job: AnimationJob, signal: AbortSignal) {
  await new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const child = spawn(pythonPath(), [
      "-u", path.resolve("scripts/character-interaction/prepare_v6.py"),
      "--asset", job.id,
      "--input-root", ROOT,
      "--output", path.join(folder(job.id), "v6"),
      "--runtime-only",
    ], {
      windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PYTHONIOENCODING: "utf-8", TEMP: path.join(LOCAL, "tmp"), TMP: path.join(LOCAL, "tmp") },
    });
    let output = "", stderr = "";
    let timedOut = false;
    const stop = () => child.kill();
    signal.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(() => { timedOut = true; stop(); }, 10 * 60_000);
    child.stdout.on("data", (data) => {
      output += data.toString();
      const lines = output.split(/\r?\n/); output = lines.pop() || "";
      for (const line of lines) {
        try {
          const event = JSON.parse(line);
          if (event.type === "progress" && Number.isFinite(event.completed) && event.total > 0) {
            job.progress = Math.min(0.99, 0.15 + 0.84 * event.completed / event.total);
            job.stage = `正在生成动作 ${event.completed}/${event.total}`;
            job.updatedAt = Date.now();
          }
        } catch { /* Upstream model-loading messages are not protocol events. */ }
      }
      if (output.length > 8192) output = output.slice(-8192);
    });
    child.stderr.on("data", (data) => { stderr = (stderr + data.toString()).slice(-3000); });
    const cleanup = () => { clearTimeout(timer); signal.removeEventListener("abort", stop); };
    child.on("error", (error) => { cleanup(); reject(error); });
    child.on("close", (code) => {
      cleanup();
      if (signal.aborted) reject(new Error("任务已取消。"));
      else if (timedOut) reject(new Error("本地人物动画计算超过十分钟，已停止。"));
      else if (code !== 0) {
        console.error("[character-animation:worker]", stderr);
        reject(new Error("本地人物动画处理失败，详细原因已记录在服务日志中。"));
      } else resolve();
    });
  });
}

export async function startAnimation(body: any): Promise<AnimationJob> {
  const { buffer, sourceHash, id } = await identifySource(body?.image);
  const previous = await getAnimationJob(id);
  if (previous && !["error", "cancelled"].includes(previous.status)) return previous;
  if (!(await animationAvailability()).available) throw new Error("本机人物动画环境尚未就绪。");
  if (active.size >= 4) throw new Error("已有四个人物任务，请等待完成后再提交。");
  const settings = body?.settings;
  if (settings?.textApiType !== "custom" || !settings.textBaseUrl || !settings.textApiKey) throw new Error("请先配置游戏的文字模型 API，用于自动看图定位。");
  const job: AnimationJob = { id, name: String(body?.name || "人物").slice(0, 80), sourceHash,
    status: "queued", stage: "等待本机计算", progress: 0, createdAt: Date.now(), updatedAt: Date.now() };
  const controller = new AbortController();
  // Reserve before asynchronous writes so duplicate POSTs cannot enqueue twice.
  const raced = active.get(id);
  if (raced) {
    if (raced.controller.signal.aborted) throw new Error("上一任务正在停止，请稍后重试。");
    return { ...raced.job };
  }
  const running = { job, controller, started: false };
  active.set(id, running);
  const dir = folder(id);
  try {
    await fs.mkdir(dir, { recursive: true });
    await writeJson(path.join(dir, "job.json"), job);
  } catch (error) {
    active.delete(id);
    throw error;
  }
  const work = async () => {
    const signal = controller.signal;
    if (signal.aborted) return;
    running.started = true;
    try {
      signal.throwIfAborted();
      job.status = "analyzing"; job.stage = "自动检查人物图片与头部位置"; job.updatedAt = Date.now();
      let source = buffer;
      const stats = await sharp(source).stats();
      let cutoutApplied = false;
      if (stats.isOpaque) {
        const cutout = await createBreachVisualCutout(`data:image/png;base64,${source.toString("base64")}`, "character");
        if (!cutout.cutoutImage) throw new Error("图片没有可用的透明人物层，请先完成人物抠图。");
        source = await readAnimationImage(cutout.cutoutImage); cutoutApplied = true;
      }
      const alpha = await sharp(source).ensureAlpha().extractChannel(3).raw().toBuffer();
      let transparent = 0, opaque = 0;
      for (let i = 0; i < alpha.length; i += 8) { if (alpha[i] < 16) transparent++; if (alpha[i] > 220) opaque++; }
      if (transparent * 8 / alpha.length < 0.05 || opaque * 8 / alpha.length < 0.05) throw new Error("人物透明层不完整，未继续生成动作。");
      await fs.writeFile(path.join(dir, "source.png"), source);
      const metadata = await sharp(source).metadata();
      const cached = await fs.readFile(path.join(dir, "request.json"), "utf8").then((text) => JSON.parse(text), () => null).catch(() => null);
      let vision;
      if (!cutoutApplied && cached?.pipeline === VERSION && cached.sourceHash === sourceHash &&
        cached.vision?.model === settings.textModel && cached.vision.prompt === HEAD_REGISTRATION_PROMPT) {
        vision = { ...cached.vision, reused: true };
      } else if (!cutoutApplied && (vision = await findCachedVisionForSourceHash(sourceHash))) {
        // Reused verified V5 headBox registration for zero-cost V5->V6 upgrade.
      } else {
        const evidence = await sharp(source).flatten({ background: "#dce2df" }).resize({ width: 1200, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
        const visionStarted = Date.now();
        const result = await callCharacterTextJsonWithImages({
          settings, prompt: HEAD_REGISTRATION_PROMPT, images: [{ label: "人物原图", url: `data:image/jpeg;base64,${evidence.toString("base64")}` }],
          label: "character animation head registration", promptId: "character-animation-registration", timeoutMs: 120_000,
          customAttemptLimit: 1, providerRetries: 0, temperature: 0, captureAudit: true, signal,
        });
        vision = { model: settings.textModel, elapsedMs: Date.now() - visionStarted, prompt: result.audit.prompt, result: result.parsed, reused: false };
      }
      signal.throwIfAborted();
      const registration = normalizeHeadRegistration(vision.result, metadata.width!, metadata.height!);
      await writeJson(path.join(dir, "request.json"), {
        pipeline: VERSION, name: job.name, sourceHash, registration, cutoutApplied, vision,
      });
      job.status = "rendering"; job.progress = 0.15; job.stage = "本地模型正在生成动作"; job.updatedAt = Date.now();
      await writeJson(path.join(dir, "job.json"), job);
      await runWorker(job, signal);
      signal.throwIfAborted();
      if (!await completeManifest(id)) throw new Error("动作资源未完整生成，未返回成功结果。");
      job.status = "ready"; job.progress = 1; job.stage = "动态立绘已保存";
      job.manifestUrl = manifestUrl(id);
    } catch (error: any) {
      job.status = signal.aborted ? "cancelled" : "error";
      job.error = signal.aborted ? "任务已取消，可以重新生成。" : String(error?.message || "动态立绘生成失败。").slice(0, 500);
      job.stage = job.status === "cancelled" ? "已取消" : "生成失败";
    } finally {
      job.updatedAt = Date.now(); job.elapsedMs = job.updatedAt - job.createdAt;
      await writeJson(path.join(dir, "job.json"), job).catch((error) => console.error("[character-animation:persist]", error));
      if (active.get(id) === running) active.delete(id);
    }
  };
  queue = queue.then(work, work);
  return { ...job };
}
