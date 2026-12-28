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
  await page.goto(base + '/app?area=grinding&asset=SAG&view=overview');
  await page.getByRole('tab',{name:'Source',exact:true}).click();
  await page.getByLabel('Gateway URL',{exact:true}).fill(gateway);
  await page.getByLabel('Access token',{exact:true}).fill(process.env.OREBRIDGE_TEST_TOKEN);
  await page.getByRole('button',{name:'Connect read-only',exact:true}).click();
  await page.getByText('Read-only plant source',{exact:true}).waitFor({timeout:15000});
  await page.getByRole('tab',{name:'Areas',exact:true}).click();
  await page.getByLabel('Equipment',{exact:true}).selectOption('SAG');
  const energy = page.getByRole('region',{name:'Observed specific energy'});
  await energy.getByText('Confirm the measurement basis to calculate.').waitFor();
  await energy.getByRole('checkbox').check();
  await energy.getByText('4 kWh/t',{exact:true}).waitFor();
  const panel = page.getByRole('region',{name:'Live MillDEM simulation'});
  await panel.getByRole('button',{name:'Run MillDEM on snapshot'}).click();
  await panel.getByText('Simulation snapshot',{exact:true}).waitFor({timeout:125000});
  await panel.getByRole('img',{name:'Simulated toe and shoulder directions from downward vertical'}).waitFor();
  await panel.getByText('SAG.speed:',{exact:false}).waitFor();
  await panel.getByText(/MillDEM 0.3.1/).waitFor();
  await panel.locator('[data-model-snapshot-state]').waitFor();
  await panel.locator('[data-model-snapshot-state="earlier"], [data-model-snapshot-state="current"]').waitFor();
  await page.route('**/api/observations*', route => route.abort());
  await panel.locator('[data-model-snapshot-state="unavailable"]').waitFor({timeout:15000});
  assert.ok(await panel.getByText('Current inputs are unavailable or invalid. This result is historical.').isVisible());

  assert.deepEqual(errors,[]);
  console.log('Loopback OPC UA, pinned MillDEM worker and browser visualization passed.');
} catch (error) {
  console.error('Journey URL:', page.url());
  console.error('Selected inspectors:', await page.locator('[data-asset-inspector]').evaluateAll(nodes => nodes.map(n => ({
    asset: n.getAttribute('data-asset-inspector'), text: n.textContent?.slice(0, 450),
  }))));
  console.error('MillDEM panels:', await page.getByText('MillDEM · SAG', {exact:true}).count());
  throw error;
} finally {
  await browser.close();
}
