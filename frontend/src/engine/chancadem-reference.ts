import lock from '../../../data/sources/engines.lock.json';
import type { EngineEvidence, Observation, Plant } from '../lib/contract.types';
import { liveValue } from '../workbench/model';

const VERSION = lock.sources.find(s => s.id === 'CAOS_ChancaDEM')!.version;
const COMMIT = 'f767a1434cbfcf1599374787faf5ef986a802d5b';
const SHA256 = '63418c158cdfc7d8ebd32ffcb751d3fb8e5d12c1a4d5629f4a31e3ec021cebc2';
const SOURCE = `https://github.com/fsantibanezleal/CAOS_ChancaDEM/blob/${COMMIT}/data/derived/G01/trace.json`;

/** Compare a confirmed site power measurement with one immutable model case. */
export function chancademPower(evidence: EngineEvidence, records: Observation[], plant: Plant, now: number, confirmed: boolean) {
  return compareMetric(evidence, records, plant, now, confirmed, 'summary.power_kw', 'CR1.power', 'kW', 145.403);
}

/** Compare measured product P80 with the pinned case on a confirmed sizing basis. */
export function chancademP80(evidence: EngineEvidence, records: Observation[], plant: Plant, now: number, confirmed: boolean) {
  return compareMetric(evidence, records, plant, now, confirmed, 'summary.p80_mm', 'CR1.p80', 'mm', 153.599);
}

function compareMetric(evidence: EngineEvidence, records: Observation[], plant: Plant, now: number,
  confirmed: boolean, path: string, tag: string, unit: string, expected: number) {
  if (!confirmed) return { state: 'unavailable', reason: 'basis' } as const;
  const refs = evidence.records.filter(r => r.id === 'CAOS_ChancaDEM' && r.asset_id === 'CR1');
  const ref = refs[0];
  if (refs.length !== 1 || ref.lane !== 'upstream_replay' || ref.version !== VERSION ||
      ref.commit !== COMMIT || ref.source_sha256 !== SHA256 || ref.source_url !== SOURCE) {
    return { state: 'unavailable', reason: 'reference' } as const;
  }
  const metrics = ref.metrics.filter(m => m.path === path);
  if (metrics.length !== 1 || metrics[0].unit !== unit || metrics[0].value !== expected) {
    return { state: 'unavailable', reason: 'reference' } as const;
  }
  const matches = records.filter(r => r.tag_id === tag);
  if (matches.length !== 1 || matches[0].asset_id !== 'CR1' || matches[0].unit !== unit) {
    return { state: 'unavailable', reason: 'observation' } as const;
  }
  const record = matches[0];
  const measured = liveValue(record, now, plant);
  if (measured === null) return { state: 'unavailable', reason: 'observation' } as const;
  const time = record.freshness_basis === 'server' ? record.server_time! : record.source_time;
  return { state: 'available', measured, reference: metrics[0].value, delta: measured - metrics[0].value,
    time, sequence: record.sequence, source: SOURCE, sha256: SHA256 } as const;
}
