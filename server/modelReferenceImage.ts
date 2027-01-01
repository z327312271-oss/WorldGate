import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";

const CACHE_VERSION = "v5-full-size-visible-alpha";
const TARGET_BYTES = 2 * 1024 * 1024;
const CACHE_DIR = path.join(
  process.cwd(),
  "output",
  "generated-images",
  "model-references",
);

type DataUrlParts = {
  mimeType: string;
  buffer: Buffer;
};

function parseImageDataUrl(dataUrl: string): DataUrlParts | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase(),
    buffer: Buffer.from(match[2], "base64"),
  };
}

function toDataUrl(mimeType: string, buffer: Buffer) {
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

function extensionForMime(mimeType: string) {
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") return "jpg";
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "image/avif") return "avif";
  return mimeType.split("/")[1]?.replace(/[^a-z0-9]+/gi, "") || "img";
}

function mimeForExtension(extension: string, fallback: string) {
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  if (extension === "avif") return "image/avif";
  return fallback;
}

async function encodeReferenceImage(
  source: Buffer,
  hasAlpha: boolean,
  quality: number,
) {
  const pipeline = sharp(source, { animated: false }).rotate();
  return hasAlpha
    ? {
        mimeType: "image/png",
        buffer: await pipeline.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer(),
      }
    : {
        mimeType: "image/jpeg",
        buffer: await pipeline.jpeg({ quality }).toBuffer(),
      };
}

/**
 * Builds the cached copy used only as model input. The player-facing source is
 * never overwritten. Full dimensions are preserved even over the byte target.
 */
export async function prepareModelReferenceImage(
  dataUrl: string,
  label = "model image input",
): Promise<string> {
  const parsed = parseImageDataUrl(dataUrl);
  if (!parsed) return dataUrl;

  const startedAt = Date.now();
  const hash = createHash("sha256")
    .update(CACHE_VERSION)
    .update(parsed.buffer)
    .digest("hex")
    .slice(0, 24);
  const metadata = await sharp(parsed.buffer, { animated: false }).metadata();
  const hasAlpha = Boolean(metadata.hasAlpha) && !(await sharp(parsed.buffer).stats()).isOpaque;
  const preferredMimeType = hasAlpha ? "image/png" : "image/jpeg";
  const preferredExtension = extensionForMime(preferredMimeType);
  const cachePaths = [preferredExtension].map((extension) => ({
    extension,
    cachePath: path.join(CACHE_DIR, `${hash}.${extension}`),
  }));

  for (const { extension, cachePath } of cachePaths) {
    try {
      const cached = await fs.readFile(cachePath);
      const cachedMimeType = mimeForExtension(extension, parsed.mimeType);
      console.log("[model-reference-image]", {
        label,
        cacheHit: true,
        originalBytes: parsed.buffer.length,
        referenceBytes: cached.length,
        width: metadata.width,
        height: metadata.height,
        mimeType: cachedMimeType,
        elapsedMs: Date.now() - startedAt,
      });
      return toDataUrl(cachedMimeType, cached);
    } catch {
      // Try the next cache representation.
    }
  }

  let encoded = await encodeReferenceImage(parsed.buffer, hasAlpha, 82);
  for (const quality of [74, 66, 58, 50, 42]) {
    if (hasAlpha || encoded.buffer.length <= TARGET_BYTES) break;
    encoded = await encodeReferenceImage(parsed.buffer, hasAlpha, quality);
  }
  if (encoded.buffer.length > TARGET_BYTES) {
    console.warn("[model-reference-image:over-target]", {
      label,
      referenceBytes: encoded.buffer.length,
      targetBytes: TARGET_BYTES,
      reason: "保留原始宽高后仍超过目标，未继续缩小坐标体系。",
    });
  }

  await fs.mkdir(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, `${hash}.${extensionForMime(encoded.mimeType)}`);
  await fs.writeFile(cachePath, encoded.buffer);
  console.log("[model-reference-image]", {
    label,
    cacheHit: false,
    originalBytes: parsed.buffer.length,
    referenceBytes: encoded.buffer.length,
    width: metadata.width,
    height: metadata.height,
    mimeType: encoded.mimeType,
    elapsedMs: Date.now() - startedAt,
  });
  return toDataUrl(encoded.mimeType, encoded.buffer);
}

export function imageDataUrlBytes(dataUrl: string) {
  return parseImageDataUrl(dataUrl)?.buffer.length || 0;
}
