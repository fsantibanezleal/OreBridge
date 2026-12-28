import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import type { Observation, Plant } from '../lib/contract.types';
import { SiteTrendStatus } from './SiteTrendStatus';

const plant = graph as Plant;
const now = Date.parse('2026-10-31T12:00:00Z');
const record: Observation = {
  tag_id: 'ROM.feed', asset_id: 'ROM', unit: 't/h', value: 720, quality: 'good', sequence: 1,
  source_time: null, server_time: '2026-10-31T12:00:00Z', receipt_time: '2026-10-31T12:00:00Z', freshness_basis: 'server',
};
const render = (row?: Observation, at = now, lang: 'en' | 'es' = 'en') =>
  renderToStaticMarkup(<SiteTrendStatus record={row} plant={plant} now={at} unit="t/h" lang={lang}/>);

describe('connected trend evidence', () => {
  it('shows the actual server clock without inventing a source timestamp', () => {
    const html = render(record);
    expect(html).toContain('720 t/h');
    expect(html).toContain('Server confirmation');
    expect(html).toContain(record.receipt_time);
    expect(html).toContain('0 s');
  });
  it('adversarial: withholds expired or rejected values while retaining the reason and clock', () => {
    expect(render(record, now + 16000)).toContain('Unavailable');
    const html = render({ ...record, value: null, quality: 'bad', rejection_reason: 'stale' }, now, 'es');
    expect(html).toContain('No disponible');
    expect(html).toContain('Mala');
    expect(html).toContain('Confirmación del servidor');
    expect(html).toContain('vencida');
    expect(html).not.toContain('720 t/h');
    expect(render()).toContain('No current observation');
  });
});
