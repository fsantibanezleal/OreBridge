import { describe, expect, it } from 'vitest';
import { fitAreaSitePlan, labelRect, placeDiagramLabel, type DiagramRect } from './diagram-layout';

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

function intersects(a: DiagramRect, b: DiagramRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
