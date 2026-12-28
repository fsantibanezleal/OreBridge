import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from '../acceptance/browser.mjs';

const base = (process.argv[2] ?? 'https://orebridge.fasl-work.com').replace(/\/+$/, '');
const browser = await launchAcceptanceBrowser();
try {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await page.goto(`${base}/app?area=water-balance&view=site-plan&asset=MWT&focus=1`, { waitUntil: 'networkidle' });
      const atlas = page.locator('.ob-atlas-view[data-scope="water-balance"]');
      const select = atlas.getByLabel('Water stream');
      await select.waitFor();
      const options = await select.locator('option').evaluateAll(items => items.map(item => ({
        id: item.value, endpoints: item.textContent.match(/·\s*(\w+)\s*→\s*(\w+)/).slice(1),
      })));
      assert.ok(options.length > 0);
      assert.equal(await atlas.getAttribute('data-water-plan-mode'), 'context');
      assert.equal(await atlas.locator('[data-water-route]').count(), options.length);
      const firstRoute = atlas.locator('[data-water-route]').first();
      const firstId = await firstRoute.getAttribute('data-water-route');
      await firstRoute.focus();
      await firstRoute.press('Enter');
      assert.equal(await select.inputValue(), firstId);
      assert.equal(await atlas.locator('[data-water-route="' + firstId + '"]').getAttribute('aria-pressed'), 'true');
      await atlas.getByRole('button', { name: 'Transfer detail' }).click();
      assert.equal(await atlas.getAttribute('data-water-plan-mode'), 'detail');
      for (const { id, endpoints } of options) {
        await select.selectOption(id);
        await atlas.locator(`[data-water-stream="${id}"]`).waitFor();
        const fitted = await atlas.locator('svg.ob-site-plan').evaluate((svg, ids) => {
          const frame = svg.viewBox.baseVal;
          const labels = [...svg.querySelectorAll('.ob-plan-asset-dot')];
          return ids.every(id => labels.some(node => node.getAttribute('aria-label')?.startsWith(id + ' ')))
            && frame.width <= 1480 && frame.height <= 760;
        }, endpoints);
        assert.ok(fitted, `${id} endpoints missing from fitted plan at ${width}`);
      }
      await atlas.getByRole('button', { name: 'Plant context' }).click();
      const contextFits = await atlas.locator('svg.ob-site-plan').evaluate(svg => {
        const f = svg.viewBox.baseVal;
        return [...svg.querySelectorAll('.ob-plan-asset-dot')].every(node => {
          const b = node.getBBox(), m = node.transform.baseVal.consolidate().matrix;
          return b.x+m.e >= f.x && b.y+m.f >= f.y &&
            b.x+m.e+b.width <= f.x+f.width && b.y+m.f+b.height <= f.y+f.height;
        });
      });
      assert.ok(contextFits, 'Context must retain all equipment and labels');
      await atlas.getByRole('button', { name: 'Transfer detail' }).click();
      assert.equal(await atlas.getAttribute('data-water-plan-mode'), 'detail');
      console.log(`${width}x${height}: ${options.length} water transfers, detail and context`);
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
