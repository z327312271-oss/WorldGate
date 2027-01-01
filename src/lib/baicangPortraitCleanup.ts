type JsonRecord = Record<string, unknown>;

export type BaicangPortraitCleanupStats = {
  portraitVariants: number;
  portraitOptions: number;
  portraitVariantRefs: number;
  portraitUrls: number;
  focusPortraitUrls: number;
};

export type BaicangPortraitCleanupResult<T> = {
  data: T;
  changed: boolean;
  stats: BaicangPortraitCleanupStats;
};

const LEGACY_BAICANG_PORTRAIT_ASSET_MARKERS = [
  "portrait_baicang",
  "character_portrait_1782593545516_cd3c795007187859",
  "character_portrait_1782594000992_42273f38944502ac",
  "character_portrait_1782594183317_d1a76b38709c4b59",
  "character_portrait_1782594104084_683f46babbda5554",
  "character_portrait_1782594196079_83d3de27287027f8",
  "character_portrait_1782594249738_3d438ec458286a78",
  "character_portrait_1782594304003_4d033de1468f39db",
  "character_portrait_1782632862688_2a38929b6b25a987",
  "character_portrait_1782632956581_ff16cfa6aa005a48",
];

// These literal asset IDs contain only letters, digits and underscores. Scan URLs
// once without allocating a lower-case copy of a potentially large inline image.
const legacyAsset = new RegExp(LEGACY_BAICANG_PORTRAIT_ASSET_MARKERS.join("|"), "i");

function createStats(): BaicangPortraitCleanupStats {
  return {
    portraitVariants: 0,
    portraitOptions: 0,
    portraitVariantRefs: 0,
    portraitUrls: 0,
    focusPortraitUrls: 0,
  };
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isLegacyBaicangPortraitAsset(value: unknown): boolean {
  if (!value) return false;
  if (Array.isArray(value)) return value.some(isLegacyBaicangPortraitAsset);
  return legacyAsset.test(String(value));
}

function isLegacyBaicangPortraitEntry(value: unknown): boolean {
  if (typeof value === "string") {
    return isLegacyBaicangPortraitAsset(value);
  }
  if (!isRecord(value)) return false;
  return (
    isLegacyBaicangPortraitAsset(value.id) ||
    isLegacyBaicangPortraitAsset(value.image) ||
    isLegacyBaicangPortraitAsset(value.cutoutImage) ||
    isLegacyBaicangPortraitAsset(value.imageUrl) ||
    isLegacyBaicangPortraitAsset(value.cutoutImageUrl) ||
    isLegacyBaicangPortraitAsset(value.portraitImageUrl) ||
    isLegacyBaicangPortraitAsset(value.portraitCutoutImageUrl)
  );
}

// Return the original subtree when nothing changed. Most saves contain no legacy
// portraits at all; avoid cloning every array and allocating a result per field.
function cleanArray(values: unknown[], stats: BaicangPortraitCleanupStats) {
  let next: unknown[] | undefined;
  for (let i = 0; i < values.length; i++) {
    const item = values[i];
    if (!item || typeof item !== "object") continue;
    const cleaned = cleanValue(item, stats);
    if (cleaned !== item) {
      next ??= values.slice();
      next[i] = cleaned;
    }
  }
  return next ?? values;
}

function cleanPortraitList(
  values: unknown[],
  key: "portraitVariants" | "portraitOptions",
  stats: BaicangPortraitCleanupStats,
) {
  let next: unknown[] | undefined;
  for (let i = 0; i < values.length; i++) {
    const item = values[i];
    if (isLegacyBaicangPortraitEntry(item)) {
      stats[key] += 1;
      next ??= values.slice(0, i);
      continue;
    }
    const cleaned = cleanValue(item, stats);
    if (!Object.is(cleaned, item)) next ??= values.slice(0, i);
    next?.push(cleaned);
  }
  return next ?? values;
}

function cleanRecord(record: JsonRecord, stats: BaicangPortraitCleanupStats) {
  let next: JsonRecord | undefined;
  for (const key of Object.keys(record)) {
    const value = record[key];
    let counter: keyof BaicangPortraitCleanupStats | undefined;
    switch (key) {
      case "activePortraitVariantId": case "portraitVariantId": counter = "portraitVariantRefs"; break;
      case "portraitImageUrl": case "portraitCutoutImageUrl": counter = "portraitUrls"; break;
      case "focusImageUrl": case "focusCutoutImageUrl": counter = "focusPortraitUrls"; break;
    }
    if (counter && isLegacyBaicangPortraitAsset(value)) {
      stats[counter] += 1;
      next ??= { ...record };
      delete next[key];
      continue;
    }
    if (!value || typeof value !== "object") continue;
    const cleaned = (key === "portraitVariants" || key === "portraitOptions") && Array.isArray(value)
      ? cleanPortraitList(value, key, stats)
      : cleanValue(value, stats);
    if (cleaned !== value) {
      next ??= { ...record };
      next[key] = cleaned;
    }
  }
  return next ?? record;
}

function cleanValue(value: unknown, stats: BaicangPortraitCleanupStats): unknown {
  if (Array.isArray(value)) return cleanArray(value, stats);
  if (isRecord(value)) return cleanRecord(value, stats);
  return value;
}

export function sanitizeBaicangPortraitVariantsInData<T>(
  data: T,
): BaicangPortraitCleanupResult<T> {
  const stats = createStats();
  const result = cleanValue(data, stats);
  return { data: result as T, changed: !Object.is(result, data), stats };
}
