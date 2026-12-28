import pins from '../../../data/sources/live-engine-pins.json';
import type { paths } from '../lib/contract.gen';
import type { Plant } from '../lib/contract.types';

export type LiveBedblend = paths['/api/models/bedblend/rom']['get']['responses'][200]['content']['application/json'];

export function validateLiveBedblend(value: unknown, plant: Plant): LiveBedblend {
  if (!value || typeof value !== 'object') throw new Error('Invalid comparison');
  const r = value as LiveBedblend;
  const end = Date.parse(r.evaluated_at);
  if (r.schema !== 'orebridge.live-bedblend/v1' || r.source !== 'site-opc-ua' || r.asset_id !== 'ROM'
    || r.graph_revision !== plant.revision || r.interpretation !== 'observed_window_comparison'
    || !Number.isFinite(end) || end > Date.now()+2000 || Date.now()-end > 15000
    || !Number.isFinite(r.parcel_tonnes) || r.parcel_tonnes <= 0 || r.parcel_tonnes > 1e6
    || r.engine?.id !== 'bedblend' || r.engine.version !== '0.7.3' || r.engine.source_sha256 !== pins.bedblend.module_sha256
    || !Array.isArray(r.histories) || r.histories.length !== 2 || !Array.isArray(r.stats) || r.stats.length !== 2) {
    throw new Error('Comparison contract mismatch');
  }
  const spans: [number,number][] = [];
  const variance = r.histories.map((h, i) => {
    const start = Date.parse(h.start);
    if (h.schema !== 'orebridge.history/v1' || h.source !== 'site-opc-ua'
      || h.tag_id !== ['ROM.stack_grade','ROM.reclaim_grade'][i] || h.asset_id !== 'ROM'
      || h.unit !== '%' || h.freshness_basis !== 'source' || h.truncated !== false
      || Date.parse(h.end) !== end || Math.abs(start-(end-3600000)) > 1 || !Number.isFinite(start)
      || !Array.isArray(h.samples) || h.samples.length < 8 || h.samples.length > 120) throw new Error('Invalid history');
    const times = h.samples.map(s => {
      const t = Date.parse(s.time);
      if (s.quality !== 'good' || !Number.isFinite(s.value) || s.value < 0 || s.value > 100
        || !Number.isFinite(t) || t < start || t > end) throw new Error('Invalid parcel');
      return t;
    });
    if (times.some((t,j) => j > 0 && t <= times[j-1]) || times.at(-1)!-times[0] < 300000
      || end-times.at(-1)! > 900000) throw new Error('Incomparable parcels');
    spans.push([times[0],times.at(-1)!]);
    const mean = h.samples.reduce((sum,s) => sum+s.value,0)/h.samples.length;
    const v = h.samples.reduce((sum,s) => sum+(s.value-mean)**2,0)/h.samples.length;
    const close = (a:number,b:number) => Number.isFinite(a) && Math.abs(a-b) <= 1e-9*Math.max(1,Math.abs(b));
    if (r.stats[i]?.count !== h.samples.length || !close(r.stats[i]?.mean_percent,mean)
      || !close(r.stats[i]?.variance_percent2,v)) throw new Error('Invalid statistics');
    return v;
  });
  const close = (a:number,b:number) => Number.isFinite(a) && Math.abs(a-b) <= 1e-9*Math.max(1,Math.abs(b));
  if (Math.min(spans[0][1],spans[1][1])-Math.max(spans[0][0],spans[1][0]) < 300000
    || variance[0] <= 0 || !close(r.variance_ratio,variance[1]/variance[0])
    || (variance[1] === 0 ? r.mixing_effect !== null : r.mixing_effect === null || !close(r.mixing_effect,Math.sqrt(variance[0]/variance[1]))))
    throw new Error('Invalid comparison');
  return r;
}

export async function readLiveBedblend(url: string, token: string, plant: Plant, signal: AbortSignal) {
  const endpoint = new URL(url);
  const local = ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
  if ((endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && local))
    || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error('Invalid gateway URL');
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort(); else signal.addEventListener('abort', abort, {once:true});
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url.replace(/\/$/,'')+'/api/models/bedblend/rom', {
      headers:{Authorization:`Bearer ${token}`}, cache:'no-store', signal:controller.signal,
    });
    if (!response.ok) throw new Error(`Comparison gateway HTTP ${response.status}`);
    return validateLiveBedblend(await response.json(), plant);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
