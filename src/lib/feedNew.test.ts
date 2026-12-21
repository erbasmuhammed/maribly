import { describe, expect, it } from "vitest";
import { isNewItem, isRelevantStatus } from "./feed";

const now = Date.parse("2026-10-18T12:00:00Z");
const h = (n: number) => new Date(now - n * 3600e3).toISOString();
describe("one definition of a new item", () => {
  it("counts items collected in the last 24 hours", () => {
    expect(isNewItem({ fetched_at: h(2), published_at: h(5) }, now)).toBe(true);
    expect(isNewItem({ fetched_at: h(2), published_at: null }, now)).toBe(true);
    expect(isNewItem({ fetched_at: h(30), published_at: h(31) }, now)).toBe(false);
  });
  it("leaves out old backlog fetched today", () => {
    expect(isNewItem({ fetched_at: h(1), published_at: h(24 * 40) }, now)).toBe(false);
  });
  it("treats relevant, extracting and done as relevant", () => {
    expect(["relevant", "extracting", "done", "irrelevant", "duplicate"].map(isRelevantStatus)).toEqual([true, true, true, false, false]);
  });
});
