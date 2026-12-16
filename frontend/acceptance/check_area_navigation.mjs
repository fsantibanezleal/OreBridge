import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(8000);
try {
  await page.goto(`${base}/app?area=flotation&view=overview&asset=FL1`);
  await page.locator('.ob-atlas-view[data-scope="flotation"] .ob-area-overview-grid').waitFor();
  await page.getByLabel('Plant area', { exact: true }).selectOption('grinding');
  await page.locator('.ob-atlas-view[data-scope="grinding"] .ob-area-overview-grid').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('view'), 'overview');
  assert.equal(new URL(page.url()).searchParams.get('area'), 'grinding');
  const equipment = page.getByLabel('Equipment', { exact: true });
  const selected = await equipment.inputValue();
  assert.notEqual(selected, 'FL1');
  assert.equal(new URL(page.url()).searchParams.get('asset'), selected);
  await page.goBack();
  await page.locator('.ob-atlas-view[data-scope="flotation"] .ob-area-overview-grid').waitFor();
  assert.equal(await page.getByLabel('Equipment', { exact: true }).inputValue(), 'FL1');
  await page.goForward();
  await page.locator('.ob-atlas-view[data-scope="grinding"] .ob-area-overview-grid').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('view'), 'overview');
  await page.getByRole('tab', { name: 'Process circuit', exact: true }).click();
  await page.getByTestId('area-schematic-grinding').waitFor();
  await page.goBack();
  await page.locator('.ob-atlas-view[data-scope="grinding"] .ob-area-overview-grid').waitFor();

  await page.goto(`${base}/app?view=overview`);
  const globalArea = page.locator('.ob-global-process-area[data-area-id="crushing-stockpiling"]');
  await globalArea.focus();
  await globalArea.press('Enter');
  await page.getByTestId('area-schematic-crushing-stockpiling').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('view'), 'schematic');

  await page.goto(`${base}/app?area=flotation&view=schematic&asset=FL1`);
  const boundary = page.locator('.ob-boundary-port[role="button"]').first();
  await boundary.waitFor();
  const label = await boundary.getAttribute('aria-label');
  const target = label?.match(/(?:Incoming from|Outgoing to) (\S+)/)?.[1];
  assert.ok(target, `Missing boundary asset in ${label}`);
  await boundary.focus();
  await boundary.press('Enter');
  await page.waitForFunction(id => new URL(location.href).searchParams.get('asset') === id, target);
  assert.equal(await page.getByLabel('Equipment', { exact: true }).inputValue(), target);
  console.log('Area overview and browser history navigation: OK');
} finally {
  await browser.close();
}
