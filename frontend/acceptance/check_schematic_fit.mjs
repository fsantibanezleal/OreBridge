import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = process.argv[2] ?? 'http://127.0.0.1:4179';
const areas = ['mine-extraction','crushing-stockpiling','grinding','flotation','leach-sx-ew','thickening-filtration','tailings','utilities'];
const browser = await chromium.launch({headless:true});
try {
  for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
    const page = await browser.newPage({viewport});
    for (const lang of ['EN','ES']) {
      await page.goto(base + '/app?area=flotation&view=schematic');
      const language = page.locator('button[aria-label="Switch language"]');
      await language.waitFor({state:'attached'});
      if ((await page.locator('html').getAttribute('lang')).toUpperCase() !== lang) await language.evaluate(el => el.click());
      for (const area of areas) {
        for (const focus of [false,true]) {
          await page.goto(base + '/app?area=' + area + '&view=schematic' + (focus ? '&focus=1' : ''));
          const section = page.locator('.ob-area-inline-schematic:not(.ob-water-balance)');
          const svg = section.locator('svg.ob-process-schematic');
          await svg.waitFor();
          const toggle = section.locator('.ob-diagram-size-control button');
          const setSize = async (size) => {
            if (await section.getAttribute('data-diagram-size') !== size) await toggle.click();
          };
          await setSize('fit');
          const fit = await svg.evaluate(el => ({svg:el.getBoundingClientRect().width, region:el.parentElement.clientWidth, scroll:el.parentElement.scrollWidth}));
          assert.ok(fit.svg <= fit.region + 2 && fit.scroll <= fit.region + 2, JSON.stringify({area,focus,viewport,fit}));
          await setSize('detail');
          const detail = await svg.evaluate(el => ({svg:el.getBoundingClientRect().width, region:el.parentElement.clientWidth, scroll:el.parentElement.scrollWidth}));
          assert.ok(detail.svg >= 1479 && detail.scroll >= detail.svg - 2, JSON.stringify(detail));
          await section.locator('.ob-diagram-scroll').focus();
          await page.keyboard.press('End');
          await setSize('fit');
          assert.equal(await toggle.getAttribute('aria-pressed'),'false');
        }
      }
    }
    await page.close();
  }
  console.log('Area schematic fit/detail: eight areas, EN/ES, desktop/mobile and focus passed');
} finally { await browser.close(); }
