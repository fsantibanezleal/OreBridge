import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from './browser.mjs';

const [base,gateway] = process.argv.slice(2);
if (!base || !gateway || !process.env.OREBRIDGE_TEST_TOKEN) throw Error('Missing journey settings');
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({viewport:{width:1440,height:900}});
if (new URL(base).protocol==='https:' && new URL(gateway).hostname==='127.0.0.1') {
  await page.context().grantPermissions(['local-network-access'],{origin:new URL(base).origin});
}
const errors=[];
page.on('pageerror', e=>errors.push(e.message));
try {
  await page.goto(base+'/app?area=crushing-stockpiling&asset=ROM&view=overview');
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  await page.getByLabel('Gateway URL',{exact:true}).fill(gateway);
  await page.getByLabel('Access token',{exact:true}).fill(process.env.OREBRIDGE_TEST_TOKEN);
  await page.getByRole('button',{name:'Connect read-only',exact:true}).click();
  await page.getByText('Read-only plant source',{exact:true}).waitFor({timeout:15000});
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  await page.getByLabel('Equipment',{exact:true}).selectOption('ROM');
  const panel=page.getByRole('region',{name:'Site BedBlend comparison'});
  await panel.getByRole('button',{name:'Compare parcel histories'}).click();
  await panel.getByText('Observed window comparison',{exact:false}).waitFor();
  await panel.getByRole('img',{name:'Stack and reclaim parcel copper assays by source time'}).waitFor();
  await panel.getByText('Variance ratio out/in',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Real OPC UA historian, BedBlend and browser comparison passed.');
} finally {
  await browser.close();
}
