import * as THREE from "three";
import type { IllustratedRegionMapTile } from "../../types/game";
import { moveCreationTile } from "../../lib/worldCreation";
import type { AvailableMapGridTarget } from "../../lib/worldExtensions";

export type CreationMapControls = {
  tileId: string;
  tiles: IllustratedRegionMapTile[];
  snap: boolean;
  disabled: boolean;
  tool: "explore" | "arrange" | "characters";
  targets: AvailableMapGridTarget[];
  selectedCell: { gridX: number; gridY: number } | null;
  previewStatus?: "generating" | "ready" | "failed";
  onSelectTile: (id: string) => void;
  onSelectCell: (x: number, y: number) => void;
  onMoveTile: (id: string, x: number, y: number, elevation: number) => void;
  onDropCharacter: (id: string, tileId: string) => void;
  onError: (message: string) => void;
};

export type CreationTileObject = {
  tile: IllustratedRegionMapTile;
  plane: THREE.Mesh;
  objects: THREE.Object3D[];
  tileSize: number;
  tileStep: number;
};

export function creationDragPlane(position: THREE.Vector3, camera: THREE.Camera, vertical: boolean) {
  const normal = vertical ? camera.position.clone().sub(position).setY(0).normalize() : new THREE.Vector3(0, 1, 0);
  if (normal.lengthSq() < 0.001) normal.set(0, 0, 1);
  return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, position);
}

export function creationDragCoordinates(
  tile: IllustratedRegionMapTile, delta: THREE.Vector3, tileStep: number, tileSize: number, vertical: boolean,
) {
  return {
    x: tile.gridX + (tile.creatorLayout?.offsetX || 0) + (vertical ? 0 : delta.x / tileStep),
    y: tile.gridY + (tile.creatorLayout?.offsetY || 0) + (vertical ? 0 : delta.z / tileStep),
    elevation: (tile.creatorLayout?.elevation || 0) + (vertical ? delta.y / (tileSize * 0.14) : 0),
  };
}

// Edits use the same Three.js scene as browsing; previews never write to the save.
export function createWorldCreation3D({
  stage, camera, scene, entries, getControls, render,
}: {
  stage: HTMLElement;
  camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;
  entries: CreationTileObject[];
  getControls: () => CreationMapControls;
  render: () => void;
}) {
  const root = new THREE.Group();
  scene.add(root);
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 0.07, 1)),
    new THREE.LineBasicMaterial({ color: 0x9df1cf, depthTest: false, transparent: true }),
  );
  frame.renderOrder = 100;
  root.add(frame);
  const lift = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.75, 0xf6ca75, 0.16, 0.11);
  root.add(lift);
  const ghost = new THREE.Mesh(
    new THREE.BoxGeometry(1, 0.08, 1),
    new THREE.MeshBasicMaterial({ color: 0x9df1cf, transparent: true, opacity: 0.2, depthWrite: false }),
  );
  const ghostBorder = new THREE.LineSegments(
    new THREE.EdgesGeometry(ghost.geometry),
    new THREE.LineBasicMaterial({ color: 0x9df1cf, transparent: true, opacity: 0.8 }),
  );
  ghost.add(ghostBorder);
  root.add(ghost);
  const overlay = document.createElement("div");
  overlay.className = "wg-creation-anchors";
  stage.append(overlay);
  const height = document.createElement("button");
  height.type = "button";
  height.className = "wg-creation-height";
  height.dataset.creationHeight = "true";
  height.title = "上下拖动地块";
  height.setAttribute("aria-label", "上下拖动地块");
  height.textContent = "\u2195";
  overlay.append(height);
  const slots: Array<{ button: HTMLButtonElement; point: THREE.Vector3 }> = [];
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let selection = getControls().tileId;
  let drag: {
    pointerId: number; startX: number; startY: number; moved: boolean; vertical: boolean;
    entry: CreationTileObject; plane: THREE.Plane; start: THREE.Vector3;
    positions: THREE.Vector3[]; candidate: IllustratedRegionMapTile | null; error: string;
  } | null = null;

  const setRay = (event: { clientX: number; clientY: number }) => {
    const rect = stage.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / Math.max(1, rect.width) * 2 - 1,
      1 - (event.clientY - rect.top) / Math.max(1, rect.height) * 2);
    camera.updateMatrixWorld();
    scene.updateMatrixWorld(true);
    raycaster.setFromCamera(pointer, camera);
  };
  const pick = (event: { clientX: number; clientY: number }) => {
    setRay(event);
    const hits = raycaster.intersectObjects(entries.filter(entry => entry.plane.visible).map(entry => entry.plane), false);
    const hit = hits[0];
    return entries.find(entry => entry.plane === hit?.object);
  };
  const selected = () => entries.find(entry => entry.tile.id === selection);
  const showAt = (button: HTMLButtonElement, point: THREE.Vector3, visible: boolean) => {
    const p = point.clone().project(camera);
    button.hidden = !visible || p.z < -1 || p.z > 1 || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.92;
    button.style.transform = `translate(-50%, -50%) translate(${(p.x + 1) * stage.clientWidth / 2}px, ${(1 - p.y) * stage.clientHeight / 2}px)`;
  };
  const update = () => {
    const entry = selected(), controls = getControls();
    const visible = Boolean(entry?.plane.visible);
    frame.visible = visible;
    lift.visible = visible && controls.tool === "arrange" && !controls.disabled;
    if (entry) {
      frame.position.copy(entry.plane.position);
      frame.scale.set(entry.tileSize, 1, entry.tileSize);
      lift.position.copy(entry.plane.position).add(new THREE.Vector3(0, 0.08, 0));
      showAt(height, lift.position.clone().add(new THREE.Vector3(0, 0.88, 0)), lift.visible);
    } else height.hidden = true;
    ghost.visible = Boolean(visible && controls.tool === "explore" && controls.selectedCell);
    if (entry && controls.selectedCell) {
      ghost.position.copy(entry.plane.position).add(new THREE.Vector3(
        (controls.selectedCell.gridX - entry.tile.gridX) * entry.tileStep, 0.03,
        (controls.selectedCell.gridY - entry.tile.gridY) * entry.tileStep,
      ));
      ghost.scale.set(entry.tileSize, 1, entry.tileSize);
      const color = controls.previewStatus === "failed" ? 0xee998c : controls.previewStatus === "generating" ? 0xf6ca75 : 0x9df1cf;
      ghost.material.color.setHex(color);
      ghostBorder.material.color.setHex(color);
    }
    for (const slot of slots) showAt(slot.button, slot.point,
      visible && !drag && !controls.disabled && controls.tool === "explore");
    stage.dataset.creationPreview = ghost.visible ? controls.previewStatus || "selected" : "";
  };
  const sync = () => {
    if (drag) return;
    const controls = getControls();
    selection = controls.tileId;
    slots.splice(0).forEach(slot => slot.button.remove());
    const entry = selected();
    if (entry) for (const cell of controls.targets) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wg-creation-add";
      button.title = "在这里添加区域";
      button.setAttribute("aria-label", `添加区域 ${cell.gridX},${cell.gridY}`);
      button.setAttribute("aria-pressed", String(controls.selectedCell?.gridX === cell.gridX && controls.selectedCell?.gridY === cell.gridY));
      button.textContent = "+";
      button.addEventListener("pointerdown", event => event.stopPropagation());
      button.addEventListener("click", event => {
        event.stopPropagation();
        if (!getControls().disabled) getControls().onSelectCell(cell.gridX, cell.gridY);
      });
      overlay.append(button);
      slots.push({ button, point: entry.plane.position.clone().add(new THREE.Vector3(
        (cell.gridX - entry.tile.gridX) * entry.tileStep, 0.05,
        (cell.gridY - entry.tile.gridY) * entry.tileStep,
      )) });
    }
    update();
    render();
  };
  const cancel = () => {
    if (!drag) return false;
    drag.entry.objects.forEach((object, index) => object.position.copy(drag!.positions[index]));
    drag = null;
    frame.material.color.setHex(0x9df1cf);
    stage.style.cursor = "";
    sync();
    return true;
  };
  const commit = (tile: IllustratedRegionMapTile) => getControls().onMoveTile(tile.id,
    tile.gridX + (tile.creatorLayout?.offsetX || 0), tile.gridY + (tile.creatorLayout?.offsetY || 0),
    tile.creatorLayout?.elevation || 0);
  const keydown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && cancel()) { event.preventDefault(); event.stopPropagation(); }
    if (event.target !== height || !["ArrowUp", "ArrowDown"].includes(event.key)
      || getControls().disabled || getControls().tool !== "arrange") return;
    event.preventDefault(); event.stopPropagation();
    const entry = selected();
    if (!entry) return;
    try {
      const tile = entry.tile;
      commit(moveCreationTile(getControls().tiles, tile.id,
        tile.gridX + (tile.creatorLayout?.offsetX || 0), tile.gridY + (tile.creatorLayout?.offsetY || 0),
        (tile.creatorLayout?.elevation || 0) + (event.key === "ArrowUp" ? 1 : -1), getControls().snap, "vertical")
        .find(item => item.id === tile.id)!);
    } catch (error) { getControls().onError((error as Error).message); }
  };
  const dragover = (event: DragEvent) => {
    if (getControls().disabled || getControls().tool !== "characters" || !event.dataTransfer?.types.includes("application/world-character")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = pick(event) ? "copy" : "none";
  };
  const drop = (event: DragEvent) => {
    if (getControls().disabled || getControls().tool !== "characters") return;
    const id = event.dataTransfer?.getData("application/world-character"), entry = pick(event);
    if (id && entry) { event.preventDefault(); getControls().onDropCharacter(id, entry.tile.id); }
  };
  stage.addEventListener("keydown", keydown);
  stage.addEventListener("dragover", dragover);
  stage.addEventListener("drop", drop);
  sync();
  return {
    sync, update, cancel,
    select(event: PointerEvent) {
      const entry = pick(event);
      if (entry) getControls().onSelectTile(entry.tile.id);
    },
    down(event: PointerEvent) {
      if (getControls().disabled || getControls().tool !== "arrange" || event.button !== 0 || event.shiftKey) return false;
      const vertical = event.target instanceof Element && Boolean(event.target.closest("[data-creation-height]"));
      const entry = vertical ? selected() : pick(event);
      if (!entry) return false;
      selection = entry.tile.id;
      getControls().onSelectTile(selection);
      setRay(event);
      const plane = creationDragPlane(entry.plane.position, camera, vertical);
      const start = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
      if (!start) return false;
      drag = {
        pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, vertical,
        entry, plane, start, positions: entry.objects.map(object => object.position.clone()), candidate: null, error: "",
      };
      stage.style.cursor = vertical ? "ns-resize" : "grabbing";
      update(); render();
      return true;
    },
    move(event: PointerEvent) {
      if (!drag || drag.pointerId !== event.pointerId) return false;
      if (getControls().disabled) { cancel(); return true; }
      drag.moved ||= Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4;
      if (!drag.moved) return true;
      setRay(event);
      const hit = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
      if (!hit) return true;
      const { entry, vertical } = drag;
      const raw = creationDragCoordinates(entry.tile, hit.sub(drag.start), entry.tileStep, entry.tileSize, vertical);
      try {
        const tile = moveCreationTile(getControls().tiles, entry.tile.id, raw.x, raw.y, raw.elevation,
          getControls().snap, vertical ? "vertical" : "horizontal")
          .find(item => item.id === entry.tile.id)!;
        drag.candidate = tile; drag.error = "";
        const delta = new THREE.Vector3(
          (tile.gridX + tile.creatorLayout!.offsetX - entry.tile.gridX - (entry.tile.creatorLayout?.offsetX || 0)) * entry.tileStep,
          (tile.creatorLayout!.elevation - (entry.tile.creatorLayout?.elevation || 0)) * entry.tileSize * 0.14,
          (tile.gridY + tile.creatorLayout!.offsetY - entry.tile.gridY - (entry.tile.creatorLayout?.offsetY || 0)) * entry.tileStep,
        );
        entry.objects.forEach((object, index) => object.position.copy(drag!.positions[index]).add(delta));
        frame.material.color.setHex(0x9df1cf);
      } catch (error) {
        drag.candidate = null; drag.error = (error as Error).message;
        frame.material.color.setHex(0xf1988d);
      }
      update(); render();
      return true;
    },
    up(event: PointerEvent) {
      if (!drag || drag.pointerId !== event.pointerId) return false;
      const { candidate, error, moved } = drag;
      cancel();
      if (event.type === "pointerup" && moved && !getControls().disabled) {
        if (candidate) commit(candidate);
        else if (error) getControls().onError(error);
      }
      return true;
    },
    get dragging() { return Boolean(drag); },
    dispose() {
      cancel();
      stage.removeEventListener("keydown", keydown);
      stage.removeEventListener("dragover", dragover);
      stage.removeEventListener("drop", drop);
      overlay.remove();
      scene.remove(root);
      root.traverse(object => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        materials.forEach(material => material?.dispose());
      });
    },
  };
}
