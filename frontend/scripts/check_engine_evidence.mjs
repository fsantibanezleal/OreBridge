import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = (process.argv[2] ?? 'http://127.0.0.1:4199').replace(/\/$/, '');
const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.request.get(`${base}/data/engine-evidence.json`);
  assert.equal(response.ok(), true);
  const { records } = await response.json();
  await page.goto(`${base}/app?asset=SAG&view=engines&area=global`, { waitUntil: 'networkidle' });
  const workspace = page.locator('.ob-engine-workspace');
  await workspace.waitFor();
  assert.equal(await workspace.locator('[data-engine-record]').count(), records.length);
  for (const record of records) {
    const row = workspace.locator(`[data-engine-record="${record.id}"]`);
    assert.equal(await row.locator('li').count(), record.metrics.length);
    for (const metric of record.metrics) {
      assert.ok((await row.innerText()).includes(metric.unit), `${record.id}: missing ${metric.unit}`);
    }
    await row.getByRole('button', { name: record.id, exact: true }).focus();
    await page.keyboard.press('Enter');
    const source = workspace.locator('.ob-engine-source');
    await page.waitForFunction(url => document.querySelector('.ob-engine-source a')?.getAttribute('href') === url, record.source_url);
    await source.waitFor();
    assert.equal(await source.getByRole('link').getAttribute('href'), record.source_url);
    assert.ok((await source.innerText()).includes(record.license));
    assert.equal(await row.getByRole('button').getAttribute('aria-pressed'), 'true');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/app?asset=PIT&view=engines&area=mine-extraction&focus=1`, { waitUntil: 'networkidle' });
  await workspace.waitFor();
  assert.equal(await workspace.locator('[data-engine-record]').count(), records.filter(r => r.asset_id === 'PIT' || r.asset_id === 'TRK').length);
  assert.equal(await workspace.locator('[data-engine-record]').count() > 0, true);
  assert.deepEqual(errors, []);
  console.log(`Engine evidence: ${records.length} records, outputs, source links and keyboard selection verified; mobile Focus verified.`);
} finally {
  await browser.close();
}
