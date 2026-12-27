import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import trace from '../../../data/derived/PL-01/trace.json';
import engines from '../../../data/derived/engine-evidence.json';
import type { ViewState } from './views';
import { AssetInspector } from './AssetInspector';

describe('equipment inspector evidence', () => {
  it('keeps the crusher contact reference and its validation limits visible', () => {
    const state = { plant: graph, trace, engines, live: null, now: Date.now(), selected: 'CR1',
      step: 80, method: 'threshold' } as unknown as ViewState;
    const html = renderToString(<AssetInspector s={state} />);
    const reference = state.engines.records.find(r => r.id === 'crushdem')!;
    expect(html).toContain(reference.provenance);
    expect(html).toContain(reference.source_url);
    for (const metric of reference.metrics.filter(m => !m.path?.startsWith('contact_sweep.'))) {
      expect(html).toContain(metric.label);
    }
    expect(html).toContain('Normal contact');
    expect(html).toContain('Select an engine run');
  });
  it('shows every linked output and the declared freshness clock', () => {
    const now = Date.parse('2026-12-16T12:00:00Z');
    const live = [{ tag_id: 'FL1.feed', asset_id: 'FL1', unit: 't/h', value: 720,
      quality: 'good', sequence: 1, freshness_basis: 'server', source_time: '2026-12-16T11:57:00Z',
      server_time: new Date(now).toISOString(), receipt_time: new Date(now).toISOString() }];
    const state = { plant: graph, trace, engines, live, now, selected: 'FL1', step: 0, method: 'threshold' } as unknown as ViewState;
    const html = renderToString(<AssetInspector s={state} />);
    const reference = state.engines.records.find(r => r.id === 'CAOS_OreFlow')!;
    expect(html).toContain('server time');
    expect(html).toContain('0 s');
    expect(html).toContain(reference.source_url);
    for (const metric of reference.metrics) expect(html).toContain(metric.label);
  });
});
