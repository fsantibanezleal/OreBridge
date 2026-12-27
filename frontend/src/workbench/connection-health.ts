import type { Observation } from '../lib/contract.types';

export type ConnectionSample = {
  completedAt: number;
  durationMs: number;
  usable: number;
  total: number;
};

const WINDOW_MS = 30_000;
const MAX_SAMPLES = 301;

/** Bounded browser-side request evidence. No endpoint, token or raw values are retained. */
export function recordConnectionSample(samples: readonly ConnectionSample[], sample: ConnectionSample): ConnectionSample[] {
  if (!Number.isFinite(sample.completedAt) || !Number.isFinite(sample.durationMs) || sample.durationMs < 0
    || !Number.isSafeInteger(sample.usable) || !Number.isSafeInteger(sample.total)
    || sample.usable < 0 || sample.total < sample.usable) return [...samples];
  const previous = samples.filter(s => s.completedAt <= sample.completedAt && sample.completedAt - s.completedAt <= WINDOW_MS);
  return [...previous, sample].slice(-MAX_SAMPLES);
}

export function connectionHealth(samples: readonly ConnectionSample[], now: number, records: readonly Observation[]) {
  const recent = samples.filter(s => s.completedAt <= now && now - s.completedAt <= WINDOW_MS);
  const accepted = recent.filter(s => s.usable > 0);
  const span = recent.length > 1 ? recent[recent.length - 1].completedAt - recent[0].completedAt : 0;
  const good = records.filter(r => r.quality === 'good' && r.value !== null);
  const ages = good.flatMap(r => {
    const timestamp = r.freshness_basis === 'server' ? r.server_time : r.source_time;
    const time = timestamp ? Date.parse(timestamp) : NaN;
    return Number.isFinite(time) && time <= now ? [now - time] : [];
  });
  return {
    requests: recent.length,
    failed: recent.length - accepted.length,
    acceptedPerSecond: span > 0 ? (accepted.length - (recent[0].usable > 0 ? 1 : 0)) * 1000 / span : null,
    lastDurationMs: recent.at(-1)?.durationMs ?? null,
    lastAcceptedAt: accepted.at(-1)?.completedAt ?? null,
    usable: good.length,
    total: records.length,
    oldestAgeMs: ages.length ? Math.max(...ages) : null,
  };
}
