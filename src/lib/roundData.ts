import type { RoundData } from "../types/game";

export function getCurrentImageIndex(
  roundData: RoundData | null,
  segmentIndex: number,
): number {
  if (!roundData) return 0;

  for (let i = segmentIndex; i >= 0; i--) {
    const imageIndex = roundData.segments[i]?.imageIndex;
    if (imageIndex !== undefined) return imageIndex;
  }

  return 0;
}

export function getRoundImageUrl(
  roundData: RoundData | null,
  imageIndex: number,
): string {
  if (!roundData?.images) return "";
  return roundData.images[imageIndex] || "";
}

export function getRoundText(roundData: RoundData, separator: string): string {
  return roundData.segments.map((segment) => segment.text).join(separator);
}
