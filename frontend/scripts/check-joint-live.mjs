// Focused deployed acceptance. Set OREBRIDGE_BROWSER_EXECUTABLE only for an existing local Chromium.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({
  headless: true,
  ...(process.env.OREBRIDGE_BROWSER_EXECUTABLE ? {executablePath: process.env.OREBRIDGE_BROWSER_EXECUTABLE} : {}),
});
try {
  const page = await browser.newPage({viewport: {width: 390, height: 800}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto((process.env.OREBRIDGE_BROWSER_URL || 'https://orebridge.fasl-work.com').replace(/\/$/, '') + '/benchmark',
    {waitUntil: 'networkidle'});
  await page.getByText('Joint fault-pattern inference', {exact: true}).waitFor();
  const scenario = page.getByLabel('Scenario', {exact: true});
  const channel = page.getByLabel('Channel', {exact: true});
  await scenario.selectOption('drift');
  await channel.selectOption('2');
  await page.getByText('Threshold 0.03268', {exact: false}).waitFor();
  assert.equal(await scenario.inputValue(), 'drift');
  assert.equal(await channel.inputValue(), '2');
  assert.ok(await page.locator('.uplot').count() > 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const formulas = await page.locator('annotation[encoding="application/x-tex"]').allTextContents();
  assert.ok(formulas.some(tex => tex.includes('p_{\\mathrm{patterns}}') && !tex.includes('\\\\')));
  await page.goto((process.env.OREBRIDGE_BROWSER_URL || 'https://orebridge.fasl-work.com').replace(/\/$/, '') +
    '/app/?asset=MWT&view=schematic&area=water-balance', {waitUntil: 'networkidle'});
  await page.getByRole('heading', {name: 'Streams by equipment'}).waitFor();
  const firstRoute = page.locator('.ob-water-route-details details').first();
  assert.ok(await firstRoute.locator('li').count() > 0);
  await firstRoute.locator('button').first().click();
  await page.waitForURL(url => url.searchParams.get('area') !== 'water-balance');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({url: page.url(), scenario: 'drift', channel: 2, viewport: '390x800', errors}));
} finally {
  await browser.close();
}
