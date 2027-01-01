import { useRef, useState } from "react";

export function useHotspotPointerState() {
  const [hoveredHotspotId, setHoveredHotspotId] = useState<string | null>(null);

  const [hotspotDragId, setHotspotDragId] = useState<string | null>(null);

  const hotspotDragRef = useRef<{
    pointerId: number;
    hotspotId: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    originYaw?: number;
    originPitch?: number;
    startedAt: number;
    moved: boolean;
  } | null>(null);

  return { hoveredHotspotId, setHoveredHotspotId, hotspotDragId, setHotspotDragId, hotspotDragRef };
}
