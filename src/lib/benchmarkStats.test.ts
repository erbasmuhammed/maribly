import { describe, expect, it } from "vitest";
import { stats } from "./benchmarkStats";

describe("offline replay timing statistics", () => {
  it("uses the two central values and interpolates p95 for the paper's 20 runs", () => {
    const xs = Array.from({ length: 20 }, (_, i) => 20 - i);
    expect(stats(xs)).toEqual({ n: 20, min: 1, median: 10.5, p95: 19.05, max: 20, mean: 10.5 });
    expect(xs[0]).toBe(20);
  });

  it("handles single observations, ties and odd sample sizes", () => {
    expect(stats([2])).toMatchObject({ median: 2, p95: 2 });
    expect(stats([9, 2, 1, 2, 4])).toMatchObject({ median: 2, p95: 8 });
  });

  it("rounds only after interpolation and rejects missing or invalid data", () => {
    expect(stats([1.001, 1.016]).median).toBe(1.01);
    expect(() => stats([])).toThrow(RangeError);
    expect(() => stats([1, NaN])).toThrow(RangeError);
  });
});
