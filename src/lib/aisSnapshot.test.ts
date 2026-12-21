import { describe, expect, it } from "vitest";
import { areaBoxes, collect, parsePosition, subscription } from "./aisSnapshot";

const report = (mmsi: number, lat: number, lon: number, extra: Record<string, unknown> = {}) => JSON.stringify({
  MessageType: "PositionReport", MetaData: { MMSI: mmsi, ShipName: "X", latitude: lat, longitude: lon },
  Message: { PositionReport: { Cog: 86.7, Sog: 12.44, TrueHeading: 87, Valid: true, ...extra } },
});

describe("live AIS snapshot", () => {
  it("subscribes to position reports around the map's sea areas, lat/lon order", () => {
    const s = JSON.parse(subscription("k"));
    expect(s.FilterMessageTypes).toEqual(["PositionReport", "StandardClassBPositionReport", "ExtendedClassBPositionReport"]);
    expect(s.BoundingBoxes.length).toBe(areaBoxes().length);
    const [[lat1, lon1], [lat2, lon2]] = s.BoundingBoxes[0];
    expect(lat1).toBeLessThan(lat2); expect(lon1).toBeLessThan(lon2); expect(Math.abs(lat1)).toBeLessThanOrEqual(90);
  });
  it("reads a position report and drops unavailable values and other messages", () => {
    expect(parsePosition(report(1, 59.4371, 24.7536))).toEqual({ mmsi: "1", lat: 59.44, lon: 24.75, cog: 87, sog: 12.4 });
    expect(parsePosition(report(1, 59.4, 24.7, { Cog: 360, Sog: 102.3 }))).toMatchObject({ cog: null, sog: null });
    expect(parsePosition(report(1, 91, 181))).toBeNull();
    expect(parsePosition(JSON.stringify({ MessageType: "ShipStaticData" }))).toBeNull();
    expect(parsePosition("not json")).toBeNull();
    const classB = JSON.stringify({ MessageType: "StandardClassBPositionReport", MetaData: { MMSI: 5, latitude: 59.5, longitude: 24.8 }, Message: { StandardClassBPositionReport: { Cog: 10, Sog: 5, Valid: true } } });
    expect(parsePosition(classB)).toEqual({ mmsi: "5", lat: 59.5, lon: 24.8, cog: 10, sog: 5 });
  });
  it("keeps the latest position per vessel, without the MMSI, and only near the map's areas", () => {
    const r = [report(1, 59.0, 24.0), report(1, 59.1, 24.1), report(2, -40, -140)].map((x) => parsePosition(x)!);
    expect(collect(r)).toEqual([{ lat: 59.1, lon: 24.1, cog: 87, sog: 12.4 }]);
  });
});
