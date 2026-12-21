import { describe, expect, it, beforeEach } from "vitest";
import { cappedRows } from "@/lib/data";
import { readCachedStats, writeCachedStats } from "@/lib/welcomeStats";

const fake = (n: number) => async (from: number, to: number) => ({ data: Array.from({ length: Math.max(0, Math.min(n, to + 1) - from) }, (_, i) => from + i), error: null });

describe("cappedRows", () => {
  it("requests every page at once and keeps their order", async () => {
    const asked: number[] = [];
    const rows = await cappedRows<number>((a, z) => { asked.push(a); return fake(2500)(a, z); }, 4000);
    expect(asked).toEqual([0, 1000, 2000, 3000]);
    expect(rows).toHaveLength(2500);
    expect(rows.slice(998, 1002)).toEqual([998, 999, 1000, 1001]);
  });
  it("stops at the cap", async () => {
    expect(await cappedRows<number>(fake(9000), 4000)).toHaveLength(4000);
  });
  it("fails when any page fails", async () => {
    await expect(cappedRows((a) => Promise.resolve(a === 1000 ? { data: null, error: { message: "boom" } } : { data: Array(1000).fill(0), error: null }), 3000)).rejects.toThrow("boom");
  });
});

describe("welcome stats cache", () => {
  beforeEach(() => localStorage.clear());
  it("round-trips per user", () => {
    const s = { today: 8, total: 662, parts: 2, gaps: 59, papers: 40 };
    writeCachedStats("u1", s);
    expect(readCachedStats("u1")).toEqual(s);
    expect(readCachedStats("u2")).toBeNull();
  });
  it("ignores malformed entries", () => {
    localStorage.setItem("welcome:stats:u1", JSON.stringify({ today: "8" }));
    expect(readCachedStats("u1")).toBeNull();
    localStorage.setItem("welcome:stats:u1", "{");
    expect(readCachedStats("u1")).toBeNull();
  });
});
