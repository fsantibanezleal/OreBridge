import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countEngineEvidence } from './engine-evidence';
import type { EngineEvidence } from './contract.types';

describe('engine evidence inventory', () => {
  it('counts executable package integrations and immutable companion artifacts by evidence lane', () => {
    const evidence = JSON.parse(
      readFileSync(new URL('../../../data/derived/engine-evidence.json', import.meta.url), 'utf8'),
    ) as EngineEvidence;

    expect(countEngineEvidence(evidence)).toEqual({ packageRuns: 5, pinnedArtifacts: 10 });
  });
});
