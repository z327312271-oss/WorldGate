export const CREATOR_REGIONS_PER_REQUEST = 3;

export function groupCreatorRegions<T>(regions: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(regions.length / CREATOR_REGIONS_PER_REQUEST) },
    (_, index) => regions.slice(index * CREATOR_REGIONS_PER_REQUEST, (index + 1) * CREATOR_REGIONS_PER_REQUEST));
}

export function assertCreatorRegionRequest(regions: any[], knownRegions?: any[]) {
  if (!Array.isArray(regions) || !regions.length || regions.length > CREATOR_REGIONS_PER_REQUEST
    || regions.some(region => typeof region?.id !== "string" || !region.id.trim())
    || new Set(regions.map(region => region.id)).size !== regions.length
    || knownRegions && regions.some(region => !knownRegions.some(known => known.id === region.id))) {
    throw new Error("每次请求必须包含1至3个不同的已确认区域。");
  }
}
