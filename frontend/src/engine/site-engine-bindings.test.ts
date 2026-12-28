import { describe, expect, it } from 'vitest';
import reference from '../../../data/derived/plant.json';
import example from '../../../docs/contracts/examples/site-engine-result.json';
import type { Plant } from '../lib/contract.types';
import { validateSiteBindings, validateSiteResult } from './site-engine-bindings';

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
