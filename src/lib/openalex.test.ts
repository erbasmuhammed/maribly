import { describe, expect, it } from "vitest";
import { abstractText, openAlexQueryUrl, paperUrl, parseOpenAlexWorks } from "./openalex";
import { isPaperSource } from "./feedViews";
import sources from "../../data/sources.json";

describe("OpenAlex source", () => {
  it("rebuilds abstracts from the inverted index", () => {
    expect(abstractText({ GNSS: [0], spoofing: [1], misleads: [2], ships: [3], ".": [4] })).toBe("GNSS spoofing misleads ships.");
    expect(abstractText(null)).toBe("");
  });

  it("adds the date window, abstract/retraction filters and key without dropping stored filters", () => {
    const u = new URL(openAlexQueryUrl("https://api.openalex.org/works?search=%22AIS+spoofing%22&filter=type:article|review,from_publication_date:2000-01-01", new Date("2026-10-01T12:00:00Z"), "k"));
    expect(u.searchParams.get("search")).toBe('"AIS spoofing"');
    expect(u.searchParams.get("filter")).toBe("type:article|review,has_abstract:true,is_retracted:false,from_publication_date:2026-10-01");
    expect(u.searchParams.get("sort")).toBe("publication_date:desc");
    expect(u.searchParams.get("api_key")).toBe("k");
    expect(new URL(openAlexQueryUrl("https://api.openalex.org/works?search=x", new Date())).searchParams.has("api_key")).toBe(false);
  });

  it("keeps title, DOI link, byline, date and abstract", () => {
    const [r] = parseOpenAlexWorks({ results: [{
      id: "https://openalex.org/W1", doi: "https://doi.org/10.1000/xyz", display_name: "AIS <i>spoofing</i> detection", publication_date: "2026-09-30",
      abstract_inverted_index: { We: [0], detect: [1], spoofing: [2] },
      primary_location: { source: { display_name: "Journal of Navigation" } },
      authorships: [{ author: { display_name: "A" } }, { author: { display_name: "B" } }, { author: { display_name: "C" } }, { author: { display_name: "D" } }],
    }] });
    expect(r).toMatchObject({ url: "https://doi.org/10.1000/xyz", title: "AIS spoofing detection", summary: "We detect spoofing", published_at: "2026-09-30T00:00:00.000Z" });
    expect(r?.content).toContain("A, B, C et al. · Journal of Navigation · 2026-09-30");
    expect(parseOpenAlexWorks({ results: [{ id: "", display_name: "" }] })).toHaveLength(0);
  });

  it("links to the publisher page, then a resolvable DOI, then OpenAlex", () => {
    const w = { id: "https://openalex.org/W42", doi: "https://doi.org/10.1/x", primary_location: { landing_page_url: "https://doi.org/10.1/x" }, locations: [{ landing_page_url: "https://journal.example/article/42" }] };
    expect(paperUrl(w)).toBe("https://journal.example/article/42");
    const doiOnly = { ...w, locations: [] };
    expect(paperUrl(doiOnly, () => true)).toBe("https://doi.org/10.1/x");
    expect(paperUrl(doiOnly, () => false)).toBe("https://openalex.org/works/W42");
  });

  it("ships peer-reviewed queries as academic paper sources", () => {
    const oa = (sources as { kind: string; url: string; category: string }[]).filter((s) => s.kind === "openalex");
    expect(oa.length).toBeGreaterThan(0);
    for (const s of oa) {
      expect(isPaperSource(s)).toBe(true);
      expect(new URL(s.url).searchParams.get("filter")).toContain("primary_location.source.type:journal|conference");
    }
  });
});
