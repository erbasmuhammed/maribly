/** Linear interpolation at zero-based index (n - 1) * p (sample quantile type 7). */
export function stats(xs: readonly number[]) {
  if (!xs.length || !xs.every(Number.isFinite)) {
    throw new RangeError("Expected a non-empty sample of finite timings");
  }
  const sorted = [...xs].sort((a, b) => a - b);
  const quantile = (p: number) => {
    const index = (sorted.length - 1) * p;
    const left = Math.floor(index);
    const low = sorted[left]!;
    return low + (index - left) * (sorted[Math.ceil(index)]! - low);
  };
  const rounded = (x: number) => Number(x.toFixed(2));
  return {
    n: sorted.length,
    min: rounded(sorted[0]!),
    median: rounded(quantile(0.5)),
    p95: rounded(quantile(0.95)),
    max: rounded(sorted[sorted.length - 1]!),
    mean: rounded(sorted.reduce((a, b) => a + b, 0) / sorted.length),
  };
}
