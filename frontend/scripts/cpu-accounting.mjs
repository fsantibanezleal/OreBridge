/** CPU attribution helpers for the browser capacity harness. */

export function cpuPercentFromSeconds(cpuSeconds, elapsedMs, logicalCpus) {
  if (!Number.isFinite(cpuSeconds) || cpuSeconds < 0
    || !Number.isFinite(elapsedMs) || elapsedMs <= 0
    || !Number.isFinite(logicalCpus) || logicalCpus <= 0) return null;
  return (cpuSeconds / (elapsedMs / 1000) / logicalCpus) * 100;
}

export function attributeBackgroundPercent(totalHostPercent, browserPercent, harnessPercent) {
  if (![totalHostPercent, browserPercent, harnessPercent].every(Number.isFinite)) return null;
  return Math.max(0, Math.min(100, totalHostPercent - browserPercent - harnessPercent));
}
