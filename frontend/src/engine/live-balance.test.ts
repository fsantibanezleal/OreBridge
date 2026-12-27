import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import wlsReference from '../../../tests/fixtures/live_wls.json';
import huberReference from '../../../tests/fixtures/live_huber.json';
import faradayReference from '../../../tests/fixtures/observed_faraday.json';
import type { Observation, Plant } from '../lib/contract.types';
import { LIVE_BALANCES, flotationCopperRecovery, flotationHuber, flotationMassPull, flotationReconciliation, liveBalance, observedFaraday, observedSpecificEnergy, SPECIFIC_ENERGY_ASSETS, specificEnergyFeedTag, thickenerFlowRatio, waterBoundaryVolume } from './live-balance';

const plant = graph as Plant;
const now = Date.parse('2026-12-16T12:00:00Z');
const observation = (tag_id: string, value: number): Observation => {
  const tag = plant.tags.find(t => t.tag_id === tag_id)!;
  const time = new Date(now).toISOString();
  return { tag_id, asset_id: tag.asset_id, unit: tag.unit, value, quality: 'good', sequence: 1,
    source_time: time, server_time: time, receipt_time: time, freshness_basis: 'server' };
};
const solids = [observation('FL1.feed', 720), observation('FL1.concentrate', 20), observation('FL1.tailings', 700)];

describe('observed Faraday balance', () => {
  const ref = faradayReference;
  const rows = [observation('EW1.current', ref.current_a), observation('EW1.voltage', ref.voltage_v),
    observation('CAT.production', ref.production_tph)];
  it('matches the Python hydromet reference for a confirmed series string', () => {
    const result = observedFaraday(rows, plant, now, ref.cells, true);
    expect(result.state).toBe('available');
    if (result.state !== 'available') throw Error(result.reason);
    for (const key of ['faradayKgH','depositedKgH','efficiency','powerKw','kwhPerKg'] as const)
      expect(result[key]).toBeCloseTo(ref.expected[key], 8);
    expect(observedFaraday([rows[0], rows[1], {...rows[2],value:0}], plant, now, ref.cells, true))
      .toMatchObject({state:'available',depositedKgH:0,kwhPerKg:null});
  });
  it('adversarial: refuses unconfirmed, invalid, skewed and impossible Faraday inputs', () => {
    expect(observedFaraday(rows, plant, now, ref.cells, false).state).toBe('unavailable');
    for (const cells of [0, -1, 1.5, 10001, NaN])
      expect(observedFaraday(rows, plant, now, cells, true).state).toBe('unavailable');
    for (const bad of [rows.slice(0,2), [...rows,rows[0]],
      [rows[0],rows[1],{...rows[2],asset_id:'EW1'}],
      [rows[0],rows[1],{...rows[2],unit:'kg/h'}],
      [rows[0],rows[1],{...rows[2],sequence:2}],
      [rows[0],rows[1],{...rows[2],server_time:new Date(now-6000).toISOString()}],
      [{...rows[0],value:0},rows[1],rows[2]],
      [rows[0],rows[1],{...rows[2],value:1000}]])
      expect(observedFaraday(bad, plant, now, ref.cells, true).state).toBe('unavailable');
    expect(observedFaraday(rows, plant, now+16000, ref.cells, true).state).toBe('unavailable');
  });
});

describe('observed drive specific energy', () => {
  it('calculates kWh per dry tonne for each supported equipment boundary', () => {
    for (const asset of SPECIFIC_ENERGY_ASSETS) {
      const rows = [observation(`${asset}.power`, 2400), observation(specificEnergyFeedTag(asset), 600)];
      expect(observedSpecificEnergy(asset, rows, plant, now, false)).toEqual({ state: 'unavailable', reason: 'basis' });
      expect(observedSpecificEnergy(asset, rows, plant, now, true))
        .toMatchObject({ state: 'available', kwhPerTonne: 4, powerKw: 2400, feedTph: 600 });
    }
  });
  it('adversarial: refuses unconfirmed, stale, skewed, mismatched and zero-feed energy inputs', () => {
    const rows = [observation('SAG.power', 2400), observation('SAG.dry_feed', 600)];
    for (const bad of [
      rows.slice(0, 1), [...rows, rows[0]], [rows[0], { ...rows[1], unit: 'm3/h' }],
      [rows[0], { ...rows[1], sequence: 2 }], [rows[0], { ...rows[1], quality: 'bad' as const }],
      [rows[0], { ...rows[1], value: 0 }],
      [rows[0], { ...rows[1], server_time: new Date(now - 6000).toISOString() }],
    ]) expect(observedSpecificEnergy('SAG', bad, plant, now, true).state).toBe('unavailable');
    expect(observedSpecificEnergy('SAG', rows, plant, now + 16000, true).state).toBe('unavailable');
  });
});

describe('observed copper rate ratio', () => {
  it('uses aligned dry-solids rates and copper mass assays for each bank', () => {
    for (const asset of ['FL1', 'FL2'] as const) {
      const rows = [observation(`${asset}.feed`, 100), observation(`${asset}.concentrate`, 4),
        observation(`${asset}.feed_grade`, 1), observation(`${asset}.concentrate_grade`, 20)];
      expect(flotationCopperRecovery(asset, rows, plant, now)).toMatchObject({ state: 'available', percent: 80 });
    }
    expect(liveBalance(LIVE_BALANCES[4], [observation('FL2.feed', 100),
      observation('FL2.concentrate', 4), observation('FL2.tailings', 96)], plant, now))
      .toMatchObject({ state: 'available', residual: 0 });
  });
  it('adversarial: refuses missing, skewed, zero-grade and impossible copper ratios', () => {
    const rows = [observation('FL1.feed', 100), observation('FL1.concentrate', 4),
      observation('FL1.feed_grade', 1), observation('FL1.concentrate_grade', 20)];
    expect(flotationCopperRecovery('FL1', rows.slice(0, 3), plant, now).state).toBe('unavailable');
    expect(flotationCopperRecovery('FL1', rows.map((r, i) => i === 2 ? { ...r, sequence: 2 } : r), plant, now))
      .toEqual({ state: 'unavailable', reason: 'invalid' });
    expect(flotationCopperRecovery('FL1', rows.map((r, i) => i === 2 ? { ...r, value: 0 } : r), plant, now))
      .toEqual({ state: 'unavailable', reason: 'zero-feed' });
    expect(flotationCopperRecovery('FL1', rows.map((r, i) => i === 3 ? { ...r, value: 50 } : r), plant, now))
      .toEqual({ state: 'unavailable', reason: 'outside-range' });
    expect(flotationCopperRecovery('FL1', rows.map((r, i) => i === 3 ? { ...r, value: 101 } : r), plant, now).state)
      .toBe('unavailable');
  });
});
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
  it('rejects mixed snapshots even when their timestamps coincide', () => {
    const mixed = [{ ...solids[0], sequence: 2 }, ...solids.slice(1)];
    expect(liveBalance(LIVE_BALANCES[0], mixed, plant, now)).toEqual({ state: 'unavailable', reason: 'invalid' });
    expect(flotationMassPull(mixed, plant, now)).toEqual({ state: 'unavailable', reason: 'invalid' });
    expect(flotationReconciliation(mixed, plant, now)).toEqual({ state: 'unavailable', reason: 'invalid' });
    expect(flotationHuber(mixed, plant, now, [10, 2, 10])).toEqual({ state: 'unavailable', reason: 'invalid' });
    const water = [observation('PWT.in', 410), { ...observation('PWT.out', 420), sequence: 2 }];
    expect(liveBalance(LIVE_BALANCES[1], water, plant, now)).toEqual({ state: 'unavailable', reason: 'invalid' });
    for (const [asset, def] of [['CTH', LIVE_BALANCES[2]], ['TTH', LIVE_BALANCES[3]]] as const) {
      const rows = [observation(`${asset}.feed`, 100), { ...observation(`${asset}.underflow`, 50), sequence: 2 }];
      expect(liveBalance(def, rows, plant, now)).toEqual({ state: 'unavailable', reason: 'invalid' });
      expect(thickenerFlowRatio(asset, rows, plant, now)).toEqual({ state: 'unavailable', reason: 'invalid' });
    }
  });
});

describe('observed flotation mass pull', () => {
  it('uses dry concentrate and feed only, preserving their times and units', () => {
    expect(flotationMassPull(solids.slice(0, 2), plant, now)).toMatchObject({
      state: 'available', percent: 100 * 20 / 720, values: [720, 20], times: [now, now],
    });
    expect(flotationMassPull([solids[0], { ...solids[1], value: 0 }], plant, now))
      .toMatchObject({ state: 'available', percent: 0 });
  });

  it('refuses missing, stale, skewed, mismatched and out-of-range inputs', () => {
    expect(flotationMassPull([solids[0]], plant, now)).toEqual({ state: 'unavailable', reason: 'missing' });
    expect(flotationMassPull(solids, plant, now + 16000)).toEqual({ state: 'unavailable', reason: 'invalid' });
    expect(flotationMassPull([{ ...solids[0], value: 0 }, solids[1]], plant, now))
      .toEqual({ state: 'unavailable', reason: 'zero-feed' });
    expect(flotationMassPull([solids[0], { ...solids[1], value: 721 }], plant, now))
      .toEqual({ state: 'unavailable', reason: 'outside-range' });
    expect(flotationMassPull([solids[0], { ...solids[1], unit: 'm3/h' }], plant, now))
      .toEqual({ state: 'unavailable', reason: 'invalid' });
    expect(flotationMassPull([solids[0], { ...solids[1], server_time: new Date(now - 6000).toISOString() }], plant, now))
      .toEqual({ state: 'unavailable', reason: 'skew' });
  });
});

describe('observed flotation WLS', () => {
  it('matches the independent Python weighted solver on admissible reference cases', () => {
    for (const example of wlsReference.cases) {
      const rows = ['FL1.feed', 'FL1.concentrate', 'FL1.tailings']
        .map((id, index) => observation(id, example.measured[index]));
      const result = flotationReconciliation(rows, plant, now);
      if (!example.admissible) {
        expect(result).toEqual({ state: 'unavailable', reason: 'outside-domain' });
      } else {
        expect(result.state).toBe('available');
        if (result.state !== 'available') throw Error('Expected WLS estimate');
        result.estimates.forEach((value, i) => expect(value).toBeCloseTo(example.projected[i], 9));
        expect(result.estimates[0] - result.estimates[1] - result.estimates[2]).toBeCloseTo(0, 9);
        expect(result.measured).toEqual(example.measured);
      }
    }
  });

  it('adversarial: refuses missing and stale WLS observations without substituting estimates', () => {
    expect(flotationReconciliation(solids.slice(0, 2), plant, now))
      .toEqual({ state: 'unavailable', reason: 'missing' });
    expect(flotationReconciliation(solids, plant, now + 16000))
      .toEqual({ state: 'unavailable', reason: 'invalid' });
  });
});

describe('observed flotation Huber reconciliation', () => {
  it('refuses a solution that exceeds the iteration budget', () => {
    const rows = ['FL1.feed', 'FL1.concentrate', 'FL1.tailings']
      .map((id, i) => observation(id, [4045.502, 0.4541, 0.0456][i]));
    expect(flotationHuber(rows, plant, now, [0.2331, 0.2829, 0.2266]))
      .toEqual({ state: 'unavailable', reason: 'solver-unavailable' });
  });
  it('matches Python TASC with unequal uncertainties and conserves solids', () => {
    for (const example of huberReference) {
      const rows = ['FL1.feed', 'FL1.concentrate', 'FL1.tailings']
        .map((id, i) => observation(id, example.measured[i]));
      const result = flotationHuber(rows, plant, now, example.sigma);
      if (!example.admissible) {
        expect(result).toEqual({ state: 'unavailable', reason: 'outside-domain' });
      } else {
        if (result.state !== 'available') throw Error('Expected Huber estimate');
        result.estimates.forEach((v, i) => expect(v).toBeCloseTo(example.estimates[i], 7));
        expect(result.estimates[0] - result.estimates[1] - result.estimates[2]).toBeCloseTo(0, 7);
      }
    }
  });
  it('adversarial: refuses invalid uncertainties and unavailable observations', () => {
    for (const sigma of [[], [0, 1, 1], [NaN, 1, 1], [Infinity, 1, 1]]) {
      expect(flotationHuber(solids, plant, now, sigma)).toEqual({ state: 'unavailable', reason: 'uncertainty' });
    }
    expect(flotationHuber(solids.slice(1), plant, now, [1, 1, 1])).toEqual({ state: 'unavailable', reason: 'missing' });
    expect(flotationHuber(solids, plant, now + 16000, [1, 1, 1])).toEqual({ state: 'unavailable', reason: 'invalid' });
  });
});

describe('observed water boundary volume', () => {
  const sample = (time: number, inflow: number, outflow: number) => ({
    receivedAt: time,
    records: [observation('PWT.in', inflow), observation('PWT.out', outflow)].map(r => ({
      ...r, source_time: new Date(time).toISOString(), server_time: new Date(time).toISOString(),
      receipt_time: new Date(time).toISOString(),
    })),
  });
  it('integrates irregular samples with hours converted to seconds', () => {
    const samples = [sample(now - 5000, 3700, 100), sample(now - 3000, 7300, 100), sample(now, 3700, 100)];
    const result = waterBoundaryVolume(samples, plant, now);
    expect(result).toMatchObject({ state: 'available', start: now - 5000, end: now, samples: 3 });
    if (result.state === 'available') expect(result.volume).toBeCloseTo(7.5, 9);
  });
  it('adversarial: never bridges gaps, invalid samples or mixed time bases', () => {
    const a = sample(now - 8000, 3700, 100), b = sample(now, 3700, 100);
    expect(waterBoundaryVolume([a, b], plant, now).state).toBe('unavailable');
    const bad = sample(now - 1000, 3700, 100);
    bad.records[1].freshness_basis = 'source';
    expect(waterBoundaryVolume([sample(now - 2000, 3700, 100), bad, b], plant, now).state).toBe('unavailable');
    expect(waterBoundaryVolume([b, b], plant, now).state).toBe('unavailable');
    expect(waterBoundaryVolume([sample(now - 2000, 3700, 100), b], plant, now + 7000).state).toBe('unavailable');
    expect(waterBoundaryVolume([a, { receivedAt: now - 1000, records: [] }, b], plant, now).state).toBe('unavailable');
  });
});

describe('observed thickener boundary rates', () => {
  it('keeps concentrate and tailings rates separate and allows transient ratios above 100%', () => {
    const rows = [observation('CTH.feed', 20), observation('CTH.underflow', 18),
      observation('TTH.feed', 700), observation('TTH.underflow', 735)];
    expect(liveBalance(LIVE_BALANCES[2], rows, plant, now)).toMatchObject({ state: 'available', residual: 2 });
    expect(thickenerFlowRatio('CTH', rows, plant, now)).toEqual({ state: 'available', percent: 90 });
    const tailings = thickenerFlowRatio('TTH', rows, plant, now);
    expect(tailings.state).toBe('available');
    if (tailings.state === 'available') expect(tailings.percent).toBeCloseTo(105);
  });
  it('adversarial: refuses missing, stale, skewed and zero-feed thickener ratios', () => {
    const feed = observation('CTH.feed', 20), underflow = observation('CTH.underflow', 18);
    expect(thickenerFlowRatio('CTH', [feed], plant, now)).toEqual({ state: 'unavailable', reason: 'missing' });
    expect(thickenerFlowRatio('CTH', [feed, underflow], plant, now + 16000)).toEqual({ state: 'unavailable', reason: 'invalid' });
    expect(thickenerFlowRatio('CTH', [{ ...feed, value: 0 }, underflow], plant, now)).toEqual({ state: 'unavailable', reason: 'zero-feed' });
    expect(thickenerFlowRatio('CTH', [feed, { ...underflow, freshness_basis: 'source' }], plant, now))
      .toEqual({ state: 'unavailable', reason: 'invalid' });
    expect(thickenerFlowRatio('CTH', [feed, { ...underflow, server_time: new Date(now - 6000).toISOString() }], plant, now))
      .toEqual({ state: 'unavailable', reason: 'skew' });
  });
});
