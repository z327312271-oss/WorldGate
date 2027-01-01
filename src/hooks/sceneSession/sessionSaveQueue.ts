// Each play session owns its writes and its debounce timer. A transaction already
// sent to storage can finish after reset, but it no longer owns the active slot.
export function createSessionSaveQueue() {
  let generation = 0;
  let tail = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancelTimer() {
    clearTimeout(timer);
    timer = undefined;
  }

  function reset() {
    cancelTimer();
    generation++;
    tail = Promise.resolve();
  }

  function schedule(delay: number, save: () => void) {
    cancelTimer();
    timer = setTimeout(() => {
      timer = undefined;
      save();
    }, delay);
  }

  function enqueue<T>(write: () => Promise<T | null>, commit: (value: T) => void, fail: (error: unknown) => void) {
    const session = generation;
    const result = tail.then(async () => {
      if (session !== generation) return null;
      try {
        const value = await write();
        if (session !== generation || value === null) return null;
        commit(value);
        return value;
      } catch (error) {
        if (session !== generation) return null;
        fail(error);
        throw error;
      }
    });
    // The caller receives the error. It must not prevent a later retry.
    tail = result.then(() => undefined, () => undefined);
    return result;
  }

  return { reset, schedule, cancelTimer, enqueue };
}
