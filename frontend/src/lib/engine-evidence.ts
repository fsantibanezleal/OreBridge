import type { EngineEvidence } from './contract.types';

export function countEngineEvidence(evidence: Pick<EngineEvidence, 'records'>) {
  return evidence.records.reduce(
    (counts, record) => {
      if (record.lane === 'executed_model') counts.packageRuns += 1;
      if (record.lane === 'upstream_replay') counts.pinnedArtifacts += 1;
      return counts;
    },
    { packageRuns: 0, pinnedArtifacts: 0 },
  );
}
