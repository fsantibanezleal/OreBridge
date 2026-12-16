import type { LiveReconciliation, Observation, Plant } from '../lib/contract.types';
import { flotationReconciliation } from './live-balance';

const TAGS = ['FL1.feed', 'FL1.concentrate', 'FL1.tailings'];

/** Admit server evidence only when it belongs to the currently usable snapshot. */
export function admitGatewayWls(value: unknown, records: Observation[], plant: Plant, now: number): LiveReconciliation | null {
  if (!value || typeof value !== 'object') return null;
  const a = value as LiveReconciliation;
  if (a.schema !== 'orebridge.live-wls/v1' || !a.engine ||
      a.engine.id !== 'orebridge.reference.weighted_reconcile' || typeof a.engine.version !== 'string' ||
      !a.engine.version || typeof a.engine.source_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(a.engine.source_sha256) ||
      a.unit !== 't/h' || !Array.isArray(a.tag_ids) || a.tag_ids.length !== 3 ||
      a.tag_ids.some((id, i) => id !== TAGS[i]) || !Array.isArray(a.times) ||
      !Array.isArray(a.measured) || !Array.isArray(a.estimates)) return null;
  if (a.state === 'unavailable') {
    return ['missing', 'invalid', 'skew', 'outside-domain', 'solver-unavailable'].includes(a.reason ?? '') && a.sequence === null &&
      !a.times.length && !a.measured.length && !a.estimates.length ? a : null;
  }
  if (a.state !== 'available' || a.reason !== null || !Number.isSafeInteger(a.sequence) ||
      a.times.length !== 3 || a.measured.length !== 3 || a.estimates.length !== 3) return null;
  const local = flotationReconciliation(records, plant, now);
  if (local.state !== 'available') return null;
  for (let i = 0; i < TAGS.length; i++) {
    const row = records.find(r => r.tag_id === TAGS[i]);
    const time = row?.freshness_basis === 'server' ? row.server_time : row?.source_time;
    if (!row || row.sequence !== a.sequence || a.times[i] !== time || a.measured[i] !== local.measured[i] ||
        !Number.isFinite(a.estimates[i]) || a.estimates[i] < 0 ||
        Math.abs(a.estimates[i] - local.estimates[i]) > 1e-8 * Math.max(1, Math.abs(local.estimates[i]))) return null;
  }
  return a;
}
