import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPreviewIdentity, requirePreviewIdentity } from './preview-identity.mjs';

const sha = 'a'.repeat(40);
test('accept only an exact full preview identity', () => {
  assert.equal(requirePreviewIdentity({ sha }, sha), sha);
  for (const build of [null, {}, { sha: sha.slice(0, 12) }, { sha: 'b'.repeat(40) }]) {
    assert.throws(() => requirePreviewIdentity(build, sha), /Preview build mismatch/);
  }
  for (const expected of [undefined, '', sha.slice(0, 12), 'A'.repeat(40)]) {
    assert.throws(() => requirePreviewIdentity({ sha }, expected), /full lowercase Git SHA/);
  }
});

test('fetch build metadata without following redirects and reject HTTP failures', async () => {
  const result = await readPreviewIdentity('http://localhost:4174/', sha, async (url, options) => {
    assert.equal(url, 'http://localhost:4174/build.json');
    assert.equal(options.redirect, 'error');
    return { ok: true, json: async () => ({ sha }) };
  });
  assert.equal(result, sha);
  await assert.rejects(readPreviewIdentity('http://localhost', sha, async () => ({ ok: false, status: 404 })), /HTTP 404/);
});
