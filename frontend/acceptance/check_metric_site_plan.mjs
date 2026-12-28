import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from './browser.mjs';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const response = await fetch(new URL('/data/plant.json', base));
assert.equal(response.ok, true);
const plant = await response.json();
const assets = plant.assets.map(({ id, position, size }) => ({
  id, position: [...position], size: [...size],
}));
Object.assign(assets.find(a => a.id === 'FL1'), { position: [0, 0, 0], size: [10, 4, 20] });
Object.assign(assets.find(a => a.id === 'FL2'), { position: [0, 0, 0], size: [4, 3, 8] });
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(15000);
const reply = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
try {
  await page.route('**/qa-site/api/site-graph', route => route.fulfill({status:404, contentType:'application/json', body:JSON.stringify({detail:'site_graph_not_configured'})}));
  await page.route('**/qa-site/api/site-layout', route => reply(route, {
    schema: 'orebridge.site-layout/v1', graph_id: plant.id, graph_revision: plant.revision,
    site_label: 'Adversarial geometry', provenance: 'operator_supplied_unverified', assets,
  }));
  await page.route('**/qa-site/api/observations*', route => {
    const time = new Date().toISOString(), tag = plant.tags[0];
    return reply(route, { schema: 'orebridge.observations/v1', source: 'site-opc-ua', graph_revision: plant.revision,
      records: [{ tag_id: tag.tag_id, asset_id: tag.asset_id, unit: tag.unit, value: 1, quality: 'good',
        sequence: 1, source_time: time, server_time: time, receipt_time: time, freshness_basis: 'server' }] });
  });
  await page.goto(base + '/app?view=site-plan');
  await page.getByRole('tab', { name: 'Source', exact: true }).click();
  await page.getByLabel('Gateway URL', { exact: true }).fill(base + '/qa-site');
  await page.getByLabel('Access token', { exact: true }).fill('browser-test-token-123456789');
  await page.getByRole('button', { name: 'Connect read-only', exact: true }).click();
  await page.getByText(/Operator-supplied geometry \(unverified\): Adversarial geometry/).first().waitFor();
  await page.getByRole('button', { name: '2D site plan', exact: true }).first().click();
  const footprints = page.locator('[data-metric-footprint]');
  await footprints.first().waitFor();
  assert.equal(await footprints.count(), plant.assets.length);
  const measure = () => page.evaluate(() => {
    const rect = id => {
      const r = document.querySelector('[data-metric-footprint="' + id + '"] > rect');
      return Object.fromEntries(['x', 'y', 'width', 'height'].map(k => [k, Number(r.getAttribute(k))]));
    };
    const a = rect('FL1'), b = rect('FL2');
    return { dx: Math.abs(a.x + a.width / 2 - b.x - b.width / 2),
      dy: Math.abs(a.y + a.height / 2 - b.y - b.height / 2),
      widthRatio: a.width / b.width, heightRatio: a.height / b.height };
  });
  const verify = async () => {
    const m = await measure();
    assert.ok(m.dx < 1e-8 && m.dy < 1e-8, 'Coincident equipment must stay coincident');
    assert.ok(Math.abs(m.widthRatio - 2.5) < 1e-8 && Math.abs(m.heightRatio - 2.5) < 1e-8);
  };
  await verify();
  await page.getByRole('navigation', { name: 'Plant areas' }).getByRole('button', { name: 'Flotation', exact: true }).click();
  await page.locator('[data-metric-footprint="PIT"]').waitFor({ state: 'detached' });
  assert.equal(await footprints.count(), 3);
  await verify();
  await page.getByLabel('Zoom', { exact: false }).selectOption('3');
  await page.getByLabel('Inspect asset', { exact: false }).selectOption('FL2');
  await page.getByRole('button', { name: 'Center selected asset' }).click();
  await page.getByLabel('Show reference connections').check();
  await page.getByLabel('Inspect reference stream').selectOption({ index: 1 });
  await page.getByText('Authored reference rate', { exact: false }).last().waitFor();
  assert.equal(await page.getByRole('region', { name: 'Scrollable operator site plan' }).count(), 1);
  console.log('Metric site plan global and area geometry, zoom, selection and reference streams passed.');
} finally { await browser.close(); }
