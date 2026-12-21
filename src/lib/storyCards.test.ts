import { describe, expect, it } from "vitest";
import { storyEligible } from "./storyCards";
import type { FeedCard } from "./useFeed";

const card = (category: string, url: string, status = "done") =>
  ({ item: { id: "x", title: "t", status, triage_criterion: "maritime" }, source: { name: "s", category, kind: "rss", url } }) as unknown as FeedCard;

describe("which reports are grouped into stories", () => {
  it("groups news outlets, including ICS/OT security news blogs", () => {
    expect(storyEligible(card("B · Maritime", "https://splash247.com/feed/"))).toBe(true);
    expect(storyEligible(card("D · ICS / OT security", "https://industrialcyber.co/feed/"))).toBe(true);
    expect(storyEligible(card("D · ICS / OT security", "https://www.dragos.com/blog"))).toBe(true);
  });
  it("keeps advisory feeds, papers and rejected items apart", () => {
    expect(storyEligible(card("D · ICS / OT security", "https://www.zerodayinitiative.com/rss/published/"))).toBe(false);
    expect(storyEligible(card("D · ICS / OT security", "https://cert-portal.siemens.com/productcert/rss/advisories.atom"))).toBe(false);
    expect(storyEligible(card("G · Academic papers", "https://export.arxiv.org/api/query"))).toBe(false);
    expect(storyEligible(card("B · Maritime", "https://splash247.com/feed/", "rejected"))).toBe(false);
  });
});
