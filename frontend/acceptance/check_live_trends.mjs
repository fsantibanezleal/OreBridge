import { launchAcceptanceBrowser } from './browser.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const plant = JSON.parse(await readFile(new URL('../../data/derived/plant.json', import.meta.url), 'utf8'));
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(10000);
let sequence = 0, bad = false;
try {
  await page.route('**/qa-gateway/api/observations*', async route => {
    const time = new Date().toISOString();
    const records = ['FL1.feed', 'FL1.concentrate', 'FL1.tailings'].map((id, i) => ({
      tag_id: id, asset_id: 'FL1', unit: 't/h', value: bad && i === 2 ? null : [720, 20, 700][i],
      quality: bad && i === 2 ? 'bad' : 'good', sequence: ++sequence,
      source_time: time, server_time: time, receipt_time: time, freshness_basis: 'server',
    }));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      schema: 'orebridge.observations/v1', source: 'site-opc-ua', graph_revision: plant.revision, records,
    }) });
  });
  await page.goto(base + '/app?area=flotation&view=trends&asset=FL1');
  await page.getByRole('tab', { name: 'Source', exact: true }).click();
  await page.getByLabel('Gateway URL', { exact: true }).fill(base + '/qa-gateway');
  await page.getByLabel('Access token', { exact: true }).fill('browser-test-token-123456789');
  await page.getByRole('button', { name: 'Connect read-only', exact: true }).click();
  await page.getByText('Read-only plant source', { exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Trends', exact: true }).click();
  const selector = page.getByLabel('Observed variable', { exact: true });
  await selector.selectOption('FL1.tailings');
  await page.waitForURL(url => url.searchParams.get('tag') === 'FL1.tailings');
  await page.getByText('700 t/h', { exact: false }).waitFor();
  bad = true;
  await page.getByText('no data t/h', { exact: false }).waitFor();
  await page.goBack();
  await page.waitForURL(url => !url.searchParams.has('tag'));
  assert.equal(await selector.inputValue(), 'FL1.feed');
  console.log('Live tag selection, URL history and invalid value refusal: OK');
} finally {
  await browser.close();
}
