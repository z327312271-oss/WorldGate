// Only explicit toolbar toggles change defaults. Search, previews and sleep are temporary.
type MapPreference = "characterPins" | "dayNight";
const memory = new Map<MapPreference, boolean>();
const key = (pref: MapPreference) => `world-gate:atlas:${pref}`;

export function readMapPreference(pref: MapPreference): boolean {
  if (memory.has(pref)) return memory.get(pref)!;
  try {
    const value = localStorage.getItem(key(pref));
    if (value === "0" || value === "1") return value === "1";
  } catch { /* Storage can be disabled. */ }
  return true;
}

export function saveMapPreference(pref: MapPreference, value: boolean) {
  memory.set(pref, value);
  try {
    localStorage.setItem(key(pref), value ? "1" : "0");
    memory.delete(pref);
  } catch { /* Retain the preference for this session even when quota is full. */ }
  return value;
}
