import { describe, expect, it } from "vitest";
import { failedFetchStatus, looksLikeBotChallenge, retiredFeed, RETRY_WINDOW_HOURS, sourceHealth } from "./retiredFeeds";

const timeout = { name: "TimeoutError", message: "The operation was aborted due to timeout" };
const t0 = new Date("2026-10-21T07:00:00Z");
const later = (h: number) => new Date(t0.getTime() + h * 3600e3);

describe("failedFetchStatus", () => {
  it("treats a first failure as a temporary problem, not a failing source", () => {
    for (const err of [timeout, { message: "HTTP 503 from services.nvd.nist.gov" }, { message: "Response is not an RSS/Atom feed" }]) {
      const r = failedFetchStatus(err, false, { last_status: "ok", last_error: null }, "x", t0);
      expect(r.status).toBe("retrying");
      expect(r.message).toContain("Temporary problem since 2026-10-21T07:00:00.000Z");
      expect(r.message).toContain(err.message);
    }
  });
  it("keeps the time of the first failure while retrying, and stays quiet inside the window", () => {
    const first = failedFetchStatus({ message: "HTTP 500 from x" }, false, { last_status: "ok" }, "x", t0);
    const second = failedFetchStatus({ message: "HTTP 502 from x" }, false, { last_status: "retrying", last_error: first.message }, "x", later(RETRY_WINDOW_HOURS - 1));
    expect(second.status).toBe("retrying");
    expect(second.message).toContain("since 2026-10-21T07:00:00.000Z");
    expect(second.message).toContain("HTTP 502");
  });
  it("reports a problem on our side that lasts longer than the window as failing", () => {
    for (const message of ["HTTP 404 from x", "Response is not an RSS/Atom feed"]) {
      const first = failedFetchStatus({ message }, false, { last_status: "ok" }, "x", t0);
      const r = failedFetchStatus({ message }, false, { last_status: "retrying", last_error: first.message }, "x", later(RETRY_WINDOW_HOURS));
      expect(r.status).toBe("error");
      expect(r.message).toMatch(/^Failing for more than 48 hours \(since 2026-10-21T07:00:00.000Z\): /);
      expect(sourceHealth({ enabled: true, url: "https://example.org/feed", last_status: "error", last_error: r.message })).toBe("failing");
    }
  });
  it("never counts a publisher whose servers do not answer as failing, however long it lasts", () => {
    const first = failedFetchStatus({ message: "HTTP 503 from services.nvd.nist.gov" }, false, { last_status: "ok" }, "x", t0);
    const r = failedFetchStatus({ message: "HTTP 503 from services.nvd.nist.gov" }, false, { last_status: "retrying", last_error: first.message }, "x", later(RETRY_WINDOW_HOURS + 1));
    expect(r.status).toBe("retrying");
    expect(r.message).toMatch(/^Publisher unavailable since 2026-10-21T07:00:00.000Z: HTTP 503/);
    expect(sourceHealth({ enabled: true, url: "https://example.org/feed", last_status: r.status, last_error: r.message })).toBe("unavailable");
    // a week on, still the same first date and still not failing
    const week = failedFetchStatus({ message: "HTTP 502 from x" }, false, { last_status: "retrying", last_error: r.message }, "x", later(24 * 7));
    expect(week.status).toBe("retrying");
    expect(week.message).toContain("since 2026-10-21T07:00:00.000Z");
    // a row stored as failing before this rule reads as unavailable at once, and keeps its first date
    const stored = { last_status: "error", last_error: "Failing for more than 48 hours (since 2026-11-13T11:00:45.454Z): HTTP 503 from services.nvd.nist.gov" };
    expect(sourceHealth({ enabled: true, url: "https://example.org/feed", ...stored })).toBe("unavailable");
    expect(failedFetchStatus({ message: "HTTP 503 from x" }, false, stored, "x", new Date("2026-11-15T14:00:00Z")).message).toContain("since 2026-11-13T11:00:45.454Z");
  });
  it("records a timeout that lasts longer than the window as blocked by the publisher, and keeps it blocked", () => {
    const first = failedFetchStatus(timeout, false, { last_status: "ok" }, "www.example.org", t0);
    const r = failedFetchStatus(timeout, false, { last_status: "retrying", last_error: first.message }, "www.example.org", later(RETRY_WINDOW_HOURS + 1));
    expect(r.status).toBe("blocked");
    expect(r.message).toContain("www.example.org");
    expect(failedFetchStatus(timeout, false, { last_status: "blocked", last_error: r.message }, "www.example.org", later(100)).status).toBe("blocked");
  });
  it("starts a new window after a successful fetch", () => {
    const r = failedFetchStatus(timeout, false, { last_status: "ok", last_error: "Temporary problem since 2026-10-01T00:00:00.000Z; retried on the next runs: x" }, "x", t0);
    expect(r).toMatchObject({ status: "retrying" });
    expect(r.message).toContain("since 2026-10-21T07:00:00.000Z");
  });
  it("passes HTTP 403 blocks through at once", () => {
    expect(failedFetchStatus({ message: "HTTP 403" }, true, {}, "x", t0)).toEqual({ status: "blocked", message: "HTTP 403" });
  });
});

describe("sourceHealth", () => {
  it("shows temporary problems as retrying, not failing", () => {
    expect(sourceHealth({ enabled: true, url: "https://example.org/feed", last_status: "retrying", last_error: "Temporary problem since …" })).toBe("retrying");
  });
  it("reads errors stored before the retry window as retrying until the next fetch", () => {
    expect(sourceHealth({ enabled: true, url: "https://services.nvd.nist.gov/rest/json/cves/2.0", last_status: "error", last_error: "The operation was aborted due to timeout" })).toBe("retrying");
    expect(sourceHealth({ enabled: true, url: "https://isc.sans.edu/rssfeed.xml", last_status: "error", last_error: "Response is not an RSS/Atom feed" })).toBe("retrying");
    // Without the stored message the status alone still counts.
    expect(sourceHealth({ enabled: true, url: "https://example.org/feed", last_status: "error" })).toBe("failing");
  });
  it("never counts disabled, retired, blocked or rate-limited sources as failing", () => {
    expect(sourceHealth({ enabled: false, url: "https://example.org/feed", last_status: "error", last_error: "Failing for more than 48 hours" })).toBe("off");
    expect(sourceHealth({ enabled: true, url: "https://example.org/feed", last_status: "blocked" })).toBe("blocked");
    expect(sourceHealth({ enabled: true, url: "https://export.arxiv.org/api/query?x", last_status: "rate_limited" })).toBe("limited");
  });
});

describe("bot-protection pages", () => {
  it("recognises a challenge page served instead of a feed", () => {
    expect(looksLikeBotChallenge("<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>")).toBe(true);
    expect(looksLikeBotChallenge("<html><body><h1>Access denied</h1></body></html>")).toBe(true);
  });
  it("does not mistake a feed or an ordinary page for one", () => {
    expect(looksLikeBotChallenge('<?xml version="1.0"?><rss version="2.0"><channel><title>Access denied stories</title></channel></rss>')).toBe(false);
    expect(looksLikeBotChallenge("<!doctype html><html><head><title>Diary</title></head><body>News</body></html>")).toBe(false);
  });
});

describe("retired feeds", () => {
  it("retires the RVD issues feed GitHub never offered", () => {
    expect(retiredFeed("https://github.com/aliasrobotics/RVD/issues.atom")).toMatch(/no Atom feed/);
    expect(sourceHealth({ enabled: true, url: "https://github.com/aliasrobotics/RVD/issues.atom", last_status: "error" })).toBe("retired");
  });
});

describe("publisher maintenance", () => {
  it("recognises a maintenance page and keeps the source out of failing for as long as it lasts", async () => {
    const { looksLikeMaintenance, failedFetchStatus, sourceHealth } = await import("./retiredFeeds");
    expect(looksLikeMaintenance("<html><body>MSI IS CURRENTLY UNDER MAINTENANCE</body></html>")).toBe(true);
    expect(looksLikeMaintenance("<html><body>Internal Server Error</body></html>")).toBe(false);
    const err = Object.assign(new Error("msi.nga.mil shows a maintenance page (HTTP 503)."), { name: "MaintenanceError" });
    const first = failedFetchStatus(err, false, { last_status: "error", last_error: "Failing for more than 48 hours (since 2026-11-04T00:00:35.655Z): HTTP 503 from msi.nga.mil" }, "msi.nga.mil", new Date("2026-11-06T10:00:00Z"));
    expect(first).toEqual({ status: "retrying", message: "Publisher maintenance since 2026-11-06T10:00:00.000Z: msi.nga.mil shows a maintenance page (HTTP 503)." });
    const later = failedFetchStatus(err, false, { last_status: first.status, last_error: first.message }, "msi.nga.mil", new Date("2026-11-20T10:00:00Z"));
    expect(later.status).toBe("retrying");
    expect(later.message).toMatch(/^Publisher maintenance since 2026-11-06T10:00:00.000Z/);
    expect(sourceHealth({ enabled: true, url: "https://msi.nga.mil/api", last_status: later.status, last_error: later.message })).toBe("maintenance");
  });
  it("reads a publisher that answers HTTP 429 for two days as blocked, not failing", () => {
    const t0 = new Date("2026-11-25T11:00:00.000Z");
    const first = failedFetchStatus({ message: "HTTP 429 from www.offshore-energy.biz" }, false, { last_status: "ok" }, "www.offshore-energy.biz", t0);
    expect(first.status).toBe("retrying");
    const late = failedFetchStatus({ message: "HTTP 429 from www.offshore-energy.biz" }, false, { last_status: "retrying", last_error: first.message }, "www.offshore-energy.biz", new Date(t0.getTime() + (RETRY_WINDOW_HOURS + 1) * 3600e3));
    expect(late.status).toBe("blocked");
    expect(sourceHealth({ enabled: true, url: "https://www.offshore-energy.biz/feed/", last_status: late.status, last_error: late.message })).toBe("blocked");
    // A row stored before this rule shows as blocked at once.
    expect(sourceHealth({ enabled: true, url: "https://www.offshore-energy.biz/feed/", last_status: "error", last_error: "Failing for more than 48 hours (since 2026-11-25T11:00:51.569Z): HTTP 429 from www.offshore-energy.biz" })).toBe("blocked");
  });
});
