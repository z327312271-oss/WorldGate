type Cell = { gridX: number; gridY: number };
const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const ring = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
const key = (x: number, y: number) => `${x},${y}`;
export function isConnectedAndHoleFree(cells: Cell[]) {
  if (!cells.length) return true;
  if (!cells.every(({ gridX, gridY }) => Number.isSafeInteger(gridX) && Number.isSafeInteger(gridY))) return false;
  const minX = cells.reduce((min, cell) => Math.min(min, cell.gridX), Infinity);
  const minY = cells.reduce((min, cell) => Math.min(min, cell.gridY), Infinity);
  const local = cells.map(({ gridX, gridY }) => ({ gridX: gridX - minX, gridY: gridY - minY }));
  const maxX = local.reduce((max, cell) => Math.max(max, cell.gridX), 0);
  const maxY = local.reduce((max, cell) => Math.max(max, cell.gridY), 0);
  // A connected n-cell shape spans at most n cells on either axis. Never flood
  // the authored bounding box before checking this coordinate-independent bound.
  if (maxX >= cells.length || maxY >= cells.length) return false;
  const occupied = new Set(local.map(({ gridX, gridY }) => key(gridX, gridY)));
  if (occupied.size !== cells.length) return false;
  const flood = (start: Cell, land: boolean) => {
    const queue = [start];
    const seen = new Set([key(start.gridX, start.gridY)]);
    for (let i = 0; i < queue.length; i++) {
      for (const [dx, dy] of directions) {
        const x = queue[i].gridX + dx, y = queue[i].gridY + dy;
        const id = key(x, y);
        if (x < -1 || y < -1 || x > maxX + 1 || y > maxY + 1
          || seen.has(id) || occupied.has(id) !== land) continue;
        seen.add(id);
        queue.push({ gridX: x, gridY: y });
      }
    }
    return seen.size;
  };
  return flood(local[0], true) === cells.length
    && flood({ gridX: -1, gridY: -1 }, false) === (maxX + 3) * (maxY + 3) - cells.length;
}

function canAttach(cell: Cell, occupied: Set<string>) {
  const neighbors = ring.map(([dx, dy]) => occupied.has(key(cell.gridX + dx, cell.gridY + dy)));
  // One continuous occupied arc in the eight-cell ring cannot split the empty
  // exterior. A cardinal contact also keeps land edge-connected, not corner-only.
  return neighbors.some((land, i) => land && i % 2 === 0)
    && neighbors.filter((land, i) => land && !neighbors[(i + 7) % 8]).length === 1;
}

/**
 * Repair white-map geometry only; geometric contact never creates a travel edge.
 * Missing space IDs use the existing surface space, without rewriting membership.
 * Valid authored shapes (including open bays and long thin shapes) stay untouched.
 */
export function compactCreatorRegionLayout<
  T extends { id: string; mapSpaceId?: string; gridX: number; gridY: number },
>(regions: T[], options: { nearSquare?: boolean } = {}): T[] {
  const bySpace = new Map<string, number[]>();
  regions.forEach((region, index) => {
    const space = region.mapSpaceId || "map_space_surface";
    if (!bySpace.has(space)) bySpace.set(space, []);
    bySpace.get(space)!.push(index);
  });
  const result = regions.slice();
  for (const indices of bySpace.values()) {
    const cells = indices.map(index => regions[index]);
    const connected = isConnectedAndHoleFree(cells);
    if (options.nearSquare) {
      const side = Math.ceil(Math.sqrt(cells.length));
      const width = Math.max(...cells.map(cell => cell.gridX)) - Math.min(...cells.map(cell => cell.gridX)) + 1;
      const height = Math.max(...cells.map(cell => cell.gridY)) - Math.min(...cells.map(cell => cell.gridY)) + 1;
      if (connected && width <= side && height <= side) continue;
      // Explicit white-map reflow only: stable reading order, no invented cells or routes.
      const ordered = [...indices].sort((a, b) =>
        regions[a].gridY - regions[b].gridY || regions[a].gridX - regions[b].gridX
        || regions[a].id.localeCompare(regions[b].id, "en"));
      ordered.forEach((index, position) => {
        result[index] = { ...regions[index], gridX: position % side, gridY: Math.floor(position / side) };
      });
      continue;
    }
    if (connected) continue;

    const finite = (value: number) => Number.isFinite(value) ? value : 0;
    const xs = cells.map(cell => finite(cell.gridX)), ys = cells.map(cell => finite(cell.gridY));
    const minX = xs.reduce((a, b) => Math.min(a, b)), maxX = xs.reduce((a, b) => Math.max(a, b));
    const minY = ys.reduce((a, b) => Math.min(a, b)), maxY = ys.reduce((a, b) => Math.max(a, b));
    // Halving before arithmetic avoids overflow even at +/-Number.MAX_VALUE.
    const centerX = minX / 2 + maxX / 2, centerY = minY / 2 + maxY / 2;
    const halfSpan = Math.max(maxX / 2 - minX / 2, maxY / 2 - minY / 2);
    const extent = Math.min(halfSpan, Math.sqrt(cells.length) / 2);
    const pending = indices.map((index, i) => ({
      index,
      gridX: halfSpan ? (xs[i] - centerX) / halfSpan * extent : 0,
      gridY: halfSpan ? (ys[i] - centerY) / halfSpan * extent : 0,
    })).sort((a, b) => a.gridY - b.gridY || a.gridX - b.gridX
      || (regions[a.index].id < regions[b.index].id ? -1 : regions[a.index].id > regions[b.index].id ? 1 : 0));
    const safeOrigin = (value: number) => Math.abs(value) <= Number.MAX_SAFE_INTEGER - cells.length - 2
      ? Math.round(value) : 0;
    const originX = safeOrigin(centerX), originY = safeOrigin(centerY);
    const occupied = new Set<string>();
    const frontier = new Map<string, Cell>([[key(0, 0), { gridX: 0, gridY: 0 }]]);

    // ponytail: O(n^3) greedy matching suits creator-sized lists (currently <=99).
    // Use a spatial index only if substantially larger region lists need it.
    while (pending.length) {
      let bestScore = Infinity, bestIndex = 0;
      let bestCell: Cell | undefined;
      for (const cell of frontier.values()) {
        if (occupied.size && !canAttach(cell, occupied)) continue;
        for (let i = 0; i < pending.length; i++) {
          const target = pending[i];
          const score = (cell.gridX - target.gridX) ** 2 + (cell.gridY - target.gridY) ** 2
            + 0.1 * (cell.gridX ** 2 + cell.gridY ** 2);
          if (score < bestScore) {
            bestScore = score;
            bestIndex = i;
            bestCell = cell;
          }
        }
      }
      // An extremal exterior edge always admits an attachment.
      if (!bestCell) throw new Error("No exterior cell available for creator layout");
      const [{ index }] = pending.splice(bestIndex, 1);
      result[index] = { ...regions[index], gridX: originX + bestCell.gridX, gridY: originY + bestCell.gridY };
      const id = key(bestCell.gridX, bestCell.gridY);
      occupied.add(id);
      frontier.delete(id);
      for (const [dx, dy] of directions) {
        const gridX = bestCell.gridX + dx, gridY = bestCell.gridY + dy;
        const neighbor = key(gridX, gridY);
        if (!occupied.has(neighbor)) frontier.set(neighbor, { gridX, gridY });
      }
    }
  }
  return result.every((region, index) => region === regions[index]) ? regions : result;
}
