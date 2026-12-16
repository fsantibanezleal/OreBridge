import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import type { LiveHuber, LiveReconciliation, Observation, Plant } from '../lib/contract.types';
import { admitGatewayHuber, admitGatewayWls } from './gateway-wls';
import { flotationHuber } from './live-balance';

const plant = graph as Plant;
const now = Date.parse('2026-12-16T12:00:00Z');
const time = new Date(now).toISOString();
const ids = ['FL1.feed', 'FL1.concentrate', 'FL1.tailings'];
const rows: Observation[] = ids.map((tag_id, i) => ({ tag_id, asset_id: 'FL1', unit: 't/h',
  value: [723, 20, 700][i], quality: 'good', sequence: 42, source_time: time, server_time: time,
  receipt_time: time, freshness_basis: 'source' }));
const result: LiveReconciliation = { schema: 'orebridge.live-wls/v1', engine: {
  id: 'orebridge.reference.weighted_reconcile', version: 'test', source_sha256: 'a'.repeat(64) },
  state: 'available', reason: null, unit: 't/h', tag_ids: ids, sequence: 42,
  times: [time, time, time], measured: [723, 20, 700], estimates: [722, 21, 701] };

describe('gateway WLS evidence', () => {
  it('admits a matching execution and rejects stale, mismatched or altered evidence', () => {
    expect(admitGatewayWls(result, rows, plant, now)).toEqual(result);
    for (const changed of [{ sequence: 41 }, { measured: [724, 20, 700] }, { times: [time, time, 'bad'] },
      { estimates: [723, 20, 700] }, { engine: { ...result.engine, source_sha256: 'bad' } }]) {
      expect(admitGatewayWls({ ...result, ...changed }, rows, plant, now)).toBeNull();
    }
    expect(admitGatewayWls(result, rows, plant, now + 16000)).toBeNull();
    expect(admitGatewayWls(result, rows.slice(1), plant, now)).toBeNull();
  });

  it('retains explicit abstention and rejects malformed evidence', () => {
    const unavailable = { ...result, state: 'unavailable', reason: 'missing', sequence: null,
      times: [], measured: [], estimates: [] };
    expect(admitGatewayWls(unavailable, [], plant, now)).toEqual(unavailable);
    expect(admitGatewayWls({ ...unavailable, estimates: [1] }, [], plant, now)).toBeNull();
    expect(admitGatewayWls(null, [], plant, now)).toBeNull();
  });
});

describe('gateway Huber evidence', () => {
  it('binds numerical results to the snapshot and uncertainty settings', () => {
    const sigma = [10, 2, 10];
    const local = flotationHuber(rows, plant, now, sigma);
    if (local.state !== 'available') throw new Error('Expected usable reference');
    const huber: LiveHuber = { schema: 'orebridge.live-huber/v1', engine: {
      id: 'orebridge.reference.robust_reconcile', version: 'test', source_sha256: 'a'.repeat(64) },
      state: 'available', reason: null, unit: 't/h', tag_ids: ids, sequence: 42,
      times: [time, time, time], sigma, delta: 1.5, measured: local.measured,
      estimates: local.estimates, scores: local.scores, iterations: local.iterations, converged: local.converged };
    expect(admitGatewayHuber(huber, sigma, rows, plant, now)).toEqual(huber);
    for (const change of [{ sequence: 41 }, { sigma: [2, 2, 10] }, { scores: [0, 0, 0] },
      { estimates: [723, 20, 700] }, { times: [time, time, 'bad'] }, { delta: 2 }]) {
      expect(admitGatewayHuber({ ...huber, ...change }, sigma, rows, plant, now)).toBeNull();
    }
    expect(admitGatewayHuber(huber, sigma, rows, plant, now + 16000)).toBeNull();
    expect(admitGatewayHuber(huber, [0, 2, 10], rows, plant, now)).toBeNull();
  });
});
