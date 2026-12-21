import { describe, expect, it } from "vitest";
import sources from "../../data/sources.json";
import { isPaperSource } from "./feedViews";
import { crossrefQueryUrl, matchesGroups, parseCrossref, parseMatch, parseSemanticScholar, semanticScholarQueryUrl } from "./papers";

const now = new Date("2026-10-13T08:00:00Z");
const match = parseMatch("maritime|ship|vessel;cyber|spoof");

describe("paper query match", () => {
  it("needs every group at a word start", () => {
    expect(matchesGroups("Cyber-attack detection on maritime autonomous surface ships", match)).toBe(true);
    expect(matchesGroups("GNSS spoofing on vessels", match)).toBe(true);
    expect(matchesGroups("Relationship between cyber risk and banking", match)).toBe(false); // "relationship" is not "ship"
    expect(matchesGroups("Ship hull corrosion", match)).toBe(false);
    expect(matchesGroups("anything", [])).toBe(true);
  });
});

describe("Semantic Scholar source", () => {
  it("adds fields, date window and sort, and never sends the match spec", () => {
    const { url, match: m } = semanticScholarQueryUrl("https://api.semanticscholar.org/graph/v1/paper/search/bulk?query=ship+%2B+cyber&match=ship%3Bcyber", new Date("2026-09-01T00:00:00Z"));
    const u = new URL(url);
    expect(u.searchParams.get("query")).toBe("ship + cyber");
    expect(u.searchParams.get("publicationDateOrYear")).toBe("2026-09-01:");
    expect(u.searchParams.get("sort")).toBe("publicationDate:desc");
    expect(u.searchParams.has("match")).toBe(false);
    expect(m).toEqual([["ship"], ["cyber"]]);
  });
  it("keeps matching papers with DOI links, falls back to the S2 page and clamps future dates", () => {
    const raws = parseSemanticScholar({ data: [
      { paperId: "p1", title: "AIS replay and ghost ship attacks", abstract: "We study spoofing.", venue: "Applied Sciences", publicationDate: "2026-09-26", externalIds: { DOI: "10.3390/app1" }, authors: [{ name: "A" }] },
      { paperId: "p2", title: "Cybersecurity of a ship ECDIS installation", abstract: null, publicationDate: "2026-11-01", externalIds: { DOI: "10.1007/new" }, url: "https://www.semanticscholar.org/paper/p2" },
      { paperId: "p3", title: "Port digitalization and crew competence", abstract: "No security here.", publicationDate: "2026-10-01" },
    ] }, match, (d) => d !== "10.1007/new", now);
    expect(raws).toHaveLength(2);
    expect(raws[0]).toMatchObject({ url: "https://doi.org/10.3390/app1", summary: "We study spoofing.", published_at: "2026-09-26T00:00:00.000Z" });
    expect(raws[0]?.content).toContain("A · Applied Sciences · 2026-09-26 · DOI 10.3390/app1");
    expect(raws[1]).toMatchObject({ url: "https://www.semanticscholar.org/paper/p2", published_at: now.toISOString() });
    expect(raws[1]?.summary).toContain("DOI 10.1007/new"); // title-only paper: byline as summary
  });
});

describe("Crossref source", () => {
  it("adds abstract and created-date filters without dropping stored filters", () => {
    const { url } = crossrefQueryUrl("https://api.crossref.org/works?query.bibliographic=ship+cyber&filter=type%3Ajournal-article%2Ctype%3Aproceedings-article&match=ship%3Bcyber", new Date("2026-09-01T00:00:00Z"));
    const u = new URL(url);
    expect(u.searchParams.get("filter")).toBe("type:journal-article,type:proceedings-article,has-abstract:true,from-created-date:2026-09-01");
    expect(u.searchParams.get("sort")).toBe("score");
    expect(u.searchParams.get("rows")).toBe("100");
    expect(u.searchParams.has("match")).toBe(false);
  });
  it("keeps matching works with DOI links, JATS stripped, and created date for future issues", () => {
    const raws = parseCrossref({ message: { items: [
      { DOI: "10.1/a", title: ["Maritime cybersecurity: vulnerabilities"], abstract: "<jats:title>Abstract</jats:title><jats:p>Ships face cyber risk.</jats:p>", "container-title": ["J. Nav"], author: [{ given: "Ann", family: "Lee" }], published: { "date-parts": [[2026, 12]] }, created: { "date-time": "2026-10-10T05:00:00Z" } },
      { DOI: "10.1/b", title: ["Hull performance of a planing vessel"], abstract: "<jats:p>Angle of attack.</jats:p>", published: { "date-parts": [[2026, 9, 28]] } },
    ] } }, match, now);
    expect(raws).toHaveLength(1);
    expect(raws[0]).toMatchObject({ url: "https://doi.org/10.1/a", summary: "Ships face cyber risk.", published_at: "2026-10-10T05:00:00.000Z" });
    expect(raws[0]?.content).toContain("Ann Lee · J. Nav · 2026-12 · DOI 10.1/a");
  });
});

describe("shipped paper sources", () => {
  const rows = (sources as { name: string; kind: string; url: string; category: string }[]).filter((s) => s.kind === "semantic_scholar" || s.kind === "crossref");
  it("query maritime or autonomous-ship security and show as papers", () => {
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const s of rows) {
      expect(parseMatch(new URL(s.url).searchParams.get("match"))).toHaveLength(2);
      expect(isPaperSource(s)).toBe(true);
    }
  });
});
