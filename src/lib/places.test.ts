import { describe, expect, it } from "vitest";
import { PLACES, placeIn } from "./places";
import { SEA_AREAS } from "./gnssMap";

describe("places named in the news", () => {
  it("finds the place an item names inside its sea area, and nothing it does not name", () => {
    expect(placeIn("GPS jamming reported near Kaliningrad", "baltic")?.id).toBe("kaliningrad");
    expect(placeIn("Ransomware disrupts the port of Rotterdam", "nw-europe-ports")?.id).toBe("rotterdam");
    expect(placeIn("Interference in the Baltic Sea", "baltic")).toBeNull();
    expect(placeIn("Kaliningrad", "black-sea")).toBeNull();
  });
  it("only uses sea areas the map knows, with coordinates on the globe", () => {
    const areas = new Set(SEA_AREAS.map((a) => a.id));
    for (const p of PLACES) { expect(areas.has(p.area), p.id).toBe(true); expect(Math.abs(p.lat)).toBeLessThanOrEqual(90); expect(Math.abs(p.lon)).toBeLessThanOrEqual(180); }
    expect(new Set(PLACES.map((p) => p.id)).size).toBe(PLACES.length);
  });
});
