import type { LiveHuber, LiveReconciliation, Observation, Plant } from '../lib/contract.types';
import { liveValue } from '../workbench/model';
import { validateLiveMilldem, type LiveMilldem } from './live-milldem';
import { validateLiveMinehaul, type LiveMinehaul } from './live-minehaul';
import { validateLiveBedblend, type LiveBedblend } from './live-bedblend';
import { admitGatewayHuber, admitGatewayWls } from './gateway-wls';

export const SITE_MODELS = {
  flotation_rougher: { canonical:'FL1', roles:{feed:'t/h', concentrate:'t/h', tailings:'t/h'} },
  flotation_cleaner: { canonical:'FL2', roles:{feed:'t/h', concentrate:'t/h', tailings:'t/h'} },
  milldem: { canonical:'SAG', roles:{speed:'rpm', fill:'%'} },
  minehaul: { canonical:'TRK', roles:{payload:'t', cycle:'s'} },
  bedblend: { canonical:'ROM', roles:{stack_grade:'%', reclaim_grade:'%'} },
} as const;
export type SiteModel = keyof typeof SITE_MODELS;
export interface SiteBinding { model: SiteModel; asset_id: string; tags: Record<string,string> }
export interface SiteBindings { schema:'orebridge.site-engine-bindings/v1'|'orebridge.site-engine-bindings/v2'; graph_revision:string; bindings:SiteBinding[] }
type SiteResult = { schema:string; graph_revision:string; binding:SiteBinding; evidence:unknown[]; result:unknown };

const object = (v: unknown): v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const stable = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) =>
  object(x) ? Object.fromEntries(Object.entries(x).sort(([a],[b]) => a.localeCompare(b))) : x);

export function validateSiteBindings(value: unknown, plant: Plant): SiteBindings {
  if (!object(value) || !['orebridge.site-engine-bindings/v1','orebridge.site-engine-bindings/v2'].includes(String(value.schema)) || value.graph_revision !== plant.revision
    || plant.provenance !== 'operator_supplied_unverified' || !Array.isArray(value.bindings) || value.bindings.length > (value.schema === 'orebridge.site-engine-bindings/v1' ? 5 : 1024))
    throw new Error('Invalid site bindings');
  const models = new Set<string>(), assets = new Set<string>(), tags = new Set<string>();
  const assetIndex=new Map(plant.assets.map(a=>[a.id,a])), tagIndex=new Map(plant.tags.map(t=>[t.tag_id,t]));
  for (const b of value.bindings) {
    if (!object(b) || typeof b.model !== 'string' || !Object.hasOwn(SITE_MODELS,b.model) || typeof b.asset_id !== 'string'
      || !object(b.tags) || (value.schema==='orebridge.site-engine-bindings/v1' && models.has(b.model)) || assets.has(b.asset_id)) throw new Error('Invalid site binding');
    const spec = SITE_MODELS[b.model as SiteModel], asset = assetIndex.get(b.asset_id);
    const expected = b.model.startsWith('flotation') ? ['flotation','flotation'] :
      b.model === 'milldem' ? ['mill','grinding'] : b.model === 'minehaul' ? ['truck','extraction'] : ['stockpile','stockpiling'];
    if (!asset || asset.kind !== expected[0] || asset.stage !== expected[1] ||
      Object.keys(b.tags).length !== Object.keys(spec.roles).length) throw new Error('Invalid site asset');
    for (const [role, unit] of Object.entries(spec.roles)) {
      const id = b.tags[role], tag = typeof id === 'string' ? tagIndex.get(id) : undefined;
      if (typeof id !== 'string' || tags.has(id) || !tag || tag.asset_id !== asset.id || tag.unit !== unit)
        throw new Error('Invalid site tag');
      tags.add(id);
    }
    models.add(b.model); assets.add(b.asset_id);
  }
  return value as unknown as SiteBindings;
}

/** Verify original site evidence before constructing a temporary canonical engine view. */
export function validateSiteResult(value: unknown, binding: SiteBinding, plant: Plant):
  { model:SiteModel; result:LiveMilldem|LiveMinehaul|LiveBedblend|{analysis:LiveReconciliation;huber:LiveHuber}; evidence:unknown[] } {
  if (!object(value) || value.schema !== 'orebridge.site-engine-result/v1' || value.graph_revision !== plant.revision
    || stable(value.binding) !== stable(binding) || !Array.isArray(value.evidence) || !object(value.result))
    throw new Error('Invalid site result');
  validateSiteBindings({schema:'orebridge.site-engine-bindings/v1',graph_revision:plant.revision,bindings:[binding]},plant);
  const evidence = value.evidence;
  const spec = SITE_MODELS[binding.model], roles = Object.keys(spec.roles);
  if (value.evidence.length !== roles.length) throw new Error('Invalid site evidence');
  const projected = roles.map(role => {
    const matches = evidence.filter(e => object(e) && e.tag_id === binding.tags[role]);
    if (matches.length !== 1 || !object(matches[0]) || matches[0].asset_id !== binding.asset_id)
      throw new Error('Invalid site evidence');
    return {...matches[0], asset_id:spec.canonical, tag_id:spec.canonical+'.'+role};
  });
  const asset = plant.assets.find(a => a.id === binding.asset_id)!;
  const projectedPlant: Plant = {...plant, assets:[{...asset,id:spec.canonical}], tags:roles.map(role => {
    const tag = plant.tags.find(t => t.tag_id === binding.tags[role])!;
    return {...tag,asset_id:spec.canonical,tag_id:spec.canonical+'.'+role};
  }), streams:[]};
  if (binding.model === 'bedblend') {
    if (stable(value.result.histories) !== stable(projected)) throw new Error('History projection mismatch');
    return {model:binding.model,result:validateLiveBedblend(value.result,projectedPlant),evidence:value.evidence};
  }
  const originals = value.evidence as Observation[];
  const at = typeof value.result.evaluated_at === 'string' ? Date.parse(value.result.evaluated_at) : Date.now();
  if (originals.some(o => liveValue(o,at,plant) === null)) throw new Error('Invalid site observation');
  if (binding.model === 'flotation_rougher' || binding.model === 'flotation_cleaner') {
    const canonical = spec.canonical as 'FL1'|'FL2', now = Date.now();
    const analysis = admitGatewayWls(value.result.analysis,projected as Observation[],projectedPlant,now,canonical);
    const huber = admitGatewayHuber(value.result.huber,[10,2,10],projected as Observation[],projectedPlant,now,canonical);
    if (analysis?.state !== 'available' || huber?.state !== 'available') throw new Error('Invalid flotation result');
    return {model:binding.model,result:{analysis,huber},evidence:originals};
  }
  if (stable(value.result.observations) !== stable(projected)) throw new Error('Observation projection mismatch');
  if (binding.model === 'milldem') {
    const result = validateLiveMilldem(value.result,projectedPlant);
    return {model:binding.model,result:{...result,observations:originals},evidence:originals};
  }
  const result = validateLiveMinehaul(value.result,projectedPlant);
  return {model:binding.model,result:{...result,observations:originals},evidence:originals};
}

function checkEndpoint(url:string) {
  const endpoint = new URL(url), local = ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
  if ((endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && local))
    || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error('Invalid gateway URL');
}

export async function readSiteBindings(url:string, token:string, plant:Plant, signal:AbortSignal) {
  checkEndpoint(url);
  const controller = new AbortController(), abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort(); else signal.addEventListener('abort',abort,{once:true});
  const timer = setTimeout(() => controller.abort(),10000);
  try {
    const response = await fetch(url.replace(/\/$/,'')+'/api/site-engine-bindings',
      {headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});
    if (response.status === 404) return [];
    if (!response.ok) throw new Error('Site engine bindings unavailable');
    return validateSiteBindings(await response.json(),plant).bindings;
  } finally { clearTimeout(timer); signal.removeEventListener('abort',abort); }
}

/** Select the exact admitted batch shown in the workbench, without guessing from a new read. */
export function siteSnapshotSequence(binding:SiteBinding, live:Observation[]|null, plant:Plant, now:number):number|null {
  if (binding.model === 'bedblend') return null;
  const rows = Object.values(binding.tags).map(id => live?.filter(r => r.tag_id === id) ?? []);
  if (rows.some(matches => matches.length !== 1 || matches[0].asset_id !== binding.asset_id
      || liveValue(matches[0],now,plant) === null)) throw new Error('Site snapshot unavailable');
  const sequences = new Set(rows.map(matches => matches[0].sequence));
  const sequence = rows[0]?.[0]?.sequence;
  if (sequences.size !== 1 || !Number.isSafeInteger(sequence) || sequence < 0) throw new Error('Site snapshot unavailable');
  return sequence;
}

export async function readSiteEngine(url:string, token:string, plant:Plant, binding:SiteBinding, signal:AbortSignal, sequence:number|null) {
  checkEndpoint(url);
  if (binding.model !== 'bedblend' && (sequence === null || !Number.isSafeInteger(sequence) || sequence < 0))
    throw new Error('Site snapshot unavailable');
  const controller = new AbortController(), abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort(); else signal.addEventListener('abort',abort,{once:true});
  const timer = setTimeout(() => controller.abort(),125000);
  try {
    const query = new URLSearchParams({asset_id:binding.asset_id});
    if (sequence !== null) query.set('sequence',String(sequence));
    const response = await fetch(url.replace(/\/$/,'')+'/api/models/site/'+binding.model+'?'+query,
      {headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});
    if (!response.ok) throw new Error('Site model HTTP '+response.status);
    const result = validateSiteResult(await response.json() as SiteResult,binding,plant);
    if (sequence !== null && result.evidence.some(row => !object(row) || row.sequence !== sequence))
      throw new Error('Site snapshot mismatch');
    return result;
  } finally { clearTimeout(timer); signal.removeEventListener('abort',abort); }
}

export type SiteExecution = Awaited<ReturnType<typeof readSiteEngine>>;

/** Reject a response from a disconnected or superseded gateway session. */
export function isActiveSiteRequest(started:number,current:number,signal:AbortSignal):boolean {
  return started===current && !signal.aborted;
}
