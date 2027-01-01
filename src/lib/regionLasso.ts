export type Point = { x: number; y: number };
export type Lasso = Point[];
export type RegionRect = Point & { width: number; height: number; outline?: Lasso };

export function outlineBounds(outline: Lasso): RegionRect {
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of outline) {
    x = Math.min(x, p.x); y = Math.min(y, p.y);
    right = Math.max(right, p.x); bottom = Math.max(bottom, p.y);
  }
  return { x, y, width: right - x, height: bottom - y, outline };
}

// Match SVG's even-odd fill. Find a point inside the selection, including for
// concave or crossed loops whose bounding box centre is outside the target.
export function lassoInterior(points: Lasso, rect: RegionRect, minArea: number) {
  let anchor: Point | null = null, area = 0, best = 0;
  const dy = Math.max(1, rect.height / 96);
  for (let y = rect.y + dy / 2; y < rect.y + rect.height; y += dy) {
    const xs: number[] = [];
    let a = points[points.length - 1];
    for (const b of points) {
      if ((a.y > y) !== (b.y > y)) xs.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
      a = b;
    }
    xs.sort((u, v) => u - v);
    for (let i = 1; i < xs.length; i += 2) {
      const span = xs[i] - xs[i - 1];
      area += span * dy;
      const score = span * (1 - Math.abs((y - rect.y) / rect.height - 0.5));
      if (score > best) { best = score; anchor = { x: (xs[i] + xs[i - 1]) / 2, y }; }
    }
  }
  return area >= minArea ? anchor : null;
}

// A long closing edge on screen is usually curved on the panorama.
export function sampleOutline(points: Lasso) {
  const samples: Lasso = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 16));
    for (let j = 0; j < n; j++) samples.push({ x: a.x + (b.x - a.x) * j / n, y: a.y + (b.y - a.y) * j / n });
  }
  return samples;
}

export function regionPath(rect: RegionRect, x: number, y: number, w: number, h: number) {
  const path = new Path2D();
  if (!rect.outline) path.rect(x, y, w, h);
  else {
    for (const p of rect.outline) path.lineTo(x + (p.x - rect.x) * w / rect.width, y + (p.y - rect.y) * h / rect.height);
    path.closePath();
  }
  return path;
}

export function drawSelectionMarker(ctx: CanvasRenderingContext2D, path: Path2D, width: number) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(242, 190, 92, 0.96)';
  ctx.lineWidth = Math.max(4, Math.round(width * 0.004));
  ctx.setLineDash([Math.max(12, Math.round(width * 0.012)), Math.max(8, Math.round(width * 0.007))]);
  ctx.stroke(path);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
  ctx.lineWidth = Math.max(2, Math.round(width * 0.0015));
  ctx.stroke(path);
  ctx.restore();
}

// Unwrap near the crop origin rather than connecting across the whole map.
export function panoramaOutline(points: { yaw: number; pitch: number }[], width: number, height: number, originX: number): Lasso {
  return points.map(({yaw, pitch}) => {
    const x = (yaw / (2 * Math.PI) + 0.5) * width;
    return { x: x - Math.floor((x - originX + 0.5) / width) * width, y: (0.5 - pitch / Math.PI) * height };
  });
}
