import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import evidence from '../../../data/derived/engine-evidence.json';
import plant from '../../../data/derived/plant.json';
import type { EngineEvidence, Plant } from '../lib/contract.types';
import { anglePoint, millChargeAngles, MillChargeAngles } from './MillChargeAngles';
import { ComponentSection } from './ComponentSection';
import type { ViewState } from './views';

const engines = evidence as EngineEvidence;
const record = engines.records.find(r => r.id === 'milldem')!;

describe('MillDEM charge evidence', () => {
  it('projects signed angles from the downward vertical and shows the pinned result', () => {
    expect(millChargeAngles(record)).toEqual({ toe: -64.1677214, shoulder: 43.2086763 });
    expect(anglePoint(0, 90)).toEqual([180, 225]);
    expect(anglePoint(90, 90)[0]).toBeCloseTo(270);
    expect(anglePoint(-90, 90)[0]).toBeCloseTo(90);
    const html = renderToString(<MillChargeAngles record={record} />);
    expect(html).toContain('10th and 90th percentiles');
    expect(html).toContain('Toe and shoulder angles from downward vertical');
  });

  it('adversarial: refuses mismatched, duplicate and nonfinite angle evidence', () => {
    expect(millChargeAngles({ ...record, asset_id: 'BAL' })).toBeNull();
    expect(millChargeAngles({ ...record, version: 'other' })).toBeNull();
    expect(millChargeAngles({ ...record, metrics: [...record.metrics, record.metrics[0]] })).toBeNull();
    expect(millChargeAngles({ ...record, metrics: record.metrics.map(m => ({ ...m, value: NaN })) })).toBeNull();
    expect(millChargeAngles({ ...record, metrics: record.metrics.map(m => ({ ...m, unit: 'rad' })) })).toBeNull();
  });

  it('keeps the SAG reference separate from ball and regrind sections', () => {
    const state = { plant: plant as Plant, engines, trace: { channels: [] }, live: null,
      selected: 'SAG', step: 0, method: 'tasc', now: 0 } as unknown as ViewState;
    const sag = renderToString(<ComponentSection s={state} />);
    const ball = renderToString(<ComponentSection s={{ ...state, selected: 'BAL' }} />);
    const regrind = renderToString(<ComponentSection s={{ ...state, selected: 'RGM' }} />);
    expect(sag).toContain('MillDEM charge angles');
    expect(ball).toContain('Illustrative longitudinal mill section');
    expect(ball).toContain('steel-media charge');
    expect(regrind).toContain('cleaner concentrate');
    expect(ball).not.toContain('MillDEM charge angles');
    expect(regrind).not.toContain('MillDEM charge angles');
  });
});
