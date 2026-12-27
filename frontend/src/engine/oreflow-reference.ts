import type { EngineEvidence, Observation, Plant } from '../lib/contract.types';
import { flotationCopperRecovery, flotationMassPull } from './live-balance';
import lock from '../../../data/sources/engines.lock.json';

const COMMIT = 'f5cc0ed6c0545f28df6ff1a110fc79285989bc5d';
const SHA256 = '30276390310ac5b75bc505a8a7d47a936bbc16ee4389679e97af12673f958f4e';
const PATHS = ['variants.0.trace.metrics.throughput_tph', 'variants.0.trace.metrics.concentrate_tph'];
export const OREFLOW_VERSION = lock.sources.find(s => s.id === 'CAOS_OreFlow')!.version;

/** Compare a site-confirmed dry-solids basis with an immutable upstream example.
 * This is a reference comparison, never a site prediction or model execution.
 */
export function oreflowReference(evidence: EngineEvidence, records: Observation[], plant: Plant, now: number, confirmed: boolean) {
  if (!confirmed) return { state: 'unavailable', reason: 'basis' } as const;
  const matches = evidence.records.filter(r => r.id === 'CAOS_OreFlow' && r.asset_id === 'FL1');
  if (matches.length !== 1) return { state: 'unavailable', reason: 'reference' } as const;
  const ref = matches[0];
  if (ref.lane !== 'upstream_replay' || ref.version !== OREFLOW_VERSION || ref.commit !== COMMIT || ref.source_sha256 !== SHA256 ||
      ref.source_url !== `https://github.com/fsantibanezleal/CAOS_OreFlow/blob/${COMMIT}/data/derived/cases/copper_porphyry_soft.json`) {
    return { state: 'unavailable', reason: 'reference' } as const;
  }
  const metrics = PATHS.map(path => ref.metrics.filter(m => m.path === path && m.unit === 't/h' && Number.isFinite(m.value) && m.value >= 0));
  if (metrics.some(m => m.length !== 1) || ref.metrics.filter(m => PATHS.includes(m.path ?? '')).length !== 2 ||
      metrics[0][0].value !== 720 || metrics[1][0].value !== 18.599141) {
    return { state: 'unavailable', reason: 'reference' } as const;
  }
  const observed = flotationMassPull(records, plant, now);
  if (observed.state !== 'available') return { state: 'unavailable', reason: 'observations' } as const;
  const sequences = ['FL1.feed', 'FL1.concentrate'].map(id => records.find(r => r.tag_id === id)?.sequence);
  if (!Number.isSafeInteger(sequences[0]) || sequences[0] !== sequences[1]) return { state: 'unavailable', reason: 'observations' } as const;
  const reference = metrics.map(m => m[0].value);
  const referencePull = 100 * reference[1] / reference[0];
  if (!Number.isFinite(referencePull) || referencePull > 100) return { state: 'unavailable', reason: 'reference' } as const;
  return { state: 'available', measured: observed.values, reference, times: observed.times, sequence: sequences[0]!,
    measuredPull: observed.percent, referencePull, source: ref.source_url, commit: COMMIT, sha256: SHA256 } as const;
}

/** Compare the observed copper-rate ratio with the pinned OreFlow case. */
export function oreflowRecoveryReference(evidence: EngineEvidence, records: Observation[], plant: Plant, now: number, confirmed: boolean) {
  const reference = oreflowReference(evidence, records, plant, now, confirmed);
  if (reference.state !== 'available') return reference;
  const record = evidence.records.find(r => r.id === 'CAOS_OreFlow' && r.asset_id === 'FL1')!;
  const metrics = record.metrics.filter(m => m.path === 'variants.0.trace.metrics.recovery_pct');
  if (metrics.length !== 1 || metrics[0].unit !== '%' || metrics[0].value !== 92.2126193) {
    return { state: 'unavailable', reason: 'reference' } as const;
  }
  const observed = flotationCopperRecovery('FL1', records, plant, now);
  if (observed.state !== 'available') return { state: 'unavailable', reason: 'observations' } as const;
  return { state: 'available', measured: observed.percent, reference: metrics[0].value,
    delta: observed.percent - metrics[0].value, times: observed.times, source: reference.source,
    sha256: reference.sha256 } as const;
}
