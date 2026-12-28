import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import type { Observation, Plant } from '../lib/contract.types';
import { modelSnapshotState } from './model-snapshot';

const plant = graph as Plant;
const now = Date.UTC(2026, 11, 28, 12);
function observations(): Observation[] {
  const time = new Date(now).toISOString();
  return ['TRK.payload', 'TRK.cycle'].map((tag_id, i) => ({
    tag_id, asset_id: 'TRK', unit: i ? 's' : 't', value: i ? 1200 : 130,
    source_time: time, server_time: time, receipt_time: time, sequence: 1,
    quality: 'good', freshness_basis: 'server',
  }));
}

describe('retained model snapshots', () => {
  it('adversarial: distinguishes matching, changed, stale and missing current inputs', () => {
    const inputs = observations();
    expect(modelSnapshotState(inputs, observations(), plant, now)).toBe('current');
    const changed = observations();
    changed[0] = {...changed[0], sequence: 2, value: 131};
    expect(modelSnapshotState(inputs, changed, plant, now)).toBe('earlier');
    expect(modelSnapshotState(inputs, observations(), plant, now + 16000)).toBe('unavailable');
    expect(modelSnapshotState(inputs, null, plant, now)).toBe('unavailable');
    expect(modelSnapshotState(inputs, [inputs[0]], plant, now)).toBe('unavailable');
    expect(modelSnapshotState(inputs, [...inputs, inputs[0]], plant, now)).toBe('unavailable');
    expect(modelSnapshotState([inputs[0], inputs[0]], inputs, plant, now)).toBe('unavailable');
    const restarted = observations();
    restarted[0] = {...restarted[0], server_time: new Date(now - 1000).toISOString()};
    expect(modelSnapshotState(inputs, restarted, plant, now)).toBe('earlier');
  });
});
