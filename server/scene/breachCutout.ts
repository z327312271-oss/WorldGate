// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import { createHash } from "crypto";
import fs from "fs/promises";
import { deflateSync } from "zlib";
import path from "path";
import sharp from "sharp";
import { rescuePortraitInk } from "./portraitInk";
import { normalizePortraitBackgroundColorHex } from "../../shared/portraitBackgroundColor";

export const GENERATED_IMAGE_ROUTE = "/generated-images";

export const GENERATED_IMAGE_DIR = path.join(
  process.cwd(),
  "output",
  "generated-images",
);

export function createPngCrcTable() {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
}

export const pngCrcTable = createPngCrcTable();

export function pngCrc32(buffers: Buffer[]) {
  let crc = 0xffffffff;
  for (const buffer of buffers) {
    for (const byte of buffer) {
      crc = pngCrcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createPngChunk(type: string, data: Buffer) {
  const typeBuffer = Buffer.from(type, "ascii");
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  typeBuffer.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(pngCrc32([typeBuffer, data]), 8 + data.length);
  return chunk;
}

export async function decodeImageToRgba(buffer: Buffer) {
  try {
    const { data, info } = await sharp(buffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (!info.width || !info.height || info.channels !== 4) return null;
    return { width: info.width, height: info.height, rgba: Buffer.from(data) };
  } catch {
    return null;
  }
}

export function encodeRgbaPng(width: number, height: number, rgba: Buffer) {
  const scanlineLength = width * 4;
  const raw = Buffer.alloc((scanlineLength + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (scanlineLength + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * scanlineLength, (y + 1) * scanlineLength);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    createPngChunk("IHDR", ihdr),
    createPngChunk("IDAT", deflateSync(raw, { level: 6 })),
    createPngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export function dataUrlToBuffer(dataUrl: string) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], buffer: Buffer.from(match[2], "base64") };
}

export function pngBufferToDataUrl(buffer: Buffer) {
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

export type RgbaImage = { width: number; height: number; rgba: Buffer };

export type BreachCutoutCluster = {
  r: number;
  g: number;
  b: number;
  luma: number;
  chroma: number;
  threshold: number;
  count: number;
};

export type BreachKeyColor = {
  hex: string;
  r: number;
  g: number;
  b: number;
  label: string;
  promptName: string;
  riskTerms: string[];
  selection?: Record<string, unknown>;
};

export const breachCutoutMethod =
  "edge_background_floodfill_v21_near_background_key_fringe";

export const breachCutoutComponentLocalMethod =
  "edge_background_floodfill_v25_source_ink_guard";

export const breachDefaultKeyColor = "#00E5FF";

export const breachKeyColors: BreachKeyColor[] = [
  {
    hex: "#00FF66",
    r: 0,
    g: 255,
    b: 102,
    label: "green",
    promptName: "flat #00FF66 bright green",
    riskTerms: [
      "绿色",
      "绿",
      "翠",
      "草",
      "叶",
      "森林",
      "植物",
      "苔",
      "藤",
      "green",
      "grass",
      "leaf",
      "plant",
      "moss",
      "jade",
      "emerald",
    ],
  },
  {
    hex: "#FF2BD6",
    r: 255,
    g: 43,
    b: 214,
    label: "magenta",
    promptName: "flat #FF2BD6 bright magenta",
    riskTerms: [
      "洋红",
      "玫红",
      "粉",
      "紫",
      "红",
      "赤",
      "朱",
      "绯",
      "桃",
      "樱",
      "魔法光",
      "pink",
      "magenta",
      "purple",
      "violet",
      "rose",
      "red",
      "scarlet",
      "crimson",
    ],
  },
  {
    hex: "#1E66FF",
    r: 30,
    g: 102,
    b: 255,
    label: "blue",
    promptName: "flat #1E66FF saturated blue",
    riskTerms: [
      "蓝",
      "青",
      "紫",
      "海",
      "水",
      "冰",
      "天空",
      "霜",
      "blue",
      "cyan",
      "aqua",
      "purple",
      "violet",
      "water",
      "ice",
      "sky",
    ],
  },
  {
    hex: "#FF8A00",
    r: 255,
    g: 138,
    b: 0,
    label: "orange",
    promptName: "flat #FF8A00 saturated orange",
    riskTerms: [
      "橙",
      "黄",
      "金",
      "火",
      "太阳",
      "琥珀",
      "红",
      "赤",
      "朱",
      "绯",
      "胭脂",
      "红白",
      "木",
      "棕",
      "褐",
      "orange",
      "yellow",
      "gold",
      "fire",
      "amber",
      "red",
      "scarlet",
      "crimson",
      "vermillion",
      "ruby",
      "wood",
      "brown",
    ],
  },
  {
    hex: "#00E5FF",
    r: 0,
    g: 229,
    b: 255,
    label: "cyan",
    promptName: "flat #00E5FF bright cyan",
    riskTerms: [
      "青",
      "蓝",
      "绿",
      "碧",
      "湖",
      "海",
      "水",
      "冰",
      "天空",
      "cyan",
      "aqua",
      "teal",
      "blue",
      "green",
      "water",
      "ice",
      "sky",
    ],
  },
  {
    hex: "#7A35FF",
    r: 122,
    g: 53,
    b: 255,
    label: "violet",
    promptName: "flat #7A35FF saturated violet",
    riskTerms: [
      "紫",
      "蓝",
      "洋红",
      "粉",
      "魔法光",
      "violet",
      "purple",
      "blue",
      "magenta",
      "pink",
    ],
  },
  {
    hex: "#D7FF00",
    r: 215,
    g: 255,
    b: 0,
    label: "lime",
    promptName: "flat #D7FF00 bright lime",
    riskTerms: [
      "黄",
      "金",
      "绿",
      "草",
      "叶",
      "荧光",
      "lime",
      "yellow",
      "gold",
      "green",
      "grass",
      "leaf",
      "neon",
    ],
  },
];

export function normalizeBreachKeyText(parts: unknown[]) {
  return parts
    .map((part) => {
      if (!part) return "";
      if (typeof part === "string") return part;
      try {
        return JSON.stringify(part);
      } catch {
        return String(part);
      }
    })
    .join(" ")
    .toLowerCase();
}

export function breachKeyColorRiskScore(color: BreachKeyColor, text: string) {
  return color.riskTerms.reduce(
    (total, term) => total + (text.includes(term.toLowerCase()) ? 1 : 0),
    0,
  );
}

export function selectBreachKeyColor(
  parts: unknown[],
  fallbackHex = breachDefaultKeyColor,
  excludeHex = "",
) {
  const text = normalizeBreachKeyText(parts);
  const excluded = String(excludeHex || "").toLowerCase();
  const candidates = breachKeyColors.filter(
    (color) => color.hex.toLowerCase() !== excluded,
  );
  const fallback = breachKeyColors.find(
    (color) =>
      color.hex.toLowerCase() === String(fallbackHex || "").toLowerCase(),
  );
  const score = (color: BreachKeyColor) => breachKeyColorRiskScore(color, text);
  const lowestScore = Math.min(...candidates.map(score));
  const lowest = candidates.filter((color) => score(color) === lowestScore);
  let hash = 0;
  for (let index = 0; index < text.length; index += 1)
    hash = (hash * 31 + text.charCodeAt(index)) | 0;
  const selected =
    (fallback && lowest.some((color) => color.hex === fallback.hex)
      ? fallback
      : undefined) ||
    lowest[Math.abs(hash) % Math.max(1, lowest.length)] ||
    candidates[0] ||
    breachKeyColors[0];
  return {
    ...selected,
    selection: {
      strategy: "deterministic_multicolor_palette",
      reason:
        "Choose one low-collision key color from the existing palette and keep it stable for this character pipeline.",
      riskScore: score(selected),
      fallbackHex,
      excludeHex,
    },
  };
}

export function parseBreachKeyColorHex(hex: unknown): BreachKeyColor | null {
  const normalized = normalizePortraitBackgroundColorHex(hex);
  if (!normalized) return null;
  const found = breachKeyColors.find((color) => color.hex === normalized);
  if (found) return found;
  const value = Number.parseInt(normalized.slice(1), 16);
  return {
    hex: normalized,
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
    label: "inherited",
    promptName: `flat ${normalized} solid background`,
    riskTerms: [],
  };
}

export function getBreachKeyColorByHex(hex: unknown, fallbackParts: unknown[] = []) {
  const found = parseBreachKeyColorHex(hex);
  if (found) {
    const riskScore = breachKeyColorRiskScore(
      found,
      normalizeBreachKeyText(fallbackParts),
    );
    return {
      ...found,
      selection: {
        strategy: "pipeline_locked_hex",
        requestedHex: found.hex,
        riskScore,
      },
    };
  }
  return selectBreachKeyColor(fallbackParts);
}

export type BreachKeyColorCollision = {
  foregroundPixels: number;
  strictPixels: number;
  aggressivePixels: number;
  strictRatio: number;
  aggressiveRatio: number;
};

export function measureBreachKeyColorCollision(
  decoded: RgbaImage,
  background: Uint8Array,
  color: BreachKeyColor,
): BreachKeyColorCollision {
  const strictThresholdSquared = 60 * 60;
  const aggressiveThresholdSquared = 140 * 140;
  let foregroundPixels = 0;
  let strictPixels = 0;
  let aggressivePixels = 0;
  for (let pixel = 0; pixel < decoded.width * decoded.height; pixel += 1) {
    if (background[pixel]) continue;
    const index = pixel * 4;
    if (decoded.rgba[index + 3] < 20) continue;
    foregroundPixels += 1;
    const dr = decoded.rgba[index] - color.r;
    const dg = decoded.rgba[index + 1] - color.g;
    const db = decoded.rgba[index + 2] - color.b;
    const distanceSquared = dr * dr + dg * dg + db * db;
    if (distanceSquared <= strictThresholdSquared) strictPixels += 1;
    if (distanceSquared <= aggressiveThresholdSquared) aggressivePixels += 1;
  }
  return {
    foregroundPixels,
    strictPixels,
    aggressivePixels,
    strictRatio: Number(
      (strictPixels / Math.max(1, foregroundPixels)).toFixed(6),
    ),
    aggressiveRatio: Number(
      (aggressivePixels / Math.max(1, foregroundPixels)).toFixed(6),
    ),
  };
}

export async function selectBreachKeyColorForPortraitSource(
  parts: unknown[],
  imageDataUrl: string,
  expectedSourceBackgroundColor = "",
  options: {
    requestedHex?: string;
    fallbackHex?: string;
    excludeHex?: string;
  } = {},
) {
  const text = normalizeBreachKeyText(parts);
  const requestedHex = normalizePortraitBackgroundColorHex(
    options.requestedHex,
  );
  const excludedHex = String(options.excludeHex || "")
    .trim()
    .toLowerCase();
  const requested = parseBreachKeyColorHex(requestedHex);
  const candidates = requested
    ? [requested]
    : breachKeyColors.filter(
        (color) => color.hex.toLowerCase() !== excludedHex,
      );
  const parsed = dataUrlToBuffer(imageDataUrl);
  const decoded = parsed ? await decodeImageToRgba(parsed.buffer) : null;
  if (!decoded || !candidates.length) {
    return requested
      ? getBreachKeyColorByHex(requested.hex, parts)
      : selectBreachKeyColor(
          parts,
          options.fallbackHex || breachDefaultKeyColor,
          options.excludeHex || "",
        );
  }
  const borderSampling = collectBreachBorderSamples(decoded);
  const selectedSamples = selectBreachBackgroundSamples(
    borderSampling.samples,
    expectedSourceBackgroundColor,
  );
  const clusters = buildBreachBackgroundClusters(selectedSamples.samples);
  if (!clusters.length) {
    return requested
      ? getBreachKeyColorByHex(requested.hex, parts)
      : selectBreachKeyColor(
          parts,
          options.fallbackHex || breachDefaultKeyColor,
          options.excludeHex || "",
        );
  }
  const background = floodBreachBackground(decoded, clusters);
  const measured = candidates.map((color) => {
    const collision = measureBreachKeyColorCollision(
      decoded,
      background,
      color,
    );
    const textRisk = breachKeyColorRiskScore(color, text);
    const weightedCollision =
      collision.strictPixels * 12 +
      collision.aggressivePixels +
      textRisk * Math.max(100, Math.round(collision.foregroundPixels * 0.001));
    return { color, collision, textRisk, weightedCollision };
  });
  measured.sort(
    (a, b) =>
      a.weightedCollision - b.weightedCollision ||
      a.collision.strictPixels - b.collision.strictPixels ||
      a.collision.aggressivePixels - b.collision.aggressivePixels ||
      a.color.hex.localeCompare(b.color.hex),
  );
  const fallbackHex = String(
    options.fallbackHex || breachDefaultKeyColor,
  ).toLowerCase();
  const lowestScore = measured[0]?.weightedCollision;
  const tied = measured.filter(
    (item) => item.weightedCollision === lowestScore,
  );
  const selected =
    tied.find((item) => item.color.hex.toLowerCase() === fallbackHex) ||
    measured[0];
  if (!selected) return selectBreachKeyColor(parts);
  const safeForAggressiveCleanup =
    selected.collision.strictPixels <= 8 &&
    selected.collision.aggressiveRatio <= 0.0005;
  return {
    ...selected.color,
    selection: {
      strategy: requested
        ? "pipeline_locked_hex_with_source_pixel_guard"
        : "source_pixel_collision_guarded_palette",
      reason:
        "Choose a stable key color after checking the real portrait foreground pixels, not only the character text.",
      requestedHex: requested?.hex,
      fallbackHex: options.fallbackHex || breachDefaultKeyColor,
      excludeHex: options.excludeHex || "",
      riskScore: selected.textRisk,
      sourcePixelCollision: selected.collision,
      safeForAggressiveCleanup,
    },
  };
}

export function colorStats(r: number, g: number, b: number) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return {
    luma: 0.299 * r + 0.587 * g + 0.114 * b,
    chroma: max - min,
  };
}

export function breachColorDistance(
  r: number,
  g: number,
  b: number,
  cluster: Pick<BreachCutoutCluster, "r" | "g" | "b" | "luma" | "chroma">,
) {
  const dr = r - cluster.r;
  const dg = g - cluster.g;
  const db = b - cluster.b;
  const stats = colorStats(r, g, b);
  const rgb = Math.sqrt((dr * dr + dg * dg + db * db) / 3);
  return (
    rgb +
    Math.abs(stats.luma - cluster.luma) * 0.12 +
    Math.abs(stats.chroma - cluster.chroma) * 0.18
  );
}

export function percentile(values: number[], ratio: number) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(
    0,
    Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio)),
  );
  return sorted[index];
}

export function collectBreachBorderSamples(decoded: RgbaImage) {
  const samples: Array<{ r: number; g: number; b: number }> = [];
  const step = Math.max(
    1,
    Math.round(Math.min(decoded.width, decoded.height) / 260),
  );
  const borderBandPx = Math.max(
    1,
    Math.min(4, Math.round(Math.min(decoded.width, decoded.height) / 900)),
  );
  const pushPixel = (x: number, y: number) => {
    const index = (y * decoded.width + x) * 4;
    if (decoded.rgba[index + 3] < 20) return;
    samples.push({
      r: decoded.rgba[index],
      g: decoded.rgba[index + 1],
      b: decoded.rgba[index + 2],
    });
  };

  for (let offset = 0; offset < borderBandPx; offset += 1) {
    for (let x = 0; x < decoded.width; x += step) {
      pushPixel(x, offset);
      pushPixel(x, decoded.height - 1 - offset);
    }
    for (let y = 0; y < decoded.height; y += step) {
      pushPixel(offset, y);
      pushPixel(decoded.width - 1 - offset, y);
    }
  }
  return { samples, borderBandPx, step };
}

export function parseBreachHexColor(value: unknown) {
  const match = String(value || "")
    .trim()
    .match(/^#?([0-9a-f]{6})$/i);
  if (!match) return null;
  const hex = match[1];
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  };
}

export function selectBreachBackgroundSamples(
  samples: Array<{ r: number; g: number; b: number }>,
  expectedBackgroundColor: unknown,
) {
  const expected = parseBreachHexColor(expectedBackgroundColor);
  if (!expected || !samples.length) {
    return {
      samples,
      expected,
      matchedSampleCount: 0,
      usedExpectedColor: false,
    };
  }
  const expectedStats = colorStats(expected.r, expected.g, expected.b);
  const expectedCluster = {
    ...expected,
    ...expectedStats,
    threshold: 92,
    count: samples.length,
  };
  const matched = samples.filter(
    (sample) =>
      breachColorDistance(sample.r, sample.g, sample.b, expectedCluster) <= 92,
  );
  const enoughMatches =
    matched.length >= Math.max(24, Math.ceil(samples.length * 0.12));
  return {
    samples: enoughMatches ? matched : samples,
    expected,
    matchedSampleCount: matched.length,
    usedExpectedColor: enoughMatches,
  };
}

export function buildBreachBackgroundClusters(
  samples: Array<{ r: number; g: number; b: number }>,
) {
  if (!samples.length) return [];
  const bins = new Map<
    string,
    { r: number; g: number; b: number; count: number }
  >();
  for (const sample of samples) {
    const key = `${sample.r >> 4},${sample.g >> 4},${sample.b >> 4}`;
    const current = bins.get(key) || { r: 0, g: 0, b: 0, count: 0 };
    current.r += sample.r;
    current.g += sample.g;
    current.b += sample.b;
    current.count += 1;
    bins.set(key, current);
  }

  const initialCenters = [...bins.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((bin) => ({
      r: bin.r / bin.count,
      g: bin.g / bin.count,
      b: bin.b / bin.count,
      count: bin.count,
    }));
  const centers = initialCenters.length
    ? initialCenters
    : [{ r: samples[0].r, g: samples[0].g, b: samples[0].b, count: 1 }];

  for (let iteration = 0; iteration < 5; iteration += 1) {
    const accum = centers.map(() => ({ r: 0, g: 0, b: 0, count: 0 }));
    for (const sample of samples) {
      let bestIndex = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let index = 0; index < centers.length; index += 1) {
        const stats = colorStats(
          centers[index].r,
          centers[index].g,
          centers[index].b,
        );
        const distance = breachColorDistance(sample.r, sample.g, sample.b, {
          ...centers[index],
          luma: stats.luma,
          chroma: stats.chroma,
        });
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      }
      accum[bestIndex].r += sample.r;
      accum[bestIndex].g += sample.g;
      accum[bestIndex].b += sample.b;
      accum[bestIndex].count += 1;
    }
    for (let index = 0; index < centers.length; index += 1) {
      if (!accum[index].count) continue;
      centers[index] = {
        r: accum[index].r / accum[index].count,
        g: accum[index].g / accum[index].count,
        b: accum[index].b / accum[index].count,
        count: accum[index].count,
      };
    }
  }

  return centers
    .filter((center) => center.count > 0)
    .map((center) => {
      const stats = colorStats(center.r, center.g, center.b);
      const distances = samples.map((sample) =>
        breachColorDistance(sample.r, sample.g, sample.b, {
          r: center.r,
          g: center.g,
          b: center.b,
          luma: stats.luma,
          chroma: stats.chroma,
        }),
      );
      const threshold = Math.max(
        26,
        Math.min(88, percentile(distances, 0.72) + 22),
      );
      return {
        r: center.r,
        g: center.g,
        b: center.b,
        luma: stats.luma,
        chroma: stats.chroma,
        threshold,
        count: center.count,
      };
    })
    .sort((a, b) => b.count - a.count);
}

export function isBreachBackgroundPixel(
  decoded: RgbaImage,
  pixelIndex: number,
  clusters: BreachCutoutCluster[],
) {
  if (decoded.rgba[pixelIndex + 3] < 20) return true;
  const r = decoded.rgba[pixelIndex];
  const g = decoded.rgba[pixelIndex + 1];
  const b = decoded.rgba[pixelIndex + 2];
  return clusters.some(
    (cluster) => breachColorDistance(r, g, b, cluster) <= cluster.threshold,
  );
}

export function buildRelaxedBreachBackgroundClusters(clusters: BreachCutoutCluster[]) {
  return clusters.map((cluster) => {
    const neutralBackground = cluster.chroma < 36;
    const relaxedThreshold = neutralBackground ? 136 : 112;
    return {
      ...cluster,
      threshold: Math.max(cluster.threshold, relaxedThreshold),
    };
  });
}

export function extractCharacterDesignResearchKeyColor(value: unknown) {
  const label = String(value || "")
    .match(
      /KEY_COLOR\s*[:：]\s*(green|magenta|blue|orange|cyan|violet|lime)\b/i,
    )?.[1]
    ?.toLowerCase();
  return breachKeyColors.find((color) => color.label === label)?.label || "";
}

export function selectCharacterDesignResearchKeyColor(
  label: unknown,
  fallbackParts: unknown[] = [],
) {
  const selected = breachKeyColors.find(
    (color) =>
      color.label ===
      String(label || "")
        .trim()
        .toLowerCase(),
  );
  if (!selected) return null;
  const collisionSafe = selectBreachKeyColor(fallbackParts, selected.hex);
  return {
    ...collisionSafe,
    selection: {
      ...collisionSafe.selection,
      strategy:
        collisionSafe.hex === selected.hex
          ? "web_research_choice_with_text_collision_guard"
          : "web_research_choice_rejected_by_text_collision_guard",
      requestedHex: selected.hex,
      reason:
        collisionSafe.hex === selected.hex
          ? "Use the web-research choice because it does not collide with the known character colors."
          : "Replace the web-research choice because it collides with the known character colors.",
    },
  };
}

export function buildConservativeBreachBackgroundClusters(
  clusters: BreachCutoutCluster[],
) {
  const primary = clusters[0];
  if (!primary) return [];
  return clusters
    .filter(
      (cluster, index) =>
        index === 0 ||
        breachColorDistance(cluster.r, cluster.g, cluster.b, primary) <= 64,
    )
    .map((cluster) => ({
      ...cluster,
      threshold: Math.max(
        24,
        Math.min(cluster.threshold, cluster.chroma < 36 ? 40 : 52),
      ),
    }));
}

export function floodBreachBackground(
  decoded: RgbaImage,
  clusters: BreachCutoutCluster[],
) {
  const total = decoded.width * decoded.height;
  const background = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const enqueue = (pixel: number) => {
    if (background[pixel]) return;
    const index = pixel * 4;
    if (!isBreachBackgroundPixel(decoded, index, clusters)) return;
    background[pixel] = 1;
    queue[tail++] = pixel;
  };

  for (let x = 0; x < decoded.width; x += 1) {
    enqueue(x);
    enqueue((decoded.height - 1) * decoded.width + x);
  }
  for (let y = 0; y < decoded.height; y += 1) {
    enqueue(y * decoded.width);
    enqueue(y * decoded.width + decoded.width - 1);
  }

  while (head < tail) {
    const pixel = queue[head++];
    const x = pixel % decoded.width;
    const y = Math.floor(pixel / decoded.width);
    if (x > 0) enqueue(pixel - 1);
    if (x + 1 < decoded.width) enqueue(pixel + 1);
    if (y > 0) enqueue(pixel - decoded.width);
    if (y + 1 < decoded.height) enqueue(pixel + decoded.width);
  }
  return background;
}

export function cleanupBreachSubjectMask(
  background: Uint8Array,
  width: number,
  height: number,
) {
  const total = width * height;
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  const components: Array<{ pixels: number[]; area: number }> = [];
  for (let start = 0; start < total; start += 1) {
    if (background[start] || seen[start]) continue;
    let head = 0;
    let tail = 0;
    const pixels: number[] = [];
    seen[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const pixel = queue[head++];
      pixels.push(pixel);
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      const tryPixel = (next: number) => {
        if (next < 0 || next >= total || background[next] || seen[next]) return;
        seen[next] = 1;
        queue[tail++] = next;
      };
      if (x > 0) tryPixel(pixel - 1);
      if (x + 1 < width) tryPixel(pixel + 1);
      if (y > 0) tryPixel(pixel - width);
      if (y + 1 < height) tryPixel(pixel + width);
    }
    components.push({ pixels, area: pixels.length });
  }

  if (!components.length) return { keptArea: 0, removedArea: 0, components: 0 };
  components.sort((a, b) => b.area - a.area);
  const minArea = Math.max(48, Math.round(total * 0.00028));
  let keptArea = 0;
  let removedArea = 0;
  components.forEach((component, index) => {
    const keep = index < 6 && (index === 0 || component.area >= minArea);
    if (keep) {
      keptArea += component.area;
      return;
    }
    removedArea += component.area;
    for (const pixel of component.pixels) {
      background[pixel] = 1;
    }
  });
  return { keptArea, removedArea, components: components.length };
}

export function isBreachInternalKeyHolePixel(
  decoded: RgbaImage,
  pixelIndex: number,
  backgroundColor: { r: number; g: number; b: number },
  threshold: number,
) {
  const alpha = decoded.rgba[pixelIndex + 3];
  if (alpha < 20) return true;
  const r = decoded.rgba[pixelIndex];
  const g = decoded.rgba[pixelIndex + 1];
  const b = decoded.rgba[pixelIndex + 2];
  const dr = r - backgroundColor.r;
  const dg = g - backgroundColor.g;
  const db = b - backgroundColor.b;
  return Math.sqrt(dr * dr + dg * dg + db * db) <= threshold;
}

export function cleanupBreachInternalKeyHoles(
  decoded: RgbaImage,
  background: Uint8Array,
  clusters: BreachCutoutCluster[],
  options: {
    allowLargeHighConfidenceComponents?: boolean;
    foregroundKeyCollisionRatio?: number;
  } = {},
) {
  const total = decoded.width * decoded.height;
  const backgroundColor = clusters[0]
    ? { r: clusters[0].r, g: clusters[0].g, b: clusters[0].b }
    : { r: 255, g: 43, b: 214 };
  const internalThreshold = 60;
  const strictThreshold = 36;
  const growthThreshold = 112;
  const foregroundKeyCollisionRatio = Math.max(
    0,
    Math.min(1, Number(options.foregroundKeyCollisionRatio || 0)),
  );
  const highForegroundCollision = foregroundKeyCollisionRatio >= 0.1;
  const veryHighForegroundCollision = foregroundKeyCollisionRatio >= 0.5;
  const componentStrictMatchRatio = veryHighForegroundCollision ? 0.75 : 0.1;
  const growthRadiusPx = highForegroundCollision
    ? Math.max(
        1,
        Math.min(4, Math.round(Math.min(decoded.width, decoded.height) / 320)),
      )
    : 0;
  const maxComponentArea = Math.max(96, Math.round(total * 0.045));
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  const componentPixels = new Int32Array(total);
  let componentsRemoved = 0;
  let pixelsRemoved = 0;
  let componentsKept = 0;
  let largeComponentsRemoved = 0;
  let largePixelsRemoved = 0;
  let grownPixelsRemoved = 0;
  let growthAbortedComponents = 0;
  const growthSeen = new Uint8Array(total);
  const growthDepth = new Uint8Array(total);

  for (let start = 0; start < total; start += 1) {
    if (background[start] || seen[start]) continue;
    if (
      !isBreachInternalKeyHolePixel(
        decoded,
        start * 4,
        backgroundColor,
        internalThreshold,
      )
    )
      continue;

    let head = 0;
    let tail = 0;
    let componentLength = 0;
    let strictMatchPixels = 0;
    let touchesEdge = false;
    seen[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const pixel = queue[head++];
      componentPixels[componentLength++] = pixel;
      if (
        isBreachInternalKeyHolePixel(
          decoded,
          pixel * 4,
          backgroundColor,
          strictThreshold,
        )
      ) {
        strictMatchPixels += 1;
      }
      const x = pixel % decoded.width;
      const y = Math.floor(pixel / decoded.width);
      if (
        x === 0 ||
        y === 0 ||
        x === decoded.width - 1 ||
        y === decoded.height - 1
      ) {
        touchesEdge = true;
      }
      const tryPixel = (next: number) => {
        if (next < 0 || next >= total || background[next] || seen[next]) return;
        if (
          !isBreachInternalKeyHolePixel(
            decoded,
            next * 4,
            backgroundColor,
            internalThreshold,
          )
        )
          return;
        seen[next] = 1;
        queue[tail++] = next;
      };
      if (x > 0) tryPixel(pixel - 1);
      if (x + 1 < decoded.width) tryPixel(pixel + 1);
      if (y > 0) tryPixel(pixel - decoded.width);
      if (y + 1 < decoded.height) tryPixel(pixel + decoded.width);
    }

    const strictMatchRatio = strictMatchPixels / Math.max(1, componentLength);
    const isHighConfidenceComponent =
      strictMatchRatio >= componentStrictMatchRatio;
    const isLargeHighConfidenceComponent =
      Boolean(options.allowLargeHighConfidenceComponents) &&
      componentLength > maxComponentArea &&
      strictMatchRatio >= 0.9;
    if (
      !touchesEdge &&
      isHighConfidenceComponent &&
      (componentLength <= maxComponentArea || isLargeHighConfidenceComponent)
    ) {
      let removedLength = componentLength;
      if (growthThreshold > internalThreshold) {
        let growthHead = 0;
        let growthTail = 0;
        for (let index = 0; index < componentLength; index += 1) {
          const pixel = componentPixels[index];
          growthSeen[pixel] = 1;
          growthDepth[pixel] = 0;
          queue[growthTail++] = pixel;
        }
        while (growthHead < growthTail) {
          const pixel = queue[growthHead++];
          const depth = growthDepth[pixel];
          if (growthRadiusPx > 0 && depth >= growthRadiusPx) continue;
          const x = pixel % decoded.width;
          const y = Math.floor(pixel / decoded.width);
          const tryGrow = (next: number) => {
            if (
              next < 0 ||
              next >= total ||
              background[next] ||
              growthSeen[next]
            )
              return;
            if (
              !isBreachInternalKeyHolePixel(
                decoded,
                next * 4,
                backgroundColor,
                growthThreshold,
              )
            )
              return;
            growthSeen[next] = 1;
            growthDepth[next] = depth + 1;
            queue[growthTail++] = next;
          };
          if (x > 0) tryGrow(pixel - 1);
          if (x + 1 < decoded.width) tryGrow(pixel + 1);
          if (y > 0) tryGrow(pixel - decoded.width);
          if (y + 1 < decoded.height) tryGrow(pixel + decoded.width);
        }
        const growthTooLarge =
          growthTail > maxComponentArea && !isLargeHighConfidenceComponent;
        if (growthTooLarge) {
          for (let index = 0; index < growthTail; index += 1) {
            growthSeen[queue[index]] = 0;
          }
          growthAbortedComponents += 1;
          componentsKept += 1;
          continue;
        }
        for (let index = componentLength; index < growthTail; index += 1) {
          background[queue[index]] = 1;
        }
        const grown = Math.max(0, growthTail - componentLength);
        grownPixelsRemoved += grown;
        removedLength += grown;
        for (let index = 0; index < growthTail; index += 1) {
          growthSeen[queue[index]] = 0;
          growthDepth[queue[index]] = 0;
        }
      }
      componentsRemoved += 1;
      pixelsRemoved += removedLength;
      if (isLargeHighConfidenceComponent) {
        largeComponentsRemoved += 1;
        largePixelsRemoved += removedLength;
      }
      for (let index = 0; index < componentLength; index += 1) {
        background[componentPixels[index]] = 1;
      }
    } else {
      componentsKept += 1;
    }
  }

  return {
    mode: "strict_seed_connected_growth",
    threshold: Number(internalThreshold.toFixed(2)),
    strictThreshold: Number(strictThreshold.toFixed(2)),
    growthThreshold: Number(growthThreshold.toFixed(2)),
    growthRadiusPx,
    highForegroundCollision,
    veryHighForegroundCollision,
    globalThreshold: 0,
    globalCleanupDisabled: true,
    maxComponentArea,
    allowLargeHighConfidenceComponents: Boolean(
      options.allowLargeHighConfidenceComponents,
    ),
    componentStrictMatchRatio,
    largeComponentStrictMatchRatio: 0.9,
    componentsRemoved,
    pixelsRemoved,
    componentsKept,
    largeComponentsRemoved,
    largePixelsRemoved,
    grownPixelsRemoved,
    globalPixelsRemoved: 0,
    growthAbortedComponents,
    backgroundColor: {
      r: Math.round(backgroundColor.r),
      g: Math.round(backgroundColor.g),
      b: Math.round(backgroundColor.b),
    },
    preserveForegroundRgb: true,
    rgbMutation: "none",
  };
}

export function cleanupBreachConnectedKeyColorBlends(
  decoded: RgbaImage,
  background: Uint8Array,
  clusters: BreachCutoutCluster[],
  options: {
    allowEnclosedSmallComponents?: boolean;
    foregroundKeyCollisionRatio?: number;
    componentLocalConfidence?: boolean;
  } = {},
) {
  const startedAt = process.hrtime.bigint();
  const total = decoded.width * decoded.height;
  const backgroundColor = clusters[0]
    ? { r: clusters[0].r, g: clusters[0].g, b: clusters[0].b }
    : { r: 255, g: 43, b: 214 };
  const backgroundMean =
    (backgroundColor.r + backgroundColor.g + backgroundColor.b) / 3;
  const backgroundVector = [
    backgroundColor.r - backgroundMean,
    backgroundColor.g - backgroundMean,
    backgroundColor.b - backgroundMean,
  ];
  const backgroundNorm = backgroundVector.reduce(
    (sum, value) => sum + value * value,
    0,
  );
  const backgroundChroma =
    Math.max(backgroundColor.r, backgroundColor.g, backgroundColor.b) -
    Math.min(backgroundColor.r, backgroundColor.g, backgroundColor.b);
  const componentLocalConfidence = Boolean(options.componentLocalConfidence);
  const foregroundKeyCollisionRatio = Math.max(
    0,
    Math.min(1, Number(options.foregroundKeyCollisionRatio || 0)),
  );
  const highForegroundCollision = foregroundKeyCollisionRatio >= 0.1;
  const veryHighForegroundCollision = foregroundKeyCollisionRatio >= 0.5;
  const guardedBroadCleanup =
    componentLocalConfidence || Boolean(options.allowEnclosedSmallComponents);
  const minimumChroma = guardedBroadCleanup
    ? 24
    : Math.max(24, backgroundChroma * 0.2);
  const cosineThreshold = guardedBroadCleanup ? 0.45 : 0.9;
  const cosineThresholdSquared = cosineThreshold * cosineThreshold;
  const seedRgbThreshold = 96;
  const nearBackgroundSeedRgbThreshold = 144;
  const maximumRgbDistance = guardedBroadCleanup ? 220 : 196;
  const maxComponentArea = Math.max(96, Math.round(total * 0.012));
  const backgroundContactRadius = 4;
  const maxNearBackgroundComponentArea = Math.max(
    64,
    Math.round(total * 0.002),
  );
  const localStrictSeedRgbThreshold = 72;
  const localStrictSeedRatio = veryHighForegroundCollision ? 0.75 : 0.08;
  const localRemovalRgbThreshold = localStrictSeedRgbThreshold;
  const candidates = new Uint8Array(total);
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  const componentPixels = new Int32Array(total);
  let candidatePixels = 0;

  for (let pixel = 0; pixel < total; pixel += 1) {
    if (background[pixel]) continue;
    const offset = pixel * 4;
    if (decoded.rgba[offset + 3] < 20) continue;
    const r = decoded.rgba[offset];
    const g = decoded.rgba[offset + 1];
    const b = decoded.rgba[offset + 2];
    const rgbDistance = Math.hypot(
      r - backgroundColor.r,
      g - backgroundColor.g,
      b - backgroundColor.b,
    );
    if (rgbDistance > maximumRgbDistance) continue;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma < minimumChroma) continue;
    const mean = (r + g + b) / 3;
    const red = r - mean;
    const green = g - mean;
    const blue = b - mean;
    const dot =
      red * backgroundVector[0] +
      green * backgroundVector[1] +
      blue * backgroundVector[2];
    if (dot <= 0) continue;
    const pixelNorm = red * red + green * green + blue * blue;
    if (dot * dot < pixelNorm * backgroundNorm * cosineThresholdSquared)
      continue;
    candidates[pixel] = 1;
    candidatePixels += 1;
  }

  let componentsScanned = 0;
  let componentsRemoved = 0;
  let pixelsRemoved = 0;
  let componentsWithoutBackgroundContact = 0;
  let componentsWithoutSeed = 0;
  let componentsTooLarge = 0;
  let nearBackgroundComponentsRemoved = 0;
  let enclosedComponentsRemoved = 0;
  for (let start = 0; start < total; start += 1) {
    if (!candidates[start] || seen[start]) continue;
    componentsScanned += 1;
    let head = 0;
    let tail = 0;
    let componentLength = 0;
    let backgroundContacts = 0;
    let minimumRgbDistance = Number.POSITIVE_INFINITY;
    let localStrictSeedPixels = 0;
    seen[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const pixel = queue[head++];
      componentPixels[componentLength++] = pixel;
      const offset = pixel * 4;
      const rgbDistance = Math.hypot(
        decoded.rgba[offset] - backgroundColor.r,
        decoded.rgba[offset + 1] - backgroundColor.g,
        decoded.rgba[offset + 2] - backgroundColor.b,
      );
      minimumRgbDistance = Math.min(minimumRgbDistance, rgbDistance);
      if (rgbDistance <= localStrictSeedRgbThreshold)
        localStrictSeedPixels += 1;
      const x = pixel % decoded.width;
      const y = Math.floor(pixel / decoded.width);
      const inspect = (next: number) => {
        if (next < 0 || next >= total) return;
        if (background[next]) {
          backgroundContacts += 1;
          return;
        }
        if (!candidates[next] || seen[next]) return;
        seen[next] = 1;
        queue[tail++] = next;
      };
      if (x > 0) inspect(pixel - 1);
      if (x + 1 < decoded.width) inspect(pixel + 1);
      if (y > 0) inspect(pixel - decoded.width);
      if (y + 1 < decoded.height) inspect(pixel + decoded.width);
    }
    let nearBackgroundContact = false;
    if (!backgroundContacts) {
      outer: for (let index = 0; index < componentLength; index += 1) {
        const pixel = componentPixels[index];
        const x = pixel % decoded.width;
        const y = Math.floor(pixel / decoded.width);
        for (
          let offsetY = -backgroundContactRadius;
          offsetY <= backgroundContactRadius;
          offsetY += 1
        ) {
          const nextY = y + offsetY;
          if (nextY < 0 || nextY >= decoded.height) continue;
          for (
            let offsetX = -backgroundContactRadius;
            offsetX <= backgroundContactRadius;
            offsetX += 1
          ) {
            const nextX = x + offsetX;
            if (nextX < 0 || nextX >= decoded.width) continue;
            if (background[nextY * decoded.width + nextX]) {
              nearBackgroundContact = true;
              break outer;
            }
          }
        }
      }
    }
    const enclosedComponent = !backgroundContacts && !nearBackgroundContact;
    const localStrictRatio =
      localStrictSeedPixels / Math.max(1, componentLength);
    const locallyConfirmedComponent = localStrictRatio >= localStrictSeedRatio;
    if (componentLocalConfidence) {
      if (!locallyConfirmedComponent) {
        componentsWithoutSeed += 1;
        continue;
      }
      if (
        veryHighForegroundCollision &&
        (enclosedComponent || componentLength > maxComponentArea)
      ) {
        if (enclosedComponent) componentsWithoutBackgroundContact += 1;
        if (componentLength > maxComponentArea) componentsTooLarge += 1;
        continue;
      }
      let locallyRemovedPixels = 0;
      for (let index = 0; index < componentLength; index += 1) {
        const pixel = componentPixels[index];
        const offset = pixel * 4;
        const rgbDistance = Math.hypot(
          decoded.rgba[offset] - backgroundColor.r,
          decoded.rgba[offset + 1] - backgroundColor.g,
          decoded.rgba[offset + 2] - backgroundColor.b,
        );
        if (rgbDistance > localRemovalRgbThreshold) continue;
        background[pixel] = 1;
        locallyRemovedPixels += 1;
      }
      if (!locallyRemovedPixels) {
        componentsWithoutSeed += 1;
        continue;
      }
      if (nearBackgroundContact) nearBackgroundComponentsRemoved += 1;
      if (enclosedComponent) enclosedComponentsRemoved += 1;
      componentsRemoved += 1;
      pixelsRemoved += locallyRemovedPixels;
      continue;
    }
    if (
      enclosedComponent &&
      !componentLocalConfidence &&
      !options.allowEnclosedSmallComponents
    ) {
      componentsWithoutBackgroundContact += 1;
      continue;
    }
    const activeSeedRgbThreshold =
      nearBackgroundContact || enclosedComponent
        ? nearBackgroundSeedRgbThreshold
        : seedRgbThreshold;
    if (minimumRgbDistance > activeSeedRgbThreshold) {
      componentsWithoutSeed += 1;
      continue;
    }
    const activeMaxComponentArea =
      componentLocalConfidence && locallyConfirmedComponent
        ? maxComponentArea
        : nearBackgroundContact || enclosedComponent
          ? maxNearBackgroundComponentArea
          : maxComponentArea;
    if (componentLength > activeMaxComponentArea) {
      componentsTooLarge += 1;
      continue;
    }
    if (nearBackgroundContact) nearBackgroundComponentsRemoved += 1;
    if (enclosedComponent) enclosedComponentsRemoved += 1;
    componentsRemoved += 1;
    pixelsRemoved += componentLength;
    for (let index = 0; index < componentLength; index += 1) {
      background[componentPixels[index]] = 1;
    }
  }

  return {
    mode: "background_adjacent_key_direction_components",
    cosineThreshold,
    guardedBroadCleanup,
    minimumChroma: Number(minimumChroma.toFixed(2)),
    seedRgbThreshold,
    nearBackgroundSeedRgbThreshold,
    maximumRgbDistance,
    maxComponentArea,
    backgroundContactRadius,
    maxNearBackgroundComponentArea,
    candidatePixels,
    componentsScanned,
    componentsRemoved,
    pixelsRemoved,
    componentsWithoutBackgroundContact,
    componentsWithoutSeed,
    componentsTooLarge,
    nearBackgroundComponentsRemoved,
    enclosedComponentsRemoved,
    allowEnclosedSmallComponents: Boolean(options.allowEnclosedSmallComponents),
    componentLocalConfidence,
    highForegroundCollision,
    veryHighForegroundCollision,
    localStrictSeedRgbThreshold,
    localStrictSeedRatio,
    localRemovalRgbThreshold,
    foregroundKeyCollisionRatio: Number.isFinite(
      options.foregroundKeyCollisionRatio,
    )
      ? Number(options.foregroundKeyCollisionRatio?.toFixed(6))
      : undefined,
    elapsedMs: Number(
      (Number(process.hrtime.bigint() - startedAt) / 1_000_000).toFixed(3),
    ),
    backgroundColor: {
      r: Math.round(backgroundColor.r),
      g: Math.round(backgroundColor.g),
      b: Math.round(backgroundColor.b),
    },
  };
}

export function cleanupBreachKeyLayers(
  decoded: RgbaImage,
  background: Uint8Array,
  clusters: BreachCutoutCluster[],
  targetKind: "character" | "object",
  internalHoleOptions: {
    allowLargeHighConfidenceComponents?: boolean;
    foregroundKeyCollisionRatio?: number;
  },
  options: BreachVisualCutoutOptions,
) {
  const componentLocalConfidence = Boolean(
    options.componentLocalKeyCleanup &&
    Number(options.foregroundKeyCollisionRatio || 0) >= 0.01,
  );
  const runInternalCleanup = () =>
    cleanupBreachInternalKeyHoles(
      decoded,
      background,
      clusters,
      internalHoleOptions,
    );
  const runBlendCleanup = () =>
    targetKind === "character"
      ? cleanupBreachConnectedKeyColorBlends(decoded, background, clusters, {
          allowEnclosedSmallComponents:
            options.allowEnclosedSmallKeyBlendCleanup,
          foregroundKeyCollisionRatio: options.foregroundKeyCollisionRatio,
          componentLocalConfidence,
        })
      : undefined;

  if (targetKind === "character" && componentLocalConfidence) {
    const keyColorBlendCleanup = runBlendCleanup();
    const internalHoleCleanup = runInternalCleanup();
    return { internalHoleCleanup, keyColorBlendCleanup };
  }

  const internalHoleCleanup = runInternalCleanup();
  const keyColorBlendCleanup = runBlendCleanup();
  return { internalHoleCleanup, keyColorBlendCleanup };
}

export async function measureBreachForegroundKeyCollision(
  imageDataUrl: string,
  backgroundColor: { r: number; g: number; b: number },
) {
  const parsed = dataUrlToBuffer(imageDataUrl);
  const decoded = parsed ? await decodeImageToRgba(parsed.buffer) : null;
  if (!decoded)
    return { ratio: 1, sampledForegroundPixels: 0, collisionPixels: 0 };

  const backgroundMean =
    (backgroundColor.r + backgroundColor.g + backgroundColor.b) / 3;
  const backgroundVector = [
    backgroundColor.r - backgroundMean,
    backgroundColor.g - backgroundMean,
    backgroundColor.b - backgroundMean,
  ];
  const backgroundNorm = backgroundVector.reduce(
    (sum, value) => sum + value * value,
    0,
  );
  let sampledForegroundPixels = 0;
  let collisionPixels = 0;
  const step = 2;

  for (let y = 0; y < decoded.height; y += step) {
    for (let x = 0; x < decoded.width; x += step) {
      const offset = (y * decoded.width + x) * 4;
      if (decoded.rgba[offset + 3] < 240) continue;
      sampledForegroundPixels += 1;
      const r = decoded.rgba[offset];
      const g = decoded.rgba[offset + 1];
      const b = decoded.rgba[offset + 2];
      const rgbDistance = Math.hypot(
        r - backgroundColor.r,
        g - backgroundColor.g,
        b - backgroundColor.b,
      );
      if (rgbDistance > 220) continue;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (chroma < 24) continue;
      const mean = (r + g + b) / 3;
      const red = r - mean;
      const green = g - mean;
      const blue = b - mean;
      const dot =
        red * backgroundVector[0] +
        green * backgroundVector[1] +
        blue * backgroundVector[2];
      if (dot <= 0) continue;
      const pixelNorm = red * red + green * green + blue * blue;
      if (dot * dot >= pixelNorm * backgroundNorm * 0.45 * 0.45)
        collisionPixels += 1;
    }
  }

  return {
    ratio: collisionPixels / Math.max(1, sampledForegroundPixels),
    sampledForegroundPixels,
    collisionPixels,
  };
}

export function clampByte(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function isBreachBackgroundSpillColor(
  r: number,
  g: number,
  b: number,
  backgroundColor: { r: number; g: number; b: number },
) {
  const backgroundStats = colorStats(
    backgroundColor.r,
    backgroundColor.g,
    backgroundColor.b,
  );
  const distance = breachColorDistance(r, g, b, {
    ...backgroundColor,
    luma: backgroundStats.luma,
    chroma: backgroundStats.chroma,
  });
  const keyGreenBias =
    backgroundColor.g > backgroundColor.r + 60 &&
    backgroundColor.g > backgroundColor.b + 45;
  const pixelGreenBias = g > r + 24 && g > b + 18;
  return {
    close: distance < 66,
    fringe: distance < 104 && (!keyGreenBias || pixelGreenBias),
    distance,
  };
}

export function neutralizeBreachKeySpill(
  r: number,
  g: number,
  b: number,
  backgroundColor: { r: number; g: number; b: number },
  channelMargin = 10,
) {
  const keyChannels = [backgroundColor.r, backgroundColor.g, backgroundColor.b];
  const source = [r, g, b];
  const keyMax = Math.max(...keyChannels);
  const keyMin = Math.min(...keyChannels);
  const dominant = keyChannels.map(
    (value) => value >= keyMax - 36 && keyMax - keyMin >= 70,
  );
  if (!dominant.some(Boolean)) return { r, g, b };
  const nonDominantValues = source.filter((_, index) => !dominant[index]);
  const cap =
    Math.max(...(nonDominantValues.length ? nonDominantValues : source)) +
    channelMargin;
  const cleaned = source.map((value, index) =>
    dominant[index] ? Math.min(value, cap) : value,
  );
  return {
    r: clampByte(cleaned[0]),
    g: clampByte(cleaned[1]),
    b: clampByte(cleaned[2]),
  };
}

export function applyBreachBalancedEdgeCleanup(
  rgba: Buffer,
  background: Uint8Array,
  width: number,
  height: number,
  backgroundColor: { r: number; g: number; b: number },
  options: {
    componentLocalConfidence?: boolean;
    disableEdgeMatte?: boolean;
    hardEdgeRadius?: number;
    hardEdgeRgbThreshold?: number;
  } = {},
) {
  const requestedHardEdgeRadius = Math.max(
    0,
    Math.min(6, Math.round(Number(options.hardEdgeRadius) || 0)),
  );
  const hardEdgeRadius = options.disableEdgeMatte
    ? Number.isFinite(options.hardEdgeRadius)
      ? requestedHardEdgeRadius
      : options.componentLocalConfidence
        ? 1
        : 2
    : 0;
  if (options.disableEdgeMatte && hardEdgeRadius === 0) {
    return {
      mode: "hard_edge_key_core_trim",
      radius: 0,
      hardEdgeRgbThreshold: 0,
      changed: 0,
      removed: 0,
      softened: 0,
      neutralized: 0,
      passes: 0,
    };
  }
  const radius = options.disableEdgeMatte ? hardEdgeRadius : 6;
  const total = width * height;
  const edgeDistance = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      if (background[pixel]) continue;
      if (
        x === 0 ||
        y === 0 ||
        x === width - 1 ||
        y === height - 1 ||
        background[pixel - 1] ||
        background[pixel + 1] ||
        background[pixel - width] ||
        background[pixel + width]
      ) {
        edgeDistance[pixel] = 1;
        queue[tail++] = pixel;
      }
    }
  }

  while (head < tail) {
    const pixel = queue[head++];
    const distance = edgeDistance[pixel];
    if (distance >= radius) continue;
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        if (!offsetX && !offsetY) continue;
        const nextX = x + offsetX;
        const nextY = y + offsetY;
        if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height)
          continue;
        const next = nextY * width + nextX;
        if (background[next] || edgeDistance[next]) continue;
        edgeDistance[next] = distance + 1;
        queue[tail++] = next;
      }
    }
  }

  if (options.disableEdgeMatte) {
    const hardEdgeRgbThreshold = Number.isFinite(options.hardEdgeRgbThreshold)
      ? Math.max(0, Math.min(220, Number(options.hardEdgeRgbThreshold)))
      : options.componentLocalConfidence
        ? 36
        : 72;
    let removed = 0;
    for (let pixel = 0; pixel < total; pixel += 1) {
      const distanceFromEdge = edgeDistance[pixel];
      if (!distanceFromEdge || distanceFromEdge > hardEdgeRadius) continue;
      const index = pixel * 4;
      if (rgba[index + 3] <= 24) continue;
      const absoluteColorDistance = Math.hypot(
        rgba[index] - backgroundColor.r,
        rgba[index + 1] - backgroundColor.g,
        rgba[index + 2] - backgroundColor.b,
      );
      if (absoluteColorDistance > hardEdgeRgbThreshold) continue;
      rgba[index + 3] = 0;
      removed += 1;
    }
    return {
      mode: "hard_edge_key_core_trim",
      radius: hardEdgeRadius,
      hardEdgeRgbThreshold,
      changed: removed,
      removed,
      softened: 0,
      neutralized: 0,
      passes: 1,
    };
  }

  const keyChannels = [backgroundColor.r, backgroundColor.g, backgroundColor.b];
  const keyMin = Math.min(...keyChannels);
  const keyRange = Math.max(1, Math.max(...keyChannels) - keyMin);
  const keyPattern = keyChannels.map((value) => (value - keyMin) / keyRange);
  let changed = 0;
  let neutralized = 0;
  let softened = 0;
  let removed = 0;
  const componentLocalRgbThreshold = 196;
  const componentLocalAlphaThreshold = 156;
  const componentLocalZeroAlphaThreshold = 112;

  for (let pixel = 0; pixel < total; pixel += 1) {
    const distanceFromEdge = edgeDistance[pixel];
    if (!distanceFromEdge) continue;
    const index = pixel * 4;
    const alpha = rgba[index + 3];
    if (alpha <= 24) continue;
    const r = rgba[index];
    const g = rgba[index + 1];
    const b = rgba[index + 2];
    const dr = r - backgroundColor.r;
    const dg = g - backgroundColor.g;
    const db = b - backgroundColor.b;
    const absoluteColorDistance = Math.hypot(dr, dg, db);
    if (
      options.componentLocalConfidence &&
      absoluteColorDistance > componentLocalRgbThreshold
    )
      continue;
    const pixelMin = Math.min(r, g, b);
    const pixelRange = Math.max(1, Math.max(r, g, b) - pixelMin);
    const patternError =
      (Math.abs((r - pixelMin) / pixelRange - keyPattern[0]) +
        Math.abs((g - pixelMin) / pixelRange - keyPattern[1]) +
        Math.abs((b - pixelMin) / pixelRange - keyPattern[2])) /
      3;
    const colorDistance = Math.sqrt((dr * dr + dg * dg + db * db) / 3);
    if (colorDistance >= 218) continue;

    const distanceSimilarity = Math.max(0, 1 - colorDistance / 218);
    const rawSimilarity =
      distanceSimilarity * Math.max(0, 1 - patternError / 0.45);
    const similarity = Math.pow(rawSimilarity, 0.54);
    const edgeWeight = (radius - distanceFromEdge + 1) / radius;
    const cleaned = neutralizeBreachKeySpill(r, g, b, backgroundColor, 7);
    const cleanupDelta = Math.max(
      Math.abs(cleaned.r - r),
      Math.abs(cleaned.g - g),
      Math.abs(cleaned.b - b),
    );
    const blendedFringeSimilarity =
      cleanupDelta >= 8 && patternError < 0.72
        ? Math.pow(distanceSimilarity, 0.4)
        : 0;
    const neutralizeAmount = Math.max(
      0,
      Math.min(1, Math.max(similarity, blendedFringeSimilarity) * edgeWeight),
    );
    if (neutralizeAmount <= 0.025) continue;

    const nextR = clampByte(r + (cleaned.r - r) * neutralizeAmount);
    const nextG = clampByte(g + (cleaned.g - g) * neutralizeAmount);
    const nextB = clampByte(b + (cleaned.b - b) * neutralizeAmount);
    if (nextR !== r || nextG !== g || nextB !== b) {
      rgba[index] = nextR;
      rgba[index + 1] = nextG;
      rgba[index + 2] = nextB;
      neutralized += 1;
    }

    const alphaSimilarity = Math.max(similarity, blendedFringeSimilarity);
    if (
      alphaSimilarity > 0.32 &&
      (!options.componentLocalConfidence ||
        absoluteColorDistance <= componentLocalAlphaThreshold)
    ) {
      const alphaReduction = Math.min(
        0.92,
        1.25 * alphaSimilarity * edgeWeight,
      );
      const alphaFactor = Math.max(0, 1 - alphaReduction);
      const softenedAlpha = clampByte(alpha * alphaFactor);
      const nextAlpha =
        softenedAlpha <= 24 &&
        (!options.componentLocalConfidence ||
          absoluteColorDistance <= componentLocalZeroAlphaThreshold)
          ? 0
          : softenedAlpha;
      if (nextAlpha < alpha) {
        rgba[index + 3] = nextAlpha;
        softened += 1;
        if (nextAlpha === 0) removed += 1;
      }
    }
    changed += 1;
  }

  return {
    mode: options.componentLocalConfidence
      ? "component_local_distance_gated_edge_cleanup"
      : "balanced_b_plus_blended_key_alpha_cleanup_v2",
    radius,
    changed,
    removed,
    softened,
    neutralized,
    componentLocalRgbThreshold: options.componentLocalConfidence
      ? componentLocalRgbThreshold
      : undefined,
    componentLocalAlphaThreshold: options.componentLocalConfidence
      ? componentLocalAlphaThreshold
      : undefined,
    componentLocalZeroAlphaThreshold: options.componentLocalConfidence
      ? componentLocalZeroAlphaThreshold
      : undefined,
    passes: 1,
  };
}

export function createBreachCutoutPng(
  decoded: RgbaImage,
  background: Uint8Array,
  clusters: BreachCutoutCluster[],
  targetKind: "character" | "object",
  options: {
    componentLocalKeyCleanup?: boolean;
    foregroundKeyCollisionRatio?: number;
    hardEdgeRadius?: number;
    hardEdgeRgbThreshold?: number;
  } = {},
) {
  const total = decoded.width * decoded.height;
  const featherRadius = targetKind === "character" ? 5 : 4;
  const backgroundColor = clusters[0]
    ? {
        r: clusters[0].r,
        g: clusters[0].g,
        b: clusters[0].b,
      }
    : { r: 0, g: 255, b: 102 };
  const componentLocalConfidence = Boolean(
    options.componentLocalKeyCleanup &&
    Number(options.foregroundKeyCollisionRatio || 0) >= 0.01,
  );
  const rgba = Buffer.alloc(decoded.rgba.length);
  let visiblePixels = 0;
  let minX = decoded.width;
  let minY = decoded.height;
  let maxX = 0;
  let maxY = 0;
  let foregroundKeyCollisionPixels = 0;
  let edgeSpillSoftenedPixels = 0;

  for (let y = 0; y < decoded.height; y += 1) {
    for (let x = 0; x < decoded.width; x += 1) {
      const pixel = y * decoded.width + x;
      const index = pixel * 4;
      rgba[index] = decoded.rgba[index];
      rgba[index + 1] = decoded.rgba[index + 1];
      rgba[index + 2] = decoded.rgba[index + 2];
      if (background[pixel]) {
        rgba[index] = 0;
        rgba[index + 1] = 0;
        rgba[index + 2] = 0;
        rgba[index + 3] = 0;
        continue;
      }

      const sourceAlpha = decoded.rgba[index + 3];
      const sourceR = decoded.rgba[index];
      const sourceG = decoded.rgba[index + 1];
      const sourceB = decoded.rgba[index + 2];
      const spill = isBreachBackgroundSpillColor(
        sourceR,
        sourceG,
        sourceB,
        backgroundColor,
      );
      const alpha = sourceAlpha;
      if (spill.close) {
        foregroundKeyCollisionPixels += 1;
      }
      if (alpha <= 8) {
        rgba[index] = 0;
        rgba[index + 1] = 0;
        rgba[index + 2] = 0;
        rgba[index + 3] = 0;
        continue;
      }
      // Preserve foreground pixels exactly. The cutout step is only allowed to
      // create transparency; it must not recolor or semi-transparent the subject.
      rgba[index + 3] = alpha;
    }
  }

  const keySpillCleanup = applyBreachBalancedEdgeCleanup(
    rgba,
    background,
    decoded.width,
    decoded.height,
    backgroundColor,
    {
      componentLocalConfidence,
      disableEdgeMatte: options.componentLocalKeyCleanup,
      hardEdgeRadius: options.hardEdgeRadius,
      hardEdgeRgbThreshold: options.hardEdgeRgbThreshold,
    },
  );
  edgeSpillSoftenedPixels = keySpillCleanup.softened;
  const restoredInkPixels = targetKind === "character" && options.componentLocalKeyCleanup
    ? rescuePortraitInk(decoded, rgba, backgroundColor) : 0;

  visiblePixels = 0;
  minX = decoded.width;
  minY = decoded.height;
  maxX = 0;
  maxY = 0;
  let keyResiduePixels = 0;
  let edgeContactPixels = 0;
  for (let y = 0; y < decoded.height; y += 1) {
    for (let x = 0; x < decoded.width; x += 1) {
      const index = (y * decoded.width + x) * 4;
      if (rgba[index + 3] > 24) {
        visiblePixels += 1;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        if (
          x <= 1 ||
          y <= 1 ||
          x >= decoded.width - 2 ||
          y >= decoded.height - 2
        ) {
          edgeContactPixels += 1;
        }
        const spill = isBreachBackgroundSpillColor(
          rgba[index],
          rgba[index + 1],
          rgba[index + 2],
          backgroundColor,
        );
        if (spill.close || spill.fringe) {
          keyResiduePixels += 1;
        }
      }
    }
  }

  const subjectCoverage = visiblePixels / Math.max(1, total);
  if (visiblePixels <= 0 || subjectCoverage < 0.018 || subjectCoverage > 0.93) {
    return null;
  }

  const padding = Math.max(
    16,
    Math.round(Math.min(decoded.width, decoded.height) * 0.025),
  );
  const cropLeft = Math.max(0, minX - padding);
  const cropTop = Math.max(0, minY - padding);
  const cropRight = Math.min(decoded.width - 1, maxX + padding);
  const cropBottom = Math.min(decoded.height - 1, maxY + padding);
  const outputWidth = cropRight - cropLeft + 1;
  const outputHeight = cropBottom - cropTop + 1;
  const qualityWarnings: string[] = [];
  const keyResidueRatio = keyResiduePixels / Math.max(1, visiblePixels);
  const edgeContactRatio = edgeContactPixels / Math.max(1, visiblePixels);
  if (subjectCoverage < 0.035) qualityWarnings.push("subject_very_small");
  if (subjectCoverage > 0.82) qualityWarnings.push("subject_very_large");
  if (
    edgeContactRatio > 0.0008 ||
    minX <= 1 ||
    minY <= 1 ||
    maxX >= decoded.width - 2 ||
    maxY >= decoded.height - 2
  ) {
    qualityWarnings.push("subject_touches_source_edge");
  }
  if (keyResidueRatio > 0.006) qualityWarnings.push("key_color_residue");
  const foregroundKeyCollisionRatio =
    foregroundKeyCollisionPixels / Math.max(1, visiblePixels);
  if (foregroundKeyCollisionRatio > 0.035)
    qualityWarnings.push("foreground_key_color_collision");
  if (
    outputWidth >= decoded.width * 0.96 ||
    outputHeight >= decoded.height * 0.96
  ) {
    qualityWarnings.push("little_empty_margin");
  }
  let qualityScore = 100;
  if (subjectCoverage < 0.035) qualityScore -= 18;
  if (subjectCoverage > 0.82) qualityScore -= 18;
  if (edgeContactRatio > 0.0008) qualityScore -= 24;
  // Similar foreground colors are not proof that key-colored background remains.
  // Keep this as a diagnostic warning instead of rejecting an intact subject.
  if (foregroundKeyCollisionRatio > 0.035)
    qualityScore -= Math.min(28, Math.round(foregroundKeyCollisionRatio * 320));
  // A complete full-body portrait can legitimately use almost the full source height.
  // Actual source-edge contact is scored separately above.
  qualityScore = Math.max(0, Math.min(100, qualityScore));
  const qualityStatus =
    qualityScore >= 76 ? "pass" : qualityScore >= 55 ? "warning" : "fail";
  const output = Buffer.alloc(outputWidth * outputHeight * 4);
  for (let y = 0; y < outputHeight; y += 1) {
    const sourceStart = ((cropTop + y) * decoded.width + cropLeft) * 4;
    const sourceEnd = sourceStart + outputWidth * 4;
    rgba.copy(output, y * outputWidth * 4, sourceStart, sourceEnd);
  }

  return {
    png: encodeRgbaPng(outputWidth, outputHeight, output),
    meta: {
      method: options.componentLocalKeyCleanup
        ? breachCutoutComponentLocalMethod
        : breachCutoutMethod,
      sourceSize: `${decoded.width}x${decoded.height}`,
      outputSize: `${outputWidth}x${outputHeight}`,
      cropRect: {
        x: cropLeft,
        y: cropTop,
        width: outputWidth,
        height: outputHeight,
      },
      subjectCoverage: Number(subjectCoverage.toFixed(4)),
      qualityScore,
      qualityStatus,
      qualityWarnings,
      restoredInkPixels,
      keyResiduePixels,
      keyResidueRatio: Number(keyResidueRatio.toFixed(5)),
      foregroundKeyCollisionPixels,
      foregroundKeyCollisionRatio: Number(
        foregroundKeyCollisionRatio.toFixed(5),
      ),
      edgeSpillSoftenedPixels,
      edgeContactPixels,
      edgeContactRatio: Number(edgeContactRatio.toFixed(5)),
      featherRadius,
      keySpillCleanup,
      componentLocalConfidence,
      preserveForegroundRgb: Boolean(options.componentLocalKeyCleanup),
      rgbMutation: options.componentLocalKeyCleanup
        ? "none"
        : "balanced_edge_key_decontamination",
    },
  };
}

export type BreachVisualCutoutResult = {
  cutoutImage: string;
  cutoutMeta: Record<string, unknown>;
};

export type BreachVisualCutoutOptions = {
  aggressiveGlobalKeyThreshold?: number;
  allowEnclosedSmallKeyBlendCleanup?: boolean;
  foregroundKeyCollisionRatio?: number;
  componentLocalKeyCleanup?: boolean;
  hardEdgeRadius?: number;
  hardEdgeRgbThreshold?: number;
};

export async function createBreachVisualCutout(
  imageDataUrl: string,
  targetKind: "character" | "object",
  expectedBackgroundColor?: string,
  options: BreachVisualCutoutOptions = {},
): Promise<BreachVisualCutoutResult> {
  const hasExplicitHardEdgeRadius = Number.isFinite(options.hardEdgeRadius);
  const cutoutOptions: BreachVisualCutoutOptions =
    targetKind === "character"
      ? {
          ...options,
          componentLocalKeyCleanup: true,
          hardEdgeRadius: Number.isFinite(options.hardEdgeRadius)
            ? options.hardEdgeRadius
            : 3,
          hardEdgeRgbThreshold: Number.isFinite(options.hardEdgeRgbThreshold)
            ? options.hardEdgeRgbThreshold
            : 112,
        }
      : options;
  const activeMethod = cutoutOptions.componentLocalKeyCleanup
    ? breachCutoutComponentLocalMethod
    : breachCutoutMethod;
  const parsed = dataUrlToBuffer(imageDataUrl);
  const decoded = parsed ? await decodeImageToRgba(parsed.buffer) : null;
  if (!decoded) {
    return {
      cutoutImage: "",
      cutoutMeta: {
        method: activeMethod,
        skipped: true,
        reason: "source_image_decode_failed",
      },
    };
  }
  if (targetKind === "character" && !hasExplicitHardEdgeRadius) {
    cutoutOptions.hardEdgeRadius = Math.max(
      1,
      Math.min(
        3,
        Math.round((3 * Math.min(decoded.width, decoded.height)) / 900),
      ),
    );
  }

  const borderSampling = collectBreachBorderSamples(decoded);
  const selectedSamples = selectBreachBackgroundSamples(
    borderSampling.samples,
    expectedBackgroundColor,
  );
  const borderSamplingMeta = {
    mode: "outer_edge_band",
    borderBandPx: borderSampling.borderBandPx,
    step: borderSampling.step,
    sampleCount: borderSampling.samples.length,
    selectedSampleCount: selectedSamples.samples.length,
    expectedBackgroundColor: expectedBackgroundColor || undefined,
    expectedColorMatchedSamples: selectedSamples.matchedSampleCount,
    usedExpectedColor: selectedSamples.usedExpectedColor,
  };
  const clusters = buildBreachBackgroundClusters(selectedSamples.samples);
  if (!clusters.length) {
    return {
      cutoutImage: "",
      cutoutMeta: {
        method: activeMethod,
        skipped: true,
        reason: "no_border_samples",
        sourceSize: `${decoded.width}x${decoded.height}`,
        borderSampling: borderSamplingMeta,
      },
    };
  }

  const internalHoleOptions = {
    allowLargeHighConfidenceComponents:
      Boolean(expectedBackgroundColor) && selectedSamples.usedExpectedColor,
    foregroundKeyCollisionRatio: cutoutOptions.foregroundKeyCollisionRatio,
  };
  const background = floodBreachBackground(decoded, clusters);
  const cleanup = cleanupBreachSubjectMask(
    background,
    decoded.width,
    decoded.height,
  );
  const { internalHoleCleanup, keyColorBlendCleanup } = cleanupBreachKeyLayers(
    decoded,
    background,
    clusters,
    targetKind,
    internalHoleOptions,
    cutoutOptions,
  );
  const cutout = createBreachCutoutPng(
    decoded,
    background,
    clusters,
    targetKind,
    {
      componentLocalKeyCleanup: cutoutOptions.componentLocalKeyCleanup,
      foregroundKeyCollisionRatio: cutoutOptions.foregroundKeyCollisionRatio,
      hardEdgeRadius: cutoutOptions.hardEdgeRadius,
      hardEdgeRgbThreshold: cutoutOptions.hardEdgeRgbThreshold,
    },
  );
  const detectedBackgroundColor = clusters[0]
    ? {
        r: Math.round(clusters[0].r),
        g: Math.round(clusters[0].g),
        b: Math.round(clusters[0].b),
      }
    : undefined;
  if (!cutout) {
    const conservativeClusters =
      targetKind === "object"
        ? buildConservativeBreachBackgroundClusters(clusters)
        : [];
    if (conservativeClusters.length) {
      const conservativeBackground = floodBreachBackground(
        decoded,
        conservativeClusters,
      );
      const conservativeCleanup = cleanupBreachSubjectMask(
        conservativeBackground,
        decoded.width,
        decoded.height,
      );
      const {
        internalHoleCleanup: conservativeInternalHoleCleanup,
        keyColorBlendCleanup: conservativeKeyColorBlendCleanup,
      } = cleanupBreachKeyLayers(
        decoded,
        conservativeBackground,
        conservativeClusters,
        targetKind,
        internalHoleOptions,
        cutoutOptions,
      );
      const conservativeCutout = createBreachCutoutPng(
        decoded,
        conservativeBackground,
        conservativeClusters,
        targetKind,
        {
          componentLocalKeyCleanup: cutoutOptions.componentLocalKeyCleanup,
          foregroundKeyCollisionRatio:
            cutoutOptions.foregroundKeyCollisionRatio,
          hardEdgeRadius: cutoutOptions.hardEdgeRadius,
          hardEdgeRgbThreshold: cutoutOptions.hardEdgeRgbThreshold,
        },
      );
      if (conservativeCutout) {
        const conservativeCutoutImage = await persistPngBuffer(
          conservativeCutout.png,
          "breach_object_cutout",
        );
        return {
          cutoutImage: conservativeCutoutImage,
          cutoutMeta: {
            ...conservativeCutout.meta,
            detectedBackgroundColor,
            clusters: conservativeClusters.map((cluster) => ({
              r: Math.round(cluster.r),
              g: Math.round(cluster.g),
              b: Math.round(cluster.b),
              threshold: Number(cluster.threshold.toFixed(2)),
              count: cluster.count,
            })),
            cleanup: conservativeCleanup,
            internalHoleCleanup: conservativeInternalHoleCleanup,
            keyColorBlendCleanup: conservativeKeyColorBlendCleanup,
            borderSampling: borderSamplingMeta,
            fallback: "conservative_object_key_background",
            originalFailureReason: "suspicious_subject_coverage",
            originalCleanup: cleanup,
            originalInternalHoleCleanup: internalHoleCleanup,
            createdAt: Date.now(),
          },
        };
      }
    }
    const relaxedClusters =
      targetKind === "character"
        ? buildRelaxedBreachBackgroundClusters(clusters)
        : [];
    if (relaxedClusters.length) {
      const relaxedBackground = floodBreachBackground(decoded, relaxedClusters);
      const relaxedCleanup = cleanupBreachSubjectMask(
        relaxedBackground,
        decoded.width,
        decoded.height,
      );
      const {
        internalHoleCleanup: relaxedInternalHoleCleanup,
        keyColorBlendCleanup: relaxedKeyColorBlendCleanup,
      } = cleanupBreachKeyLayers(
        decoded,
        relaxedBackground,
        relaxedClusters,
        targetKind,
        internalHoleOptions,
        cutoutOptions,
      );
      const relaxedCutout = createBreachCutoutPng(
        decoded,
        relaxedBackground,
        relaxedClusters,
        targetKind,
        {
          componentLocalKeyCleanup: cutoutOptions.componentLocalKeyCleanup,
          foregroundKeyCollisionRatio:
            cutoutOptions.foregroundKeyCollisionRatio,
          hardEdgeRadius: cutoutOptions.hardEdgeRadius,
          hardEdgeRgbThreshold: cutoutOptions.hardEdgeRgbThreshold,
        },
      );
      if (relaxedCutout) {
        const relaxedCutoutImage = await persistPngBuffer(
          relaxedCutout.png,
          targetKind === "character"
            ? "breach_portrait_cutout"
            : "breach_object_cutout",
        );
        return {
          cutoutImage: relaxedCutoutImage,
          cutoutMeta: {
            ...relaxedCutout.meta,
            detectedBackgroundColor,
            clusters: relaxedClusters.map((cluster) => ({
              r: Math.round(cluster.r),
              g: Math.round(cluster.g),
              b: Math.round(cluster.b),
              threshold: Number(cluster.threshold.toFixed(2)),
              count: cluster.count,
            })),
            cleanup: relaxedCleanup,
            internalHoleCleanup: relaxedInternalHoleCleanup,
            keyColorBlendCleanup: relaxedKeyColorBlendCleanup,
            borderSampling: borderSamplingMeta,
            fallback: "relaxed_neutral_edge_background",
            originalFailureReason: "suspicious_subject_coverage",
            originalCleanup: cleanup,
            originalInternalHoleCleanup: internalHoleCleanup,
            createdAt: Date.now(),
          },
        };
      }
    }
    return {
      cutoutImage: "",
      cutoutMeta: {
        method: activeMethod,
        skipped: true,
        reason: "suspicious_subject_coverage",
        sourceSize: `${decoded.width}x${decoded.height}`,
        clusters: clusters.length,
        detectedBackgroundColor,
        cleanup,
        internalHoleCleanup,
        keyColorBlendCleanup,
        borderSampling: borderSamplingMeta,
        fallbackTried: conservativeClusters.length
          ? "conservative_object_key_background"
          : relaxedClusters.length
            ? "relaxed_neutral_edge_background"
            : undefined,
      },
    };
  }

  const cutoutImage = await persistPngBuffer(
    cutout.png,
    targetKind === "character"
      ? "breach_portrait_cutout"
      : "breach_object_cutout",
  );
  return {
    cutoutImage,
    cutoutMeta: {
      ...cutout.meta,
      detectedBackgroundColor,
      clusters: clusters.map((cluster) => ({
        r: Math.round(cluster.r),
        g: Math.round(cluster.g),
        b: Math.round(cluster.b),
        threshold: Number(cluster.threshold.toFixed(2)),
        count: cluster.count,
      })),
      cleanup,
      internalHoleCleanup,
      keyColorBlendCleanup,
      borderSampling: borderSamplingMeta,
      createdAt: Date.now(),
    },
  };
}

export async function remattePortraitSourceToKeyColor(
  imageDataUrl: string,
  keyColor: { r: number; g: number; b: number },
  expectedSourceBackgroundColor?: string,
) {
  const parsed = dataUrlToBuffer(imageDataUrl);
  const decoded = parsed ? await decodeImageToRgba(parsed.buffer) : null;
  if (!decoded) return imageDataUrl;
  const borderSampling = collectBreachBorderSamples(decoded);
  const selectedSamples = selectBreachBackgroundSamples(
    borderSampling.samples,
    expectedSourceBackgroundColor,
  );
  const clusters = buildBreachBackgroundClusters(selectedSamples.samples);
  if (!clusters.length) return imageDataUrl;
  const background = floodBreachBackground(decoded, clusters);
  const rgba = Buffer.alloc(decoded.rgba.length);
  for (let pixel = 0; pixel < decoded.width * decoded.height; pixel += 1) {
    const index = pixel * 4;
    if (background[pixel]) {
      rgba[index] = keyColor.r;
      rgba[index + 1] = keyColor.g;
      rgba[index + 2] = keyColor.b;
      rgba[index + 3] = 255;
      continue;
    }
    const alpha = decoded.rgba[index + 3] / 255;
    rgba[index] = clampByte(
      decoded.rgba[index] * alpha + keyColor.r * (1 - alpha),
    );
    rgba[index + 1] = clampByte(
      decoded.rgba[index + 1] * alpha + keyColor.g * (1 - alpha),
    );
    rgba[index + 2] = clampByte(
      decoded.rgba[index + 2] * alpha + keyColor.b * (1 - alpha),
    );
    rgba[index + 3] = 255;
  }
  return pngBufferToDataUrl(encodeRgbaPng(decoded.width, decoded.height, rgba));
}

export async function persistPngBuffer(buffer: Buffer, prefix = "image") {
  const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 16);
  const safePrefix =
    prefix.replace(/[^a-z0-9_-]/gi, "_").slice(0, 32) || "image";
  const filename = `${safePrefix}_${Date.now()}_${hash}.png`;
  await fs.mkdir(GENERATED_IMAGE_DIR, { recursive: true });
  await fs.writeFile(path.join(GENERATED_IMAGE_DIR, filename), buffer);
  return `${GENERATED_IMAGE_ROUTE}/${filename}`;
}
