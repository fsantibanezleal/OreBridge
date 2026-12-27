import { describe, expect, it } from 'vitest';
import plant from '../../../data/derived/plant.json';
import type { Observation, Plant } from '../lib/contract.types';
import { liveValue } from './model';

const graph = plant as Plant;
const now = Date.parse('2026-12-27T12:00:00Z');
const stamp = new Date(now).toISOString();
function reading(tag: string, value: number): Observation {
  const binding = graph.tags.find(t => t.tag_id === tag)!;
  return { tag_id: tag, asset_id: binding.asset_id, unit: binding.unit, value,
    source_time: stamp, server_time: stamp, receipt_time: stamp, freshness_basis: 'source',
    quality: 'good', sequence: 1 };
}

describe('site tag catalog', () => {
  it('accepts signed instrument values and respects grade limits', () => {
    expect(liveValue(reading('MON.displacement', -4), now, graph)).toBe(-4);
    expect(liveValue(reading('FL1.feed_grade', 2.5), now, graph)).toBe(2.5);
  });
  it('adversarial: refuses out-of-domain and misidentified site variables', () => {
    expect(liveValue(reading('FL1.feed_grade', 101), now, graph)).toBeNull();
    expect(liveValue({ ...reading('PU1.pressure', 200), asset_id: 'CY1' }, now, graph)).toBeNull();
    expect(liveValue({ ...reading('EW1.current', 100), unit: 'kA' }, now, graph)).toBeNull();
  });
});
