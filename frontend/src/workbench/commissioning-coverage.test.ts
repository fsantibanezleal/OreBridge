import { describe, expect, it, vi } from 'vitest';
import { COVERAGE_MODELS, readGatewayCoverage, validateCoverage } from './commissioning-coverage';

function envelope() {
  return {schema:'orebridge.gateway-coverage/v1', scope:'declared_configuration_only', graph_revision:'r1',
    models:Object.fromEntries(COVERAGE_MODELS.map(id=>[id, {required_tags:['FL1.feed'], missing_tags:['FL1.feed'],
      incompatible_basis_tags:[], mixed_basis:false, configuration:'not_required', declared_inputs_complete:false}]))};
}

describe('declared gateway coverage', ()=>{
  it('rejects incompatible, contradictory and malformed evidence', ()=>{
    const valid=envelope();
    expect(validateCoverage(valid,'r1').flotation_rougher.missing_tags).toEqual(['FL1.feed']);
    expect(()=>validateCoverage(valid,'r2')).toThrow();
    const bad=envelope(); bad.models.flotation_rougher.declared_inputs_complete=true;
    expect(()=>validateCoverage(bad,'r1')).toThrow();
    bad.models.flotation_rougher.declared_inputs_complete=false;
    bad.models.flotation_rougher.missing_tags=['PRIVATE.node'];
    expect(()=>validateCoverage(bad,'r1')).toThrow();
    const missing=envelope(); delete (missing.models as Record<string,unknown>).bedblend_rom;
    expect(()=>validateCoverage(missing,'r1')).toThrow();
  });

  it('uses authenticated no-store reads and refuses insecure endpoints and failures', async()=>{
    const fetcher=vi.fn(async()=>new Response(JSON.stringify(envelope()), {status:200}));
    const signal=new AbortController().signal;
    await readGatewayCoverage('https://gateway.example/','secret','r1',signal,fetcher);
    expect(fetcher).toHaveBeenCalledWith('https://gateway.example/api/commissioning/coverage',
      expect.objectContaining({headers:{Authorization:'Bearer secret'},cache:'no-store'}));
    await expect(readGatewayCoverage('http://remote.example','secret','r1',signal,fetcher)).rejects.toThrow();
    await expect(readGatewayCoverage('https://gateway.example','secret','r1',signal,
      vi.fn(async()=>new Response('',{status:401})))).rejects.toThrow('401');
  });
});
