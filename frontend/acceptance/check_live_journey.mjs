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
  await page.getByRole('tab', { name: 'CAOS engines', exact: true }).click();
  const pull = page.getByRole('region', { name: 'Observed mass pull' });
  await pull.getByText('2.58 %', { exact: true }).waitFor({ timeout: 15000 });
  await pull.getByText(/Copper recovery requires assays/).waitFor();
  const wls = page.getByRole('region', { name: 'WLS reconciliation' });
  await wls.getByText(/Weights are not site-calibrated/).waitFor();
  await wls.getByRole('cell', { name: 'FL1.concentrate', exact: true }).waitFor();
  assert.equal(await wls.getByRole('row').count(), 4);
  const huber = page.getByRole('region', { name: 'Huber reconciliation' });
  await huber.getByText(/Initial values are illustrative/).waitFor();
  assert.equal(await huber.getByRole('row').count(), 4);
  await huber.getByLabel('FL1.concentrate σ (t/h)').fill('0');
  await huber.getByText('Enter three valid positive standard deviations.').waitFor();
  await huber.getByLabel('FL1.concentrate σ (t/h)').fill('2');
  await huber.getByRole('cell', { name: 'FL1.concentrate', exact: true }).waitFor();
  await page.getByLabel('Plant area', { exact: true }).selectOption('water-balance');
  await page.getByRole('tab', { name: 'Plant layout', exact: true }).click();
  const water = page.getByRole('region', { name: 'Observed net volume' }).first();
  await water.getByText(/Trapezoidal integral of inflow minus outflow/).waitFor();
  await water.locator('strong').waitFor({ timeout: 15000 });
  await page.getByLabel('Plant area', { exact: true }).selectOption('flotation');
  await page.getByRole('tab', { name: 'Trends', exact: true }).click();
  let mode = 'empty';
  let badResponses = 0;
  const intercept = async route => {
    const response = await route.fetch();
    const payload = await response.json();
    if (mode === 'bad') badResponses++;
    payload.records = mode === 'empty' ? [] : payload.records.map(record => ({
      ...record, value: null, quality: 'bad', rejection_reason: 'stale',
    }));
    await route.fulfill({ response, json: payload });
  };
  await page.route('**/api/observations', intercept);
  await page.locator('[data-source-state="unavailable"]').waitFor({ timeout: 15000 });
  await page.getByText(/without fresh, valid observations/).waitFor();
  mode = 'bad';
  for (let i = 0; i < 100 && !badResponses; i++) await page.waitForTimeout(100);
  assert.ok(badResponses > 0, 'bad snapshot was not exercised');
  assert.equal(await page.locator('[data-source-state="connected"]').count(), 0);
  await page.getByRole('button', { name: /Open this case in focus mode/ }).click();
  await page.locator('.ob-focus-inspector').getByText('Source observation is stale').first().waitFor();
  await page.unroute('**/api/observations', intercept);
  await page.locator('.ob-focus-inspector').getByText('FL1 · Valid observation').waitFor({ timeout: 15000 });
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
