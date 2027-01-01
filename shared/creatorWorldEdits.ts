import type { Scenario, ScenarioMapRegion, ScenarioPresetLocation } from "../src/types/game";
import { assignCreatorSceneGenerationModes, creatorSceneModeOptions, validateCreatorLocationGraph } from "../src/lib/creatorWorldPlan";
import { collectCreatorRegionalSceneLinks } from "../src/lib/creatorRegionalScenePlanning";
import { findCreatorConnectionChangeLocationIds } from "../src/lib/creatorLocationEditing";
import { CREATOR_MAX_SCENE_EXITS } from "./creatorConnectionPolicy";
import { getMapGridNeighborCoordinate, getMapGridSideBetween, MAP_GRID_DIRECTIONS } from "../src/lib/worldExtensions";
import { validateCreatorWorldEditStructure } from "./creatorWorldEditValidation";
import { normalizeCreatorPendingVisuals } from "./creatorPendingVisuals";
import { normalizeLocationImagePrompt } from "./locationImagePrompt";
import { assertCreatorRegionOnlyDraft, isCreatorRegionOnlyDraft, syncCreatorRegionPassageRelations } from "./creatorRegionOnlyDraft";
import { compactCreatorRegionLayout } from "./creatorCompactLayout";
import { validateConnectedPassages } from "./creatorConnectedScenes";

export { isCreatorRegionOnlyDraft } from "./creatorRegionOnlyDraft";

export type CreatorWorldEditOperation = {
  op: "add_space" | "add_region" | "update_region" | "merge_region" | "move_region"
    | "add_location" | "update_location" | "connect" | "disconnect"
    | "update_space" | "add_passage" | "update_passage" | "remove_passage" | "relayout_space"
    | "remove_region" | "collapse_region";
  id?: string;
  targetId?: string;
  from?: string;
  to?: string;
  label?: string;
  visibleFeature?: string;
  values?: Record<string, unknown>;
  positions?: Array<{ id: string; gridX: number; gridY: number }>;
};

export interface CreatorWorldEditPatch {
  summary: string;
  operations: CreatorWorldEditOperation[];
}

type CreatorWorldEditGraphLocation = {
  id: string;
  name: string;
  connectionRole: ScenarioPresetLocation["connectionRole"] | null;
};

export interface CreatorWorldEditCandidateGraph {
  nodes: Array<CreatorWorldEditGraphLocation & {
    actualCount: number;
    omittedTargetCount: number;
    targets: Array<CreatorWorldEditGraphLocation & { isPortal: boolean }>;
  }>;
  omittedNodeCount: number;
}

export function creatorRegionEditMedia(scenario: Scenario, regionId: string) {
  const locationIds = new Set((scenario.presetLocations || [])
    .filter(location => location.regionId === regionId).map(location => location.id));
  return {
    hasMap: [
      ...(scenario.illustratedRegionMaps || []),
      ...(scenario.openingScenes || []).flatMap(opening => opening.worldExtensions?.illustratedRegionMaps || []),
    ].some(tile => tile.regionId === regionId && Boolean(tile.imageUrl?.trim())),
    hasScene: (scenario.openingScenes || []).some(opening =>
      [opening.scene, ...(opening.scenes || [])].some(scene => scene && (
        scene.state?.flags?.presetRegionId === regionId
        || locationIds.has(String(scene.state?.flags?.presetLocationId || ""))
        || (opening.mapNodes || []).some(node => node.sceneId === scene.id && node.regionId === regionId)
      ))),
  };
}

export function creatorRegionDraftRemovalBlocked(scenario: Scenario, regionId: string): boolean {
  const media = creatorRegionEditMedia(scenario, regionId);
  return media.hasMap || media.hasScene
    || Boolean(scenario.mapRegions?.find(region => region.id === regionId)?.conceptImages?.length)
    || [...(scenario.illustratedRegionMaps || []), ...(scenario.creativeBrief?.worldEditArchivedMaps || [])]
      .some(tile => tile.regionId === regionId)
    || (scenario.creativeBrief?.characterRoster || []).some(entry =>
      [entry.homeRegionId, entry.primaryRegionId, ...(entry.sourceRegionIds || []),
        ...(entry.frequentRegionIds || [])].includes(regionId))
    || Object.values(scenario.creativeBrief?.creatorCharacterActionsByLocationId || {})
      .some(plans => plans.some(plan => plan.regionId === regionId));
}

export function creatorWorldEditRevision(scenario: Scenario): string {
  return JSON.stringify(scenario, (key, value) => {
    // Research and UI toggles arrive outside world structure edits; they are not world mutations.
    if (["creatorSession", "updatedAt", "researchRecords", "creatorKnowledge", "allowWebSearch"].includes(key)) return undefined;
    // Editor reconstruction and chat persistence can reorder unchanged object fields.
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.fromEntries(Object.keys(value).sort().map(name => [name, value[name]]));
    }
    return value;
  });
}

export function restoreCreatorWorldEdit(current: Scenario, before: Scenario, afterRevision: string): Scenario {
  if (current.id !== before.id || creatorWorldEditRevision(current) !== afterRevision) {
    throw new Error("修改后工程又有新变化，不能直接撤销以免覆盖新成果。");
  }
  return {
    ...structuredClone(before), creativeBrief: {
      ...structuredClone(before.creativeBrief),
      creatorSession: current.creativeBrief?.creatorSession,
      researchRecords: current.creativeBrief?.researchRecords,
      creatorKnowledge: current.creativeBrief?.creatorKnowledge,
    },
  };
}

function text(value: unknown, label: string, max = 1200): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error(`${label}必须是1～${max}字的文字`);
  }
  return value.trim();
}

function id(value: unknown): string {
  const result = text(value, "对象编号", 80);
  if (!/^[\p{L}\p{N}_-]+$/u.test(result)) throw new Error(`无效对象编号：${result}`);
  return result;
}

const regionFields = ["name", "description", "visualGuide", "mapSpaceId", "sceneFunctions"];
const regionDraftFields = [...regionFields, "plannedLocationCount", "plannedSceneNames"];
const passageFields = ["sourceRegionId", "targetRegionId", "travelMode", "description"];
const regionOnlyOperations = ["update_space", "add_passage", "update_passage", "remove_passage", "relayout_space",
  "remove_region", "collapse_region"];
const locationFields = ["name", "description", "regionId", "connectionRole", "generationMode"];

export function instructionAuthorizesRelayout(instruction: string): boolean {
  return /重新排版|重新布局|重排地图|整理地图|地图.{0,12}(长条|直线|方形|布局)|区域.{0,8}(移动|位置)|移动.{0,8}区域|区域.{0,8}靠拢|\b(?:re-?layout|reposition|map layout|map position|move (?:the )?region)\b/i.test(instruction);
}

function values(raw: unknown, allowed: string[]): Record<string, any> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("修改缺少values对象");
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!allowed.includes(key)) throw new Error(`不允许修改字段：${key}`);
    if (key === "plannedLocationCount") {
      if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 120) {
        throw new Error("建议场景数量必须是1至120的整数");
      }
      result[key] = value;
    } else if (key === "plannedSceneNames") {
      if (!Array.isArray(value) || !value.length || value.length > 120) throw new Error("拟定场景名单必须是1至120项的名称数组");
      result[key] = [...new Set(value.map(item => text(item, "拟定场景名称", 80)))];
    } else if (key === "sceneFunctions") {
      if (!Array.isArray(value) || value.length > 12) throw new Error("场景范围必须是最多12项的数组");
      result[key] = value.map(item => text(item, "场景范围", 120));
    } else {
      const limit = key === "description" ? (allowed === locationFields ? 220 : 700)
        : ["name", "mapSpaceId", "regionId", "parentSpaceId"].includes(key) ? 80 : 1200;
      result[key] = text(value, key, limit);
    }
  }
  if (!Object.keys(result).length) throw new Error("修改字段不能为空");
  if (result.connectionRole && !["leaf", "ordinary", "hub"].includes(result.connectionRole)) {
    throw new Error("connectionRole只允许leaf、ordinary或hub");
  }
  if (result.generationMode && !["text", "connector"].includes(result.generationMode)) {
    throw new Error("generationMode只允许text或connector");
  }
  return result;
}

export function normalizeCreatorWorldEditPatch(raw: any): CreatorWorldEditPatch {
  const summary = text(raw?.summary, "修改摘要", 800);
  if (!Array.isArray(raw?.operations)) throw new Error("模型没有返回有效的修改列表，本次未改变工程");
  if (!raw.operations.length) throw new Error("模型没有返回可执行的修改，本次未改变工程");
  if (raw.operations.length > 120) throw new Error("一次修改最多包含120项操作，请把大范围扩建分批完成");
  if (JSON.stringify(raw).length > 80000) throw new Error("本次修改过大，请分批完成");
  const allowed = ["add_space", "add_region", "update_region", "merge_region", "move_region",
    "add_location", "update_location", "connect", "disconnect", ...regionOnlyOperations];
  const fields = ["op", "id", "targetId", "from", "to", "label", "visibleFeature", "values", "positions"];
  for (const operation of raw.operations) {
    if (!operation || !allowed.includes(operation.op)
      || Object.keys(operation).some(key => !fields.includes(key))) {
      throw new Error("包含不支持的世界编辑操作");
    }
  }
  return { summary, operations: raw.operations };
}

export function applyCreatorWorldEdit(source: Scenario, raw: unknown, instruction = "") {
  const patch = normalizeCreatorWorldEditPatch(raw);
  const regionOnly = isCreatorRegionOnlyDraft(source);
  if (!regionOnly && source.creativeBrief?.worldDesign?.planningMode === "connected"
    && !source.presetLocations?.length) {
    throw new Error("区域初稿不完整或当前阶段不支持编辑，请先确认区域方案；未按场景图重算连接。");
  }
  for (const operation of patch.operations) {
    if (regionOnly && ["add_location", "update_location", "connect", "disconnect"].includes(operation.op)) {
      throw new Error("当前只修改区域初稿，不生成或连接具体场景；区域通路请使用passage操作。");
    }
    if (!regionOnly && regionOnlyOperations.includes(operation.op)) {
      throw new Error("区域阶段专用操作不能用于已有场景的工程；请通过具体场景通路修改。");
    }
    if (regionOnly) {
      const allowed = ["merge_region", "move_region"].includes(operation.op) ? ["op", "id", "targetId"]
        : operation.op === "collapse_region" ? ["op", "id", "targetId", "values"]
        : operation.op === "relayout_space" ? ["op", "id", "positions"]
          : ["remove_passage", "remove_region"].includes(operation.op) ? ["op", "id"] : ["op", "id", "values"];
      if (Object.keys(operation).some(key => !allowed.includes(key))) {
        throw new Error("区域操作包含不适用的字段，请按本阶段有限操作提交。");
      }
    }
  }
  const before = creatorWorldEditRevision(source);
  const relayoutAuthorized = instructionAuthorizesRelayout(instruction);
  const originalStructure = JSON.stringify([source.mapRegions || [], source.presetLocations || [],
    source.mapSpaces || [], source.mapPortals || []]);
  const regions = structuredClone(source.mapRegions || []);
  const locations = structuredClone(source.presetLocations || []);
  const spaces = structuredClone(source.mapSpaces || []);
  const passages = structuredClone(source.creativeBrief?.worldDesignPassages || []);
  let portals = structuredClone(source.mapPortals || []);
  const illustratedRegionMaps = structuredClone(source.illustratedRegionMaps || []);
  const openingScenes = structuredClone(source.openingScenes || []);
  const archivedMaps = structuredClone(source.creativeBrief?.worldEditArchivedMaps || []);
  const creatorCharacterActionsByLocationId = structuredClone(
    source.creativeBrief?.creatorCharacterActionsByLocationId || {},
  );
  const removedPortals: typeof portals = [];
  const renamedLocations = new Map<string, string>();
  const changedRegions = new Set<string>();
  const changedLocations = new Set<string>();
  const addedRegions = new Set<string>();
  const moves = new Map<string, string>();
  const merged = new Map<string, string>();
  const removedRegions = new Set<string>();
  const vacatedSpaces = new Set<string>();
  const spaceChanges = new Set<string>();
  const relayoutSpaces = new Set<string>();
  const layouts = new Map<string, NonNullable<CreatorWorldEditOperation["positions"]>>();
  const restructuredRegions = new Set<string>();
  const messages: string[] = [];
  const requireRegion = (value: unknown) => {
    const key = id(value), region = regions.find(item => item.id === key);
    if (!region) throw new Error(`区域不存在：${key}`);
    return region;
  };
  const requireLocation = (value: unknown) => {
    const key = id(value), location = locations.find(item => item.id === key);
    if (!location) throw new Error(`场景不存在：${key}`);
    return location;
  };
  // Content edits must not turn the editor into an implicit whole-map relayout.
  // Existing coordinates are part of the player's accepted map; only an
  // explicit relayout operation may change them.
  const originalCoordinates = new Map((source.mapRegions || []).map(region => [region.id, {
    gridX: region.gridX, gridY: region.gridY,
  }]));
  const spaceOf = (location: ScenarioPresetLocation) => requireRegion(location.regionId).mapSpaceId;
  const unique = (items: { id: string }[], key: string) => {
    if (items.some(item => item.id === key)) throw new Error(`编号已存在，不能覆盖：${key}`);
  };
  for (const operation of patch.operations) {
    if (operation.op === "relayout_space") {
      if (!relayoutAuthorized) {
        throw new Error("本轮没有明确要求重新排版地图；普通内容、名单、归属或通路修改必须保留已有区域位置。只有明确要求重排时才能使用relayout_space。");
      }
      const key = id(operation.id);
      if (!spaces.some(space => space.id === key) || relayoutSpaces.has(key)) {
        throw new Error("只能整理一次真实存在的地图空间。");
      }
      relayoutSpaces.add(key);
      if (operation.positions !== undefined) {
        if (!Array.isArray(operation.positions) || operation.positions.length > 99
          || new Set(operation.positions.map(position => position?.id)).size !== operation.positions.length
          || operation.positions.some(position => !position
            || Object.keys(position).some(field => !["id", "gridX", "gridY"].includes(field))
            || ![position.gridX, position.gridY].every(value => Number.isSafeInteger(value) && Math.abs(value) <= 24))) {
          throw new Error("整层排版positions须为不重复的区域ID及-24至24整数坐标。");
        }
        layouts.set(key, operation.positions);
      }
    } else if (["add_passage", "update_passage", "remove_passage"].includes(operation.op)) {
      const key = id(operation.id);
      const existing = passages.find(passage => passage.id === key);
      if (operation.op === "remove_passage") {
        if (operation.values || !existing) throw new Error("只能移除真实存在的共同通路，不接受values；未修改区域图。");
        passages.splice(passages.indexOf(existing), 1);
        changedRegions.add(existing.sourceRegionId);
        changedRegions.add(existing.targetRegionId);
        messages.push(`移除“${requireRegion(existing.sourceRegionId).name}”与“${requireRegion(existing.targetRegionId).name}”的连接`);
      } else {
        if (operation.op === "add_passage") unique(passages, key);
        else if (!existing) throw new Error(`通路不存在：${key}`);
        const data = values(operation.values, passageFields);
        if (operation.op === "add_passage" && ["sourceRegionId", "targetRegionId"].some(field => data[field] === undefined)) {
          throw new Error("新增区域连接须有两端区域。");
        }
        const passage = { ...existing, ...data, id: key } as typeof passages[number];
        requireRegion(passage.sourceRegionId);
        requireRegion(passage.targetRegionId);
        if (existing) {
          changedRegions.add(existing.sourceRegionId);
          changedRegions.add(existing.targetRegionId);
          Object.assign(existing, passage);
        } else passages.push(passage);
        changedRegions.add(passage.sourceRegionId);
        changedRegions.add(passage.targetRegionId);
        messages.push(`调整“${requireRegion(passage.sourceRegionId).name}”与“${requireRegion(passage.targetRegionId).name}”的连接`);
      }
    } else if (operation.op === "update_space") {
      const space = spaces.find(item => item.id === id(operation.id));
      if (!space || space.id === "map_space_surface") throw new Error("只能调整已有子空间，不能改变主空间。");
      const data = values(operation.values, ["parentSpaceId", "parentRelation"]);
      Object.assign(space, data);
      regions.filter(region => region.mapSpaceId === space.id).forEach(region => changedRegions.add(region.id));
      messages.push(`调整“${space.name}”的空间父级关系`);
    } else if (operation.op === "add_space") {
      const key = id(operation.id);
      unique(spaces, key);
      const data = values(operation.values, ["name", "kind", "parentSpaceId", "parentRelation"]);
      if (!["surface", "underground", "upper", "interior", "special"].includes(data.kind)
        || !spaces.some(space => space.id === data.parentSpaceId)
        || !["above", "below", "inside", "outside", "special"].includes(data.parentRelation)) {
        throw new Error("新空间必须有有效类型、父空间和上下层关系");
      }
      spaces.push({ id: key, name: text(data.name, "空间名称", 120), ...data } as any);
      messages.push(`新增空间“${data.name}”`);
    } else if (operation.op === "add_region" || operation.op === "update_region") {
      const key = id(operation.id);
      const data = values(operation.values, regionOnly ? regionDraftFields : regionFields);
      if (data.plannedSceneNames) data.plannedLocationCount = data.plannedSceneNames.length;
      if (operation.op === "add_region") {
        unique(regions, key);
        if (removedRegions.has(key)) throw new Error("已取消的区域ID不能在同批重新创建。");
        if (!spaces.some(space => space.id === data.mapSpaceId)) throw new Error("新区域必须属于已有空间");
        if (regionOnly && !data.plannedSceneNames?.length
          && (data.plannedLocationCount === undefined || !data.sceneFunctions?.length)) {
          throw new Error("新增区域初稿必须给出建议场景数量和本区空间用途。");
        }
        const region: ScenarioMapRegion = {
          id: key, name: text(data.name, "区域名称", 120),
          description: text(data.description, "区域描述"),
          gridX: 0, gridY: 0, connectedRegionIds: [], ...data,
        };
        regions.push(region);
        addedRegions.add(key);
        messages.push(`新增区域“${region.name}”`);
      } else {
        const region = requireRegion(key);
        if (data.mapSpaceId && data.mapSpaceId !== region.mapSpaceId) {
          if (!spaces.some(space => space.id === data.mapSpaceId)) throw new Error("目标空间不存在");
          if (addedRegions.has(key) || spaceChanges.has(key) || moves.has(key)) {
            throw new Error("换层只允许一次已有区域纠正，不能与同一区域的新增或平面移动混用");
          }
          // Check the original ownership, before any operations can hide or move its assets.
          const { hasMap, hasScene } = creatorRegionEditMedia(source, key);
          if (hasMap || hasScene) {
            throw new Error(`“${region.name}”已有绘制地图或已生成场景，当前不能换层；原区域、场景和素材保持不变`);
          }
          spaceChanges.add(key);
        }
        Object.assign(region, data);
        if (data.visualGuide || data.description || spaceChanges.has(key)) {
          locations.filter(location => location.regionId === key).forEach(location => changedLocations.add(location.id));
        }
        messages.push(`调整区域“${region.name}”`);
      }
      changedRegions.add(key);
    } else if (operation.op === "remove_region" || operation.op === "collapse_region") {
      const region = requireRegion(operation.id);
      const original = source.mapRegions?.find(item => item.id === region.id);
      if (!original || addedRegions.has(region.id) || spaceChanges.has(region.id)
        || moves.has(region.id) || restructuredRegions.has(region.id)) {
        throw new Error("取消或收回只处理已有区域草稿，不能与该区域的新增、换层、移动或合并混用。");
      }
      if (creatorRegionDraftRemovalBlocked(source, region.id)) {
        throw new Error(`“${region.name}”已有素材或人物引用，不能按区域草稿取消或收回；原成果保持不变。`);
      }
      if (operation.op === "collapse_region") {
        const target = requireRegion(operation.targetId);
        const originalSpace = source.mapSpaces?.find(space => space.id === original.mapSpaceId);
        const sameSpace = original.mapSpaceId === target.mapSpaceId;
        const directlyInside = regionParentIds(original).includes(target.id)
          && originalSpace?.parentRelation === "inside" && originalSpace.parentSpaceId === target.mapSpaceId;
        if (region === target || (!sameSpace && !directlyInside)) {
          throw new Error("收回只能放入同层区域或原本直接包含它的内部父区域；不能把上下层当作内部场景。");
        }
        const sceneName = operation.values === undefined ? text(region.name, "拟定场景名称", 80)
          : values(operation.values, ["name"]).name;
        text(sceneName, "拟定场景名称", 80);
        if (target.plannedSceneNames) {
          target.plannedSceneNames = [...new Set([...target.plannedSceneNames, sceneName])];
          target.plannedLocationCount = target.plannedSceneNames.length;
        } else {
          target.sceneFunctions = [...new Set([...(target.sceneFunctions || []), sceneName])];
          target.plannedLocationCount = (target.plannedLocationCount || 0) + 1;
        }
        merged.set(region.id, target.id);
        restructuredRegions.add(target.id);
        changedRegions.add(target.id);
        messages.push(`“${region.name}”收回为“${target.name}”中的一个拟定场景“${sceneName}”，不搬入原内部名单`);
      } else {
        messages.push(`取消区域草稿“${region.name}”及其拟定场景名单`);
      }
      // Incident links disappear with the draft; retained routes must be explicitly rerouted first.
      for (let index = passages.length - 1; index >= 0; index--) {
        const passage = passages[index];
        if (![passage.sourceRegionId, passage.targetRegionId].includes(region.id)) continue;
        changedRegions.add(passage.sourceRegionId);
        changedRegions.add(passage.targetRegionId);
        passages.splice(index, 1);
      }
      regions.splice(regions.indexOf(region), 1);
      removedRegions.add(region.id);
      if (region.mapSpaceId) vacatedSpaces.add(region.mapSpaceId);
      changedRegions.add(region.id);
    } else if (operation.op === "move_region") {
      const region = requireRegion(operation.id), target = requireRegion(operation.targetId);
      if (spaceChanges.has(region.id)) throw new Error("同一区域不能在一次修改中同时换层和平面移动");
      if (region.id === target.id || region.mapSpaceId !== target.mapSpaceId) {
        throw new Error("移动区域必须指定同一空间中不同的接入区域");
      }
      if (operation.values || operation.from || operation.to || operation.label || operation.visibleFeature) {
        throw new Error("move_region只接受id和targetId，坐标由真实通路选择");
      }
      if (addedRegions.has(region.id) || moves.has(region.id)) {
        throw new Error("move_region只移动一次已有区域；新增区域会在通路确定后自动定位");
      }
      if (creatorRegionEditMedia(source, region.id).hasMap) {
        throw new Error(`“${region.name}”已有绘制地图，当前仅支持移动未绘制区域；图块坐标和拼接尚不能同步迁移，本次未修改工程`);
      }
      moves.set(region.id, target.id);
      changedRegions.add(region.id);
    } else if (operation.op === "merge_region") {
      const region = requireRegion(operation.id), target = requireRegion(operation.targetId);
      restructuredRegions.add(region.id);
      restructuredRegions.add(target.id);
      if (region.id === target.id || region.mapSpaceId !== target.mapSpaceId) {
        throw new Error("只能合并同一空间中不同的区域；跨层地点请先调整具体通路");
      }
      const migrateRegion = (value: string | undefined) =>
        value === region.id ? target.id : value;
      for (const location of locations) {
        if (location.regionId === region.id) {
          location.regionId = target.id;
          changedLocations.add(location.id);
        }
        if (location.connectionCandidateRegionIds?.includes(region.id)) {
          location.connectionCandidateRegionIds = [...new Set(location.connectionCandidateRegionIds
            .map(key => key === region.id ? target.id : key))].filter(key => key !== location.regionId);
        }
      }
      target.sceneFunctions = [...new Set([...(target.sceneFunctions || []), ...(region.sceneFunctions || [])])];
      if (region.plannedSceneNames || target.plannedSceneNames) {
        target.plannedSceneNames = [...new Set([...(target.plannedSceneNames || []), ...(region.plannedSceneNames || [])])];
      }
      if (regionOnly) {
        // Keep the retired region's actual scope unless this batch explicitly rewrites the merged description.
        target.description = [...new Set([target.description, region.description].filter(Boolean))].join("\n");
        target.visualGuide = [...new Set([target.visualGuide, region.visualGuide].filter(Boolean))].join("\n");
        target.plannedLocationCount = (target.plannedLocationCount || 0) + (region.plannedLocationCount || 0) || undefined;
        if (region.plannedSceneNames && target.plannedSceneNames && !region.sceneFunctions?.length && !target.sceneFunctions?.length) {
          target.plannedLocationCount = target.plannedSceneNames.length;
        }
        for (let index = passages.length - 1; index >= 0; index--) {
          const passage = passages[index];
          if (passage.sourceRegionId === region.id) passage.sourceRegionId = target.id;
          if (passage.targetRegionId === region.id) passage.targetRegionId = target.id;
          if (passage.sourceRegionId === passage.targetRegionId) passages.splice(index, 1);
        }
        target.conceptImages = [...(target.conceptImages || []), ...(region.conceptImages || [])];
      }
      for (const item of regions) {
        if (regionParentIds(item).includes(region.id)) {
          setRegionParentIds(item, regionParentIds(item).map(id => id === region.id ? target.id : id));
        }
        if (item.connectedRegionIds?.includes(region.id)) {
          item.connectedRegionIds = [...new Set(item.connectedRegionIds.map(key => key === region.id ? target.id : key))]
            .filter(key => key !== item.id);
        }
      }
      target.connectedRegionIds = [...new Set([...(target.connectedRegionIds || []), ...(region.connectedRegionIds || [])])]
        .filter(key => key !== target.id && key !== region.id);
      // Retired tiles stay addressable in the project without competing for one live region slot.
      const retireMaps = (tiles: typeof illustratedRegionMaps) => {
        for (let index = tiles.length - 1; index >= 0; index--) {
          if (tiles[index].regionId !== region.id) continue;
          const [tile] = tiles.splice(index, 1);
          if (!archivedMaps.some(old => old.id === tile.id && old.imageUrl === tile.imageUrl)) archivedMaps.push(tile);
        }
      };
      retireMaps(illustratedRegionMaps);
      for (const opening of openingScenes) {
        for (const scene of [opening.scene, ...(opening.scenes || [])]) {
          if (scene.state?.flags?.presetRegionId === region.id) {
            scene.state.flags.presetRegionId = target.id;
          }
        }
        for (const node of opening.mapNodes || []) {
          node.regionId = migrateRegion(node.regionId);
        }
        for (const character of Object.values(opening.worldCharacters || {})) {
          if (character.schedule?.regionId === region.id) character.schedule.regionId = target.id;
          for (const action of character.schedule?.actions || []) {
            action.regionId = migrateRegion(action.regionId) || action.regionId;
          }
        }
        retireMaps(opening.worldExtensions?.illustratedRegionMaps || []);
      }
      for (const plans of Object.values(creatorCharacterActionsByLocationId)) {
        for (const plan of plans) {
          if (plan.regionId === region.id) plan.regionId = target.id;
        }
      }
      regions.splice(regions.indexOf(region), 1);
      merged.set(region.id, target.id);
      changedRegions.add(region.id);
      changedRegions.add(target.id);
      messages.push(`“${region.name}”并入“${target.name}”，保留全部${regionOnly ? "区域用途与素材" : "场景"}`);
    } else if (operation.op === "add_location" || operation.op === "update_location") {
      const key = id(operation.id), data = values(operation.values, locationFields);
      if (operation.op === "add_location") {
        unique(locations, key);
        const region = requireRegion(data.regionId);
        const count = locations.filter(location => location.regionId === region.id).length;
        locations.push({
          id: key, name: text(data.name, "场景名称", 120),
          description: text(data.description, "场景描述"), regionId: region.id,
          role: "other", connectionRole: "ordinary", generationMode: "text",
          x: count * 1.4, y: (count % 2) * 1.5, connections: [], imagePromptHint: "", ...data,
        });
        messages.push(`新增场景“${data.name}”`);
      } else {
        const location = requireLocation(key);
        changedRegions.add(location.regionId!);
        if (data.regionId && data.regionId !== location.regionId) {
          restructuredRegions.add(location.regionId!);
          restructuredRegions.add(data.regionId);
        }
        if (data.name) renamedLocations.set(location.name, data.name);
        Object.assign(location, data);
        if (data.description || data.name) location.visualFacts = undefined;
        messages.push(`调整场景“${location.name}”`);
      }
      changedLocations.add(key);
      changedRegions.add(requireLocation(key).regionId!);
    } else {
      const from = requireLocation(operation.from), to = requireLocation(operation.to);
      if (from.id === to.id) throw new Error("不能把场景连接到自己");
      const matches = (portal: typeof portals[number]) =>
        [portal.sourceLocationId, portal.targetLocationId].includes(from.id)
        && [portal.sourceLocationId, portal.targetLocationId].includes(to.id);
      if (operation.op === "disconnect") {
        if (!(from.connections || []).includes(to.id) && !(to.connections || []).includes(from.id)
          && !portals.some(matches)) {
          throw new Error(`无法断开“${from.name.slice(0, 80)}”与“${to.name.slice(0, 80)}”：当前候选中不存在该连接，本批修改未写入。`);
        }
        from.connections = (from.connections || []).filter(key => key !== to.id);
        to.connections = (to.connections || []).filter(key => key !== from.id);
        removedPortals.push(...portals.filter(matches));
        portals = portals.filter(portal => !matches(portal));
      } else if (spaceOf(from) === spaceOf(to)) {
        from.connections = [...new Set([...(from.connections || []), to.id])];
        to.connections = [...new Set([...(to.connections || []), from.id])];
      } else {
        let parent = from, child = to;
        if (spaces.find(space => space.id === spaceOf(parent))?.parentSpaceId === spaceOf(child)) {
          [parent, child] = [child, parent];
        }
        const childSpace = spaces.find(space => space.id === spaceOf(child));
        if (!childSpace || childSpace.parentSpaceId !== spaceOf(parent)) {
          throw new Error("跨层通路必须连接直接父子空间；请使用已存在的中转层");
        }
        if (portals.some(matches)) throw new Error("该跨层通路已存在，改变入口请先disconnect再connect");
        let portalNumber = portals.length + 1;
        while (portals.some(portal => portal.id.toLowerCase() === `edit_portal_${portalNumber}`)) portalNumber++;
        portals.push({
          id: `edit_portal_${portalNumber}`,
          parentSpaceId: spaceOf(parent)!, childSpaceId: spaceOf(child)!,
          sourceLocationId: parent.id, targetLocationId: child.id,
          direction: childSpace.parentRelation === "above" ? "up"
            : childSpace.parentRelation === "below" ? "down"
              : childSpace.parentRelation === "inside" ? "inward" : "special",
          label: text(operation.label, "跨层通路名称", 120),
          visibleFeature: text(operation.visibleFeature, "跨层入口形态", 400),
          gameplayRule: removedPortals.find(portal => portal.targetLocationId === child.id)?.gameplayRule,
        });
      }
      changedLocations.add(from.id);
      changedLocations.add(to.id);
      changedRegions.add(from.regionId!);
      changedRegions.add(to.regionId!);
      messages.push(`${operation.op === "connect" ? "连接" : "断开"}“${from.name}”与“${to.name}”`);
    }
  }
  if ([...spaceChanges].some(key => restructuredRegions.has(key))) {
    throw new Error("换层区域不能在同一批先后搬入、搬出场景或参与合并；请保留原区域和场景归属");
  }
  if (regionOnly) {
    for (const oldSpaceId of new Set([...vacatedSpaces, ...[...spaceChanges].map(key =>
      source.mapRegions?.find(region => region.id === key)?.mapSpaceId)])) {
      const space = spaces.find(item => item.id === oldSpaceId);
      if (!space || space.id === "map_space_surface" || regions.some(region => region.mapSpaceId === space.id)) continue;
      const hasReferences = spaces.some(child => child.parentSpaceId === space.id)
        || [...illustratedRegionMaps, ...archivedMaps].some(tile => tile.mapSpaceId === space.id);
      if (hasReferences) throw new Error(`“${space.name}”迁空后仍有子空间或素材引用，请先明确其归属；本次未删除旧层。`);
      spaces.splice(spaces.indexOf(space), 1);
      messages.push(`清理迁空的地图空间“${space.name}”`);
    }
  }
  for (const spaceId of relayoutSpaces) {
    const affected = regions.filter(region => region.mapSpaceId === spaceId);
    const original = (source.mapRegions || []).filter(region => region.mapSpaceId === spaceId);
    if (!affected.length) throw new Error("不能整理空的地图空间。");
    if ([...original, ...affected].some(region => creatorRegionEditMedia(source, region.id).hasMap)
      || [...illustratedRegionMaps, ...archivedMaps].some(tile => tile.mapSpaceId === spaceId && tile.imageUrl?.trim())) {
      throw new Error("该空间已有绘制地图，不能重排白模；原图和坐标保持不变。");
    }
    if ([...moves.keys()].some(key => requireRegion(key).mapSpaceId === spaceId)) {
      throw new Error("同一空间不能同时整层排版和指定邻接移动，请分别调整。");
    }
    const requested = layouts.get(spaceId);
    if (requested && (requested.length !== affected.length
      || requested.some(position => !affected.some(region => region.id === position.id)))) {
      throw new Error("整层排版须覆盖该空间最终全部区域且不能包含其他空间的区域。");
    }
    // Old no-position operations remain readable, but are accepted only when
    // their proposed packing also preserves every actual road.
    const proposed = requested || compactCreatorRegionLayout(affected.map(region => ({ ...region,
      gridX: region.gridX ?? 0, gridY: region.gridY ?? 0,
    })), { nearSquare: true });
    proposed.forEach(layout => {
      const region = requireRegion(layout.id);
      if (region.gridX !== layout.gridX || region.gridY !== layout.gridY) changedRegions.add(region.id);
      region.gridX = layout.gridX;
      region.gridY = layout.gridY;
    });
    const localIds = new Set(affected.map(region => region.id));
    const localPassages = passages.filter(p => localIds.has(p.sourceRegionId) && localIds.has(p.targetRegionId));
    const localRegions = structuredClone(affected);
    syncCreatorRegionPassageRelations(localRegions, spaces, localPassages);
    validateConnectedPassages(localRegions, localPassages);
    messages.push(`整理“${spaces.find(space => space.id === spaceId)!.name}”的紧凑排版，保留通路`);
  }
  const hasRequestedChanges = originalStructure !== JSON.stringify([regions, locations, spaces, portals]);
  const hasPassageChanges = regionOnly
    && JSON.stringify(passages) !== JSON.stringify(source.creativeBrief?.worldDesignPassages || []);
  if (!hasRequestedChanges && !hasPassageChanges && !moves.size) {
    throw new Error("没有实际内容变化，原工程保持不变");
  }
  // Scene edges are the authority for affected region relations. Grid neighbors are not routes.
  if (regionOnly) syncCreatorRegionPassageRelations(regions, spaces, passages);
  for (const region of regions) {
    const original = originalCoordinates.get(region.id);
    if (!original || relayoutSpaces.has(region.mapSpaceId || "")
      || moves.has(region.id) || spaceChanges.has(region.id)) continue;
    if (region.gridX !== original.gridX || region.gridY !== original.gridY) {
      throw new Error(`区域“${region.name}”的位置被非排版操作改动；只有明确的relayout_space才能重排已有地图。`);
    }
  }
  for (const region of regionOnly ? [] : regions) {
    if (!changedRegions.has(region.id)) continue;
    region.connectedRegionIds = [...new Set(locations.filter(location => location.regionId === region.id)
      .flatMap(location => (location.connections || []).map(key => locations.find(item => item.id === key)?.regionId))
      .filter((key): key is string => Boolean(key && key !== region.id)))];
    const parentPortals = portals.filter(portal =>
      locations.find(location => location.id === portal.targetLocationId)?.regionId === region.id);
    setRegionParentIds(region, parentPortals.map(portal =>
      locations.find(location => location.id === portal.sourceLocationId)?.regionId).filter((id): id is string => Boolean(id)));
    region.plannedLocationCount = locations.filter(location => location.regionId === region.id).length;
  }
  for (const region of regions) {
    if (!spaces.some(space => space.id === region.mapSpaceId)) throw new Error(`“${region.name}”所属空间不存在`);
  }
  for (const location of locations) {
    requireRegion(location.regionId);
    for (const key of location.connections || []) {
      const target = requireLocation(key);
      if (spaceOf(location) !== spaceOf(target)) throw new Error("跨空间连接必须使用具体跨层入口");
      if (!(target.connections || []).includes(location.id)) throw new Error(`“${location.name}”存在非双向连接`);
    }
  }
  for (const portal of portals) {
    if (spaceOf(requireLocation(portal.sourceLocationId)) !== portal.parentSpaceId
      || spaceOf(requireLocation(portal.targetLocationId)) !== portal.childSpaceId
      || spaces.find(space => space.id === portal.childSpaceId)?.parentSpaceId !== portal.parentSpaceId) {
      throw new Error("跨空间入口两端与空间层级不一致");
    }
  }
  // Final scene edges, not draft region links or operation order, determine placement.
  const neighborsOf = (region: ScenarioMapRegion) => regions.filter(other =>
    other.id !== region.id && other.mapSpaceId === region.mapSpaceId
    && (regionOnly ? region.connectedRegionIds?.includes(other.id)
      : locations.some(location => location.regionId === region.id
        && (location.connections || []).some(key => requireLocation(key).regionId === other.id))));
  const pending = new Set(regions.filter(region =>
    !relayoutSpaces.has(region.mapSpaceId!)
    && (addedRegions.has(region.id) || spaceChanges.has(region.id))).map(region => region.id));
  const placed = () => regions.filter(region => !pending.has(region.id));
  const chooseCell = (region: ScenarioMapRegion, anchors: ScenarioMapRegion[]) => {
    const occupied = placed().filter(item => item.id !== region.id && item.mapSpaceId === region.mapSpaceId);
    return anchors.flatMap(anchor => MAP_GRID_DIRECTIONS.map(direction =>
      getMapGridNeighborCoordinate(anchor, direction.side)))
      .find(cell => Number.isSafeInteger(cell.gridX) && Number.isSafeInteger(cell.gridY)
        && Math.abs(cell.gridX) <= 24 && Math.abs(cell.gridY) <= 24
        && !occupied.some(item => item.gridX === cell.gridX && item.gridY === cell.gridY)
        && neighborsOf(region).filter(neighbor => !pending.has(neighbor.id)).every(neighbor =>
          Math.abs(cell.gridX - neighbor.gridX!) + Math.abs(cell.gridY - neighbor.gridY!) === 1));
  };
  for (const [key, targetId] of moves) {
    const region = requireRegion(key), target = requireRegion(targetId);
    if (pending.has(targetId) || !neighborsOf(region).some(item => item.id === targetId)) {
      throw new Error(`“${region.name}”与“${target.name}”没有最终真实同层通路，不能移动到其旁边`);
    }
    if (getMapGridSideBetween(region, target)) continue;
    const cell = chooseCell(region, [target]);
    if (!cell) throw new Error(`“${target.name}”周围没有合法空邻格，无法移动“${region.name}”；不能占用旧区或超出地图坐标范围，旧区和素材保持不变`);
    Object.assign(region, cell);
    messages.push(`“${region.name}”移到真实接入区“${target.name}”旁`);
  }
  while (pending.size) {
    let progressed = false;
    for (const key of pending) {
      const region = requireRegion(key);
      const anchors = neighborsOf(region).filter(item => !pending.has(item.id));
      if (anchors.length) {
        const cell = chooseCell(region, anchors);
        if (!cell) continue;
        Object.assign(region, cell);
      } else {
        const hasPortal = regionOnly ? passages.some(passage => {
          const a = requireRegion(passage.sourceRegionId), b = requireRegion(passage.targetRegionId);
          return [a.id, b.id].includes(key) && a.mapSpaceId !== b.mapSpaceId;
        }) : portals.some(portal =>
          [portal.sourceLocationId, portal.targetLocationId].some(locationId => requireLocation(locationId).regionId === key));
        if (!hasPortal) continue;
        // A portal-only component has its own layer coordinates, not its parent's cell.
        const sameSpace = placed().filter(item => item.mapSpaceId === region.mapSpaceId);
        region.gridX = sameSpace.length ? Math.max(...sameSpace.map(item => item.gridX ?? 0)) + 2 : 0;
        region.gridY = sameSpace.length ? Math.min(...sameSpace.map(item => item.gridY ?? 0)) : 0;
      }
      pending.delete(key);
      progressed = true;
    }
    if (!progressed) {
      throw new Error(`新增或换层区域没有真实同层接入区的合法空邻格或独立跨层入口：${[...pending].map(key => requireRegion(key).name).join("、")}；不能占用旧区或超出地图坐标范围，旧图不会重排，也不会擅改接入通路`);
    }
  }
  for (const key of [...addedRegions, ...spaceChanges, ...moves.keys()]) {
    const region = requireRegion(key);
    if (Math.abs(region.gridX ?? 0) > 24 || Math.abs(region.gridY ?? 0) > 24) {
      throw new Error(`“${region.name}”超出地图坐标范围，原工程保持不变`);
    }
  }
  for (const [key, targetId] of moves) {
    if (!getMapGridSideBetween(requireRegion(key), requireRegion(targetId))) {
      throw new Error("本批移动互相影响，最终未保持指定接入区邻接；请分批移动");
    }
  }
  const hasMoved = [...moves.keys()].some(key => {
    const previous = source.mapRegions?.find(item => item.id === key), current = requireRegion(key);
    return previous?.gridX !== current.gridX || previous?.gridY !== current.gridY;
  });
  if (!hasRequestedChanges && !hasPassageChanges && !hasMoved) {
    throw new Error("没有实际内容变化，原工程保持不变");
  }
  const reachable = (items: ScenarioPresetLocation[], links: typeof portals) => {
    const adjacency = new Map(items.map(location => [location.id, new Set(location.connections || [])]));
    links.forEach(portal => {
      adjacency.get(portal.sourceLocationId)?.add(portal.targetLocationId);
      adjacency.get(portal.targetLocationId)?.add(portal.sourceLocationId);
    });
    const found = new Set<string>();
    const queue = [items.find(location => location.role === "start")?.id || items[0]?.id];
    while (queue.length) {
      const key = queue.pop();
      if (!key || found.has(key)) continue;
      found.add(key);
      adjacency.get(key)?.forEach(target => queue.push(target));
    }
    return { found, adjacency };
  };
  const previousReachable = reachable(source.presetLocations || [], source.mapPortals || []);
  const nextReachable = reachable(locations, portals);
  const oldIds = new Set(source.presetLocations?.map(location => location.id));
  const newlyUnreachable = locations.filter(location => !nextReachable.found.has(location.id)
    && (!oldIds.has(location.id) || previousReachable.found.has(location.id)));
  if (newlyUnreachable.length) {
    throw new Error(`修改导致场景未连接：${newlyUnreachable.map(location => location.name).join("、")}`);
  }
  findCreatorConnectionChangeLocationIds(source.presetLocations || [], locations, source.mapPortals || [], portals)
    .forEach(key => changedLocations.add(key));
  // Use the same effective image dependencies as generation, not stale saved mode flags.
  const modeOptions = creatorSceneModeOptions(source);
  const previousModes = new Map(assignCreatorSceneGenerationModes(
    source.presetLocations || [], source.mapPortals || [], modeOptions,
  ).map(location => [location.id, location.generationMode]));
  const generationPlan = assignCreatorSceneGenerationModes(locations, portals, modeOptions);
  for (const planned of generationPlan) {
    if (!changedLocations.has(planned.id) && previousModes.get(planned.id) === planned.generationMode) continue;
    const location = requireLocation(planned.id);
    if (location.generationMode && location.generationMode !== planned.generationMode) {
      messages.push(`按当前通路调整“${location.name}”的图片生成方式`);
    }
    location.generationMode = planned.generationMode;
    changedLocations.add(location.id);
    changedRegions.add(location.regionId!);
  }
  const previousIssues = regionOnly ? [] : validateCreatorLocationGraph(source.mapRegions || [], source.presetLocations || [], source.mapPortals || []);
  const issues = regionOnly ? [] : validateCreatorLocationGraph(regions, locations, portals);
  const introduced = issues.filter(issue => !previousIssues.includes(issue));
  if (introduced.length) {
    const error = new Error(introduced.slice(0, 8).join("；"));
    const overfull = locations.filter(location => (nextReachable.adjacency.get(location.id)?.size || 0) > CREATOR_MAX_SCENE_EXITS);
    if (overfull.length) {
      const describe = (location: ScenarioPresetLocation): CreatorWorldEditGraphLocation => ({
        id: location.id.slice(0, 80),
        name: String(location.name || "").slice(0, 80),
        connectionRole: ["leaf", "ordinary", "hub"].includes(location.connectionRole || "")
          ? location.connectionRole : null,
      });
      // Reuse the rejected candidate's adjacency; never alter its edges or expose scene content.
      const candidateGraph: CreatorWorldEditCandidateGraph = {
        omittedNodeCount: Math.max(0, overfull.length - 6),
        nodes: overfull.slice(0, 6).map(location => {
          const targets = [...nextReachable.adjacency.get(location.id)!];
          return {
            ...describe(location),
            actualCount: targets.length,
            omittedTargetCount: Math.max(0, targets.length - 8),
            targets: targets.slice(0, 8).map(targetId => ({
              ...describe(requireLocation(targetId)),
              isPortal: portals.some(portal =>
                portal.sourceLocationId === location.id && portal.targetLocationId === targetId
                || portal.targetLocationId === location.id && portal.sourceLocationId === targetId),
            })),
          };
        }),
      };
      Object.assign(error, { candidateGraph });
    }
    throw error;
  }
  // A connector image also becomes outdated when one of its two image sources changes.
  for (const location of generationPlan) {
    if (location.generationMode === "connector"
      && [...(nextReachable.adjacency.get(location.id) || [])].some(key => changedLocations.has(key))) {
      changedLocations.add(location.id);
      changedRegions.add(location.regionId!);
    }
  }
  for (const location of locations) {
    if (!changedLocations.has(location.id)) continue;
    const previous = normalizeLocationImagePrompt(location.imagePromptHint)
      || normalizeLocationImagePrompt(location.previousImagePromptHint);
    if (previous) location.previousImagePromptHint = previous;
    location.imagePromptHint = "";
  }
  const finalRegionId = (key: string | undefined): string | undefined => {
    while (key && merged.has(key)) key = merged.get(key);
    return key && removedRegions.has(key) ? undefined : key;
  };
  const next: Scenario = normalizeCreatorPendingVisuals({
    ...source, mapRegions: regions, presetLocations: locations, mapSpaces: spaces, mapPortals: portals,
    illustratedRegionMaps: source.illustratedRegionMaps ? illustratedRegionMaps : source.illustratedRegionMaps,
    openingScenes: source.openingScenes ? openingScenes : source.openingScenes,
    startingLocation: renamedLocations.get(source.startingLocation || "") || source.startingLocation,
    seedLocations: source.seedLocations?.map(name => renamedLocations.get(name) || name),
    illustratedMapAnchorRegionId: finalRegionId(source.illustratedMapAnchorRegionId),
    creativeBrief: {
      ...source.creativeBrief, creatorDraft: true, regionCount: regions.length,
      regionCountTarget: regions.length !== source.mapRegions?.length ? null : source.creativeBrief?.regionCountTarget,
      regionCatalog: regionOnly ? {
        ...source.creativeBrief?.regionCatalog,
        version: 1, inputHash: "", createdAt: source.creativeBrief?.regionCatalog?.createdAt || Date.now(),
        completedAt: Date.now(), mapDraft: undefined, locations: undefined,
        usedWebSearch: source.creativeBrief?.regionCatalog?.usedWebSearch || false,
        searchStatus: source.creativeBrief?.regionCatalog?.searchStatus || "not_used",
        review: source.creativeBrief?.regionCatalog?.review
          || { createdAt: Date.now(), status: "needs_review", sources: [], evidence: [], notes: [] },
        regions: regions.map(region => ({
          id: region.id, name: region.name, mapSpaceId: region.mapSpaceId!, scope: region.description!,
          plannedLocationCount: region.plannedLocationCount, sceneFunctions: region.sceneFunctions,
          ...(region.plannedSceneNames ? { plannedSceneNames: region.plannedSceneNames } : {}),
        })),
        mapSpaces: spaces,
      } : undefined,
      worldDesignConnectionDraft: undefined,
      worldDesignConnectedDraft: regionOnly ? undefined : source.creativeBrief?.worldDesignConnectedDraft,
      worldDesignPassages: regionOnly ? passages : source.creativeBrief?.worldDesignPassages,
      worldDesignSceneLinks: regionOnly ? undefined : collectCreatorRegionalSceneLinks(locations, portals),
      creatorCharacterActionsByLocationId: source.creativeBrief?.creatorCharacterActionsByLocationId
        ? creatorCharacterActionsByLocationId : source.creativeBrief?.creatorCharacterActionsByLocationId,
      worldEditArchivedMaps: archivedMaps.length ? archivedMaps : undefined,
      worldDesign: {
        ...source.creativeBrief?.worldDesign, wish: source.creativeBrief?.wish || "",
        phase: regionOnly ? "locations" : issues.length ? "connections" : "complete", error: issues.length ? issues[0] : undefined,
      },
      worldEditNotes: [...(source.creativeBrief?.worldEditNotes || []),
        instruction.trim() || patch.summary].slice(-20),
      worldEditPendingVisuals: {
        regionIds: [...new Set([...(source.creativeBrief?.worldEditPendingVisuals?.regionIds || []), ...changedRegions]
          .map(key => finalRegionId(key)).filter((key): key is string => Boolean(key)))],
        locationIds: [...new Set([...(source.creativeBrief?.worldEditPendingVisuals?.locationIds || []), ...changedLocations])],
      },
      characterRoster: source.creativeBrief?.characterRoster?.map(entry => ({
        ...entry,
        homeRegionId: finalRegionId(entry.homeRegionId),
        primaryRegionId: locations.find(location => location.id === entry.primaryLocationId)?.regionId
          || finalRegionId(entry.primaryRegionId),
        sourceRegionIds: entry.sourceRegionIds
          ? [...new Set(entry.sourceRegionIds.map(key => finalRegionId(key)!))] : entry.sourceRegionIds,
        frequentRegionIds: entry.frequentRegionIds
          ? [...new Set(entry.frequentRegionIds.map(key => finalRegionId(key)!))] : entry.frequentRegionIds,
      })),
    },
  });
  if (regionOnly) assertCreatorRegionOnlyDraft(next);
  const stableStructureIssues = validateCreatorWorldEditStructure(source, next);
  if (stableStructureIssues.length) {
    throw new Error(stableStructureIssues.slice(0, 8).join("；"));
  }
  if (!hasPassageChanges && before === creatorWorldEditRevision({ ...next, creativeBrief: source.creativeBrief })) {
    throw new Error("没有实际内容变化，原工程保持不变");
  }
  return { scenario: next, patch, messages, warnings: issues,
    changedRegionIds: [...changedRegions], changedLocationIds: [...changedLocations] };
}
import { regionParentIds, setRegionParentIds } from "./regionEntrances";
