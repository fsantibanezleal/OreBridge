import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = (process.argv[2] ?? 'http://127.0.0.1:4199').replace(/\/$/, '');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/app?asset=LCH&view=engines&area=leach-sx-ew`, { waitUntil: 'networkidle' });
  const diagram = page.locator('.ob-copper-route');
  await diagram.waitFor();
  const stations = diagram.locator('[data-copper-unit]');
  assert.equal(await stations.count(), 3);
  for (const [index, id] of ['LCH', 'SX1', 'EW1'].entries()) {
    const station = stations.nth(index);
    await station.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(id => new URL(location.href).searchParams.get('asset') === id, id);
    await page.waitForFunction(index => document.querySelectorAll('[data-copper-unit]')[index]?.getAttribute('aria-pressed') === 'true', index);
  }
  const text = await diagram.innerText();
  for (const label of ['Feed Cu', 'Dissolved Cu', 'Raffinate Cu', 'Cathode Cu', 'Cu remaining in solution']) {
    assert.ok(text.includes(label), label);
  }
  const overlaps = await diagram.locator('svg[role="group"] > g text').evaluateAll(nodes => {
    const rects = nodes.map(n => n.getBoundingClientRect());
    return rects.some((a, i) => rects.slice(i + 1).some(b =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
  });
  assert.equal(overlaps, false, 'diagram labels overlap');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/app?asset=RAF&view=engines&area=leach-sx-ew&focus=1`, { waitUntil: 'networkidle' });
  await diagram.waitFor();
  await diagram.locator('.ob-copper-scroll').focus();
  await page.keyboard.press('ArrowRight');
  assert.deepEqual(errors, []);
  console.log('Copper flowsheet: keyboard selection, labels, geometry and mobile Focus verified.');
} finally {
  await browser.close();
}
