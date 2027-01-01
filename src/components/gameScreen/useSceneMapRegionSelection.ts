import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";

type Inputs = {
  regionIdsWithMapNodesKey: string;
  setSceneMapRegionId: Dispatch<SetStateAction<string | null>>;
  fallbackSceneMapRegionId: string | null;
  currentRegionId: string | null;
  setSelectedSceneMapNodeId: Dispatch<SetStateAction<string | null>>;
  currentMapNodeId: string | null;
};

export function useSceneMapRegionSelection({ regionIdsWithMapNodesKey, setSceneMapRegionId, fallbackSceneMapRegionId, currentRegionId, setSelectedSceneMapNodeId, currentMapNodeId }: Inputs) {
  const previousCurrentRegionIdRef = useRef<string | null>(null);

  useEffect(() => {
    const validRegionIds = new Set(regionIdsWithMapNodesKey.split("|").filter(Boolean));
    setSceneMapRegionId((current) =>
      current && validRegionIds.has(current) ? current : fallbackSceneMapRegionId,
    );
  }, [fallbackSceneMapRegionId, regionIdsWithMapNodesKey]);

  useEffect(() => {
    const previousRegionId = previousCurrentRegionIdRef.current;
    previousCurrentRegionIdRef.current = currentRegionId;
    if (previousRegionId === currentRegionId || !currentRegionId) {
      return;
    }
    const validRegionIds = new Set(regionIdsWithMapNodesKey.split("|").filter(Boolean));
    if (validRegionIds.has(currentRegionId)) {
      setSceneMapRegionId(currentRegionId);
    }
  }, [currentRegionId, regionIdsWithMapNodesKey]);

  useEffect(() => {
    setSelectedSceneMapNodeId(null);
  }, [currentMapNodeId]);
}
