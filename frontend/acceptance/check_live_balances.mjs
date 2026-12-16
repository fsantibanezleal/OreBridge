import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const plant = JSON.parse(await readFile(new URL('../../data/derived/plant.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(10000);
let missing = false, sequence = 0;
try {
  await page.route('**/qa-gateway/api/observations', async route => {
    const time = new Date().toISOString();
    const values = { 'FL1.feed': 720, 'FL1.concentrate': 20, 'FL1.tailings': 695 };
    const records = Object.entries(values).filter(([id]) => !missing || id !== 'FL1.tailings').map(([id, value]) => {
      const tag = plant.tags.find(t => t.tag_id === id);
      return { tag_id: id, asset_id: tag.asset_id, unit: tag.unit, value, quality: 'good',
        sequence: ++sequence, source_time: time, server_time: time, receipt_time: time, freshness_basis: 'server' };
    });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      schema: 'orebridge.observations/v1', source: 'site-opc-ua', graph_revision: plant.revision, records,
    }) });
  });
  await page.goto(base + '/app?area=flotation&view=overview&asset=FL1');
  await page.getByRole('tab', { name: 'Source', exact: true }).click();
  await page.getByLabel('Gateway URL', { exact: true }).fill(base + '/qa-gateway');
  await page.getByLabel('Access token', { exact: true }).fill('browser-test-token-123456789');
  await page.getByRole('button', { name: 'Connect read-only', exact: true }).click();
  await page.getByText('Read-only plant source', { exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Plant layout', exact: true }).click();
  const section = page.getByRole('region', { name: 'Observed flow differences' });
  await section.getByText('5 t/h', { exact: true }).waitFor();
  await section.getByText('FL1.tailings', { exact: true }).waitFor();
  missing = true;
  await section.getByText('Required observation missing', { exact: true }).waitFor();
  console.log('Live balance values, provenance and missing-input refusal: OK');
} finally {
  await browser.close();
}
