import { describe, expect, it } from 'vitest';
import plant from '../../../data/derived/plant.json';
import type { Asset, Plant } from '../lib/contract.types';
import { metricSiteLayout } from './metric-site-layout';

const assets = (plant as Plant).assets;
function positioned(asset: Asset, position: number[], size: number[]): Asset {
  return { ...asset, position, size } as Asset;
}
describe('operator metric site layout', () => {
  it('adversarial: preserves coincident equipment and unequal physical dimensions despite label collisions', () => {
    const input = [
      positioned(assets[0], [100, 5, 200], [10, 4, 20]),
      positioned(assets[1], [100, 8, 200], [4, 6, 8]),
      positioned(assets[2], [140, 0, 230], [8, 2, 4]),
    ];
    const { footprints, scale, project } = metricSiteLayout(input);
    expect(footprints[0].center).toEqual(footprints[1].center);
    expect(footprints[0].rect.width / footprints[1].rect.width).toBeCloseTo(2.5);
    expect(footprints[0].rect.height / footprints[1].rect.height).toBeCloseTo(2.5);
    const a = project(100, 200), b = project(140, 230);
    expect(b.x - a.x).toBeCloseTo(40 * scale);
    expect(b.y - a.y).toBeCloseTo(30 * scale);
    expect(footprints[2].rect.width / footprints[2].rect.height).toBeCloseTo(2);
    expect(footprints.every(f => f.rect.x >= 0 && f.rect.y >= 0 &&
      f.rect.x + f.rect.width <= 1200 && f.rect.y + f.rect.height <= 650)).toBe(true);
  });
  it('adversarial: keeps tiny footprints metric and stable when labels cannot fit', () => {
    const input = Array.from({ length: 100 }, (_, i) => positioned({ ...assets[0], id: 'A' + i } as Asset,
      [i === 99 ? 1e6 : 0, 0, 0], [1, 1, 1]));
    const { footprints, scale } = metricSiteLayout(input);
    expect(footprints).toHaveLength(100);
    expect(footprints[0].rect.width).toBeCloseTo(scale, 12);
    expect(footprints[0].center).toEqual(footprints[98].center);
    expect(footprints.some(f => f.label === null)).toBe(true);
  });
  it('handles an empty scope', () => {
    expect(metricSiteLayout([]).footprints).toEqual([]);
  });
});
