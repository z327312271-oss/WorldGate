/** The nightly model receives only fields still writable for this particular speaker. */
export interface NightlyInteractionInput {
  relationshipValue: number;
  fields: { id: string; label: string; value: number; step: number; description?: string }[];
}

export interface NightlyInteraction {
  significance: "normal" | "major";
  relationshipDelta: number;
  relationshipSummary: string;
  statusStepUpdates: { itemId: string; stepDelta: number }[];
}

function limitedDelta(n: unknown, limit: number) {
  return typeof n === "number" && Number.isSafeInteger(n) ? Math.max(-limit, Math.min(limit, n)) : 0;
}

// Recheck on load and before applying a draft. Do not accept legacy memory, rumor or location edits.
export function normalizeNightlyInteraction(raw?: Partial<NightlyInteraction>, allowed?: NightlyInteractionInput) {
  if (!raw) return;
  const significance = raw.significance === "major" ? "major" as const : "normal" as const;
  const relationshipDelta = limitedDelta(raw.relationshipDelta, significance === "major" ? 10 : 5);
  const relationshipSummary = typeof raw.relationshipSummary === "string"
    ? raw.relationshipSummary.trim().slice(0, 220) : "";
  const statusStepUpdates: NightlyInteraction["statusStepUpdates"] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw.statusStepUpdates) ? raw.statusStepUpdates : []) {
    const itemId = item?.itemId;
    if (typeof itemId !== "string" || !itemId || seen.has(itemId) ||
        (allowed && !allowed.fields.some(field => field.id === itemId))) continue;
    const stepDelta = limitedDelta(item.stepDelta, 3);
    if (!stepDelta) continue;
    seen.add(itemId);
    statusStepUpdates.push({ itemId, stepDelta });
  }
  if (!relationshipDelta && !relationshipSummary && !statusStepUpdates.length) return;
  return { significance, relationshipDelta, relationshipSummary, statusStepUpdates };
}
