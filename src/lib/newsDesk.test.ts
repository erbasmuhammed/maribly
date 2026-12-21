import { describe, expect, it } from "vitest";
import { areaNames, inMyAreas, leadSummary, reportedAttack } from "./newsDesk";

describe("news desk", () => {
  it("uses only the selected sea areas", () => {
    expect(inMyAreas("Baltic Sea", [])).toBe(false);
    expect(inMyAreas("Baltic Sea", ["baltic"])).toBe(true);
    expect(inMyAreas("No area specified", ["baltic"])).toBe(false);
    expect(areaNames("Baltic Sea and Baltic ports")).toEqual(["Baltic Sea"]);
  });
  it("separates reported attacks from claims and exposures", () => {
    expect(reportedAttack("observed_attack", false)).toBe(true);
    expect(reportedAttack("observed_attack", true)).toBe(false);
    expect(reportedAttack("hypothetical", false)).toBe(false);
    expect(reportedAttack("vulnerability", false)).toBe(false);
  });
  it("keeps numbers intact and never invents text for a title-only story", () => {
    expect(leadSummary("Affected 2.5% of vessels. Results vary. More details.")).toBe("Affected 2.5% of vessels. Results vary.");
    expect(leadSummary("")).toBe("");
  });
});
