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

type AlignedResult = { state: 'available'; times: number[]; values: number[] }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' };

function alignedFlows(ids: readonly string[], asset: string, unit: string, records: Observation[], plant: Plant, now: number): AlignedResult {
  const values: number[] = [], times: number[] = [];
  for (const id of ids) {
    const matches = records.filter(r => r.tag_id === id);
    if (!matches.length) return { state: 'unavailable', reason: 'missing' };
    if (matches.length !== 1) return { state: 'unavailable', reason: 'invalid' };
    const record = matches[0];
    const value = liveValue(record, now, plant);
    const time = Date.parse((record.freshness_basis === 'server' ? record.server_time : record.source_time) ?? '');
    if (record.asset_id !== asset || record.unit !== unit || value === null || !Number.isFinite(time)) {
      return { state: 'unavailable', reason: 'invalid' };
    }
    values.push(value);
    times.push(time);
  }
  if (Math.max(...times) - Math.min(...times) > BALANCE_MAX_SKEW_MS) return { state: 'unavailable', reason: 'skew' };
  return { state: 'available', values, times };
}

export function liveBalance(def: typeof LIVE_BALANCES[number], records: Observation[], plant: Plant, now: number): BalanceResult {
  const aligned = alignedFlows([...def.inputs, ...def.outputs], def.asset, def.unit, records, plant, now);
  if (aligned.state !== 'available') return aligned;
  const { values, times } = aligned;
  const residual = values.reduce((sum, value, i) => sum + (i < def.inputs.length ? value : -value), 0);
  return Number.isFinite(residual) ? { state: 'available', residual, times, values } : { state: 'unavailable', reason: 'invalid' };
}

/** Dry concentrate mass / dry feed mass. Assays are needed for metal recovery. */
export function flotationMassPull(records: Observation[], plant: Plant, now: number):
  | { state: 'available'; percent: number; times: number[]; values: number[] }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' | 'zero-feed' | 'outside-range' } {
  const aligned = alignedFlows(['FL1.feed', 'FL1.concentrate'], 'FL1', 't/h', records, plant, now);
  if (aligned.state !== 'available') return aligned;
  const [feed, concentrate] = aligned.values;
  if (feed <= 0) return { state: 'unavailable', reason: 'zero-feed' };
  const percent = 100 * (concentrate / feed);
  if (!Number.isFinite(percent) || percent > 100) return { state: 'unavailable', reason: 'outside-range' };
  return { state: 'available', percent, times: aligned.times, values: aligned.values };
}

/** Equal-weight, single-equation WLS projection used by weighted_reconcile.
 * This steady-state reference assumes equal absolute uncertainty for the three
 * dry-solids flows. Reject negative estimates instead of clipping them.
 */
export function flotationReconciliation(records: Observation[], plant: Plant, now: number):
  | { state: 'available'; estimates: number[]; measured: number[]; residual: number; times: number[] }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' | 'outside-domain' } {
  const balance = liveBalance(LIVE_BALANCES[0], records, plant, now);
  if (balance.state !== 'available') return balance;
  const correction = balance.residual / 3;
  const [feed, concentrate, tailings] = balance.values;
  const estimates = [feed - correction, concentrate + correction, tailings + correction];
  if (estimates.some(value => !Number.isFinite(value) || value < 0)) {
    return { state: 'unavailable', reason: 'outside-domain' };
  }
  return { state: 'available', estimates, measured: balance.values, residual: balance.residual, times: balance.times };
}
