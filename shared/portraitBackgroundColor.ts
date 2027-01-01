type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as UnknownRecord
    : null;
}

function normalizeChannel(value: unknown) {
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? Math.max(0, Math.min(255, Math.round(numeric)))
    : null;
}

export function normalizePortraitBackgroundColorHex(value: unknown) {
  const text = String(value || "").trim();
  const short = text.match(/^#([0-9a-f]{3})$/i);
  if (short) {
    return `#${short[1].split("").map((digit) => `${digit}${digit}`).join("")}`.toUpperCase();
  }
  const full = text.match(/^#([0-9a-f]{6})$/i);
  return full ? `#${full[1].toUpperCase()}` : "";
}

function rgbRecordToHex(value: unknown) {
  const record = asRecord(value);
  if (!record) return "";
  const red = normalizeChannel(record.r);
  const green = normalizeChannel(record.g);
  const blue = normalizeChannel(record.b);
  if (red === null || green === null || blue === null) return "";
  return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

export function resolvePortraitBackgroundColorHex(cutoutMeta: unknown) {
  const meta = asRecord(cutoutMeta);
  if (!meta) return "";
  const borderSampling = asRecord(meta.borderSampling);
  const keyColorSelection = asRecord(meta.keyColorSelection);
  const clusters = Array.isArray(meta.clusters) ? meta.clusters : [];
  return normalizePortraitBackgroundColorHex(meta.fixedBackgroundColor)
    || normalizePortraitBackgroundColorHex(borderSampling?.expectedBackgroundColor)
    || normalizePortraitBackgroundColorHex(keyColorSelection?.requestedHex)
    || rgbRecordToHex(meta.detectedBackgroundColor)
    || rgbRecordToHex(clusters[0]);
}
