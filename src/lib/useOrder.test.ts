import { describe, expect, it } from "vitest";
import { applyOrder, mergeVisible, moved } from "./useOrder";
import { suggestedGaps, type GapFinding } from "./gapSummary";

describe("user ordering", () => {
  it("applies a saved order and keeps new items after it", () => {
    expect(applyOrder(["a", "b", "c", "d"], ["c", "a"], (x) => x)).toEqual(["c", "a", "b", "d"]);
    expect(applyOrder(["a", "b"], [], (x) => x)).toEqual(["a", "b"]);
  });
  it("moves an item to the drop position", () => {
    expect(moved(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
    expect(moved(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
  });
  it("keeps hidden items in their slots when only visible ones were reordered", () => {
    expect(mergeVisible(["a", "x", "b", "c"], ["c", "a", "b"])).toEqual(["c", "x", "a", "b"]);
  });
});

const f = (source: string, over: Partial<GapFinding> = {}): GapFinding => ({
  ttp: { id: "T0830", framework: "ics" }, component_id: "C1", kind: "direct", confidence: 0.9, low_confidence: false, novelty: "NEW_FOR_COMPONENT",
  report: { id: source, source, title: "", url: null, published_date: null, content: "", created_at: "" }, extraction_id: source, review: "pending", ...over,
} as GapFinding);

describe("suggested gaps", () => {
  it("needs two independent outlets with high confidence", () => {
    expect(suggestedGaps([f("A"), f("B")]).get("C1|ics|T0830")).toBe(2);
    expect(suggestedGaps([f("A"), f("a ")]).size).toBe(0);
    expect(suggestedGaps([f("A"), f("B", { confidence: 0.6 })]).size).toBe(0);
    expect(suggestedGaps([f("A"), f("B", { context_only: true })]).size).toBe(0);
  });
  it("drops a gap once it was dismissed", () => {
    expect(suggestedGaps([f("A"), f("B"), f("C", { review: "reject" })]).size).toBe(0);
  });
});
