// A dialogue can be cancelled and retried on the very same hotspot. The
// request object owns its slot so a late finally cannot finish its successor.
export function createDialogueRequests(lifetime: AbortSignal) {
  let current: { hotspotId: string; signal: AbortSignal } | undefined;
  return {
    get current() { return current; },
    start(hotspotId: string, cancel: AbortSignal | undefined, onFinish: () => void) {
      if (current || lifetime.aborted || cancel?.aborted) return null;
      const signal = cancel ? AbortSignal.any([lifetime, cancel]) : lifetime;
      const request = { hotspotId, signal };
      current = request;
      const finish = () => {
        if (current !== request) return;
        current = undefined;
        signal.removeEventListener("abort", finish);
        if (!lifetime.aborted) onFinish();
      };
      signal.addEventListener("abort", finish, { once: true });
      return { signal, finish, isCurrent: () => current === request && !signal.aborted };
    },
  };
}
