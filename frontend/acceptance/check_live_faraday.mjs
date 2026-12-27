import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from './browser.mjs';

const [base, gateway] = process.argv.slice(2);
if (!base || !gateway || !process.env.OREBRIDGE_TEST_TOKEN) throw Error('Missing local journey settings');
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({viewport:{width:1440,height:900}});
if (new URL(base).protocol === 'https:' && new URL(gateway).hostname === '127.0.0.1') {
  await page.context().grantPermissions(['local-network-access'], {origin:new URL(base).origin});
}
const errors = [];
page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto(base + '/app?area=leach-sx-ew&asset=EW1&view=overview');
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  await page.getByLabel('Gateway URL',{exact:true}).fill(gateway);
  await page.getByLabel('Access token',{exact:true}).fill(process.env.OREBRIDGE_TEST_TOKEN);
  await page.getByRole('button',{name:'Connect read-only',exact:true}).click();
  await page.getByText('Read-only plant source',{exact:true}).waitFor({timeout:15000});
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  await page.getByLabel('Equipment',{exact:true}).selectOption('EW1');
  const panel = page.getByRole('region',{name:'Observed Faraday balance'});
  await panel.getByLabel('Energized cells in one series string').fill('200');
  await panel.getByRole('checkbox').check();
  await panel.getByText('92 %',{exact:true}).waitFor({timeout:15000});
  await panel.getByText('16,800 kW',{exact:true}).waitFor();
  await page.getByLabel('Equipment',{exact:true}).selectOption('CAT');
  await panel.getByLabel('Energized cells in one series string').waitFor();
  assert.equal(await panel.getByRole('checkbox').isChecked(),false);
  assert.deepEqual(errors,[]);
  console.log('Loopback OPC UA and deployed browser Faraday balance journey passed.');
} finally {
  await browser.close();
}
