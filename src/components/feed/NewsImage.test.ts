import { describe, expect, it } from "vitest";
import { imageFit } from "./NewsImage";

describe("news page image size", () => {
  it("uses the wide header only for a large landscape photo", () => {
    expect(imageFit(1600, 900)).toBe("hero");
    expect(imageFit(1200, 1100)).toBe("thumb"); // nearly square: cropping to 2:1 would cut it badly
    expect(imageFit(640, 360)).toBe("thumb"); // a feed thumbnail stretched across the page looks broken
    expect(imageFit(120, 80)).toBe("none");
    expect(imageFit(0, 0)).toBe("none");
  });
});
