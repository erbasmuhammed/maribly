import { describe, expect, it } from "vitest";
import { buildNoveltyIndex, deduplicateTtps, evidenceRange, evidenceVerified, makeResolver, noveltyFindings, reverifyEvidence, threatComponents, type Validated, type ValidatedTtp } from "@/lib/analysis";
import { collectGapFindings, summarizeGaps } from "@/lib/gapSummary";

const FIRST = "The attacker modified the controller program on the first PLC.";
const SECOND = "A second controller was reprogrammed through the same remote session.";
const v: Validated = { direct_components: [
  { component_id: "A", confidence: .6, rationale: "", evidence_text: FIRST, evidence_verified: true, component_known: true },
  { component_id: "B", confidence: .59, rationale: "", evidence_text: SECOND, evidence_verified: true, component_known: true },
], ttps: [
  { framework: "ATT&CK ICS", id: "T0889", name: "Modify Program", component_ids: ["A"], evidence_text: FIRST, evidence_verified: true, id_valid: true, status: "VALID" },
  { framework: "ATT&CK ICS", id: "T0889", name: "Modify Program", component_ids: ["A", "B"], evidence_text: SECOND, evidence_verified: true, id_valid: true, status: "VALID" },
], cves: [], threat_actors: [], malware: [], affected_technologies: [] };
const resolve = makeResolver([], new Set(["ATT&CK ICS|T0889"]));
const { idx } = buildNoveltyIndex([], resolve);
const nov = { idx, resolve, equiv: [] };
const report = { id: "r", title: "Report", source: "", url: null, published_date: null, content: `${FIRST} ${SECOND}`, created_at: "" };
const extraction = { id: "e", report_id: "r", model: "", created_at: "", validated: v, propagation: [{ component_id: "C", from_component_id: "A", path: ["A", "C"], depth: 1 }] };

describe("Gap methodology", () => {
  it("excludes flagged techniques and unsupported quotes from both gap counts and security highlights", () => {
    const withTechnique = (patch: Partial<ValidatedTtp>): Validated => ({ ...v,
      direct_components: [v.direct_components[0]!], ttps: [{ ...v.ttps[0]!, evidence_type: "observed_activity", ...patch }],
    });
    const candidates = [
      withTechnique({ status: "NAME_MISMATCH", id_valid: false }),
      withTechnique({ status: "DEPRECATED" }),
      withTechnique({ id_valid: false }),
      withTechnique({ evidence_verified: false }),
      { ...withTechnique({}), direct_components: [{ ...v.direct_components[0]!, evidence_verified: false }] },
    ];
    for (const validated of candidates) {
      expect(summarizeGaps(collectGapFindings([{ ...extraction, validated }], [report], [], nov)).total).toBe(0);
      expect(threatComponents(validated).size).toBe(0);
    }
    const valid = withTechnique({ id_valid: true });
    expect(summarizeGaps(collectGapFindings([{ ...extraction, validated: valid }], [report], [], nov)).total).toBe(1);
    expect([...threatComponents(valid)]).toEqual(["A"]);
  });
  it("never assigns downstream techniques and excludes confidence below .6", () => {
    expect(noveltyFindings(v, extraction.propagation, idx, resolve).map((f) => f.component_id)).toEqual(["A"]);
    expect(noveltyFindings(v, extraction.propagation, idx, resolve, [], true).map((f) => f.component_id)).toEqual(["A", "B"]);
  });
  it("merges technique evidence without assigning other targets' quotes", () => {
    const dedup = deduplicateTtps(v.ttps, ["A", "B"]);
    expect(dedup).toHaveLength(1);
    expect(dedup[0]?.evidence_sentences).toEqual([FIRST, SECOND]);
    expect(dedup[0]?.evidence_by_component?.["B"]).toEqual([SECOND]);
    expect(reverifyEvidence({ ...v, ttps: dedup }, report.content).ttps[0]?.evidence_verified).toBe(true);
  });
  it("counts distinct qualified pairs across reports, ignoring contextual toggles", () => {
    const findings = collectGapFindings([extraction, { ...extraction, id: "e2", report_id: "r2" }], [report, { ...report, id: "r2" }], [], nov, true);
    expect(summarizeGaps(findings)).toMatchObject({ total: 1, newForComponent: 0, newToModel: 1, accepted: 0 });
  });
  it("requires technique and target acceptance and excludes rejected pairs", () => {
    const base = { id: "review", extraction_id: "e", report_id: "r", decision: "accept", corrected_component_id: null, notes: null };
    const reviews = [{ ...base, mapping_type: "ttp", mapping_key: "ATT&CK ICS|T0889" }, { ...base, mapping_type: "direct_component", mapping_key: "A" }];
    expect(summarizeGaps(collectGapFindings([extraction], [report], reviews, nov)).accepted).toBe(1);
    expect(summarizeGaps(collectGapFindings([extraction], [report], [{ ...reviews[0], ...base, mapping_type: "ttp", mapping_key: "ATT&CK ICS|T0889", decision: "reject" }], nov)).total).toBe(0);
  });
  it("normalizes whitespace, quotes and excerpt boundary ellipses, without inventing evidence", () => {
    const text = 'Description: “Admin”\n\tcredentials allow remote access to the device.';
    expect(evidenceVerified(text, '..."Admin" credentials allow remote access to the device.')).toBe(true);
    const range = evidenceRange(text, '"Admin" credentials allow remote access to the device.');
    expect(range && text.slice(range.start, range.end)).toBe('“Admin”\n\tcredentials allow remote access to the device.');
    expect(evidenceVerified(text, "Title: CVE-2014-2940")).toBe(false);
    expect(evidenceVerified(text, "Admin invented access")).toBe(false);
  });
});
describe("Evidence type rule", () => {
  it("counts only observed activity and vulnerabilities as gaps", () => {
    const mk = (t: string) => ({ ...extraction, id: t, validated: { ...v, ttps: v.ttps.map((x) => ({ ...x, evidence_type: t as never })) } });
    const total = (t: string) => summarizeGaps(collectGapFindings([mk(t)], [report], [], nov)).total;
    expect(total("observed_activity")).toBe(1);
    expect(total("vulnerability")).toBe(1);
    expect(total("guidance_or_mitigation")).toBe(0);
    expect(total("hypothetical_threat")).toBe(0);
    expect(collectGapFindings([mk("hypothetical_threat")], [report], [], nov)[0]?.context_only).toBe(true);
  });
});
