/** Nearest-rank summaries retain the raw samples for independent review. */
export function distribution(values) {
  if (!Array.isArray(values) || values.some(value => !Number.isFinite(value) || value < 0)) {
    throw new Error('Expected finite nonnegative measurements');
  }
  const sorted = [...values].sort((a, b) => a - b);
  const rank = fraction => sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null;
  return {count: values.length, p50: rank(0.5), p95: rank(0.95), p99: rank(0.99), samples: [...values]};
}
