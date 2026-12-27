import type { LiveHuber, LiveReconciliation, Observation, Plant } from '../lib/contract.types';
import { flotationHuber, flotationReconciliation } from './live-balance';

const tags = (asset: 'FL1' | 'FL2') => [`${asset}.feed`, `${asset}.concentrate`, `${asset}.tailings`];

/** Admit server evidence only when it belongs to the currently usable snapshot. */
export function admitGatewayWls(value: unknown, records: Observation[], plant: Plant, now: number, asset: 'FL1' | 'FL2' = 'FL1'): LiveReconciliation | null {
  const TAGS = tags(asset);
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
  const local = flotationReconciliation(records, plant, now, asset);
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

export function admitGatewayHuber(value: unknown, sigma: readonly number[], records: Observation[], plant: Plant, now: number, asset: 'FL1' | 'FL2' = 'FL1'): LiveHuber | null {
  const TAGS = tags(asset);
  if (!value || typeof value !== 'object' || sigma.length !== 3 ||
      sigma.some(v => !Number.isFinite(v) || v < 1e-6 || v > 1e6)) return null;
  const a = value as LiveHuber;
  if (a.schema !== 'orebridge.live-huber/v1' || !a.engine || a.engine.id !== 'orebridge.reference.robust_reconcile' ||
      typeof a.engine.version !== 'string' || !a.engine.version || typeof a.engine.source_sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(a.engine.source_sha256) || a.unit !== 't/h' || a.delta !== 1.5 ||
      !Array.isArray(a.sigma) || a.sigma.length !== 3 || a.sigma.some((v, i) => v !== sigma[i]) ||
      !Array.isArray(a.tag_ids) || a.tag_ids.length !== 3 || a.tag_ids.some((v, i) => v !== TAGS[i]) ||
      !Array.isArray(a.times) || !Array.isArray(a.measured) || !Array.isArray(a.estimates) || !Array.isArray(a.scores) ||
      !Number.isInteger(a.iterations) || a.iterations < 0 || a.iterations > 30 || typeof a.converged !== 'boolean') return null;
  if (a.state === 'unavailable') {
    return ['missing', 'invalid', 'skew', 'outside-domain', 'solver-unavailable'].includes(a.reason ?? '') &&
      a.sequence === null && !a.times.length && !a.measured.length && !a.estimates.length && !a.scores.length &&
      a.iterations === 0 && !a.converged ? a : null;
  }
  if (a.state !== 'available' || a.reason !== null || !a.converged || !Number.isSafeInteger(a.sequence) || a.iterations < 1 ||
      a.times.length !== 3 || a.measured.length !== 3 || a.estimates.length !== 3 || a.scores.length !== 3) return null;
  const local = flotationHuber(records, plant, now, sigma, asset);
  if (local.state !== 'available') return null;
  for (let i = 0; i < 3; i++) {
    const row = records.find(r => r.tag_id === TAGS[i]);
    const time = row?.freshness_basis === 'server' ? row.server_time : row?.source_time;
    if (!row || row.sequence !== a.sequence || a.times[i] !== time || a.measured[i] !== local.measured[i] ||
        !Number.isFinite(a.estimates[i]) || a.estimates[i] < 0 || !Number.isFinite(a.scores[i]) || a.scores[i] < 0 ||
        Math.abs(a.estimates[i] - local.estimates[i]) > 1e-6 * Math.max(1, Math.abs(local.estimates[i])) ||
        Math.abs(a.scores[i] - local.scores[i]) > 1e-6 * Math.max(1, Math.abs(local.scores[i]))) return null;
  }
  return a;
}
