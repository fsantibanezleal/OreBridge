import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const [baseArg = 'https://orebridge.fasl-work.com', expectedSha, outputArg] = process.argv.slice(2);
const base = baseArg.replace(/\/+$/, '');
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const viewport = { width: 1440, height: 900 };
const areas = [
  { area: 'mine-extraction', asset: 'PIT' },
  { area: 'crushing-stockpiling', asset: 'ROM' },
  { area: 'grinding', asset: 'SAG' },
  { area: 'flotation', asset: 'FL1' },
  { area: 'leach-sx-ew', asset: 'RAF' },
  { area: 'thickening-filtration', asset: 'CTH' },
  { area: 'water-balance', asset: 'MWT' },
  { area: 'tailings', asset: 'TSF' },
  { area: 'utilities', asset: 'PWT' },
];
const views = ['overview', 'site-plan', 'schematic', '3d', 'trends', 'engines'];
const readySelectors = {
  overview: '.ob-atlas-view, .ob-analysis-view',
  'site-plan': '.ob-site-plan',
  schematic: '.ob-process-schematic, .ob-water-schematic',
  '3d': '.ob-scene canvas',
  trends: '.ob-trend-availability, .ob-trend-channel-panel, .uplot, .ob-analysis-view',
  engines: '.ob-evidence-map, .ob-evidence, .ob-analysis-view',
};

const buildResponse = await fetch(`${base}/build.json`, { redirect: 'error' });
if (!buildResponse.ok) throw new Error(`build.json returned ${buildResponse.status}`);
const build = await buildResponse.json();
if (expectedSha && build.sha !== expectedSha) {
  throw new Error(`Expected build ${expectedSha}, received ${build.sha}`);
}
const outputDir = path.resolve(outputArg ?? path.join(
  repoRoot,
  `docs/research/results/current-production-ui-acceptance-2026-12-15/build-${build.version}`,
));

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const browserVersion = browser.version();
const page = await browser.newPage({ viewport, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'no-preference' });
const pageErrors = [];
let currentRoute = '';
page.on('pageerror', (error) => pageErrors.push({ route: currentRoute, message: error.message }));
const captures = [];

try {
  const routes = [
    { area: 'global', asset: 'SAG', views: ['overview', 'site-plan'] },
    ...areas.map(({ area, asset }) => ({ area, asset, views })),
  ];
  for (const { area, asset, views: supportedViews } of routes) {
    for (const view of supportedViews) {
      const params = new URLSearchParams({ area, view, asset });
      const url = `${base}/app?${params.toString()}`;
      currentRoute = `${area}/${view}`;
      const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
      if (!response?.ok()) throw new Error(`${currentRoute} returned ${response?.status() ?? 'no response'}`);
      await page.locator(readySelectors[view]).first().waitFor({ state: 'visible', timeout: 15000 });
      await page.evaluate(() => document.fonts.ready);
      if (view === '3d') await page.waitForTimeout(500);
      const file = `${area}--${view}--1440x900--en-light.png`;
      const filePath = path.join(outputDir, file);
      const bytes = await page.screenshot({ path: filePath, animations: 'allow' });
      captures.push({
        area,
        view,
        asset,
        url,
        file,
        bytes: bytes.byteLength,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      });
      console.log(`${area}/${view}: captured ${bytes.byteLength} bytes`);
    }
  }
} finally {
  await browser.close();
}

const manifest = {
  schema: 'orebridge.visual-matrix-capture/v1',
  product: 'OreBridge',
  release: build.version,
  build_sha: build.sha,
  built_at: build.built,
  base_url: base,
  captured_at: new Date().toISOString(),
  browser: browserVersion,
  viewport: { ...viewport, device_scale_factor: 1 },
  theme: 'light default',
  language: 'en',
  source: 'public synthetic/reference replay; no live source configured',
  coverage: {
    global: ['overview', 'site-plan'],
    area_scopes: areas.map(({ area }) => area),
    area_views: views,
    expected: 2 + areas.length * views.length,
    captured: captures.length,
  },
  page_errors: pageErrors,
  screenshots: captures,
};
await writeFile(path.join(outputDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
const expectedCaptures = 2 + areas.length * views.length;
console.log(`Captured ${captures.length}/${expectedCaptures} routes for ${build.version} ${build.sha.slice(0, 12)}; page errors: ${pageErrors.length}`);
if (captures.length !== expectedCaptures || pageErrors.length) process.exitCode = 1;
