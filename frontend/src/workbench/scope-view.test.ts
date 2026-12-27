import { describe, expect, it } from 'vitest';
import { needsFlotationGatewayAnalysis, scopeView } from './scope-view';

describe('area navigation', () => {
  it('preserves every detailed view when switching between areas and the whole plant', () => {
    for (const view of ['site-plan','schematic','3d','trends','engines'] as const) {
      expect(scopeView(view,'global','flotation')).toBe(view);
      expect(scopeView(view,'flotation','mine-extraction')).toBe(view);
      expect(scopeView(view,'flotation','global')).toBe(view);
    }
  });
  it('opens the process schematic when drilling into the global overview', () => {
    expect(scopeView('overview','global','flotation')).toBe('schematic');
    expect(scopeView('overview','global','global')).toBe('overview');
    expect(scopeView('overview','flotation','global')).toBe('overview');
  });
});

it('adversarial: requests live gateway execution for every displayed flotation overview', () => {
  expect(needsFlotationGatewayAnalysis('overview','SAG','global',[])).toBe(true);
  expect(needsFlotationGatewayAnalysis('overview','FL2','flotation',['FL1','FL2'])).toBe(true);
  expect(needsFlotationGatewayAnalysis('overview','SAG','grinding',['SAG'])).toBe(false);
  expect(needsFlotationGatewayAnalysis('engines','FL1','flotation',[])).toBe(true);
  expect(needsFlotationGatewayAnalysis('engines','FL2','flotation',[])).toBe(true);
  expect(needsFlotationGatewayAnalysis('trends','FL1','flotation',['FL1'])).toBe(false);
});
