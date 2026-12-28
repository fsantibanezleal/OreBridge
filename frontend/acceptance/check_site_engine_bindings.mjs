import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { launchAcceptanceBrowser } from './browser.mjs';

const base = (process.argv[2] || 'https://orebridge.fasl-work.com').replace(/\/$/, '');
const site = JSON.parse(await readFile(new URL('../../docs/contracts/examples/site-plant-graph.json', import.meta.url), 'utf8'));
const example = JSON.parse(await readFile(new URL('../../docs/contracts/examples/site-engine-result.json', import.meta.url), 'utf8'));
for (const [tag_id,unit] of [['MILL_A.speed','rpm'],['MILL_A.fill','%']])
  site.tags.push({tag_id,asset_id:'MILL_A',unit,minimum:0,label:{en:tag_id,es:tag_id}});
const secondBinding=JSON.parse(JSON.stringify(example.binding).replaceAll('MILL_A','MILL_B'));
const secondAsset=structuredClone(site.assets.find(a=>a.id==='MILL_A'));
secondAsset.id='MILL_B'; secondAsset.position[0]+=35;
site.assets.push(secondAsset);
site.tags.push(...site.tags.filter(t=>t.asset_id==='MILL_A').map(t=>({...t,asset_id:'MILL_B',tag_id:t.tag_id.replace('MILL_A','MILL_B')})));
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({viewport:{width:1280,height:800}});
page.setDefaultTimeout(20000);
const reply = (route,body,status=200) => route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
function snapshot(asset='MILL_A', sequence=1) {
  const now = new Date().toISOString();
  const response = structuredClone(example);
  response.result.evaluated_at = response.result.completed_at = now;
  for (const row of [...response.evidence,...response.result.observations]) {
    row.source_time = row.server_time = row.receipt_time = now;
    row.sequence = sequence;
  }
  return asset==='MILL_B'?JSON.parse(JSON.stringify(response).replaceAll('MILL_A','MILL_B')):response;
}
try {
  let sequence=0;
  const batches=new Map();
  await page.route('**/qa-bindings/api/site-graph', route => reply(route,site));
  await page.route('**/qa-bindings/api/site-layout', route => reply(route,{detail:'site_layout_not_configured'},404));
  await page.route('**/qa-bindings/api/site-engine-bindings', route => reply(route,{
    schema:'orebridge.site-engine-bindings/v2',graph_revision:site.revision,bindings:[example.binding,secondBinding]}));
  await page.route('**/qa-bindings/api/observations*', route => {
    sequence++;
    const batch={MILL_A:snapshot('MILL_A',sequence),MILL_B:snapshot('MILL_B',sequence)};
    batches.set(sequence,batch);
    if(batches.size>16)batches.delete(batches.keys().next().value);
    const evidence = [...batch.MILL_A.evidence,...batch.MILL_B.evidence];
    return reply(route,{schema:'orebridge.observations/v1',source:'site-opc-ua',graph_revision:site.revision,records:evidence});
  });
  let runs = 0;
  await page.route('**/qa-bindings/api/models/site/milldem*', route => {
    runs++;
    const query=new URL(route.request().url()).searchParams;
    const asset=query.get('asset_id');
    assert.ok(['MILL_A','MILL_B'].includes(asset));
    const data = batches.get(Number(query.get('sequence')))?.[asset];
    assert.ok(data, 'Engine must use a displayed observation batch');
    const response=structuredClone(data);
    if (runs === 2) response.graph_revision = 'wrong-site';
    return reply(route,response);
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
  assert.equal(await workspace.locator('[data-site-engine]').count(),2);
  await workspace.getByRole('button',{name:'MILL_B',exact:true}).click();
  await workspace.getByRole('button',{name:'Run MillDEM on snapshot'}).click();
  await workspace.getByText('Simulation snapshot',{exact:true}).waitFor();
  assert.equal(runs,3);
  await page.getByRole('tab',{name:'3D scene',exact:true}).click();
  await page.getByLabel('Information layer',{exact:true}).selectOption('engines');
  const legend=page.getByRole('region',{name:'Bound engines'});
  await legend.getByRole('button',{name:/MILL_A.*MillDEM/}).waitFor();
  await legend.getByRole('button',{name:/MILL_B.*MillDEM/}).waitFor();
  assert.equal(await legend.getByText(/Matches current snapshot|Earlier snapshot/).count(),2);
  await page.getByLabel('Plant area',{exact:true}).selectOption('global');
  await page.getByRole('tab',{name:'CAOS engines',exact:true}).click();
  await workspace.getByText(/Matches current snapshot|Earlier snapshot/).first().waitFor();
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  await page.getByRole('button',{name:'Disconnect',exact:true}).click();
  await page.getByRole('tab',{name:'CAOS engines',exact:true}).click();
  assert.equal(await page.getByRole('region',{name:'Operator engine workspace'}).count(),0);

  console.log('Operator asset model execution, evidence identity and mismatched revision refusal passed.');
} finally { await browser.close(); }
