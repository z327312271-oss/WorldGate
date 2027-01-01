import { useRef, useState } from "react";
import { RegionCornerWorld } from "./panoramaGeometry";
import { SelectionRect, RegionDraft } from "./regionCapture";

export function useRegionSelectionState() {
  const [tool, setTool] = useState<"rect" | "lasso">("rect");
  const [regionSelectMode, setRegionSelectMode] = useState(false);

  const [regionDragRect, setRegionDragRect] = useState<SelectionRect | null>(null);

  const [regionDraft, setRegionDraft] = useState<RegionDraft | null>(null);

  const [regionCaptureError, setRegionCaptureError] = useState<string | null>(null);

  const regionDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    points?: { x: number; y: number }[];
  } | null>(null);

  const regionWorldRef = useRef<RegionCornerWorld>({});

  return { tool, setTool, regionSelectMode, setRegionSelectMode, regionDragRect, setRegionDragRect, regionDraft, setRegionDraft, regionCaptureError, setRegionCaptureError, regionDragRef, regionWorldRef };
}
