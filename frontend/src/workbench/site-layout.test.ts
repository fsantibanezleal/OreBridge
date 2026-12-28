import { describe, expect, it } from 'vitest';
import plant from '../../../data/derived/plant.json';
import type { Plant } from '../lib/contract.types';
import { applySiteLayout, GatewayConnectionAttempts, readGatewayLayout, validateSiteLayout, type SiteLayout } from './gateway';

const graph = plant as Plant;
function layout(): SiteLayout {
  return {schema:'orebridge.site-layout/v1', graph_id:graph.id, graph_revision:graph.revision,
    site_label:'Commissioning test', provenance:'operator_supplied_unverified',
    assets:graph.assets.map(a=>({id:a.id, position:[...a.position], size:[...a.size]}))};
}

describe('site geometry', () => {
  it('adversarial: ignores a late layout response after cancellation and preserves the newer attempt', async () => {
    const attempts = new GatewayConnectionAttempts();
    const first = attempts.begin();
    let respond!: (response: Response) => void;
    let requestSignal: AbortSignal | null | undefined;
    const fetcher: typeof fetch = async (_url, options) => {
      requestSignal = options?.signal;
      return new Promise<Response>(resolve => { respond = resolve; });
    };
    const pending = readGatewayLayout({url:'https://gateway.example',token:'token',signal:first,fetcher},graph);
    const second = attempts.begin();
    expect(first.aborted).toBe(true);
    expect(requestSignal?.aborted).toBe(true);
    // A transport may still deliver a response after its signal is aborted.
    respond(new Response(JSON.stringify(layout()), {status:200}));
    await pending;
    expect(attempts.isCurrent(first)).toBe(false);
    attempts.finish(first);
    expect(attempts.isCurrent(second)).toBe(true);
    attempts.cancel();
    expect(second.aborted).toBe(true);
    expect(attempts.isCurrent(second)).toBe(false);
  });

  it('retires a completed connection attempt without cancelling its result', () => {
    const attempts = new GatewayConnectionAttempts();
    const signal = attempts.begin();
    expect(attempts.isCurrent(signal)).toBe(true);
    attempts.finish(signal);
    expect(attempts.isCurrent(signal)).toBe(false);
    attempts.cancel();
    expect(signal.aborted).toBe(false);
  });

  it('applies geometry by identity without changing reference topology or rates', () => {
    const doc=layout();
    doc.assets.reverse();
    doc.assets[0].position=[100,20,30];
    const result=applySiteLayout(graph,doc);
    expect(result.assets.find(a=>a.id===doc.assets[0].id)?.position).toEqual([100,20,30]);
    expect(result.streams).toBe(graph.streams);
    expect(result.provenance).toBe('authored_synthetic');
    expect(graph.assets.find(a=>a.id===doc.assets[0].id)?.position).not.toEqual([100,20,30]);
  });
  it('rejects mismatched, incomplete and invalid geometry', () => {
    const revision=layout(); revision.graph_revision='other';
    const duplicate=layout(); duplicate.assets[0]=duplicate.assets[1];
    const invalid=layout(); invalid.assets[0].size=[1,0,1];
    const missing=layout(); missing.assets.pop();
    for(const doc of [revision,duplicate,invalid,missing]) expect(()=>validateSiteLayout(doc,graph)).toThrow();
  });
  it('only treats an unconfigured gateway as reference geometry', async () => {
    const fetcher=(status:number,payload:unknown)=>async()=>new Response(JSON.stringify(payload),{status});
    const request={url:'https://gateway.example',token:'token'};
    expect(await readGatewayLayout({...request,fetcher:fetcher(404,{detail:'site_layout_not_configured'})},graph)).toBeNull();
    await expect(readGatewayLayout({...request,fetcher:fetcher(404,{})},graph)).rejects.toThrow();
    await expect(readGatewayLayout({...request,fetcher:fetcher(503,{})},graph)).rejects.toThrow();
    await expect(readGatewayLayout({...request,fetcher:fetcher(200,{})},graph)).rejects.toThrow();
    expect((await readGatewayLayout({...request,fetcher:fetcher(200,layout())},graph))?.site_label).toBe('Commissioning test');
  });
});
