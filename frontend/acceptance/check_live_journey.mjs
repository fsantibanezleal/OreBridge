import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from './browser.mjs';

const [base, gateway] = process.argv.slice(2);
if (!base || !gateway || !process.env.OREBRIDGE_TEST_TOKEN) throw Error('Missing local journey settings');
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
// The deployed origin requires the browser's normal local-network permission.
if (new URL(base).protocol === 'https:' && new URL(gateway).hostname === '127.0.0.1') {
  await page.context().grantPermissions(['local-network-access'], {origin:new URL(base).origin});
}
const errors = [];
const networkErrors = [];
page.on("requestfailed", request => networkErrors.push(request.failure()?.errorText ?? "request failed"));
page.on("console", message => { if(message.type() === "error") networkErrors.push(message.text()); });
page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto(`${base}/app?area=flotation&asset=FL1&view=trends`);
  await page.getByText('Source', { exact: true }).first().click();
  await page.getByLabel('Gateway URL').fill(gateway);
  await page.getByLabel('Access token').fill(process.env.OREBRIDGE_TEST_TOKEN);
  const serverOnlyResponse = process.env.OREBRIDGE_EXPECT_SERVER_TIME_ONLY === '1'
    ? page.waitForResponse(response => new URL(response.url()).pathname === '/api/observations' && response.ok()) : null;
  await page.getByRole('button', { name: 'Connect read-only' }).click();
  if (serverOnlyResponse) {
    const payload = await (await serverOnlyResponse).json();
    assert.ok(payload.records.length > 0);
    assert.ok(payload.records.every(row => row.source_time === null && typeof row.server_time === 'string'
      && row.freshness_basis === 'server' && row.quality === 'good'));
  }
  try { await page.locator('[data-source-state="connected"]').waitFor({ timeout: 15000 }); }
  catch (error) {
    const state = await page.locator('[data-source-state]').first().getAttribute('data-source-state');
    const alerts = await page.getByRole('alert').allTextContents();
    throw new Error('Connection state: ' + state + '; alerts: ' + alerts.join(' | ') + ' network: ' + networkErrors.join(' | '), {cause:error});
  }
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  await page.getByRole('button',{name:'2D site plan',exact:true}).click();
  const streamRate=page.locator('[data-area-flow-ledger="flotation"] [data-stream-observation="S16"]');
  await streamRate.getByText('18.6 t/h',{exact:true}).waitFor();
  await streamRate.getByText(/FL1.concentrate/).waitFor();
  assert.equal(await streamRate.getAttribute('data-state'),'available');
  const missingRate=page.locator('[data-area-flow-ledger="flotation"] [data-stream-observation="S17"]');
  await missingRate.getByText('No valid measurement',{exact:true}).waitFor();
  await page.locator('[data-asset-inspector="FL1"] [data-stream-observation="S16"]').getByText('18.6 t/h',{exact:true}).waitFor();
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  const mapping = page.getByRole('region', {name:'Engine mapping readiness'});
  await mapping.getByRole('button', {name:'Inspect mappings'}).click();
  await mapping.getByText('Rougher flotation', {exact:true}).waitFor();
  await mapping.getByText('Declared inputs complete', {exact:true}).first().waitFor();
  await mapping.getByText('Mapping incomplete', {exact:true}).first().waitFor();
  await page.getByRole('tab',{name:'3D scene',exact:true}).click();
  const motion=page.getByRole('checkbox',{name:'Animate bound live flows'});
  await motion.check();
  await page.getByText(/flows available/).waitFor();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>document.querySelector('input[type="checkbox"]:disabled')!==null);
  assert.equal(await motion.isChecked(),false);
  await page.emulateMedia({reducedMotion:'no-preference'});
  // Import one bound asset and retain the rest of the plant context.
  const vertices=Buffer.from(new Float32Array([0,0,0, 2,0,0, 0,2,0]).buffer);
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{translation:[10,0,20],children:[1]},{mesh:0,extras:{assetId:'FL1'}}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    buffers:[{byteLength:vertices.length,uri:'data:application/octet-stream;base64,'+vertices.toString('base64')}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:vertices.length,target:34962}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[2,2,0]}]};
  const upload=page.getByLabel('Import glTF',{exact:true});
  await upload.setInputFiles({name:'partial.gltf',mimeType:'model/gltf+json',buffer:Buffer.from(JSON.stringify(gltf))});
  await page.locator('[data-imported-assets="1"]').waitFor();
  await page.getByText('Imported and reference geometry',{exact:true}).waitFor();
  const invalid=structuredClone(gltf);invalid.nodes[1].extras.assetId='UNKNOWN';
  await upload.setInputFiles({name:'invalid.gltf',mimeType:'model/gltf+json',buffer:Buffer.from(JSON.stringify(invalid))});
  await page.getByRole('alert').getByText(/Unknown/).waitFor();
  assert.equal(await page.locator('[data-imported-assets="1"]').count(),1);
  assert.equal(await page.locator('[data-scene-assets="36"]').count(),1);
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  await page.getByLabel('Plant area',{exact:true}).selectOption('water-balance');
  await page.getByRole('tab',{name:'3D scene',exact:true}).click();
  await page.locator('[data-imported-assets="1"][data-scene-assets="36"]').waitFor();
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  await page.getByLabel('Plant area',{exact:true}).selectOption('flotation');
  await page.getByRole('tab',{name:'3D scene',exact:true}).click();
  await page.locator('[data-imported-assets="1"][data-scene-assets="36"]').waitFor();
  await page.getByRole('button',{name:'Restore reference'}).click();
  await page.locator('[data-imported-assets="0"]').waitFor();
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  await page.getByRole('tab',{name:'Trends',exact:true}).click();
  const health = page.getByRole('region', {name:'Connection measurements'});
  await health.getByText('Last request duration', {exact:true}).waitFor();
  await health.getByText('Usable tags in latest response', {exact:true}).waitFor();
  await page.getByLabel('Observed variable').waitFor();
  await page.getByText('History from this connection;', { exact: false }).waitFor();
  await page.locator('.uplot').first().waitFor({ timeout: 15000 });
  assert.equal(await page.getByLabel('Observed variable').inputValue(), 'FL1.feed');
  await page.getByRole('tab', { name: 'CAOS engines', exact: true }).click();
  const pull = page.getByRole('region', { name: 'Observed mass pull' });
  await pull.getByText('2.58 %', { exact: true }).waitFor({ timeout: 15000 });
  await pull.getByText(/Copper recovery requires assays/).waitFor();
  const gatewayWls = page.getByRole('region', { name: 'Gateway WLS' });
  await gatewayWls.getByText(/orebridge.reference.weighted_reconcile/).waitFor();
  const wls = page.getByRole('region', { name: 'Browser WLS reference' });
  await wls.getByText(/Weights are not site-calibrated/).waitFor();
  await wls.getByRole('cell', { name: 'FL1.concentrate', exact: true }).waitFor();
  assert.equal(await wls.getByRole('row').count(), 4);
  const huber = page.getByRole('region', { name: 'Huber reconciliation' });
  await huber.getByText(/Gateway-executed Huber/).waitFor();
  await huber.getByText(/Initial values are illustrative/).waitFor();
  assert.equal(await huber.getByRole('row').count(), 4);
  await huber.getByLabel('FL1.concentrate σ (t/h)').fill('0');
  await huber.getByText('Enter three valid positive standard deviations.').waitFor();
  await huber.getByLabel('FL1.concentrate σ (t/h)').fill('2');
  await huber.getByRole('cell', { name: 'FL1.concentrate', exact: true }).waitFor();
  await page.getByRole('tab', {name:'Plant layout', exact:true}).click();
  const rougher = page.locator('article.ob-evidence').filter({has: page.getByRole('heading', {name: /^FL1 ·/})});
  const cleaner = page.locator('article.ob-evidence').filter({has: page.getByRole('heading', {name: /^FL2 ·/})});
  await rougher.getByRole('region', {name:'Gateway WLS'}).getByText(/orebridge.reference.weighted_reconcile/).waitFor();
  await rougher.getByRole('region', {name:'Huber reconciliation'}).getByText(/Gateway-executed Huber/).waitFor();
  await cleaner.getByRole('region', {name:'Gateway WLS'}).getByRole('cell', {name:'FL2.tailings', exact:true}).waitFor();
  const cleanerHuber = cleaner.getByRole('region', {name:'Huber reconciliation'});
  await cleanerHuber.getByText(/Gateway-executed Huber/).waitFor();
  const editedCleaner = page.waitForRequest(request => new URL(request.url()).searchParams.get('cleaner_sigma') === '4,2,10');
  await cleanerHuber.getByLabel('FL2.feed σ (t/h)').fill('4');
  await editedCleaner;
  await cleanerHuber.getByText(/Gateway-executed Huber/).waitFor();
  assert.equal(await rougher.getByLabel('FL1.feed σ (t/h)').inputValue(), '10');
  await page.getByRole('tab', { name: 'Areas', exact: true }).click();
  await page.getByLabel('Plant area', { exact: true }).selectOption('water-balance');
  await page.getByRole('tab', { name: 'Plant layout', exact: true }).click();
  const water = page.getByRole('region', { name: 'Observed net volume' }).first();
  await water.getByText(/Trapezoidal integral of inflow minus outflow/).waitFor();
  await water.locator('strong').waitFor({ timeout: 15000 });
  await page.getByRole('tab', { name: 'Areas', exact: true }).click();
  await page.getByLabel('Plant area', { exact: true }).selectOption('thickening-filtration');
  const thickener = page.getByRole('region', { name: 'Thickener flow ratio' }).first();
  await thickener.getByText('90 %', { exact: true }).waitFor();
  await thickener.getByText(/Overflow and accumulation are unmeasured/).waitFor();
  await page.getByRole('tab', { name: 'Areas', exact: true }).click();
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
  await page.route('**/api/observations*', intercept);
  await page.getByRole('tab', { name: 'Source', exact: true }).click();
  await page.locator('[data-source-state="unavailable"]').waitFor({ timeout: 15000 });
  await page.getByText(/without fresh, valid observations/).waitFor();
  mode = 'bad';
  for (let i = 0; i < 100 && !badResponses; i++) await page.waitForTimeout(100);
  assert.ok(badResponses > 0, 'bad snapshot was not exercised');
  assert.equal(await page.locator('[data-source-state="connected"]').count(), 0);
  await page.getByRole('button', { name: /Open this case in focus mode/ }).click();
  await page.locator('.ob-focus-inspector').getByText('Source observation is stale').first().waitFor();
  await page.unroute('**/api/observations*', intercept);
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
