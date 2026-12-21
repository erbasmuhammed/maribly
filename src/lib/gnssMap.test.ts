import { describe, expect, it } from "vitest";
import { groupBySeaArea, isGnssInterference, project, seaAreasOf } from "./gnssMap";

describe("GNSS interference by sea area", () => {
  it("counts only satellite-navigation jamming, spoofing or disruption", () => {
    expect(isGnssInterference("GPS jamming reported near Kaliningrad")).toBe(true);
    expect(isGnssInterference("Ships report spoofed GNSS positions")).toBe(true);
    expect(isGnssInterference("New GPS receiver released")).toBe(false);
    expect(isGnssInterference("Radio jamming of VHF channels")).toBe(false);
  });
  it("places an item in every sea area it names, and guesses none", () => {
    expect(seaAreasOf("GPS interference in the Baltic and the Gulf of Finland")).toEqual(["gulf-of-finland", "baltic"]);
    expect(seaAreasOf("Spoofing in the Strait of Hormuz")).toEqual(["hormuz"]);
    expect(seaAreasOf("GNSS outage worldwide")).toEqual([]);
  });
  it("groups recent items by area, most items first, and keeps unlocated items apart", () => {
    const now = Date.parse("2026-11-02T00:00:00Z");
    const it = (id: string, title: string, daysAgo: number) => ({ id, title, text: "", date: new Date(now - daysAgo * 86400e3).toISOString() });
    const r = groupBySeaArea([it("a", "GPS jamming over the Baltic", 1), it("b", "GNSS spoofing near Kaliningrad", 2), it("c", "GPS spoofing in the Red Sea", 3), it("d", "GPS jamming somewhere", 4), it("e", "GPS jamming over the Baltic", 200)], now - 90 * 86400e3);
    expect(r.areas.map((a) => [a.area.id, a.items.map((x) => x.id)])).toEqual([["baltic", ["a", "b"]], ["red-sea", ["c"]]]);
    expect(r.unlocated.map((x) => x.id)).toEqual(["d"]);
    expect(r.total).toBe(4);
  });
  it("projects latitude and longitude onto the map", () => {
    expect(project(0, 0)).toEqual({ x: 500, y: 250 });
    expect(project(90, -180)).toEqual({ x: 0, y: 0 });
  });
});

describe("country and coast names", () => {
  it("place items that name a country or coast instead of a sea", () => {
    expect(seaAreasOf("Finnish authorities received reports of vessel GNSS interference")).toEqual(["gulf-of-finland"]);
    expect(seaAreasOf("Jamming reported off the Polish coast")).toEqual(["baltic"]);
    expect(seaAreasOf("Interference across the Mediterranean")).toEqual(["central-med"]);
    expect(seaAreasOf("Spoofing in the eastern Mediterranean near Cyprus")).toEqual(["east-med"]);
    expect(seaAreasOf("Ransomware at a terminal in Abidjan")).toEqual(["gulf-of-guinea"]);
  });
});
