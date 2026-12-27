import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from '../acceptance/browser.mjs';

const base = (process.argv[2] ?? 'https://orebridge.fasl-work.com').replace(/\/$/, '');
const browser = await launchAcceptanceBrowser();
try {
  for (const [width, height] of [[1280, 720], [1280, 800], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      for (const lang of ['en', 'es']) {
        await page.goto(base + '/app?area=water-balance&view=schematic&asset=SAG');
        const languageButton = page.getByRole('button', { name: /Switch language|Cambiar idioma/ });
        await languageButton.waitFor();
        if ((await languageButton.innerText()).trim().toLowerCase() !== lang) await languageButton.click();
        await page.goto(base + '/app?area=water-balance&view=schematic&asset=SAG&focus=1');
        await page.locator('.ob-water-schematic').waitFor();
        const result = await page.evaluate(() => {
          const svg = document.querySelector('.ob-water-schematic').getBoundingClientRect();
          const details = document.querySelector('.ob-focus-inspector .ob-water-route-details');
          const duplicate = document.querySelector('.ob-focus-drawing .ob-water-route-details');
          return { height: svg.height, width: svg.width, documentWidth: document.documentElement.scrollWidth,
            details: !!details && getComputedStyle(details).display !== 'none',
            duplicateHidden: !!duplicate && getComputedStyle(duplicate).display === 'none',
            streams: details?.querySelectorAll('li').length };
        });
        assert.ok(result.height >= (width > 900 ? 420 : 400), JSON.stringify(result));
        assert.equal(result.documentWidth, width);
        assert.ok(result.details && result.duplicateHidden && result.streams >= 28, JSON.stringify(result));
        console.log(`${width}x${height}/${lang}: ${Math.round(result.height)}px drawing, transfer details available`);
      }
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
