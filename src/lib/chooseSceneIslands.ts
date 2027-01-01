/** Candidates are in tie-break order. An edge in either direction is sufficient. */
type Candidate = { id: string; conflictingStateIds: string[]; priority?: boolean };

export function chooseSceneIslands<T extends Candidate>(ordered: T[]): T[] {
  if (ordered.length < 2) return ordered;
  const edges = ordered.map(() => new Set<number>());
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i];
    for (let j = 0; j < i; j++) {
      const b = ordered[j];
      if (a.id === b.id || a.conflictingStateIds.includes(b.id) || b.conflictingStateIds.includes(a.id)) {
        edges[i].add(j);
        edges[j].add(i);
      }
    }
  }

  const available = new Set(ordered.keys());
  const chosen = new Set<number>();
  // Reserve the conversation first, then overdue turns. Never reserve two
  // overlapping drawings, not even when both people are talking.
  for (const i of available) {
    if (!ordered[i].priority) continue;
    chosen.add(i);
    available.delete(i);
    for (const j of edges[i]) available.delete(j);
  }

  for (const start of available) {
    const group = [start];
    available.delete(start);
    for (const i of group) {
      for (const j of edges[i]) if (available.delete(j)) group.push(j);
    }
    group.sort((a, b) => a - b);
    if (group.length > 18) {
      // Unusually large user-made crowds: never run an exponential search.
      group.sort((a, b) => edges[a].size - edges[b].size);
      for (const i of group) if (![...edges[i]].some(j => chosen.has(j))) chosen.add(i);
      continue;
    }
    let best: number[] = [];
    function visit(left: number[], kept: number[]) {
      if (left.length + kept.length <= best.length) return;
      if (!left.length) { best = kept; return; }
      const [i, ...rest] = left;
      // Include first: identical counts favor the earlier (longer waiting) person.
      visit(rest.filter(j => !edges[i].has(j)), [...kept, i]);
      visit(rest, kept);
    }
    visit(group, []);
    for (const i of best) chosen.add(i);
  }
  return ordered.filter((_, i) => chosen.has(i));
}
