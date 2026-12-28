import pins from '../../../data/sources/live-engine-pins.json';
import type { paths } from '../lib/contract.gen';
import type { Plant } from '../lib/contract.types';
import { liveValue } from '../workbench/model';

export type LiveMilldem = paths['/api/models/milldem/sag']['get']['responses'][200]['content']['application/json'];

/** Admit a separately timestamped simulation snapshot, never a current plant prediction. */
export function validateLiveMilldem(value: unknown, plant: Plant): LiveMilldem {
  if (!value || typeof value !== 'object') throw new Error('Invalid model response');
  const r = value as LiveMilldem;
  const hash = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
  const evaluated = Date.parse(r.evaluated_at), completed = Date.parse(r.completed_at);
  if (r.schema !== 'orebridge.live-milldem/v1' || r.source !== 'site-opc-ua' || r.asset_id !== 'SAG'
    || r.graph_revision !== plant.revision || r.interpretation !== 'uncalibrated_reduced_2d_simulation'
    || !Number.isFinite(evaluated) || !Number.isFinite(completed) || completed < evaluated || completed - evaluated > 125000
    || completed > Date.now() + 2000 || Date.now() - completed > 15000
    || !hash(r.input_sha256) || r.engine?.id !== 'milldem' || r.engine.version !== '0.3.1'
    || r.engine.seed !== 7 || r.engine.sim_time_s !== .75 || r.engine.source_sha256 !== pins.milldem.tree_sha256
    || !Array.isArray(r.observations) || r.observations.length !== 2 || !r.inputs?.geometry || !r.metrics) {
    throw new Error('Model contract mismatch');
  }
  const geometry = r.inputs.geometry;
  const {diameter_m: d, ball_diameter_m: b, length_m: length, n_lifters: n, lifter_height_m: h, rho_ball: rho} = geometry;
  if (![d,b,length,n,h,rho,r.inputs.phi_c,r.inputs.fill].every(Number.isFinite)
    || d < 2 || d > 15 || b < .05 || b > .5 || d/b < 5 || d/b > 80 || length < 1 || length > 30
    || !Number.isInteger(n) || n < 4 || n > 40 || h < .01 || h > Math.min(.5,d/10) || rho < 5000 || rho > 9000
    || r.inputs.phi_c < .3 || r.inputs.phi_c > 1.1 || r.inputs.fill < .1 || r.inputs.fill > .45
    || r.inputs.fill * (d/b)**2 > 500) throw new Error('Model inputs outside domain');
  const [speed, fill] = ['SAG.speed','SAG.fill'].map(id => {
    const matches = r.observations.filter(o => o?.tag_id === id);
    if (matches.length !== 1) throw new Error('Model observation identity mismatch');
    const observation = matches[0], value = liveValue(observation, evaluated, plant);
    if (observation.asset_id !== 'SAG' || value === null) throw new Error('Invalid model observation');
    return {value, observation};
  });
  const stamp = (o: typeof speed.observation) => Date.parse((o.freshness_basis === 'server' ? o.server_time : o.source_time) ?? '');
  if (speed.observation.sequence !== fill.observation.sequence || speed.observation.freshness_basis !== fill.observation.freshness_basis
    || Math.abs(stamp(speed.observation)-stamp(fill.observation)) > 5000
    || Math.abs(speed.value / (42.3 / Math.sqrt(d-b)) - r.inputs.phi_c) > 1e-9
    || Math.abs(fill.value / 100 - r.inputs.fill) > 1e-9) throw new Error('Model snapshot mismatch');
  const m = r.metrics;
  if (![m.net_power_kw,m.torque_per_len_nm_m,m.toe_deg,m.shoulder_deg,m.frac_cataracting,
    m.frac_centrifuging,m.mean_speed_ms,m.n_particles,m.steps].every(Number.isFinite)
    || !Number.isInteger(m.n_particles) || m.n_particles < 1 || m.n_particles > 501
    || !Number.isInteger(m.steps) || m.steps < 1 || typeof m.regime !== 'string' || m.regime.length > 80
    || m.toe_deg < -180 || m.shoulder_deg > 180 || m.toe_deg >= m.shoulder_deg
    || m.frac_cataracting < 0 || m.frac_cataracting > 1 || m.frac_centrifuging < 0 || m.frac_centrifuging > 1) {
    throw new Error('Invalid model metrics');
  }
  return r;
}

export async function readLiveMilldem(url: string, token: string, plant: Plant, signal: AbortSignal) {
  const endpoint = new URL(url);
  const local = ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
  if ((endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && local))
    || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error('Invalid gateway URL');
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort(); else signal.addEventListener('abort', abort, {once:true});
  const timer = setTimeout(() => controller.abort(), 125000);
  try {
    const response = await fetch(url.replace(/\/$/,'') + '/api/models/milldem/sag', {
      headers: {Authorization: `Bearer ${token}`}, cache:'no-store', signal:controller.signal,
    });
    if (!response.ok) throw new Error(`Model gateway HTTP ${response.status}`);
    return validateLiveMilldem(await response.json(), plant);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
