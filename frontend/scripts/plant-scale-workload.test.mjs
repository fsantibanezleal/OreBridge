import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { workload } from './plant-scale-workload.mjs';

const reference = JSON.parse(await readFile(new URL('../../data/derived/plant.json', import.meta.url), 'utf8'));
test('generated workloads preserve the reference and valid stream identities', () => {
  const before = JSON.stringify(reference);
  for (const count of [reference.assets.length, 100, 250, 500, 1000, 2000]) {
    const plant = workload(reference, count);
    assert.equal(plant.assets.length, count);
    const ids = new Set(plant.assets.map(asset => asset.id));
    assert.equal(ids.size, count);
    assert.equal(new Set(plant.streams.map(stream => stream.id)).size, plant.streams.length);
    assert.ok(plant.streams.every(stream => ids.has(stream.source) && ids.has(stream.target)));
    assert.equal(new Set(plant.tags.map(tag => tag.tag_id)).size, plant.tags.length);
    assert.ok(plant.tags.every(tag => ids.has(tag.asset_id)));
    const byId = new Map(plant.streams.map(stream => [stream.id, stream]));
    if (count >= reference.assets.length * 2) {
      for (const original of reference.streams) {
        const copy = byId.get(`CAP-001-${original.id}`);
        assert.deepEqual(copy, {...original, id:`CAP-001-${original.id}`,
          source:`CAP-001-${original.source}`, target:`CAP-001-${original.target}`});
      }
    }
    assert.deepEqual(plant.assets.slice(0, reference.assets.length), reference.assets);
    assert.equal(JSON.stringify(reference), before);
    assert.deepEqual(workload(reference, count), plant);
  }
});

test('rejects invalid asset counts', () => {
  for (const count of [0, -1, NaN, Infinity, 36.5]) assert.throws(() => workload(reference, count));
});
