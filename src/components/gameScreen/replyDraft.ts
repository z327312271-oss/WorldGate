import { useState, useSyncExternalStore, type SetStateAction } from "react";

// The screen owns the draft across composer mounts. Only the input and its
// send button subscribe. Submit, retry and rollback read it synchronously.
export function createReplyDraft() {
  let text = "";
  const listeners = new Set<() => void>();
  return {
    read: () => text,
    set(next: SetStateAction<string>) {
      const value = typeof next === "function" ? next(text) : next;
      if (value === text) return;
      text = value;
      listeners.forEach(notify => notify());
    },
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
  };
}

export type ReplyDraft = ReturnType<typeof createReplyDraft>;

export function useReplyDraft() {
  const [draft] = useState(createReplyDraft);
  return [draft, draft.set] as const;
}

export function useReplyText(draft: ReplyDraft) {
  return useSyncExternalStore(draft.subscribe, draft.read, draft.read);
}
