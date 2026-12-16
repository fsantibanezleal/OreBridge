import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const [base, gateway] = process.argv.slice(2);
if (!base || !gateway || !process.env.OREBRIDGE_TEST_TOKEN) throw Error('Missing local journey settings');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto(`${base}/app?area=flotation&asset=FL1&view=trends`);
  await page.getByText('Source', { exact: true }).first().click();
  await page.getByLabel('Gateway URL').fill(gateway);
  await page.getByLabel('Access token').fill(process.env.OREBRIDGE_TEST_TOKEN);
  await page.getByRole('button', { name: 'Connect read-only' }).click();
  await page.locator('[data-source-state="connected"]').waitFor({ timeout: 15000 });
  await page.getByLabel('Observed variable').waitFor();
  await page.getByText('History from this connection;', { exact: false }).waitFor();
  await page.locator('.uplot').first().waitFor({ timeout: 15000 });
  assert.equal(await page.getByLabel('Observed variable').inputValue(), 'FL1.feed');
  await page.getByRole('button', { name: /Open this case in focus mode/ }).click();
  await page.locator('.ob-focus-inspector').getByText('FL1 · Valid observation').waitFor();
  assert.equal(await page.locator('.ob-focus-inspector').getByText('Within replay threshold').count(), 0);
  await page.getByRole('button', { name: /^Controls$/ }).click();
  await page.getByText('Source', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await page.locator('[data-source-state="disconnected"]').waitFor();
  assert.equal(await page.getByLabel('Access token').inputValue(), '');
  assert.deepEqual(errors, []);
  console.log('Local OPC UA, gateway, browser history, Focus and disconnect journey passed.');
} finally {
  await browser.close();
}
