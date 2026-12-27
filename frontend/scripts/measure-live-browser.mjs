// Local integration measurement. The Python harness supplies the simulator URL.
import { launchAcceptanceBrowser } from '../acceptance/browser.mjs';
import { requestPhases, timingSummary } from './live-browser-timing.mjs';
import { installLiveTiming } from './live-browser-instrumentation.mjs';
import { performance } from 'node:perf_hooks';
import { cpus, totalmem, version } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

const { OREBRIDGE_PREVIEW_URL: base, OREBRIDGE_LOCAL_GATEWAY: gateway,
  OREBRIDGE_LOCAL_TOKEN: token } = process.env;
const seconds = Number(process.env.OREBRIDGE_MEASURE_SECONDS ?? 20);
const pollMs = Number(process.env.OREBRIDGE_POLL_MS ?? 2000);
if (![2000, 1000, 500, 100].includes(pollMs)) throw Error('Unsupported polling interval');
if (!base || !gateway || !token || !Number.isFinite(seconds) || seconds < 5) {
  throw new Error('Local preview, gateway, token and duration of at least five seconds are required');
}
const browser = await launchAcceptanceBrowser();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(installLiveTiming, { gateway });
const errors = [], samples = [], requestSamples = [], pending = new Set();
let measuring = false, responses = 0, unrendered = 0, repeated = 0, skipped = 0, lastSourceTime = null;
page.on('pageerror', e => errors.push(String(e)));
page.on('response', response => {
  if (!measuring || new URL(response.url()).origin + new URL(response.url()).pathname !== gateway + '/api/observations') return;
  responses++;
  // Bound observer overhead when the source outpaces the browser.
  if (pending.size) { skipped++; return; }
  const task = (async () => {
    const received = performance.now();
    try {
      if (!response.ok()) throw Error('gateway response failed');
      const body = await response.body();
      const parseStarted = performance.now();
      const payload = JSON.parse(body.toString('utf8'));
      const parsed = performance.now();
      const phases = { ...requestPhases(response.request().timing()),
        observerParseMs: parsed - parseStarted, bodyBytes: body.length };
      requestSamples.push(phases);
      const record = payload.records.find(r => r.tag_id === 'FL1.feed');
      if (!record || record.quality !== 'good' || !Number.isFinite(record.value)) throw Error('missing feed');
      if (record.source_time === lastSourceTime) { repeated++; return; }
      lastSourceTime = record.source_time;
      const expected = record.value.toLocaleString('en', { maximumFractionDigits: 2 });
      await page.waitForFunction(value => [...document.querySelectorAll('.ob-asset-card')]
        .some(card => card.textContent?.includes('FL1 ·') && card.querySelector('b')?.textContent?.trim().split(/\s+/)[0] === value),
      expected, { timeout: 1500 });
      const visible = performance.now();
      samples.push({ sequence: record.sequence, sourceToVisibleMs: Date.now() - Date.parse(record.source_time),
        responseToVisibleMs: visible - received, postParseVisibleWaitMs: visible - parsed });
    } catch (e) { unrendered++; errors.push(String(e)); }
  })();
  pending.add(task);
  void task.finally(() => pending.delete(task));
});
try {
  await page.goto(base + '/app?area=flotation&view=overview&asset=FL1');
  await page.getByRole('tab', { name: 'Source', exact: true }).click();
  await page.getByLabel('Gateway URL', { exact: true }).fill(gateway);
  await page.getByLabel('Access token', { exact: true }).fill(token);
  await page.getByLabel('Gateway polling interval', { exact: true }).selectOption(String(pollMs));
  await page.getByRole('button', { name: 'Connect read-only', exact: true }).click();
  await page.getByText('Read-only plant source', { exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Plant layout', exact: true }).click();
  await page.locator('.ob-asset-card').filter({ hasText: /^FL1\b/ }).locator('b').waitFor();
  measuring = true;
  await page.evaluate(() => { window.__orebridgeLiveTiming.enabled = true; });
  await delay(seconds * 1000);
  measuring = false;
  const browserTiming = await page.evaluate(() => {
    const state = window.__orebridgeLiveTiming;
    state.enabled = false;
    return { samples: state.samples, dropped: state.dropped };
  });
  await Promise.all([...pending]);
  const memory = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
  if (!samples.length) throw Error('No measured gateway responses rendered');
  if (!browserTiming.samples.length) throw Error('No application JSON-to-DOM commits observed');
  process.stdout.write(JSON.stringify({ schema: 'orebridge.live-browser-screen/v2',
    classification: 'local simulator diagnostic, not field capacity acceptance',
    browser: browser.version(), node: process.version, os: version(), logicalCpus: cpus().length,
    memoryBytes: totalmem(), viewport: [1440, 900], jsHeapBytes: memory, durationSeconds: seconds,
    appPollSeconds: pollMs / 1000, responses, rendered: samples.length, repeated, skipped, unrendered, errors, samples,
    requestSamples,
    applicationTimingSamples: browserTiming.samples, applicationTimingDropped: browserTiming.dropped,
    applicationJsonAwaitMs: timingSummary(browserTiming.samples.map(s => s.jsonAwaitMs)),
    applicationCommitAfterJsonMs: timingSummary(browserTiming.samples.map(s => s.commitAfterJsonMs)),
    timingBoundary: 'Request wait includes server and network time. Observer parse is UTF-8 decoding and JSON parsing. Application JSON await includes body transfer and native decoding. Commit-after-JSON includes validation, React scheduling and DOM mutation observation. Post-parse visibility wait includes automation overhead.',
    requestTimingMs: timingSummary(requestSamples.map(s => s.requestMs)),
    waitForResponseMs: timingSummary(requestSamples.map(s => s.waitForResponseMs)),
    responseTransferMs: timingSummary(requestSamples.map(s => s.responseTransferMs)),
    observerParseMs: timingSummary(requestSamples.map(s => s.observerParseMs)),
    postParseVisibleWaitMs: timingSummary(samples.map(s => s.postParseVisibleWaitMs)),
    sourceToVisibleMs: timingSummary(samples.map(s => s.sourceToVisibleMs)),
    responseToVisibleMs: timingSummary(samples.map(s => s.responseToVisibleMs)) }));
} finally {
  await browser.close();
}
