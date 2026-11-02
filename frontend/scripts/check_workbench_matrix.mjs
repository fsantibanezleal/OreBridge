import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://127.0.0.1:4188';
const evidenceDir = new URL('../.tmp/workbench-matrix-20261102/', import.meta.url);
await mkdir(evidenceDir, { recursive: true });
const screenshotPath = (name) => fileURLToPath(new URL(name, evidenceDir));
const areas = [
  ['mine-extraction', 'PIT'], ['crushing-stockpiling', 'ROM'], ['grinding', 'SAG'],
  ['flotation', 'FL1'], ['leach-sx-ew', 'HEP'], ['thickening-filtration', 'CTH'],
  ['water-balance', 'SAG'], ['tailings', 'TTH'], ['utilities', 'MWT'],
];
const views = ['overview', 'site-plan', 'schematic', '3d', 'trends', 'engines'];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
const failures = [];
function fail(message) { failures.push(message); console.error(`FAIL ${message}`); }
try {
  for (const [area, asset] of [['global', 'SAG'], ...areas]) {
    for (const view of views) {
      const url = `${base}/app?area=${area}&view=${view}&asset=${asset}`;
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.locator('main').waitFor({ state: 'visible', timeout: 15000 });
      const tab = page.locator(`button[data-tab="${view}"]`);
      await tab.waitFor({ state: 'visible', timeout: 15000 });
      const scope = area === 'global' ? 'global' : area;
      const readySelector = view === 'overview' ? `.ob-atlas-view[data-scope="${scope}"]`
        : view === 'site-plan' ? `.ob-site-plan`
          : view === 'schematic' ? (scope === 'global' ? '.ob-global-schematic' : scope === 'water-balance' ? '.ob-water-schematic' : '.ob-process-schematic')
            : view === '3d' ? `.ob-scene-wrap[data-scope="${scope}"]`
              : view === 'trends' ? `.ob-trends-view[data-scope="${scope}"][data-asset="${asset}"]`
                : '.ob-analysis-view';
      await page.locator(readySelector).waitFor({ state: 'visible', timeout: 15000 }).catch(() => fail(`${area}/${view}: content did not finish loading (${readySelector})`));
      const selected = await tab.getAttribute('aria-selected');
      if (selected !== 'true') fail(`${area}/${view}: route did not select its matching view tab`);
      const atlas = page.locator(`.ob-atlas-view[data-scope="${scope}"]`);
      if (['overview', 'site-plan', 'schematic'].includes(view) && !(await atlas.count())) fail(`${area}/${view}: area-specific visualization scope missing`);
      if (view === 'overview') {
        const selector = scope === 'global' ? '.ob-overview-map' : '.ob-circuit-overview';
        if (!(await page.locator(selector).count())) fail(`${area}/${view}: distinct overview composition missing`);
      }
      if (view === 'site-plan' && !(await page.locator('.ob-site-plan').count())) fail(`${area}/${view}: spatial site plan missing`);
      if (view === 'schematic') {
        const selector = scope === 'global' ? '.ob-global-schematic' : scope === 'water-balance' ? '.ob-water-schematic' : '.ob-process-schematic';
        if (!(await page.locator(selector).count())) fail(`${area}/${view}: process schematic missing`);
      }
      if (view === '3d') {
        const scene = page.locator(`.ob-scene-wrap[data-scope="${scope}"]`);
        await scene.waitFor({ state: 'visible', timeout: 15000 }).catch(() => fail(`${area}/${view}: scoped 3D scene did not render`));
        await page.waitForFunction((expectedScope) => {
          const root = document.querySelector(`.ob-scene-wrap[data-scope="${expectedScope}"]`);
          const canvas = root?.querySelector('.ob-scene canvas');
          const caption = root?.querySelector('.ob-scene-caption')?.textContent ?? '';
          const rect = canvas?.getBoundingClientRect();
          return !!canvas && canvas.width >= 300 && canvas.height >= 300 && !!rect && rect.width >= 300 && rect.height >= 300 && /triangles/i.test(caption);
        }, scope, { timeout: 15000 }).catch(() => fail(`${area}/${view}: 3D canvas did not reach its fitted, rendered size`));
      }
      if (view === 'trends') {
        const trend = page.locator(`.ob-trends-view[data-scope="${scope}"][data-asset="${asset}"]`);
        if (!(await trend.count())) fail(`${area}/${view}: trend view is not bound to the selected scope and asset`);
        const trendText = (await trend.innerText().catch(() => '')).toLowerCase();
        const hasSeries = await trend.locator('canvas, svg.uplot, .uplot').count() > 0;
        const explainsAbsence = /no sensor series is invented|no verified replay channels|no observations from the configured source|no hay canales|no tiene observaciones|no se inventa una serie/.test(trendText);
        if (!hasSeries && !explainsAbsence) fail(`${area}/${view}: absent sensor history is not explained`);
      }
      if (view === 'engines' && !(await page.locator('.ob-analysis-view').count())) fail(`${area}/${view}: scoped engine/evidence view missing`);
      if (area !== 'global' && view !== 'overview' && !(await page.locator(`[data-asset-inspector="${asset}"]`).count())) fail(`${area}/${view}: selected equipment detail not synchronized to ${asset}`);
      const shot = `${area}-${view}.png`;
      await page.screenshot({ path: screenshotPath(shot), fullPage: false });
      console.log(`OK ${area}/${view}`);
    }
  }

  for (const [area, asset] of areas) {
    await page.goto(`${base}/app?area=${area}&view=overview&asset=${asset}&focus=1`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-focus-shell]').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('.ob-stage-inspector').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('.ob-stage-config').waitFor({ state: 'visible', timeout: 15000 }).catch(() => fail(`${area}/focus: replay and source controls are not available`));
    const geometry = await page.evaluate(() => {
      const diagram = document.querySelector('.ob-area-overview-grid')?.getBoundingClientRect();
      const inspector = document.querySelector('.ob-stage-inspector')?.getBoundingClientRect();
      return { diagram: diagram?.toJSON(), inspector: inspector?.toJSON() };
    });
    if (!geometry.diagram || !geometry.inspector || geometry.diagram.right > geometry.inspector.left + 1) fail(`${area}/focus: visualization and inspector overlap (${JSON.stringify(geometry)})`);
    await page.screenshot({ path: screenshotPath(`${area}-focus.png`), fullPage: false });
    console.log(`OK ${area}/focus`);
  }

  for (const [area, asset] of areas) {
    await page.goto(`${base}/app?area=${area}&view=3d&asset=${asset}&focus=1`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-focus-shell]').waitFor({ state: 'visible', timeout: 15000 });
    const scene = page.locator(`.ob-scene-wrap[data-scope="${area}"]`);
    await scene.waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForFunction((expectedScope) => {
      const root = document.querySelector(`.ob-scene-wrap[data-scope="${expectedScope}"]`);
      const canvas = root?.querySelector('.ob-scene canvas');
      return !!canvas && canvas.width >= 300 && canvas.height >= 300;
    }, area, { timeout: 15000 }).catch(() => fail(`${area}/focus-3d: rendered scene did not fill its focus canvas`));
    const geometry = await page.evaluate(() => {
      const scene = document.querySelector('.ob-scene')?.getBoundingClientRect();
      const inspector = document.querySelector('.ob-stage-inspector')?.getBoundingClientRect();
      return { scene: scene?.toJSON(), inspector: inspector?.toJSON() };
    });
    if (!geometry.scene || !geometry.inspector || geometry.scene.right > geometry.inspector.left + 1) fail(`${area}/focus-3d: scene overlaps the equipment inspector (${JSON.stringify(geometry)})`);
    await page.screenshot({ path: screenshotPath(`${area}-focus-3d.png`), fullPage: false });
    console.log(`OK ${area}/focus-3d`);
  }

  for (const [area, asset] of areas) {
    await page.goto(`${base}/app?area=${area}&view=schematic&asset=${asset}&focus=1`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-focus-shell]').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('.ob-stage-config').waitFor({ state: 'visible', timeout: 15000 }).catch(() => fail(`${area}/focus-schematic: replay and source controls are not available`));
    const selector = area === 'water-balance' ? '.ob-water-schematic' : '.ob-process-schematic';
    const diagram = page.locator(selector);
    await diagram.waitFor({ state: 'visible', timeout: 15000 }).catch(() => fail(`${area}/focus-schematic: area-specific diagram did not render`));
    await page.locator('.ob-stage-inspector').waitFor({ state: 'visible', timeout: 15000 });
    const geometry = await page.evaluate((diagramSelector) => {
      const diagram = document.querySelector(diagramSelector)?.getBoundingClientRect();
      const inspector = document.querySelector('.ob-stage-inspector')?.getBoundingClientRect();
      const stage = document.querySelector('.ob-focus-layout')?.getBoundingClientRect();
      return { diagram: diagram?.toJSON(), inspector: inspector?.toJSON(), stage: stage?.toJSON() };
    }, selector);
    if (!geometry.diagram || !geometry.inspector || !geometry.stage || geometry.diagram.width < geometry.stage.width * .5 || geometry.diagram.right > geometry.inspector.left + 1) fail(`${area}/focus-schematic: diagram is clipped or overlaps its inspector (${JSON.stringify(geometry)})`);
    await page.screenshot({ path: screenshotPath(`${area}-focus-schematic.png`), fullPage: false });
    console.log(`OK ${area}/focus-schematic`);
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(`${failures.length} workbench matrix failures`);
  process.exitCode = 1;
} else {
  console.log(`workbench matrix passed: ${(areas.length + 1) * views.length} global/area views and ${areas.length} focused area overview, schematic and 3D views; screenshots: ${evidenceDir.pathname}`);
}
