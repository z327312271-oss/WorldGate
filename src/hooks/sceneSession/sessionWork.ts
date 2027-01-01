import { createDialogueRequests } from "./dialogueRequests";
import { createSessionSaveQueue } from "./sessionSaveQueue";

// Older saves can contain orphaned evaluation jobs. Never let them lock a conversation.
export function restoredBackgroundTasks<T extends { kind?: string; status?: string; mapExpansion?: unknown }>(tasks?: T[]): T[] {
  // A map review/producer belongs to the previous session, not the save. Keep
  // its inputs for explicit retry, but never restore the lock or spend on load.
  return tasks?.filter(task => task.kind !== "interaction_evaluation").slice(-12).map(task =>
    task.mapExpansion && task.status === "generating"
      ? { ...task, interruptedOnLoad: true, status: "failed", message: "上次开拓已中断。可以重试开拓，或收起后重新选择。重试可能产生接口费用。" }
      : task,
  ) ?? [];
}

// A reload can reuse every scene id and even the same save id. The lifetime
// of the play session, rather than any of those ids, owns pending work.
export function createSessionWork() {
  const saves = createSessionSaveQueue();
  function newScope() {
    const lifetime = new AbortController();
    return {
      lifetime,
      dialogue: createDialogueRequests(lifetime.signal),
      recovering: new Set<string>(),
      regionActions: new Set<string>(),
      images: new Set<string>(),
      failedImages: new Set<string>(),
      isCurrent: () => !lifetime.signal.aborted,
    };
  }
  let current = newScope();
  return {
    saves,
    capture: () => current,
    reset() {
      const previous = current;
      current = newScope();
      saves.reset();
      previous.lifetime.abort();
    },
  };
}
