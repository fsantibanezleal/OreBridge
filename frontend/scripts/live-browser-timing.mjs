/** Playwright request timing offsets are milliseconds, or -1 when unavailable. */
export function requestPhases(timing) {
  const duration = (start, end) => Number.isFinite(start) && Number.isFinite(end)
    && start >= 0 && end >= start ? end - start : null;
  return {
    requestMs: duration(timing?.requestStart, timing?.responseEnd),
    waitForResponseMs: duration(timing?.requestStart, timing?.responseStart),
    responseTransferMs: duration(timing?.responseStart, timing?.responseEnd),
  };
}

export function timingSummary(values) {
  const sorted = values.filter(value => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const q = p => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
  return { count: sorted.length, p50: q(.5), p95: q(.95), p99: q(.99), max: sorted.at(-1) };
}
