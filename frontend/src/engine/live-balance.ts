import type { Observation, Plant, SiteSample } from '../lib/contract.types';
import { liveValue } from '../workbench/model';

export const LIVE_BALANCES = [
  { asset: 'FL1', unit: 't/h', inputs: ['FL1.feed'], outputs: ['FL1.concentrate', 'FL1.tailings'],
    name: { en: 'Rougher dry solids', es: 'Sólidos secos rougher' } },
  { asset: 'PWT', unit: 'm3/h', inputs: ['PWT.in'], outputs: ['PWT.out'],
    name: { en: 'Water tank flow', es: 'Flujo del estanque de agua' } },
  { asset: 'CTH', unit: 't/h', inputs: ['CTH.feed'], outputs: ['CTH.underflow'],
    name: { en: 'Concentrate thickener', es: 'Espesador de concentrado' } },
  { asset: 'TTH', unit: 't/h', inputs: ['TTH.feed'], outputs: ['TTH.underflow'],
    name: { en: 'Tailings thickener', es: 'Espesador de relaves' } },
  { asset: 'FL2', unit: 't/h', inputs: ['FL2.feed'], outputs: ['FL2.concentrate', 'FL2.tailings'],
    name: { en: 'Cleaner dry solids', es: 'Sólidos secos de limpieza' } },
] as const;

export const BALANCE_MAX_SKEW_MS = 5000;

export const SPECIFIC_ENERGY_ASSETS = ['CR2', 'SAG', 'BAL', 'RGM'] as const;
export type SpecificEnergyAsset = typeof SPECIFIC_ENERGY_ASSETS[number];

export function isSpecificEnergyAsset(id: string): id is SpecificEnergyAsset {
  return (SPECIFIC_ENERGY_ASSETS as readonly string[]).includes(id);
}

export function specificEnergyFeedTag(asset: SpecificEnergyAsset) {
  return asset === 'SAG' ? 'SAG.dry_feed' : `${asset}.feed`;
}
export type BalanceResult = { state: 'available'; residual: number; times: number[]; values: number[] }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' };

type AlignedResult = { state: 'available'; times: number[]; values: number[] }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' };

function alignedFlows(ids: readonly string[], asset: string | readonly string[], unit: string | readonly string[], records: Observation[], plant: Plant, now: number): AlignedResult {
  const values: number[] = [], times: number[] = [];
  let basis: string | undefined;
  let sequence: number | undefined;
  for (const [index, id] of ids.entries()) {
    const matches = records.filter(r => r.tag_id === id);
    if (!matches.length) return { state: 'unavailable', reason: 'missing' };
    if (matches.length !== 1) return { state: 'unavailable', reason: 'invalid' };
    const record = matches[0];
    if (basis !== undefined && record.freshness_basis !== basis) return { state: 'unavailable', reason: 'invalid' };
    if (sequence !== undefined && record.sequence !== sequence) return { state: 'unavailable', reason: 'invalid' };
    basis = record.freshness_basis;
    sequence = record.sequence;
    const value = liveValue(record, now, plant);
    const time = Date.parse((record.freshness_basis === 'server' ? record.server_time : record.source_time) ?? '');
    if (record.asset_id !== (typeof asset === 'string' ? asset : asset[index]) || record.unit !== (typeof unit === 'string' ? unit : unit[index]) || value === null || !Number.isFinite(time)) {
      return { state: 'unavailable', reason: 'invalid' };
    }
    values.push(value);
    times.push(time);
  }
  if (Math.max(...times) - Math.min(...times) > BALANCE_MAX_SKEW_MS) return { state: 'unavailable', reason: 'skew' };
  return { state: 'available', values, times };
}

/** Faraday balance for a confirmed series-cell boundary and observed deposited copper.
 * Current is per series string, voltage is mean per cell, and production is deposited t/h.
 */
export function observedFaraday(records: Observation[], plant: Plant, now: number, cells: number, confirmed: boolean)
  : { state: 'available'; faradayKgH: number; depositedKgH: number; efficiency: number; powerKw: number; kwhPerKg: number | null; times: number[] }
  | { state: 'unavailable'; reason: 'basis' | 'cells' | 'missing' | 'invalid' | 'skew' | 'zero-current' | 'outside-range' } {
  if (!confirmed) return { state: 'unavailable', reason: 'basis' };
  if (!Number.isInteger(cells) || cells < 1 || cells > 10000) return { state: 'unavailable', reason: 'cells' };
  const aligned = alignedFlows(['EW1.current', 'EW1.voltage', 'CAT.production'], ['EW1', 'EW1', 'CAT'],
    ['A', 'V', 't/h'], records, plant, now);
  if (aligned.state !== 'available') return aligned;
  const [currentA, voltageV, productionTph] = aligned.values;
  if (currentA <= 0) return { state: 'unavailable', reason: 'zero-current' };
  const faradayKgH = currentA * 3600 * 0.063546 / (2 * 96485.33212) * cells;
  const depositedKgH = productionTph * 1000;
  const efficiency = depositedKgH / faradayKgH;
  const powerKw = currentA * voltageV * cells / 1000;
  const kwhPerKg = depositedKgH > 0 ? powerKw / depositedKgH : null;
  if (voltageV < 0 || depositedKgH < 0 || ![faradayKgH, depositedKgH, efficiency, powerKw, kwhPerKg ?? 0].every(Number.isFinite))
    return { state: 'unavailable', reason: 'invalid' };
  if (efficiency > 1) return { state: 'unavailable', reason: 'outside-range' };
  return { state: 'available', faradayKgH, depositedKgH, efficiency, powerKw, kwhPerKg, times: aligned.times };
}

/** Measured drive energy per dry tonne. The operator must confirm the mass and power boundaries. */
export function observedSpecificEnergy(asset: SpecificEnergyAsset, records: Observation[], plant: Plant, now: number, basisConfirmed: boolean)
  : { state: 'available'; kwhPerTonne: number; powerKw: number; feedTph: number; times: number[] }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' | 'basis' | 'zero-feed' } {
  if (!basisConfirmed) return { state: 'unavailable', reason: 'basis' };
  const aligned = alignedFlows([`${asset}.power`, specificEnergyFeedTag(asset)], asset, ['kW', 't/h'], records, plant, now);
  if (aligned.state !== 'available') return aligned;
  const [powerKw, feedTph] = aligned.values;
  if (feedTph <= 0) return { state: 'unavailable', reason: 'zero-feed' };
  const kwhPerTonne = powerKw / feedTph;
  if (powerKw < 0 || !Number.isFinite(kwhPerTonne)) return { state: 'unavailable', reason: 'invalid' };
  return { state: 'available', kwhPerTonne, powerKw, feedTph, times: aligned.times };
}

/** Instantaneous copper rate ratio. Assays must be dry-solids mass percentages.
 * This does not account for inventory changes or establish a reconciled recovery.
 */
export function flotationCopperRecovery(asset: 'FL1' | 'FL2', records: Observation[], plant: Plant, now: number) {
  const ids = [`${asset}.feed`, `${asset}.concentrate`, `${asset}.feed_grade`, `${asset}.concentrate_grade`];
  const aligned = alignedFlows(ids, asset, ['t/h', 't/h', '%', '%'], records, plant, now);
  if (aligned.state !== 'available') return aligned;
  const [feed, concentrate, feedGrade, concentrateGrade] = aligned.values;
  if (feed <= 0 || feedGrade <= 0) return { state: 'unavailable', reason: 'zero-feed' } as const;
  const percent = 100 * (concentrate / feed) * (concentrateGrade / feedGrade);
  if (!Number.isFinite(percent) || percent > 100) return { state: 'unavailable', reason: 'outside-range' } as const;
  return { state: 'available', percent, values: aligned.values, times: aligned.times, ids } as const;
}

/** Observed underflow/feed mass-rate ratio on a common site-confirmed basis.
 * A value above 100% is possible during transients. Overflow is unmeasured.
 */
export function thickenerFlowRatio(asset: 'CTH' | 'TTH', records: Observation[], plant: Plant, now: number)
  : { state: 'available'; percent: number } | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' | 'zero-feed' } {
  const balance = liveBalance(LIVE_BALANCES[asset === 'CTH' ? 2 : 3], records, plant, now);
  if (balance.state !== 'available') return balance;
  const [feed, underflow] = balance.values;
  if (feed <= 0) return { state: 'unavailable', reason: 'zero-feed' };
  const percent = 100 * (underflow / feed);
  return Number.isFinite(percent) ? { state: 'available', percent } : { state: 'unavailable', reason: 'invalid' };
}

export function liveBalance(def: typeof LIVE_BALANCES[number], records: Observation[], plant: Plant, now: number): BalanceResult {
  const aligned = alignedFlows([...def.inputs, ...def.outputs], def.asset, def.unit, records, plant, now);
  if (aligned.state !== 'available') return aligned;
  const { values, times } = aligned;
  const residual = values.reduce((sum, value, i) => sum + (i < def.inputs.length ? value : -value), 0);
  return Number.isFinite(residual) ? { state: 'available', residual, times, values } : { state: 'unavailable', reason: 'invalid' };
}

/** Dry concentrate mass / dry feed mass. Assays are needed for metal recovery. */
export function flotationMassPull(records: Observation[], plant: Plant, now: number, asset: 'FL1' | 'FL2' = 'FL1'):
  | { state: 'available'; percent: number; times: number[]; values: number[] }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' | 'zero-feed' | 'outside-range' } {
  const aligned = alignedFlows([`${asset}.feed`, `${asset}.concentrate`], asset, 't/h', records, plant, now);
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
export function flotationReconciliation(records: Observation[], plant: Plant, now: number, asset: 'FL1' | 'FL2' = 'FL1'):
  | { state: 'available'; estimates: number[]; measured: number[]; residual: number; times: number[] }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' | 'outside-domain' } {
  const balance = liveBalance(LIVE_BALANCES[asset === 'FL1' ? 0 : 4], records, plant, now);
  if (balance.state !== 'available') return balance;
  const correction = balance.residual / 3;
  const [feed, concentrate, tailings] = balance.values;
  const estimates = [feed - correction, concentrate + correction, tailings + correction];
  if (estimates.some(value => !Number.isFinite(value) || value < 0)) {
    return { state: 'unavailable', reason: 'outside-domain' };
  }
  return { state: 'available', estimates, measured: balance.values, residual: balance.residual, times: balance.times };
}

/** Huber IRLS for either flotation bank, matching the Python reconciliation. */
export function flotationHuber(records: Observation[], plant: Plant, now: number, sigma: readonly number[], asset: 'FL1' | 'FL2' = 'FL1')
  : { state: 'available'; estimates: number[]; measured: number[]; scores: number[]; times: number[]; iterations: number; converged: boolean }
  | { state: 'unavailable'; reason: 'missing' | 'invalid' | 'skew' | 'outside-domain' | 'uncertainty' | 'solver-unavailable' } {
  if (sigma.length !== 3 || sigma.some(v => !Number.isFinite(v) || v < 1e-6 || v > 1e6)) {
    return { state: 'unavailable', reason: 'uncertainty' };
  }
  const balance = liveBalance(LIVE_BALANCES[asset === 'FL1' ? 0 : 4], records, plant, now);
  if (balance.state !== 'available') return balance;
  const measured = balance.values;
  const signs = [1, -1, -1];
  const initialVariance = sigma.map(s => s * s);
  const initialDenominator = initialVariance.reduce((a, b) => a + b, 0);
  let estimates = measured.map((v, i) => v - initialVariance[i] * signs[i] * balance.residual / initialDenominator);
  let iterations = 0;
  let converged = false;
  for (; iterations < 30; iterations++) {
    const variance = sigma.map((s, i) => s * s / Math.min(1, 1.5 / Math.max(Math.abs(estimates[i] - measured[i]) / s, 1e-12)));
    const denominator = variance.reduce((a, b) => a + b, 0);
    const next = measured.map((v, i) => v - variance[i] * signs[i] * balance.residual / denominator);
    if (next.some(v => !Number.isFinite(v))) return { state: 'unavailable', reason: 'outside-domain' };
    const change = Math.max(...next.map((v, i) => Math.abs(v - estimates[i])));
    estimates = next;
    if (change < 1e-8) { iterations++; converged = true; break; }
  }
  if (!converged) return { state: 'unavailable', reason: 'solver-unavailable' };
  if (estimates.some(v => v < 0)) return { state: 'unavailable', reason: 'outside-domain' };
  return { state: 'available', estimates, measured, times: balance.times, iterations, converged,
    scores: estimates.map((v, i) => Math.abs(v - measured[i]) / sigma[i]) };
}

/** Integrate the trailing continuous PWT boundary-flow segment.
 * Time is the midpoint of the two aligned source or server timestamps.
 * No interval is bridged across a missing sample or a six-second gap.
 */
export function waterBoundaryVolume(history: SiteSample[], plant: Plant, now: number)
  : { state: 'available'; volume: number; start: number; end: number; samples: number }
  | { state: 'unavailable'; reason: 'insufficient' | 'stale' } {
  const last = history.at(-1);
  if (!last || !Number.isFinite(last.receivedAt) || now - last.receivedAt > 6000 || last.receivedAt > now + 2000) {
    return { state: 'unavailable', reason: 'stale' };
  }
  if (liveBalance(LIVE_BALANCES[1], last.records, plant, now).state !== 'available') {
    return { state: 'unavailable', reason: 'insufficient' };
  }
  let start = 0, end = 0, count = 0, volume = 0;
  let previous: { time: number; rate: number; received: number; basis: string } | null = null;
  for (const sample of history) {
    const balance = liveBalance(LIVE_BALANCES[1], sample.records, plant, sample.receivedAt);
    const rows = ['PWT.in', 'PWT.out'].map(id => sample.records.find(r => r.tag_id === id));
    if (!Number.isFinite(sample.receivedAt) || sample.receivedAt > now + 2000 || balance.state !== 'available'
        || !rows[0] || !rows[1] || rows[0].freshness_basis !== rows[1].freshness_basis) {
      previous = null; count = 0; volume = 0; continue;
    }
    const time = (balance.times[0] + balance.times[1]) / 2;
    const rate = balance.residual;
    const basis = rows[0].freshness_basis;
    if (previous && time === previous.time && rate === previous.rate && basis === previous.basis
        && sample.receivedAt >= previous.received && sample.receivedAt - previous.received <= 6000) continue;
    if (!previous || basis !== previous.basis || time <= previous.time || time - previous.time > 6000
        || sample.receivedAt <= previous.received || sample.receivedAt - previous.received > 6000) {
      start = time; end = time; count = 1; volume = 0;
    } else {
      volume += (previous.rate / 2 + rate / 2) * ((time - previous.time) / 3600000);
      end = time; count++;
    }
    previous = { time, rate, received: sample.receivedAt, basis };
  }
  return previous && count >= 2 && Number.isFinite(volume)
    ? { state: 'available', volume, start, end, samples: count }
    : { state: 'unavailable', reason: 'insufficient' };
}
