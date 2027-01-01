import { useEffect, useMemo, useState } from "react";
import { GameScreenProps } from "./GameScreen.types";

type Inputs = Pick<GameScreenProps, "backgroundTasks" | "creatorPreviewSession">;

export function useBackgroundTaskPanel({ backgroundTasks, creatorPreviewSession }: Inputs) {
  const visibleBackgroundTasks = useMemo(
    () => backgroundTasks.filter(task => creatorPreviewSession || !task.mapExpansion),
    [backgroundTasks, creatorPreviewSession],
  );

  const sortedBackgroundTasks = useMemo(
    () =>
      [...visibleBackgroundTasks]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 8),
    [visibleBackgroundTasks],
  );

  const [backgroundTaskDockOpen, setBackgroundTaskDockOpen] = useState(false);

  useEffect(() => {
    const hasGeneratingTask = visibleBackgroundTasks.some((task) => task.status === "generating");
    if (!hasGeneratingTask) {
      setBackgroundTaskDockOpen(false);
    }
  }, [visibleBackgroundTasks]);

  const backgroundTaskStats = useMemo(
    () => ({
      generating: visibleBackgroundTasks.filter((task) => task.status === "generating").length,
      ready: visibleBackgroundTasks.filter((task) => task.status === "ready").length,
      failed: visibleBackgroundTasks.filter((task) => task.status === "failed").length,
    }),
    [visibleBackgroundTasks],
  );

  return { sortedBackgroundTasks, backgroundTaskDockOpen, setBackgroundTaskDockOpen, backgroundTaskStats };
}
