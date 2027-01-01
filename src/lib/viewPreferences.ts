// Optional view hints only. Snapshots and saves must report write failures.
export function readTabView(key: string) {
  try { return sessionStorage.getItem(key); }
  catch { return null; }
}

export function rememberTabView(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch { /* The current view still works without refresh recovery. */ }
}
