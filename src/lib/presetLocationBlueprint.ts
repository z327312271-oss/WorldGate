import { indexCharacterLocationAffinity } from "./characterLocationAffinity";
import type {
  ScenarioCharacterRosterEntry,
  ScenarioCharacterProfile,
  ScenarioMapRegion,
  ScenarioMapRegionType,
  ScenarioPresetLocation,
  ScenarioPresetLocationOpeningMode,
  ScenarioPresetLocationOpeningPriority,
  ScenarioPresetLocationRole,
} from "../types/game";
import { normalizeScenarioLocationVisualFacts } from "../../shared/locationVisualFacts";
import { normalizeLocationImagePrompt, previousLocationImagePrompt } from "../../shared/locationImagePrompt";

export const MAX_PRESET_LOCATIONS = 1500;
export const MAX_MAP_REGIONS = 99;
export const DEFAULT_MAP_REGION_ID = "default_region";
export const CREATOR_LOCATION_MAX_REGIONS_PER_BATCH = 4;
export const CREATOR_LOCATION_MAX_ESTIMATED_LOCATIONS_PER_BATCH = 30;
const AUTO_START_LOCATION_ID = "auto_start";
const AUTO_LOCATION_PREFIX = "auto_location_";

const STRUCTURAL_MAP_REVISION_PATTERN =
  /(?:新增|增加|添加|补充|删除|删掉|移除|减少|合并|拆分|重做|重建|重新规划|重新设计|重排|换掉|替换|改变|调整).{0,12}(?:区域|地点|场景|地图|位置|连接|结构|数量)|(?:区域|地点|场景|地图|位置|连接|结构|数量).{0,12}(?:新增|增加|添加|补充|删除|删掉|移除|减少|合并|拆分|重做|重建|重新规划|重新设计|重排|换掉|替换|改变|调整)/;

const locationRoles: ScenarioPresetLocationRole[] = [
  "start",
  "home",
  "market",
  "transit",
  "safe",
  "danger",
  "goal",
  "service",
  "landmark",
  "other",
];

const mapRegionTypes: ScenarioMapRegionType[] = [
  "start_area",
  "residential",
  "transit",
  "market",
  "industrial",
  "danger",
  "landmark",
  "underground",
  "upper",
  "exterior",
  "unknown",
  "other",
];

function cleanText(value: unknown, maxLength = 2000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalizeKey(value: unknown) {
  return cleanText(value, 120).toLowerCase().replace(/\s+/g, "");
}

export function mapRevisionAllowsStructuralChanges(instruction: unknown) {
  return STRUCTURAL_MAP_REVISION_PATTERN.test(cleanText(instruction, 2000));
}

export function assertNonDestructiveMapRevisionPreserved(params: {
  instruction: unknown;
  previousRegions: ScenarioMapRegion[];
  previousLocations: ScenarioPresetLocation[];
  nextRegions: ScenarioMapRegion[];
  nextLocations: ScenarioPresetLocation[];
}) {
  if (
    params.previousRegions.length === 0 ||
    params.previousLocations.length === 0 ||
    mapRevisionAllowsStructuralChanges(params.instruction)
  ) {
    return;
  }

  const previousRegionIds = new Set(params.previousRegions.map((region) => region.id));
  const nextRegionIds = new Set(params.nextRegions.map((region) => region.id));
  const previousLocationIds = new Set(params.previousLocations.map((location) => location.id));
  const nextLocationIds = new Set(params.nextLocations.map((location) => location.id));
  const sameIds =
    previousRegionIds.size === nextRegionIds.size &&
    previousLocationIds.size === nextLocationIds.size &&
    Array.from(previousRegionIds).every((id) => nextRegionIds.has(id)) &&
    Array.from(previousLocationIds).every((id) => nextLocationIds.has(id));

  if (!sameIds) {
    throw new Error(
      "AI 改动超出了这句话的范围：区域、地点或内部编号发生了变化。原地图已完整保留；如确实要增删、合并或重排地图，请在要求中明确说明。",
    );
  }
}

export function normalizeRole(value: unknown): ScenarioPresetLocationRole {
  const role = cleanText(value, 30) as ScenarioPresetLocationRole;
  return locationRoles.includes(role) ? role : "other";
}

function normalizeOpeningMode(value: unknown): ScenarioPresetLocationOpeningMode | undefined {
  const mode = cleanText(value, 30);
  if (
    mode === "auto" ||
    mode === "natural_panorama" ||
    mode === "state_package" ||
    mode === "seed_only"
  ) {
    return mode;
  }
  return undefined;
}

function normalizeOpeningPriority(
  value: unknown,
): ScenarioPresetLocationOpeningPriority | undefined {
  const priority = cleanText(value, 30);
  if (priority === "core" || priority === "nearby" || priority === "optional") {
    return priority;
  }
  return undefined;
}

function normalizeCoordinate(value: unknown, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Number(numeric.toFixed(2)) : fallback;
}

function normalizeRegionType(value: unknown): ScenarioMapRegionType {
  const type = cleanText(value, 30) as ScenarioMapRegionType;
  return mapRegionTypes.includes(type) ? type : "other";
}

function normalizeRegionConceptImages(value: unknown) {
  const source = Array.isArray(value) ? value : [];
  const usedIds = new Set<string>();
  return source
    .map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const record = item as Record<string, unknown>;
      const image = cleanText(record.image, 12000);
      if (!image) return null;
      const id = createUniqueId(
        cleanText(record.id, 80) || `region_concept_${index + 1}`,
        usedIds,
      );
      const createdAt = Number(record.createdAt);
      return {
        id,
        image,
        note: cleanText(record.note, 300),
        prompt: cleanText(record.prompt, 5000),
        createdAt: Number.isFinite(createdAt) ? createdAt : undefined,
      };
    })
    .filter(Boolean)
    .slice(0, 8) as NonNullable<ScenarioMapRegion["conceptImages"]>;
}

function isAutoLocationId(id: string) {
  return id === AUTO_START_LOCATION_ID || id.startsWith(AUTO_LOCATION_PREFIX);
}

function createUniqueId(baseId: string, usedIds: Set<string>) {
  const cleanId =
    cleanText(baseId, 80)
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 56) || "preset_location";
  let nextId = cleanId;
  let suffix = 2;
  while (usedIds.has(nextId.toLowerCase())) {
    nextId = `${cleanId}_${suffix}`;
    suffix += 1;
  }
  usedIds.add(nextId.toLowerCase());
  return nextId;
}

export function buildCreatorLocationGenerationBatches(
  regions: ScenarioMapRegion[],
  locations: ScenarioPresetLocation[] = [],
): ScenarioMapRegion[][] {
  const existingCountByRegion = new Map<string, number>();
  locations.forEach((location) => {
    if (!location.regionId) return;
    existingCountByRegion.set(
      location.regionId,
      (existingCountByRegion.get(location.regionId) || 0) + 1,
    );
  });

  const batches: ScenarioMapRegion[][] = [];
  let currentBatch: ScenarioMapRegion[] = [];
  let currentEstimatedLocations = 0;
  regions.forEach((region) => {
    const planned = Number(region.plannedLocationCount);
    const plannedCount = Math.min(
      15,
      Math.max(3, Number.isFinite(planned) ? Math.round(planned) : 5),
    );
    const estimatedLocations = Math.max(
      plannedCount,
      existingCountByRegion.get(region.id) || 0,
    );
    if (
      currentBatch.length > 0 &&
      (
        currentBatch.length >= CREATOR_LOCATION_MAX_REGIONS_PER_BATCH ||
        currentEstimatedLocations + estimatedLocations > CREATOR_LOCATION_MAX_ESTIMATED_LOCATIONS_PER_BATCH
      )
    ) {
      batches.push(currentBatch);
      currentBatch = [];
      currentEstimatedLocations = 0;
    }
    currentBatch.push(region);
    currentEstimatedLocations += estimatedLocations;
  });
  if (currentBatch.length > 0) batches.push(currentBatch);
  return batches;
}

export function mergeCreatorLocationGenerationBatches(
  batches: ScenarioPresetLocation[][],
): ScenarioPresetLocation[] {
  const usedIds = new Set<string>();
  return batches.flatMap((batch) => {
    const normalized = normalizePresetLocationBlueprint(batch);
    const remappedIds = new Map<string, string>();
    normalized.forEach((location) => {
      const normalizedId = location.id.toLowerCase();
      if (!usedIds.has(normalizedId)) {
        usedIds.add(normalizedId);
        remappedIds.set(location.id, location.id);
        return;
      }
      remappedIds.set(
        location.id,
        createUniqueId(`${location.regionId || "region"}_${location.id}`, usedIds),
      );
    });
    return normalized.map((location) => ({
      ...location,
      id: remappedIds.get(location.id) || location.id,
      connections: (location.connections || []).map(
        (targetId) => remappedIds.get(targetId) || targetId,
      ),
    }));
  });
}

function createRegionIdFromName(name: string, usedIds: Set<string>) {
  return createUniqueId(
    `region_${cleanText(name, 80) || DEFAULT_MAP_REGION_ID}`,
    usedIds,
  );
}

export function normalizeMapRegions(value: unknown): ScenarioMapRegion[] {
  const source = Array.isArray(value) ? value : [];
  const fallbackColumns = Math.max(1, Math.ceil(Math.sqrt(source.length || 1)));
  const usedIds = new Set<string>();
  const regionIdAliases = new Map<string, string>();
  const rawRegionConnections = new Map<string, string[]>();
  const regions = source
    .map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const record = item as Record<string, unknown>;
      const name = cleanText(record.name, 80) || `未命名区域 ${index + 1}`;
      const rawId = cleanText(record.id, 80);
      const id = createUniqueId(rawId || `region_${index + 1}`, usedIds);
      [rawId, id, name].filter(Boolean).forEach((alias) => {
        const key = alias.toLowerCase();
        if (!regionIdAliases.has(key)) regionIdAliases.set(key, id);
      });
      const hasExplicitConnections =
        Array.isArray(record.connectedRegionIds) || Array.isArray(record.regionConnections);
      if (hasExplicitConnections) {
        rawRegionConnections.set(
          id,
          (Array.isArray(record.connectedRegionIds)
            ? record.connectedRegionIds
            : record.regionConnections as unknown[])
            .map((targetId) => cleanText(targetId, 80))
            .filter(Boolean),
        );
      }
      const zMin = Number(record.zMin);
      const zMax = Number(record.zMax);
      const order = Number(record.order);
      const plannedLocationCount = Number(record.plannedLocationCount);
      const gridX = Number(record.gridX);
      const gridY = Number(record.gridY);
      return {
        id,
        name,
        description: cleanText(record.description, 700),
        visualGuide: cleanText(record.visualGuide, 1200),
        conceptImages: normalizeRegionConceptImages(record.conceptImages),
        type: normalizeRegionType(record.type),
        parentRegionId: cleanText(regionParentIds(record)[0], 80),
        parentRegionIds: Array.isArray(record.parentRegionIds) ? regionParentIds(record).map(id => cleanText(id, 80)) : undefined,
        plannedLocationCount:
          Number.isFinite(plannedLocationCount) && plannedLocationCount > 0
            ? Math.min(120, Math.max(1, Math.round(plannedLocationCount)))
            : undefined,
        zMin: Number.isFinite(zMin) ? Number(zMin.toFixed(2)) : undefined,
        zMax: Number.isFinite(zMax) ? Number(zMax.toFixed(2)) : undefined,
        floorLabel: cleanText(record.floorLabel, 80),
        order: Number.isFinite(order) ? Number(order) : index,
        mapSpaceId: cleanText(record.mapSpaceId, 80) || "map_space_surface",
        gridX: Number.isFinite(gridX) ? Math.round(gridX) : index % fallbackColumns,
        gridY: Number.isFinite(gridY) ? Math.round(gridY) : Math.floor(index / fallbackColumns),
        connectedRegionIds: hasExplicitConnections ? [] : undefined,
        sceneFunctions: Array.isArray(record.sceneFunctions)
          ? record.sceneFunctions
              .map((sceneFunction) => cleanText(sceneFunction, 120))
              .filter(Boolean)
              .slice(0, 12)
          : [],
        plannedSceneNames: Array.isArray(record.plannedSceneNames)
          ? [...new Set(record.plannedSceneNames.map((name) => cleanText(name, 80)).filter(Boolean))].slice(0, 120)
          : undefined,
      } satisfies ScenarioMapRegion;
    })
    .filter(Boolean)
    .slice(0, MAX_MAP_REGIONS) as ScenarioMapRegion[];
  if (rawRegionConnections.size > 0) {
    const regionById = new Map(regions.map((region) => [region.id, region]));
    const connectionsById = new Map(
      regions.map((region) => [region.id, new Set<string>()]),
    );
    rawRegionConnections.forEach((rawTargets, sourceId) => {
      const source = regionById.get(sourceId);
      if (!source) return;
      rawTargets.forEach((rawTarget) => {
        const targetId = regionIdAliases.get(rawTarget.toLowerCase()) || rawTarget;
        const target = regionById.get(targetId);
        if (!target || target.id === source.id || target.mapSpaceId !== source.mapSpaceId) return;
        connectionsById.get(source.id)?.add(target.id);
        connectionsById.get(target.id)?.add(source.id);
      });
    });
    regions.forEach((region) => {
      region.connectedRegionIds = [...(connectionsById.get(region.id) || [])];
    });
  }
  // Authored coordinates belong to the route plan. A row may be intentional;
  // reshaping it here would leave its saved roads crossing unrelated regions.
  return regions;
}

export function deriveMapRegionsFromLocations(
  locations: ScenarioPresetLocation[] | undefined,
  existingRegions?: ScenarioMapRegion[],
): ScenarioMapRegion[] {
  const normalizedExisting = normalizeMapRegions(existingRegions || []);
  if (normalizedExisting.length > 0) return normalizedExisting;

  const normalizedLocations = normalizePresetLocationBlueprint(locations || []);
  const usedIds = new Set<string>();
  const regionNames = new Map<string, ScenarioMapRegion>();

  normalizedLocations.forEach((location) => {
    const explicitRegion = cleanText(location.regionId, 80);
    const regionName =
      explicitRegion ||
      cleanText(location.floorLabel, 80).split(/[·:：/|｜]/)[0]?.trim() ||
      "默认区域";
    const key = normalizeKey(regionName || "默认区域") || DEFAULT_MAP_REGION_ID;
    if (regionNames.has(key)) return;
    const id =
      explicitRegion ||
      createRegionIdFromName(regionName || "默认区域", usedIds);
    regionNames.set(key, {
      id,
      name: regionName || "默认区域",
      description: "",
      type: "other",
      floorLabel: regionName || "",
      order: regionNames.size,
      plannedLocationCount: 6,
    });
  });

  if (regionNames.size === 0) {
    return [
      {
        id: DEFAULT_MAP_REGION_ID,
        name: "默认区域",
        description: "",
        type: "other",
        floorLabel: "",
        order: 0,
        plannedLocationCount: 6,
      },
    ];
  }

  return normalizeMapRegions(Array.from(regionNames.values()));
}

export function ensureLocationRegionIds(
  locations: ScenarioPresetLocation[] | undefined,
  regions?: ScenarioMapRegion[],
): ScenarioPresetLocation[] {
  const normalizedRegions = normalizeMapRegions(regions || []);
  const regionIds = new Set(normalizedRegions.map((region) => region.id));
  const fallbackRegionId = normalizedRegions[0]?.id || DEFAULT_MAP_REGION_ID;

  return normalizePresetLocationBlueprint(locations || []).map((location) => ({
    ...location,
    regionId:
      location.regionId && regionIds.has(location.regionId)
        ? location.regionId
        : fallbackRegionId,
  }));
}

function inferLocationRole(name: string, index: number): ScenarioPresetLocationRole {
  if (index === 0) return "start";
  if (/家|住所|房间|宿舍|公寓|home/i.test(name)) return "home";
  if (/市集|市场|商店|集市|交易|market|shop/i.test(name)) return "market";
  if (/入口|车站|电梯|港口|桥|通道|路口|门|站|transit/i.test(name)) return "transit";
  if (/安全|营地|避难|safe/i.test(name)) return "safe";
  if (/禁区|危险|战场|怪物|深处|污染|danger/i.test(name)) return "danger";
  if (/目标|终点|核心|王座|明日|出口|goal/i.test(name)) return "goal";
  if (/诊所|工坊|酒馆|旅店|服务|service/i.test(name)) return "service";
  if (/塔|广场|地标|遗迹|神殿|landmark/i.test(name)) return "landmark";
  return "other";
}

export function normalizePresetLocationBlueprint(
  value: unknown,
  options?: { manualizeAutoIds?: boolean },
): ScenarioPresetLocation[] {
  const source = Array.isArray(value) ? value : [];
  const usedIds = new Set<string>();
  const rawIdToId = new Map<string, string>();
  const nameToId = new Map<string, string>();
  const rawConnectionsById = new Map<string, string[]>();

  const locations = source
    .map((item, index) => {
      const fromText = typeof item === "string";
      if (!fromText && (!item || typeof item !== "object" || Array.isArray(item))) {
        return null;
      }
      const record = item as Record<string, unknown>;
      const name = cleanText(fromText ? item : record.name, 80);
      if (!name) return null;
      const rawId = cleanText(fromText ? "" : record.id, 80);
      const baseId =
        options?.manualizeAutoIds && rawId && isAutoLocationId(rawId)
          ? `card_location_${index + 1}`
          : rawId || `card_location_${index + 1}`;
      const id = createUniqueId(baseId, usedIds);
      const angle = (index / Math.max(1, source.length)) * Math.PI * 2 - Math.PI / 2;
      const radius = index === 0 ? 0 : 1.7 + Math.floor(index / 8) * 0.72;
      const rawX = Number(fromText ? Math.cos(angle) * radius : record.x);
      const rawY = Number(fromText ? Math.sin(angle) * radius : record.y);
      const markerX = Number(record.markerX);
      const markerY = Number(record.markerY);
      const location: ScenarioPresetLocation = {
        id,
        name,
        description: cleanText(fromText ? "" : record.description, 500),
        role: normalizeRole(fromText ? inferLocationRole(name, index) : record.role),
        connectionRole: ["leaf", "ordinary", "hub"].includes(cleanText(fromText ? "" : record.connectionRole, 30))
          ? cleanText(record.connectionRole, 30) as ScenarioPresetLocation["connectionRole"]
          : undefined,
        regionId: cleanText(fromText ? "" : record.regionId, 80),
        x: Number.isFinite(rawX) ? Number(rawX.toFixed(2)) : 0,
        y: Number.isFinite(rawY) ? Number(rawY.toFixed(2)) : 0,
        z: normalizeCoordinate(fromText ? 0 : record.z),
        floorLabel: cleanText(fromText ? "" : record.floorLabel, 80),
        connections: [],
        openingMode: normalizeOpeningMode(fromText ? undefined : record.openingMode),
        openingPriority: normalizeOpeningPriority(
          fromText ? undefined : record.openingPriority,
        ),
        imagePromptHint: normalizeLocationImagePrompt(fromText ? "" : record.imagePromptHint, `地点“${name}”的图片句`),
        previousImagePromptHint: fromText ? undefined : previousLocationImagePrompt(record),
        visualFacts: normalizeScenarioLocationVisualFacts(fromText ? undefined : record.visualFacts),
        interactionFocus: cleanText(fromText ? "" : record.interactionFocus, 500),
        navigationHint: cleanText(fromText ? "" : record.navigationHint, 500),
        characterProfileId: cleanText(fromText ? "" : record.characterProfileId, 120) || undefined,
        markerX: Number.isFinite(markerX) ? Math.max(0.08, Math.min(0.92, markerX)) : 0.2 + (index % 3) * 0.3,
        markerY: Number.isFinite(markerY) ? Math.max(0.12, Math.min(0.88, markerY)) : 0.25 + (Math.floor(index / 3) % 3) * 0.28,
        generationMode: cleanText(fromText ? "" : record.generationMode, 30) === "connector"
          ? "connector"
          : "text",
        connectionCandidateRegionIds: Array.isArray(record.connectionCandidateRegionIds)
          ? record.connectionCandidateRegionIds
              .map((value) => cleanText(value, 80))
              .filter(Boolean)
              .slice(0, 4)
          : undefined,
      };
      if (rawId) rawIdToId.set(rawId, id);
      rawIdToId.set(id, id);
      nameToId.set(normalizeKey(name), id);
      rawConnectionsById.set(
        id,
        Array.isArray(record.connections)
          ? record.connections.map((connection) => cleanText(connection, 120)).filter(Boolean)
          : [],
      );
      return location;
    })
    .filter(Boolean)
    .slice(0, MAX_PRESET_LOCATIONS) as ScenarioPresetLocation[];

  const ids = new Set(locations.map((location) => location.id));
  const connectionSets = new Map<string, Set<string>>(
    locations.map((location) => [location.id, new Set<string>()]),
  );

  rawConnectionsById.forEach((rawConnections, fromId) => {
    rawConnections.forEach((rawConnection) => {
      const toId =
        rawIdToId.get(rawConnection) ||
        (ids.has(rawConnection) ? rawConnection : undefined) ||
        nameToId.get(normalizeKey(rawConnection));
      if (!toId || toId === fromId || !ids.has(toId)) return;
      connectionSets.get(fromId)?.add(toId);
      connectionSets.get(toId)?.add(fromId);
    });
  });

  return locations.map((location) => ({
    ...location,
    connections: Array.from(connectionSets.get(location.id) || []),
  }));
}

const remoteOnlyCharacterPattern =
  /远程[^，。；;\n]{0,12}(?:联络|通讯|指导)|仅(?:通过)?(?:无线电|通讯|广播|终端|电话)(?:出现|联络|交流)|不在(?:现场|本地|这个区域)|无实体|纯通讯|remote\s*(?:contact|only)|radio\s*only|voice\s*only/i;

export function ensureCharacterLocationAssignments(
  value: unknown,
  profiles: ScenarioCharacterProfile[] | undefined,
  roster?: ScenarioCharacterRosterEntry[],
): ScenarioPresetLocation[] {
  const locations = normalizePresetLocationBlueprint(value);
  const usableProfiles = (profiles || []).filter((profile) => {
    if (!cleanText(profile.id, 120) || !cleanText(profile.name, 80)) return false;
    const presenceText = [
      profile.name,
      profile.role,
      profile.identity,
      profile.description,
      profile.presenceRules,
    ]
      .filter(Boolean)
      .join(" ");
    return !remoteOnlyCharacterPattern.test(presenceText);
  });
  if (!locations.length || !usableProfiles.length) return locations;

  const profileIds = new Set(usableProfiles.map((profile) => profile.id));
  const profilesByName = new Map(
    usableProfiles.map((profile) => [normalizeKey(profile.name), profile]),
  );
  const locationIds = new Set(locations.map((location) => location.id));
  const assignedProfileIds = new Set<string>();
  const usedLocationIds = new Set<string>();
  const assignmentByLocationId = new Map<string, string>();

  // The creator's third-step placement is authoritative. Existing cards without
  // a roster still fall back to explicit location assignments and affinity.
  (roster || []).forEach((entry) => {
    const profile = usableProfiles.find((candidate) => candidate.id === entry.id) ||
      profilesByName.get(normalizeKey(entry.name));
    const locationId = cleanText(entry.primaryLocationId, 120);
    if (
      !profile ||
      !locationIds.has(locationId) ||
      assignedProfileIds.has(profile.id) ||
      usedLocationIds.has(locationId)
    ) {
      return;
    }
    assignmentByLocationId.set(locationId, profile.id);
    assignedProfileIds.add(profile.id);
    usedLocationIds.add(locationId);
  });

  locations.forEach((location) => {
    const profileId = location.characterProfileId;
    if (
      !profileId ||
      !profileIds.has(profileId) ||
      assignedProfileIds.has(profileId) ||
      usedLocationIds.has(location.id)
    ) {
      return;
    }
    assignmentByLocationId.set(location.id, profileId);
    assignedProfileIds.add(profileId);
    usedLocationIds.add(location.id);
  });

  // Most modern cards already have explicit assignments. Only index a legacy
  // card when at least one profile actually needs an inferred home.
  let chooseHome: ReturnType<typeof indexCharacterLocationAffinity> | undefined;
  usableProfiles.forEach((profile) => {
    if (assignedProfileIds.has(profile.id) || usedLocationIds.size >= locationIds.size) return;
    chooseHome ??= indexCharacterLocationAffinity(locations.filter(location => !usedLocationIds.has(location.id)));
    const selected = chooseHome(profile, usedLocationIds);
    if (!selected) return;
    assignmentByLocationId.set(selected.id, profile.id);
    usedLocationIds.add(selected.id);
    assignedProfileIds.add(profile.id);
  });

  return locations.map((location) => {
    const characterProfileId = assignmentByLocationId.get(location.id);
    if (!characterProfileId || !profileIds.has(characterProfileId)) return location;
    return {
      ...location,
      characterProfileId,
      openingMode: "state_package",
      openingPriority: "core",
    };
  });
}

export function createPresetLocationsFromSeeds(
  startingLocation: string,
  seedLocations: string[],
): ScenarioPresetLocation[] {
  const names = [startingLocation, ...seedLocations]
    .map((name) => cleanText(name, 80))
    .filter(Boolean);
  const usedNames = new Set<string>();
  const uniqueNames = names.filter((name) => {
    const key = normalizeKey(name);
    if (!key || usedNames.has(key)) return false;
    usedNames.add(key);
    return true;
  });

  const locations = uniqueNames.map((name, index) => {
    const angle =
      index === 0
        ? 0
        : ((index - 1) / Math.max(1, uniqueNames.length - 1)) * Math.PI * 2 - Math.PI / 2;
    const radius = index === 0 ? 0 : 1.7 + Math.floor((index - 1) / 8) * 0.72;
    return {
      id: `card_location_${index + 1}`,
      name,
      role: inferLocationRole(name, index),
      x: Number((index === 0 ? 0 : Math.cos(angle) * radius).toFixed(2)),
      y: Number((index === 0 ? 0 : Math.sin(angle) * radius).toFixed(2)),
      z: 0,
      floorLabel: "",
      description:
        index === 0
          ? "世界卡开局地点。"
          : `世界卡自带地点：${name}。生成该地点相邻场景时，应提前考虑通往这里的可见入口、路牌或路线。`,
      openingMode: index === 0 ? "natural_panorama" : "auto",
      openingPriority: index === 0 ? "core" : index <= 6 ? "nearby" : "optional",
      interactionFocus: "",
      navigationHint:
        index === 0
          ? "开局画面应能看出至少一个继续探索的方向。"
          : `如果相邻场景通往${name}，画面里应出现能被识别的入口、路牌或路线。`,
      connections:
        index === 0
          ? uniqueNames.slice(1, 7).map((_, connectionIndex) => `card_location_${connectionIndex + 2}`)
          : [],
    } satisfies ScenarioPresetLocation;
  });

  return normalizePresetLocationBlueprint(locations);
}

export function deriveScenarioLocationFieldsFromBlueprint(
  locations: ScenarioPresetLocation[] | undefined,
  fallback?: { startingLocation?: string; seedLocations?: string[] },
) {
  const normalizedLocations = normalizePresetLocationBlueprint(locations || []);
  const fallbackStartingLocation = cleanText(fallback?.startingLocation, 120);
  const fallbackSeedLocations = (fallback?.seedLocations || [])
    .map((name) => cleanText(name, 80))
    .filter(Boolean);

  if (normalizedLocations.length === 0) {
    return {
      startingLocation: fallbackStartingLocation,
      seedLocations: fallbackSeedLocations,
    };
  }

  const startLocation =
    normalizedLocations.find((location) => location.role === "start") ||
    normalizedLocations[0];
  const startingLocation = cleanText(startLocation?.name, 80) || fallbackStartingLocation;
  const usedNames = new Set<string>();
  if (startingLocation) usedNames.add(normalizeKey(startingLocation));

  const seedLocations = normalizedLocations
    .filter((location) => location.id !== startLocation?.id)
    .map((location) => cleanText(location.name, 80))
    .filter((name) => {
      const key = normalizeKey(name);
      if (!key || usedNames.has(key)) return false;
      usedNames.add(key);
      return true;
    });

  return {
    startingLocation,
    seedLocations,
  };
}

export function makePresetLocationsEditable(
  locations: ScenarioPresetLocation[] | undefined,
) {
  return normalizePresetLocationBlueprint(locations || [], { manualizeAutoIds: true });
}
import { regionParentIds } from "../../shared/regionEntrances";
