import type { components } from './contract.gen';
type Schemas = components['schemas'];
export type Text = { en: string; es: string };
export type Trace = Schemas['Trace'];
export type CaseManifest = Schemas['CaseManifest'];
export type CaseIndex = Schemas['CaseIndex'];
export type CaseIndexEntry = CaseIndex['cases'][number];
export type Readiness = Schemas['Readiness'];
export type ReadinessEntry = Readiness['contracts'][number];
export type ContractState = ReadinessEntry['state'];
export type Provenance = NonNullable<ReadinessEntry['provenance']>;
export type ReferencePlant = Schemas['PlantGraph'];
type ReferenceStream = ReferencePlant['streams'][number];
export type Stream = Omit<ReferenceStream, 'nominal' | 'delay_s' | 'water_m3_h'> & {
  nominal: number | null;
  delay_s: number | null;
  water_m3_h: number | null;
  observation_tag?: string;
};
export type Plant = Omit<ReferencePlant, 'provenance' | 'streams'> & {
  provenance: ReferencePlant['provenance'] | 'operator_supplied_unverified';
  streams: Stream[];
};
export type Asset = Plant['assets'][number];
export type EngineEvidence = Schemas['EngineEvidence'];
export type Observation = Schemas['Observation'];
export type LiveReconciliation = Schemas['LiveReconciliation'];
export type LiveHuber = Schemas['LiveHuber'];
export interface SiteSample { receivedAt:number; records:Observation[]; }
export type StateModel = Schemas['StateModel'];
export const SCHEMAS = { trace: 'orebridge.trace/v1', manifest: 'orebridge.manifest/v1', index: 'orebridge.index/v1', readiness: 'orebridge.readiness/v1' } as const;

export type Downstream = Schemas['Downstream'];
export type BenchmarkData = Schemas['Benchmark'];
export type BenchmarkAnalysis = Schemas['BenchmarkAnalysis'];
export type LearnedComparison = Schemas['LearnedComparison'];
