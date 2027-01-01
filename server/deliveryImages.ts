import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import type { NextFunction, Request, Response } from "express";
import sharp from "sharp";

// Stored generated images are masters: map seams, patch preservation and model
// references compare their pixels, so they stay untouched. Browsers get a
// smaller delivery copy instead. JPEG q85 / 4:2:0 was visually identical to
// the q95 masters in a side-by-side check (2026-10-16) and about 60% smaller.
export const DELIVERY_JPEG_QUALITY = 85;
const DELIVERY_VERSION = "q85-420-v1";
const MIN_SOURCE_BYTES = 300 * 1024;

const inFlight = new Map<string, Promise<string | null>>();

export function deliveryCacheDir(generatedImageDir: string) {
  return path.join(generatedImageDir, ".delivery");
}

// Transparent PNG cutouts (character portraits, patches) become WebP with a
// lossless alpha channel: about 15x smaller, edges identical (checked
// 2026-10-17 on three real cutouts, max alpha difference 0).
export const DELIVERY_WEBP_QUALITY = 85;

async function buildDeliveryCopy(sourcePath: string, cachePath: string, kind: "jpeg" | "webp") {
  const source = await fs.readFile(sourcePath);
  if (source.length < MIN_SOURCE_BYTES) return null;
  const delivered = kind === "webp"
    ? await sharp(source)
      .webp({ quality: DELIVERY_WEBP_QUALITY, alphaQuality: 100, effort: 4 })
      .toBuffer()
    : await sharp(source)
      .jpeg({ quality: DELIVERY_JPEG_QUALITY, chromaSubsampling: "4:2:0", mozjpeg: true })
      .toBuffer();
  if (delivered.length >= source.length * 0.9) return null;
  await fs.mkdir(path.dirname(cachePath), { recursive: true });
  const tempPath = `${cachePath}.${process.pid}.tmp`;
  await fs.writeFile(tempPath, delivered);
  await fs.rename(tempPath, cachePath);
  return cachePath;
}

export async function resolveDeliveryImagePath(
  generatedImageDir: string,
  relativePath: string,
  options: { acceptsWebp?: boolean } = {},
): Promise<{ path: string; type: string } | null> {
  const kind = /\.jpe?g$/i.test(relativePath)
    ? "jpeg"
    : /\.png$/i.test(relativePath) && options.acceptsWebp
      ? "webp"
      : null;
  if (!kind) return null;
  const root = path.resolve(generatedImageDir);
  const sourcePath = path.resolve(root, relativePath);
  if (!sourcePath.startsWith(root + path.sep)) return null;
  const stat = await fs.stat(sourcePath).catch(() => null);
  if (!stat?.isFile()) return null;
  const key = createHash("sha256")
    .update(`${DELIVERY_VERSION}|${kind}|${relativePath}|${stat.size}|${stat.mtimeMs}`)
    .digest("hex")
    .slice(0, 24);
  const type = kind === "webp" ? "image/webp" : "image/jpeg";
  const cachePath = path.join(deliveryCacheDir(root), `${key}.${kind === "webp" ? "webp" : "jpg"}`);
  if (await fs.stat(cachePath).then((s) => s.isFile()).catch(() => false)) return { path: cachePath, type };
  // A missing copy is a cache miss: build it once, share concurrent requests.
  let pending = inFlight.get(key);
  if (!pending) {
    pending = buildDeliveryCopy(sourcePath, cachePath, kind).catch((error) => {
      console.warn("[delivery-image] build failed, serving master", {
        file: relativePath,
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  const built = await pending;
  return built ? { path: built, type } : null;
}

// Serves the smaller copy to browsers. Server-side code reads masters from
// disk directly and is not affected. `?master=1` returns the original file.
export function createDeliveryImageMiddleware(generatedImageDir: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.query?.master === "1") return next();
    let relativePath = "";
    try {
      relativePath = decodeURIComponent(req.path.replace(/^\/+/, ""));
    } catch {
      return next();
    }
    if (!relativePath || relativePath.startsWith(".")) return next();
    try {
      const acceptsWebp = /image\/webp/i.test(String(req.headers.accept || ""));
      const delivery = await resolveDeliveryImagePath(generatedImageDir, relativePath, { acceptsWebp });
      if (!delivery) return next();
      // The same URL can return WebP or the original PNG depending on Accept.
      res.setHeader("Vary", "Accept");
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.type(delivery.type);
      return res.sendFile(delivery.path);
    } catch {
      return next();
    }
  };
}
