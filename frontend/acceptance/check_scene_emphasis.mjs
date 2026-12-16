import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base=process.argv[2]??'http://127.0.0.1:4179';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
try {
  await page.goto(base+'/app?area=flotation&asset=FL1&view=3d');
  const scene=page.locator('.ob-scene-wrap');
  await scene.locator('canvas').waitFor();
  await page.getByLabel('Equipment',{exact:true}).selectOption('FL2');
  await page.waitForURL(u=>u.searchParams.get('asset')==='FL2');
  await page.locator('.ob-scene-wrap[data-selected-asset="FL2"]').waitFor();
  await page.getByRole('button',{name:'Top view',exact:true}).click();
  await page.getByRole('button',{name:'Overview',exact:true}).click();
  await page.getByLabel('Plant area',{exact:true}).selectOption('grinding');
  await page.locator('.ob-scene-wrap[data-scope="grinding"]').waitFor();
  await page.getByLabel('Equipment',{exact:true}).selectOption('SAG');
  await page.locator('.ob-scene-wrap[data-selected-asset="SAG"]').waitFor();
  assert.equal(await scene.locator('canvas').count(),1);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Export GLB'}).click()]);
  const file=await download.path();
  await page.locator('input[type=file]').setInputFiles({name:'roundtrip.glb',mimeType:'model/gltf-binary',buffer:await readFile(file)});
  await page.getByText('Imported geometry',{exact:true}).waitFor();
  await page.getByLabel('Equipment',{exact:true}).selectOption('CY1');
  await page.locator('.ob-scene-wrap[data-selected-asset="CY1"]').waitFor();
  assert.deepEqual(errors,[]);
  console.log('3D selection, camera controls and area scope passed');
} finally {await browser.close();}
