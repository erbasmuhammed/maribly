import { describe, expect, it } from "vitest";
import { PAST_INCIDENTS } from "./pastIncidents";
import { EVENT_TYPES } from "./incidentMap";

describe("past maritime cyber incidents", () => {
  it("each has a date, a place on the globe, a known type and an https source", () => {
    for (const p of PAST_INCIDENTS) {
      expect(p.date, p.id).toMatch(/^\d{4}(-\d{2})?$/);
      expect(Math.abs(p.lat)).toBeLessThanOrEqual(90); expect(Math.abs(p.lon)).toBeLessThanOrEqual(180);
      expect(EVENT_TYPES).toContain(p.type);
      expect(p.source.url, p.id).toMatch(/^https:\/\//);
      expect(p.summary.length).toBeLessThan(260);
    }
    expect(new Set(PAST_INCIDENTS.map((p) => p.id)).size).toBe(PAST_INCIDENTS.length);
  });
  it("is ordered by date", () => {
    const dates = PAST_INCIDENTS.map((p) => p.date);
    expect([...dates].sort()).toEqual(dates);
  });
});
