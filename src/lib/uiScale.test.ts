import { describe, expect, it } from "vitest";
import { UI_SCALE_SCRIPT, uiScaleFor } from "./uiScale";

describe("interface scale", () => {
  it("keeps phones, touch screens and normal windows at 1", () => {
    expect(uiScaleFor(1280, true)).toBe(1);
    expect(uiScaleFor(1600, true)).toBe(1);
    expect(uiScaleFor(2560, false)).toBe(1);
  });
  it("grows with wide desktop windows up to the cap", () => {
    expect(uiScaleFor(1650, true)).toBe(1);
    expect(uiScaleFor(1920, true)).toBe(1.13);
    expect(uiScaleFor(2560, true)).toBe(1.51);
    expect(uiScaleFor(3840, true)).toBe(1.6);
  });
  it("only sets the --z variable (zoom itself is applied by CSS, never on <html>)", () => {
    expect(UI_SCALE_SCRIPT).toContain('setProperty("--z"');
    expect(UI_SCALE_SCRIPT).not.toContain(".zoom=");
  });
});
