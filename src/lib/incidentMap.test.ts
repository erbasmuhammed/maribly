import { describe, expect, it } from "vitest";
import { dominantType, eventType, isMapIncident, isNonEventHeadline } from "./incidentMap";
import { seaAreasOf } from "./gnssMap";

describe("incident map event types", () => {
  it("names one type per item from fixed text rules", () => {
    expect(eventType("GPS jamming reported near Kaliningrad", false)).toBe("gnss");
    expect(eventType("Tankers broadcast fake AIS positions to hide port calls", false)).toBe("ais");
    expect(eventType("Researchers track Starlink users at sea", false)).toBe("satcom");
    expect(eventType("Ransomware hits container terminal operator in Rotterdam", true)).toBe("shore");
    expect(eventType("Malware found on a bridge ECDIS workstation", false)).toBe("ship");
  });
  it("places shore incidents at the ports their text names", () => {
    expect(seaAreasOf("Ransomware hits container terminal operator in Rotterdam")).toEqual(["nw-europe-ports"]);
    expect(seaAreasOf("Panama-flagged tanker")).toEqual([]);
    expect(seaAreasOf("Port of Nagoya halts container handling after attack")).toEqual(["japan-korea"]);
  });
  it("colours an area by its most frequent type", () => {
    expect(dominantType([{ type: "ais" }, { type: "gnss" }, { type: "ais" }])).toBe("ais");
  });
});

describe("what goes on the incident map", () => {
  const words = (s: string) => (/\b(ship|vessel|port|maritime|sea)\b/i.test(s) ? 1 : 0);
  it("leaves out product, event and publication headlines", () => {
    expect(isMapIncident("Webinar: Navigating the danger zone", "GPS attacks on ships", "maritime", words)).toBe(false);
    expect(isMapIncident("ION GNSS+ 2026: Trust, Resilience and a Sky Getting Fuller", "", "maritime", words)).toBe(false);
    expect(isMapIncident("Rohde & Schwarz Puts GNSS Resilience to the Test", "", "maritime", words)).toBe(false);
    expect(isMapIncident("GPS Jamming in Contested Waters", "Vessels lost GPS", "maritime", words)).toBe(true);
  });
  it("leaves out technology and business headlines unless they say something happened", () => {
    expect(isNonEventHeadline("AIS-GNSS Fusion Strengthens Maritime Navigation")).toBe(true);
    expect(isNonEventHeadline("Shipowner selects new cyber security platform for its fleet")).toBe(true);
    expect(isNonEventHeadline("Class society grants approval in principle for autonomous bridge")).toBe(true);
    expect(isNonEventHeadline("Maersk confirms cyber attack on a legacy system")).toBe(false);
    expect(isNonEventHeadline("Port releases statement after ransomware attack")).toBe(false);
    expect(isNonEventHeadline("Ships lost GPS near Kaliningrad")).toBe(false);
  });
  it("keeps shared-technology items only when they concern ships, ports or the sea", () => {
    expect(isMapIncident("Highway thieves are spoofing GPS to steal cargo", "trucks on highways", "technology", words)).toBe(false);
    expect(isMapIncident("Spoofing hits receivers", "ships near the port reported it", "technology", words)).toBe(true);
  });
});

it.each([
  "UK Govt Advises Shipping on GNSS-denied Ops",
  "Britain urges ships to prepare for life without reliable GPS",
  "367,000-Ship Study, 22 GPS Spoofing Hot Spots",
  "GPS Jamming in Contested Waters Demands an All-Source Operational Maritime Picture",
  "Insurers brace for mega-claims as jamming and spoofing incidents ramp up",
])("keeps context in the archive and out of discrete incident counts: %s", title => {
  expect(isNonEventHeadline(title)).toBe(true);
});

it.each([
  "Seven Shadow Fleet Tankers Spoof AIS to Hide Novorossiysk Voyages",
  "Fugro Arms Survey Fleet Against GPS Jamming After $28M Earnings Hit",
  "Coast guard advises vessels after a ransomware attack at a terminal",
  "Study of GPS spoofing hot spots confirms tanker grounded near port",
])("preserves reported events alongside guidance or analysis: %s", title => {
  expect(isNonEventHeadline(title)).toBe(false);
});
