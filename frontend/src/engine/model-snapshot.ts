import type { Observation, Plant } from '../lib/contract.types';
import { liveValue } from '../workbench/model';

export type ModelSnapshotState = 'current' | 'earlier' | 'unavailable';

/** A retained model run is current only for the exact admitted input snapshot. */
export function modelSnapshotState(inputs: Observation[], current: Observation[] | null, plant: Plant, now: number): ModelSnapshotState {
  if (!current || inputs.length === 0 || new Set(inputs.map(o => o.tag_id)).size !== inputs.length) return 'unavailable';
  let changed = false;
  for (const input of inputs) {
    const matches = current.filter(o => o.tag_id === input.tag_id);
    if (matches.length !== 1 || liveValue(matches[0], now, plant) === null) return 'unavailable';
    const row = matches[0];
    const stamp = (o: Observation) => o.freshness_basis === 'server' ? o.server_time : o.source_time;
    if (liveValue(input, now, plant) === null || row.asset_id !== input.asset_id
      || row.unit !== input.unit || row.freshness_basis !== input.freshness_basis
      || row.sequence !== input.sequence || stamp(row) !== stamp(input) || row.value !== input.value) changed = true;
  }
  return changed ? 'earlier' : 'current';
}
