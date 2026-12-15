import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { attributeBackgroundPercent, cpuPercentFromSeconds } from './cpu-accounting.mjs';

describe('capacity CPU attribution', () => {
  it('normalizes process CPU by elapsed wall time and host logical CPUs', () => {
    assert.ok(Math.abs(cpuPercentFromSeconds(0.8, 1000, 8) - 10) < 1e-9);
  });

  it('subtracts measured browser and harness use from total host load', () => {
    assert.equal(attributeBackgroundPercent(42, 27, 5), 10);
  });

  it('clamps sampling jitter below zero without hiding total host load', () => {
    assert.equal(attributeBackgroundPercent(18, 20, 3), 0);
  });

  it('refuses non-finite or invalid measurements', () => {
    assert.equal(cpuPercentFromSeconds(1, 0, 8), null);
    assert.equal(cpuPercentFromSeconds(Number.NaN, 1000, 8), null);
    assert.equal(attributeBackgroundPercent(20, Number.NaN, 0), null);
  });

  it('refuses impossible process or host percentages instead of clamping bad input', () => {
    assert.equal(attributeBackgroundPercent(-0.1, 0, 0), null);
    assert.equal(attributeBackgroundPercent(100.1, 0, 0), null);
    assert.equal(attributeBackgroundPercent(50, 100.1, 0), null);
    assert.equal(attributeBackgroundPercent(50, 0, -0.1), null);
  });
});
