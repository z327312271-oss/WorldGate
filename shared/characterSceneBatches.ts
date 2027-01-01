export const CHARACTER_IMAGE_BATCH_LIMIT = 3;

export function splitCharacterImageBatches<T>(items: readonly T[]): T[][] {
  const count = Math.ceil(items.length / CHARACTER_IMAGE_BATCH_LIMIT);
  if (!count) return [];
  const size = Math.floor(items.length / count);
  const extra = items.length % count;
  let offset = 0;
  return Array.from({ length: count }, (_, index) => {
    const next = offset + size + (index < extra ? 1 : 0);
    const batch = items.slice(offset, next);
    offset = next;
    return batch;
  });
}

// Edges are pairwise, not transitive: A-B and B-C still allow A and C together.
export function selectCompatibleCharacterStates<T extends { id: string; conflictingStateIds?: string[] }>(
  ordered: readonly T[],
): T[] {
  const selected: T[] = [];
  for (const item of ordered) {
    if (!selected.some(other => other.id === item.id || other.conflictingStateIds?.includes(item.id) || item.conflictingStateIds?.includes(other.id)))
      selected.push(item);
  }
  return selected;
}
