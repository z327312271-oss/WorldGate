import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Express } from "express";

export interface PanoramaLightingMapsAsset {
  sourceImageUrl: string;
  normalUrl: string;
  skyMaskUrl: string;
  depthUrl: string;
  width: number;
  height: number;
  underRoof: boolean;
  skyRatio: number;
  zenithSkyRatio: number;
  cached: boolean;
  seconds: number;
}

const ROOT = process.cwd();
const IMAGE_ROOT = path.resolve(ROOT, "output/generated-images");
const CACHE_ROOT = path.join(IMAGE_ROOT, "panorama-lighting");
const CACHE_VERSION = "pano-lighting-moge2-deepbump-segformer-v1";
const pending = new Map<string, Promise<PanoramaLightingMapsAsset>>();
let tail: Promise<unknown> = Promise.resolve();

const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

function pythonPath() {
  const bundled = path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe");
  return process.env.MAP_DEPTH_PYTHON || (process.platform === "win32" && existsSync(bundled) ? bundled : "python3");
}

export async function localPanoramaImagePath(url: string): Promise<string> {
  if (typeof url !== "string" || !url.startsWith("/generated-images/")) {
    throw new Error("全景 3D 光照只接受已保存的站内全景图片。");
  }
  const relative = decodeURIComponent(url.slice("/generated-images/".length).split(/[?#]/)[0]);
  const resolved = path.resolve(IMAGE_ROOT, relative);
  if (!resolved.startsWith(IMAGE_ROOT + path.sep)) {
    throw new Error("无效的全景图片路径。");
  }
  const real = await fs.realpath(resolved);
  const root = await fs.realpath(IMAGE_ROOT);
  if (!real.startsWith(root + path.sep)) {
    throw new Error("无效的全景图片路径。");
  }
  const stat = await fs.stat(real);
  if (!stat.isFile() || stat.size > 40 * 1024 * 1024) {
    throw new Error("全景图片超过处理限制。");
  }
  return real;
}

function runWorker(input: { sourcePath: string; output: string }): Promise<any> {
  const run = () =>
    new Promise((resolve, reject) => {
      const child = spawn(pythonPath(), [path.join(ROOT, "server/panorama-lighting-worker.py")], {
        cwd: ROOT,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      });
      let output = "";
      let errors = "";
      const timeout = setTimeout(() => {
        child.kill();
        reject(new Error("全景 3D 光照预处理超时。"));
      }, 120000);
      child.stdout.on("data", (chunk) => {
        output += chunk.toString();
        if (output.length > 2_000_000) {
          child.kill();
          reject(new Error("全景 3D 光照响应过大。"));
        }
      });
      child.stderr.on("data", (chunk) => {
        errors = (errors + chunk.toString()).slice(-4000);
      });
      child.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.once("close", (code) => {
        clearTimeout(timeout);
        if (code !== 0) {
          reject(new Error(errors || "全景 3D 光照预处理失败。"));
          return;
        }
        try {
          resolve(JSON.parse(output));
        } catch {
          reject(new Error("全景 3D 光照预处理输出无效。"));
        }
      });
      child.stdin.on("error", () => {});
      child.stdin.end(JSON.stringify(input));
    });
  const result = tail.then(run, run);
  tail = result.catch(() => {});
  return result;
}

async function readCachedReport(directory: string) {
  try {
    const report = JSON.parse(await fs.readFile(path.join(directory, "report.json"), "utf8"));
    await Promise.all([
      fs.access(path.join(directory, "normal.jpg")),
      fs.access(path.join(directory, "sky.png")),
      fs.access(path.join(directory, "depth.png")),
    ]);
    return report;
  } catch {
    return null;
  }
}

export async function ensurePanoramaLightingMaps(imageUrl: string): Promise<PanoramaLightingMapsAsset> {
  if (process.env.PANORAMA_LIGHTING_ENABLED === "false") {
    throw new Error("全景 3D 光照预处理已关闭。");
  }
  const sourcePath = await localPanoramaImagePath(imageUrl);
  const bytes = await fs.readFile(sourcePath);
  const key = sha256(`${CACHE_VERSION}:${sha256(bytes)}`);
  const existing = pending.get(key);
  if (existing) return existing;
  if (pending.size >= 48) {
    throw new Error("全景 3D 光照处理队列已满。");
  }

  const job = (async (): Promise<PanoramaLightingMapsAsset> => {
    const directory = path.join(CACHE_ROOT, key);
    const cachedReport = await readCachedReport(directory);
    const urlBase = `/generated-images/panorama-lighting/${key}`;
    if (cachedReport) {
      return {
        sourceImageUrl: imageUrl,
        normalUrl: `${urlBase}/normal.jpg`,
        skyMaskUrl: `${urlBase}/sky.png`,
        depthUrl: `${urlBase}/depth.png`,
        width: Number(cachedReport.width) || 1440,
        height: Number(cachedReport.height) || 720,
        underRoof: Boolean(cachedReport.underRoof),
        skyRatio: Number(cachedReport.skyRatio) || 0,
        zenithSkyRatio: Number(cachedReport.zenithSkyRatio) || 0,
        cached: true,
        seconds: 0,
      };
    }

    await fs.mkdir(directory, { recursive: true });
    const report = await runWorker({ sourcePath, output: directory });
    return {
      sourceImageUrl: imageUrl,
      normalUrl: `${urlBase}/normal.jpg`,
      skyMaskUrl: `${urlBase}/sky.png`,
      depthUrl: `${urlBase}/depth.png`,
      width: Number(report.width) || 1440,
      height: Number(report.height) || 720,
      underRoof: Boolean(report.underRoof),
      skyRatio: Number(report.skyRatio) || 0,
      zenithSkyRatio: Number(report.zenithSkyRatio) || 0,
      cached: false,
      seconds: Number(report.seconds) || 0,
    };
  })().finally(() => {
    pending.delete(key);
  });

  pending.set(key, job);
  return job;
}

export function precomputePanoramaLightingMapsInBackground(imageUrl: unknown) {
  if (typeof imageUrl !== "string" || !imageUrl.startsWith("/generated-images/")) return;
  if (process.env.PANORAMA_LIGHTING_ENABLED === "false") return;
  void ensurePanoramaLightingMaps(imageUrl).catch((error) => {
    console.warn(
      "[panorama-lighting:precompute]",
      error instanceof Error ? error.message : String(error),
    );
  });
}

export function registerPanoramaLightingRoutes(app: Express) {
  app.post("/api/panorama-lighting/maps", async (req, res) => {
    try {
      const maps = await ensurePanoramaLightingMaps(String(req.body?.imageUrl || ""));
      res.json({ maps });
    } catch (error) {
      console.warn(
        "[panorama-lighting:maps]",
        error instanceof Error ? error.message : String(error),
      );
      res.status(422).json({ error: "暂时无法准备全景 3D 光照贴图，已自动回退原图显示。" });
    }
  });
}
