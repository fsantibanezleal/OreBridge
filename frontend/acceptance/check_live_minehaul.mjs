import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from './browser.mjs';

const [base,gateway] = process.argv.slice(2);
if (!base || !gateway || !process.env.OREBRIDGE_TEST_TOKEN) throw Error('Missing journey settings');
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({viewport:{width:1440,height:900}});
if (new URL(base).protocol === 'https:' && new URL(gateway).hostname === '127.0.0.1')
  await page.context().grantPermissions(['local-network-access'],{origin:new URL(base).origin});
const errors = [];
page.on('pageerror',error => errors.push(error.message));
try {
  await page.goto(base + '/app?area=mine-extraction&asset=TRK&view=overview');
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  await page.getByLabel('Gateway URL',{exact:true}).fill(gateway);
  await page.getByLabel('Access token',{exact:true}).fill(process.env.OREBRIDGE_TEST_TOKEN);
  await page.getByRole('button',{name:'Connect read-only',exact:true}).click();
  await page.getByText('Read-only plant source',{exact:true}).waitFor({timeout:15000});
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  await page.getByLabel('Equipment',{exact:true}).selectOption('TRK');
  const panel = page.getByRole('region',{name:'MineHaul scenario'});
  await panel.getByRole('button',{name:'Run MineHaul comparison'}).click();
  await panel.getByText('Comparison snapshot',{exact:true}).waitFor({timeout:35000});
  await panel.getByText('Cycle-equivalent rate',{exact:true}).waitFor();
  await panel.getByText('Simulated tonnes in 1 h',{exact:true}).waitFor();
  await panel.getByText(/MineHaul 0.12.1/).waitFor();
  await panel.locator('[data-model-snapshot-state]').waitFor();
  await panel.locator('[data-model-snapshot-state="earlier"], [data-model-snapshot-state="current"]').waitFor();
  await page.route('**/api/observations*', route => route.abort());
  await panel.locator('[data-model-snapshot-state="unavailable"]').waitFor({timeout:15000});
  assert.ok(await panel.getByText('Current inputs are unavailable or invalid. This result is historical.').isVisible());

  assert.deepEqual(errors,[]);
  console.log('Loopback OPC UA, pinned MineHaul scenario and browser comparison passed.');
} finally {
  await browser.close();
}
