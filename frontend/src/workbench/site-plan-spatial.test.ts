import { describe, expect, it } from 'vitest';
import plant from '../../../data/derived/plant.json';
import type { Plant } from '../lib/contract.types';
import { buildAreaModel, PLANT_AREAS } from './areas';
import { sitePlanAssetBox, sitePlanTransferRoute, spatialFootprintSize, spatialPositions } from './site-plan-spatial';

const reference = plant as Plant;

describe('spatial site plans', () => {
  it('routes every authored water transfer between its equipment endpoints', () => {
    const model = buildAreaModel(reference, 'water-balance');
    const positions = spatialPositions(model.coreAssets, asset => spatialFootprintSize(asset, true), true);
    const boxes = model.coreAssets.map(asset => sitePlanAssetBox(asset, positions.get(asset.id)!, true));
    for (const stream of model.streams) {
      const route = sitePlanTransferRoute(boxes, stream.source, stream.target);
      expect(route, stream.id).not.toBeNull();
      expect(route!.points.length, stream.id).toBeGreaterThanOrEqual(2);
      for (const [index, point] of route!.points.entries()) {
        expect(point.x >= 0 && point.x <= 1480 && point.y >= 0 && point.y <= 760, stream.id).toBe(true);
        if (!index) continue;
        const previous = route!.points[index - 1];
        expect(point.x === previous.x || point.y === previous.y, stream.id).toBe(true);
        for (const box of boxes.filter(b => b.asset.id !== stream.source && b.asset.id !== stream.target)) {
          const r = box.occupied;
          const hits = point.x === previous.x
            ? point.x > r.x && point.x < r.x + r.width && Math.max(point.y, previous.y) > r.y && Math.min(point.y, previous.y) < r.y + r.height
            : point.y > r.y && point.y < r.y + r.height && Math.max(point.x, previous.x) > r.x && Math.min(point.x, previous.x) < r.x + r.width;
          expect(hits, `${stream.id} crosses ${box.asset.id}`).toBe(false);
        }
      }
    }
  });
  for (const scope of ['global' as const, ...PLANT_AREAS.map(area => area.id)]) {
    it(`places every ${scope} footprint and label within the drawing without overlap`, () => {
      const assets = buildAreaModel(reference, scope).coreAssets;
      const overview = scope === 'global' || scope === 'water-balance';
      const size = (asset: typeof assets[number]) => spatialFootprintSize(asset, overview);
      const positions = spatialPositions(assets, size, overview);
      expect(positions).toEqual(spatialPositions([...assets].reverse(), size, overview));
      expect(positions.size).toBe(assets.length);
      const boxes = assets.map(asset => {
        const p = positions.get(asset.id)!;
        const d = size(asset);
        const width = Math.max(d.width, overview ? 86 : 150);
        return { x: p.x - width / 2, y: p.y - d.height / 2, width, height: d.height + (overview ? 30 : 52) };
      });
      for (const a of boxes) {
        expect(a.x).toBeGreaterThanOrEqual(overview ? 50 : 245);
        expect(a.y).toBeGreaterThanOrEqual(overview ? 105 : 145);
        expect(a.x + a.width).toBeLessThanOrEqual(overview ? 1430 : 1235);
        expect(a.y + a.height).toBeLessThanOrEqual(overview ? 725 : 710);
      }
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        expect(a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y).toBe(false);
      }
    });
  }
});
