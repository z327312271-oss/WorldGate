export type RegionEntrances = {
  parentRegionId?: string;
  parentRegionIds?: string[];
};

/** The scalar remains the primary layout anchor for legacy saves, not an entrance limit. */
export function regionParentIds(region: RegionEntrances | null | undefined): string[] {
  return [...new Set([region?.parentRegionId, ...(Array.isArray(region?.parentRegionIds) ? region.parentRegionIds : [])]
    .filter((id): id is string => typeof id === "string" && Boolean(id.trim())))];
}

export function setRegionParentIds<T extends RegionEntrances>(region: T, ids: string[]): T {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length) region.parentRegionId = unique[0];
  else if (region.parentRegionId !== "") delete region.parentRegionId;
  if (unique.length > 1) region.parentRegionIds = unique;
  else delete region.parentRegionIds;
  return region;
}
