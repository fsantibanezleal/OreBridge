import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import evidence from '../../../data/derived/engine-evidence.json';
import type { EngineEvidence } from '../lib/contract.types';
import { bedblendTerrain, BedblendTerrain, terrainCell, terrainSurface } from './BedblendTerrain';

const record = (evidence as EngineEvidence).records.find(r => r.id === 'bedblend')!;

describe('BedBlend terrain evidence', () => {
  it('uses the actual row-major grid and cell centres', () => {
    const grid = bedblendTerrain(record)!;
    expect([grid.nx, grid.ny, grid.cell_m, grid.heights_m.length]).toEqual([40, 40, 3, 1600]);
    expect(terrainCell(grid, 2, 3)).toEqual({ x: 7.5, y: 10.5, z: grid.heights_m[122] });
    expect(terrainCell(grid, -1, 0)).toBeNull();
    expect(terrainCell(grid, 40, 0)).toBeNull();
    expect(terrainCell(grid, .5, 0)).toBeNull();
    expect(terrainSurface(grid, Math.max(...grid.heights_m)).faces).toHaveLength(39 * 39);
    const html = renderToString(<BedblendTerrain record={record} />);
    expect(html).toContain('Elevation plan');
    expect(html).toContain('Cell centre');
    expect(html).toContain('type="range"');
  });

  it('adversarial: refuses wrong identities, unbounded dimensions and incomplete or nonfinite grids', () => {
    const g = record.geometry!;
    expect(bedblendTerrain({ ...record, asset_id: 'SAG' })).toBeNull();
    expect(bedblendTerrain({ ...record, result_sha256: 'wrong' })).toBeNull();
    expect(bedblendTerrain({ ...record, geometry: { ...g, nx: 161 } })).toBeNull();
    expect(bedblendTerrain({ ...record, geometry: { ...g, heights_m: [0] } })).toBeNull();
    expect(bedblendTerrain({ ...record, geometry: { ...g, heights_m: g.heights_m.map((z, i) => i ? z : NaN) } })).toBeNull();
    expect(bedblendTerrain({ ...record, geometry: { ...g, cell_m: 0 } })).toBeNull();
  });
});
