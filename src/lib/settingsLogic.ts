type ParsedResolution = {
  width: number;
  height: number;
};

export const DEFAULT_PANORAMA_IMAGE_SIZE = "3840x1920";

export function parseResolutionSize(size: string): ParsedResolution | null {
  const match = String(size || "").trim().match(/^(\d+)x(\d+)$/);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

export function isPanoramaResolution(size: string): boolean {
  const parsed = parseResolutionSize(size);
  if (!parsed) return false;
  return Math.abs(parsed.width / parsed.height - 2) < 0.02;
}

export function selectAvailableValue(
  currentValue: string,
  availableValues: string[],
): string {
  if (availableValues.length === 0) return currentValue;
  if (currentValue === "gpt5.5" && availableValues.includes("gpt-5.5")) {
    return "gpt-5.5";
  }
  if (currentValue === "image2" && availableValues.includes("gpt-image-2")) {
    return currentValue;
  }
  return availableValues.includes(currentValue)
    ? currentValue
    : availableValues[0];
}
