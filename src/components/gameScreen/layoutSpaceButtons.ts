import { Vector3, type PerspectiveCamera } from "three";
import type { MapLabelOcclusion } from "../../lib/mapLabelOcclusion";

type SpaceButton = {
  element: HTMLButtonElement;
  layout: { space: { id: string; kind: string }; depth: number; position: Vector3 };
};
type Rect = { x: number; y: number; width: number; height: number };
type Placement = Rect & { element: HTMLButtonElement; depth: number };

function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.width + 6 && a.x + a.width + 6 > b.x
    && a.y < b.y + b.height + 5 && a.y + a.height + 5 > b.y;
}

export function layoutSpaceButtons(
  buttons: SpaceButton[], camera: PerspectiveCamera, container: HTMLElement, mapWidth: number, mapHeight: number,
  hidden: boolean, previewId: string | null | undefined, occlusion: Pick<MapLabelOcclusion, "update" | "clip">, diagnostics: boolean,
) {
  if (!buttons.length) return;
  if (hidden) {
    for (const { element } of buttons) if (!element.hidden) element.hidden = true;
    return;
  }
  // Reveal before measuring. Interleaving transforms and offsetWidth forces
  // the browser to flush layout once per label while the camera turns.
  for (const { element, layout } of buttons) {
    if (element.hidden) element.hidden = false;
    const active = String(previewId === layout.space.id);
    if (element.dataset.active !== active) element.dataset.active = active;
  }
  const bounds = container.getBoundingClientRect();
  const controls: Rect[] = [];
  container.parentElement?.querySelectorAll(
    ".wg-map-navigation > button, .wg-map-navigation > label, .wg-map-navigation > span, .wg-layered-map-toolbar",
  ).forEach(control => {
    const r = control.getBoundingClientRect();
    if (r.width && r.height) controls.push({ x: r.x - bounds.x, y: r.y - bounds.y, width: r.width, height: r.height });
  });
  const point = new Vector3();
  const placements = buttons.map(({ element, layout }): Placement => {
    point.set(0, 0.22, layout.space.kind === "underground" ? layout.depth / 2 : -layout.depth / 2)
      .add(layout.position).project(camera);
    const width = element.offsetWidth, height = element.offsetHeight;
    return { element, width, height, depth: (point.z + 1) / 2,
      x: (point.x + 1) * mapWidth / 2 - width / 2, y: (1 - point.y) * mapHeight / 2 - height - 8 };
  });
  const candidates: Placement[] = [];
  for (const rect of placements) {
    const { element, x, y, width, height, depth } = rect;
    element.style.transform = `translate3d(${x}px,${y}px,0)`;
    if (depth > 0 && depth < 1 && x >= 8 && x + width <= mapWidth - 8 && y >= 8 && y + height <= mapHeight - 8
      && !controls.some(control => overlaps(rect, control))) {
      candidates.push(rect);
    } else hideUnplaced(element, diagnostics);
  }
  if (!candidates.length) return;
  occlusion.update(camera, mapWidth, mapHeight, candidates);
  // Only a label with visible pixels can block a later one.
  const visible: Rect[] = [];
  for (const rect of candidates) {
    const { element, x, y, width, height, depth } = rect;
    if (visible.some(other => overlaps(rect, other))) {
      hideUnplaced(element, diagnostics);
      continue;
    }
    const mask = occlusion.clip(rect, depth);
    element.style.clipPath = mask.clipPath;
    element.dataset.occlusion = mask.visiblePixels === 0 ? "full"
      : mask.visiblePixels === mask.totalPixels ? "none" : "partial";
    if (diagnostics) element.dataset.depthMask = JSON.stringify({ x, y, width, height, depth,
      visiblePixels: mask.visiblePixels, totalPixels: mask.totalPixels,
      visiblePoint: mask.visiblePoint, occludedPoint: mask.occludedPoint });
    if (mask.visiblePixels) visible.push(rect);
    else element.hidden = true;
  }
}

function hideUnplaced(element: HTMLButtonElement, diagnostics: boolean) {
  element.hidden = true;
  element.dataset.occlusion = "unplaced";
  if (diagnostics) delete element.dataset.depthMask;
}

export type AtlasLeaderButton = {
  element: HTMLButtonElement;
  leaderGroup?: SVGGElement | null;
  leaderLine?: SVGPolylineElement | null;
  leaderDot?: SVGCircleElement | null;
  layout: {
    space: { id: string; kind: string; layer?: number; parentSpaceId?: string | null };
    width: number;
    depth: number;
    position: Vector3;
  };
};

type ProjectedPoint = { x: number; y: number };

type LeaderItem = {
  button: AtlasLeaderButton;
  width: number;
  height: number;
  leftPt: ProjectedPoint;
  rightPt: ProjectedPoint;
  minX: number;
  maxX: number;
  centerX: number;
  centerY: number;
  side: "left" | "right";
  desiredY: number;
  py: number;
};

function clampNumber(value: number, min: number, max: number) {
  if (min > max) return (min + max) / 2;
  return Math.max(min, Math.min(max, value));
}

function relaxColumnY(items: LeaderItem[], topLimit: number, bottomLimit: number) {
  if (!items.length) return;
  items.sort((a, b) => a.desiredY - b.desiredY);
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (i === 0) {
      item.py = Math.max(topLimit, item.desiredY);
    } else {
      const prev = items[i - 1];
      const minGap = (prev.height + item.height) / 2 + 14;
      item.py = Math.max(item.desiredY, prev.py + minGap);
    }
  }
  const last = items[items.length - 1];
  if (last.py > bottomLimit) {
    last.py = bottomLimit;
    for (let i = items.length - 2; i >= 0; i -= 1) {
      const next = items[i + 1];
      const curr = items[i];
      const minGap = (curr.height + next.height) / 2 + 14;
      if (curr.py > next.py - minGap) {
        curr.py = next.py - minGap;
      }
    }
  }
  for (const item of items) {
    item.py = clampNumber(item.py, topLimit, bottomLimit);
  }
}

export function layoutAtlasLeaderButtons(
  buttons: AtlasLeaderButton[],
  leaderSvg: SVGSVGElement | null,
  camera: PerspectiveCamera,
  container: HTMLElement,
  mapWidth: number,
  mapHeight: number,
  hidden: boolean,
  previewId: string | null | undefined,
  diagnostics: boolean,
) {
  if (!buttons.length) return;
  if (hidden || mapWidth < 40 || mapHeight < 40) {
    for (const item of buttons) {
      if (!item.element.hidden) item.element.hidden = true;
      if (item.leaderGroup) item.leaderGroup.style.display = "none";
    }
    if (leaderSvg) leaderSvg.style.display = "none";
    return;
  }

  const primaryButtons: AtlasLeaderButton[] = [];
  for (const item of buttons) {
    if (item.layout.space.kind === "interior") {
      if (!item.element.hidden) item.element.hidden = true;
      item.element.dataset.occlusion = "interior-hidden";
      if (item.leaderGroup) item.leaderGroup.style.display = "none";
      continue;
    }
    if (item.element.hidden) item.element.hidden = false;
    primaryButtons.push(item);
  }

  if (!primaryButtons.length) {
    if (leaderSvg) leaderSvg.style.display = "none";
    return;
  }

  // Batch DOM reads before any style writes.
  const bounds = container.getBoundingClientRect();
  let leftObstacleRight = 0;
  let leftObstacleBottom = 0;
  let toolbarBottom = 56;
  const parentEl = container.parentElement;
  if (parentEl) {
    const leftNav = parentEl.querySelector(".wg-atlas-gallery-panel");
    if (leftNav) {
      const r = leftNav.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        leftObstacleRight = Math.max(0, r.right - bounds.x);
        leftObstacleBottom = Math.max(0, r.bottom - bounds.y);
      }
    }
    const toolbar = parentEl.querySelector(".wg-layered-map-toolbar");
    if (toolbar) {
      const r = toolbar.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        toolbarBottom = Math.max(toolbarBottom, r.bottom - bounds.y);
      }
    }
  }

  const sizes = primaryButtons.map(({ element }) => ({
    width: Math.max(48, element.offsetWidth || 120),
    height: Math.max(24, element.offsetHeight || 28),
  }));

  // Project each primary slab's 4 top perimeter corners to locate its true visual left/right anchor.
  const corner = new Vector3();
  const visibleItems: LeaderItem[] = [];
  const sortedIndices = primaryButtons
    .map((_, idx) => idx)
    .sort((a, b) => {
      const sa = primaryButtons[a].layout;
      const sb = primaryButtons[b].layout;
      const la = typeof sa.space.layer === "number" ? sa.space.layer : 0;
      const lb = typeof sb.space.layer === "number" ? sb.space.layer : 0;
      return lb - la || sb.position.y - sa.position.y || sa.space.id.localeCompare(sb.space.id);
    });

  let stackMinX = Infinity;
  let stackMaxX = -Infinity;

  sortedIndices.forEach((origIdx, rank) => {
    const button = primaryButtons[origIdx];
    const { layout } = button;
    const hw = Math.max(0.4, (layout.width || 2.35) / 2);
    const hd = Math.max(0.4, (layout.depth || 2.35) / 2);
    const projected: ProjectedPoint[] = [];
    for (const sx of [-hw, hw]) {
      for (const sz of [-hd, hd]) {
        corner.set(sx, 0.14, sz).add(layout.position).project(camera);
        if (corner.z >= -1 && corner.z <= 1) {
          projected.push({
            x: (corner.x + 1) * mapWidth / 2,
            y: (1 - corner.y) * mapHeight / 2,
          });
        }
      }
    }
    if (!projected.length) {
      hideUnplaced(button.element, diagnostics);
      if (button.leaderGroup) button.leaderGroup.style.display = "none";
      return;
    }

    let leftPt = projected[0];
    let rightPt = projected[0];
    let sumX = 0;
    let sumY = 0;
    for (const pt of projected) {
      if (pt.x < leftPt.x) leftPt = pt;
      if (pt.x > rightPt.x) rightPt = pt;
      sumX += pt.x;
      sumY += pt.y;
    }
    const centerX = sumX / projected.length;
    const centerY = sumY / projected.length;
    stackMinX = Math.min(stackMinX, leftPt.x);
    stackMaxX = Math.max(stackMaxX, rightPt.x);

    const side: "left" | "right" = rank % 2 === 0 ? "right" : "left";
    const edgePt = side === "right" ? rightPt : leftPt;
    visibleItems.push({
      button,
      width: sizes[origIdx].width,
      height: sizes[origIdx].height,
      leftPt,
      rightPt,
      minX: leftPt.x,
      maxX: rightPt.x,
      centerX,
      centerY,
      side,
      desiredY: edgePt.y * 0.62 + centerY * 0.38,
      py: edgePt.y,
    });
  });

  if (!visibleItems.length) {
    if (leaderSvg) leaderSvg.style.display = "none";
    return;
  }

  const leftItems = visibleItems.filter((item) => item.side === "left");
  const rightItems = visibleItems.filter((item) => item.side === "right");
  const maxRightW = rightItems.reduce((m, item) => Math.max(m, item.width), 120);

  const leftTopLimit = Math.max(46, Math.min(72, mapHeight * 0.08));
  const rightTopLimit = Math.max(toolbarBottom + 18, 70);
  const bottomLimit = Math.max(rightTopLimit + 40, mapHeight - 48);

  // Relax Y positions first so we know which left plaques sit beside vs. below the left spine.
  relaxColumnY(leftItems, leftTopLimit, bottomLimit);
  relaxColumnY(rightItems, rightTopLimit, bottomLimit);

  const clampedStackMinX = clampNumber(stackMinX, 40, mapWidth - 80);
  const clampedStackMaxX = clampNumber(stackMaxX, 100, mapWidth - 40);
  const stackCenterX = (clampedStackMinX + clampedStackMaxX) / 2;

  const rightEdgePad = 20;
  let rightPlaqueX = clampNumber(
    clampedStackMaxX + 48,
    Math.min(mapWidth - maxRightW - rightEdgePad, stackCenterX + 104),
    mapWidth - maxRightW - rightEdgePad,
  );

  // Compute left-column rails so plaques NEVER overlap their own 3D slab or the left elevation spine.
  const besideSpineItems = leftItems.filter(
    (item) => leftObstacleRight > 0 && item.py - item.height / 2 < leftObstacleBottom + 14,
  );
  const belowSpineItems = leftItems.filter(
    (item) => !(leftObstacleRight > 0 && item.py - item.height / 2 < leftObstacleBottom + 14),
  );
  const maxLeftWAll = leftItems.reduce((m, item) => Math.max(m, item.width), 120);
  const maxBesideW = besideSpineItems.reduce((m, item) => Math.max(m, item.width), 110);
  const maxBelowW = belowSpineItems.reduce((m, item) => Math.max(m, item.width), 120);

  const spineClearMinLeft = Math.max(18, leftObstacleRight + 20);
  const openMinLeft = 22;

  const minSlabLeftAll = leftItems.reduce((m, item) => Math.min(m, item.leftPt.x), clampedStackMinX);
  const unifiedDesiredRight = Math.min(clampedStackMinX - 46, minSlabLeftAll - 38);
  const canUseSingleLeftRail = unifiedDesiredRight >= spineClearMinLeft + maxLeftWAll;

  let besideLeftRailRight = clampNumber(
    besideSpineItems.reduce((m, item) => Math.min(m, item.leftPt.x - 38), unifiedDesiredRight),
    spineClearMinLeft + maxBesideW,
    Math.max(spineClearMinLeft + maxBesideW, stackCenterX - 96),
  );
  let belowLeftRailRight = clampNumber(
    belowSpineItems.reduce((m, item) => Math.min(m, item.leftPt.x - 42), clampedStackMinX - 46),
    openMinLeft + maxBelowW,
    Math.max(openMinLeft + maxBelowW, stackCenterX - 96),
  );
  if (canUseSingleLeftRail) {
    besideLeftRailRight = unifiedDesiredRight;
    belowLeftRailRight = unifiedDesiredRight;
  }

  // Narrow viewport guard: keep left and right rails cleanly separated.
  if (belowLeftRailRight > rightPlaqueX - 32) {
    belowLeftRailRight = Math.min(belowLeftRailRight, mapWidth * 0.46);
    rightPlaqueX = Math.max(rightPlaqueX, mapWidth * 0.54);
  }
  if (besideLeftRailRight > rightPlaqueX - 32) {
    besideLeftRailRight = Math.min(besideLeftRailRight, mapWidth * 0.48);
  }

  const hasHover = Boolean(previewId);
  if (leaderSvg) {
    leaderSvg.style.display = "";
    leaderSvg.setAttribute("viewBox", `0 0 ${Math.round(mapWidth)} ${Math.round(mapHeight)}`);
  }

  for (const item of visibleItems) {
    const { button, width, height, side, py } = item;
    const { element, leaderGroup, leaderLine, leaderDot, layout } = button;
    const isHl = Boolean(previewId && previewId === layout.space.id);
    const isDim = hasHover && !isHl;

    let plaqueLeft: number;
    if (side === "right") {
      const desiredRightLeft = Math.max(rightPlaqueX, item.rightPt.x + 36);
      plaqueLeft = clampNumber(desiredRightLeft, 12, Math.max(12, mapWidth - width - 16));
    } else {
      const isBesideSpine = leftObstacleRight > 0 && py - height / 2 < leftObstacleBottom + 14;
      const minAllowedLeft = isBesideSpine ? spineClearMinLeft : openMinLeft;
      const railRight = isBesideSpine ? besideLeftRailRight : belowLeftRailRight;
      const targetRight = Math.min(railRight, Math.max(minAllowedLeft + width, item.leftPt.x - 36));
      plaqueLeft = clampNumber(targetRight - width, minAllowedLeft, Math.max(minAllowedLeft, mapWidth - width - 16));
    }
    const plaqueTop = clampNumber(py - height / 2, 12, Math.max(12, mapHeight - height - 12));

    element.hidden = false;
    element.style.clipPath = "";
    element.style.transform = `translate3d(${Math.round(plaqueLeft)}px,${Math.round(plaqueTop)}px,0)`;
    element.dataset.side = side;
    element.dataset.active = String(isHl);
    element.dataset.dim = String(isDim);
    element.dataset.occlusion = "none";
    if (diagnostics) {
      element.dataset.depthMask = JSON.stringify({
        x: Math.round(plaqueLeft),
        y: Math.round(plaqueTop),
        width,
        height,
        side,
      });
    }

    if (leaderGroup && leaderLine && leaderDot) {
      const lineY = plaqueTop + height / 2;
      let targetX: number;
      let ax: number;
      let ay: number;
      let elbowX: number;
      if (side === "right") {
        targetX = plaqueLeft - 6;
        ax = Math.min(item.rightPt.x - 2, targetX - 10);
        ay = clampNumber(item.rightPt.y, 16, mapHeight - 16);
        const span = Math.max(0, targetX - ax);
        elbowX = targetX - Math.min(30, Math.max(10, span * 0.32));
      } else {
        targetX = plaqueLeft + width + 6;
        ax = Math.max(item.leftPt.x + 2, targetX + 10);
        ay = clampNumber(item.leftPt.y, 16, mapHeight - 16);
        const span = Math.max(0, ax - targetX);
        elbowX = targetX + Math.min(30, Math.max(10, span * 0.32));
      }
      leaderGroup.style.display = "";
      leaderGroup.dataset.hl = String(isHl);
      leaderGroup.dataset.dim = String(isDim);
      leaderLine.setAttribute(
        "points",
        `${ax.toFixed(1)},${ay.toFixed(1)} ${elbowX.toFixed(1)},${lineY.toFixed(1)} ${targetX.toFixed(1)},${lineY.toFixed(1)}`,
      );
      leaderDot.setAttribute("cx", ax.toFixed(1));
      leaderDot.setAttribute("cy", ay.toFixed(1));
      leaderDot.setAttribute("r", isHl ? "3.4" : "2.6");
    }
  }
}
