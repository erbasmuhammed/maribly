import { describe, expect, it } from "vitest";
import { relatedReviewChanges, gapKey, suggestedEvidence, type GapFinding } from "./gapSummary";
import { analysisLane, SCHEDULE_EVERY_H } from "./schedule";
import { isNonEventHeadline } from "./incidentMap";
import { maritimeStory, readerStory } from "./shipThreat";
import type { FeedCard } from "./useFeed";

describe("evidence scope", () => {
  it("keeps context, weak matches and equivalent coverage out of suggested groups", () => {
    const f = { component_id: "A", ttp: { framework: "ICS", id: "T1" }, confidence: 0.9, novelty: "NEW_TO_MODEL", review: "pending" } as GapFinding;
    const groups = new Map([[gapKey(f), 2]]);
    expect(suggestedEvidence(f, groups)).toBe(true);
    expect(suggestedEvidence({ ...f, context_only: true }, groups)).toBe(false);
    expect(suggestedEvidence({ ...f, confidence: 0.65 }, groups)).toBe(false);
    expect(suggestedEvidence({ ...f, novelty: "COVERED_BY_EQUIVALENT" }, groups)).toBe(false);
    expect(suggestedEvidence({ ...f, review: "reject" }, groups)).toBe(false);
  });

  it("previews unintended cross-pair approvals within one extraction", () => {
    const pair = (part: string, id: string) => ({ extraction_id: "r1", component_id: part, ttp: { framework: "ICS", id }, review: "pending" } as GapFinding);
    const a = pair("A", "X"), b = pair("B", "Y"), other = pair("A", "Y");
    expect(relatedReviewChanges([a,b,other], [a,b], [], "accept")).toEqual([other]);
    expect(relatedReviewChanges([a,b,other], [a], [], "accept")).toEqual([]);
    expect(relatedReviewChanges([a,b,other], [a], [], "reject")).toEqual([other]);
  });

  it("separates shared products, maritime news and shore incidents", () => {
    const make = (title: string, triage_criterion: string) => ({
      item: { title, triage_criterion, status: "done" }, ext: { validated: { ttps: [], direct_components: [], cves: [] } }
    } as unknown as FeedCard);
    expect(maritimeStory(make("Autopilot vulnerability in aircraft", "technology"))).toBe(false);
    expect(maritimeStory(make("Malware in diagnostic software", "maritime"))).toBe(false);
    expect(maritimeStory(make("Ships report GPS jamming", "maritime"))).toBe(true);
    expect(readerStory(make("Ransomware hits a ferry operator", "shore"))).toBe(true);
  });

  it("does not turn a future infrastructure plan into an incident", () => {
    expect(isNonEventHeadline("GPS Backup: South Korea Plans Three More eLoran Stations")).toBe(true);
    expect(isNonEventHeadline("GPS jamming hits ships in the Baltic")).toBe(false);
  });

  it("rotates the first choice even if a run can finish only one analysis", () => {
    const slots = [0,1,2,3].map(i => analysisLane(i * SCHEDULE_EVERY_H * 3600e3, 0));
    expect(slots).toEqual(["maritime", "priority", "oldest", "priority"]);
    expect(analysisLane(0, 1)).toBe("priority");
  });
});
