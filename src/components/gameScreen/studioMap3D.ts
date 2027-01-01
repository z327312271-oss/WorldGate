import * as THREE from "three";
import { createStudioMapRaycastGeometry } from "./studioMapRaycast";

// RULES G27/G28: building the map happens on the same 3D white-model map the
// player looks at. Drag an unlinked region to another cell, drop it on the
// slot bar to put it away, click a "+" cell to add a region or place a
// stowed one. Presentation only: every change is a callback to the editor.
// 2026-11-05 (owner): names always visible, tiles colored by link state,
// a visible seam between blocks, and the layer "+" directly above / below.

/** The vertical "+" of the selected region: into an existing layer's cell, or a new layer. */
export type StudioVerticalSlot = {
  direction: "up" | "down";
  label: string;
  title: string;
  /** Existing layer and its local cell; absent = the click creates a new layer. */
  spaceId?: string;
  cell?: { x: number; y: number };
};

export type StudioMapControls = {
  /** The same project is open on another tab. Keep resources but stop drawing. */
  suspended?: boolean;
  /** Build mode is on: show "+" cells and allow dragging. Names and colors show either way. */
  enabled: boolean;
  disabled: boolean;
  /** "pick" = choosing regions to link; clicks toggle instead of select. */
  mode: "build" | "pick";
  linkedRegionIds: ReadonlySet<string>;
  pickedRegionIds: ReadonlySet<string>;
  warningRegionIds: ReadonlySet<string>;
  /** RULES G54: undrawn regions that can be drawn next (they touch something drawn). */
  drawableRegionIds?: ReadonlySet<string>;
  /** A stowed region waiting to be placed; "+" cells then mean "put it here". */
  heldName: string;
  /** "+" cells appear around this region (or around every region while holding one). */
  selectedRegionId: string;
  verticalSlots: StudioVerticalSlot[];
  /** DOM element that accepts a dragged region (the slot bar). */
  stowTarget: () => HTMLElement | null;
  onCell: (spaceId: string, cell: { x: number; y: number }, point: { x: number; y: number }) => void;
  onVertical: (slot: StudioVerticalSlot, point: { x: number; y: number }) => void;
  onMove: (regionId: string, spaceId: string, cell: { x: number; y: number }) => void;
  onStow: (regionId: string) => void;
  onPick: (regionId: string) => void;
  onSelect: (regionId: string) => void;
  onError: (message: string) => void;
};

export type StudioTileEntry = {
  regionId: string;
  name: string;
  /** The region already has its map picture: it replaces the white block as in the game. */
  drawn?: boolean;
  spaceId: string;
  gridX: number;
  gridY: number;
  plane: THREE.Mesh;
  tileSize: number;
  tileStep: number;
};
const NEIGHBORS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** Tile colors: white = not linked yet, mint = linked, amber = written for another layer, blue = picked. */
export const STUDIO_TILE_COLORS = { plain: 0xdce2e3, linked: 0x8fd9b6, warning: 0xeec27c, picked: 0x8fbfff, drawable: 0xf6e3a6 } as const;
const WHITE = new THREE.Color(0xffffff);

type Anchor = { element: HTMLElement; point: THREE.Vector3; kind: "name" | "control"; entry?: StudioTileEntry };

function selectionRing(size: number) {
  const outer = size / 2 + size * 0.035, inner = size / 2 - size * 0.02;
  const shape = new THREE.Shape([new THREE.Vector2(-outer, -outer), new THREE.Vector2(outer, -outer),
    new THREE.Vector2(outer, outer), new THREE.Vector2(-outer, outer)]);
  shape.holes.push(new THREE.Path([new THREE.Vector2(-inner, -inner), new THREE.Vector2(-inner, inner),
    new THREE.Vector2(inner, inner), new THREE.Vector2(inner, -inner)]));
  const ring = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({
    color: 0xe6c278, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  }));
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 115;
  ring.visible = false;
  return ring;
}

export function createStudioMap3D({ stage, camera, scene, entries, getControls, render, layerGap = 3.6 }: {
  stage: HTMLElement;
  camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;
  entries: StudioTileEntry[];
  getControls: () => StudioMapControls;
  render: () => void;
  /** Height between stacked layers, for a "+" over an empty new layer. */
  layerGap?: number;
}) {
  const ghost = new THREE.Mesh(
    new THREE.BoxGeometry(1, 0.1, 1),
    new THREE.MeshBasicMaterial({ color: 0xe6c278, transparent: true, opacity: 0.32, depthWrite: false }),
  );
  ghost.visible = false;
  ghost.renderOrder = 120;
  scene.add(ghost);
  const ring = selectionRing(entries[0]?.tileSize || 2.35);
  scene.add(ring);
  let guide: THREE.LineSegments | null = null;
  const overlay = document.createElement("div");
  overlay.className = "wg-creation-anchors wg-studio-anchors";
  stage.append(overlay);
  const anchors: Anchor[] = [];
  const raycaster = new THREE.Raycaster();
  const proxyGeometryBySource = new Map<string, THREE.BufferGeometry>();
  const proxyByEntry = new Map<string, THREE.Mesh>();
  const raycastProxy = (entry: StudioTileEntry) => {
    const source = entry.plane.geometry;
    let geometry = proxyGeometryBySource.get(source.uuid);
    if (!geometry) {
      geometry = createStudioMapRaycastGeometry(source);
      proxyGeometryBySource.set(source.uuid, geometry);
    }
    let proxy = proxyByEntry.get(entry.regionId);
    if (!proxy || proxy.geometry !== geometry) {
      proxy = new THREE.Mesh(geometry, entry.plane.material);
      proxy.matrixAutoUpdate = false;
      proxy.userData.studioEntry = entry;
      proxyByEntry.set(entry.regionId, proxy);
    }
    proxy.matrix.copy(entry.plane.matrixWorld);
    proxy.matrixWorldNeedsUpdate = true;
    proxy.visible = entry.plane.visible;
    return proxy;
  };
  const pointer = new THREE.Vector2();
  let hoveredRegionId = "";
  let drag: {
    pointerId: number; startX: number; startY: number; moved: boolean;
    entry: StudioTileEntry; plane: THREE.Plane; start: THREE.Vector3;
    cell: { x: number; y: number }; overStow: boolean;
  } | null = null;
  // RULES G34 (owner 2026-11-06: "你怎么会把区域之间分开呢"): tiles stay joined exactly as on
  // the game map; undrawn regions are told apart by a thin edge line, not by a gap.

  const setRay = (event: { clientX: number; clientY: number }) => {
    const rect = stage.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / Math.max(1, rect.width) * 2 - 1,
      1 - (event.clientY - rect.top) / Math.max(1, rect.height) * 2);
    camera.updateMatrixWorld();
    scene.updateMatrixWorld(true);
    raycaster.setFromCamera(pointer, camera);
  };
  const visiblePlanes = () => entries.filter(entry => entry.plane.visible).map(raycastProxy);
  const pick = (event: { clientX: number; clientY: number }) => {
    setRay(event);
    const hit = raycaster.intersectObjects(visiblePlanes(), false)[0];
    return (hit?.object as THREE.Mesh | undefined)?.userData.studioEntry as StudioTileEntry | undefined;
  };
  const cellPoint = (base: StudioTileEntry, x: number, y: number) => base.plane.position.clone()
    .add(new THREE.Vector3((x - base.gridX) * base.tileStep, 0.06, (y - base.gridY) * base.tileStep));
  const overElement = (element: HTMLElement | null, event: { clientX: number; clientY: number }) => {
    if (!element) return false;
    const r = element.getBoundingClientRect();
    return event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
  };
  const place = (element: HTMLElement, point: THREE.Vector3, width: number, height: number) => {
    const p = point.clone().project(camera);
    element.hidden = p.z < -1 || p.z > 1 || Math.abs(p.x) > 0.97 || Math.abs(p.y) > 0.95;
    element.style.transform = `translate(-50%, -50%) translate(${(p.x + 1) * width / 2}px, ${(1 - p.y) * height / 2}px)`;
    return p;
  };
  // Is the name's point hidden behind another tile (e.g. a layer stacked above)?
  const occluded = (entry: StudioTileEntry, point: THREE.Vector3) => {
    const from = camera.position.clone();
    const direction = point.clone().sub(from);
    const distance = direction.length();
    raycaster.set(from, direction.normalize());
    const hit = raycaster.intersectObjects(visiblePlanes(), false)[0];
    return Boolean(hit && (hit.object as THREE.Mesh).userData.studioEntry !== entry && hit.distance < distance - 0.05);
  };
  // A layer that holds a single region already shows that name on its layer tag.
  const soloSpaces = new Set([...entries.reduce((count, entry) => count.set(entry.spaceId, (count.get(entry.spaceId) || 0) + 1),
    new Map<string, number>())].filter(([, count]) => count === 1).map(([spaceId]) => spaceId));
  const paint = (controls: StudioMapControls) => {
    for (const entry of entries) {
      const material = entry.plane.material as THREE.MeshBasicMaterial;
      const picked = controls.mode === "pick" && controls.enabled && controls.pickedRegionIds.has(entry.regionId);
      const state = picked ? "picked" : controls.warningRegionIds.has(entry.regionId) ? "warning"
        : controls.drawableRegionIds?.has(entry.regionId) ? "drawable"
        : controls.linkedRegionIds.has(entry.regionId) ? "linked" : "plain";
      const color = new THREE.Color(STUDIO_TILE_COLORS[state]);
      // A drawn tile shows its picture untinted (RULES G34); only picking marks it.
      if (material.map || entry.drawn) color.copy(picked ? WHITE.clone().lerp(color, 0.4) : WHITE);
      else if (entry.regionId === hoveredRegionId || entry.regionId === controls.selectedRegionId) color.lerp(WHITE, 0.35);
      material.color.copy(color);
    }
    const selected = entries.find(entry => entry.regionId === controls.selectedRegionId && entry.plane.visible);
    if (guide) guide.visible = Boolean(selected) && !drag && controls.enabled;
    ring.visible = Boolean(selected) && !drag;
    if (selected) {
      ring.position.copy(selected.plane.position).add(new THREE.Vector3(0, 0.05, 0));
      const size = (selected.tileSize / (entries[0]?.tileSize || selected.tileSize)) * (selected.plane.scale.x || 1);
      ring.scale.set(size, size, 1);
      (ring.material as THREE.MeshBasicMaterial).opacity = (selected.plane.material as THREE.MeshBasicMaterial).opacity;
    }
  };
  // Map-style labels (owner 2026-11-05: showing every name at once was too busy):
  // a name shows only where it fits — big enough tile, not behind another layer,
  // not on top of a more important name or a layer tag. Zooming in reveals more;
  // the selected and hovered regions always show.
  const layoutNames = (controls: StudioMapControls, names: Array<{ anchor: Anchor; p: THREE.Vector3; tilePixels: number }>, width: number, height: number) => {
    const bounds = stage.getBoundingClientRect();
    const taken: Array<{ x: number; y: number; w: number; h: number }> = [];
    stage.querySelectorAll<HTMLElement>(".wg-map-space-labels > *").forEach(tag => {
      if (tag.hidden) return;
      const r = tag.getBoundingClientRect();
      if (r.width && r.height) taken.push({ x: r.left - bounds.left, y: r.top - bounds.top, w: r.width, h: r.height });
    });
    const ranked = names.map(item => {
      const id = item.anchor.entry!.regionId;
      const focus = id === controls.selectedRegionId || id === hoveredRegionId;
      const flagged = controls.warningRegionIds.has(id) || (controls.mode === "pick" && controls.pickedRegionIds.has(id));
      return { ...item, focus, rank: focus ? 3 : flagged ? 2 : 1 };
    }).sort((a, b) => b.rank - a.rank || b.tilePixels - a.tilePixels);
    // Measure once after all positions are written, then decide.
    const sizes = ranked.map(item => ({ w: item.anchor.element.offsetWidth, h: item.anchor.element.offsetHeight }));
    ranked.forEach((item, index) => {
      const { entry, element } = item.anchor;
      const x = (item.p.x + 1) * width / 2 - sizes[index].w / 2;
      const y = (1 - item.p.y) * height / 2 - sizes[index].h / 2;
      const box = { x: x - 3, y: y - 2, w: sizes[index].w + 6, h: sizes[index].h + 4 };
      const overlaps = taken.some(other => box.x < other.x + other.w && box.x + box.w > other.x && box.y < other.y + other.h && box.y + box.h > other.y);
      const show = item.focus || (item.tilePixels >= 34 && !soloSpaces.has(entry!.spaceId) && !overlaps && !occluded(entry!, item.anchor.point));
      element.hidden = !show;
      if (show) taken.push(box);
    });
  };
  const update = () => {
    const controls = getControls();
    paint(controls);
    // Measure the viewport before touching any label styles. Reading it in
    // the loop forces a layout after each previous name was repositioned.
    const width = stage.clientWidth, height = stage.clientHeight;
    const names: Array<{ anchor: Anchor; p: THREE.Vector3; tilePixels: number }> = [];
    for (const anchor of anchors) {
      if (anchor.kind === "control" && (!controls.enabled || drag)) { anchor.element.hidden = true; continue; }
      if (anchor.entry && !anchor.entry.plane.visible) { anchor.element.hidden = true; continue; }
      const p = place(anchor.element, anchor.point, width, height);
      if (anchor.kind !== "name" || !anchor.entry || anchor.element.hidden) continue;
      const edge = anchor.point.clone().add(new THREE.Vector3(anchor.entry.tileSize, 0, 0)).project(camera);
      const tilePixels = Math.abs(edge.x - p.x) * width / 2;
      const id = anchor.entry.regionId;
      // A name stays inside its own tile unless it is the one being looked at.
      anchor.element.style.maxWidth = id === controls.selectedRegionId || id === hoveredRegionId
        ? "180px" : `${Math.round(Math.max(40, tilePixels * 0.96))}px`;
      names.push({ anchor, p, tilePixels });
    }
    layoutNames(controls, names, width, height);
  };
  const addButton = (className: string, text: string, title: string, point: THREE.Vector3, onClick: (at: { x: number; y: number }) => void, pressed = false) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = text;
    button.title = title;
    button.setAttribute("aria-label", title);
    if (pressed) button.setAttribute("aria-pressed", "true");
    button.addEventListener("pointerdown", event => event.stopPropagation());
    button.addEventListener("click", event => {
      event.stopPropagation();
      if (getControls().disabled) return;
      const rect = stage.getBoundingClientRect();
      onClick({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    });
    overlay.append(button);
    anchors.push({ element: button, point, kind: "control" });
    return button;
  };
  const clearGuide = () => {
    if (!guide) return;
    scene.remove(guide);
    guide.geometry.dispose();
    (guide.material as THREE.Material).dispose();
    guide = null;
  };

  const sync = () => {
    if (drag) return;
    anchors.splice(0).forEach(anchor => anchor.element.remove());
    clearGuide();
    const controls = getControls();
    stage.dataset.studioBuild = controls.enabled ? controls.mode : "";
    // Every region shows its name on the white model; the color says linked or not.
    for (const entry of entries) {
      const linked = controls.linkedRegionIds.has(entry.regionId);
      const warning = controls.warningRegionIds.has(entry.regionId);
      const picked = controls.enabled && controls.mode === "pick" && controls.pickedRegionIds.has(entry.regionId);
      const label = document.createElement("span");
      label.className = "wg-studio-name";
      label.dataset.studioName = entry.regionId;
      label.dataset.state = picked ? "picked" : warning ? "warning" : linked ? "linked" : "plain";
      if (entry.regionId === controls.selectedRegionId) label.dataset.selected = "true";
      const drawable = !entry.drawn && Boolean(controls.drawableRegionIds?.has(entry.regionId));
      if (drawable) label.dataset.drawable = "true";
      label.textContent = `${picked ? "✓ " : warning ? "⚠ " : ""}${entry.name}`;
      label.title = [entry.name, linked ? "已连接，不能移动；要移动先解除连接" : "还没连接，可以拖动、收起",
        warning && "这个区域是按别的层写的", drawable && "挨着已画好的区域，可以画"].filter(Boolean).join(" · ");
      overlay.append(label);
      anchors.push({ element: label, point: entry.plane.position.clone().add(new THREE.Vector3(0, 0.08, 0)), kind: "name", entry });
    }
    // The parent render callback always updates this controller before drawing.
    if (!controls.enabled || controls.mode === "pick" || controls.disabled) { render(); return; }
    // "+" cells: empty neighbors of the selected region (of every region while holding one).
    const bySpace = new Map<string, StudioTileEntry[]>();
    entries.forEach(entry => bySpace.set(entry.spaceId, [...(bySpace.get(entry.spaceId) || []), entry]));
    for (const [spaceId, own] of bySpace) {
      const taken = new Set(own.map(entry => `${entry.gridX}:${entry.gridY}`));
      const seen = new Set<string>();
      const around = controls.heldName ? own : own.filter(entry => entry.regionId === controls.selectedRegionId);
      for (const entry of around) for (const [dx, dy] of NEIGHBORS) {
        const x = entry.gridX + dx, y = entry.gridY + dy, key = `${x}:${y}`;
        if (taken.has(key) || seen.has(key)) continue;
        seen.add(key);
        const title = controls.heldName ? `把“${controls.heldName}”放在这里` : "在这里新加区域";
        const button = addButton("wg-creation-add", "+", title, cellPoint(entry, x, y),
          at => getControls().onCell(spaceId, { x, y }, at), Boolean(controls.heldName));
        button.dataset.studioCell = `${spaceId}:${key}`;
      }
    }
    // The layer "+" sits right above / below the selected region (owner 2026-11-05).
    const selected = entries.find(entry => entry.regionId === controls.selectedRegionId);
    if (selected && !controls.heldName) {
      const positions: number[] = [];
      for (const slot of controls.verticalSlots) {
        const base = slot.spaceId ? entries.find(entry => entry.spaceId === slot.spaceId) : undefined;
        const point = base && slot.cell ? cellPoint(base, slot.cell.x, slot.cell.y)
          : selected.plane.position.clone().add(new THREE.Vector3(0, (slot.direction === "up" ? 1 : -1) * layerGap * 0.55, 0));
        const button = addButton("wg-studio-vertical", slot.label, slot.title, point, at => getControls().onVertical(slot, at));
        button.dataset.studioVertical = slot.direction;
        positions.push(...selected.plane.position.toArray(), ...point.toArray());
      }
      if (positions.length) {
        guide = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)),
          new THREE.LineDashedMaterial({ color: 0xe6c278, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.85, depthTest: false }));
        guide.computeLineDistances();
        guide.renderOrder = 118;
        scene.add(guide);
      }
    }
    render();
  };
  const endDrag = () => {
    if (!drag) return;
    drag = null;
    ghost.visible = false;
    stage.style.cursor = "";
    getControls().stowTarget()?.removeAttribute("data-drop-hover");
    render();
  };

  return {
    sync, update,
    get dragging() { return Boolean(drag); },
    /** Start dragging an unlinked region in build mode. Returns true when the event is taken. */
    down(event: PointerEvent) {
      const controls = getControls();
      if (!controls.enabled || controls.disabled || controls.mode !== "build" || event.button !== 0 || event.shiftKey) return false;
      const entry = pick(event);
      if (!entry || controls.linkedRegionIds.has(entry.regionId)) return false;
      setRay(event);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), entry.plane.position);
      const start = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
      if (!start) return false;
      drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false,
        entry, plane, start, cell: { x: entry.gridX, y: entry.gridY }, overStow: false };
      return true;
    },
    move(event: PointerEvent) {
      if (!drag) {
        // Hover only lightens the tile; the map keeps its own hover handling.
        const over = event.buttons ? undefined : pick(event);
        if ((over?.regionId || "") !== hoveredRegionId) { hoveredRegionId = over?.regionId || ""; render(); }
        return false;
      }
      if (drag.pointerId !== event.pointerId) return false;
      drag.moved ||= Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 5;
      if (!drag.moved) return true;
      stage.style.cursor = "grabbing";
      const stowTarget = getControls().stowTarget();
      drag.overStow = overElement(stowTarget, event);
      if (drag.overStow) stowTarget?.setAttribute("data-drop-hover", "true");
      else stowTarget?.removeAttribute("data-drop-hover");
      setRay(event);
      const hit = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
      if (hit) {
        const delta = hit.sub(drag.start);
        drag.cell = {
          x: drag.entry.gridX + Math.round(delta.x / drag.entry.tileStep),
          y: drag.entry.gridY + Math.round(delta.z / drag.entry.tileStep),
        };
      }
      const occupant = entries.find(entry => entry !== drag!.entry && entry.spaceId === drag!.entry.spaceId
        && entry.gridX === drag!.cell.x && entry.gridY === drag!.cell.y);
      const blocked = Boolean(occupant && getControls().linkedRegionIds.has(occupant.regionId));
      ghost.visible = !drag.overStow;
      ghost.position.copy(cellPoint(drag.entry, drag.cell.x, drag.cell.y));
      ghost.scale.set(drag.entry.tileSize, 1, drag.entry.tileSize);
      (ghost.material as THREE.MeshBasicMaterial).color.setHex(blocked ? 0xf1988d : occupant ? 0x9fc8ff : 0xe6c278);
      render();
      return true;
    },
    up(event: PointerEvent) {
      if (!drag || drag.pointerId !== event.pointerId) return false;
      const { entry, moved, cell } = drag;
      const overStow = moved && overElement(getControls().stowTarget(), event);
      endDrag();
      if (event.type !== "pointerup" || getControls().disabled) return true;
      if (!moved) { getControls().onSelect(entry.regionId); return true; }
      if (overStow) { getControls().onStow(entry.regionId); return true; }
      if (cell.x === entry.gridX && cell.y === entry.gridY) return true;
      const occupant = entries.find(item => item !== entry && item.spaceId === entry.spaceId && item.gridX === cell.x && item.gridY === cell.y);
      if (occupant && getControls().linkedRegionIds.has(occupant.regionId)) {
        getControls().onError("那一格的区域已经连好了，不能换位置；先解除它的连接。");
        return true;
      }
      getControls().onMove(entry.regionId, entry.spaceId, cell);
      return true;
    },
    /** A plain click in build mode: pick for linking, or select. Returns true when handled. */
    click(event: PointerEvent) {
      const controls = getControls();
      if (!controls.enabled || controls.disabled) return false;
      const entry = pick(event);
      if (!entry) return false;
      if (controls.mode === "pick") controls.onPick(entry.regionId);
      else controls.onSelect(entry.regionId);
      return true;
    },
    cancel: endDrag,
    dispose() {
      endDrag();
      anchors.splice(0).forEach(anchor => anchor.element.remove());
      overlay.remove();
      clearGuide();
      scene.remove(ghost, ring);
      ghost.geometry.dispose();
      (ghost.material as THREE.Material).dispose();
      ring.geometry.dispose();
      (ring.material as THREE.Material).dispose();
      entries.forEach(entry => entry.plane.scale.set(1, 1, 1));
      proxyByEntry.clear();
      for (const [id, geometry] of proxyGeometryBySource) {
        if (geometry !== entries.find(entry => entry.plane.geometry.uuid === id)?.plane.geometry) geometry.dispose();
      }
      proxyGeometryBySource.clear();
      delete stage.dataset.studioBuild;
    },
  };
}
