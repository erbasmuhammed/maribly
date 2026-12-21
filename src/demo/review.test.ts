import { describe, expect, it } from "vitest";
import { checkReview, issueReview } from "@/lib/reviewer.server";
import { readSample } from "./sample";

describe("review access", () => {
  it("expires, rotates and fails closed without a usable grant", () => {
    const now = 1000;
    const a = issueReview(now),
      b = issueReview(now);
    expect(a.value.hash).not.toContain(a.token);
    expect(checkReview(a.token, a.value, now)).toBe(true);
    expect(checkReview(a.token, b.value, now)).toBe(false);
    expect(checkReview(a.token, a.value, a.value.expires)).toBe(false);
    for (const grant of [null, undefined, { revoked: true }, { hash: "invalid", expires: 9999 }])
      expect(checkReview(a.token, grant, now)).toBe(false);
    expect(checkReview("", a.value, now)).toBe(false);
  });
  it("projects the paper's sample without raw records or private data", () => {
    const data = readSample();
    expect(data.reports).toHaveLength(12);
    expect(data.nodes).toHaveLength(34);
    expect(data.edges).toHaveLength(41);
    const rows = data.reports.flatMap((r) => r.rows);
    expect(rows).toHaveLength(16);
    expect(rows.filter((f) => f.review)).toHaveLength(7);
    expect(rows.every((f) => f.evidence && data.nodes.some((n) => n.id === f.component))).toBe(
      true,
    );
    expect(data.reports.every((r) => r.url.startsWith("https://"))).toBe(true);
    expect(JSON.stringify(data)).not.toMatch(
      /"(raw|content|provenance|analyst_notes|tech_profile|baseline_mitigations)":/,
    );
  });
});
