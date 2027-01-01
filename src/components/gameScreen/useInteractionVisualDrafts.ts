import { useState } from "react";

export function useInteractionVisualDrafts() {
  const [visualOverrideInput, setVisualOverrideInput] = useState("");

  const [visualOverrideStatus, setVisualOverrideStatus] = useState<{
    state: "idle" | "generating" | "done" | "error";
    message?: string;
  }>({ state: "idle" });

  return { visualOverrideInput, setVisualOverrideInput, visualOverrideStatus, setVisualOverrideStatus };
}
