import { describe, expect, it } from "vitest";
import { daylightAt } from "./daylight";

describe("daylightAt", () => {
  it("is full day at midday and night after midnight", () => {
    expect(daylightAt(new Date(2026, 9, 13, 13, 0))).toBe(1);
    expect(daylightAt(new Date(2026, 9, 13, 2, 0))).toBe(0);
  });
  it("has long summer days and short winter days", () => {
    expect(daylightAt(new Date(2026, 5, 21, 19, 30))).toBe(1); // June evening still light
    expect(daylightAt(new Date(2026, 11, 21, 18, 0))).toBe(0); // December evening dark
  });
  it("blends through dusk", () => {
    const v = daylightAt(new Date(2026, 2, 20, 18, 30));
    expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1);
  });
});
