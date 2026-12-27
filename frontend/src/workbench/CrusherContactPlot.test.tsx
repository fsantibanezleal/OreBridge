import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import evidence from '../../../data/derived/engine-evidence.json';
import type { EngineEvidence } from '../lib/contract.types';
import { contactSweep, CrusherContactPlot } from './CrusherContactPlot';

const record = (evidence as EngineEvidence).records.find(r => r.id === 'crushdem')!;

describe('crusher contact sweep', () => {
  it('plots the five executed cases in order and exposes the selected result', () => {
    expect(contactSweep(record).map(p => p.restitution)).toEqual([.2, .35, .5, .7, .9]);
    const html = renderToString(<CrusherContactPlot record={record} />);
    expect(html).toContain('Requested restitution versus computed rebound');
    expect(html).toContain('type="range"');
    expect(html).toContain('0.50');
  });
  it('adversarial: rejects unbound, duplicate and malformed sweep data', () => {
    expect(contactSweep({ ...record, asset_id: 'FL1' })).toEqual([]);
    const point = record.metrics.find(m => m.path?.startsWith('contact_sweep.'))!;
    expect(contactSweep({ ...record, metrics: [...record.metrics, point] })).toEqual([]);
    expect(contactSweep({ ...record, metrics: [...record.metrics, { ...point, path: 'contact_sweep.bad' }] })).toEqual([]);
    expect(contactSweep({ ...record, metrics: record.metrics.map(m => m === point ? { ...m, value: NaN } : m) })).toEqual([]);
  });
});
