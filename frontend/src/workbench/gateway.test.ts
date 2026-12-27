import { describe, expect, it } from 'vitest';
import { gatewayErrorCode, gatewayErrorLabel, gatewayConnectionLabel, gatewayConnectionTransition, historyWindowFromReceipt, readGatewayAlarms, readGatewayHistory, readGatewayObservations, readGatewaySnapshot, snapshotConnectionEvent } from './gateway';
import type { Observation } from '../lib/contract.types';

const record = {
  tag_id: 'ROM.feed',
  asset_id: 'ROM',
  unit: 't/h',
  value: 720,
  quality: 'good',
  sequence: 1,
  source_time: '2026-12-15T00:00:00Z',
  server_time: '2026-12-15T00:00:01Z',
  receipt_time: '2026-12-15T00:00:01Z',
  freshness_basis: 'server',
};

function response(payload: unknown): Response {
  return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
}

it('rejects alarm events outside the graph and preserves unknown initial coverage', async () => {
  const payload = {schema:'orebridge.alarms/v1',source:'site-opc-ua',graph_revision:'rev-1',state:'observing',
    since:new Date().toISOString(),incomplete:true,refresh:'pending',events:[{id:'a'.repeat(64),asset_id:'SAG',time:new Date().toISOString(),
      active:true,severity:800,quality:'good',message:'High load'}]};
  const request = {url:'https://gateway.example',token:'test-token',graphRevision:'rev-1',assetIds:new Set(['SAG'])};
  await expect(readGatewayAlarms({...request,fetcher:async()=>response(payload)})).resolves.toEqual(payload);
  for (const invalid of [{...payload,incomplete:false}, {...payload,graph_revision:'old'},
    {...payload,events:[{...payload.events[0],asset_id:'unknown'}]},
    {...payload,events:[{...payload.events[0],severity:1001}]}]) {
    await expect(readGatewayAlarms({...request,fetcher:async()=>response(invalid)})).rejects.toThrow();
  }
  await expect(readGatewayAlarms({...request,fetcher:async()=>response({...payload,refresh:'complete',incomplete:false})})).resolves.toBeTruthy();
});

it('uses gateway time for history when the browser clock is ahead', () => {
  const receipt = '2026-12-15T00:00:00Z';
  const now = Date.parse(receipt) + 1500;
  const {start, end} = historyWindowFromReceipt(receipt, now);
  expect(end.toISOString()).toBe('2026-12-15T00:00:00.000Z');
  expect(end.getTime() - start.getTime()).toBe(3600000);
  for (const invalid of ['2026-12-15T00:00:00', 'invalid', '2026-12-15T00:01:00Z', '2026-12-14T23:59:00Z']) {
    expect(() => historyWindowFromReceipt(invalid, now)).toThrow();
  }
});

it('adversarial: binds historian samples to the requested graph, tag, unit, bounds and time window', async () => {
  const start = new Date('2026-12-15T00:00:00Z');
  const end = new Date('2026-12-15T01:00:00Z');
  const payload = { schema: 'orebridge.history/v1', source: 'site-opc-ua', graph_revision: 'rev-1',
    tag_id: 'ROM.feed', asset_id: 'ROM', unit: 't/h', freshness_basis: 'source',
    start: start.toISOString(), end: end.toISOString(), truncated: false,
    samples: [{ time: start.toISOString(), value: 720, quality: 'good' },
      { time: '2026-12-15T00:10:00Z', value: null, quality: 'bad' }] };
  const request = { url: 'https://gateway.example', token: 'test-token', graphRevision: 'rev-1',
    tagId: 'ROM.feed', assetId: 'ROM', unit: 't/h', minimum: 0, maximum: 800, freshnessBasis: 'source' as const, start, end };
  let target = '';
  await expect(readGatewayHistory({ ...request, fetcher: async input => {target = String(input); return response(payload);} })).resolves.toEqual(payload);
  const serverTimed = {...payload, freshness_basis:'server'};
  await expect(readGatewayHistory({...request, freshnessBasis:'server', fetcher:async()=>response(serverTimed)})).resolves.toEqual(serverTimed);
  expect(new URL(target).pathname).toBe('/api/history/ROM.feed');
  expect(new URL(target).searchParams.get('limit')).toBe('500');
  for (const invalid of [{ ...payload, unit: 'kW' }, { ...payload, graph_revision: 'old' },
    { ...payload, freshness_basis: 'server' }, { ...payload, freshness_basis: undefined },
    { ...payload, samples: [...payload.samples].reverse() },
    { ...payload, samples: [{ time: start.toISOString(), quality: 'bad', value: 0 }] },
    { ...payload, samples: [{ time: start.toISOString(), quality: 'good', value: 801 }] },
    { ...payload, samples: [{ time: start.toISOString(), quality: 'good', value: -1 }] }]) {
    await expect(readGatewayHistory({ ...request, fetcher: async () => response(invalid) })).rejects.toThrow();
  }
  await expect(readGatewayHistory({ ...request, url: 'http://gateway.example' })).rejects.toThrow();
  await expect(readGatewayHistory({ ...request, maximum: -1 })).rejects.toThrow();
  const signed = { ...payload, samples: [{ time: start.toISOString(), quality: 'good', value: -2 }] };
  await expect(readGatewayHistory({ ...request, minimum: -10, maximum: 10, fetcher: async () => response(signed) })).resolves.toEqual(signed);
});

describe('read-only gateway snapshot contract', () => {
  it('requests solver work only when analysis is explicitly enabled', async () => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async input => {
      urls.push(String(input));
      return response({ schema: 'orebridge.observations/v1', source: 'site-opc-ua', graph_revision: 'rev-1', records: [record] });
    };
    const request = { url: 'https://gateway.example', token: 'test-token', graphRevision: 'rev-1', fetcher };
    await readGatewaySnapshot({ ...request, includeAnalysis: false });
    await readGatewaySnapshot({ ...request, includeAnalysis: true, huberSigma: [4, 2, 10] });
    expect(new URL(urls[0]).search).toBe('');
    expect(new URL(urls[1]).searchParams.get('analysis')).toBe('flotation');
    expect(new URL(urls[1]).searchParams.get('sigma')).toBe('4,2,10');
  });
  it('requires at least one validated observation before declaring the source usable', () => {
    const good = record as Observation;
    const bad: Observation = { ...good, value: null, quality: 'bad' };
    expect(snapshotConnectionEvent([])).toBe('request-failed');
    expect(snapshotConnectionEvent([bad])).toBe('request-failed');
    expect(snapshotConnectionEvent([bad, good])).toBe('accepted-snapshot');
  });
  it('changes source state only through connection, validated snapshot, failure and disconnect events', () => {
    expect(gatewayConnectionTransition('disconnected', 'connect')).toBe('connecting');
    expect(gatewayConnectionTransition('connecting', 'accepted-snapshot')).toBe('connected');
    expect(gatewayConnectionTransition('connecting', 'request-failed')).toBe('unavailable');
    expect(gatewayConnectionTransition('connected', 'request-failed')).toBe('unavailable');
    expect(gatewayConnectionTransition('unavailable', 'accepted-snapshot')).toBe('connected');
    expect(gatewayConnectionTransition('unavailable', 'disconnect')).toBe('disconnected');
  });

  it('uses distinct localized labels for disconnected, connecting, live and unavailable states', () => {
    expect(gatewayConnectionLabel('disconnected', 'en')).toBe('Synthetic reference');
    expect(gatewayConnectionLabel('connecting', 'en')).toBe('Connecting to read-only source');
    expect(gatewayConnectionLabel('connected', 'en')).toBe('Read-only plant source');
    expect(gatewayConnectionLabel('unavailable', 'en')).toBe('Source unavailable');
    expect(gatewayConnectionLabel('connecting', 'es')).toBe('Conectando a fuente de solo lectura');
    expect(gatewayConnectionLabel('connected', 'es')).toBe('Fuente de planta de solo lectura');
  });

  it('accepts only a site OPC UA snapshot bound to the current graph', async () => {
    let requestUrl: RequestInfo | URL | undefined;
    let requestInit: RequestInit | undefined;
    const fetcher: typeof fetch = async (input, init) => {
      requestUrl = input;
      requestInit = init;
      return response({
        schema: 'orebridge.observations/v1', source: 'site-opc-ua', graph_revision: 'rev-1', records: [record],
      });
    };
    await expect(readGatewayObservations({
      url: 'https://gateway.example', token: 'test-token', graphRevision: 'rev-1', fetcher,
    })).resolves.toEqual([record]);
    expect(requestUrl).toBe('https://gateway.example/api/observations');
    expect(new Headers(requestInit?.headers).get('Authorization')).toBe('Bearer test-token');
  });

  it.each([
    ['synthetic source', { schema: 'orebridge.observations/v1', source: 'synthetic-replay', graph_revision: 'rev-1', records: [record] }],
    ['missing source', { schema: 'orebridge.observations/v1', graph_revision: 'rev-1', records: [record] }],
    ['wrong graph revision', { schema: 'orebridge.observations/v1', source: 'site-opc-ua', graph_revision: 'old', records: [record] }],
  ])('rejects %s before exposing records', async (_label, payload) => {
    await expect(readGatewayObservations({
      url: 'https://gateway.example', token: 'test-token', graphRevision: 'rev-1', fetcher: async () => response(payload),
    })).rejects.toThrow('Observation contract mismatch');
  });

  it('aborts a stalled request at the configured timeout', async () => {
    const fetcher: typeof fetch = (_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    });
    await expect(readGatewayObservations({
      url: 'https://gateway.example', token: 'test-token', graphRevision: 'rev-1', timeoutMs: 10, fetcher,
    })).rejects.toMatchObject({ name: 'TimeoutError' });
  });

  it.each(['http://gateway.example', 'https://user:secret@gateway.example', 'https://gateway.example/?token=x'])('rejects unsafe gateway URL %s', async (url) => {
    await expect(readGatewayObservations({
      url, token: 'test-token', graphRevision: 'rev-1', fetcher: async () => response({}),
    })).rejects.toThrow();
  });
});

it('adversarial: explains opaque network failures without claiming a specific cause', () => {
  const code = gatewayErrorCode(new TypeError('Failed to fetch'));
  expect(code).toBe('network-unavailable');
  expect(gatewayErrorLabel(code,'en')).toContain('local-network');
  expect(gatewayErrorLabel(code,'es')).toContain('red local');
  expect(gatewayErrorCode(new TypeError('Invalid URL'))).toContain('Invalid URL');
  expect(gatewayErrorLabel('request-timeout','en')).toContain('timed out');
});
