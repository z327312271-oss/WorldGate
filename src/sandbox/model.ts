export type Region = { id: string; x: number; z: number; level: number; color: number; name: string };
export type Link = { a: string; b: string };
export type Draft = { version: 1; regions: Region[]; links: Link[] };
export type Tool = "build" | "connect" | "orbit";
export const STORAGE_KEY = "world-gate:sandbox-prototype:v1";
export const COLORS = ["#aecbbc", "#b4ccdb", "#dcb4ad", "#d7cc94"];
export const INITIAL: Draft = {
  version: 1,
  regions: [
    { id: "start", x: 0, z: 0, level: 0, color: 0, name: "起点" },
    { id: "east", x: 1, z: 0, level: 0, color: 1, name: "" },
    { id: "upper", x: 1, z: -1, level: 1, color: 2, name: "" },
    { id: "ridge", x: 0, z: -1, level: 1, color: 3, name: "" },
    { id: "west", x: -1, z: 0, level: 0, color: 2, name: "" },
    { id: "south", x: -1, z: 1, level: 0, color: 1, name: "" },
  ],
  links: [{ a: "start", b: "east" }, { a: "east", b: "upper" }, { a: "upper", b: "ridge" },
    { a: "start", b: "west" }, { a: "west", b: "south" }],
};
export function validPosition(region: Pick<Region, "x" | "z" | "level">) {
  return [region.x, region.z, region.level].every(Number.isInteger)
    && Math.abs(region.x) <= 8 && Math.abs(region.z) <= 8 && region.level >= 0 && region.level <= 4;
}
export function occupied(draft: Draft, region: Pick<Region, "x" | "z" | "level">, except?: string) {
  return draft.regions.some(item => item.id !== except && item.x === region.x
    && item.z === region.z && item.level === region.level);
}
export function canLink(a: Region, b: Region) {
  return a.id !== b.id && validPosition(a) && validPosition(b);
}
export function addRegion(draft: Draft, region: Region): Draft {
  if (draft.regions.length >= 64) throw new Error("这个试作最多容纳64个区域。");
  if (!validPosition(region)) throw new Error("落点超出沙盘范围。");
  if (occupied(draft, region)) throw new Error("这一层的位置已经有区域了。");
  return { ...draft, regions: [...draft.regions, region] };
}
export function moveRegion(draft: Draft, id: string, position: Pick<Region, "x" | "z" | "level">): Draft {
  const region = draft.regions.find(item => item.id === id);
  if (!region || !validPosition(position)) throw new Error("落点超出沙盘范围。");
  if (occupied(draft, position, id)) throw new Error("这一层的位置已经有区域了。");
  const next = { ...region, ...position };
  return { ...draft, regions: draft.regions.map(item => item.id === id ? next : item) };
}
export function toggleLink(draft: Draft, a: string, b: string): Draft {
  const first = draft.regions.find(item => item.id === a), second = draft.regions.find(item => item.id === b);
  if (!first || !second || !canLink(first, second)) throw new Error("请选择两个不同的区域。");
  const exists = draft.links.some(link => link.a === a && link.b === b || link.a === b && link.b === a);
  if (!exists && draft.links.length >= 256) throw new Error("这个试作最多容纳256条通路。");
  return { ...draft, links: exists ? draft.links.filter(link => !(link.a === a && link.b === b || link.a === b && link.b === a))
    : [...draft.links, { a, b }] };
}
export function removeRegion(draft: Draft, id: string): Draft {
  return { ...draft, regions: draft.regions.filter(item => item.id !== id),
    links: draft.links.filter(link => link.a !== id && link.b !== id) };
}
export function connectedRegions(draft: Draft, start: string) {
  const found = new Set<string>([start]);
  for (const id of found) for (const link of draft.links) {
    if (link.a === id) found.add(link.b);
    if (link.b === id) found.add(link.a);
  }
  return found;
}
export function parseDraft(value: string): Draft {
  const draft = JSON.parse(value) as Draft;
  if (draft.version !== 1 || !Array.isArray(draft.regions) || draft.regions.length > 64
    || !Array.isArray(draft.links) || draft.links.length > 256) throw new Error("沙盘草稿格式不正确。");
  const ids = new Set<string>();
  for (const region of draft.regions) {
    if (!region || typeof region.id !== "string" || !region.id || region.id.length > 100 || ids.has(region.id)
      || typeof region.name !== "string" || region.name.length > 32 || !validPosition(region)
      || !Number.isInteger(region.color) || !COLORS[region.color] || occupied(draft, region, region.id)) {
      throw new Error("沙盘草稿存在无效区域。");
    }
    ids.add(region.id);
  }
  const links = new Set<string>();
  for (const link of draft.links) {
    const a = draft.regions.find(item => item.id === link?.a), b = draft.regions.find(item => item.id === link?.b);
    const key = JSON.stringify([link?.a, link?.b].sort());
    if (!a || !b || !canLink(a, b) || links.has(key)) throw new Error("沙盘草稿存在无效连接。");
    links.add(key);
  }
  return { version: 1, regions: draft.regions.map(({ id, x, z, level, color, name }) =>
    ({ id, x, z, level, color, name })), links: draft.links.map(({ a, b }) => ({ a, b })) };
}
