import { launchAcceptanceBrowser } from './browser.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const graph = JSON.parse(await readFile(new URL('../../data/derived/plant.json', import.meta.url), 'utf8'));
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(8000);
let stale = false;
try {
  await page.route('**/qa-gateway/api/observations*', async route => {
    const now = new Date().toISOString();
    const time = stale ? new Date(Date.now() - 30000).toISOString() : now;
    const record = { tag_id: 'ROM.feed', asset_id: 'ROM', unit: 't/h', value: 12345,
      quality: 'good', sequence: Date.now(), source_time: time, server_time: time,
      receipt_time: now, freshness_basis: 'server' };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      schema: 'orebridge.observations/v1', source: 'site-opc-ua', graph_revision: graph.revision, records: [record],
    }) });
  });
  await page.goto(`${base}/app?area=crushing-stockpiling&view=overview&asset=ROM`);
  const card = page.locator('.ob-asset-card').filter({ hasText: /^ROM\b/ });
  await card.waitFor();
  await page.getByRole('tab', { name: 'Source', exact: true }).click();
  await page.getByLabel('Gateway URL', { exact: true }).fill(`${base}/qa-gateway`);
  await page.getByLabel('Access token', { exact: true }).fill('browser-test-token-123456789');
  await page.getByRole('button', { name: 'Connect read-only', exact: true }).click();
  await page.getByText('Read-only plant source', { exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Plant layout', exact: true }).click();
  await card.locator('b').filter({ hasText: '12,345' }).waitFor();
  stale = true;
  await card.locator('b').filter({ hasText: 'no data' }).waitFor();
  assert.doesNotMatch(await card.innerText(), /12,345/);
  console.log('Area overview uses accepted site values and withholds stale data: OK');
} finally {
  await browser.close();
}
