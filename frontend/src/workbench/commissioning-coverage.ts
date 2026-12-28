import { gatewayEndpoint } from './gateway';

export const COVERAGE_MODELS = ['flotation_rougher', 'flotation_cleaner', 'milldem_sag', 'minehaul_trk', 'bedblend_rom'] as const;
export type CoverageModel = typeof COVERAGE_MODELS[number];
export type ModelCoverage = {
  required_tags: string[]; missing_tags: string[]; incompatible_basis_tags: string[];
  mixed_basis: boolean; configuration: 'not_required'|'configured'|'not_configured'|'invalid';
  declared_inputs_complete: boolean;
};
export type Coverage = Record<CoverageModel, ModelCoverage>;

export function validateCoverage(value: unknown, revision: string): Coverage {
  if (!value || typeof value !== 'object') throw new Error('Invalid coverage contract');
  const envelope = value as Record<string, unknown>;
  if (envelope.schema !== 'orebridge.gateway-coverage/v1' || envelope.scope !== 'declared_configuration_only'
    || envelope.graph_revision !== revision || !envelope.models || typeof envelope.models !== 'object') {
    throw new Error('Invalid coverage contract');
  }
  const models = envelope.models as Record<string, unknown>;
  const tags = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 32
    && v.every(tag => typeof tag === 'string' && /^[A-Za-z0-9_]+\.[A-Za-z0-9_]+$/.test(tag))
    && new Set(v).size === v.length;
  for (const id of COVERAGE_MODELS) {
    const row = models[id] as Partial<ModelCoverage> | undefined;
    if (!row || !tags(row.required_tags) || !row.required_tags.length || !tags(row.missing_tags)
      || !tags(row.incompatible_basis_tags) || typeof row.mixed_basis !== 'boolean'
      || typeof row.declared_inputs_complete !== 'boolean'
      || !['not_required','configured','not_configured','invalid'].includes(row.configuration ?? '')
      || [...row.missing_tags, ...row.incompatible_basis_tags].some(tag => !row.required_tags!.includes(tag))
      || row.declared_inputs_complete !== (!row.missing_tags.length && !row.incompatible_basis_tags.length
        && !row.mixed_basis && ['not_required','configured'].includes(row.configuration!))) {
      throw new Error('Invalid coverage contract');
    }
  }
  return models as Coverage;
}

export async function readGatewayCoverage(url: string, token: string, revision: string, signal: AbortSignal,
  fetcher: typeof fetch = fetch): Promise<Coverage> {
  gatewayEndpoint(url);
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort(); else signal.addEventListener('abort', abort, {once:true});
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetcher(`${url.replace(/\/$/, '')}/api/commissioning/coverage`, {
      headers: {Authorization: `Bearer ${token}`}, cache: 'no-store', signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Gateway HTTP ${response.status}`);
    return validateCoverage(await response.json(), revision);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}
