import type { Observation, Plant } from '../lib/contract.types';
import { liveValue } from '../workbench/model';

export const LIVE_BALANCES = [
  { asset: 'FL1', unit: 't/h', inputs: ['FL1.feed'], outputs: ['FL1.concentrate', 'FL1.tailings'],
    name: { en: 'Rougher dry solids', es: 'Sólidos secos rougher' } },
  { asset: 'PWT', unit: 'm3/h', inputs: ['PWT.in'], outputs: ['PWT.out'],
    name: { en: 'Water tank flow', es: 'Flujo del estanque de agua' } },
] as const;

export const BALANCE_MAX_SKEW_MS = 5000;
export type BalanceResult = { state: 'available'; residual: number; times: number[]; values: number[] }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' };

export function liveBalance(def: typeof LIVE_BALANCES[number], records: Observation[], plant: Plant, now: number): BalanceResult {
  const ids = [...def.inputs, ...def.outputs];
  const values: number[] = [], times: number[] = [];
  for (const id of ids) {
    const matches = records.filter(r => r.tag_id === id);
    if (!matches.length) return { state: 'unavailable', reason: 'missing' };
    if (matches.length !== 1) return { state: 'unavailable', reason: 'invalid' };
    const record = matches[0];
    const value = liveValue(record, now, plant);
    const time = Date.parse((record.freshness_basis === 'server' ? record.server_time : record.source_time) ?? '');
    if (record.asset_id !== def.asset || record.unit !== def.unit || value === null || !Number.isFinite(time)) {
      return { state: 'unavailable', reason: 'invalid' };
    }
    values.push(value);
    times.push(time);
  }
  if (Math.max(...times) - Math.min(...times) > BALANCE_MAX_SKEW_MS) return { state: 'unavailable', reason: 'skew' };
  const residual = values.reduce((sum, value, i) => sum + (i < def.inputs.length ? value : -value), 0);
  return Number.isFinite(residual) ? { state: 'available', residual, times, values } : { state: 'unavailable', reason: 'invalid' };
}
