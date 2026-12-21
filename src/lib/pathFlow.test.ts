import { describe, expect, it } from "vitest";
import { flowHops, flowHopsFromParts } from "./pathFlow";

const X: Record<string, number> = { a: 0, b: 1, c: 5, d: 6, e: 9 };
const dist = (p: string, q: string) => Math.abs(X[p]! - X[q]!);

describe("flowHops", () => {
  it("enters the first phase from outside and links later phases from the nearest earlier part", () => {
    expect(flowHops([["a", "c"], ["d"]], [], dist)).toEqual([
      { step: 0, kind: "entry", from: null, to: "a" },
      { step: 0, kind: "entry", from: null, to: "c" },
      { step: 1, kind: "attack", from: "c", to: "d" },
    ]);
  });
  it("keeps the same part without an arrow, skips empty phases and adds reach as the last step", () => {
    expect(flowHops([["a"], [], ["a", "b"]], [{ id: "e", via: "b" }], dist)).toEqual([
      { step: 0, kind: "entry", from: null, to: "a" },
      { step: 2, kind: "attack", from: "a", to: "a" },
      { step: 2, kind: "attack", from: "a", to: "b" },
      { step: 3, kind: "reach", from: "b", to: "e" },
    ]);
  });
  it("adds nothing when no phase names a part", () => {
    expect(flowHops([[], []], [], dist)).toEqual([]);
  });
});

describe("flowHopsFromParts", () => {
  it("links a part from an earlier one only when the article states the movement", () => {
    expect(flowHopsFromParts(["a", "b", "c"], [{ from: "a", to: "c" }, { from: "c", to: "b" }], [{ id: "e", via: "c" }])).toEqual([
      { step: 0, kind: "entry", from: null, to: "a" },
      { step: 1, kind: "entry", from: null, to: "b" },
      { step: 2, kind: "attack", from: "a", to: "c" },
      { step: 3, kind: "reach", from: "c", to: "e" },
    ]);
  });
});
