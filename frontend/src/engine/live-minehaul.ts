import pins from '../../../data/sources/live-engine-pins.json';
import type { paths } from '../lib/contract.gen';
import type { Plant } from '../lib/contract.types';
import { liveValue } from '../workbench/model';

export type LiveMinehaul = paths['/api/models/minehaul/trk']['get']['responses'][200]['content']['application/json'];

export function validateLiveMinehaul(value: unknown, plant: Plant): LiveMinehaul {
  if (!value || typeof value !== 'object') throw new Error('Invalid model response');
  const r = value as LiveMinehaul;
  const hash = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
  const start = Date.parse(r.evaluated_at), end = Date.parse(r.completed_at);
  if (r.schema !== 'orebridge.live-minehaul/v1' || r.source !== 'site-opc-ua' || r.asset_id !== 'TRK'
    || r.graph_revision !== plant.revision || r.interpretation !== 'uncalibrated_single_truck_scenario'
    || !Number.isFinite(start) || !Number.isFinite(end) || end < start || end-start > 35000
    || end > Date.now()+2000 || Date.now()-end > 15000 || !hash(r.input_sha256)
    || r.engine?.id !== 'minehaulsim' || r.engine.version !== '0.12.1' || r.engine.source_sha256 !== pins.minehaulsim.tree_sha256
    || r.engine.seed !== 7 || r.engine.duration_s !== 3600 || !r.inputs || !r.metrics
    || !hash(r.inputs.spec_sha256) || !Array.isArray(r.observations) || r.observations.length !== 2) {
    throw new Error('Model contract mismatch');
  }
  const i = r.inputs, m = r.metrics;
  if (![i.observed_payload_t,i.observed_cycle_s,i.nominal_payload_t,m.tonnes,m.cycles,m.truck_wait_s,
    m.events_executed,m.observed_equivalent_tph].every(Number.isFinite)
    || i.observed_payload_t < 1 || i.observed_payload_t > 400 || i.observed_cycle_s < 60 || i.observed_cycle_s > 5400
    || i.nominal_payload_t < 1 || i.nominal_payload_t > 400
    || Math.abs(i.observed_payload_t-i.nominal_payload_t)/i.nominal_payload_t > .1
    || m.tonnes < 0 || m.tonnes > 1e6 || m.truck_wait_s < 0 || m.truck_wait_s > 3600
    || !Number.isInteger(m.cycles) || m.cycles < 0 || m.cycles > 100000
    || !Number.isInteger(m.events_executed) || m.events_executed < 0 || m.events_executed > 100000
    || typeof m.throughput_sanity_passed !== 'boolean'
    || Math.abs(m.observed_equivalent_tph-3600*i.observed_payload_t/i.observed_cycle_s) > 1e-8) {
    throw new Error('Invalid model metrics');
  }
  const rows = ['TRK.payload','TRK.cycle'].map(tag => {
    const matches = r.observations.filter(o => o?.tag_id === tag);
    if (matches.length !== 1 || matches[0].asset_id !== 'TRK') throw new Error('Invalid observation identity');
    const row = matches[0], v = liveValue(row,start,plant);
    if (v === null) throw new Error('Invalid model observation');
    return {row,v};
  });
  const stamp = (o: typeof rows[0]['row']) => Date.parse((o.freshness_basis === 'server' ? o.server_time : o.source_time) ?? '');
  if (rows[0].row.sequence !== rows[1].row.sequence || rows[0].row.freshness_basis !== rows[1].row.freshness_basis
    || Math.abs(stamp(rows[0].row)-stamp(rows[1].row)) > 5000
    || rows[0].v !== i.observed_payload_t || rows[1].v !== i.observed_cycle_s) throw new Error('Model snapshot mismatch');
  return r;
}

export async function readLiveMinehaul(url: string, token: string, plant: Plant, signal: AbortSignal) {
  const endpoint = new URL(url);
  const local = ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
  if ((endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && local))
    || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error('Invalid gateway URL');
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort(); else signal.addEventListener('abort',abort,{once:true});
  const timer = setTimeout(() => controller.abort(),35000);
  try {
    const response = await fetch(url.replace(/\/$/,'') + '/api/models/minehaul/trk', {
      headers:{Authorization:`Bearer ${token}`}, cache:'no-store', signal:controller.signal,
    });
    if (!response.ok) throw new Error(`Model gateway HTTP ${response.status}`);
    return validateLiveMinehaul(await response.json(),plant);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort',abort);
  }
}
