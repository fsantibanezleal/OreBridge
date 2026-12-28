import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from './browser.mjs';

const base = process.argv[2] || 'https://orebridge.fasl-work.com';
const browser = await launchAcceptanceBrowser();
const areas = ['mine-extraction','crushing-stockpiling','grinding','flotation','leach-sx-ew','thickening-filtration','water-balance','tailings','utilities'];
const views = ['overview','site-plan','schematic','3d','trends','engines'];
try {
  for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
    const page = await browser.newPage({viewport});
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/app?area=flotation&asset=FL1&view=schematic&focus=1');
    const controls = page.locator('.ob-focus-controls');
    await controls.waitFor();
    const area = controls.getByLabel('Focus area', {exact:true});
    const equipment = controls.getByLabel('Focus equipment', {exact:true});
    const view = controls.getByLabel('Focus view', {exact:true});
    const check = async (key, value) => {
      await page.waitForFunction(({key,value}) => new URL(location.href).searchParams.get(key) === value, {key,value});
      assert.equal(new URL(page.url()).searchParams.get('focus'), '1');
    };
    for (const id of areas) {
      await area.selectOption(id);
      await check('area', id);
      if (id === 'water-balance') await page.locator('.ob-water-schematic').waitFor();
      else await page.getByTestId('area-schematic-' + id).waitFor();
      const asset = await equipment.inputValue();
      assert.ok(asset);
      await check('asset',asset);
    }
    await area.selectOption('grinding');
    await check('area','grinding');
    await equipment.selectOption('SAG');
    await check('asset','SAG');
    await page.locator('.ob-focus-inspector h2').filter({hasText:'SAG'}).first().waitFor();
    for (const id of views) {
      await view.selectOption(id);
      await check('view',id);
      assert.equal(new URL(page.url()).searchParams.get('area'),'grinding');
      assert.ok(await controls.isVisible());
    }
    await controls.getByText('Configuration',{exact:true}).click();
    const replay = controls.getByLabel('Focus replay time');
    await replay.fill('42');
    await check('step','42');
    const method = controls.getByLabel('Focus discrepancy method');
    const choices = await method.locator('option').allTextContents();
    assert.ok(choices.length > 1);
    await method.selectOption(choices[1]);
    await check('method',choices[1]);
    const bounds = await controls.boundingBox();
    assert.ok(bounds && bounds.width <= viewport.width + 1, 'Focus controls exceed viewport');
    assert.deepEqual(errors, []);
    await page.close();
    console.log('Focus controls passed',viewport.width + 'x' + viewport.height,areas.length + ' areas',views.length + ' views');
  }
} finally {
  await browser.close();
}
