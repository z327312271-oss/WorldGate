import type {
  Scenario,
  StatusPanelItem,
  StatusPanelLogEntry,
  StatusPanelUpdate,
  StatusPanelValue,
  StatusPanelValues,
  StatusValueBand,
} from "../types/game";

export const statusPanelTypeLabels: Record<StatusPanelItem["type"], string> = {
  number: "数值条",
  text: "文本",
  list: "列表",
  tags: "标签",
  toggle: "开关",
};

export const statusPanelGroupLabels: Record<NonNullable<StatusPanelItem["group"]>, string> = {
  player: "主角",
  character: "角色",
  world: "世界",
  quest: "任务",
  custom: "其他",
};

export const statusPanelGroupDescriptions: Record<NonNullable<StatusPanelItem["group"]>, string> = {
  player: "生命、体力、魔力、饥饿等主角常驻状态。",
  character: "好感、信任、心情等需要常驻显示的角色短状态。",
  world: "警戒、污染、时间、风险、天气等场景局势。",
  quest: "旧版兼容分组；新卡请把任务、线索放进世界记录。",
  custom: "作者自定义的关键数值或开关。",
};

export const statusPanelGroupOrder: NonNullable<StatusPanelItem["group"]>[] = [
  "player",
  "character",
  "world",
  "custom",
];

const statusPanelTypes: StatusPanelItem["type"][] = [
  "number",
  "text",
  "list",
  "tags",
  "toggle",
];

const statusPanelGroups: NonNullable<StatusPanelItem["group"]>[] = [
  "player",
  "character",
  "world",
  "quest",
  "custom",
];

export function createStatusItemId(label: string, existingIds: string[] = []) {
  const base =
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_\-\u4e00-\u9fa5]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) || "status";
  let id = base;
  let index = 2;
  const used = new Set(existingIds);
  while (used.has(id)) {
    id = `${base}_${index}`;
    index += 1;
  }
  return id;
}

export function createDefaultStatusItem(
  type: StatusPanelItem["type"],
  existingIds: string[] = [],
): StatusPanelItem {
  const labelByType: Record<StatusPanelItem["type"], string> = {
    number: "新数值",
    text: "新状态",
    list: "新列表",
    tags: "新标签",
    toggle: "新开关",
  };
  const label = labelByType[type];
  return {
    id: createStatusItemId(label, existingIds),
    label,
    type,
    group: "player",
    initialValue:
      type === "number"
        ? 0
        : type === "toggle"
          ? false
          : type === "list" || type === "tags"
            ? []
            : "",
    min: type === "number" ? 0 : undefined,
    max: type === "number" ? 100 : undefined,
    step: type === "number" ? 5 : undefined,
    bands: type === "number" ? [] : undefined,
    visible: true,
    aiWritable: true,
    description: "",
  };
}

export function normalizeStatusPanel(scenario: Scenario | null | undefined) {
  const panel = scenario?.statusPanel;
  const sourceItems = Array.isArray(panel?.items) ? panel.items : [];
  const usedIds = new Set<string>();
  const items = sourceItems
    .map((item, index) => {
      const type = statusPanelTypes.includes(item.type) ? item.type : "text";
      const label = String(item.label || `状态 ${index + 1}`).trim().slice(0, 24);
      const group = normalizeStatusGroup(item.group, label);
      const min = type === "number" ? finiteOr(item.min, 0) : undefined;
      const max = type === "number" ? Math.max(min || 0, finiteOr(item.max, 100)) : undefined;
      const preferredId = String(item.id || "").trim() || createStatusItemId(label);
      const id = createStatusItemId(preferredId, Array.from(usedIds));
      usedIds.add(id);
      return {
        id,
        label,
        type,
        group,
        initialValue: normalizeValueForType(item.initialValue, type),
        min,
        max,
        step: type === "number" ? Math.max(0.01, Math.abs(finiteOr(item.step, 1))) : undefined,
        bands: type === "number" ? normalizeStatusBands(item.bands, min, max) : undefined,
        visible: item.visible !== false,
        aiWritable: item.aiWritable !== false,
        description: String(item.description || "").trim().slice(0, 180),
      };
    })
    .filter((item) => item.label);

  return {
    version: panel?.version === 2 ? 2 as const : undefined,
    enabled: panel?.enabled !== false && items.length > 0,
    title: String(panel?.title || "状态栏").trim().slice(0, 18) || "状态栏",
    items,
  };
}

function normalizeStatusBands(value: unknown, min?: number, max?: number): StatusValueBand[] {
  const normalized = (Array.isArray(value) ? value : [])
    .map((band) => {
      if (!band || typeof band !== "object") return null;
      const source = band as Partial<StatusValueBand>;
      const bandMin = clampNumber(finiteOr(source.min, min ?? 0), min, max);
      const bandMax = clampNumber(finiteOr(source.max, max ?? bandMin), bandMin, max);
      const label = String(source.label || "").trim().slice(0, 24);
      if (!label) return null;
      return {
        min: bandMin,
        max: bandMax,
        label,
        meaning: String(source.meaning || "").trim().slice(0, 180) || undefined,
      } satisfies StatusValueBand;
    })
    .filter(Boolean)
    .sort((a, b) => a!.min - b!.min || a!.max - b!.max) as StatusValueBand[];

  return normalized.filter((band, index) => index === 0 || band.min > normalized[index - 1].max).slice(0, 12);
}

export function getStatusValueBand(item: StatusPanelItem, value: unknown) {
  if (item.type !== "number") return undefined;
  const number = finiteOr(value, finiteOr(item.initialValue, 0));
  return item.bands?.find((band) => number >= band.min && number <= band.max);
}

function normalizeStatusGroup(group: unknown, label: string): NonNullable<StatusPanelItem["group"]> {
  if (statusPanelGroups.includes(group as NonNullable<StatusPanelItem["group"]>)) {
    return group as NonNullable<StatusPanelItem["group"]>;
  }

  const text = label.toLowerCase();
  if (/任务|目标|线索|委托|事件|进度|方向|漫游|mission|quest|clue|goal/.test(text)) return "quest";
  if (/世界|地点|场景|警戒|追踪|危险|天气|时间|门|机关|气氛|光色|印象|world|area|location/.test(text)) return "world";
  if (/好感|关系|心情|角色|灵梦|魔理沙|reimu|marisa|relation|mood/.test(text)) return "character";
  return "player";
}

export function createInitialStatusValues(scenario: Scenario | null | undefined) {
  const panel = normalizeStatusPanel(scenario);
  const values: StatusPanelValues = {};
  for (const item of panel.items) {
    values[item.id] = cloneStatusValue(item.initialValue);
  }
  return values;
}

export function createInitialCharacterStatusValues(
  scenario: Scenario | null | undefined,
  overrides?: StatusPanelValues | null,
) {
  const values: StatusPanelValues = {};
  for (const item of normalizeStatusPanel(scenario).items) {
    if (item.group !== "character") continue;
    const value = overrides && Object.prototype.hasOwnProperty.call(overrides, item.id)
      ? overrides[item.id]
      : item.initialValue;
    values[item.id] = normalizeValueForItem(value, item);
  }
  return values;
}

export function mergeStatusValues(
  scenario: Scenario | null | undefined,
  values: StatusPanelValues | null | undefined,
) {
  const initial = createInitialStatusValues(scenario);
  const normalized: StatusPanelValues = { ...initial };
  const panel = normalizeStatusPanel(scenario);
  const itemsById = new Map(panel.items.map((item) => [item.id, item]));

  for (const [id, value] of Object.entries(values || {})) {
    const item = itemsById.get(id);
    if (!item) continue;
    normalized[id] = normalizeValueForItem(value, item);
  }

  return normalized;
}

export function applyStatusUpdates(
  scenario: Scenario | null | undefined,
  currentValues: StatusPanelValues,
  updates: StatusPanelUpdate[] | null | undefined,
  options: { allowLocked?: boolean } = {},
) {
  const panel = normalizeStatusPanel(scenario);
  const itemsById = new Map(panel.items.map((item) => [item.id, item]));
  const nextValues: StatusPanelValues = { ...mergeStatusValues(scenario, currentValues) };
  const logEntries: StatusPanelLogEntry[] = [];

  for (const update of Array.isArray(updates) ? updates : []) {
    const item = itemsById.get(String(update.itemId || ""));
    if (!item || (item.aiWritable === false && !options.allowLocked)) continue;
    if (panel.version === 2) {
      const stepDelta = Number(update.stepDelta);
      if (item.type !== "number" || !Number.isInteger(stepDelta) || stepDelta === 0 || Math.abs(stepDelta) > 3) {
        continue;
      }
    }
    const previousValue = cloneStatusValue(nextValues[item.id]);
    const nextValue = applyOneUpdate(item, previousValue, update);
    nextValues[item.id] = nextValue;
    logEntries.push({
      ...update,
      id: `status_log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      itemId: item.id,
      label: item.label,
      group: item.group,
      previousValue,
      nextValue,
      reason: String(update.reason || "").trim().slice(0, 120),
      createdAt: Date.now(),
    });
  }

  return { values: nextValues, logs: logEntries };
}

export function formatStatusValue(value: StatusPanelValue | undefined) {
  if (Array.isArray(value)) return value.join("、") || "无";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (value === undefined || value === null) return "";
  return String(value);
}

function applyOneUpdate(
  item: StatusPanelItem,
  currentValue: StatusPanelValue | undefined,
  update: StatusPanelUpdate,
): StatusPanelValue {
  if (item.type === "number") {
    const current = finiteOr(currentValue, finiteOr(item.initialValue, 0));
    const stepDelta = Number.isFinite(Number(update.stepDelta))
      ? Math.max(-3, Math.min(3, Math.trunc(Number(update.stepDelta))))
      : null;
    const rawNext =
      stepDelta !== null
        ? current + stepDelta * Math.max(0.01, finiteOr(item.step, 1))
        : update.operation === "add"
        ? current + finiteOr(update.value, 0)
        : finiteOr(update.value, current);
    return clampNumber(rawNext, item.min, item.max);
  }

  if (item.type === "toggle") {
    if (update.operation === "toggle") return !Boolean(currentValue);
    if (typeof update.value === "boolean") return update.value;
    if (typeof update.value === "string") return /^(true|yes|on|是|开启)$/i.test(update.value);
    return Boolean(update.value);
  }

  if (item.type === "list" || item.type === "tags") {
    const current = Array.isArray(currentValue)
      ? currentValue.map(String)
      : String(currentValue || "")
          .split(/[、,\n]/)
          .map((part) => part.trim())
          .filter(Boolean);
    const incoming = Array.isArray(update.value)
      ? update.value.map(String)
      : String(update.value || "")
          .split(/[、,\n]/)
          .map((part) => part.trim())
          .filter(Boolean);
    if (update.operation === "remove") {
      const removeSet = new Set(incoming);
      return current.filter((entry) => !removeSet.has(entry));
    }
    if (update.operation === "append") {
      return Array.from(new Set([...current, ...incoming])).slice(0, 20);
    }
    return incoming.slice(0, 20);
  }

  return String(update.value ?? "").slice(0, 120);
}

function normalizeValueForType(value: StatusPanelValue | undefined, type: StatusPanelItem["type"]) {
  if (type === "number") return finiteOr(value, 0);
  if (type === "toggle") return Boolean(value);
  if (type === "list" || type === "tags") {
    return Array.isArray(value)
      ? value.map(String).filter(Boolean)
      : String(value || "")
          .split(/[、,\n]/)
          .map((part) => part.trim())
          .filter(Boolean);
  }
  return String(value || "");
}

function normalizeValueForItem(
  value: StatusPanelValue | undefined,
  item: StatusPanelItem,
) {
  const normalized = normalizeValueForType(value, item.type);
  return item.type === "number"
    ? clampNumber(Number(normalized), item.min, item.max)
    : normalized;
}

function cloneStatusValue(value: StatusPanelValue | undefined) {
  if (Array.isArray(value)) return [...value];
  return value;
}

function finiteOr(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clampNumber(value: number, min?: number, max?: number) {
  let next = value;
  if (Number.isFinite(Number(min))) next = Math.max(Number(min), next);
  if (Number.isFinite(Number(max))) next = Math.min(Number(max), next);
  return Math.round(next * 100) / 100;
}
