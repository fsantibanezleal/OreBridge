import pins from '../../../data/sources/live-engine-pins.json';
import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import type { Plant } from '../lib/contract.types';
import { validateLiveMilldem, type LiveMilldem } from './live-milldem';

const plant = graph as Plant;
function fixture(): LiveMilldem {
  const time = new Date().toISOString();
  const observations = ['SAG.speed','SAG.fill'].map((tag_id, i) => ({
    tag_id, asset_id:'SAG', unit: i ? '%' : 'rpm', value: i ? 30 : .75*42.3/Math.sqrt(2.7),
    source_time:time, server_time:time, receipt_time:time, sequence:5, quality:'good' as const,
    freshness_basis:'server' as const,
  }));
  return {schema:'orebridge.live-milldem/v1', source:'site-opc-ua', asset_id:'SAG',
    evaluated_at:time, completed_at:time, graph_revision:plant.revision, observations,
    inputs:{geometry:{diameter_m:3,ball_diameter_m:.3,length_m:6,n_lifters:8,lifter_height_m:.06,rho_ball:7800},
      phi_c:.75, fill:.3}, input_sha256:'a'.repeat(64),
    engine:{id:'milldem',version:'0.3.1',source_sha256:pins.milldem.tree_sha256,seed:7,sim_time_s:.75},
    metrics:{net_power_kw:35,torque_per_len_nm_m:-9000,toe_deg:-60,shoulder_deg:40,
      frac_cataracting:0,frac_centrifuging:0,mean_speed_ms:.5,regime:'cascading',n_particles:30,steps:15263},
    interpretation:'uncalibrated_reduced_2d_simulation'};
}

describe('live MillDEM snapshot', () => {
  it('adversarial: accepts only a fresh, aligned, bounded and versioned simulation', () => {
    const r = fixture();
    expect(validateLiveMilldem(r,plant)).toEqual(r);
    for (const bad of [
      {...r, engine:{...r.engine,source_sha256:'d'.repeat(64)}}, {...r, graph_revision:'old'}, {...r, engine:{...r.engine,version:'0.0.0'}},
      {...r, completed_at:'2020-01-01T00:00:00Z'}, {...r, input_sha256:'invalid'},
      {...r, inputs:{...r.inputs,fill:.4}},
      {...r, observations:[r.observations[0], {...r.observations[1],sequence:6}]},
      {...r, observations:[r.observations[0], {...r.observations[1],quality:'bad'}]},
      {...r, metrics:{...r.metrics,net_power_kw:NaN}},
    ]) expect(() => validateLiveMilldem(bad,plant)).toThrow();
  });
});
