import { describe, expect, it } from 'vitest';
import plant from '../../../data/derived/plant.json';
import trace from '../../../data/derived/PL-01/trace.json';
import type { Observation, Plant, Trace } from '../lib/contract.types';
import { assetPreviewReadings } from './asset-preview';

const p=plant as Plant, t=trace as Trace, now=Date.parse('2026-10-31T12:00:00Z');
const row:Observation={tag_id:'ROM.feed',asset_id:'ROM',unit:'t/h',value:720,quality:'good',sequence:100,
  source_time:null,server_time:'2026-10-31T12:00:00Z',receipt_time:'2026-10-31T12:00:00Z',freshness_basis:'server'};

describe('equipment evidence preview', () => {
  it('adversarial: separates live evidence from replay and refuses stale or wrong-asset records', () => {
    const read=(live:Observation[])=>assetPreviewReadings(p,t,'ROM',80,'threshold',live,now)[0];
    expect(read([row])).toMatchObject({id:'ROM.feed',value:720,basis:'server',time:row.server_time});
    expect(read([{...row,asset_id:'SAG'}])).toMatchObject({value:null,time:null});
    expect(read([{...row,quality:'bad',value:null}])).toMatchObject({value:null,time:null});
    expect(assetPreviewReadings(p,t,'ROM',80,'threshold',[row],now+16000)[0].value).toBeNull();
    expect(read([]).value).toBeNull();
  });
  it('labels replay values and preserves aligned warmup refusals', () => {
    const replay=assetPreviewReadings(p,t,'FL1',80,'tasc',null,now);
    expect(replay.length).toBeGreaterThan(0);
    expect(replay.every(r=>r.basis==='replay')).toBe(true);
    expect(assetPreviewReadings(p,t,'FL1',6,'tasc',null,now).every(r=>r.value===null&&r.time===null)).toBe(true);
  });
});
