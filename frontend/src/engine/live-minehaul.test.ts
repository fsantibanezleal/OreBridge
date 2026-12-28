import pins from '../../../data/sources/live-engine-pins.json';
import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import type { Plant } from '../lib/contract.types';
import { validateLiveMinehaul, type LiveMinehaul } from './live-minehaul';

const plant = graph as Plant;
function fixture(): LiveMinehaul {
  const now = new Date().toISOString();
  const observations = ['TRK.payload','TRK.cycle'].map((tag_id,i) => ({
    tag_id,asset_id:'TRK',unit:i?'s':'t',value:i?1200:130,source_time:now,server_time:now,
    receipt_time:now,sequence:1,quality:'good' as const,freshness_basis:'server' as const
  }));
  return {schema:'orebridge.live-minehaul/v1',source:'site-opc-ua',asset_id:'TRK',evaluated_at:now,
    completed_at:now,graph_revision:plant.revision,observations,input_sha256:'a'.repeat(64),
    inputs:{spec_sha256:'b'.repeat(64),observed_payload_t:130,observed_cycle_s:1200,nominal_payload_t:130},
    engine:{id:'minehaulsim',version:'0.12.1',source_sha256:pins.minehaulsim.tree_sha256,seed:7,duration_s:3600},
    metrics:{tonnes:500,cycles:4,truck_wait_s:0,events_executed:18,throughput_sanity_passed:false,observed_equivalent_tph:390},
    interpretation:'uncalibrated_single_truck_scenario'};
}
describe('live MineHaul snapshot', () => {
  it('adversarial: rejects unaligned, stale, mismatched and invalid results', () => {
    const r = fixture();
    expect(validateLiveMinehaul(r,plant)).toEqual(r);
    for (const bad of [{...r,graph_revision:'old'},{...r,completed_at:'2020-01-01T00:00:00Z'},
      {...r,inputs:{...r.inputs,nominal_payload_t:200}},{...r,metrics:{...r.metrics,observed_equivalent_tph:400}},
      {...r,observations:[r.observations[0],{...r.observations[1],sequence:2}]},
      {...r,engine:{...r.engine,source_sha256:'d'.repeat(64)}},{...r,engine:{...r.engine,version:'other'}}]) expect(() => validateLiveMinehaul(bad,plant)).toThrow();
  });
});
