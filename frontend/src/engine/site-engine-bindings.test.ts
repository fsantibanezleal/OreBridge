import { describe, expect, it } from 'vitest';
import reference from '../../../data/derived/plant.json';
import example from '../../../docs/contracts/examples/site-engine-result.json';
import type { Plant } from '../lib/contract.types';
import { siteSnapshotSequence, validateSiteBindings, validateSiteResult } from './site-engine-bindings';
import type { Observation } from '../lib/contract.types';

function fixture() {
  const asset = reference.assets.find(a => a.id === 'SAG')!;
  const plant = {...reference,id:'operator-test',revision:'test-1',provenance:'operator_supplied_unverified',
    assets:[{...asset,id:'MILL_A'}],streams:[],tags:[
      {tag_id:'MILL_A.speed',asset_id:'MILL_A',unit:'rpm',minimum:0,label:{en:'Speed',es:'Velocidad'}},
      {tag_id:'MILL_A.fill',asset_id:'MILL_A',unit:'%',minimum:0,label:{en:'Fill',es:'Llenado'}},
    ]} as Plant;
  const response = structuredClone(example);
  const now = new Date().toISOString();
  response.result.evaluated_at = now; response.result.completed_at = now;
  for (const row of [...response.evidence,...response.result.observations]) {
    row.source_time = now; row.server_time = now; row.receipt_time = now;
  }
  return {plant,response,binding:response.binding as import('./site-engine-bindings').SiteBinding};
}

it('selects only a complete, fresh batch for the requested site asset', () => {
  const {plant,response,binding}=fixture();
  const rows=response.evidence as Observation[];
  const now=Date.now();
  expect(siteSnapshotSequence(binding,rows,plant,now)).toBe(rows[0].sequence);
  expect(()=>siteSnapshotSequence(binding,rows.slice(1),plant,now)).toThrow();
  expect(()=>siteSnapshotSequence(binding,[...rows,rows[0]],plant,now)).toThrow();
  expect(()=>siteSnapshotSequence(binding,rows.map((r,i)=>i? r:{...r,sequence:r.sequence+1}),plant,now)).toThrow();
  expect(()=>siteSnapshotSequence(binding,rows,plant,now+16000)).toThrow();
  expect(siteSnapshotSequence({...binding,model:'bedblend'},null,plant,now)).toBeNull();
});

describe('operator engine bindings', () => {
  it('adversarial: refuses mismatched site evidence', () => {
    const {plant,response,binding} = fixture();
    const list = {schema:'orebridge.site-engine-bindings/v1',graph_revision:plant.revision,bindings:[binding]};
    expect(validateSiteBindings(list,plant).bindings).toEqual([binding]);
    const admitted = validateSiteResult(response,binding,plant);
    expect(admitted.evidence).toEqual(response.evidence);
    expect('observations' in admitted.result && admitted.result.observations[0].asset_id).toBe('MILL_A');
    for (const bad of [
      {...response,graph_revision:'old'},
      {...response,binding:{...binding,asset_id:'OTHER'}},
      {...response,evidence:[response.evidence[0],response.evidence[0]]},
      {...response,evidence:[{...response.evidence[0],quality:'bad'},response.evidence[1]]},
      {...response,evidence:[{...response.evidence[0],unit:'t/h'},response.evidence[1]]},
      {...response,result:{...response.result,observations:[...response.result.observations].reverse()}},
    ]) expect(() => validateSiteResult(bad,binding,plant)).toThrow();
    for (const bad of [{...list,graph_revision:'old'}, {...list,bindings:[binding,binding]},
      {...list,bindings:[{...binding,tags:{speed:'MILL_A.fill',fill:'MILL_A.speed'}}]}])
      expect(() => validateSiteBindings(bad,plant)).toThrow();
  });
});

it('adversarial: isolates multiple assets using the same engine',()=>{
  const {plant,binding}=fixture(), asset=plant.assets[0], tags=plant.tags;
  const second={...binding,asset_id:'MILL_B',tags:{speed:'MILL_B.speed',fill:'MILL_B.fill'}};
  const site={...plant,assets:[asset,{...asset,id:'MILL_B'}],
    tags:[...tags,...tags.map(t=>({...t,asset_id:'MILL_B',tag_id:t.tag_id.replace('MILL_A','MILL_B')}))]};
  const list={schema:'orebridge.site-engine-bindings/v2',graph_revision:site.revision,bindings:[binding,second]};
  expect(validateSiteBindings(list,site).bindings).toHaveLength(2);
  expect(()=>validateSiteBindings({...list,schema:'orebridge.site-engine-bindings/v1'},site)).toThrow();
  expect(()=>validateSiteBindings({...list,bindings:[binding,{...second,tags:binding.tags}]},site)).toThrow();
  expect(()=>validateSiteBindings({...list,bindings:[binding,binding]},site)).toThrow();
});
