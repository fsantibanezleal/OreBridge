import { launchAcceptanceBrowser } from './browser.mjs';
import { readFile } from 'node:fs/promises';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const plant = JSON.parse(await readFile(new URL('../../data/derived/plant.json', import.meta.url), 'utf8'));
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(10000);
let missing = false, sequence = 0, requestedAnalysis = false, requestedEditedSigma = false;
// Synthetic transport fixture for checking the rendered gateway evidence.
function huberEvidence(sigma, time) {
  const measured = [720, 20, 695], signs = [1, -1, -1], residual = 5;
  const project = variance => measured.map((v, i) =>
    v - variance[i] * signs[i] * residual / variance.reduce((a, b) => a + b, 0));
  let estimates = project(sigma.map(s => s * s)), iterations = 0, converged = false;
  for (; iterations < 30; iterations++) {
    const variance = sigma.map((s, i) => s * s / Math.min(1,
      1.5 / Math.max(Math.abs(estimates[i] - measured[i]) / s, 1e-12)));
    const next = project(variance);
    const change = Math.max(...next.map((v, i) => Math.abs(v - estimates[i])));
    estimates = next;
    if (change < 1e-8) { iterations++; converged = true; break; }
  }
  return { schema: 'orebridge.live-huber/v1', engine: {
    id: 'orebridge.reference.robust_reconcile', version: 'test', source_sha256: 'b'.repeat(64) },
    state: missing ? 'unavailable' : 'available', reason: missing ? 'missing' : null, unit: 't/h',
    tag_ids: ['FL1.feed', 'FL1.concentrate', 'FL1.tailings'], sigma, delta: 1.5,
    sequence: missing ? null : sequence, times: missing ? [] : [time, time, time],
    measured: missing ? [] : measured, estimates: missing ? [] : estimates,
    scores: missing ? [] : estimates.map((v, i) => Math.abs(v - measured[i]) / sigma[i]),
    iterations: missing ? 0 : iterations, converged: !missing && converged };
}
try {
  await page.route('**/qa-gateway/api/site-graph', route => route.fulfill({status:404, contentType:'application/json', body:JSON.stringify({detail:'site_graph_not_configured'})}));
  await page.route('**/qa-gateway/api/site-layout', route => route.fulfill({status:404, contentType:'application/json', body:JSON.stringify({detail:'site_layout_not_configured'})}));
  await page.route('**/qa-gateway/api/observations*', async route => {
    const query = new URL(route.request().url()).searchParams;
    requestedAnalysis ||= query.get('analysis') === 'flotation';
    requestedEditedSigma ||= query.get('analysis') === 'flotation' && query.get('sigma') === '4,2,10';
    const time = new Date().toISOString();
    sequence++;
    const values = { 'FL1.feed': 720, 'FL1.concentrate': 20, 'FL1.tailings': 695,
      'FL1.feed_grade': 1, 'FL1.concentrate_grade': 25 };
    const records = Object.entries(values).filter(([id]) => !missing || id !== 'FL1.tailings').map(([id, value]) => {
      const tag = plant.tags.find(t => t.tag_id === id);
      return { tag_id: id, asset_id: tag.asset_id, unit: tag.unit, value, quality: 'good',
        sequence, source_time: null, server_time: time, receipt_time: time, freshness_basis: 'server' };
    });
    const analysis = { schema: 'orebridge.live-wls/v1', engine: {
      id: 'orebridge.reference.weighted_reconcile', version: 'test', source_sha256: 'a'.repeat(64) },
      state: missing ? 'unavailable' : 'available', reason: missing ? 'missing' : null, unit: 't/h',
      tag_ids: ['FL1.feed', 'FL1.concentrate', 'FL1.tailings'], sequence: missing ? null : sequence,
      times: missing ? [] : [time, time, time], measured: missing ? [] : [720, 20, 695],
      estimates: missing ? [] : [720 - 5 / 3, 20 + 5 / 3, 695 + 5 / 3] };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      schema: 'orebridge.observations/v1', source: 'site-opc-ua', graph_revision: plant.revision, records, analysis,
      huber: huberEvidence((new URL(route.request().url()).searchParams.get('sigma') || '10,2,10').split(',').map(Number), time),
    }) });
  });
  await page.goto(base + '/app?area=flotation&view=overview&asset=FL1');
  await page.getByRole('tab', { name: 'Source', exact: true }).click();
  await page.getByLabel('Gateway URL', { exact: true }).fill(base + '/qa-gateway');
  await page.getByLabel('Access token', { exact: true }).fill('browser-test-token-123456789');
  await page.getByRole('button', { name: 'Connect read-only', exact: true }).click();
  await page.getByText('Read-only plant source', { exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Plant layout', exact: true }).click();
  const section = page.getByRole('region', { name: 'Observed flow differences' });
  await section.getByText('5 t/h', { exact: true }).waitFor();
  await section.getByRole('cell', { name: 'FL1.tailings', exact: true }).first().waitFor();
  await section.getByRole('region', { name: 'Gateway WLS' }).getByText(/orebridge.reference.weighted_reconcile/).waitFor();
  const huber = section.getByRole('region', { name: 'Huber reconciliation' }).first();
  await huber.getByText(/Gateway-executed Huber/).waitFor();
  await huber.getByLabel('FL1.feed σ (t/h)').fill('4');
  await huber.getByText(/Gateway-executed Huber/).waitFor();
  if (await huber.getByLabel('FL1.feed σ (t/h)').inputValue() !== '4') throw new Error('Uncertainty control lost');
  if (!requestedAnalysis || !requestedEditedSigma) throw new Error('Overview did not request the gateway analysis and edited uncertainty');
  const recovery = section.getByRole('region', { name: 'Observed copper rate ratio' }).first();
  await recovery.getByLabel(/both flows are dry solids/).check();
  await recovery.getByText('69.44 %', { exact: true }).waitFor();
  await recovery.getByLabel(/OreFlow reference uses equivalent/).check();
  await recovery.getByText(/OreFlow reference · 92.213 %/).waitFor();
  await recovery.getByRole('link', { name: 'Pinned source case' }).waitFor();
  missing = true;
  await section.getByText('Required observation missing', { exact: true }).first().waitFor();
  await section.getByRole('region', { name: 'Gateway WLS' }).getByText('Required observations are missing.').waitFor();
  await huber.getByText(/Observations missing, invalid or misaligned/).waitFor();
  console.log('Live balance values, provenance and missing-input refusal: OK');
} catch (error) {
  console.error('Alerts:', await page.getByRole('alert').allTextContents());
  console.error((await page.locator('body').innerText()).split('\n')
    .filter(line => /gateway|source|invalid|unavailable|failed|quality|connection/i.test(line)).slice(0, 20));
  throw error;
} finally {
  await browser.close();
}
