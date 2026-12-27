import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { workload } from './plant-scale-workload.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=process.env.OREBRIDGE_SCENE_OUTPUT;
if(!output || !process.env.TEMP) throw Error('Set output and temporary directory');
const hash=b=>createHash('sha256').update(b).digest('hex');
const graphBytes=await readFile(path.join(root,'../data/derived/plant.json'));
const graph=workload(JSON.parse(graphBytes),250);
const sources=['src/workbench/scene.ts','src/workbench/scene-instances.ts','src/workbench/stream-batches.ts',
  'src/workbench/flow-instances.ts','src/workbench/scene-emphasis.ts','src/workbench/scene-batching.ts',
  'src/workbench/PlantScene.tsx','src/workbench/Workbench.tsx','src/workbench/scope-view.ts','scripts/plant-scale-workload.mjs','scripts/check-scene-instances.mjs'];
const hashes=Object.fromEntries(await Promise.all(sources.map(async s=>[s,hash((await readFile(path.join(root,s),'utf8')).replace(/\r\n/g,'\n'))])));
const server=await createServer({root,cacheDir:path.join(process.env.TEMP,'orebridge-vite-instances'),
  server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}}), errors=[], selections=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.route('**/data/plant.json**',r=>r.fulfill({contentType:'application/json',body:JSON.stringify(graph)}));
  const started=performance.now();
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/app?view=3d&area=global',
    {waitUntil:'domcontentloaded',timeout:90000});
  const canvas=page.getByTestId('plant-scene').locator('canvas');
  await canvas.waitFor({timeout:90000});
  await page.locator('.ob-scene-caption').waitFor({timeout:90000});
  const loadMs=performance.now()-started;
  await page.getByRole('button',{name:'Overview',exact:true}).click();
  const select=page.getByLabel('Equipment',{exact:true});
  for(const index of [0,100,249]) {
    const id=graph.assets[index].id,t=performance.now();
    await select.selectOption(id);
    await page.waitForFunction(id=>document.querySelector('.ob-scene-wrap')?.getAttribute('data-selected-asset')===id,id);
    selections.push({id,ms:performance.now()-t,screenshotSha256:hash(await canvas.screenshot())});
  }
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  const area=page.getByLabel('Plant area',{exact:true});
  const areaIds=await area.locator('option').evaluateAll(options=>options.map(o=>o.value));
  const navigated=[];
  for(const id of areaIds) {
    await area.selectOption(id);
    await page.locator(`.ob-scene-wrap[data-scope="${id}"]`).waitFor({timeout:30000});
    const view=new URL(page.url()).searchParams.get('view');
    if(view!=='3d')throw Error('Area navigation changed the 3D view: '+id);
    navigated.push(id);
  }
  await area.selectOption('global');
  await page.locator('.ob-scene-wrap[data-scope="global"]').waitFor();
  const contextLost=await canvas.evaluate(c=>c.getContext('webgl2')?.isContextLost()??true);
  if(contextLost||errors.length || new Set(selections.map(s=>s.screenshotSha256)).size<2)
    throw Error(JSON.stringify({contextLost,errors,selections}));
  const result={schema:'orebridge.scene-instance-journey/v1',scope:'local synthetic 250-asset functional check, not capacity qualification',
    browser:browser.version(),renderer:'SwiftShader',assets:graph.assets.length,streams:graph.streams.length,
    graphSha256:hash(graphBytes),sources:hashes,loadMs,selections,navigated,contextLost,errors};
  await writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({assets:result.assets,streams:result.streams,selected:selections.map(s=>s.id),errors}));
} finally {await browser.close();await server.close();}
