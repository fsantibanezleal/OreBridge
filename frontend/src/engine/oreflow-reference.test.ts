import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import evidence from '../../../data/derived/engine-evidence.json';
import type { EngineEvidence, Observation, Plant } from '../lib/contract.types';
import { oreflowRecoveryReference, oreflowReference } from './oreflow-reference';

const plant = graph as Plant;
const engines = evidence as EngineEvidence;
const now = Date.parse('2026-12-16T12:00:00Z');
const time = new Date(now).toISOString();
const rows: Observation[] = ['FL1.feed', 'FL1.concentrate'].map((tag_id, i) => ({
  tag_id, asset_id: 'FL1', unit: 't/h', value: [700, 21][i], quality: 'good', sequence: 4,
  source_time: time, server_time: time, receipt_time: time, freshness_basis: 'server',
}));

describe('pinned OreFlow comparison', () => {
  it('compares copper recovery only with aligned assays and confirmed reference basis', () => {
    const assays = ['FL1.feed_grade', 'FL1.concentrate_grade'].map((tag_id, i) => ({
      ...rows[0], tag_id, unit: '%', value: [1, 20][i],
    }));
    const input = [...rows, ...assays];
    expect(oreflowRecoveryReference(engines, input, plant, now, false).state).toBe('unavailable');
    expect(oreflowRecoveryReference(engines, input, plant, now, true)).toMatchObject({
      state: 'available', measured: 60, reference: 92.2126193,
    });
    expect(oreflowRecoveryReference(engines, [...rows, assays[0]], plant, now, true).state).toBe('unavailable');
    const ref = engines.records.find(r => r.id === 'CAOS_OreFlow')!;
    const altered = { ...ref, metrics: ref.metrics.map(m => m.path?.endsWith('recovery_pct') ? { ...m, value: 1 } : m) };
    expect(oreflowRecoveryReference({ ...engines, records: [altered] }, input, plant, now, true).state).toBe('unavailable');
  });
  it('requires explicit basis confirmation and computes only the matched reference', () => {
    expect(oreflowReference(engines, rows, plant, now, false)).toEqual({ state: 'unavailable', reason: 'basis' });
    expect(oreflowReference(engines, rows, plant, now, true)).toMatchObject({
      state: 'available', measured: [700, 21], reference: [720, 18.599141], measuredPull: 3, sequence: 4,
    });
  });
  it('refuses altered or ambiguous upstream evidence', () => {
    const ref = engines.records.find(r => r.id === 'CAOS_OreFlow')!;
    for (const patch of [{ version: 'other' }, { commit: 'other' }, { source_sha256: 'other' },
      { metrics: ref.metrics.map(m => ({ ...m, value: m.value + 1 })) }, { metrics: [...ref.metrics, ...ref.metrics] }]) {
      const modified = { ...engines, records: [{ ...ref, ...patch }] };
      expect(oreflowReference(modified, rows, plant, now, true)).toEqual({ state: 'unavailable', reason: 'reference' });
    }
    expect(oreflowReference({ ...engines, records: [ref, ref] }, rows, plant, now, true))
      .toEqual({ state: 'unavailable', reason: 'reference' });
  });
  it('refuses missing, duplicate, stale, mismatched or noncoherent observations', () => {
    for (const bad of [rows.slice(1), [...rows, rows[0]], [{ ...rows[0], unit: 'm3/h' }, rows[1]],
      [{ ...rows[0], quality: 'bad' as const }, rows[1]], [{ ...rows[0], sequence: 5 }, rows[1]],
      [{ ...rows[0], server_time: new Date(now - 6000).toISOString() }, rows[1]]]) {
      expect(oreflowReference(engines, bad, plant, now, true)).toEqual({ state: 'unavailable', reason: 'observations' });
    }
    expect(oreflowReference(engines, rows, plant, now + 16000, true))
      .toEqual({ state: 'unavailable', reason: 'observations' });
  });
});
