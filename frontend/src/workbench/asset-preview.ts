import type { Observation, Plant, Trace } from '../lib/contract.types';
import { evidenceStep, liveValue, snapshotValue } from './model';

export interface PreviewReading {
  id: string; label: { en: string; es: string }; unit: string; value: number | null;
  time: string | number | null; basis: 'source' | 'server' | 'replay';
}

/** Keep observed and replay evidence separate, including missing channels. */
export function assetPreviewReadings(plant: Plant, trace: Trace, assetId: string, step: number,
  method: string, live: Observation[] | null, now: number): PreviewReading[] {
  return plant.tags.filter(tag => tag.asset_id === assetId).map(tag => {
    if (live !== null) {
      const record = live.find(row => row.tag_id === tag.tag_id && row.asset_id === assetId);
      const value = record ? liveValue(record, now, plant) : null;
      const basis = record?.freshness_basis === 'server' ? 'server' : 'source';
      return { id:tag.tag_id, label:tag.label, unit:tag.unit, value, basis,
        time:value === null || !record ? null : basis === 'server' ? record.server_time : record.source_time };
    }
    const channel = trace.channels.findIndex(row => row.asset_id === assetId && row.id === tag.tag_id);
    const at = channel < 0 ? -1 : evidenceStep(trace, step, method, channel);
    const value = channel < 0 ? null : snapshotValue(trace, step, method, channel);
    return { id:tag.tag_id, label:tag.label, unit:tag.unit, value, basis:'replay',
      time:value === null || at < 0 ? null : trace.time_s[at] ?? null };
  });
}
