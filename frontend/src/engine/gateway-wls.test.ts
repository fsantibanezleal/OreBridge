import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import type { LiveReconciliation, Observation, Plant } from '../lib/contract.types';
import { admitGatewayWls } from './gateway-wls';

const plant = graph as Plant;
const now = Date.parse('2026-12-16T12:00:00Z');
const time = new Date(now).toISOString();
const ids = ['FL1.feed', 'FL1.concentrate', 'FL1.tailings'];
const rows: Observation[] = ids.map((tag_id, i) => ({ tag_id, asset_id: 'FL1', unit: 't/h',
  value: [723, 20, 700][i], quality: 'good', sequence: 42, source_time: time, server_time: time,
  receipt_time: time, freshness_basis: 'source' }));
const result: LiveReconciliation = { schema: 'orebridge.live-wls/v1', engine: {
  id: 'orebridge.reference.weighted_reconcile', version: '0.02.053', source_sha256: 'a'.repeat(64) },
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
