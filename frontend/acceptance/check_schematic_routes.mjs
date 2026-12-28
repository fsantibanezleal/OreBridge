import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from './browser.mjs';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const browser = await launchAcceptanceBrowser();
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  await page.goto(base + '/app?area=flotation&asset=FL2&view=schematic&focus=1',{waitUntil:'networkidle'});
  await page.locator('.ob-process-schematic').waitFor();
  const streams = await page.locator('.ob-process-stream[data-stream-id]').evaluateAll(nodes =>
    nodes.map(n => ({id:n.getAttribute('data-stream-id'), material:n.getAttribute('data-material'),
      stroke:getComputedStyle(n.querySelector('[data-schematic-line]')).stroke, path:n.querySelector('[data-schematic-line]').getAttribute('d')})));
  const byId = Object.fromEntries(streams.map(s => [s.id,s]));
  assert.equal(byId.S17.stroke,byId.S19.stroke);
  assert.notEqual(byId.S17.stroke,byId.S22.stroke);
  assert.notEqual(byId.S16.stroke,byId.S31.stroke);
  assert.notEqual(byId.S17.path,byId.S18.path);
  assert.match(byId.S17.path,/H1000/);
  assert.match(byId.S18.path,/H1080/);
  const stream=page.getByRole('button',{name:/S17 · FL2 → RGM/});
  await stream.focus();
  await stream.press('Enter');
  const detail=page.getByRole('region',{name:'Selected stream'});
  await detail.getByText('S17 · Concentrate').waitFor();
  await detail.getByRole('button',{name:'Clear'}).click();
  await detail.waitFor({state:'detached'});
  console.log('Flotation material colors, recycle lanes and stream inspection verified.');
} finally {
  await browser.close();
}
