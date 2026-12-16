// Product interactions, in addition to the complete shared-shell browser matrix.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile, stat, readFile } from 'node:fs/promises';
const base=process.env.OREBRIDGE_PREVIEW_URL||'https://orebridge.fasl-work.com';
const out=process.env.OREBRIDGE_QA_ROOT;
const graph=JSON.parse(await readFile(new URL('../../data/derived/plant.json',import.meta.url),'utf8'));
let build={};
if(!out)throw Error('Set OREBRIDGE_QA_ROOT to an external temporary directory');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(10000);const errors=[];const checks=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const tab=name=>page.getByRole('tab',{name,exact:true});
async function sliderTo(locator,target){
 const current=Number(await locator.inputValue()),step=Number(await locator.getAttribute('step')||1);
 await locator.focus();const minimum=Number(await locator.getAttribute('min')||0);
 if(target===minimum){await locator.press('Home');return;}
 for(let i=0;i<Math.round(Math.abs(target-current)/step);i++)await locator.press(target>current?'ArrowRight':'ArrowLeft');
}
async function checked(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
try{
 build=await page.request.get(base+'/build.json').then(r=>{if(!r.ok())throw Error(`build metadata HTTP ${r.status()}`);return r.json();});
 await page.goto(base+'/app');await tab('Plant layout').waitFor();await page.getByRole('button',{name:'Global overview',exact:true}).waitFor();
 await page.screenshot({path:out+'/global-overview.png',fullPage:true});
 await checked('global overview drills into a dedicated schematic in each of the nine plant areas',async()=>{
  const areas=['mine-extraction','crushing-stockpiling','grinding','flotation','leach-sx-ew','thickening-filtration','water-balance','tailings','utilities'];
  for(const area of areas){
   await page.getByLabel('Plant area',{exact:true}).selectOption(area);
   if(area==='water-balance'){
    await page.getByRole('region',{name:'Water balance diagram',exact:true}).waitFor();
    const scroll=page.getByRole('region',{name:'Scrollable water balance',exact:true});
    assert.ok(await scroll.isVisible(),'water balance schematic must be visible in its area view');
    const pageSize=await page.evaluate(()=>({height:document.documentElement.scrollHeight,viewport:innerHeight}));
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    assert.ok(await page.evaluate(()=>window.scrollY+innerHeight>=document.documentElement.scrollHeight-2),`lower water-balance content must be reachable: ${JSON.stringify(pageSize)}`);
    await page.screenshot({path:out+'/water-balance-schematic-bottom.png',fullPage:true});
   }else await page.getByTestId(`area-schematic-${area}`).waitFor();
  }
  assert.equal(await page.locator('[data-testid="area-schematic-utilities"]').count(),1);
  await page.getByLabel('Plant area',{exact:true}).selectOption('flotation');
 });
 await checked('shared identity and keyboard process selection',async()=>{
  await page.getByLabel('Plant area',{exact:true}).selectOption('flotation');
  await page.getByTestId('area-schematic-flotation').waitFor();
  await page.getByLabel('Equipment',{exact:true}).selectOption('FL1');
  await tab('Process circuit').click();
  const cyclone=page.getByRole('button',{name:/^FL1 Rougher flotation bank/});await cyclone.focus();await cyclone.press('Enter');
  assert.equal(await page.getByLabel('Equipment',{exact:true}).inputValue(),'FL1');
  assert.equal(await cyclone.getAttribute('aria-pressed'),'true');
  await tab('CAOS engines').click();await page.getByRole('button',{name:'CAOS_OreFlow → FL1',exact:true}).click();assert.equal(await page.getByLabel('Equipment',{exact:true}).inputValue(),'FL1');
 });
 await checked('timeline, case quality and method state',async()=>{
  await tab('Areas').click();await page.getByLabel('Plant area',{exact:true}).selectOption('grinding');await page.getByLabel('Equipment',{exact:true}).selectOption('SAG');
  await page.getByRole('combobox',{name:'Replay case',exact:true}).selectOption('PL-04');
  await tab('Controls').click();await sliderTo(page.getByLabel('Replay time',{exact:true}),90);
  assert.ok(Math.abs(Number(await page.getByLabel('Replay time',{exact:true}).inputValue())-90)<=2,'replay slider should settle within one native increment');
  await tab('Areas').click();await tab('3D scene').click();await page.getByTestId('plant-scene').waitFor();
  await page.getByText('No observation',{exact:true}).waitFor();
  assert.ok(await page.getByText('Unavailable / unscorable',{exact:true}).count());
  await tab('Areas').click();await page.getByRole('combobox',{name:'Replay case',exact:true}).selectOption('PL-01');
 });
 await checked('connected downstream controls propagate to cathode output',async()=>{
  await tab('Areas').click();await page.getByLabel('Plant area',{exact:true}).selectOption('leach-sx-ew');await page.getByLabel('Equipment',{exact:true}).selectOption('EW1');await tab('CAOS engines').click();
  assert.match(await page.locator('.ob-route').textContent(),/Cathode copper/);
  await tab('Controls').click();await page.getByText('Process model controls',{exact:true}).click();
  const current=page.getByRole('slider',{name:/Electrowinning current/});await sliderTo(current,0);
  await page.waitForFunction(()=>document.querySelector('.ob-route')?.textContent?.includes('0 kg/h'));
  assert.match(await page.locator('.ob-route').textContent(),/0 kg\/h/);
  await sliderTo(current,400);
 });
 await checked('GLB export round trip and hostile external resource refusal',async()=>{
  await tab('3D scene').click();await tab('Areas').click();await page.getByLabel('Plant area',{exact:true}).selectOption('grinding');await page.getByLabel('Equipment',{exact:true}).selectOption('SAG');
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export GLB',exact:true}).click();
  const file=out+'/reference.glb';await (await download).saveAs(file);assert.ok((await stat(file)).size>1000);
  await page.locator('input[type=file]').setInputFiles(file);await page.getByText('Imported geometry',{exact:false}).waitFor();
  const bad=out+'/external.gltf';await writeFile(bad,JSON.stringify({asset:{version:'2.0'},buffers:[{uri:'https://untrusted.invalid/geometry.bin'}],nodes:[{extras:{assetId:'SAG'}}]}));
  await page.locator('input[type=file]').setInputFiles(bad);await page.getByRole('alert').waitFor();assert.match(await page.getByRole('alert').innerText(),/External resources/);
 });
 await page.reload();await tab('Plant layout').waitFor();await page.getByLabel('Plant area',{exact:true}).selectOption('flotation');await tab('3D scene').click();await page.getByTestId('plant-scene').waitFor();
 await checked('engine overlay preserves external case provenance',async()=>{
  await page.getByLabel('Information layer',{exact:true}).selectOption('engines');
  await page.getByText('Upstream reference cases; these are not plant measurements.',{exact:false}).waitFor();
  await page.getByLabel('Information layer',{exact:true}).selectOption('observations');
 });
 await checked('3D scene identifies reference geometry without false performance metadata or a canvas overlay',async()=>{
  const caption=await page.locator('.ob-scene-caption').innerText();
  assert.match(caption,/reference geometry/i);
  assert.doesNotMatch(caption,/ms\/render|triangles/i);
  assert.equal(await page.locator('.ob-scene-hovercard').count(),0,'3D detail must not cover the canvas');
  assert.ok(await page.locator('.ob-scene canvas').count());
  assert.equal(await page.locator('.ob-scene-wrap').getAttribute('data-scope'),'flotation');
 });
 await checked('gateway accepts proven observations, refuses bad records and recovers after timeout',async()=>{
  // The HTTP boundary is controlled here; real asyncua server/client transport is tested in Python.
  const endpoint=base+'/qa-gateway';let mode='good',sequence=100,requests=0;
  const source=new Date(Date.now()-180000).toISOString();
  await page.route('**/qa-gateway/api/observations*',async route=>{
   assert.equal(route.request().headers().authorization,'Bearer browser-test-token-123456789');
   requests++;
   if(mode==='hang'){
    await new Promise(resolve=>setTimeout(resolve,7000));
    try{await route.fulfill({status:200,contentType:'application/json',body:'{}'});}catch{}
    return;
   }
   const now=Date.now();const row={tag_id:'ROM.feed',asset_id:'ROM',unit:'t/h',value:720,quality:'good',sequence:mode==='older'?sequence-1:++sequence,source_time:source,server_time:new Date(now-(mode==='stale'?20000:0)).toISOString(),receipt_time:new Date(now).toISOString(),freshness_basis:'server'};
   if(mode==='unit')row.unit='MW';if(mode==='asset')row.asset_id='SAG';
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({schema:'orebridge.observations/v1',source:mode==='source'?'synthetic-replay':'site-opc-ua',graph_revision:graph.revision,records:[row]})});
  });
  await tab('Areas').click();await page.getByLabel('Plant area',{exact:true}).selectOption('crushing-stockpiling');await page.getByLabel('Equipment',{exact:true}).selectOption('ROM');
  await tab('Source').click();
  await page.getByLabel('Gateway URL',{exact:true}).fill(endpoint);await page.getByLabel('Access token',{exact:true}).fill('browser-test-token-123456789');
  mode='hang';await page.getByRole('button',{name:'Connect read-only',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'TimeoutError'}).waitFor();mode='good';
  await tab('Areas').click();await tab('Process circuit').click();await page.waitForFunction(()=>document.querySelector('[data-asset-inspector=\"ROM\"]')?.textContent.includes('Valid observation'));
  const romInspector=page.locator('[data-asset-inspector=\"ROM\"]');assert.match(await romInspector.textContent(),/720/);
  for(const next of ['older','unit','asset','stale','source']){
   mode=next;const before=requests;await page.waitForFunction(()=>document.querySelector('[data-asset-inspector=\"ROM\"]')?.textContent.includes('No valid observation'));
   while(requests<=before)await page.waitForTimeout(100);
   assert.doesNotMatch(await romInspector.locator('.ob-inspector-signals').textContent(),/720/);
   mode='good';await page.waitForFunction(()=>document.querySelector('[data-asset-inspector=\"ROM\"]')?.textContent.includes('Valid observation'));
  }
  await tab('Trends').click();await page.getByText('History from this connection; missing or invalid source values leave gaps.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('browser-test-token')),false);
  await tab('Source').click();await page.getByRole('button',{name:'Disconnect',exact:true}).click();assert.equal(await page.getByLabel('Access token',{exact:true}).inputValue(),'');
  await tab('Controls').click();assert.equal(await page.getByLabel('Replay time',{exact:true}).isEnabled(),true);
  await tab('Areas').click();await tab('3D scene').click();await page.getByTestId('plant-scene').waitFor();
  await page.unroute('**/qa-gateway/api/observations*');
 });
 await checked('predictor curves render after warm-up gaps with finite axes and keyboard values',async()=>{
  await page.goto(base+'/benchmark');
  const plot=page.getByRole('group',{name:'PL-02: causal predictors',exact:true});
  await plot.waitFor();await plot.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const drawing=await plot.evaluate(el=>{
   const host=el.closest('.caos-chart'),canvas=el.querySelector('canvas');
   if(!canvas)return {ticks:0,greenColumns:0};
   const ctx=canvas.getContext('2d'),{width,height}=canvas,pixels=ctx.getImageData(0,0,width,height).data;
   const cols=new Set();
   for(let y=10;y<height-60;y++)for(let x=80;x<width-20;x++){
    const i=(y*width+x)*4,[r,g,b,a]=pixels.slice(i,i+4);
    if(a>100&&g>r*1.25&&g>b*1.05)cols.add(x);
   }
   return {ticks:Number(host?.getAttribute('data-ticks-y')),greenColumns:cols.size};
  });
  assert.ok(drawing.ticks>=2,`finite score axis required: ${JSON.stringify(drawing)}`);
  assert.ok(drawing.greenColumns>25,`Ridge must draw a curve rather than only a cursor dot: ${JSON.stringify(drawing)}`);
  await plot.focus();await plot.press('Home');
  assert.match(await page.locator('.caos-chart').filter({has:plot}).locator('.caos-chart-readout').innerText(),/not available/);
  for(let i=0;i<30;i++)await plot.press('ArrowRight');
  const readout=await page.locator('.caos-chart').filter({has:plot}).locator('.caos-chart-readout').innerText();
  assert.match(readout,/HGB/);assert.match(readout,/Ridge/);assert.doesNotMatch(readout,/not available|NaN/);
  await page.screenshot({path:out+'/predictor-curves.png',fullPage:true});
  await page.goto(base+'/app');await tab('Plant layout').waitFor();await page.getByRole('button',{name:'Global overview',exact:true}).waitFor();
 });
 await checked('phone Focus returns to the same equipment and language',async()=>{
  await page.setViewportSize({width:390,height:844});await page.goto(base+'/app?asset=TTH&view=3d&area=tailings');
  await page.getByTestId('plant-scene').waitFor();assert.equal(await page.getByLabel('Equipment',{exact:true}).inputValue(),'TTH');
  await page.getByRole('button',{name:'Open this case in focus mode',exact:true}).click();
  await page.waitForURL(/focus=1/);
  await page.getByRole('region',{name:/Focused plant visualization and selected data/}).waitFor();
  assert.equal(await page.getByLabel('Equipment',{exact:true}).inputValue(),'TTH');
  assert.equal(await page.locator('.ob-scene-wrap').getAttribute('data-scope'),'tailings');
  await page.screenshot({path:out+'/plant-focus-mobile-en.png',fullPage:true});
  await page.keyboard.press('Escape');
  assert.equal(await page.getByLabel('Equipment',{exact:true}).inputValue(),'TTH');
  await page.getByRole('button',{name:'Switch language',exact:true}).click();
  await page.getByLabel('Equipo',{exact:true}).waitFor();assert.equal(await page.getByLabel('Equipo',{exact:true}).inputValue(),'TTH');
  await page.getByRole('button',{name:/claro.*oscuro|light.*dark/i}).click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await page.screenshot({path:out+'/plant-phone-es.png',fullPage:true});
 });
 await page.setViewportSize({width:1440,height:1000});await page.getByRole('button',{name:/Switch language|Cambiar idioma/}).click();
 await tab('Areas').click();await page.getByLabel('Plant area',{exact:true}).selectOption('flotation');await page.getByLabel('Equipment',{exact:true}).selectOption('FL1');
 await page.getByRole('button',{name:'2D site plan',exact:true}).click();await page.waitForTimeout(300);await page.screenshot({path:out+'/flotation-site-plan.png',fullPage:true});
 await tab('Process circuit').click();await page.getByTestId('area-schematic-flotation').waitFor();await page.screenshot({path:out+'/flotation-schematic.png',fullPage:true});
 await tab('3D scene').click();await page.getByTestId('plant-scene').waitFor();await page.waitForTimeout(800);await page.screenshot({path:out+'/plant-desktop.png',fullPage:true});
 assert.deepEqual(errors,[],'browser exceptions or console errors');
 await writeFile(out+'/plant-ui-report.json',JSON.stringify({ok:true,base,build,checkedAt:new Date().toISOString(),checks,errors,livePlantSource:'not connected; gateway transport was intercepted with synthetic controlled records',screenshots:['global-overview.png','plant-desktop.png','flotation-site-plan.png','flotation-schematic.png','water-balance-schematic-bottom.png','plant-focus-mobile-en.png','plant-phone-es.png','predictor-curves.png'],renderer:'Chromium with software WebGL; emulated phone viewport'},null,2));
 console.log(`plant-ui: ${checks.length} interaction checks passed`);
}catch(e){await page.screenshot({path:out+'/failure.png',fullPage:true});await writeFile(out+'/plant-ui-report.json',JSON.stringify({ok:false,base,build,checkedAt:new Date().toISOString(),checks,errors,failure:String(e)},null,2));throw e;}finally{await browser.close();}

