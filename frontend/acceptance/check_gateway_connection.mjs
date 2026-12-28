import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from './browser.mjs';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const plantResponse = await fetch(new URL('/data/plant.json', base));
assert.equal(plantResponse.ok, true, 'The served plant graph must be available.');
const plant = await plantResponse.json();
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(15000);
const requests = [];
page.on('response', response => { if (response.url().includes('/qa-')) requests.push([response.status(), response.url()]); });
page.on('requestfailed', request => { if (request.url().includes('/qa-')) requests.push([request.failure()?.errorText, request.url()]); });
const layout = site_label => ({
  schema: 'orebridge.site-layout/v1', graph_id: plant.id, graph_revision: plant.revision,
  site_label, provenance: 'operator_supplied_unverified',
  assets: plant.assets.map(({ id, position, size }) => ({ id, position, size })),
});
const reply = (route, payload) => route.fulfill({
  status: 200, contentType: 'application/json', body: JSON.stringify(payload),
});
let markSeen, release;
const seen = new Promise(resolve => { markSeen = resolve; });
const released = new Promise(resolve => { release = resolve; });
try {
  await page.route('**/qa-*/api/site-graph', route => route.fulfill({status:404, contentType:'application/json', body:JSON.stringify({detail:'site_graph_not_configured'})}));
  await page.route('**/qa-old/api/site-layout', async route => {
    markSeen();
    await released;
    try { await reply(route, layout('Old site')); } catch { /* Request was cancelled. */ }
  });
  await page.route('**/qa-new/api/site-layout', route => reply(route, layout('New site')));
  await page.route('**/qa-new/api/observations*', route => {
    const time = new Date().toISOString();
    const tag = plant.tags.find(t => t.tag_id === 'ROM.feed');
    return reply(route, { schema: 'orebridge.observations/v1', source: 'site-opc-ua',
      graph_revision: plant.revision, records: [{ tag_id: tag.tag_id, asset_id: tag.asset_id,
        unit: tag.unit, value: 720, quality: 'good', sequence: 1, source_time: time,
        server_time: time, receipt_time: time, freshness_basis: 'server' }] });
  });
  await page.goto(base + '/app?area=flotation&view=overview&asset=FL1');
  await page.getByRole('tab', { name: 'Source', exact: true }).click();
  const url = page.getByLabel('Gateway URL', { exact: true });
  const token = page.getByLabel('Access token', { exact: true });
  await url.fill(base + '/qa-old');
  await token.fill('browser-test-token-123456789');
  await page.getByRole('button', { name: 'Connect read-only', exact: true }).click();
  await seen;
  assert.equal(await url.isDisabled(), true);
  assert.equal(await token.isDisabled(), true);
  await page.getByRole('button', { name: 'Cancel connection', exact: true }).click();
  assert.equal(await url.isEnabled(), true);
  await url.fill(base + '/qa-new');
  await token.fill('browser-test-token-123456789');
  await page.getByRole('button', { name: 'Connect read-only', exact: true }).click();
  await page.getByText(/Operator-supplied geometry \(unverified\): New site/).first().waitFor();
  await page.getByText('Read-only plant source', { exact: true }).waitFor();
  release();
  assert.equal(await page.getByText(/Operator-supplied geometry \(unverified\): Old site/).count(), 0);
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.getByText('Synthetic reference', { exact: true }).waitFor();
  console.log('Gateway connection cancellation and replacement passed.');
} catch (error) {
  console.error(requests, (await page.locator('body').innerText()).split('\n')
    .filter(line => /gateway|source unavailable|geometry|connection|HTTP|token|invalid|mismatch|error|failed|layout/i.test(line)).slice(0, 25));
  throw error;
} finally {
  release();
  await browser.close();
}
