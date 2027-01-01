// Capture only the inputs used to attach a region. Writing its recovery point
// can yield to movement, dialogue, or another completed background task.
// Reuse the expensive result when only unrelated UI/save metadata changed.
export function stageRegionCommit<Base extends object, Result>(
  readBase: () => Base,
  attach: (base: Base) => Result,
) {
  const base = readBase();
  const snapshot = attach(base);
  return {
    snapshot,
    forPublication() {
      const live = readBase();
      for (const key in base) {
        if (base[key] !== live[key]) return attach(live);
      }
      return snapshot;
    },
  };
}
