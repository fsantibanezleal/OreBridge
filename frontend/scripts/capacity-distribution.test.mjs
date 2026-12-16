import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distribution } from './capacity-distribution.mjs';

test('capacity distributions preserve raw observations and nearest ranks', () => {
  const input = [4, 1, 3, 2];
  assert.deepEqual(distribution(input), {count:4, p50:2, p95:4, p99:4, samples:input});
  assert.deepEqual(input, [4, 1, 3, 2]);
  assert.deepEqual(distribution([]), {count:0, p50:null, p95:null, p99:null, samples:[]});
  for (const bad of [[NaN], [-1], [Infinity]]) assert.throws(() => distribution(bad));
});
