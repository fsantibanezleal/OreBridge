// Reproducible, synthetic-only browser stress screen for the 3D plant view.
// It measures the current build at selected scales; it does not claim that a
// dense generated graph is a realistic plant or that the results are field data.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { dirname } from 'node:path';
import { cpus, totalmem, version as osVersion } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { attributeBackgroundPercent, cpuPercentFromSeconds } from './cpu-accounting.mjs';
import { workload } from './plant-scale-workload.mjs';
import { readPreviewIdentity } from './preview-identity.mjs';
import { distribution } from './capacity-distribution.mjs';

const baseUrl = process.env.OREBRIDGE_PREVIEW_URL;
const outputPath = process.env.OREBRIDGE_CAPACITY_OUTPUT;
if (!baseUrl || !outputPath) throw new Error('Set OREBRIDGE_PREVIEW_URL and OREBRIDGE_CAPACITY_OUTPUT');
const buildCommit = await readPreviewIdentity(baseUrl, process.env.OREBRIDGE_BUILD_SHA);

const referenceBytes = await readFile(new URL('../../data/derived/plant.json', import.meta.url));
const reference = JSON.parse(referenceBytes.toString('utf8'));
const hashFile = async url => createHash('sha256').update(await readFile(url)).digest('hex');
const scales = (process.env.OREBRIDGE_CAPACITY_SCALES ?? '36,100,250,500,1000,2000')
  .split(',').map(Number).filter((value) => Number.isInteger(value) && value >= reference.assets.length);
assert.ok(scales.length, 'At least one scale must be >= the reference asset count');
const topology = process.env.OREBRIDGE_CAPACITY_TOPOLOGY ?? 'shared-trains';
assert.ok(['shared-trains', 'isolated'].includes(topology), 'Unknown capacity topology');
const browserChannel = process.env.OREBRIDGE_BROWSER ?? 'chromium';
const forceHighPerformanceGpu = browserChannel === 'chrome'
  && process.env.OREBRIDGE_FORCE_HIGH_PERFORMANCE_GPU === 'true';
const maxHostCpuPercent = 20;
const hostCpuSampleMs = 1000;
const roundPercent = (value) => value === null ? null : Math.round(value * 100) / 100;

function cpuTimes() {
  const cores = cpus();
  return cores.reduce((sum, core) => ({
    idle: sum.idle + core.times.idle,
    total: sum.total + Object.values(core.times).reduce((total, value) => total + value, 0),
  }), { idle: 0, total: 0 });
}

function cpuLoadPercentBetween(before, after) {
  const elapsed = after.total - before.total;
  return elapsed > 0 ? Math.max(0, Math.min(100, ((elapsed - (after.idle - before.idle)) / elapsed) * 100)) : null;
}

async function sampleHostCpu() {
  const before = cpuTimes();
  const harnessBefore = process.cpuUsage();
  const started = performance.now();
  await delay(hostCpuSampleMs);
  const after = cpuTimes();
  const harnessDelta = process.cpuUsage(harnessBefore);
  const elapsedMs = performance.now() - started;
  const totalHostPercent = cpuLoadPercentBetween(before, after);
  const harnessPercent = cpuPercentFromSeconds(
    (harnessDelta.user + harnessDelta.system) / 1_000_000,
    elapsedMs,
    cpus().length,
  );
  const backgroundPercent = attributeBackgroundPercent(totalHostPercent, 0, harnessPercent);
  return { totalHostPercent, harnessPercent, backgroundPercent };
}


const report = {
  schema: 'orebridge.capacity-screen/v5',
  source: topology === 'shared-trains'
    ? 'synthetic parallel processing trains with shared authored ROM, water and tailings boundaries'
    : 'isolated tiled copies of authored process modules, with partial final module',
  topology,
  scopeBoundary: 'Scoped area navigation uses authored area membership; generated trains or modules are measured in the global scene. No surveyed geometry or balanced rates are implied.',
  app_url: baseUrl,
  buildCommit,
  harnessSha256: await hashFile(new URL(import.meta.url)),
  workloadSha256: await hashFile(new URL('./plant-scale-workload.mjs', import.meta.url)),
  sourceGraphSha256: createHash('sha256').update(referenceBytes).digest('hex'),
  startedAtUtc: new Date().toISOString(),
  platform: `${process.platform}-${process.arch}`,
  host: {
    osVersion: osVersion(),
    cpuModel: cpus()[0]?.model ?? null,
    logicalCpus: cpus().length,
    physicalMemoryBytes: totalmem(),
  },
  browser: null,
  browserChannel,
  forceHighPerformanceGpu,
  viewport: { width: 1280, height: 800 },
  update_rate: 'paused reference replay; no site connector or network telemetry',
  runStatus: 'preflight',
  hostCpuLoad: {
    accounting: 'estimated external/background CPU = total host CPU minus Chrome process-family CPU and Node harness CPU',
    maxPercent: maxHostCpuPercent,
    sampleWindowMs: hostCpuSampleMs,
    preflightPercent: null,
    preflightTotalHostPercent: null,
    preflightHarnessProcessPercent: null,
    samplesPercent: [],
    samples: [],
    maximumObservedPercent: null,
    maximumTotalHostPercent: null,
    maximumBrowserProcessPercent: null,
    maximumHarnessProcessPercent: null,
    measurementError: null,
    passed: false,
  },
  scales: [],
};
await mkdir(dirname(outputPath), { recursive: true });

const preflight = await sampleHostCpu();
report.hostCpuLoad.preflightPercent = roundPercent(preflight.backgroundPercent);
report.hostCpuLoad.preflightTotalHostPercent = roundPercent(preflight.totalHostPercent);
report.hostCpuLoad.preflightHarnessProcessPercent = roundPercent(preflight.harnessPercent);
report.hostCpuLoad.maximumObservedPercent = report.hostCpuLoad.preflightPercent;
report.hostCpuLoad.maximumTotalHostPercent = report.hostCpuLoad.preflightTotalHostPercent;
if (report.hostCpuLoad.preflightPercent === null || report.hostCpuLoad.preflightPercent > maxHostCpuPercent) {
  report.runStatus = 'refused-host-load';
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  throw new Error(`Capacity screen refused: estimated external/background CPU ${report.hostCpuLoad.preflightPercent}% exceeds ${maxHostCpuPercent}%`);
}

const browser = await chromium.launch(browserChannel === 'chrome'
  ? {
      channel: 'chrome',
      headless: true,
      args: [
        '--enable-gpu',
        '--enable-precise-memory-info',
        ...(forceHighPerformanceGpu ? ['--force_high_performance_gpu'] : []),
      ],
    }
  : { headless: true, ...(process.env.OREBRIDGE_BROWSER_EXECUTABLE ? { executablePath: process.env.OREBRIDGE_BROWSER_EXECUTABLE } : {}),
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
report.browser = browser.version();
const browserCpuSession = await browser.newBrowserCDPSession();
const browserCpuSeconds = async () => {
  const { processInfo } = await browserCpuSession.send('SystemInfo.getProcessInfo');
  return processInfo.reduce((total, processInfoRow) => total + processInfoRow.cpuTime, 0);
};
const readCpuSample = async () => {
  const hostBefore = cpuTimes();
  const harnessBefore = process.cpuUsage();
  const browserBefore = await browserCpuSeconds();
  const started = performance.now();
  await delay(hostCpuSampleMs);
  const hostAfter = cpuTimes();
  const browserAfter = await browserCpuSeconds();
  const harnessDelta = process.cpuUsage(harnessBefore);
  const elapsedMs = performance.now() - started;
  const totalHostPercent = cpuLoadPercentBetween(hostBefore, hostAfter);
  const browserProcessPercent = cpuPercentFromSeconds(browserAfter - browserBefore, elapsedMs, cpus().length);
  const harnessProcessPercent = cpuPercentFromSeconds(
    (harnessDelta.user + harnessDelta.system) / 1_000_000,
    elapsedMs,
    cpus().length,
  );
  const backgroundPercent = attributeBackgroundPercent(
    totalHostPercent,
    browserProcessPercent,
    harnessProcessPercent,
  );
  const sample = {
    sampledAtUtc: new Date().toISOString(),
    totalHostPercent: roundPercent(totalHostPercent),
    browserProcessPercent: roundPercent(browserProcessPercent),
    harnessProcessPercent: roundPercent(harnessProcessPercent),
    backgroundPercent: roundPercent(backgroundPercent),
  };
  if ([sample.totalHostPercent, sample.browserProcessPercent, sample.harnessProcessPercent, sample.backgroundPercent].some((value) => value === null)) {
    throw new Error('CPU attribution returned a missing measurement');
  }
  report.hostCpuLoad.samples.push(sample);
  report.hostCpuLoad.samplesPercent.push(sample.backgroundPercent);
  report.hostCpuLoad.maximumObservedPercent = Math.max(
    report.hostCpuLoad.maximumObservedPercent ?? 0,
    sample.backgroundPercent,
  );
  report.hostCpuLoad.maximumTotalHostPercent = Math.max(
    report.hostCpuLoad.maximumTotalHostPercent ?? 0,
    sample.totalHostPercent,
  );
  report.hostCpuLoad.maximumBrowserProcessPercent = Math.max(
    report.hostCpuLoad.maximumBrowserProcessPercent ?? 0,
    sample.browserProcessPercent,
  );
  report.hostCpuLoad.maximumHarnessProcessPercent = Math.max(
    report.hostCpuLoad.maximumHarnessProcessPercent ?? 0,
    sample.harnessProcessPercent,
  );
  report.hostCpuLoad.passed = report.hostCpuLoad.maximumObservedPercent <= maxHostCpuPercent;
};
let monitorCpu = true;
const cpuMonitor = (async () => {
  while (monitorCpu) {
    try {
      await readCpuSample();
    } catch (error) {
      report.hostCpuLoad.measurementError = String(error);
      report.hostCpuLoad.passed = false;
      monitorCpu = false;
      await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
      break;
    }
  }
})();

try {
  for (const assetCount of scales) {
    const sampleStart = report.hostCpuLoad.samplesPercent.length;
    const plant = workload(reference, assetCount, topology);
    const page = await browser.newPage({ viewport: report.viewport });
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.addInitScript(() => {
      window.__orebridgeFrames = [];
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => raf((time) => { window.__orebridgeFrames.push(time); callback(time); });
    });
    await page.route('**/data/plant.json**', async (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(plant) }));
    const started = performance.now();
    await page.goto(`${baseUrl.replace(/\/$/, '')}/app?view=3d&area=global`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByTestId('plant-scene').locator('canvas').waitFor({ timeout: 90000 });
    await page.locator('.ob-scene-caption').waitFor({ timeout: 90000 });
    const loadedMs = performance.now() - started;
    const canvas = page.getByTestId('plant-scene').locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const bounds = await canvas.boundingBox();
    assert.ok(bounds && bounds.width > 20 && bounds.height > 20, 'Visible 3D canvas required');
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const canvasHash = async () => createHash('sha256').update(await canvas.screenshot()).digest('hex');
    const beforeCamera = await canvasHash();
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y);
    let began = performance.now();
    await page.mouse.wheel(0, -250);
    await settle();
    const zoomMs = performance.now() - began;
    const afterZoom = await canvasHash();
    began = performance.now();
    await page.mouse.move(x, y);
    await page.mouse.down({button: 'right'});
    await page.mouse.move(x + Math.min(60, bounds.width / 4), y + 15, {steps: 4});
    await page.mouse.up({button: 'right'});
    await settle();
    const panMs = performance.now() - began;
    const afterPan = await canvasHash();
    assert.notEqual(beforeCamera, afterZoom, 'Zoom did not change the rendered canvas');
    assert.notEqual(afterZoom, afterPan, 'Pan did not change the rendered canvas');
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    const selector = page.getByLabel('Equipment', { exact: true });
    const interactionMs = [];
    const sampleIds = Array.from({ length: Math.min(12, plant.assets.length) }, (_, i) => plant.assets[Math.floor(i * (plant.assets.length - 1) / Math.max(1, Math.min(12, plant.assets.length) - 1))].id);
    for (const id of sampleIds) {
      const began = performance.now();
      await selector.selectOption(id);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      interactionMs.push(performance.now() - began);
    }
    await page.getByRole('tab', { name: 'Areas', exact: true }).click();
    const areaSelector = page.getByLabel('Plant area', {exact:true});
    await areaSelector.waitFor();
    const areas = await areaSelector.locator('option').evaluateAll(options => options.map(option => option.value));
    assert.ok(areas.includes('global') && areas.includes('flotation') && areas.length > 2, 'Area options required');
    const navigation = [];
    for (const area of areas) {
      const began = performance.now();
      await areaSelector.selectOption(area);
      await page.locator(`.ob-scene-wrap[data-scope="${area}"]`).waitFor();
      await settle();
      navigation.push({area, ms:performance.now() - began});
    }
    await areaSelector.selectOption('global');
    await page.locator('.ob-scene-wrap[data-scope="global"]').waitFor();
    await areaSelector.selectOption('flotation');
    await page.locator('.ob-scene-wrap[data-scope="flotation"]').waitFor();
    await page.getByRole('button', {name:'2D site plan', exact:true}).first().click();
    const stream = page.locator('[data-stream-id][role="button"]').first();
    await stream.waitFor();
    began = performance.now();
    await stream.press('Enter');
    await settle();
    const streamSelectionMs = performance.now() - began;
    assert.equal(await stream.getAttribute('aria-pressed'), 'true', 'Stream selection did not activate');
    await page.goto(`${baseUrl.replace(/\/$/, '')}/app?view=3d&area=global`, {waitUntil:'domcontentloaded', timeout:90000});
    await page.getByTestId('plant-scene').locator('canvas').waitFor({timeout:90000});
    await page.getByRole('tab', { name: 'Controls', exact: true }).click();
    await page.locator('.ob-scene-wrap[data-scope="global"]').waitFor();
    await page.getByRole('button', { name: 'Play replay', exact: true }).click();
    await page.waitForTimeout(500);
    const frameStart = await page.evaluate(() => window.__orebridgeFrames.length);
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const frameTimes = await page.evaluate((start) => window.__orebridgeFrames.slice(start), frameStart);
    const frameIntervals = frameTimes.slice(1).map((time, index) => time - frameTimes[index]).filter((value) => value > 0);
    const percentile = (values, fraction) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.ceil(values.length * fraction) - 1)] : null;
    const memory = await page.evaluate(() => ({
      jsHeapBytes: performance.memory?.usedJSHeapSize ?? null,
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemoryGiB: navigator.deviceMemory ?? null,
      webgl: (() => {
        const gl = document.querySelector('.ob-scene canvas')?.getContext('webgl2');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
      })(),
    }));
    const caption = await page.locator('.ob-scene-caption').innerText();
    const result = {
      assets: plant.assets.length,
      streams: plant.streams.length,
      coldLoadMs: Math.round(loadedMs * 100) / 100,
      selectionAfterTwoFramesMs: interactionMs.map((value) => Math.round(value * 100) / 100),
      selectionP95Ms: Math.round([...interactionMs].sort((a, b) => a - b)[Math.min(interactionMs.length - 1, Math.ceil(interactionMs.length * 0.95) - 1)] * 100) / 100,
      selectionDistributionMs: distribution(interactionMs),
      navigation,
      navigationDistributionMs: distribution(navigation.map(entry => entry.ms)),
      streamSelectionMs,
      camera: {zoomMs, panMs, beforeCamera, afterZoom, afterPan},
      animationSamples: frameIntervals.length,
      frameIntervalDistributionMs: distribution(frameIntervals),
      animationIntervalP50Ms: percentile(frameIntervals, 0.5) === null ? null : Math.round(percentile(frameIntervals, 0.5) * 100) / 100,
      animationIntervalP95Ms: percentile(frameIntervals, 0.95) === null ? null : Math.round(percentile(frameIntervals, 0.95) * 100) / 100,
      animationIntervalsOver50ms: frameIntervals.filter((value) => value > 50).length,
      rendererCaption: caption,
      hostCpuLoadPercent: report.hostCpuLoad.samplesPercent.slice(sampleStart),
      totalHostCpuPercent: report.hostCpuLoad.samples.slice(sampleStart).map((sample) => sample.totalHostPercent),
      browserProcessCpuPercent: report.hostCpuLoad.samples.slice(sampleStart).map((sample) => sample.browserProcessPercent),
      harnessProcessCpuPercent: report.hostCpuLoad.samples.slice(sampleStart).map((sample) => sample.harnessProcessPercent),
      memory,
      errors,
    };
    report.scales.push(result);
    result.capacityEvidenceValid = report.hostCpuLoad.passed;
    report.runStatus = report.hostCpuLoad.passed ? 'running' : 'invalid-host-load';
    await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    await page.close();
    if (errors.length) {
      report.runStatus = 'browser-errors';
      await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
      throw new Error(`${assetCount} assets generated browser errors: ${errors.join('; ')}`);
    }
    console.log(JSON.stringify(result));
    if (!report.hostCpuLoad.passed) {
      throw new Error(`Capacity screen invalidated: sampled host CPU load exceeded ${maxHostCpuPercent}%`);
    }
  }
  report.runStatus = 'complete';
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
} catch (error) {
  report.runStatus = 'interaction-failed';
  report.interactionError = String(error);
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  throw error;
} finally {
  monitorCpu = false;
  await cpuMonitor;
  await browserCpuSession.detach();
  await browser.close();
}
