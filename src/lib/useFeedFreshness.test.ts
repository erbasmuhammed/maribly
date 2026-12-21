import { describe, expect, it } from "vitest";
import { FEED_DATA_KEYS, versionChanged } from "./useFeedFreshness";

describe("feed freshness", () => {
  it("records the first fingerprint without refetching, then refetches only when it moves on", () => {
    expect(versionChanged(null, "a:1")).toBe(false);
    expect(versionChanged("a:1", "a:1")).toBe(false);
    expect(versionChanged("a:1", undefined)).toBe(false);
    expect(versionChanged("a:1", "b:2")).toBe(true);
  });
  it("refreshes every query that an ingestion run can change", () => {
    const keys = FEED_DATA_KEYS.map((k) => k[0]);
    for (const k of ["feed_items", "extractions", "reports", "feed_sources", "feed_runs"]) expect(keys).toContain(k);
  });
});
