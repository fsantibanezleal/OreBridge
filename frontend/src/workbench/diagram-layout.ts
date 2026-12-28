export interface DiagramPoint { x: number; y: number }
export interface DiagramRect { x: number; y: number; width: number; height: number }

export interface RoutedDiagramPath {
  points: DiagramPoint[];
  cost: number;
}

/** Crop a detailed spatial plan around authored equipment while preserving the SVG's aspect ratio. */
export function fitAreaSitePlan(
  equipment: readonly DiagramRect[],
  sheet: { width: number; height: number },
  padding = { x: 120, y: 110 },
  minimumHeight = 420,
): DiagramRect {
  if (equipment.length === 0) return { x: 0, y: 0, ...sheet };
  const left = Math.min(...equipment.map((item) => item.x));
  const top = Math.min(...equipment.map((item) => item.y));
  const right = Math.max(...equipment.map((item) => item.x + item.width));
  const bottom = Math.max(...equipment.map((item) => item.y + item.height));
  const aspect = sheet.width / sheet.height;
  const height = Math.min(sheet.height, Math.max(minimumHeight, bottom - top + padding.y * 2, (right - left + padding.x * 2) / aspect));
  const width = height * aspect;
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  const x = Math.max(0, Math.min(sheet.width - width, centerX - width / 2));
  const y = Math.max(0, Math.min(sheet.height - height, centerY - height / 2));
  return { x, y, width, height };
}

function overlaps(a: DiagramRect, b: DiagramRect, padding = 7) {
  return a.x < b.x + b.width + padding && a.x + a.width + padding > b.x
    && a.y < b.y + b.height + padding && a.y + a.height + padding > b.y;
}

/** Place a stream label near its route without covering equipment, boundary ports, or another label. */
export function placeDiagramLabel(
  anchor: DiagramPoint,
  blocked: readonly DiagramRect[],
  occupied: readonly DiagramRect[],
  size: { width: number; height: number },
  bounds = { left: 230, top: 58, right: 1250, bottom: 730 },
): DiagramPoint {
  const offsets: DiagramPoint[] = [{ x: 0, y: 0 }];
  for (let radius = 20; radius <= 520; radius += 20) {
    for (let y = -radius; y <= radius; y += 20) {
      for (let x = -radius; x <= radius; x += 20) {
        if (Math.max(Math.abs(x), Math.abs(y)) === radius) offsets.push({ x, y });
      }
    }
  }
  offsets.sort((a, b) => (a.x * a.x + a.y * a.y) - (b.x * b.x + b.y * b.y) || Math.abs(a.y) - Math.abs(b.y));
  for (const offset of offsets) {
    const point = { x: anchor.x + offset.x, y: anchor.y + offset.y };
    const rect = { x: point.x - size.width / 2, y: point.y - size.height / 2, ...size };
    if (rect.x < bounds.left || rect.x + rect.width > bounds.right || rect.y < bounds.top || rect.y + rect.height > bounds.bottom) continue;
    if (blocked.some((other) => overlaps(rect, other)) || occupied.some((other) => overlaps(rect, other))) continue;
    return point;
  }
  return { x: Math.min(bounds.right - size.width / 2, Math.max(bounds.left + size.width / 2, anchor.x)), y: Math.min(bounds.bottom - size.height / 2, Math.max(bounds.top + size.height / 2, anchor.y)) };
}

export function labelRect(center: DiagramPoint, size: { width: number; height: number }): DiagramRect {
  return { x: center.x - size.width / 2, y: center.y - size.height / 2, ...size };
}

/** Place a badge on its own route without covering equipment, labels or other routes. */
export function placeRouteBadge(points: readonly DiagramPoint[], anchor: DiagramPoint,
  blocked: readonly DiagramRect[], otherRoutes: readonly (readonly DiagramPoint[])[],
  size = { width: 56, height: 24 }, bounds = { left: 36, top: 145, right: 1444, bottom: 724 }): DiagramPoint | null {
  const strokes = otherRoutes.flatMap(route => route.slice(1).map((b, i) => {
    const a = route[i];
    return { x: Math.min(a.x, b.x) - 3, y: Math.min(a.y, b.y) - 3,
      width: Math.abs(a.x - b.x) + 6, height: Math.abs(a.y - b.y) + 6 };
  }));
  const candidates = points.slice(1).flatMap((b, i) => {
    const a = points[i];
    return [.5, .25, .75, .125, .875].map(t => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }));
  }).sort((a, b) => (a.x - anchor.x) ** 2 + (a.y - anchor.y) ** 2 -
    (b.x - anchor.x) ** 2 - (b.y - anchor.y) ** 2);
  for (const point of candidates) {
    const rect = labelRect(point, size);
    if (rect.x < bounds.left || rect.y < bounds.top || rect.x + rect.width > bounds.right ||
      rect.y + rect.height > bounds.bottom || [...blocked, ...strokes].some(other => overlaps(rect, other, 3))) continue;
    return point;
  }
  return null;
}

/**
 * Route an authored process edge around equipment and previously routed edges.
 * The geometry is illustrative reference routing, not a surveyed pipe location.
 */
export function routeOrthogonalPath(
  source: DiagramRect,
  target: DiagramRect,
  obstacles: readonly DiagramRect[],
  bounds: DiagramRect,
  occupied: readonly DiagramPoint[][] = [],
  protectEndpoints = false,
  clearance = 18,
): RoutedDiagramPath | null {
  const ports = (rect: DiagramRect) => [
    { edge: { x: rect.x + rect.width / 2, y: rect.y }, outside: { x: rect.x + rect.width / 2, y: rect.y - clearance } },
    { edge: { x: rect.x + rect.width, y: rect.y + rect.height / 2 }, outside: { x: rect.x + rect.width + clearance, y: rect.y + rect.height / 2 } },
    { edge: { x: rect.x + rect.width / 2, y: rect.y + rect.height }, outside: { x: rect.x + rect.width / 2, y: rect.y + rect.height + clearance } },
    { edge: { x: rect.x, y: rect.y + rect.height / 2 }, outside: { x: rect.x - clearance, y: rect.y + rect.height / 2 } },
  ];
  const blocked = obstacles.filter((item) => item !== source && item !== target).map((item) => expand(item, clearance));
  if (protectEndpoints) blocked.push(source, target);
  const lanesX = laneCoordinates(bounds.x + clearance, bounds.x + bounds.width - clearance, blocked.map((item) => [item.x - clearance, item.x + item.width + clearance]));
  const lanesY = laneCoordinates(bounds.y + clearance, bounds.y + bounds.height - clearance, blocked.map((item) => [item.y - clearance, item.y + item.height + clearance]));
  let best: RoutedDiagramPath | null = null;

  for (const from of ports(source)) for (const to of ports(target)) {
    const candidates: DiagramPoint[][] = [
      [from.edge, from.outside, { x: to.outside.x, y: from.outside.y }, to.outside, to.edge],
      [from.edge, from.outside, { x: from.outside.x, y: to.outside.y }, to.outside, to.edge],
    ];
    for (const x of lanesX) candidates.push([from.edge, from.outside, { x, y: from.outside.y }, { x, y: to.outside.y }, to.outside, to.edge]);
    for (const y of lanesY) candidates.push([from.edge, from.outside, { x: from.outside.x, y }, { x: to.outside.x, y }, to.outside, to.edge]);

    for (const raw of candidates) {
      const points = compressPath(raw);
      if (!pointsWithin(points, bounds) || pathHitsRectangles(points, blocked)) continue;
      const length = pathLength(points);
      const bends = Math.max(0, points.length - 2);
      const crossingCost = occupied.reduce((sum, other) => sum + pathConflictCost(points, other), 0);
      const cost = length + bends * 24 + crossingCost;
      if (!best || cost < best.cost) best = { points, cost };
    }
  }
  if (best) return best;
  return routeOnGrid(ports(source), ports(target), blocked, bounds, occupied);
}

function routeOnGrid(
  sourcePorts: ReturnType<typeof portOptions>,
  targetPorts: ReturnType<typeof portOptions>,
  blocked: DiagramRect[],
  bounds: DiagramRect,
  occupied: readonly DiagramPoint[][],
): RoutedDiagramPath | null {
  const step = 16;
  const columns = Math.floor(bounds.width / step) + 1, rows = Math.floor(bounds.height / step) + 1;
  const cells = columns * rows;
  const isBlocked = new Uint8Array(cells);
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    const point = gridPoint(x, y, bounds, step);
    if (blocked.some((rect) => point.x > rect.x && point.x < rect.x + rect.width && point.y > rect.y && point.y < rect.y + rect.height)) isBlocked[y * columns + x] = 1;
  }
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
  let best: RoutedDiagramPath | null = null;
  for (const from of sourcePorts) for (const to of targetPorts) {
    if (!pointInside(from.outside, bounds) || !pointInside(to.outside, bounds)) continue;
    const start = gridIndex(from.outside, bounds, step, columns, rows), goal = gridIndex(to.outside, bounds, step, columns, rows);
    if (start === null || goal === null) continue;
    const blockedCells = isBlocked.slice();
    blockedCells[start] = 0; blockedCells[goal] = 0;
    const parents = new Int32Array(cells); parents.fill(-1);
    const seen = new Uint8Array(cells); seen[start] = 1;
    const queue = new Int32Array(cells); let head = 0, tail = 0; queue[tail++] = start;
    while (head < tail && !seen[goal]) {
      const current = queue[head++], x = current % columns, y = Math.floor(current / columns);
      const currentPoint = gridPoint(x, y, bounds, step);
      for (const [dx, dy] of directions) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= columns || ny < 0 || ny >= rows) continue;
        const next = ny * columns + nx;
        const nextPoint = gridPoint(nx, ny, bounds, step);
        if (seen[next] || blockedCells[next] || blocked.some((rect) => segmentHitsRect(currentPoint, nextPoint, rect))) continue;
        seen[next] = 1; parents[next] = current; queue[tail++] = next;
      }
    }
    if (!seen[goal]) continue;
    const indices: number[] = [];
    for (let cursor = goal; cursor !== -1; cursor = parents[cursor]) { indices.push(cursor); if (cursor === start) break; }
    if (indices.at(-1) !== start) continue;
    const grid = indices.reverse().map((index) => gridPoint(index % columns, Math.floor(index / columns), bounds, step));
    const gridStart = grid[0], gridEnd = grid.at(-1)!;
    const points = compressPath([
      from.edge,
      from.outside,
      { x: gridStart.x, y: from.outside.y },
      ...grid,
      { x: gridEnd.x, y: to.outside.y },
      to.outside,
      to.edge,
    ]);
    if (!pointsWithin(points, bounds) || pathHitsRectangles(points, blocked)) continue;
    const cost = pathLength(points) + Math.max(0, points.length - 2) * 24 + occupied.reduce((sum, other) => sum + pathConflictCost(points, other), 0);
    if (!best || cost < best.cost) best = { points, cost };
  }
  return best;
}

type PortOption = { edge: DiagramPoint; outside: DiagramPoint };
function portOptions(rect: DiagramRect): PortOption[] {
  const clearance = 18;
  return [
    { edge: { x: rect.x + rect.width / 2, y: rect.y }, outside: { x: rect.x + rect.width / 2, y: rect.y - clearance } },
    { edge: { x: rect.x + rect.width, y: rect.y + rect.height / 2 }, outside: { x: rect.x + rect.width + clearance, y: rect.y + rect.height / 2 } },
    { edge: { x: rect.x + rect.width / 2, y: rect.y + rect.height }, outside: { x: rect.x + rect.width / 2, y: rect.y + rect.height + clearance } },
    { edge: { x: rect.x, y: rect.y + rect.height / 2 }, outside: { x: rect.x - clearance, y: rect.y + rect.height / 2 } },
  ];
}

function gridPoint(x: number, y: number, bounds: DiagramRect, step: number): DiagramPoint {
  return { x: bounds.x + x * step, y: bounds.y + y * step };
}

function gridIndex(point: DiagramPoint, bounds: DiagramRect, step: number, columns: number, rows: number): number | null {
  const x = Math.round((point.x - bounds.x) / step), y = Math.round((point.y - bounds.y) / step);
  return x >= 0 && x < columns && y >= 0 && y < rows ? y * columns + x : null;
}

function pointInside(point: DiagramPoint, bounds: DiagramRect): boolean {
  return point.x >= bounds.x && point.x <= bounds.x + bounds.width && point.y >= bounds.y && point.y <= bounds.y + bounds.height;
}

function expand(rect: DiagramRect, amount: number): DiagramRect {
  return { x: rect.x - amount, y: rect.y - amount, width: rect.width + amount * 2, height: rect.height + amount * 2 };
}

function laneCoordinates(min: number, max: number, edges: number[][]): number[] {
  const values = new Set<number>();
  for (let value = Math.ceil(min / 32) * 32; value <= max; value += 32) values.add(value);
  for (const [a, b] of edges) for (const value of [a, b]) if (value >= min && value <= max) values.add(value);
  return [...values].sort((a, b) => a - b);
}

function compressPath(points: DiagramPoint[]): DiagramPoint[] {
  const unique = points.filter((point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
  return unique.filter((point, index) => index === 0 || index === unique.length - 1 || !(
    (unique[index - 1].x === point.x && point.x === unique[index + 1].x)
    || (unique[index - 1].y === point.y && point.y === unique[index + 1].y)
  ));
}

function pointsWithin(points: DiagramPoint[], bounds: DiagramRect): boolean {
  return points.every((point) => point.x >= bounds.x && point.x <= bounds.x + bounds.width && point.y >= bounds.y && point.y <= bounds.y + bounds.height);
}

function pathHitsRectangles(points: DiagramPoint[], rectangles: DiagramRect[]): boolean {
  return points.slice(1).some((point, index) => rectangles.some((rect) => segmentHitsRect(points[index], point, rect)));
}

function segmentHitsRect(a: DiagramPoint, b: DiagramPoint, rect: DiagramRect): boolean {
  if (a.y === b.y) return a.y > rect.y && a.y < rect.y + rect.height && Math.max(Math.min(a.x, b.x), rect.x) < Math.min(Math.max(a.x, b.x), rect.x + rect.width);
  if (a.x === b.x) return a.x > rect.x && a.x < rect.x + rect.width && Math.max(Math.min(a.y, b.y), rect.y) < Math.min(Math.max(a.y, b.y), rect.y + rect.height);
  return true;
}

function pathLength(points: DiagramPoint[]): number {
  return points.slice(1).reduce((sum, point, index) => sum + Math.abs(point.x - points[index].x) + Math.abs(point.y - points[index].y), 0);
}

function pathConflictCost(path: DiagramPoint[], other: DiagramPoint[]): number {
  let cost = 0;
  for (let i = 1; i < path.length; i++) for (let j = 1; j < other.length; j++) {
    const a = path[i - 1], b = path[i], c = other[j - 1], d = other[j];
    if (segmentsOverlap(a, b, c, d)) cost += 1600;
    else if (segmentsCross(a, b, c, d)) cost += 480;
  }
  return cost;
}

function segmentsOverlap(a: DiagramPoint, b: DiagramPoint, c: DiagramPoint, d: DiagramPoint): boolean {
  if (a.y === b.y && c.y === d.y && a.y === c.y) return Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) < Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x));
  if (a.x === b.x && c.x === d.x && a.x === c.x) return Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) < Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y));
  return false;
}

function segmentsCross(a: DiagramPoint, b: DiagramPoint, c: DiagramPoint, d: DiagramPoint): boolean {
  if (a.y === b.y && c.x === d.x) return c.x > Math.min(a.x, b.x) && c.x < Math.max(a.x, b.x) && a.y > Math.min(c.y, d.y) && a.y < Math.max(c.y, d.y);
  if (a.x === b.x && c.y === d.y) return a.x > Math.min(c.x, d.x) && a.x < Math.max(c.x, d.x) && c.y > Math.min(a.y, b.y) && c.y < Math.max(a.y, b.y);
  return false;
}
