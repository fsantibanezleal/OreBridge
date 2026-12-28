import { describe, expect, it } from 'vitest';
import { fitAreaSitePlan, labelRect, placeDiagramLabel, placeRouteBadge, routeOrthogonalPath, type DiagramPoint, type DiagramRect } from './diagram-layout';

describe('route badge placement', () => {
  it('adversarial: refuses badges over equipment, other routes and existing labels', () => {
    const path = [{ x: 100, y: 200 }, { x: 500, y: 200 }];
    const equipment = [{ x: 260, y: 175, width: 80, height: 50 }];
    const crossing = [[{ x: 200, y: 150 }, { x: 200, y: 250 }]];
    const badge = placeRouteBadge(path, { x: 300, y: 200 }, equipment, crossing);
    expect(badge).not.toBeNull();
    const rect = labelRect(badge!, { width: 56, height: 24 });
    expect(rect.x + rect.width < 260 || rect.x > 340).toBe(true);
    expect(rect.x + rect.width < 200 || rect.x > 200).toBe(true);
    expect(placeRouteBadge(path, { x: 300, y: 200 }, [{ x: 0, y: 100, width: 600, height: 200 }], [])).toBeNull();
  });
});

describe('area site-plan framing', () => {
  it('zooms the area composition to its equipment without cropping labels or changing the global sheet ratio', () => {
    const sheet = { width: 1480, height: 760 };
    const equipment = [
      { x: 220, y: 320, width: 150, height: 130 },
      { x: 570, y: 320, width: 170, height: 130 },
      { x: 930, y: 320, width: 180, height: 130 },
    ];
    const viewport = fitAreaSitePlan(equipment, sheet);
    expect(viewport.width).toBeLessThan(sheet.width);
    expect(viewport.width / viewport.height).toBeCloseTo(sheet.width / sheet.height, 8);
    for (const item of equipment) {
      expect(item.x).toBeGreaterThanOrEqual(viewport.x);
      expect(item.x + item.width).toBeLessThanOrEqual(viewport.x + viewport.width);
      expect(item.y).toBeGreaterThanOrEqual(viewport.y);
      expect(item.y + item.height).toBeLessThanOrEqual(viewport.y + viewport.height);
    }
  });

  it('keeps a dense area within the full sheet when its authored equipment cannot be cropped tighter', () => {
    const sheet = { width: 1480, height: 760 };
    const viewport = fitAreaSitePlan([
      { x: 40, y: 80, width: 220, height: 180 },
      { x: 1220, y: 530, width: 220, height: 180 },
    ], sheet);
    expect(viewport).toEqual({ x: 0, y: 0, ...sheet });
  });

  it('uses the whole sheet for an empty spatial scope', () => {
    expect(fitAreaSitePlan([], { width: 1480, height: 760 })).toEqual({ x: 0, y: 0, width: 1480, height: 760 });
  });
});

describe('schematic label placement', () => {
  it('moves stream annotations clear of equipment cards and keeps them inside the schematic sheet', () => {
    const nodes: DiagramRect[] = [
      { x: 388, y: 312, width: 164, height: 206 },
      { x: 728, y: 192, width: 164, height: 206 },
      { x: 728, y: 472, width: 164, height: 206 },
    ];
    const first = placeDiagramLabel({ x: 810, y: 400 }, nodes, [], { width: 156, height: 40 });
    expect(nodes.some((node) => labelRect(first, { width: 156, height: 40 }).x < node.x + node.width && labelRect(first, { width: 156, height: 40 }).x + 156 > node.x && labelRect(first, { width: 156, height: 40 }).y < node.y + node.height && labelRect(first, { width: 156, height: 40 }).y + 40 > node.y)).toBe(false);
    expect(first.x).toBeGreaterThanOrEqual(308);
    expect(first.x).toBeLessThanOrEqual(1172);
    const second = placeDiagramLabel({ x: 810, y: 400 }, nodes, [labelRect(first, { width: 156, height: 40 })], { width: 156, height: 40 });
    expect(labelRect(second, { width: 156, height: 40 })).not.toEqual(labelRect(first, { width: 156, height: 40 }));
  });

  it('preserves unshifted labels when there is clear route space', () => {
    expect(placeDiagramLabel({ x: 640, y: 320 }, [], [], { width: 156, height: 40 })).toEqual({ x: 640, y: 320 });
  });

  it('places dense multi-stage area labels clear of node cards and each other', () => {
    const nodes: DiagramRect[] = [
      { x: 292, y: 148, width: 164, height: 206 },
      { x: 530, y: 148, width: 164, height: 206 },
      { x: 768, y: 148, width: 164, height: 206 },
      { x: 1006, y: 148, width: 164, height: 206 },
      { x: 292, y: 430, width: 164, height: 206 },
      { x: 530, y: 430, width: 164, height: 206 },
      { x: 768, y: 430, width: 164, height: 206 },
      { x: 1006, y: 430, width: 164, height: 206 },
    ];
    const anchors = [
      { x: 470, y: 205 }, { x: 625, y: 215 }, { x: 860, y: 195 }, { x: 1050, y: 230 },
      { x: 460, y: 370 }, { x: 645, y: 385 }, { x: 890, y: 380 }, { x: 1030, y: 390 },
      { x: 480, y: 490 }, { x: 640, y: 505 }, { x: 870, y: 490 }, { x: 1030, y: 515 },
    ];
    const size = { width: 156, height: 40 };
    const placed: DiagramRect[] = [];
    for (const anchor of anchors) {
      const point = placeDiagramLabel(anchor, nodes, placed, size, { left: 80, top: 75, right: 1400, bottom: 700 });
      const box = labelRect(point, size);
      expect(nodes.some((node) => intersects(box, node))).toBe(false);
      expect(placed.some((other) => intersects(box, other))).toBe(false);
      placed.push(box);
    }
  });
});

describe('authored area stream routing', () => {
  const bounds = { x: 40, y: 80, width: 1400, height: 640 };

  it('routes orthogonally from equipment ports without crossing unrelated equipment', () => {
    const source = { x: 220, y: 300, width: 150, height: 110 };
    const target = { x: 990, y: 300, width: 150, height: 110 };
    const obstacle = { x: 570, y: 250, width: 170, height: 210 };
    const route = routeOrthogonalPath(source, target, [source, obstacle, target], bounds);
    expect(route).not.toBeNull();
    expect(route!.points[0]).toSatisfy((point: DiagramPoint) => isOnRectEdge(point, source));
    expect(route!.points.at(-1)).toSatisfy((point: DiagramPoint) => isOnRectEdge(point!, target));
    expect(route!.points.every((point, index, all) => index === 0 || point.x === all[index - 1].x || point.y === all[index - 1].y)).toBe(true);
    expect(route!.points.slice(1).some((point, index) => segmentHitsRect(allPoints(route!.points)[index], point, expand(obstacle, 18)))).toBe(false);
  });

  it('chooses a different corridor when the shortest route would overlap an existing stream', () => {
    const source = { x: 220, y: 300, width: 150, height: 110 };
    const target = { x: 990, y: 300, width: 150, height: 110 };
    const first = routeOrthogonalPath(source, target, [source, target], bounds);
    const second = routeOrthogonalPath(source, target, [source, target], bounds, [first!.points]);
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(second!.points).not.toEqual(first!.points);
  });
});

function intersects(a: DiagramRect, b: DiagramRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function isOnRectEdge(point: DiagramPoint, rect: DiagramRect): boolean {
  const onHorizontal = (point.y === rect.y || point.y === rect.y + rect.height) && point.x >= rect.x && point.x <= rect.x + rect.width;
  const onVertical = (point.x === rect.x || point.x === rect.x + rect.width) && point.y >= rect.y && point.y <= rect.y + rect.height;
  return onHorizontal || onVertical;
}

function segmentHitsRect(a: DiagramPoint, b: DiagramPoint, rect: DiagramRect): boolean {
  if (a.y === b.y) return a.y > rect.y && a.y < rect.y + rect.height && Math.max(Math.min(a.x, b.x), rect.x) < Math.min(Math.max(a.x, b.x), rect.x + rect.width);
  if (a.x === b.x) return a.x > rect.x && a.x < rect.x + rect.width && Math.max(Math.min(a.y, b.y), rect.y) < Math.min(Math.max(a.y, b.y), rect.y + rect.height);
  return true;
}

function expand(rect: DiagramRect, amount: number): DiagramRect {
  return { x: rect.x - amount, y: rect.y - amount, width: rect.width + amount * 2, height: rect.height + amount * 2 };
}

function allPoints(points: DiagramPoint[]): DiagramPoint[] { return points; }
