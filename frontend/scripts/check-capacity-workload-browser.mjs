// Functional rendering check only. This does not measure or qualify capacity.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { launchAcceptanceBrowser } from '../acceptance/browser.mjs';
import { workload } from './plant-scale-workload.mjs';

const base = (process.argv[2] ?? 'https://orebridge.fasl-work.com').replace(/\/$/, '');
const reference = JSON.parse(await readFile(new URL('../../data/derived/plant.json', import.meta.url), 'utf8'));
const plant = workload(reference, 100, 'shared-trains');
const browser = await launchAcceptanceBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  let intercepted = false;
  page.on('pageerror', error => errors.push(String(error)));
  await page.route('**/data/plant.json**', route => {
    intercepted = true;
    return route.fulfill({ json: plant });
  });
  await page.goto(`${base}/app?view=3d&area=global`);
  await page.locator('.ob-scene canvas').waitFor({ timeout: 30000 });
  assert.ok(intercepted, 'Synthetic graph must replace the reference graph');
  assert.equal(await page.locator('.ob-scene-wrap').getAttribute('data-visible-assets'), '100');
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  const equipment = page.getByLabel('Equipment', { exact: true });
  await equipment.selectOption('TRAIN-001-SAG');
  await page.locator('select:has(option[value="TRAIN-001-SAG"]:checked)').waitFor();
  assert.equal(await equipment.inputValue(), 'TRAIN-001-SAG');
  assert.deepEqual(errors, []);
  console.log(`Connected synthetic 100-asset scene and train selection passed; ${plant.streams.length} streams`);
} finally {
  await browser.close();
}
