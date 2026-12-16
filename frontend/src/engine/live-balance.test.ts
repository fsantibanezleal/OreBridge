import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import type { Observation, Plant } from '../lib/contract.types';
import { LIVE_BALANCES, liveBalance } from './live-balance';

const plant = graph as Plant;
const now = Date.parse('2026-12-16T12:00:00Z');
const observation = (tag_id: string, value: number): Observation => {
  const tag = plant.tags.find(t => t.tag_id === tag_id)!;
  const time = new Date(now).toISOString();
  return { tag_id, asset_id: tag.asset_id, unit: tag.unit, value, quality: 'good', sequence: 1,
    source_time: time, server_time: time, receipt_time: time, freshness_basis: 'server' };
};
const solids = [observation('FL1.feed', 720), observation('FL1.concentrate', 20), observation('FL1.tailings', 700)];
describe('observed flow differences', () => {
  it('computes signed differences from matching accepted observations', () => {
    expect(liveBalance(LIVE_BALANCES[0], solids, plant, now)).toMatchObject({ state: 'available', residual: 0 });
    const water = [observation('PWT.in', 410), observation('PWT.out', 420)];
    expect(liveBalance(LIVE_BALANCES[1], water, plant, now)).toMatchObject({ state: 'available', residual: -10 });
  });
  it('refuses missing, duplicate, stale, mismatched and skewed values', () => {
    expect(liveBalance(LIVE_BALANCES[0], solids.slice(1), plant, now)).toEqual({ state: 'unavailable', reason: 'missing' });
    expect(liveBalance(LIVE_BALANCES[0], [...solids, solids[0]], plant, now)).toEqual({ state: 'unavailable', reason: 'invalid' });
    for (const patch of [{ unit: 'm3/h' }, { asset_id: 'SAG' }, { quality: 'bad' as const }, { value: null }]) {
      expect(liveBalance(LIVE_BALANCES[0], [{ ...solids[0], ...patch }, ...solids.slice(1)], plant, now).state).toBe('unavailable');
    }
    expect(liveBalance(LIVE_BALANCES[0], solids, plant, now + 16000).state).toBe('unavailable');
    const earlier = new Date(now - 6000).toISOString();
    expect(liveBalance(LIVE_BALANCES[0], [{ ...solids[0], server_time: earlier }, ...solids.slice(1)], plant, now))
      .toEqual({ state: 'unavailable', reason: 'skew' });
  });
});
