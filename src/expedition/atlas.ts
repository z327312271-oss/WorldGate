import type { IllustratedRegionMapTile, ScenarioMapRegion } from '../types/game';
import type { TravelMapNode, TravelMapControls } from '../components/gameScreen/travelMapLayer';
import { DISTRICTS, EVENTS, itinerary, townById, type District, type ExpeditionState, type EventId, type TownId } from './model';

// Fixed coordinates belong to places, never to the current choice slot. B stays
// in the same place when A is visited, even when it becomes the first choice.
export const TOWN_POSITIONS: Record<TownId, [number, number]> = {
  home: [0, 0], a: [5, 0], b: [4, -5], c: [6, 5], d: [11, -2], e: [12, 5], f: [16, 0],
};
export const ATLAS_SPACES = [{ id: 'expedition-atlas', name: '居住脊外缘', kind: 'surface' as const, parentSpaceId: null }];
export const townRegion = (id: TownId, district: District = 'gate') => `town:${id}:${district}`;
type Point = { x: number; y: number };
function routePoint(origin: TownId, destination: TownId, t: number): Point {
  const [ax, ay] = TOWN_POSITIONS[origin], [bx, by] = TOWN_POSITIONS[destination];
  const u = 1 - t, endTangent = bx < ax + 2 ? 2 : -1.5;
  return { x: u ** 3 * ax + 3 * u * u * t * (ax + 2) + 3 * u * t * t * (bx + endTangent) + t ** 3 * bx,
    y: u ** 3 * ay + 3 * u * u * t * ay + 3 * u * t * t * by + t ** 3 * by };
}
export function roadGeometry(origin: TownId, destination: TownId, events: EventId[]) {
  const freePoint = (p: Point, occupied: Point[]) => {
    const free = (q: Point) => Object.values(TOWN_POSITIONS).every(([x, y]) =>
      q.x < x - 3.05 || q.x > x + 1.05 || q.y < y - 2.05 || q.y > y + 1.05)
      && occupied.every(other => Math.abs(other.x - q.x) >= 1.3 || Math.abs(other.y - q.y) >= 1.3);
    if (free(p)) return p;
    // Reserve the full five-district footprint even before its contents are revealed.
    // Find the nearest free cartographic cell; inserting a detour never moves old cells.
    const candidates: Point[] = [];
    for (let dx = -8; dx <= 8; dx++) for (let dy = -8; dy <= 8; dy++)
      candidates.push({ x: p.x + dx * .55, y: p.y + dy * .55 });
    candidates.sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - (b.x - p.x) ** 2 - (b.y - p.y) ** 2);
    return candidates.find(free) || p;
  };
  const reserved: Point[] = [];
  let base: Point[] = [];
  for (const id of Object.keys(TOWN_POSITIONS) as TownId[]) {
    if (id === 'home' || id === origin) continue;
    const count = itinerary(id).events.length, points: Point[] = [];
    for (let i = 0; i < count; i++) {
      const p = freePoint(routePoint(origin, id, (i + 1) / (count + 1)), reserved);
      points.push(p); reserved.push(p);
    }
    if (id === destination) base = points;
  }
  let baseIndex = -1;
  return events.map(event => {
    if (event !== 'stairs') baseIndex++;
    const p = base[Math.max(0, Math.min(baseIndex, base.length - 1))];
    const next = base[baseIndex + 1] || { x: TOWN_POSITIONS[destination][0], y: TOWN_POSITIONS[destination][1] };
    const point = event === 'stairs' ? freePoint({ x: (p.x + next.x) / 2 + .6, y: (p.y + next.y) / 2 + 1.15 }, reserved) : p;
    if (event === 'stairs') reserved.push(point);
    return { id: `road:${origin}:${destination}:${baseIndex}${event === 'stairs' ? ':detour' : ''}`,
      event, ...point };
  });
}
const images = new Map<string, string>();
function tileImage(kind: string) {
  if (images.has(kind)) return images.get(kind)!;
  const fog = kind === 'fog', road = kind === 'road', stairs = kind === 'stairs';
  const palette: Record<string, string> = { inn: '#8c9277', workshop: '#7c9597', radio: '#819989', market: '#a09273', gate: '#718980' };
  let marks = '';
  if (fog) {
    marks = '<path d="M72 390V200H120V134H172V233H209V91H270V175H305V137H365V238H412V390Z" fill="#060d10" stroke="#4e6468" stroke-width="5"/><path d="M40 422H472" stroke="#66827f" stroke-width="3" stroke-dasharray="9 9"/>';
  } else if (road || stairs) {
    marks = `<path d="M0 210H512V310H0" fill="#7c8981"/><path d="M0 202H512M0 319H512" stroke="#c7c0a0" stroke-width="8"/><path d="M20 258H492" stroke="#384b4c" stroke-width="5" stroke-dasharray="26 16"/><g fill="#33484b" stroke="#859b90" stroke-width="5"><rect x="42" y="38" width="140" height="110"/><rect x="318" y="372" width="149" height="105"/></g>${stairs ? '<path d="M50 192H120V160H190V128H260V96H330V64H410" fill="none" stroke="#e1bd7d" stroke-width="15"/>' : '<path d="M40 403H225V361M312 50V151H470" fill="none" stroke="#627779" stroke-width="16"/>'}`;
  } else {
    marks = '<path d="M0 256H512M255 0V512" stroke="#c3bda5" stroke-width="60"/><g fill="#344c4d" stroke="#bdc4ac" stroke-width="5"><rect x="32" y="35" width="150" height="133"/><rect x="331" y="35" width="140" height="146"/><rect x="38" y="333" width="151" height="141"/><rect x="329" y="330" width="145" height="120"/></g><g stroke="#789789" fill="none" stroke-width="8"><path d="M52 60H159V140H52ZM353 62H446V157H353ZM58 357H165V450H58ZM350 353H450V426H350Z"/></g><g fill="#e2c587"><rect x="62" y="70" width="14" height="27"/><rect x="112" y="70" width="14" height="27"/><rect x="357" y="80" width="13" height="25"/></g>';
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" fill="${fog ? '#132228' : road || stairs ? '#2a4045' : palette[kind] || '#75877c'}"/>${marks}<rect x="5" y="5" width="502" height="502" fill="none" stroke="${fog ? '#3f555c' : '#9bada0'}" stroke-width="4"/></svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`; images.set(kind, url); return url;
}

export function buildAtlas(state: ExpeditionState, selected: TownId | null) {
  const tiles: IllustratedRegionMapTile[] = [], regions: ScenarioMapRegion[] = [], nodes: TravelMapNode[] = [];
  const paths: TravelMapControls['paths'] = [];
  const actions = new Map<string, { type: 'district'; district: District } | { type: 'route'; destination: TownId } | { type: 'current' | 'advance' | 'enter' }>();
  const revealed = new Set<TownId>(['home', ...state.journal.map(j => j.destination)]);
  const trip = state.trip;
  let currentRegionId = townRegion(state.town, state.phase === 'arrival' ? 'gate' : state.district);
  let nextRegionId: string | null = null;
  function tile(id: string, name: string, p: Point, kind: string) {
    if (tiles.some(t => t.regionId === id)) return;
    regions.push({ id, name, description: name, type: 'transit', mapSpaceId: ATLAS_SPACES[0].id, gridX: p.x, gridY: p.y, connectedRegionIds: [] });
    tiles.push({ id, regionId: id, mapSpaceId: ATLAS_SPACES[0].id, name, gridX: p.x, gridY: p.y,
      imageUrl: tileImage(kind), overlapRatio: 0, displayOverlap: 0, stitchVersion: 3, markers: [], createdAt: 0 });
  }
  for (const id of [...revealed, ...state.pool]) {
    const [x, y] = TOWN_POSITIONS[id];
    if (revealed.has(id)) {
      for (const d of DISTRICTS) {
        const rid = townRegion(id, d.id);
        tile(rid, d.name, { x: x + d.x - 2, y: y + d.y - 1 }, d.id);
        if (id === state.town) {
          const interactive = state.phase === 'town' || state.phase === 'arrival';
          nodes.push({ regionId: rid, label: d.id === 'gate' ? townById(id).name : d.name,
            detail: d.id === 'gate' ? (state.phase === 'arrival' ? '已抵达 · 入城' : '城门') : undefined,
            kind: 'district', status: state.phase !== 'road' && rid === currentRegionId ? 'current' : 'available', interactive });
          if (interactive) actions.set(rid, state.phase === 'arrival' ? { type: 'enter' } : { type: 'district', district: d.id });
        } else if (d.id === 'gate') nodes.push({ regionId: rid, label: townById(id).name, detail: '走过的城镇', kind: 'town', status: 'passed', interactive: false });
      }
    } else {
      const rid = townRegion(id), active = state.phase === 'road' && trip?.destination === id;
      const atEnd = active && trip.resolved && trip.index === trip.events.length - 1;
      tile(rid, `未知城镇 ${id.toUpperCase()}`, { x, y }, 'fog');
      nodes.push({ regionId: rid, label: `未知城镇 ${id.toUpperCase()}`, kind: 'fog',
        detail: active ? atEnd ? '亮灯了 · 点击抵达' : '本程终点' : `${itinerary(id).events.length} 区 · ${itinerary(id).risk}风险`,
        status: atEnd ? 'next' : selected === id || active ? 'selected' : state.phase === 'road' ? 'locked' : 'available',
        interactive: state.phase === 'town' || !!atEnd });
      if (state.phase === 'town') actions.set(rid, { type: 'route', destination: id });
      if (atEnd) { actions.set(rid, { type: 'advance' }); nextRegionId = rid; }
    }
  }
  // Keep the traveled road on the atlas, including its actual detours.
  for (const j of state.journal) {
    const events = j.choices.map(choice => (Object.keys(EVENTS) as EventId[]).find(id => choice.startsWith(`${EVENTS[id].title}：`))!) .filter(Boolean);
    const geometry = roadGeometry(j.origin, j.destination, events);
    for (const p of geometry) tile(p.id, EVENTS[p.event].title, p, p.event === 'stairs' ? 'stairs' : 'road');
    paths.push({ regionIds: [townRegion(j.origin), ...geometry.map(p => p.id), townRegion(j.destination)], status: 'passed' });
  }
  for (const id of state.pool) {
    const active = state.phase === 'road' && trip?.destination === id;
    const geometry = roadGeometry(state.town, id, active ? trip.events : itinerary(id).events);
    const routeSelected = active || selected === id;
    for (let i = 0; i < geometry.length; i++) {
      const p = geometry[i], current = active && trip.index === i, passed = active && trip.index > i;
      const next = active && trip.resolved && trip.index + 1 === i && state.supplies > 0;
      tile(p.id, EVENTS[p.event].title, p, p.event === 'stairs' ? 'stairs' : 'road');
      nodes.push({ regionId: p.id, kind: 'road', label: p.event === 'stairs' ? '↗' : `${i + 1}`,
        detail: current ? EVENTS[p.event].title : next ? '进入' : p.event === 'stairs' ? '绕行' : undefined,
        status: current ? 'current' : next ? 'next' : passed ? 'passed' : routeSelected ? 'selected' : state.phase === 'road' ? 'locked' : 'available',
        interactive: current || next || state.phase === 'town' });
      if (current) { currentRegionId = p.id; actions.set(p.id, { type: 'current' }); }
      if (next) { nextRegionId = p.id; actions.set(p.id, { type: 'advance' }); }
      if (state.phase === 'town') actions.set(p.id, { type: 'route', destination: id });
    }
    paths.push({ regionIds: [townRegion(state.town), ...geometry.map(p => p.id), townRegion(id)],
      status: routeSelected ? 'selected' : state.phase === 'road' ? 'locked' : 'available' });
  }
  for (const path of paths) for (let i = 1; i < path.regionIds.length; i++) {
    const a = regions.find(r => r.id === path.regionIds[i - 1]), b = regions.find(r => r.id === path.regionIds[i]);
    if (a && b) { a.connectedRegionIds = [...new Set([...a.connectedRegionIds!, b.id])]; b.connectedRegionIds = [...new Set([...b.connectedRegionIds!, a.id])]; }
  }
  return { tiles, regions, nodes, paths, actions, currentRegionId, nextRegionId };
}
