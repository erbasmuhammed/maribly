import { beforeEach, describe, expect, it, vi } from "vitest";
const from = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
import { fetchScheduleHealth } from "./feedData";

function reply(data: unknown, error: { message: string } | null = null) {
  const query: Record<string, unknown> = {};
  for (const name of ["select", "eq", "not", "order", "limit", "in", "maybeSingle"]) query[name] = () => query;
  query["then"] = (resolve: (value: unknown) => unknown) => Promise.resolve({ data, error }).then(resolve);
  return query;
}

describe("schedule health", () => {
  beforeEach(() => from.mockReset());
  it("does not warn about missed automation when only manual ingestion is configured", async () => {
    from.mockReturnValueOnce(reply(null)).mockReturnValueOnce(reply([]))
      .mockReturnValueOnce(reply([{ started_at: new Date().toISOString(), finished_at: new Date().toISOString(), trigger: "schedule_failed", summary: { error: "old failure" } }]))
      .mockReturnValueOnce(reply([{ name: "Unavailable source", url: "https://example.org/feed", enabled: true, last_status: "error" }, { name: "Blocking publisher", url: "https://example.net/feed", enabled: true, last_status: "blocked" }, { name: "ENISA news", url: "https://www.enisa.europa.eu/news/rss", enabled: true, last_status: "error" }, { name: "NVD CVE API 2.0", url: "https://services.nvd.nist.gov/rest/json/cves/2.0", enabled: true, last_status: "retrying", last_error: "Temporary problem since 2026-10-21T07:00:00.000Z; retried on the next runs: timeout" }, { name: "SANS ISC", url: "https://isc.sans.edu/rssfeed.xml", enabled: true, last_status: "error", last_error: "Response is not an RSS/Atom feed" }]));
    expect(await fetchScheduleHealth()).toMatchObject({ configured: false, stale: false, attention: false, latestFailed: false, missed: [], problems: [], failingSources: ["Unavailable source"], blockedSources: ["Blocking publisher"], retryingSources: ["NVD CVE API 2.0", "SANS ISC"] });
  });
  it("retains failure warnings when an automatic destination is connected", async () => {
    from.mockReturnValueOnce(reply({ value: "https://example.com/api/public/hooks/feed-ingest" })).mockReturnValueOnce(reply([]))
      .mockReturnValueOnce(reply([{ started_at: new Date().toISOString(), finished_at: new Date().toISOString(), trigger: "schedule_failed", summary: { error: "access blocked" } }]))
      .mockReturnValueOnce(reply([]));
    expect(await fetchScheduleHealth()).toMatchObject({ configured: true, stale: true, attention: true, latestFailed: true });
  });
  it("waits for the first run instead of reporting a delay right after the schedule is connected", async () => {
    from.mockReturnValueOnce(reply({ value: "https://example.com/api/public/hooks/feed-ingest" })).mockReturnValueOnce(reply([]))
      .mockReturnValueOnce(reply([])).mockReturnValueOnce(reply([]));
    expect(await fetchScheduleHealth()).toMatchObject({ configured: true, awaitingFirstRun: true, stale: false, attention: false });
  });
  it("does not describe a configuration query failure as manual mode", async () => {
    from.mockReturnValueOnce(reply(null, { message: "permission denied" }));
    await expect(fetchScheduleHealth()).rejects.toThrow("permission denied");
  });
});
