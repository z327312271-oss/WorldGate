/** Numeric world layers survive individual map tiles, portals and interior spaces. */
type Space = { id: string; name: string; kind: string; parentSpaceId?: string | null; layer?: number; layerName?: string };
export const layerNumber = (n: number) => `${n > 0 ? "+" : ""}${n} 层`;
export const spaceLabel = (s: Space) => s.kind === "interior" ? `${[layerNumber(s.layer ?? 0), s.layerName].filter(Boolean).join(" · ")} › ${s.name}`
  : [layerNumber(s.layer ?? 0), s.layerName].filter(Boolean).join(" · ");
export function draftLayers(plan = "") {
  const layers = new Map<number, string>();
  for (const match of plan.matchAll(/^#{1,6}\s*(?:第\s*)?([+-]?\d+)\s*层(?:\s*[｜|：:]\s*(.*?))?\s*$/gm)) {
    const n = Number(match[1]);
    if (Number.isSafeInteger(n)) layers.set(n, (match[2] || "").trim());
  }
  return layers;
}
export function interviewPlan(interview: unknown): string {
  return interview && typeof interview === "object" && "plan" in interview && typeof interview.plan === "string" ? interview.plan : "";
}
export function worldLayers<T extends Space>(spaces: readonly T[], plan = ""): Array<T & { layer: number; layerName: string }> {
  const headings = draftLayers(plan), numbers = new Map<string, number>();
  const ids = new Map(spaces.map(s => [s.id, s]));
  for (const s of spaces) {
    if (s.kind === "surface") numbers.set(s.id, 0);
    else if (Number.isSafeInteger(s.layer)) numbers.set(s.id, s.layer!);
    else if (s.kind !== "interior") {
      const heading = [...headings].find(([, name]) => name && name === s.name);
      const numbered = s.name.match(/^([+-]?\d+)\s*层$/);
      if (heading) numbers.set(s.id, heading[0]);
      else if (numbered && Number.isSafeInteger(Number(numbered[1]))) numbers.set(s.id, Number(numbered[1]));
    }
  }
  const visit = (s: T, seen = new Set<string>()): number => {
    if (numbers.has(s.id)) return numbers.get(s.id)!;
    if (seen.has(s.id)) return 0;
    seen.add(s.id);
    const p = ids.get(s.parentSpaceId || "");
    const base = p ? visit(p, seen) : 0;
    let n = base + (s.kind === "upper" ? 1 : s.kind === "underground" ? -1 : 0);
    if (s.kind === "special") { n = -1; while (headings.has(n) || [...numbers.values()].includes(n)) n--; }
    numbers.set(s.id, n);
    return n;
  };
  spaces.forEach(s => visit(s));
  const names = new Map(headings);
  for (const s of spaces) if (s.kind !== "interior" && s.layerName !== undefined) names.set(visit(s), s.layerName);
  for (const s of spaces) if (s.kind !== "interior" && !names.has(visit(s)) && !/^[+-]?\d+\s*层$/.test(s.name)) names.set(visit(s), s.name);
  return spaces.map(s => ({ ...s, layer: visit(s), layerName: names.get(visit(s)) || "" }));
}
