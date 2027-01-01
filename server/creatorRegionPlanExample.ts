// Fictional source data teaches scale and references without seeding a real world's geography.
export const CREATOR_REGION_EXAMPLE_INPUT = "已确认的虚构资料：岚汀城仅含旧港、北坡书院、地下潮汐洞。旧港是河口仓储交易区，砖石仓库与拱廊沿岸分布；北坡书院是山坡院落式木构修学建筑群；潮汐洞是无固定建筑的海蚀洞。旧港与书院双向通行，潮汐洞通过旧港进入。数量自动。";
export const CREATOR_REGION_EXAMPLE = {
  conflict: null,
  regions: [
    { id: "r_port", name: "旧港", description: "河口港湾的仓储与交易区。", visualGuide: "河口港湾沿岸分布砖石仓库与连续拱廊。", type: "market", mapSpaceId: "map_space_surface", gridX: 0, gridY: 0, connectedRegionIds: ["r_school"], plannedLocationCount: 4, sceneFunctions: ["仓储", "交易"], order: 0 },
    { id: "r_school", name: "北坡书院", description: "山坡上的修学建筑群。", visualGuide: "院落式木构建筑群与山林相接。", type: "landmark", mapSpaceId: "map_space_surface", gridX: 0, gridY: -1, connectedRegionIds: ["r_port"], plannedLocationCount: 3, sceneFunctions: ["讲学", "阅读"], order: 1 },
    { id: "r_cave", name: "地下潮汐洞", description: "从旧港进入的潮汐海蚀洞穴区。", visualGuide: "受潮水影响的海蚀洞穴，没有固定建筑。", type: "underground", mapSpaceId: "s_caves", gridX: 0, gridY: 0, connectedRegionIds: [], parentRegionId: "r_port", plannedLocationCount: 3, sceneFunctions: ["洞穴通行", "潮汐观测"], order: 2 },
  ],
  mapSpaces: [
    { id: "map_space_surface", name: "岚汀城地表", kind: "surface" },
    { id: "s_caves", name: "地下洞穴", kind: "underground", parentSpaceId: "map_space_surface", parentRelation: "below" },
  ],
  evidence: ["r_port", "r_school", "r_cave"].map(regionId => ({
    regionId, basis: "user", sourceUrls: [], supportedFields: ["identity", "visualGuide", "connections"],
    uncertainties: [], note: "身份、风貌和通路来自给定虚构资料。",
  })),
  notes: ["格子位置仅作游戏排版；场景功能与数量为规划建议。"],
};

export const CREATOR_REGION_CATALOG_EXAMPLE = {
  conflict: null,
  regions: CREATOR_REGION_EXAMPLE.regions.map(region => ({
    id: region.id, name: region.name, mapSpaceId: region.mapSpaceId, scope: region.description,
  })),
  mapSpaces: CREATOR_REGION_EXAMPLE.mapSpaces,
  evidence: CREATOR_REGION_EXAMPLE.evidence,
  notes: ["地表两个区域、地下一个区域，房间留给后续场景设计。"],
};
