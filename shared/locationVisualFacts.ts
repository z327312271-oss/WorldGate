import type { ScenarioLocationVisualFacts } from "../src/types/game";

function cleanText(value: unknown, maxLength: number) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function cleanList(value: unknown, maxLength: number) {
  return Array.isArray(value)
    ? value.map((item) => cleanText(item, maxLength)).filter(Boolean)
    : [];
}

export function normalizeScenarioLocationVisualFacts(
  value: unknown,
): ScenarioLocationVisualFacts | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  const visualFacts: ScenarioLocationVisualFacts = {
    spaceType: cleanText(source.spaceType, 160) || undefined,
    viewpoint: cleanText(source.viewpoint, 260) || undefined,
    viewFocus: cleanText(source.viewFocus, 300) || undefined,
    visibleStructure: cleanList(source.visibleStructure, 220),
    visibleObjects: cleanList(source.visibleObjects, 160),
    visibleContinuation: cleanText(source.visibleContinuation, 320) || undefined,
  };
  if (!visualFacts.visibleStructure?.length) delete visualFacts.visibleStructure;
  if (!visualFacts.visibleObjects?.length) delete visualFacts.visibleObjects;
  return Object.values(visualFacts).some(Boolean) ? visualFacts : undefined;
}
