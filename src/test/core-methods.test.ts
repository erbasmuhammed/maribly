import { afterEach, describe, expect, it } from "vitest";
import { buildNoveltyIndex, makeResolver, noveltyFindings, type Validated } from "@/lib/analysis";
import { BADGE_OF } from "@/lib/intelPath";
import { maritimeKeywordScore } from "@/lib/feed";
import { isFutureDate, pickPublicationDate, validatePublicationDate } from "@/lib/dates";
import { csvCell } from "@/lib/csvSafe";
import { isOpenLicenceSource } from "@/lib/demo";
import { llmProvider, triageModel, extractionModel, DEFAULT_TRIAGE_MODEL } from "@/lib/llm.server";

const ttp = (id: string, comps: string[], framework = "ATT&CK ICS") => ({ framework, id, name: id, component_ids: comps, evidence_text: "e", evidence_verified: true, id_valid: true, status: "VALID" as const });
const val = (ttps: Validated["ttps"], dc: [string, number][]): Validated => ({
  direct_components: dc.map(([component_id, confidence]) => ({ component_id, confidence, rationale: "", evidence_text: "e", evidence_verified: true, component_known: true })),
  ttps, cves: [], threat_actors: [], malware: [], affected_technologies: [],
});

describe("ID crosswalk", () => {
  const cw = [
    { framework: "ATT&CK ICS", old_id: "T0001", new_id: "T0002", relation: "revoked-by", old_name: "", new_name: "" },
    { framework: "ATT&CK ICS", old_id: "T0002", new_id: "T0003", relation: "revoked-by", old_name: "", new_name: "" },
    { framework: "ATT&CK ICS", old_id: "T0009", new_id: "", relation: "deprecated", old_name: "", new_name: "" },
  ];
  const resolve = makeResolver(cw, new Set(["ATT&CK ICS|T0003", "ATT&CK ICS|T0009"]));
  it("follows revoked-by chains to the current id", () => {
    expect(resolve("ATT&CK ICS", "T0001")).toEqual({ canonical: "ATT&CK ICS|T0003", resolved: true, legacy: true });
  });
  it("keeps deprecated ids without a replacement and flags unknown ids", () => {
    expect(resolve("ATT&CK ICS", "T0009").canonical).toBe("ATT&CK ICS|T0009");
    expect(resolve("ATT&CK ICS", "T9999").resolved).toBe(false);
  });
  it("matches a legacy baseline id against the current report id", () => {
    const { idx } = buildNoveltyIndex([{ component_id: "A", threat_id: "T0001", framework: "ATT&CK ICS", consequence: "", max_residual_risk: 5, records: 1 }], resolve);
    expect(noveltyFindings(val([ttp("T0003", ["A"])], [["A", 0.9]]), [], idx, resolve)[0]?.novelty).toBe("ALREADY_MODELLED");
  });
});

describe("Baseline comparison labels", () => {
  const resolve = makeResolver([], new Set(["ATT&CK ICS|T0866", "ATT&CK ICS|T0800", "ATT&CK Enterprise|T1190"]));
  const { idx } = buildNoveltyIndex([{ component_id: "A", threat_id: "T0866", framework: "ATT&CK ICS", consequence: "", max_residual_risk: 5, records: 1 }], resolve);
  const label = (t: Validated["ttps"][number], equiv: { enterprise_id: string; ics_id: string; relation: string; source: string; notes: string }[] = []) =>
    BADGE_OF[noveltyFindings(val([t], [["A", 0.9]]), [], idx, resolve, equiv)[0]!.novelty];
  it("labels each comparison outcome in plain language", () => {
    expect(label(ttp("T0866", ["A"]))).toBe("Already expected");
    expect(label(ttp("T0800", ["A"]))).toBe("New threat");
    expect(label(ttp("T1190", ["A"], "ATT&CK Enterprise"), [{ enterprise_id: "T1190", ics_id: "T0866", relation: "", source: "curated", notes: "" }])).toBe("Expected (similar)");
  });
  it("labels a technique known on another component as new for this component", () => {
    const r2 = makeResolver([], new Set(["ATT&CK ICS|T0866"]));
    const { idx: i2 } = buildNoveltyIndex([{ component_id: "B", threat_id: "T0866", framework: "ATT&CK ICS", consequence: "", max_residual_risk: 5, records: 1 }], r2);
    expect(BADGE_OF[noveltyFindings(val([ttp("T0866", ["A"])], [["A", 0.9]]), [], i2, r2)[0]!.novelty]).toBe("New for this part");
  });
});

describe("Gap counting", () => {
  const resolve = makeResolver([], new Set(["ATT&CK ICS|T0889"]));
  const { idx } = buildNoveltyIndex([], resolve);
  it("counts direct components only, never propagated ones", () => {
    const f = noveltyFindings(val([ttp("T0889", ["A"])], [["A", 0.8]]), [{ component_id: "C", from_component_id: "A", path: ["A", "C"], depth: 1 }], idx, resolve);
    expect(f.map((x) => x.component_id)).toEqual(["A"]);
  });
  it("requires confidence >= 0.6 by default (0.6 included)", () => {
    const v = val([ttp("T0889", ["A", "B"])], [["A", 0.6], ["B", 0.59]]);
    expect(noveltyFindings(v, [], idx, resolve).map((x) => x.component_id)).toEqual(["A"]);
  });
  it("deduplicates repeated technique mentions per component", () => {
    const v = val([ttp("T0889", ["A"]), ttp("T0889", ["A"])], [["A", 0.9]]);
    expect(noveltyFindings(v, [], idx, resolve)).toHaveLength(1);
  });
});

describe("Keyword prefilter", () => {
  it("scores maritime and cyber terms", () => {
    const s = maritimeKeywordScore("GNSS spoofing hits vessel AIS");
    expect(s.maritime).toBeGreaterThanOrEqual(3);
    expect(s.cyber).toBeGreaterThanOrEqual(1);
  });
  it("gives zero maritime score to generic IT news and avoids substring hits", () => {
    expect(maritimeKeywordScore("Ransomware hits a hospital network").maritime).toBe(0);
    expect(maritimeKeywordScore("Passport reports and airship support").maritime).toBe(0);
  });
});

describe("Date validation", () => {
  const now = Date.parse("2026-10-08T12:00:00Z");
  it("rejects dates more than one day in the future", () => {
    expect(isFutureDate("2026-10-21T00:00:00Z", now)).toBe(true);
    expect(isFutureDate("2026-10-09T06:00:00Z", now)).toBe(false);
    expect(validatePublicationDate("2026-10-21T00:00:00Z", now)).toEqual({ published_at: null, date_flag: "Future publication date 2026-10-21T00:00:00Z rejected" });
  });
  it("picks the first non-future candidate and never guesses", () => {
    expect(pickPublicationDate(["2026-10-21T00:00:00Z", "2026-10-01T00:00:00Z"], now)).toBe("2026-10-01T00:00:00Z");
    expect(pickPublicationDate(["2027-01-01T00:00:00Z", null, "not a date"], now)).toBeNull();
  });
});

describe("CSV export escaping", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });
  it("neutralises spreadsheet formulas but keeps numbers numeric", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell(-3.5)).toBe("-3.5");
    expect(csvCell("-12")).toBe("-12");
    expect(csvCell(null)).toBe("");
  });
});

describe("Demo mode and AI configuration", () => {
  afterEach(() => { delete process.env["LLM_PROVIDER"]; delete process.env["TRIAGE_MODEL"]; delete process.env["EXTRACTION_MODEL"]; });
  it("allows only public-domain / open-licence sources", () => {
    expect(isOpenLicenceSource("https://www.cisa.gov/cybersecurity-advisories/alerts.xml")).toBe(true);
    expect(isOpenLicenceSource("https://www.ncsc.gov.uk/api/1/services/v1/news-rss-feed.xml")).toBe(true);
    expect(isOpenLicenceSource("https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/x.json")).toBe(true);
    expect(isOpenLicenceSource("https://raw.githubusercontent.com/someone/else/x.json")).toBe(false);
    expect(isOpenLicenceSource("https://www.bleepingcomputer.com/feed/")).toBe(false);
    expect(isOpenLicenceSource("https://evilcisa.gov.example.com/")).toBe(false);
  });
  it("reads provider and models from the environment", () => {
    expect(llmProvider()).toBe("openai-compatible");
    expect(triageModel()).toBe(DEFAULT_TRIAGE_MODEL);
    process.env["LLM_PROVIDER"] = "anthropic"; process.env["EXTRACTION_MODEL"] = "claude-x-1";
    expect(llmProvider()).toBe("anthropic");
    expect(extractionModel()).toBe("claude-x-1");
    process.env["LLM_PROVIDER"] = "bogus";
    expect(() => llmProvider()).toThrow();
  });
});
