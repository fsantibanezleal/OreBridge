import { describe, expect, it } from 'vitest';
import reference from '../../../data/derived/plant.json';
import example from '../../../docs/contracts/examples/site-engine-result.json';
import type { Plant, Observation } from '../lib/contract.types';
import { validateSiteResult, isActiveSiteRequest, type SiteBinding, type SiteExecution } from './site-engine-bindings';
import { siteBindingsInScope } from '../workbench/site-engine-scope';
import { siteResultFacts, siteResultState } from './site-engine-presentation';

function fixture() {
  const asset=reference.assets.find(a=>a.id==='SAG')!;
  const plant={...reference,id:'operator-test',revision:'test-1',provenance:'operator_supplied_unverified',
    assets:[{...asset,id:'MILL_A'}],streams:[],tags:[
      {tag_id:'MILL_A.speed',asset_id:'MILL_A',unit:'rpm',minimum:0,label:{en:'Speed',es:'Velocidad'}},
      {tag_id:'MILL_A.fill',asset_id:'MILL_A',unit:'%',minimum:0,label:{en:'Fill',es:'Llenado'}},
    ]} as Plant;
  const response=structuredClone(example), now=Date.now(), stamp=new Date(now).toISOString();
  response.result.evaluated_at=stamp; response.result.completed_at=stamp;
  for(const row of [...response.evidence,...response.result.observations])
    row.source_time=row.server_time=row.receipt_time=stamp;
  const result=validateSiteResult(response,response.binding as SiteBinding,plant);
  return {plant,result,live:response.evidence as Observation[],now};
}

describe('site engine presentation',()=>{
  it('adversarial: distinguishes configured, exact, changed and missing input evidence',()=>{
    const {plant,result,live,now}=fixture();
    expect(siteResultState(undefined,live,plant,now)).toBe('configured');
    expect(siteResultState(result,live,plant,now)).toBe('current');
    expect(siteResultState(result,live.map((r,i)=>i? r:{...r,sequence:r.sequence+1}),plant,now)).toBe('earlier');
    expect(siteResultState(result,null,plant,now)).toBe('unavailable');
    expect(siteResultState(result,live,plant,now+16000)).toBe('unavailable');
    expect(siteResultState({...result,model:'bedblend'} as SiteExecution,null,plant,now)).toBe('window');
  });
  it('retains model units, timestamp and source identity in summaries',()=>{
    const {result}=fixture(), facts=siteResultFacts(result);
    expect(facts.engine).toBe('milldem');
    expect(facts.sha).toMatch(/^[0-9a-f]{64}$/);
    expect(facts.metrics.map(m=>m.unit)).toEqual(['kW','°','°']);
    expect(Number.isFinite(Date.parse(facts.time))).toBe(true);
  });
});

describe('site engine session and scope',()=>{
  it('adversarial: excludes bindings from unrelated areas',()=>{
    const {plant}=fixture(), truck=reference.assets.find(a=>a.id==='TRK')!;
    const site={...plant,assets:[...plant.assets,{...truck,id:'TRUCK_B'}]};
    const bindings:SiteBinding[]=[{model:'milldem',asset_id:'MILL_A',tags:{}},
      {model:'minehaul',asset_id:'TRUCK_B',tags:{}}];
    expect(siteBindingsInScope(site,'grinding',bindings).map(b=>b.asset_id)).toEqual(['MILL_A']);
    expect(siteBindingsInScope(site,'mine-extraction',bindings).map(b=>b.asset_id)).toEqual(['TRUCK_B']);
    expect(siteBindingsInScope(site,'global',[])).toEqual([]);
  });
  it('adversarial: rejects responses after disconnect or cancellation',()=>{
    const controller=new AbortController();
    expect(isActiveSiteRequest(4,4,controller.signal)).toBe(true);
    expect(isActiveSiteRequest(4,5,controller.signal)).toBe(false);
    controller.abort();
    expect(isActiveSiteRequest(4,4,controller.signal)).toBe(false);
  });
});
