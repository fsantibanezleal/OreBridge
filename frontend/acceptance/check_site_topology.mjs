import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { launchAcceptanceBrowser } from './browser.mjs';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const site = JSON.parse(await readFile(new URL('../../docs/contracts/examples/site-plant-graph.json', import.meta.url), 'utf8'));
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({viewport:{width:1280,height:800}});
page.setDefaultTimeout(15000);
const reply = (route, body, status = 200) => route.fulfill({status, contentType:'application/json', body:JSON.stringify(body)});
try {
  await page.route('**/qa-topology/api/site-graph', route => reply(route, site));
  await page.route('**/qa-topology/api/site-engine-bindings', route => reply(route, {detail:'site_engine_bindings_not_configured'}, 404));
  await page.route('**/qa-topology/api/site-layout', route => reply(route, {detail:'site_layout_not_configured'}, 404));
  await page.route('**/qa-topology/api/observations*', route => {
    const time = new Date().toISOString();
    return reply(route, {schema:'orebridge.observations/v1', source:'site-opc-ua', graph_revision:site.revision,
      records:[{tag_id:'MILL_A.discharge',asset_id:'MILL_A',unit:'t/h',value:720,quality:'good',
      sequence:Date.now(),source_time:time,server_time:time,receipt_time:time,freshness_basis:'source'}]});
  });
  await page.goto(base + '/app?view=schematic');
  await page.getByRole('tab', {name:'Source', exact:true}).click();
  await page.getByLabel('Gateway URL', {exact:true}).fill(base + '/qa-topology');
  await page.getByLabel('Access token', {exact:true}).fill('browser-test-token-123456789');
  await page.getByRole('button', {name:'Connect read-only', exact:true}).click();
  await page.getByText('Read-only plant source', {exact:true}).waitFor();
  await page.getByRole('tab', {name:'Areas', exact:true}).click();
  await page.getByRole('region', {name:'Scrollable site schematic'}).waitFor();
  const millNode=page.locator('.ob-site-topology-node[aria-label="MILL_A · Mill A"]');
  await millNode.hover();
  const equipmentPreview=page.locator('[data-asset-preview="MILL_A"]');
  await equipmentPreview.getByText('MILL_A.discharge',{exact:true}).waitFor();
  await equipmentPreview.getByText('720 t/h',{exact:false}).waitFor();
  const streamNode=page.locator('.ob-site-topology-hit[aria-label^="M_TO_C"]');
  await streamNode.focus();
  await page.locator('.ob-site-stream-preview').getByText('M_TO_C ·',{exact:false}).waitFor();
  await page.locator('.ob-site-stream-preview [data-stream-observation="M_TO_C"]').waitFor();
  await streamNode.press('Enter');
  assert.equal(await streamNode.getAttribute('aria-pressed'),'true');
  const clipped = await page.locator('.ob-site-topology-node').evaluateAll(nodes => nodes.flatMap(node => {
    const rect = node.querySelector('rect');
    if (!rect) return ['missing equipment outline'];
    const width = Number(rect.getAttribute('width')), height = Number(rect.getAttribute('height'));
    return [...node.querySelectorAll(':scope > text')].filter(text => {
      const b = text.getBBox(); return b.x < 0 || b.y < 0 || b.x + b.width > width || b.y + b.height > height;
    }).map(text => text.textContent);
  }));
  assert.deepEqual(clipped, [], 'Equipment labels must fit their outlines');
  await page.getByRole('tab', {name:'Plant layout', exact:true}).click();
  await page.getByRole('button', {name:'Global overview', exact:true}).first().click();
  await page.getByRole('region', {name:'Scrollable area map'}).waitFor();
  await page.getByLabel('Inspect stream').selectOption('M_TO_C');
  assert.equal(await page.locator('.ob-site-topology-scroll g.active > .ob-site-topology-route').count(), 1);
  await page.locator('.ob-schematic-stream-detail').getByText('M_TO_C ·', {exact:false}).waitFor();
  await page.locator('.ob-site-topology [data-stream-observation="M_TO_C"][data-state="available"]').waitFor();
  await page.getByRole('tab', {name:'Process circuit', exact:true}).click();
  await page.getByRole('tab', {name:'Areas', exact:true}).click();
  const area = page.getByLabel('Plant area', {exact:true});
  assert.equal(await area.locator('option[value="mine-extraction"]').count(), 0);
  await area.selectOption('flotation');
  await page.getByRole('region', {name:'Scrollable site schematic'}).waitFor();
  await page.getByLabel('Inspect stream').selectOption('M_TO_C');
  await page.locator('.ob-schematic-stream-detail').getByText('M_TO_C ·', {exact:false}).waitFor();
  await page.locator('.ob-site-topology [data-stream-observation="M_TO_C"][data-state="available"]').waitFor();
  await page.getByRole('button', {name:'MILL_A', exact:true}).click();
  await area.selectOption('grinding');
  await page.getByRole('button', {name:'MILL_A · Mill A', exact:true}).waitFor();
  await page.getByRole('tab', {name:'Plant layout', exact:true}).click();
  await page.getByRole('button', {name:'2D site plan', exact:true}).first().click();
  await page.getByRole('region', {name:'Scrollable operator site plan'}).waitFor();
  assert.equal(await page.locator('[data-metric-footprint="MILL_A"]').count(), 1);
  assert.equal(await page.locator('[data-metric-footprint="SAG"]').count(), 0);
  await page.getByRole('tab', {name:'3D scene', exact:true}).click();
  await page.getByTestId('plant-scene').locator('canvas').waitFor();
  assert.equal(await page.locator('[data-scope="grinding"][data-visible-assets="1"]').count(), 1);
  await page.getByRole('tab', {name:'Source', exact:true}).click();
  await page.getByRole('button', {name:'Disconnect', exact:true}).click();
  await page.getByText('Synthetic reference', {exact:true}).waitFor();
  await page.getByRole('tab', {name:'Areas', exact:true}).click();
  assert.equal(await area.locator('option[value="mine-extraction"]').count(), 1);
  assert.equal(await page.getByRole('region', {name:'Scrollable site schematic'}).count(), 0);

  const large=structuredClone(site);
  large.revision='large-test-1';
  for(let i=0;i<25;i++) large.assets.push({...structuredClone(site.assets[0]),id:`MILL_EXTRA_${i}`,
    name:{en:`Extra mill ${i}`,es:`Molino adicional ${i}`},position:[100+i*20,0,0]});
  large.streams.push({id:'LARGE_LINK',source:'MILL_A',target:'MILL_EXTRA_24',material:'slurry',
    nominal:42,unit:'t/h',delay_s:null,water_m3_h:null});
  await page.route('**/qa-large/api/site-graph',route=>reply(route,large));
  await page.route('**/qa-large/api/site-engine-bindings',route=>reply(route,{detail:'site_engine_bindings_not_configured'},404));
  await page.route('**/qa-large/api/site-layout',route=>reply(route,{detail:'site_layout_not_configured'},404));
  await page.route('**/qa-large/api/observations*',route=>{
    const time=new Date().toISOString();
    return reply(route,{schema:'orebridge.observations/v1',source:'site-opc-ua',graph_revision:large.revision,
      records:[{tag_id:'MILL_A.discharge',asset_id:'MILL_A',unit:'t/h',value:720,quality:'good',
        sequence:Date.now(),source_time:time,server_time:time,receipt_time:time,freshness_basis:'source'}]});
  });
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  await page.getByLabel('Gateway URL',{exact:true}).fill(base+'/qa-large');
  await page.getByLabel('Access token',{exact:true}).fill('browser-test-token-123456789');
  await page.getByRole('button',{name:'Connect read-only',exact:true}).click();
  await page.getByText('Read-only plant source',{exact:true}).waitFor();
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  await page.getByLabel('Plant area',{exact:true}).selectOption('global');
  await page.getByRole('tab',{name:'Process circuit',exact:true}).click();
  await page.getByLabel('Inspect stream').selectOption('LARGE_LINK');
  await page.locator('.ob-site-topology-node.linked-endpoint[aria-label^="MILL_EXTRA_24"]').waitFor();
  assert.equal(await page.locator('.ob-site-topology-scroll g.active > .ob-site-topology-route').count(),1);
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await page.locator('.ob-site-topology-node.linked-endpoint[aria-label^="MILL_A"]').waitFor();
  assert.equal(await page.locator('.ob-site-topology-scroll g.active > .ob-site-topology-route').count(),1);
  console.log('Operator topology, directed stream evidence, area selection and disconnect passed.');
} finally { await browser.close(); }
