import type { LiveHuber, LiveReconciliation, Observation, Plant } from '../lib/contract.types';
import type { components, paths } from '../lib/contract.gen';

export const GATEWAY_REQUEST_TIMEOUT_MS = 5_000;

export type GatewayConnectionState = 'disconnected' | 'connecting' | 'connected' | 'unavailable';
export type GatewayConnectionEvent = 'connect' | 'accepted-snapshot' | 'request-failed' | 'disconnect';

/** Only the latest pending layout request may change the connection state. */
export class GatewayConnectionAttempts {
  private controller: AbortController | null = null;

  begin(): AbortSignal {
    this.cancel();
    this.controller = new AbortController();
    return this.controller.signal;
  }

  isCurrent(signal: AbortSignal): boolean {
    return this.controller?.signal === signal && !signal.aborted;
  }

  finish(signal: AbortSignal): void {
    if (this.isCurrent(signal)) this.controller = null;
  }

  cancel(): void {
    this.controller?.abort();
    this.controller = null;
  }
}

/** Browsers intentionally hide the precise cause of fetch failures. */
export function gatewayErrorCode(error: unknown): string {
  if (error instanceof TypeError && /fetch|network|load failed/i.test(error.message)) return 'network-unavailable';
  if (error instanceof Error && error.name === 'AbortError') return 'request-timeout';
  return String(error);
}

export function gatewayErrorLabel(error: string, language: 'en' | 'es'): string {
  if (error === 'network-unavailable') return language === 'es'
    ? 'El navegador no pudo acceder a la pasarela. Revise la URL, TLS, CORS y el permiso de acceso a la red local del navegador.'
    : 'The browser could not reach the gateway. Check the URL, TLS, CORS and the browser local-network access permission.';
  if (error === 'request-timeout') return language === 'es'
    ? 'La solicitud a la pasarela excedió el tiempo límite.'
    : 'The gateway request timed out.';
  return error;
}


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
  cleaner_analysis?: LiveReconciliation;
  cleaner_huber?: LiveHuber;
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
  timeoutMs?: number; fetcher?: typeof fetch; includeAnalysis?: boolean; huberSigma?: readonly number[]; cleanerSigma?: readonly number[];
};

export function gatewayEndpoint(url: string) {
  const endpoint = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && local)) {
    throw new Error('HTTPS gateway or local test endpoint required');
  }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('Gateway URL must not contain credentials, query parameters or a fragment');
  }
  return endpoint;
}

export type SiteLayout = components['schemas']['SiteLayout'];

/** Validate the entire overlay before applying any geometry. */
export function validateSiteLayout(value: unknown, plant: Plant): SiteLayout {
  if (!value || typeof value !== 'object') throw new Error('Invalid site layout');
  const layout = value as SiteLayout;
  if (layout.schema !== 'orebridge.site-layout/v1' || layout.graph_id !== plant.id
    || layout.graph_revision !== plant.revision || layout.provenance !== 'operator_supplied_unverified'
    || typeof layout.site_label !== 'string' || !layout.site_label.trim() || layout.site_label.length > 120
    || !Array.isArray(layout.assets) || layout.assets.length !== plant.assets.length) throw new Error('Site layout identity mismatch');
  const remaining = new Set(plant.assets.map(asset => asset.id));
  for (const asset of layout.assets) {
    if (!asset || !remaining.delete(asset.id)) throw new Error('Invalid site layout asset');
    for (const key of ['position', 'size'] as const) {
      const vector = asset[key];
      if (!Array.isArray(vector) || vector.length !== 3 || vector.some(v =>
        typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1_000_000 || (key === 'size' && v <= 0))) {
        throw new Error('Invalid site layout geometry');
      }
    }
  }
  if (remaining.size) throw new Error('Incomplete site layout');
  return layout;
}

export function applySiteLayout(plant: Plant, layout: SiteLayout): Plant {
  validateSiteLayout(layout, plant);
  const byId = new Map(layout.assets.map(asset => [asset.id, asset]));
  return {...plant, assets: plant.assets.map(asset => {
    const geometry = byId.get(asset.id)!;
    return {...asset, position: geometry.position, size: geometry.size};
  })};
}

export async function readGatewayLayout({url, token, signal, fetcher = fetch}: Pick<GatewayRequest, 'url'|'token'|'signal'|'fetcher'>,
  plant: Plant): Promise<SiteLayout | null> {
  gatewayEndpoint(url);
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, {once:true});
  const timeout = setTimeout(() => controller.abort(), GATEWAY_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetcher(`${url.replace(/\/$/, '')}/api/site-layout`, {
      headers: {Authorization: `Bearer ${token}`}, signal: controller.signal, cache: 'no-store',
    });
    if (response.status === 404) {
      const body = await response.json() as {detail?: string};
      if (body.detail === 'site_layout_not_configured') return null;
    }
    if (!response.ok) throw new Error(`Gateway HTTP ${response.status}`);
    return validateSiteLayout(await response.json(), plant);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export type HistoryEnvelope = paths['/api/history/{tag_id}']['get']['responses'][200]['content']['application/json'];
export type AlarmSnapshot = components['schemas']['AlarmSnapshot'];

/** Use the gateway's receipt clock for history bounds after a validated snapshot. */
export function historyWindowFromReceipt(receipt: string, now: number): {start: Date; end: Date} {
  const end = Date.parse(receipt);
  if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(receipt) || !Number.isFinite(end) || !Number.isFinite(now)
    || end > now + 2000 || now - end > 15000) {
    throw new Error('Gateway receipt time unavailable or stale');
  }
  return {start:new Date(end - 3600000), end:new Date(end)};
}

export async function readGatewayAlarms({url, token, graphRevision, signal, fetcher = fetch, assetIds}: GatewayRequest & {
  assetIds: ReadonlySet<string>;
}): Promise<AlarmSnapshot> {
  gatewayEndpoint(url);
  const request = new AbortController();
  const forwardAbort = () => request.abort(signal?.reason);
  if (signal?.aborted) forwardAbort();
  else signal?.addEventListener('abort', forwardAbort, {once:true});
  const timeout = setTimeout(() => request.abort(), GATEWAY_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetcher(`${url.replace(/\/$/, '')}/api/alarms`, {
      headers: {Authorization:`Bearer ${token}`}, signal:request.signal, cache:'no-store',
    });
    if (!response.ok) throw new Error(`Gateway HTTP ${response.status}`);
    const p = await response.json() as Partial<AlarmSnapshot> | null;
    if (!p || p.schema !== 'orebridge.alarms/v1' || p.source !== 'site-opc-ua' || p.graph_revision !== graphRevision
      || !['unconfigured','observing','degraded'].includes(p.state ?? '') || typeof p.incomplete !== 'boolean'
      || !['unconfigured','pending','complete','unavailable'].includes(p.refresh ?? '')
      || (!p.incomplete && (p.refresh !== 'complete' || p.state !== 'observing'))
      || (p.state === 'unconfigured' && (p.refresh !== 'unconfigured' || !p.incomplete))
      || (p.state === 'unconfigured' ? p.since !== null : !Number.isFinite(Date.parse(p.since ?? '')))
      || !Array.isArray(p.events) || p.events.length > 256 || (p.state === 'unconfigured' && p.events.length > 0)) {
      throw new Error('Alarm contract mismatch');
    }
    const seen = new Set<string>();
    for (const e of p.events) {
      if (!e || !/^[0-9a-f]{64}$/.test(e.id) || seen.has(e.id) || !assetIds.has(e.asset_id)
        || !Number.isFinite(Date.parse(e.time)) || Date.parse(e.time) > Date.now()+2000
        || typeof e.active !== 'boolean' || !Number.isInteger(e.severity) || e.severity < 0 || e.severity > 1000
        || !['good','bad','unknown'].includes(e.quality) || typeof e.message !== 'string' || e.message.length > 512) {
        throw new Error('Invalid alarm event');
      }
      seen.add(e.id);
    }
    return p as AlarmSnapshot;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

export async function readGatewayHistory({ url, token, graphRevision, signal, fetcher = fetch,
  timeoutMs = GATEWAY_REQUEST_TIMEOUT_MS, tagId, assetId, unit, minimum, maximum, freshnessBasis, start, end }: GatewayRequest & {
  tagId: string; assetId: string; unit: string; minimum: number; maximum?: number; freshnessBasis: 'source' | 'server'; start: Date; end: Date;
}): Promise<HistoryEnvelope> {
  gatewayEndpoint(url);
  const duration = end.getTime() - start.getTime();
  if (!Number.isFinite(duration) || duration <= 0 || duration > 3600000 || !['source','server'].includes(freshnessBasis)
    || !Number.isFinite(timeoutMs) || timeoutMs <= 0 || !Number.isFinite(minimum)
    || (maximum !== undefined && (!Number.isFinite(maximum) || maximum < minimum))) {
    throw new Error('Invalid history window');
  }
  const request = new AbortController();
  const forwardAbort = () => request.abort(signal?.reason);
  if (signal?.aborted) forwardAbort();
  else signal?.addEventListener('abort', forwardAbort, { once: true });
  const timeout = setTimeout(() => request.abort(new DOMException('History request timed out', 'TimeoutError')), timeoutMs);
  try {
    const query = new URLSearchParams({ start: start.toISOString(), end: end.toISOString(), limit: '500' });
    const response = await fetcher(`${url.replace(/\/$/, '')}/api/history/${encodeURIComponent(tagId)}?${query}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: request.signal, cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Gateway HTTP ${response.status}`);
    const p = await response.json() as Partial<HistoryEnvelope> | null;
    if (!p || p.schema !== 'orebridge.history/v1' || p.source !== 'site-opc-ua' || p.graph_revision !== graphRevision
      || p.tag_id !== tagId || p.asset_id !== assetId || p.unit !== unit || p.freshness_basis !== freshnessBasis
      || p.start !== start.toISOString().replace(/Z$/, '+00:00') && Date.parse(p.start ?? '') !== start.getTime()
      || p.end !== end.toISOString().replace(/Z$/, '+00:00') && Date.parse(p.end ?? '') !== end.getTime()
      || typeof p.truncated !== 'boolean' || !Array.isArray(p.samples) || p.samples.length > 500) {
      throw new Error('History contract mismatch');
    }
    let previous = -Infinity;
    for (const sample of p.samples) {
      const time = Date.parse(sample?.time);
      if (!Number.isFinite(time) || time < start.getTime() || time > end.getTime() || time <= previous
        || !(sample.quality === 'good' && typeof sample.value === 'number' && Number.isFinite(sample.value)
          && sample.value >= minimum && (maximum === undefined || sample.value <= maximum)
          || sample.quality === 'bad' && sample.value === null)) throw new Error('Invalid history sample');
      previous = time;
    }
    return p as HistoryEnvelope;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

export async function readGatewaySnapshot({
  url,
  token,
  graphRevision,
  signal,
  timeoutMs = GATEWAY_REQUEST_TIMEOUT_MS,
  fetcher = fetch,
  includeAnalysis = true,
  huberSigma, cleanerSigma,
}: GatewayRequest): Promise<SnapshotEnvelope> {
  gatewayEndpoint(url);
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
    if (cleanerSigma && (cleanerSigma.length !== 3 || cleanerSigma.some(v => !Number.isFinite(v) || v < 1e-6 || v > 1e6))) throw new Error('Invalid cleaner uncertainty');
    const query = new URLSearchParams();
    if (includeAnalysis) {
      query.set('analysis', 'flotation');
      if (huberSigma) query.set('sigma', huberSigma.join(','));
      if (cleanerSigma) query.set('cleaner_sigma', cleanerSigma.join(','));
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
