import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import evidence from '../../../data/derived/engine-evidence.json';
import type { EngineEvidence, Observation, Plant } from '../lib/contract.types';
import { chancademPower, chancademP80 } from './chancadem-reference';

const plant = graph as Plant;
const engines = evidence as EngineEvidence;
const now = Date.parse('2026-12-16T12:00:00Z');
const time = new Date(now).toISOString();
const row: Observation = { tag_id: 'CR1.power', asset_id: 'CR1', unit: 'kW', value: 150,
  quality: 'good', sequence: 4, source_time: time, server_time: time, receipt_time: time, freshness_basis: 'server' };

describe('ChancaDEM power comparison', () => {
  it('compares P80 only on its own confirmed, fresh millimetre basis', () => {
    const size = { ...row, tag_id: 'CR1.p80', unit: 'mm', value: 160 };
    expect(chancademP80(engines, [size], plant, now, false)).toEqual({ state: 'unavailable', reason: 'basis' });
    expect(chancademP80(engines, [size], plant, now, true)).toMatchObject({
      state: 'available', measured: 160, reference: 153.599, delta: 160 - 153.599
    });
    for (const rows of [[row], [size, size], [{ ...size, unit: 'm' }], [{ ...size, quality: 'bad' as const }]]) {
      expect(chancademP80(engines, rows, plant, now, true)).toEqual({ state: 'unavailable', reason: 'observation' });
    }
    expect(chancademP80(engines, [size], plant, now + 16000, true)).toEqual({ state: 'unavailable', reason: 'observation' });
  });
  it('requires basis confirmation and returns the pinned reference and observation', () => {
    expect(chancademPower(engines, [row], plant, now, false)).toEqual({ state: 'unavailable', reason: 'basis' });
    expect(chancademPower(engines, [row], plant, now, true)).toMatchObject({
      state: 'available', measured: 150, reference: 145.403, delta: 150 - 145.403, sequence: 4, time
    });
  });
  it('rejects missing, duplicate, stale, bad and mismatched observations', () => {
    for (const rows of [[], [row, row], [{ ...row, unit: 't/h' }], [{ ...row, asset_id: 'SAG' }],
      [{ ...row, quality: 'bad' as const }], [{ ...row, value: -1 }]]) {
      expect(chancademPower(engines, rows, plant, now, true)).toEqual({ state: 'unavailable', reason: 'observation' });
    }
    expect(chancademPower(engines, [row], plant, now + 16000, true)).toEqual({ state: 'unavailable', reason: 'observation' });
  });
  it('rejects changed source identity and ambiguous or altered metrics', () => {
    const ref = engines.records.find(r => r.id === 'CAOS_ChancaDEM')!;
    for (const patch of [{ commit: 'other' }, { source_sha256: 'other' }, { version: 'other' },
      { metrics: [...ref.metrics, ...ref.metrics] }, { metrics: ref.metrics.map(m => ({ ...m, value: m.value + 1 })) }]) {
      expect(chancademPower({ ...engines, records: [{ ...ref, ...patch }] }, [row], plant, now, true))
        .toEqual({ state: 'unavailable', reason: 'reference' });
    }
    expect(chancademPower({ ...engines, records: [ref, ref] }, [row], plant, now, true))
      .toEqual({ state: 'unavailable', reason: 'reference' });
  });
});
