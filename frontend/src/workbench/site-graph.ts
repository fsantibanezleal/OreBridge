import type { Plant } from '../lib/contract.types';
import { gatewayEndpoint, GATEWAY_REQUEST_TIMEOUT_MS } from './gateway';

const stages = new Set(['extraction', 'stockpiling', 'crushing', 'grinding', 'flotation',
  'leaching', 'refining', 'thickening', 'tailings', 'utilities']);
const kinds = new Set(['bin','cathode','conveyor','crusher','cyclone','electrowin','filter','flotation',
  'heap','mill','motor','pit','pond','pump','screen','sensor','shovel','stockpile','substation','sx',
  'tailings','thickener','truck','warehouse','tank','leach','other']);
const id = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const tagId = /^[A-Za-z][A-Za-z0-9_-]{0,63}\.[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const units = new Set(['t/h', 'kg/s', 'm3/h', 'L/s', 'kW', 'MW', 'rpm', '%', 'fraction',
  'm', 'mm', 'degC', 'g/L', 'mg/L', 't', 'kg', 's', 'h', 'A', 'kA', 'V', 'kPa', 'bar', 't/m3', 'kg/m3', 'pH']);
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (x: unknown) => typeof x === 'string' && x.trim().length > 0 && x.length <= 4096;
const bilingual = (x: unknown) => object(x) && text(x.en) && text(x.es);
const number = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const nullableRate = (x: unknown) => x === null || (number(x) && x >= 0);

/** Validate identity and topology before replacing the reference graph. */
export function validateSiteGraph(value: unknown, reference: Plant): Plant {
  const fail = (): never => { throw new Error('Invalid operator site graph'); };
  if (!object(value) || value.schema !== 'orebridge.plant/v1' || value.provenance !== 'operator_supplied_unverified'
    || value.coordinate_unit !== 'm' || !text(value.id) || (value.id as string).length > 120 || value.id === reference.id
    || !text(value.revision) || (value.revision as string).length > 128 || value.revision === reference.revision
    || !Array.isArray(value.assets) || !value.assets.length || value.assets.length > 2000
    || !Array.isArray(value.streams) || value.streams.length > 8000
    || !Array.isArray(value.tags) || value.tags.length > 2000) return fail();
  const assets = new Set<string>(), streams = new Set<string>(), tags = new Set<string>();
  for (const a of value.assets) {
    if (!object(a) || typeof a.id !== 'string' || !id.test(a.id) || assets.has(a.id)
      || !bilingual(a.name) || !bilingual(a.description) || typeof a.stage !== 'string'
      || !stages.has(a.stage) || typeof a.kind !== 'string' || !kinds.has(a.kind)) return fail();
    for (const key of ['position', 'size']) {
      const v = a[key];
      if (!Array.isArray(v) || v.length !== 3 || v.some(n => !number(n) || Math.abs(n) > 1e6 || (key === 'size' && n <= 0))) return fail();
    }
    const known = reference.assets.find(item => item.id === a.id);
    if (known && (known.kind !== a.kind || known.stage !== a.stage)) return fail();
    assets.add(a.id);
  }
  for (const s of value.streams) {
    if (!object(s) || typeof s.id !== 'string' || !id.test(s.id) || streams.has(s.id)
      || typeof s.source !== 'string' || !assets.has(s.source) || typeof s.target !== 'string' || !assets.has(s.target)
      || !text(s.material) || typeof s.unit !== 'string' || !units.has(s.unit)
      || !nullableRate(s.nominal) || !nullableRate(s.delay_s) || !nullableRate(s.water_m3_h)) return fail();
    streams.add(s.id);
  }
  for (const t of value.tags) {
    if (!object(t) || typeof t.tag_id !== 'string' || !tagId.test(t.tag_id) || tags.has(t.tag_id)
      || typeof t.asset_id !== 'string' || !assets.has(t.asset_id) || !t.tag_id.startsWith(t.asset_id + '.')
      || !bilingual(t.label) || typeof t.unit !== 'string' || !units.has(t.unit) || !number(t.minimum)
      || (t.maximum !== undefined && (!number(t.maximum) || t.maximum < t.minimum))) return fail();
    const known = reference.tags.find(item => item.tag_id === t.tag_id);
    if (known && (known.asset_id !== t.asset_id || known.unit !== t.unit || known.minimum !== t.minimum || known.maximum !== t.maximum)) return fail();
    tags.add(t.tag_id);
  }
  const usedTags = new Set<string>();
  for (const s of value.streams) {
    if (s.observation_tag !== undefined) {
      const tag = value.tags.find(t => object(t) && t.tag_id === s.observation_tag);
      if (!object(tag) || typeof s.observation_tag !== 'string' || usedTags.has(s.observation_tag)
        || ![s.source, s.target].includes(tag.asset_id) || tag.unit !== s.unit) return fail();
      usedTags.add(s.observation_tag);
    }
  }
  return value as unknown as Plant;
}

export async function readGatewaySiteGraph(
  request: { url: string; token: string; signal?: AbortSignal; fetcher?: typeof fetch }, reference: Plant,
): Promise<Plant | null> {
  gatewayEndpoint(request.url);
  const controller = new AbortController();
  const abort = () => controller.abort(request.signal?.reason);
  if (request.signal?.aborted) abort();
  else request.signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), GATEWAY_REQUEST_TIMEOUT_MS);
  try {
    const response = await (request.fetcher ?? fetch)(`${request.url.replace(/\/$/, '')}/api/site-graph`, {
      headers: { Authorization: `Bearer ${request.token}` }, signal: controller.signal, cache: 'no-store',
    });
    if (response.status === 404) {
      const detail = (await response.json() as { detail?: string }).detail;
      // Older gateways have no site-graph route. The subsequent layout and
      // observation contracts still have to validate against the reference.
      if (detail === 'site_graph_not_configured' || detail === 'Not Found') return null;
    }
    if (!response.ok) throw new Error(`Gateway HTTP ${response.status}`);
    return validateSiteGraph(await response.json(), reference);
  } finally {
    clearTimeout(timeout);
    request.signal?.removeEventListener('abort', abort);
  }
}
