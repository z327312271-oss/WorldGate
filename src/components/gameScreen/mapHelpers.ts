import type { Scenario, SceneMapNode } from "../../types/game";

export type KnownMapLocation = NonNullable<Scenario["presetLocations"]>[number];

export type MapGraphNode =
  | {
      kind: "scene";
      id: string;
      label: string;
      locationKey: string;
      sceneId: string;
      regionId?: string;
      x: number;
      y: number;
      z?: number;
      floorLabel?: string;
      visits: number;
      visitState?: SceneMapNode["visitState"];
    }
  | {
      kind: "preset";
      id: string;
      label: string;
      locationKey: string;
      regionId?: string;
      x: number;
      y: number;
      z?: number;
      floorLabel?: string;
      role?: KnownMapLocation["role"];
      description?: string;
    };

export type SceneMapGraphNode = Extract<MapGraphNode, { kind: "scene" }>;
export type PresetMapGraphNode = Extract<MapGraphNode, { kind: "preset" }>;

export const presetLocationRoleLabels: Record<NonNullable<KnownMapLocation["role"]>, string> = {
  start: "起点",
  home: "住所",
  market: "交易",
  transit: "交通",
  safe: "安全",
  danger: "高危",
  goal: "目标",
  service: "服务",
  landmark: "地标",
  other: "已知",
};

export function normalizeGraphZ(node?: Pick<MapGraphNode, "z"> | null) {
  const z = Number(node?.z);
  return Number.isFinite(z) ? Number(z.toFixed(2)) : 0;
}

export function getGraphFloorLabel(node?: Pick<MapGraphNode, "z" | "floorLabel"> | null) {
  const label = String(node?.floorLabel || "").trim();
  if (label) return label;
  const z = normalizeGraphZ(node);
  if (z === 0) return "";
  return `高度 ${z > 0 ? "+" : ""}${z}`;
}

export const mapConnectionTypeLabels: Record<string, string> = {
  path: "路径",
  threshold: "出入口",
  passage: "通路",
  vertical: "上下",
  transit: "转移",
  bridge: "连接",
  portal: "异路",
  boundary: "边界",
  unknown: "连接",
};

export function normalizeMapLocationKey(value: string | undefined | null) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

export function buildFallbackKnownMapLocations(scenario: Scenario | null | undefined): KnownMapLocation[] {
  if (!scenario) return [];
  if (scenario.presetLocations?.length) return scenario.presetLocations;

  const names = [
    scenario.startingLocation,
    ...(scenario.seedLocations || []),
  ]
    .map((name) => String(name || "").trim())
    .filter(Boolean);
  const used = new Set<string>();
  const uniqueNames = names.filter((name) => {
    const key = normalizeMapLocationKey(name);
    if (!key || used.has(key)) return false;
    used.add(key);
    return true;
  });

  return uniqueNames.map((name, index) => {
    const angle = (index / Math.max(1, uniqueNames.length)) * Math.PI * 2 - Math.PI / 2;
    const radius = index === 0 ? 0 : 1.72 + Math.floor(index / 8) * 0.72;
    return {
      id: `seed_location_${index + 1}`,
      name,
      role: index === 0 ? "start" : "other",
      x: Number((Math.cos(angle) * radius).toFixed(2)),
      y: Number((Math.sin(angle) * radius).toFixed(2)),
      z: 0,
      floorLabel: "",
      connections: index > 0 ? ["seed_location_1"] : [],
    };
  });
}
