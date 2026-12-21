import { describe, expect, it } from "vitest";
import { isChunkError } from "./lazyChunk";

describe("stale build detection", () => {
  it("recognises failed dynamic imports from Chrome, Firefox and Safari", () => {
    expect(isChunkError(new TypeError("Failed to fetch dynamically imported module: https://maribly.com/assets/ScenarioScene-abc.js"))).toBe(true);
    expect(isChunkError(new TypeError("error loading dynamically imported module"))).toBe(true);
    expect(isChunkError(new TypeError("Importing a module script failed."))).toBe(true);
  });
  it("leaves ordinary errors alone", () => {
    expect(isChunkError(new Error("Cannot read properties of undefined"))).toBe(false);
  });
});
