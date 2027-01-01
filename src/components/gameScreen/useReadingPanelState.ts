import { useRef, useState } from "react";
import { isCompactViewport } from "./hudLayout";

export function useReadingPanelState() {
  const [streamCollapsed, setStreamCollapsed] = useState(() => isCompactViewport());

  const [isMobileViewport, setIsMobileViewport] = useState(false);

  const streamScrollRef = useRef<HTMLDivElement | null>(null);

  const streamShouldStickToBottomRef = useRef(true);

  return { streamCollapsed, setStreamCollapsed, isMobileViewport, setIsMobileViewport, streamScrollRef, streamShouldStickToBottomRef };
}
