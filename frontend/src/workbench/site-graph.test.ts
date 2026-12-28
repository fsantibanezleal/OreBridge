import { describe, expect, it, vi } from 'vitest';
import reference from '../../../data/derived/plant.json';
import example from '../../../docs/contracts/examples/site-plant-graph.json';
import type { Plant } from '../lib/contract.types';
import { aggregateWaterRoutes, availablePlantAreas, buildAreaModel, areaForAsset } from './areas';
import { readGatewaySiteGraph, validateSiteGraph } from './site-graph';
import { streamTag } from './stream-evidence';

const base = reference as Plant;
const site = () => structuredClone(example) as unknown as Plant;

describe('operator site topology', () => {
  it('adversarial: prevents reference equipment leaking into site areas', () => {
    const plant = validateSiteGraph(site(), base);
    expect(buildAreaModel(plant, 'grinding').coreAssets.map(a => a.id)).toEqual(['MILL_A']);
    expect(buildAreaModel(plant, 'flotation').assets.some(a => a.id === 'SAG' || a.id === 'FL1')).toBe(false);
    expect(availablePlantAreas(plant).some(a => a.id === 'mine-extraction')).toBe(false);
  });
  it('uses actual area membership, directed boundaries and recycle, without reference assets', () => {
    const plant = validateSiteGraph(site(), base);
    expect(availablePlantAreas(plant).map(a => a.id)).toEqual(['grinding','flotation','water-balance','tailings','utilities']);
    expect(areaForAsset(plant, 'MILL_A')).toBe('grinding');
    expect(areaForAsset(plant, 'SAG')).toBeNull();
    const area = buildAreaModel(plant, 'flotation');
    expect(area.coreAssets.map(a => a.id)).toEqual(['CELL_A']);
    expect(area.incoming.map(s => s.id)).toEqual(['M_TO_C','W_TO_C']);
    expect(area.outgoing.map(s => s.id)).toEqual(['C_TO_T','C_RETURN']);
    expect(aggregateWaterRoutes(plant)).toEqual([{ id: 'utilities->flotation', sourceArea: 'utilities',
      targetArea: 'flotation', water_m3_h: null, streamIds: ['W_TO_C'] }]);
    expect(streamTag(plant.streams[0], plant)).toBe('MILL_A.discharge');
    expect(streamTag(plant.streams[1], plant)).toBeNull();
  });
  it.each(['duplicate','dangling','unit','tag','kind','revision','canonical','reuse'])('rejects %s', defect => {
    const plant = site();
    if (defect === 'duplicate') plant.assets[1].id = plant.assets[0].id;
    if (defect === 'dangling') plant.streams[0].target = 'ABSENT';
    if (defect === 'unit') plant.streams[0].unit = 'm3/h';
    if (defect === 'tag') plant.streams[0].observation_tag = 'CELL_A.missing';
    if (defect === 'kind') plant.assets[0].kind = 'bogus';
    if (defect === 'revision') plant.revision = base.revision;
    if (defect === 'canonical') plant.assets[0].id = 'FL1';
    if (defect === 'reuse') plant.streams[3] = { ...plant.streams[0], id: 'DUPLICATE' };
    expect(() => validateSiteGraph(plant, base)).toThrow();
  });
  it('accepts only an explicit unconfigured response as reference fallback', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({detail:'site_graph_not_configured'}), {status:404}));
    const request = {url:'http://localhost:8080', token:'test-token', fetcher:fetcher as typeof fetch};
    expect(await readGatewaySiteGraph(request, base)).toBeNull();
    expect(fetcher.mock.calls[0]).toBeDefined();
    expect(await readGatewaySiteGraph({...request, fetcher:async () => new Response('{"detail":"Not Found"}', {status:404})}, base)).toBeNull();
    await expect(readGatewaySiteGraph({...request, fetcher:async () => new Response('{}', {status:404})}, base)).rejects.toThrow();
    await expect(readGatewaySiteGraph({...request, fetcher:async () => new Response('{}', {status:503})}, base)).rejects.toThrow();
    expect((await readGatewaySiteGraph({...request, fetcher:async () => new Response(JSON.stringify(site()))}, base))?.id).toBe('synthetic-site-test');
  });
});
