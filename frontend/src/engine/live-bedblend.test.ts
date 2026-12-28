import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import example from '../../../docs/contracts/examples/live-bedblend.json';
import type { Plant } from '../lib/contract.types';
import { validateLiveBedblend, type LiveBedblend } from './live-bedblend';

const plant = graph as Plant;
function fixture(): LiveBedblend {
  const r = structuredClone(example) as LiveBedblend;
  const original = Date.parse(r.evaluated_at), now = Date.now();
  const shift = (s:string) => new Date(Date.parse(s)-original+now).toISOString();
  r.evaluated_at = new Date(now).toISOString();
  r.graph_revision = plant.revision;
  r.histories.forEach(h => { h.start=shift(h.start); h.end=shift(h.end); h.samples.forEach(s=>{s.time=shift(s.time);}); });
  return r;
}

describe('site BedBlend comparison', () => {
  it('accepts independently recomputed population moments', () => {
    const r=fixture();
    expect(validateLiveBedblend(r,plant)).toEqual(r);
  });
  it('adversarial: rejects wrong identities, support, timestamps and statistics', () => {
    const r=fixture();
    for (const bad of [
      {...r, engine:{...r.engine,source_sha256:'d'.repeat(64)}}, {...r, graph_revision:'old'}, {...r, parcel_tonnes:0}, {...r, variance_ratio:1},
      {...r, engine:{...r.engine,version:'0.0.0'}}, {...r, histories:[r.histories[1],r.histories[0]]},
      {...r, histories:[{...r.histories[0],truncated:true},r.histories[1]]},
      {...r, histories:[{...r.histories[0],freshness_basis:'server'},r.histories[1]]},
      {...r, histories:[{...r.histories[0],samples:[...r.histories[0].samples].reverse()},r.histories[1]]},
      {...r, stats:[{...r.stats[0],variance_percent2:2},r.stats[1]]},
      {...r, evaluated_at:'2020-01-01T00:00:00Z'}, {...r,mixing_effect:null},
    ]) expect(()=>validateLiveBedblend(bad,plant)).toThrow();
  });
});
