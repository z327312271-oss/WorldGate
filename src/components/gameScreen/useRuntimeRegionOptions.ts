import { useState } from "react";
import type { MapPortalDirection } from "../../types/game";

export function useRuntimeRegionOptions() {
  const [runtimeRegionSize, setRuntimeRegionSize] = useState<3 | 5 | 7>(3);

  const [runtimeRegionLocationDescriptions, setRuntimeRegionLocationDescriptions] = useState<string[]>(
    () => Array.from({ length: 3 }, () => ""),
  );

  const [runtimeRegionAdvancedOpen, setRuntimeRegionAdvancedOpen] = useState(false);

  const [runtimeRegionExpansionMode, setRuntimeRegionExpansionMode] = useState<
    "normal" | "adjacent" | "child"
  >("normal");

  const [runtimeRegionTargetGrid, setRuntimeRegionTargetGrid] = useState<{
    gridX: number;
    gridY: number;
  } | null>(null);

  const [runtimeRegionPortalDirection, setRuntimeRegionPortalDirection] =
    useState<MapPortalDirection>("down");

  const [runtimeRegionChildSpaceName, setRuntimeRegionChildSpaceName] = useState("");

  const [runtimeRegionPortalLabel, setRuntimeRegionPortalLabel] = useState("向下探索");

  const [runtimeRegionPortalVisibleFeature, setRuntimeRegionPortalVisibleFeature] =
    useState("向下延伸的石阶或楼梯");

  return { runtimeRegionSize, setRuntimeRegionSize, runtimeRegionLocationDescriptions, setRuntimeRegionLocationDescriptions, runtimeRegionAdvancedOpen, setRuntimeRegionAdvancedOpen, runtimeRegionExpansionMode, setRuntimeRegionExpansionMode, runtimeRegionTargetGrid, setRuntimeRegionTargetGrid, runtimeRegionPortalDirection, setRuntimeRegionPortalDirection, runtimeRegionChildSpaceName, setRuntimeRegionChildSpaceName, runtimeRegionPortalLabel, setRuntimeRegionPortalLabel, runtimeRegionPortalVisibleFeature, setRuntimeRegionPortalVisibleFeature };
}
