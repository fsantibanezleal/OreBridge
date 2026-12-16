import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { workload } from './plant-scale-workload.mjs';
import assert from 'node:assert/strict';

const [base, sha, output, counts = '100,250,500'] = process.argv.slice(2);
if (!base || !sha || !output) throw new Error('Usage: node check-scene-scale.mjs URL SHA OUTPUT [COUNTS]');
const build = await (await fetch(base.replace(/\/$/, '') + '/build.json')).json();
assert.equal(build.sha, sha, 'Unexpected deployed build');
const bytes = await readFile(new URL('../../data/derived/plant.json', import.meta.url));
const liveGraph = await (await fetch(base.replace(/\/$/, '') + '/data/plant.json')).arrayBuffer();
assert.equal(createHash('sha256').update(Buffer.from(liveGraph)).digest('hex'),
  createHash('sha256').update(bytes).digest('hex'), 'Local graph differs from deployed graph');
const reference = JSON.parse(bytes);
const report = {
  schema: 'orebridge.scene-scale-correctness/v1', build: sha, version: build.version,
  sourceGraphSha256: createHash('sha256').update(bytes).digest('hex'),
  scope: 'Generated graph functional check only; no capacity or site claim',
  startedAt: new Date().toISOString(), scales: [],
};
for (const count of counts.split(',').map(Number)) {
  assert.ok(Number.isInteger(count) && count >= reference.assets.length);
  const plant = workload(reference, count);
  const result = { assets: count, streams: plant.streams.length, selected: [], errors: [], passed: false };
  report.scales.push(result);
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    report.browser = browser.version();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(60000);
    page.on('pageerror', error => result.errors.push(String(error)));
    page.on('console', msg => { if (msg.type() === 'error') result.errors.push(msg.text()); });
    await page.route('**/data/plant.json**', route => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify(plant),
    }));
    await page.goto(base.replace(/\/$/, '') + '/app?view=3d&area=global', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByTestId('plant-scene').locator('canvas').waitFor({ timeout: 90000 });
    await page.locator('.ob-scene-caption').waitFor({ timeout: 90000 });
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    const select = page.getByLabel('Equipment', { exact: true });
    for (const index of [0, reference.assets.length - 1, count - 1, Math.floor(count / 2)]) {
      const id = plant.assets[index].id;
      await select.selectOption(id);
      await page.waitForFunction(expected => document.querySelector('.ob-scene-wrap')?.getAttribute('data-selected-asset') === expected, id);
      assert.equal(await page.getByTestId('plant-scene').locator('canvas').count(), 1);
      result.selected.push(id);
    }
    const canvas = page.getByTestId('plant-scene').locator('canvas');
    const contextLost = await canvas.evaluate(element => element.getContext('webgl2')?.isContextLost() ?? true);
    assert.equal(contextLost, false, 'WebGL context lost');
    const screenshot = await canvas.screenshot({ timeout: 90000 });
    result.canvasSample = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + base64;
      await image.decode();
      const sample = document.createElement('canvas');
      sample.width = 64; sample.height = 40;
      const ctx = sample.getContext('2d');
      ctx.drawImage(image, 0, 0, 64, 40);
      const pixels = ctx.getImageData(0, 0, 64, 40).data;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 4) {
        colors.add([pixels[i] >> 4, pixels[i + 1] >> 4, pixels[i + 2] >> 4].join(','));
      }
      return { quantizedColors: colors.size };
    }, screenshot.toString('base64'));
    assert.ok(result.canvasSample.quantizedColors > 10, 'Canvas appears blank or uniform');
    result.passed = result.errors.length === 0;
  } catch (error) {
    result.errors.push(String(error));
  } finally {
    await browser?.close();
    await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  }
  console.log(JSON.stringify(result));
  if (!result.passed) { process.exitCode = 1; break; }
}
