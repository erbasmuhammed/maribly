import { expect, it } from "vitest";
import { retryFeedStatus } from "./feed";

it("retries missing or rejected triage verdicts instead of treating them as relevant", () => {
  const triaged_at = "2026-10-10T06:00:00Z";
  expect(retryFeedStatus({ relevance: 0, triaged_at }, 0.5)).toBe("queued");
  expect(retryFeedStatus({ relevance: null, triaged_at }, 0.5)).toBe("queued");
  expect(retryFeedStatus({ relevance: 0.7, triaged_at: null }, 0.5)).toBe("queued");
  expect(retryFeedStatus({ relevance: 0.7, triaged_at }, 0.8)).toBe("queued");
  expect(retryFeedStatus({ relevance: 0.5, triaged_at }, 0.5)).toBe("relevant");
  expect(retryFeedStatus({ relevance: 0.9, triaged_at }, 0.8)).toBe("relevant");
});
