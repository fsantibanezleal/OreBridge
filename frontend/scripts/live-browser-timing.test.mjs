import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestPhases, timingSummary } from './live-browser-timing.mjs';

test('separates request wait and transfer without treating unavailable timings as zero', () => {
  assert.deepEqual(requestPhases({ requestStart: 2, responseStart: 12, responseEnd: 17 }),
    { requestMs: 15, waitForResponseMs: 10, responseTransferMs: 5 });
  assert.deepEqual(requestPhases({ requestStart: 0, responseStart: 0, responseEnd: -1 }),
    { requestMs: null, waitForResponseMs: 0, responseTransferMs: null });
  assert.deepEqual(requestPhases({ requestStart: 8, responseStart: 4, responseEnd: NaN }),
    { requestMs: null, waitForResponseMs: null, responseTransferMs: null });
});

test('summaries count only measured nonnegative values and use nearest rank', () => {
  assert.equal(timingSummary([null, NaN, -1]), null);
  assert.deepEqual(timingSummary([4, 1, 3, 2, null]), { count: 4, p50: 2, p95: 4, p99: 4, max: 4 });
});
