// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import { downloadImageCandidate, fetchProviderRequest, getBase64DataUrl, getBufferDataUrl, getSuspiciousPanoramaResponseReasons } from "../providerUtils";
import { imageDataUrlBytes, prepareModelReferenceImage } from "../modelReferenceImage";
import { ILLUSTRATED_MAP_DISPLAY_SIZE } from "../../src/lib/worldExtensions";
import { GENERATED_IMAGE_ROUTE, GENERATED_IMAGE_DIR, dataUrlToBuffer } from "./breachCutout";

export function makeId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function encodeOpaqueJpegDataUrl(buffer: Buffer) {
  const jpeg = await sharp(buffer)
    .removeAlpha()
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}

/**
 * Make an image opaque by laying it over `backgroundHex` (RULES P15). A provider asked for a
 * plain-colour background sometimes replies with a transparent PNG instead; dropping the alpha
 * channel (what ensureOpaqueJpegDataUrl does) turns the transparent area into whatever colour the
 * hidden pixels hold, usually black with a white fringe, and the later key-colour cutout then
 * keeps only fragments. Flattening onto the requested colour gives the cutout what it expects.
 */
export async function flattenToOpaqueJpegDataUrl(dataUrl: string, backgroundHex: string) {
  const match = String(dataUrl || "").match(/^data:image\/[^;]+;base64,(.+)$/i);
  if (!match) return { dataUrl, flattened: false };
  const buffer = Buffer.from(match[1], "base64");
  const metadata = await sharp(buffer).metadata();
  if (metadata.hasAlpha !== true) {
    return { dataUrl: await ensureOpaqueJpegDataUrl(dataUrl), flattened: false };
  }
  const jpeg = await sharp(buffer)
    .flatten({ background: backgroundHex })
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return { dataUrl: `data:image/jpeg;base64,${jpeg.toString("base64")}`, flattened: true };
}

export async function ensureOpaqueJpegDataUrl(dataUrl: string) {
  const match = String(dataUrl || "").match(/^data:image\/[^;]+;base64,(.+)$/i);
  if (!match || /^data:image\/jpe?g/i.test(dataUrl)) return dataUrl;
  return encodeOpaqueJpegDataUrl(Buffer.from(match[1], "base64"));
}

export function perfNowMs() {
  return Date.now();
}

export function imageMimeToExtension(mimeType: string) {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes("jpeg") || normalized.includes("jpg")) return "jpg";
  if (normalized.includes("webp")) return "webp";
  if (normalized.includes("gif")) return "gif";
  if (normalized.includes("svg")) return "svg";
  return "png";
}

export async function persistGeneratedImageUrl(
  url: string,
  prefix = "scene",
  options: { forceJpeg?: boolean } = {},
) {
  const match = url.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return url;

  let mimeType = match[1];
  let buffer = Buffer.from(match[2], "base64");
  if (options.forceJpeg && !mimeType.toLowerCase().includes("jpeg")) {
    buffer = await sharp(buffer)
      .removeAlpha()
      .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
      .toBuffer();
    mimeType = "image/jpeg";
  }
  const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 16);
  const ext = imageMimeToExtension(mimeType);
  const safePrefix =
    prefix.replace(/[^a-z0-9_-]/gi, "_").slice(0, 32) || "scene";
  const filename = `${safePrefix}_${Date.now()}_${hash}.${ext}`;
  await fs.mkdir(GENERATED_IMAGE_DIR, { recursive: true });
  await fs.writeFile(path.join(GENERATED_IMAGE_DIR, filename), buffer);
  try {
    await prepareModelReferenceImage(url, `persist ${safePrefix}`);
  } catch (error) {
    console.warn("[model-reference-image:persist]", {
      filename,
      message: error instanceof Error ? error.message : String(error),
    });
  }
  return `${GENERATED_IMAGE_ROUTE}/${filename}`;
}

export async function persistRuntimeMapDisplayImageUrl(url: string) {
  const match = url.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
  if (!match) return "";
  const buffer = await sharp(Buffer.from(match[1], "base64"))
    .resize(ILLUSTRATED_MAP_DISPLAY_SIZE, ILLUSTRATED_MAP_DISPLAY_SIZE, {
      fit: "fill",
    })
    .removeAlpha()
    .jpeg({ quality: 90, chromaSubsampling: "4:2:0" })
    .toBuffer();
  const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 16);
  const filename = `runtime_region_map_display_${Date.now()}_${hash}.jpg`;
  await fs.mkdir(GENERATED_IMAGE_DIR, { recursive: true });
  await fs.writeFile(path.join(GENERATED_IMAGE_DIR, filename), buffer);
  return `${GENERATED_IMAGE_ROUTE}/${filename}`;
}

export async function localImageUrlToDataUrl(url: string) {
  if (!url.startsWith(`${GENERATED_IMAGE_ROUTE}/`)) return url;
  const routePath =
    url.slice(GENERATED_IMAGE_ROUTE.length + 1).split(/[?#]/, 1)[0] || "";
  const safeRelativePath = path
    .normalize(decodeURIComponent(routePath))
    .replace(/^(\.\.[/\\])+/, "")
    .replace(/^[/\\]+/, "");
  const fullPath = path.resolve(GENERATED_IMAGE_DIR, safeRelativePath);
  const generatedRoot = path.resolve(GENERATED_IMAGE_DIR);
  if (
    fullPath !== generatedRoot &&
    !fullPath.startsWith(`${generatedRoot}${path.sep}`)
  ) {
    throw new Error("图片路径超出生成图片目录，已拒绝读取。");
  }
  const filename = path.basename(fullPath);
  const buffer = await fs.readFile(fullPath);
  const ext = path.extname(filename).toLowerCase();
  const mimeType =
    ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".webp"
        ? "image/webp"
        : ext === ".gif"
          ? "image/gif"
          : ext === ".svg"
            ? "image/svg+xml"
            : "image/png";
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

export function bufferToImageDataUrl(buffer: Buffer, filename = "image.png") {
  const ext = path.extname(filename).toLowerCase();
  const mimeType =
    ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".webp"
        ? "image/webp"
        : ext === ".gif"
          ? "image/gif"
          : ext === ".svg"
            ? "image/svg+xml"
            : "image/png";
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

export async function resolveImageInputToDataUrl(value: unknown) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.startsWith("data:image/")) return raw;
  if (raw.startsWith(`${GENERATED_IMAGE_ROUTE}/`)) {
    return localImageUrlToDataUrl(raw);
  }
  if (/^https?:\/\//i.test(raw)) {
    const resp = await fetchProviderRequest(raw);
    if (!resp.ok) return "";
    const buffer = Buffer.from(await resp.arrayBuffer());
    const contentType = resp.headers.get("content-type") || "image/png";
    return `data:${contentType};base64,${buffer.toString("base64")}`;
  }
  if (raw.startsWith("/")) {
    const cleanPath = decodeURIComponent(raw.split("?")[0] || "")
      .replace(/^\/+/, "")
      .replace(/\\/g, "/");
    if (!cleanPath || cleanPath.includes("..")) return "";
    const candidates = [
      path.join(process.cwd(), cleanPath),
      path.join(process.cwd(), "dist", cleanPath),
    ];
    for (const candidate of candidates) {
      try {
        const buffer = await fs.readFile(candidate);
        return bufferToImageDataUrl(buffer, candidate);
      } catch {
        // Try the next local asset location.
      }
    }
  }
  return "";
}

export async function prepareModelEvidenceImages(
  images: Array<{ label: string; url: string }>,
) {
  const originalBytes = images.reduce(
    (total, image) => total + imageDataUrlBytes(image.url),
    0,
  );
  const prepared = await Promise.all(
    images.map(async (image) => ({
      ...image,
      url: await prepareModelReferenceImage(image.url, image.label),
    })),
  );
  console.log("[model-reference-image:batch]", {
    imageCount: prepared.length,
    originalBytes,
    referenceBytes: prepared.reduce(
      (total, image) => total + imageDataUrlBytes(image.url),
      0,
    ),
  });
  return prepared;
}

export function logPerf(
  label: string,
  startedAt: number,
  extra: Record<string, unknown> = {},
) {
  console.log(`[perf:${label}] ${Date.now() - startedAt}ms`, extra);
}

export function parseImageSize(size: string | undefined) {
  const match = String(size || "")
    .trim()
    .match(/^(\d+)x(\d+)$/);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return { width, height };
}

export function isImageCredentialFailure(message: string) {
  const normalized = String(message || "").toLowerCase();
  return (
    /\b40[13]\b/.test(normalized) ||
    [
      "invalid token",
      "api key not valid",
      "invalid api key",
      "unauthorized",
      "forbidden",
    ].some((part) => normalized.includes(part))
  );
}

export function createImageCredentialError() {
  return new Error(
    "图片 API Key 无效或没有权限。请在设置里重新填写可用的图片接口 Key 后再试。",
  );
}

export function parseModelJson(raw: string) {
  const clean = String(raw || "")
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(clean);
  } catch {
    const start = clean.indexOf("{");
    const end = clean.lastIndexOf("}");
    const candidate = !clean.startsWith("[") && start >= 0 && end > start
      ? clean.slice(start, end + 1) : clean;
    // Some gateways emit literal line breaks inside quoted dialogue. Escape
    // only those characters; never invent missing fields or accept truncation.
    let quoted = false;
    let escaped = false;
    let normalized = "";
    for (const character of candidate) {
      normalized += quoted && !escaped && character.charCodeAt(0) < 32
        ? `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}` : character;
      if (escaped) escaped = false;
      else if (quoted && character === "\\") escaped = true;
      else if (character === '"') quoted = !quoted;
    }
    return JSON.parse(normalized);
  }
}

export function parseNonEmptyModelJson(raw: string) {
  const parsed = parseModelJson(raw);
  if (
    parsed &&
    typeof parsed === "object" &&
    !Array.isArray(parsed) &&
    Object.keys(parsed).length === 0
  ) {
    throw new Error("Model returned empty JSON.");
  }
  return parsed;
}

export function getCustomJsonTextAttemptLimit(label: string) {
  const normalized = String(label || "")
    .trim()
    .toLowerCase();
  if (normalized.startsWith("runtime region form")) {
    // Interactive expansion must fail fast enough for the player to retry;
    // the outer planner already has a separate validation-repair pass.
    return 1;
  }
  if (
    normalized === "light scene blueprint" ||
    normalized === "light scene hotspot placement"
  ) {
    return 1;
  }
  return 3;
}

export function compactImagePromptText(value: unknown, max = 220) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function extractImageCandidate(
  data: any,
): { url?: string; b64?: string } | null {
  const dataItem = Array.isArray(data?.data) ? data.data[0] : null;
  if (dataItem?.b64_json) return { b64: dataItem.b64_json };
  if (dataItem?.url) return { url: dataItem.url };

  if (Array.isArray(data?.output)) {
    for (const item of data.output) {
      if (
        item?.type === "image_generation_call" &&
        typeof item.result === "string"
      ) {
        return { b64: item.result };
      }
      const content = Array.isArray(item?.content) ? item.content : [];
      for (const part of content) {
        if (part?.b64_json) return { b64: part.b64_json };
        if (part?.image_url?.url) return { url: part.image_url.url };
        if (typeof part?.text === "string") {
          const url = part.text.match(/https?:\/\/[^\s)"']+/)?.[0];
          if (url) return { url };
        }
      }
    }
  }

  const message = data?.choices?.[0]?.message;
  const image = Array.isArray(message?.images) ? message.images[0] : null;
  if (image?.b64_json) return { b64: image.b64_json };
  if (image?.url) return { url: image.url };
  if (typeof message?.content === "string") {
    const dataUrl = message.content.match(
      /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/,
    )?.[0];
    if (dataUrl) return { url: dataUrl };
    const url = message.content.match(/https?:\/\/[^\s)"']+/)?.[0];
    if (url) return { url };
  }

  return null;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error("Image input must be a data URL.");
  }

  return new Blob([Buffer.from(match[2], "base64")], { type: match[1] });
}

export function readDataUrlMeta(dataUrl: string) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return { mimeType: "unknown", bytes: 0 };
  return {
    mimeType: match[1],
    bytes: Buffer.byteLength(match[2], "base64"),
  };
}

export function readDataUrlImageSize(dataUrl: string) {
  const match = dataUrl.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
  if (!match) return null;
  const buffer = Buffer.from(match[1], "base64");

  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }

  if (buffer.length >= 10 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      const length = buffer.readUInt16BE(offset + 2);
      if (length < 2) break;
      const isStartOfFrame =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isStartOfFrame && offset + 8 < buffer.length) {
        return {
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7),
        };
      }
      offset += 2 + length;
    }
  }

  if (
    buffer.length >= 30 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    const chunk = buffer.toString("ascii", 12, 16);
    if (chunk === "VP8X" && buffer.length >= 30) {
      return {
        width: 1 + buffer.readUIntLE(24, 3),
        height: 1 + buffer.readUIntLE(27, 3),
      };
    }
    if (chunk === "VP8 " && buffer.length >= 30) {
      return {
        width: buffer.readUInt16LE(26) & 0x3fff,
        height: buffer.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunk === "VP8L" && buffer.length >= 25) {
      const bits = buffer.readUInt32LE(21);
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }
  }

  return null;
}

function computeTrimmedPixelMad(
  refRaw: Buffer,
  candidateRaw: Buffer,
  pixelCount: number,
  candidateByteOffset: number,
  keepFraction = 0.75,
): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < pixelCount; i += 1) {
    const rIdx = i * 3;
    const cIdx = candidateByteOffset + rIdx;
    const diff =
      (Math.abs(refRaw[rIdx] - candidateRaw[cIdx]) +
        Math.abs(refRaw[rIdx + 1] - candidateRaw[cIdx + 1]) +
        Math.abs(refRaw[rIdx + 2] - candidateRaw[cIdx + 2])) /
      3;
    hist[Math.min(255, Math.round(diff))] += 1;
  }
  const targetCount = Math.max(1, Math.floor(pixelCount * keepFraction));
  let kept = 0;
  let weightedSum = 0;
  for (let d = 0; d < 256 && kept < targetCount; d += 1) {
    const take = Math.min(hist[d], targetCount - kept);
    if (take > 0) {
      weightedSum += take * d;
      kept += take;
    }
  }
  return weightedSum / Math.max(1, kept);
}

/**
 * RULES G32 (2026-12-08): Some image-edit providers pad a 2:1 (3840x1920) base panorama
 * vertically into a 16:9 (3840x2160) canvas by keeping the exact 2:1 scene locked at
 * top=0..1920 and outpainting extra floor/sky below. When a returned edit is taller than
 * 2:1, test vertical 2:1 slices against `referenceDataUrl` via 75%-trimmed MAD (ignoring
 * the top 25% most-changed pixels where newly painted characters live). Only extract the
 * aligned 2:1 slice when it is provably pixel-locked to the base panorama.
 */
export async function recoverReferenceAlignedPanoramaCrop(params: {
  referenceDataUrl: string;
  returnedDataUrl: string;
  expectedSize: string;
}): Promise<{
  dataUrl: string;
  mode: "crop" | "fill";
  cropTop: number;
  cropHeight: number;
  returnedWidth: number;
  returnedHeight: number;
  trimmedMad: number;
  fillTrimmedMad: number;
} | null> {
  const expected = parseImageSize(params.expectedSize);
  if (!expected || expected.height <= 0) return null;
  const expectedAspect = expected.width / expected.height;
  if (Math.abs(expectedAspect - 2) > 0.12) return null;

  const refSize = readDataUrlImageSize(params.referenceDataUrl);
  if (!refSize || refSize.height <= 0) return null;
  if (Math.abs(refSize.width / refSize.height - expectedAspect) > 0.12) return null;

  const returned = readDataUrlImageSize(params.returnedDataUrl);
  if (!returned || returned.width < 256 || returned.height < 128) return null;
  const returnedAspect = returned.width / returned.height;
  if (returnedAspect < 1.45 || returnedAspect >= 1.88) return null;

  const cropHeight = Math.round(returned.width / expectedAspect);
  const excessHeight = returned.height - cropHeight;
  if (excessHeight < 16 || cropHeight < 128) return null;

  const refParsed = dataUrlToBuffer(params.referenceDataUrl);
  const retParsed = dataUrlToBuffer(params.returnedDataUrl);
  if (!refParsed || !retParsed) return null;

  const probeW = 320;
  const probeH = Math.max(80, Math.round(probeW / expectedAspect));
  const retScaledH = Math.round((returned.height / returned.width) * probeW);
  const maxOffsetY = retScaledH - probeH;
  if (maxOffsetY < 2) return null;

  const [refRaw, retRaw, fillRaw] = await Promise.all([
    sharp(refParsed.buffer).resize(probeW, probeH, { fit: "fill" }).removeAlpha().raw().toBuffer(),
    sharp(retParsed.buffer).resize(probeW, retScaledH, { fit: "fill" }).removeAlpha().raw().toBuffer(),
    sharp(retParsed.buffer).resize(probeW, probeH, { fit: "fill" }).removeAlpha().raw().toBuffer(),
  ]);

  const pixelCount = probeW * probeH;
  const rowStride = probeW * 3;
  const fillTrimmedMad = computeTrimmedPixelMad(refRaw, fillRaw, pixelCount, 0);

  let bestY = 0;
  let bestTrimmedMad = Number.POSITIVE_INFINITY;
  for (let y = 0; y <= maxOffsetY; y += 1) {
    const score = computeTrimmedPixelMad(refRaw, retRaw, pixelCount, y * rowStride);
    if (score < bestTrimmedMad) {
      bestTrimmedMad = score;
      bestY = y;
    }
  }

  // Strict pixel-lock threshold: unrelated/redrawn scenes score >25; pixel-locked
  // padded or full-frame edits score ~2-11.
  // 2026-12-10: support both padded-crop lock (even when smooth indoor ceilings make
  // fillTrimmedMad within 1-2 MAD of bestTrimmedMad, e.g. suzunaan X3 max 7.58 vs 8.61)
  // AND genuine full-frame 16:9 stretched pixel-locked edits (fillTrimmedMad < bestTrimmedMad).
  const cropLocked =
    bestTrimmedMad <= 12.0 &&
    bestTrimmedMad <= fillTrimmedMad &&
    (bestTrimmedMad <= 9.5 || bestTrimmedMad + 1.5 < fillTrimmedMad);
  const fillLocked = !cropLocked && fillTrimmedMad <= 11.5 && fillTrimmedMad < bestTrimmedMad;
  if (!cropLocked && !fillLocked) {
    return null;
  }

  const retMeta = await sharp(retParsed.buffer).metadata();
  const preserveAlpha = retMeta.hasAlpha === true;

  if (fillLocked) {
    const resized = sharp(retParsed.buffer).resize(expected.width, expected.height, {
      fit: "fill",
      kernel: sharp.kernel.lanczos3,
    });
    const outBuf = preserveAlpha
      ? await resized.png().toBuffer()
      : await resized.jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toBuffer();
    return {
      dataUrl: `data:${preserveAlpha ? "image/png" : "image/jpeg"};base64,${outBuf.toString("base64")}`,
      mode: "fill",
      cropTop: 0,
      cropHeight: expected.height,
      returnedWidth: returned.width,
      returnedHeight: returned.height,
      trimmedMad: Number(fillTrimmedMad.toFixed(2)),
      fillTrimmedMad: Number(fillTrimmedMad.toFixed(2)),
    };
  }

  const cropTop =
    bestY === 0
      ? 0
      : bestY === maxOffsetY
        ? excessHeight
        : Math.max(0, Math.min(excessHeight, Math.round((bestY / maxOffsetY) * excessHeight)));

  const extracted = sharp(retParsed.buffer).extract({
    left: 0,
    top: cropTop,
    width: returned.width,
    height: cropHeight,
  });
  const croppedBuf = preserveAlpha
    ? await extracted.png().toBuffer()
    : await extracted.jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toBuffer();

  return {
    dataUrl: `data:${preserveAlpha ? "image/png" : "image/jpeg"};base64,${croppedBuf.toString("base64")}`,
    mode: "crop",
    cropTop,
    cropHeight,
    returnedWidth: returned.width,
    returnedHeight: returned.height,
    trimmedMad: Number(bestTrimmedMad.toFixed(2)),
    fillTrimmedMad: Number(fillTrimmedMad.toFixed(2)),
  };
}

/**
 * RULES G32/T12 (2026-12-09): Some providers (e.g. velonixo gpt-image-2.6-sunburst-max)
 * render genuine full-sphere 360°×180° equirectangular panoramas onto a 16:9 canvas
 * (3840x2160) even when 3840x1920 (2:1) is requested. For newly generated panoramas
 * (never for in-place single-scene edits, which must use pixel-locked crop recovery),
 * verify high-res 16:9 geometry and left-right wrap continuity, then resample cleanly
 * to the requested 2:1 equirectangular canvas.
 */
export async function recoverFullSphere16x9Panorama(params: {
  dataUrl: string;
  expectedSize: string;
}): Promise<{
  dataUrl: string;
  returnedWidth: number;
  returnedHeight: number;
  targetWidth: number;
  targetHeight: number;
  wrapEdgeMad: number;
} | null> {
  const expected = parseImageSize(params.expectedSize);
  if (!expected || expected.height <= 0) return null;
  const expectedAspect = expected.width / expected.height;
  if (Math.abs(expectedAspect - 2) > 0.12) return null;

  const returned = readDataUrlImageSize(params.dataUrl);
  if (!returned || returned.width < 1024 || returned.height < 576) return null;
  const returnedAspect = returned.width / returned.height;
  // Only recover genuine ~16:9 canvases (e.g. 3840x2160 = 1.778); still reject square/portrait/4:3 outputs.
  if (returnedAspect < 1.65 || returnedAspect >= 1.88) return null;

  const parsed = dataUrlToBuffer(params.dataUrl);
  if (!parsed) return null;

  const probeW = 512;
  const probeH = 288;
  const raw = await sharp(parsed.buffer)
    .resize(probeW, probeH, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer();

  const yStart = Math.floor(probeH * 0.12);
  const yEnd = Math.floor(probeH * 0.88);
  let wrapSum = 0;
  let wrapCount = 0;
  for (let y = yStart; y < yEnd; y += 1) {
    const leftIdx = y * probeW * 3;
    const rightIdx = (y * probeW + (probeW - 1)) * 3;
    for (let c = 0; c < 3; c += 1) {
      wrapSum += Math.abs(raw[leftIdx + c] - raw[rightIdx + c]);
      wrapCount += 1;
    }
  }
  const wrapEdgeMad = wrapSum / Math.max(1, wrapCount);
  // Real 360° wraps measure ~8–18; reject obvious split-wall non-panoramas.
  if (wrapEdgeMad > 32) return null;

  const normalized = await normalizePngDataUrlSize(params.dataUrl, expected);
  if (!normalized) return null;

  return {
    dataUrl: normalized,
    returnedWidth: returned.width,
    returnedHeight: returned.height,
    targetWidth: expected.width,
    targetHeight: expected.height,
    wrapEdgeMad: Number(wrapEdgeMad.toFixed(2)),
  };
}

export async function assertUsablePanoramaImage(
  dataUrl: string,
  expectedSize: string,
  responseData: any,
  label: string,
) {
  const expected = parseImageSize(expectedSize);
  const returned = readDataUrlImageSize(dataUrl);
  const reasons = getSuspiciousPanoramaResponseReasons({
    expectedSize: expected,
    returnedSize: returned,
    outputTokens: responseData?.usage?.output_tokens,
  });

  if (reasons.length > 0) {
    throw new Error(
      `${label} returned a suspicious panorama: ${reasons.join("; ")}`,
    );
  }
}

export async function normalizePngDataUrlSize(
  dataUrl: string,
  targetSize: { width: number; height: number },
) {
  const parsed = dataUrlToBuffer(dataUrl);
  if (!parsed) return null;
  try {
    const source = sharp(parsed.buffer);
    const metadata = await source.metadata();
    const preserveAlpha = metadata.hasAlpha === true;
    const output = source.resize(targetSize.width, targetSize.height, {
      fit: "fill",
      kernel: sharp.kernel.lanczos3,
    });
    const buffer = preserveAlpha
      ? await output.png().toBuffer()
      : await output
          .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
          .toBuffer();
    return `data:${preserveAlpha ? "image/png" : "image/jpeg"};base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function inspectImageAlphaDataUrl(dataUrl: string) {
  const parsed = dataUrlToBuffer(dataUrl);
  if (!parsed) return null;
  try {
    const metadata = await sharp(parsed.buffer).metadata();
    const decoded = await sharp(parsed.buffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let transparentPixels = 0;
    let translucentPixels = 0;
    let opaquePixels = 0;
    let minAlpha = 255;
    let maxAlpha = 0;
    for (let offset = 3; offset < decoded.data.length; offset += 4) {
      const alpha = decoded.data[offset];
      minAlpha = Math.min(minAlpha, alpha);
      maxAlpha = Math.max(maxAlpha, alpha);
      if (alpha <= 8) transparentPixels += 1;
      else if (alpha >= 247) opaquePixels += 1;
      else translucentPixels += 1;
    }
    const totalPixels = transparentPixels + translucentPixels + opaquePixels;
    const transparentPercent =
      totalPixels > 0 ? (transparentPixels / totalPixels) * 100 : 0;
    const opaquePercent =
      totalPixels > 0 ? (opaquePixels / totalPixels) * 100 : 0;
    return {
      format: metadata.format || "",
      width: metadata.width || decoded.info.width,
      height: metadata.height || decoded.info.height,
      hasAlpha: metadata.hasAlpha === true,
      minAlpha,
      maxAlpha,
      transparentPixels,
      translucentPixels,
      opaquePixels,
      transparentPercent: Number(transparentPercent.toFixed(4)),
      opaquePercent: Number(opaquePercent.toFixed(4)),
      meaningful:
        metadata.hasAlpha === true &&
        minAlpha <= 8 &&
        maxAlpha >= 247 &&
        transparentPercent >= 0.5 &&
        opaquePercent >= 0.5,
    };
  } catch {
    return null;
  }
}

export async function ensurePngDataUrl(dataUrl: string) {
  const parsed = dataUrlToBuffer(dataUrl);
  if (!parsed) return dataUrl;
  const buffer = await sharp(parsed.buffer).png().toBuffer();
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

export async function persistJpegBuffer(buffer: Buffer, prefix = "image") {
  const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 16);
  const safePrefix =
    prefix.replace(/[^a-z0-9_-]/gi, "_").slice(0, 32) || "image";
  const filename = `${safePrefix}_${Date.now()}_${hash}.jpg`;
  await fs.mkdir(GENERATED_IMAGE_DIR, { recursive: true });
  await fs.writeFile(path.join(GENERATED_IMAGE_DIR, filename), buffer);
  return `${GENERATED_IMAGE_ROUTE}/${filename}`;
}

export async function candidateToDataUrl(
  candidate: { url?: string; b64?: string },
  providerBaseUrl?: string,
) {
  if (candidate.b64) return getBase64DataUrl(candidate.b64);
  if (!candidate.url)
    throw new Error("Image response did not include url or base64 data.");
  if (candidate.url.startsWith("data:image/")) return candidate.url;

  try {
    return getBufferDataUrl(
      await downloadImageCandidate(candidate.url, {
        referer: providerBaseUrl,
      }),
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`image candidate download failed: ${reason}`);
  }
}
