import { createHash } from "node:crypto";
import { mapFileHash } from "./mapFileHash";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Express } from "express";
import type { IllustratedRegionMapTile, MapDepthAsset } from "../src/types/game";

const ROOT = process.cwd();
const IMAGE_ROOT = path.resolve(ROOT, "output/generated-images");
const CACHE_ROOT = path.join(IMAGE_ROOT, "map-depth");
const VERSION = "depth-anything-v2-small-map-v1";
const pending = new Map<string, Promise<any>>();
let tail: Promise<unknown> = Promise.resolve();
let modelIdentity: Promise<string> | undefined;
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

export async function localMapImagePath(url: string) {
  if (typeof url !== "string" || !url.startsWith("/generated-images/")) {
    throw new Error("地图深度只接受已保存的站内图片。");
  }
  const relative = decodeURIComponent(url.slice("/generated-images/".length).split(/[?#]/)[0]);
  const resolved = path.resolve(IMAGE_ROOT, relative);
  if (!resolved.startsWith(IMAGE_ROOT + path.sep)) throw new Error("无效的地图图片路径。");
  const real = await fs.realpath(resolved);
  const root = await fs.realpath(IMAGE_ROOT);
  if (!real.startsWith(root + path.sep)) throw new Error("无效的地图图片路径。");
  const stat = await fs.stat(real);
  if (!stat.isFile() || stat.size > 40 * 1024 * 1024) throw new Error("地图图片超过处理限制。");
  return real;
}

function modelPath() {
  return path.resolve(process.env.MAP_DEPTH_MODEL || ".local/depth-parallax/models/depth-anything-v2-small.onnx");
}

async function getModelIdentity() {
  if (!modelIdentity) {
    modelIdentity = mapFileHash(modelPath()).then((digest) => `${VERSION}:${digest}`);
    modelIdentity.catch(() => { modelIdentity = undefined; });
  }
  return modelIdentity;
}

function pythonPath() {
  const bundled = path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe");
  return process.env.MAP_DEPTH_PYTHON || (process.platform === "win32" && existsSync(bundled) ? bundled : "python3");
}

function runWorker(input: object): Promise<any> {
  // ponytail: one CPU job at a time; use a worker pool only when measured throughput requires it.
  const run = () => new Promise((resolve, reject) => {
    const child = spawn(pythonPath(), [path.join(ROOT, "server/map-depth-worker.py")], {
      cwd: ROOT, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, PYTHONIOENCODING: "utf-8", MAP_DEPTH_MODEL: modelPath() },
    });
    let output = "", errors = "";
    const timeout = setTimeout(() => { child.kill(); reject(new Error("地图深度处理超时。")); }, 90000);
    child.stdout.on("data", (data) => {
      output += data.toString();
      if (output.length > 2_000_000) { child.kill(); reject(new Error("地图深度响应过大。")); }
    });
    child.stderr.on("data", (data) => { errors = (errors + data.toString()).slice(-4000); });
    child.once("error", (error) => { clearTimeout(timeout); reject(error); });
    child.once("close", (code) => {
      clearTimeout(timeout);
      if (code !== 0) { reject(new Error(errors || "地图深度处理失败。")); return; }
      try { resolve(JSON.parse(output)); } catch { reject(new Error("地图深度结果无效。")); }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(input));
  });
  const result = tail.then(run, run);
  tail = result.catch(() => {});
  return result;
}

function once<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = pending.get(key);
  if (existing) return existing;
  if (pending.size >= 64) return Promise.reject(new Error("地图深度队列已满。"));
  const result = run().finally(() => pending.delete(key));
  pending.set(key, result);
  return result;
}

async function cachedReport(directory: string, assets: string[]) {
  try {
    const report = JSON.parse(await fs.readFile(path.join(directory, "report.json"), "utf8"));
    await Promise.all(assets.map((name) => fs.access(path.join(directory, name))));
    return report;
  } catch { return null; }
}

export async function ensureMapImageDepth(imageUrl: string): Promise<MapDepthAsset> {
  if (process.env.MAP_DEPTH_ENABLED === "false") throw new Error("地图深度已关闭。");
  const sourcePath = await localMapImagePath(imageUrl);
  const [sourceHash, modelVersion] = await Promise.all([mapFileHash(sourcePath), getModelIdentity()]);
  const key = hash(`${modelVersion}:${sourceHash}`);
  const directory = path.join(CACHE_ROOT, key);
  const report = await once(`image:${key}`, async () => {
    const cached = await cachedReport(directory, ["depth.png", "raw.npz"]);
    if (cached) return cached;
    await fs.mkdir(directory, { recursive: true });
    return runWorker({ mode: "image", sourcePath, output: directory });
  });
  return {
    imageUrl: `/generated-images/map-depth/${key}/depth.png`,
    sourceImageUrl: imageUrl, sourceHash, modelVersion,
    width: report.width, height: report.height,
  };
}

export async function optionalMapImageDepth(imageUrl: string) {
  try { return await ensureMapImageDepth(imageUrl); }
  catch (error) {
    console.warn("[map-depth] flat fallback:", error instanceof Error ? error.message : String(error));
    return undefined;
  }
}

export async function ensureMapSpaceDepth(input: IllustratedRegionMapTile[]) {
  if (!Array.isArray(input) || !input.length || input.length > 48) throw new Error("地图层图块数量无效。");
  const tiles = input.filter((tile) => !tile.hidden);
  if (!tiles.length) throw new Error("地图层没有可见图块。");
  const spaces = new Set(tiles.map((tile) => tile.mapSpaceId || "map_space_surface"));
  if (spaces.size !== 1) throw new Error("地图层或图块排列无效。");
  // If an older save has two tiles sharing the same (gridX, gridY) cell, keep the last tile
  // for visual stitching (matching 3D draw order) and map every tile's regionId to its cell rect.
  const cellIndexByKey = new Map<string, number>();
  const uniqueTiles: IllustratedRegionMapTile[] = [];
  for (const tile of tiles) {
    const cellKey = `${tile.gridX}:${tile.gridY}`;
    const existingIndex = cellIndexByKey.get(cellKey);
    if (existingIndex === undefined) {
      cellIndexByKey.set(cellKey, uniqueTiles.length);
      uniqueTiles.push(tile);
    } else {
      uniqueTiles[existingIndex] = tile;
    }
  }
  const sources = await Promise.all(uniqueTiles.map(async (tile) => {
    if (![tile.gridX, tile.gridY].every((n) => Number.isInteger(n) && Math.abs(n) <= 24)) {
      throw new Error("地图坐标无效。");
    }
    if (!tile.depth || tile.depth.sourceImageUrl !== tile.imageUrl) throw new Error("地图缺少匹配的深度。");
    const [sourcePath, depthPath] = await Promise.all([
      localMapImagePath(tile.imageUrl), localMapImagePath(tile.depth.imageUrl),
    ]);
    const [sourceHash, depthHash] = await Promise.all([mapFileHash(sourcePath), mapFileHash(depthPath)]);
    if (sourceHash !== tile.depth.sourceHash) throw new Error("地图原图已改变，需要重新生成深度。");
    const overlap = tile.displayOverlap ?? tile.overlapRatio ?? (tile.stitchVersion && tile.stitchVersion < 3 ? 0.1875 : 0);
    if (!Number.isFinite(overlap) || overlap < 0 || overlap > 0.4) throw new Error("地图重叠比例无效。");
    return {
      sourcePath, depthPath, sourceHash, depthHash,
      grid: [tile.gridX, tile.gridY], overlap,
    };
  }));
  const modelVersion = await getModelIdentity();
  const key = hash(JSON.stringify({ version: VERSION, modelVersion, sources }));
  const directory = path.join(CACHE_ROOT, `space-${key}`);
  const report = await once(`space:${key}`, async () => {
    const cached = await cachedReport(directory, ["color.jpg", "mask.png", "depth.png"]);
    if (cached) return cached;
    await fs.mkdir(directory, { recursive: true });
    return runWorker({ mode: "space", sources, output: directory });
  });
  const url = `/generated-images/map-depth/space-${key}`;
  return {
    signature: key, image: `${url}/color.jpg`, mask: `${url}/mask.png`, depth: `${url}/depth.png`,
    originalSize: report.originalSize, displaySize: report.displaySize,
    regions: tiles.map((tile) => ({
      id: tile.regionId,
      rect: report.rects[cellIndexByKey.get(`${tile.gridX}:${tile.gridY}`)!],
    })),
    tileCount: uniqueTiles.length,
  };
}

export function registerMapDepthRoutes(app: Express) {
  app.post("/api/map-depth/image", async (req, res) => {
    try { res.json({ depth: await ensureMapImageDepth(req.body?.imageUrl) }); }
    catch (error) {
      console.warn("[map-depth:image]", error);
      res.status(422).json({ error: "暂时无法准备地图深度，原地图仍然可用。" });
    }
  });
  app.post("/api/map-depth/space", async (req, res) => {
    try { res.json(await ensureMapSpaceDepth(req.body?.tiles)); }
    catch (error) {
      console.warn("[map-depth:space]", error);
      res.status(422).json({ error: "暂时无法准备空间地图，已保留原地图。" });
    }
  });
}
