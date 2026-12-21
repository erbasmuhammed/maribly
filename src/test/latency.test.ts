import { describe, expect, it } from "vitest";
import { integrationLag, lagStats } from "@/lib/feed";

const base = { processed_at: null, integrated_at: "2026-10-02T00:00:00Z", fetched_at: "2026-10-01T12:00:00Z" };
describe("Publication → integration latency", () => {
  it("does not count queued or triaged items as completed integrations", () => {
    const waiting = { ...base, published_at: "2026-10-01T00:00:00Z", integrated_at: null };
    expect(integrationLag(waiting, "rss")).toBeNull();
    expect(integrationLag({ ...waiting, triaged_at: "2026-10-01T13:00:00Z" }, "rss")).toBeNull();
    expect(integrationLag({ ...waiting, processed_at: "2026-10-02T00:00:00Z" }, "rss")).toBe(24);
  });
  it("excludes completed manual analyses from the live latency statistic", () => {
    expect(integrationLag({ ...base, published_at: "2026-10-01T00:00:00Z", integrated_trigger: "manual" }, "rss")).toBeNull();
  });
  it("is n/a when the publication date is unknown or flagged, and excluded from stats", () => {
    expect(integrationLag({ ...base, published_at: null }, "rss")).toBeNull();
    expect(integrationLag({ ...base, published_at: "2026-10-01T00:00:00Z", date_flag: "Future publication date rejected" }, "rss")).toBeNull();
    const ok = integrationLag({ ...base, published_at: "2026-10-01T00:00:00Z" }, "rss");
    expect(ok).toBe(24);
    expect(lagStats([ok, null, null]).n).toBe(1);
  });
});
