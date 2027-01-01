import type {
  ScenarioPresetLocation,
  ScenarioPresetLocationOpeningMode,
  ScenarioPresetLocationOpeningPriority,
  ScenarioPresetLocationRole,
} from "../types/game";

export type ResolvedOpeningGenerationMode = Exclude<
  ScenarioPresetLocationOpeningMode,
  "auto"
>;

export type OpeningWorldPlanLocation = {
  locationId: string;
  name: string;
  role: ScenarioPresetLocationRole;
  openingMode: ScenarioPresetLocationOpeningMode;
  resolvedMode: ResolvedOpeningGenerationMode;
  openingPriority: ScenarioPresetLocationOpeningPriority;
  shouldPrebuild: boolean;
  reason: string;
  connectionIds: string[];
  connectionNames: string[];
  interactionFocus?: string;
  navigationHint?: string;
};

export type OpeningWorldPlan = {
  startLocationId?: string;
  summary: {
    totalLocations: number;
    plannedLocations: number;
    naturalPanoramaCount: number;
    statePackageCount: number;
    seedOnlyCount: number;
    coreCount: number;
    nearbyCount: number;
    optionalCount: number;
  };
  locations: OpeningWorldPlanLocation[];
  warnings: string[];
};

const MAX_RECOMMENDED_OPENING_LOCATIONS = 12;

const navigationRoles = new Set<ScenarioPresetLocationRole>([
  "start",
  "transit",
  "safe",
  "landmark",
  "other",
]);

const navigationPattern =
  /street|road|alley|lane|corridor|passage|bridge|stairs|elevator|platform|plaza|square|entrance|exit|route|path|hub|街|路|道路|街道|小巷|巷道|走廊|通道|桥|楼梯|台阶|电梯|站台|平台|广场|入口|出口|岔路|路牌|远景|通往|路线|枢纽/i;

function cleanText(value: unknown, maxLength = 2000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function getLocationRole(location: ScenarioPresetLocation): ScenarioPresetLocationRole {
  return location.role || "other";
}

function getOpeningMode(
  value: unknown,
): ScenarioPresetLocationOpeningMode {
  return value === "natural_panorama" ||
    value === "state_package" ||
    value === "seed_only" ||
    value === "auto"
    ? value
    : "auto";
}

function getOpeningPriority(
  value: unknown,
): ScenarioPresetLocationOpeningPriority | undefined {
  return value === "core" || value === "nearby" || value === "optional"
    ? value
    : undefined;
}

function getConnectionIds(location: ScenarioPresetLocation, locations: ScenarioPresetLocation[]) {
  const ids = new Set(location.connections || []);
  locations.forEach((candidate) => {
    if (candidate.connections?.includes(location.id)) {
      ids.add(candidate.id);
    }
  });
  ids.delete(location.id);
  return Array.from(ids);
}

function inferPriority(
  location: ScenarioPresetLocation,
  index: number,
  startLocationId: string | undefined,
  directStartConnectionIds: Set<string>,
): ScenarioPresetLocationOpeningPriority {
  const explicit = getOpeningPriority(location.openingPriority);
  if (explicit) return explicit;
  if (location.id === startLocationId || location.role === "start" || index === 0) {
    return "core";
  }
  if (directStartConnectionIds.has(location.id)) return "nearby";
  return "optional";
}

function inferMode(
  location: ScenarioPresetLocation,
  connectionCount: number,
): { mode: ResolvedOpeningGenerationMode; reason: string } {
  const explicit = getOpeningMode(location.openingMode);
  if (explicit !== "auto") {
    return {
      mode: explicit,
      reason:
        explicit === "seed_only"
          ? "作者指定这个地点先只作为世界种子，不进入第一期开局生成。"
          : explicit === "state_package"
            ? "作者指定这个地点需要重互动状态包。"
            : "作者指定这个地点作为轻互动全景场景。",
    };
  }

  const role = getLocationRole(location);
  const text = [
    location.name,
    location.description,
    location.interactionFocus,
    location.navigationHint,
  ]
    .filter(Boolean)
    .join(" ");

  if (role === "start") {
    return {
      mode: "natural_panorama",
      reason: "起点默认先作为轻互动全景，让玩家立即进入并保留后台识别静态热点的空间。",
    };
  }

  if (navigationPattern.test(text) || connectionCount >= 3) {
    return {
      mode: "natural_panorama",
      reason:
        connectionCount >= 3
          ? "这个地点连接较多，更适合作为选路和观察用的地图枢纽。"
          : "描述更像街道、通道、平台、入口或路线节点。",
    };
  }

  if (navigationRoles.has(role)) {
    return {
      mode: "natural_panorama",
      reason: "地点类型更偏通行、地标、安全区或普通已知地点。",
    };
  }

  return {
    mode: "natural_panorama",
    reason: "自动模式默认优先轻互动；普通人物、物品、机关和线索可在全景完成后由轻互动识别补热点。",
  };
}

function makeConnectionNames(connectionIds: string[], byId: Map<string, ScenarioPresetLocation>) {
  return connectionIds
    .map((id) => byId.get(id)?.name)
    .filter(Boolean) as string[];
}

export function buildOpeningWorldPlan(
  locations: ScenarioPresetLocation[],
): OpeningWorldPlan {
  const normalizedLocations = Array.isArray(locations) ? locations : [];
  const byId = new Map(normalizedLocations.map((location) => [location.id, location]));
  const startLocation =
    normalizedLocations.find((location) => location.role === "start") ||
    normalizedLocations[0];
  const directStartConnectionIds = startLocation
    ? new Set(getConnectionIds(startLocation, normalizedLocations))
    : new Set<string>();

  const plannedBase = normalizedLocations.map((location, index) => {
    const connectionIds = getConnectionIds(location, normalizedLocations).filter((id) =>
      byId.has(id),
    );
    const inferredMode = inferMode(location, connectionIds.length);
    const openingMode = getOpeningMode(location.openingMode);
    const openingPriority = inferPriority(
      location,
      index,
      startLocation?.id,
      directStartConnectionIds,
    );
    return {
      location,
      index,
      connectionIds,
      connectionNames: makeConnectionNames(connectionIds, byId),
      openingMode,
      openingPriority,
      resolvedMode: inferredMode.mode,
      reason: inferredMode.reason,
    };
  });

  const sortedForRecommendation = [...plannedBase].sort((a, b) => {
    const rank = (item: (typeof plannedBase)[number]) => {
      if (item.location.id === startLocation?.id) return 0;
      if (item.openingPriority === "core") return 1;
      if (directStartConnectionIds.has(item.location.id)) return 2;
      if (item.openingPriority === "nearby") return 3;
      if (item.resolvedMode === "state_package") return 4;
      return 5;
    };
    return rank(a) - rank(b) || a.index - b.index;
  });

  const shouldPrebuildById = new Map<string, boolean>();
  const inclusionReasonById = new Map<string, string>();
  let plannedCount = 0;

  sortedForRecommendation.forEach((item) => {
    const isSeedOnly = item.resolvedMode === "seed_only";
    const isCore =
      item.location.id === startLocation?.id || item.openingPriority === "core";
    const isNearby =
      directStartConnectionIds.has(item.location.id) ||
      item.openingPriority === "nearby";
    let include = false;
    let reason = "";

    if (isSeedOnly) {
      include = false;
      reason = "保留为世界种子，暂不生成成开局场景。";
    } else if (isCore) {
      include = true;
      reason = "核心地点，建议第一版开局就生成。";
    } else if (isNearby) {
      include = true;
      reason = "靠近起点或被标记为附近地点，建议进入第一版开局。";
    } else {
      include = false;
      reason = "距离开局较远或优先级较低，先作为后续探索种子。";
    }

    if (include && !isCore && plannedCount >= MAX_RECOMMENDED_OPENING_LOCATIONS) {
      include = false;
      reason = "超过第一版开局推荐生成数量，先作为后续探索种子。";
    }

    if (include) {
      plannedCount += 1;
    }

    shouldPrebuildById.set(item.location.id, include);
    inclusionReasonById.set(item.location.id, reason);
  });

  const planLocations: OpeningWorldPlanLocation[] = plannedBase.map((item) => {
    const shouldPrebuild = shouldPrebuildById.get(item.location.id) || false;
    const inclusionReason = inclusionReasonById.get(item.location.id) || "";
    return {
      locationId: item.location.id,
      name: item.location.name,
      role: getLocationRole(item.location),
      openingMode: item.openingMode,
      resolvedMode: item.resolvedMode,
      openingPriority: item.openingPriority,
      shouldPrebuild,
      reason: shouldPrebuild
        ? `${inclusionReason} ${item.reason}`
        : `${inclusionReason} ${item.reason}`,
      connectionIds: item.connectionIds,
      connectionNames: item.connectionNames,
      interactionFocus: cleanText(item.location.interactionFocus, 500) || undefined,
      navigationHint: cleanText(item.location.navigationHint, 500) || undefined,
    };
  });

  const plannedLocations = planLocations.filter((item) => item.shouldPrebuild);
  const warnings: string[] = [];
  if (!startLocation && normalizedLocations.length > 0) {
    warnings.push("没有明确起点，系统会暂时把第一个地点当成开局核心。");
  }
  if (plannedLocations.length === 0 && normalizedLocations.length > 0) {
    warnings.push("当前没有建议生成的开局地点，请至少保留一个核心地点。");
  }
  if (
    plannedLocations.filter((item) => item.resolvedMode === "state_package").length > 2
  ) {
    warnings.push("核心重互动场景较多，后续真实生成时等待时间会明显变长。");
  }

  return {
    startLocationId: startLocation?.id,
    summary: {
      totalLocations: normalizedLocations.length,
      plannedLocations: plannedLocations.length,
      naturalPanoramaCount: plannedLocations.filter(
        (item) => item.resolvedMode === "natural_panorama",
      ).length,
      statePackageCount: plannedLocations.filter(
        (item) => item.resolvedMode === "state_package",
      ).length,
      seedOnlyCount: planLocations.filter((item) => !item.shouldPrebuild).length,
      coreCount: planLocations.filter((item) => item.openingPriority === "core").length,
      nearbyCount: planLocations.filter((item) => item.openingPriority === "nearby").length,
      optionalCount: planLocations.filter((item) => item.openingPriority === "optional").length,
    },
    locations: planLocations,
    warnings,
  };
}
