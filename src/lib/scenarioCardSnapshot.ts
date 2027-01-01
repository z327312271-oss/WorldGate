import type { Scenario } from "../types/game";

// Scenario data is a JSON tree. Copy containers only, sharing immutable strings
// (especially inline images) across snapshots.
function copyTree(value: any): any {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(copyTree);
  const copy = { ...value };
  for (const key of Object.keys(value)) {
    const child = value[key];
    if (child && typeof child === "object") copy[key] = copyTree(child);
  }
  return copy;
}

function equalTree(value: any, prior: any): boolean {
  if (value === prior) return true;
  if (!value || !prior || typeof value !== "object" || typeof prior !== "object") return false;
  if (Array.isArray(value)) {
    if (!Array.isArray(prior) || value.length !== prior.length) return false;
    for (let i = 0; i < value.length; i++) if (!equalTree(value[i], prior[i])) return false;
    return true;
  }
  const keys = Object.keys(value);
  if (Array.isArray(prior) || keys.length !== Object.keys(prior).length) return false;
  for (const key of keys) {
    if (!Object.hasOwn(prior, key) || !equalTree(value[key], prior[key])) return false;
  }
  return true;
}

// Usually the same private snapshot. Reloads and cloned views can produce
// different references for identical display data, including legacy defaults.
export function sameCardView(prior: Scenario, current: Scenario | undefined): boolean {
  return equalTree(prior, current);
}

export function copyCard(card: Scenario): Scenario {
  return copyTree(card);
}

// The editor may mutate a previously saved object. Keep its private snapshot
// separate. Only explicit one-project operations can skip inspecting siblings.
const snapshots = new WeakMap<Scenario, Scenario>();
export function rememberCard(editor: Scenario, snapshot: Scenario) {
  snapshots.set(editor, snapshot);
}

export function initialCard(editor: Scenario): Scenario {
  return snapshots.get(editor) ?? captureCard(editor);
}

export function captureCard(editor: Scenario, changedId?: string): Scenario {
  const prior = snapshots.get(editor);
  if (prior && changedId !== undefined && editor.id !== changedId && prior.id === editor.id) return prior;
  if (prior && equalTree(editor, prior)) return prior;
  const snapshot = copyCard(editor);
  snapshots.set(editor, snapshot);
  return snapshot;
}

// Redraw and entrance calibration publish a whole list after awaiting a save.
// Capture every card, including revisions and order. Reuse unmodified baselines
// without constructing two library-sized strings on the UI thread.
export function guardLibraryPublication(library: Scenario[]) {
  const before = library.map(card => {
    const prior = snapshots.get(card);
    return prior && equalTree(card, prior) ? prior : copyCard(card);
  });
  return (current: Scenario[]) => current.length === before.length &&
    current.every((card, index) => equalTree(card, before[index]));
}
