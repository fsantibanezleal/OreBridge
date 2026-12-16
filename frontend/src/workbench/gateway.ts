import type { LiveHuber, LiveReconciliation, Observation } from '../lib/contract.types';

export const GATEWAY_REQUEST_TIMEOUT_MS = 5_000;

export type GatewayConnectionState = 'disconnected' | 'connecting' | 'connected' | 'unavailable';
export type GatewayConnectionEvent = 'connect' | 'accepted-snapshot' | 'request-failed' | 'disconnect';

export function gatewayConnectionTransition(_current: GatewayConnectionState, event: GatewayConnectionEvent): GatewayConnectionState {
  const next: Record<GatewayConnectionEvent, GatewayConnectionState> = {
    connect: 'connecting',
    'accepted-snapshot': 'connected',
    'request-failed': 'unavailable',
    disconnect: 'disconnected',
  };
  return next[event];
}

/** Call only after semantic, time and quality validation of the snapshot. */
export function snapshotConnectionEvent(records: Observation[]): GatewayConnectionEvent {
  return records.some(record => record.quality === 'good' && record.value !== null)
    ? 'accepted-snapshot' : 'request-failed';
}

export function gatewayConnectionLabel(state: GatewayConnectionState, language: 'en' | 'es'): string {
  const labels: Record<GatewayConnectionState, { en: string; es: string }> = {
    disconnected: { en: 'Synthetic reference', es: 'Referencia sintética' },
    connecting: { en: 'Connecting to read-only source', es: 'Conectando a fuente de solo lectura' },
    connected: { en: 'Read-only plant source', es: 'Fuente de planta de solo lectura' },
    unavailable: { en: 'Source unavailable', es: 'Fuente no disponible' },
  };
  return labels[state][language];
}

type SnapshotEnvelope = {
  schema: 'orebridge.observations/v1';
  source: 'site-opc-ua';
  graph_revision: string;
  records: Observation[];
  analysis?: LiveReconciliation;
  huber?: LiveHuber;
};

function isEnvelope(value: unknown): value is SnapshotEnvelope {
  if (value === null || typeof value !== 'object') return false;
  const snapshot = value as Record<string, unknown>;
  return snapshot.schema === 'orebridge.observations/v1'
    && snapshot.source === 'site-opc-ua'
    && typeof snapshot.graph_revision === 'string'
    && Array.isArray(snapshot.records);
}

type GatewayRequest = {
  url: string; token: string; graphRevision: string; signal?: AbortSignal;
  timeoutMs?: number; fetcher?: typeof fetch; includeAnalysis?: boolean; huberSigma?: readonly number[];
};

export async function readGatewaySnapshot({
  url,
  token,
  graphRevision,
  signal,
  timeoutMs = GATEWAY_REQUEST_TIMEOUT_MS,
  fetcher = fetch,
  includeAnalysis = true,
  huberSigma,
}: GatewayRequest): Promise<SnapshotEnvelope> {
  const endpoint = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && local)) {
    throw new Error('HTTPS gateway or local test endpoint required');
  }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('Gateway URL must not contain credentials, query parameters or a fragment');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('Invalid gateway request timeout');

  const request = new AbortController();
  const forwardAbort = () => request.abort(signal?.reason);
  if (signal?.aborted) forwardAbort();
  else signal?.addEventListener('abort', forwardAbort, { once: true });
  const timeout = setTimeout(() => {
    request.abort(new DOMException('Gateway request timed out', 'TimeoutError'));
  }, timeoutMs);

  try {
    if (huberSigma && (huberSigma.length !== 3 || huberSigma.some(v => !Number.isFinite(v) || v < 1e-6 || v > 1e6))) {
      throw new Error('Invalid Huber uncertainty');
    }
    const query = new URLSearchParams();
    if (includeAnalysis) {
      query.set('analysis', 'flotation');
      if (huberSigma) query.set('sigma', huberSigma.join(','));
    }
    const response = await fetcher(`${url.replace(/\/$/, '')}/api/observations${query.size ? `?${query}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: request.signal,
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Gateway HTTP ${response.status}`);
    const payload: unknown = await response.json();
    if (!isEnvelope(payload) || payload.graph_revision !== graphRevision) {
      throw new Error('Observation contract mismatch');
    }
    return payload;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

/** Compatibility helper for consumers that only need observations. */
export async function readGatewayObservations(request: GatewayRequest): Promise<Observation[]> {
  return (await readGatewaySnapshot({ ...request, includeAnalysis: false })).records;
}
