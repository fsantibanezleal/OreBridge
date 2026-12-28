import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { launchAcceptanceBrowser } from './browser.mjs';

const base = (process.argv[2] || 'https://orebridge.fasl-work.com').replace(/\/$/, '');
const site = JSON.parse(await readFile(new URL('../../docs/contracts/examples/site-plant-graph.json', import.meta.url), 'utf8'));
const example = JSON.parse(await readFile(new URL('../../docs/contracts/examples/site-engine-result.json', import.meta.url), 'utf8'));
for (const [tag_id,unit] of [['MILL_A.speed','rpm'],['MILL_A.fill','%']])
  site.tags.push({tag_id,asset_id:'MILL_A',unit,minimum:0,label:{en:tag_id,es:tag_id}});
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({viewport:{width:1280,height:800}});
page.setDefaultTimeout(20000);
const reply = (route,body,status=200) => route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
function snapshot() {
  const now = new Date().toISOString();
  const response = structuredClone(example);
  response.result.evaluated_at = response.result.completed_at = now;
  for (const row of [...response.evidence,...response.result.observations]) {
    row.source_time = row.server_time = row.receipt_time = now;
  }
  return response;
}
try {
  await page.route('**/qa-bindings/api/site-graph', route => reply(route,site));
  await page.route('**/qa-bindings/api/site-layout', route => reply(route,{detail:'site_layout_not_configured'},404));
  await page.route('**/qa-bindings/api/site-engine-bindings', route => reply(route,{
    schema:'orebridge.site-engine-bindings/v1',graph_revision:site.revision,bindings:[example.binding]}));
  await page.route('**/qa-bindings/api/observations*', route => {
    const evidence = snapshot().evidence;
    return reply(route,{schema:'orebridge.observations/v1',source:'site-opc-ua',graph_revision:site.revision,records:evidence});
  });
  let runs = 0;
  await page.route('**/qa-bindings/api/models/site/milldem', route => {
    runs++;
    const data = snapshot();
    if (runs === 2) data.graph_revision = 'wrong-site';
    return reply(route,data);
  });
  await page.goto(base+'/app?view=schematic');
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  await page.getByLabel('Gateway URL',{exact:true}).fill(base+'/qa-bindings');
  await page.getByLabel('Access token',{exact:true}).fill('browser-test-token-123456789');
  await page.getByRole('button',{name:'Connect read-only',exact:true}).click();
  await page.getByText('Read-only plant source',{exact:true}).waitFor();
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  await page.getByLabel('Plant area',{exact:true}).selectOption('grinding');
  const inspector = page.locator('[data-asset-inspector="MILL_A"]');
  await inspector.getByRole('heading',{name:'MillDEM · MILL_A'}).waitFor();
  await inspector.getByRole('button',{name:'Run MillDEM on snapshot'}).click();
  await inspector.getByText('Simulation snapshot',{exact:true}).waitFor();
  assert.equal(runs,1);
  await inspector.getByRole('button',{name:'Run MillDEM on snapshot'}).click();
  await inspector.getByRole('alert').waitFor();
  assert.equal(runs,2);
  await page.getByRole('tab',{name:'CAOS engines',exact:true}).click();
  const workspace=page.getByRole('region',{name:'Operator engine workspace'});
  await workspace.getByRole('heading',{name:'Operator engine integrations'}).waitFor();
  await workspace.getByText(/Matches current snapshot|Earlier snapshot/).first().waitFor();
  await workspace.getByRole('button',{name:'MILL_A',exact:true}).waitFor();
  assert.equal(await workspace.locator('[data-site-engine]').count(),1);
  await page.getByRole('tab',{name:'3D scene',exact:true}).click();
  await page.getByLabel('Information layer',{exact:true}).selectOption('engines');
  const legend=page.getByRole('region',{name:'Bound engines'});
  await legend.getByRole('button',{name:/MILL_A.*MillDEM/}).waitFor();
  await legend.getByText(/Matches current snapshot|Earlier snapshot/).waitFor();
  await page.getByLabel('Plant area',{exact:true}).selectOption('global');
  await page.getByRole('tab',{name:'CAOS engines',exact:true}).click();
  await workspace.getByText(/Matches current snapshot|Earlier snapshot/).first().waitFor();
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  await page.getByRole('button',{name:'Disconnect',exact:true}).click();
  await page.getByRole('tab',{name:'CAOS engines',exact:true}).click();
  assert.equal(await page.getByRole('region',{name:'Operator engine workspace'}).count(),0);

  console.log('Operator asset model execution, evidence identity and mismatched revision refusal passed.');
} finally { await browser.close(); }
