import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const plant = JSON.parse(await readFile(new URL('../../data/derived/plant.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(10000);
let missing = false, sequence = 0;
try {
  await page.route('**/qa-gateway/api/observations*', async route => {
    const time = new Date().toISOString();
    sequence++;
    const values = { 'FL1.feed': 720, 'FL1.concentrate': 20, 'FL1.tailings': 695 };
    const records = Object.entries(values).filter(([id]) => !missing || id !== 'FL1.tailings').map(([id, value]) => {
      const tag = plant.tags.find(t => t.tag_id === id);
      return { tag_id: id, asset_id: tag.asset_id, unit: tag.unit, value, quality: 'good',
        sequence, source_time: time, server_time: time, receipt_time: time, freshness_basis: 'server' };
    });
    const analysis = { schema: 'orebridge.live-wls/v1', engine: {
      id: 'orebridge.reference.weighted_reconcile', version: 'test', source_sha256: 'a'.repeat(64) },
      state: missing ? 'unavailable' : 'available', reason: missing ? 'missing' : null, unit: 't/h',
      tag_ids: ['FL1.feed', 'FL1.concentrate', 'FL1.tailings'], sequence: missing ? null : sequence,
      times: missing ? [] : [time, time, time], measured: missing ? [] : [720, 20, 695],
      estimates: missing ? [] : [720 - 5 / 3, 20 + 5 / 3, 695 + 5 / 3] };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      schema: 'orebridge.observations/v1', source: 'site-opc-ua', graph_revision: plant.revision, records, analysis,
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
  await section.getByRole('region', { name: 'Gateway WLS' }).getByText(/orebridge.reference.weighted_reconcile/).waitFor();
  missing = true;
  await section.getByText('Required observation missing', { exact: true }).waitFor();
  await section.getByRole('region', { name: 'Gateway WLS' }).getByText('Required observations are missing.').waitFor();
  console.log('Live balance values, provenance and missing-input refusal: OK');
} finally {
  await browser.close();
}
