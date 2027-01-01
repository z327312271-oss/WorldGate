export type HotspotDistanceBand = "near" | "mid" | "far" | "unknown";

export function hotspotDistanceHintPrompt(enabled: unknown) {
  if (enabled !== true) return "";
  return `Additional output fields for each existing placement:
- distanceBand: "near", "mid", "far", or "unknown".
- distanceConfidence: a number from 0 to 1.
Estimate the relative viewing distance of the target at the center of its returned rectangle in the generated panorama. Compare visible targets within this same scene; these categories are not meters.
Use "unknown" with low confidence when the target depth cannot be judged. Do not infer a doorway's distance from the building visible far behind it.
Keep the original target identities, placement rules, visible evidence and rectangle requirements unchanged. Do not add targets for this annotation.`;
}

export function normalizeHotspotDistanceHint(raw: unknown) {
  if (!raw || typeof raw !== "object") return {};
  const value = raw as { distanceBand?: unknown; distanceConfidence?: unknown };
  if (typeof value.distanceBand !== "string" || !["near", "mid", "far", "unknown"].includes(value.distanceBand)) return {};
  if (typeof value.distanceConfidence !== "number" || !Number.isFinite(value.distanceConfidence)) return {};
  return {
    distanceBand: value.distanceBand as HotspotDistanceBand,
    distanceConfidence: Math.max(0, Math.min(1, value.distanceConfidence)),
  };
}
