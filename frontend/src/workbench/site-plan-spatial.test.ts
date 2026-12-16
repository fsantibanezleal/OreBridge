import { describe, expect, it } from 'vitest';
import plant from '../../../data/derived/plant.json';
import type { Plant } from '../lib/contract.types';
import { buildAreaModel, PLANT_AREAS } from './areas';
import { spatialFootprintSize, spatialPositions } from './site-plan-spatial';

const reference = plant as Plant;

describe('spatial site plans', () => {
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
