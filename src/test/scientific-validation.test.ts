// Regression tests for the Phase 2 methodological corrections (docs/scientific-validation.md).
import { describe, expect, it } from "vitest";
import {
  buildNoveltyIndex, cveEvidenceCheck, cveVerdict, evidenceCheck, EVIDENCE_RULES, makeResolver, nameHash, noveltyFindings, techniqueQualifies, componentQualifies,
  threatComponents, validate, validateTtp, worstEvidence, type KbEntry, type Validated,
} from "@/lib/analysis";
import { collectGapFindings, gapStatus, summarizeGaps } from "@/lib/gapSummary";
import { interpretNvdResponse } from "@/lib/cve.server";
import { sha256Hex } from "@/lib/sha256";

const kbRows: KbEntry[] = [
  { framework: "ATT&CK ICS", technique_id: "T0846", name: "Remote System Discovery", tactics: ["discovery"], deprecated: false },
  { framework: "ATT&CK ICS", technique_id: "T0856", name: "Spoof Reporting Message", tactics: [], deprecated: true, replaced_by: "T1693" },
  { framework: "ATT&CK Enterprise", technique_id: "T1078", name: "Valid Accounts", tactics: [], deprecated: false },
  { framework: "ATT&CK Enterprise", technique_id: "T1078.001", name: "Default Accounts", tactics: [], deprecated: false },
  { framework: "ATLAS", technique_id: "AML.T0010", name: "AI Supply Chain Compromise", tactics: [], deprecated: false },
  { framework: "ATLAS", technique_id: "AML.T0010.003", name: "Model", tactics: [], deprecated: false },
  // EMB3D as in the public replay package: no name, only the hash of the normalised name (invented names in these tests).
  { framework: "EMB3D", technique_id: "TID-327", name: "", tactics: [], deprecated: false, name_sha256: nameHash("Example Device Threat Name") },
  { framework: "EMB3D", technique_id: "TID-328", name: "", tactics: [], deprecated: false },
];
const kb = new Map(kbRows.map((k) => [`${k.framework}|${k.technique_id}`, k]));
const check = (framework: string, id: string, name: string) => validateTtp({ framework, id, name, evidence_text: "" }, kb);

describe("A. technique-name validation", () => {
  it("accepts the official name, ignoring case, punctuation and spacing", () => {
    expect(check("ATT&CK ICS", "T0846", "Remote System Discovery")).toMatchObject({ status: "VALID", id_valid: true, name_check: "exact" });
    expect(check("ATT&CK ICS", "T0846", "  remote-system  DISCOVERY ")).toMatchObject({ status: "VALID", name_check: "exact" });
  });
  it("accepts a sub-technique written with its parent name", () => {
    expect(check("ATT&CK Enterprise", "T1078.001", "Valid Accounts: Default Accounts")).toMatchObject({ status: "VALID", name_check: "parent_qualified" });
    expect(check("ATT&CK Enterprise", "T1078.001", "Default Accounts")).toMatchObject({ status: "VALID", name_check: "exact" });
    expect(check("ATLAS", "AML.T0010.003", "AI Supply Chain Compromise: Model")).toMatchObject({ status: "VALID", name_check: "parent_qualified" });
  });
  it("rejects partial, generic or extended names that the old suffix rule accepted", () => {
    expect(check("ATT&CK ICS", "T0846", "Discovery").status).toBe("NAME_MISMATCH");
    expect(check("ATT&CK ICS", "T0846", "System Discovery").status).toBe("NAME_MISMATCH");
    expect(check("ATT&CK ICS", "T0846", "Advanced Remote System Discovery").status).toBe("NAME_MISMATCH");
    expect(check("ATLAS", "AML.T0010.003", "Model").status).toBe("VALID");
    expect(check("ATLAS", "AML.T0010.003", "Supply Chain Compromise: Model").status).toBe("NAME_MISMATCH");
    expect(check("ATT&CK Enterprise", "T1078", "Valid Accounts: Default Accounts").status).toBe("NAME_MISMATCH");
  });
  it("rejects empty and whitespace-only names", () => {
    for (const name of ["", "   ", "—", "::"]) expect(check("ATT&CK ICS", "T0846", name)).toMatchObject({ status: "NAME_MISSING", id_valid: false });
  });
  it("keeps format, existence and deprecation checks", () => {
    expect(check("ATT&CK ICS", "T08460", "x").status).toBe("BAD_FORMAT");
    expect(check("ATLAS", "T1078", "Valid Accounts").status).toBe("BAD_FORMAT");
    expect(check("ATT&CK ICS", "T0999", "Anything").status).toBe("NOT_FOUND");
    expect(check("ATT&CK ICS", "T0856", "Spoof Reporting Message")).toMatchObject({ status: "DEPRECATED", replaced_by: "T1693" });
  });
  it("verifies EMB3D names through a hash when names cannot be redistributed, and never guesses without one", () => {
    expect(check("EMB3D", "TID-327", "Example Device Threat Name")).toMatchObject({ status: "VALID", name_check: "hash", official_name: null });
    expect(check("EMB3D", "TID-327", "example-device THREAT name")).toMatchObject({ status: "VALID", name_check: "hash" });
    expect(check("EMB3D", "TID-327", "Threat Name").status).toBe("NAME_MISMATCH");
    expect(check("EMB3D", "TID-328", "Another Example Name")).toMatchObject({ status: "NAME_UNVERIFIED", id_valid: false, name_check: "unavailable" });
    expect(nameHash("Example Device Threat Name")).toBe(sha256Hex("example device threat name"));
  });
  it("never treats missing or unverified validation as verified", () => {
    expect(techniqueQualifies({ status: "VALID", id_valid: true, evidence_verified: true })).toBe(true);
    expect(techniqueQualifies({ id_valid: true, evidence_verified: true })).toBe(false);
    expect(techniqueQualifies({ status: "VALID", evidence_verified: true })).toBe(false);
    expect(techniqueQualifies({ status: "NAME_UNVERIFIED", id_valid: false, evidence_verified: true })).toBe(false);
    expect(componentQualifies({ evidence_verified: true })).toBe(false);
    expect(componentQualifies({ component_known: true, evidence_verified: undefined as unknown as boolean })).toBe(false);
  });
});

const SOURCE = "On 3 May the operators observed GPS spoofing near the port. The AIS receiver showed false targets for two hours. GPS.";
describe("B. evidence verification", () => {
  it("distinguishes empty, absent, trivial and sufficient quotes", () => {
    expect(evidenceCheck(SOURCE, "")).toBe("EMPTY");
    expect(evidenceCheck(SOURCE, "   ")).toBe("EMPTY");
    expect(evidenceCheck(SOURCE, "The radar was jammed for hours")).toBe("NOT_FOUND");
    expect(evidenceCheck(SOURCE, "GPS")).toBe("TOO_SHORT");
    expect(evidenceCheck(SOURCE, "observed GPS spoofing near")).toBe("TOO_SHORT"); // 4 words
    expect(evidenceCheck(SOURCE, "the operators observed GPS spoofing near the port")).toBe("VERIFIED");
    expect(evidenceCheck(SOURCE, "The AIS receiver showed false targets for two hours.")).toBe("VERIFIED");
  });
  it("applies both the word and the character minimum", () => {
    expect(EVIDENCE_RULES).toEqual({ minWords: 5, minChars: 20 });
    const text = "a b c d e f g h i j k l m n o p";
    expect(evidenceCheck(text, "a b c d e")).toBe("TOO_SHORT"); // 5 words, 9 characters
    expect(evidenceCheck(`${text} longer words appear here`, "longer words appear")).toBe("TOO_SHORT"); // 3 words
    expect(evidenceCheck("x yy zzz wwww vvvvv uuuuuu", "x yy zzz wwww vvvvv uuuuuu")).toBe("VERIFIED"); // 6 words, 26 characters
  });
  it("reports the worst status across a technique's quotes", () => {
    expect(worstEvidence(["VERIFIED", "TOO_SHORT"])).toBe("TOO_SHORT");
    expect(worstEvidence(["VERIFIED", "NOT_FOUND", "TOO_SHORT"])).toBe("NOT_FOUND");
    expect(worstEvidence(["VERIFIED"])).toBe("VERIFIED");
    expect(worstEvidence([])).toBe("EMPTY");
  });
  it("keeps a technique with a trivial quote out of gaps and security highlights", () => {
    const raw = {
      ttps: [{ framework: "ATT&CK ICS", id: "T0846", name: "Remote System Discovery", evidence_text: "GPS", evidence_type: "observed_activity" as const, component_ids: ["1.3.4"] }],
      direct_components: [{ component_id: "1.3.4", confidence: 0.9, rationale: "", evidence_text: "the operators observed GPS spoofing near the port", evidence_type: "observed_activity" as const }],
      cves: [], threat_actors: [], malware: [], affected_technologies: [],
    };
    const v = validate(raw, SOURCE, new Set(["1.3.4"]), kb, new Map());
    expect(v.ttps[0]).toMatchObject({ status: "VALID", evidence_status: "TOO_SHORT", evidence_verified: false });
    expect(v.direct_components[0]).toMatchObject({ evidence_status: "VERIFIED", evidence_verified: true });
    expect(threatComponents(v).size).toBe(0);
    const resolve = makeResolver([], new Set(kb.keys()));
    expect(noveltyFindings(v, [], buildNoveltyIndex([], resolve).idx, resolve)).toEqual([]);
  });
});

describe("C. Enterprise-to-ICS equivalence", () => {
  const resolve = makeResolver([], new Set(["ATT&CK ICS|T0866", "ATT&CK ICS|T0819", "ATT&CK Enterprise|T1190"]));
  const { idx } = buildNoveltyIndex([{ component_id: "2.6", threat_id: "T0866", framework: "ATT&CK ICS", consequence: "", max_residual_risk: 3, records: 1 }], resolve);
  const v = (ics_equivalent_id: string | null): Validated => ({
    ttps: [{ framework: "ATT&CK Enterprise", id: "T1190", name: "Exploit Public-Facing Application", evidence_text: "e", component_ids: ["2.6"], ics_equivalent_id, status: "VALID", id_valid: true, evidence_verified: true }],
    direct_components: [{ component_id: "2.6", confidence: 0.9, rationale: "", evidence_text: "e", component_known: true, evidence_verified: true }],
    cves: [], threat_actors: [], malware: [], affected_technologies: [],
  });
  const curated = { enterprise_id: "T1190", ics_id: "T0866", relation: "related", source: "curated", notes: "" };
  const auto = { enterprise_id: "T1190", ics_id: "T0866", relation: "same name", source: "auto", notes: "" };

  it("does not treat a model-proposed equivalent as coverage, but keeps it for review", () => {
    const [f] = noveltyFindings(v("T0866"), [], idx, resolve, []);
    expect(f).toMatchObject({ novelty: "NEW_TO_MODEL", proposed_equivalent: "T0866", proposed_covered_by: "T0866" });
    expect(f?.covered_by).toBeUndefined();
  });
  it("establishes coverage only through curated or same-name equivalences, and records which", () => {
    expect(noveltyFindings(v(null), [], idx, resolve, [curated])[0]).toMatchObject({ novelty: "COVERED_BY_EQUIVALENT", covered_by: "T0866", covered_via: "curated" });
    expect(noveltyFindings(v(null), [], idx, resolve, [auto])[0]).toMatchObject({ novelty: "COVERED_BY_EQUIVALENT", covered_via: "auto" });
    expect(noveltyFindings(v(null), [], idx, resolve, [curated, auto])[0]).toMatchObject({ covered_via: "auto+curated" });
  });
  it("keeps a differing proposal next to an established equivalence without letting it decide", () => {
    const { idx: i2 } = buildNoveltyIndex([{ component_id: "2.6", threat_id: "T0819", framework: "ATT&CK ICS", consequence: "", max_residual_risk: 3, records: 1 }], resolve);
    const [f] = noveltyFindings(v("T0819"), [], i2, resolve, [curated]);
    // The curated equivalent (T0866) is not in this baseline, so the technique is new; the proposal would match T0819.
    expect(f).toMatchObject({ novelty: "NEW_TO_MODEL", proposed_equivalent: "T0819", proposed_covered_by: "T0819" });
    const [g] = noveltyFindings(v("T0866"), [], idx, resolve, [curated]);
    expect(g).toMatchObject({ novelty: "COVERED_BY_EQUIVALENT", proposed_equivalent: "T0866", proposed_covered_by: null });
  });
});

describe("D. CVE verification", () => {
  it("maps statuses to VALID, INVALID and UNCHECKED", () => {
    expect(cveVerdict("VALID")).toBe("VALID");
    expect(cveVerdict("NOT_FOUND")).toBe("INVALID");
    expect(cveVerdict("BAD_FORMAT")).toBe("INVALID");
    expect(cveVerdict("UNCHECKED")).toBe("UNCHECKED");
    expect(cveVerdict(undefined)).toBe("UNCHECKED");
  });
  it("reads NVD answers without turning failures into validity", () => {
    expect(interpretNvdResponse(200, { totalResults: 1, vulnerabilities: [{ cve: { id: "CVE-2026-1", descriptions: [{ lang: "en", value: "d" }] } }] })).toMatchObject({ status: "VALID", description: "d" });
    expect(interpretNvdResponse(200, { totalResults: 0, vulnerabilities: [] })).toEqual({ status: "NOT_FOUND" });
    expect(interpretNvdResponse(404, null)).toEqual({ status: "NOT_FOUND" });
    for (const s of [403, 429, 500, 503]) expect(interpretNvdResponse(s, null)).toEqual({ status: "UNCHECKED" });
    expect(interpretNvdResponse(200, null)).toEqual({ status: "UNCHECKED" });
    expect(interpretNvdResponse(200, { vulnerabilities: [] })).toEqual({ status: "UNCHECKED" });
  });
  it("lets only an NVD-confirmed CVE support a vulnerability component", () => {
    const dc = [{ component_id: "1.1.3", confidence: 0.9, rationale: "", evidence_text: "e", evidence_type: "vulnerability" as const, component_known: true, evidence_verified: true }];
    const cve = (status: "VALID" | "UNCHECKED" | "NOT_FOUND" | "BAD_FORMAT") => ({ ttps: [], direct_components: dc, cves: [{ id: "CVE-2026-1", evidence_text: "e", status, evidence_verified: true }] });
    expect([...threatComponents(cve("VALID"))]).toEqual(["1.1.3"]);
    for (const s of ["UNCHECKED", "NOT_FOUND", "BAD_FORMAT"] as const) expect(threatComponents(cve(s)).size).toBe(0);
  });
  it("accepts a quote that is just the CVE identifier, but not a different short fragment", () => {
    const text = "Fixed in 2.1. CVE-2026-92817 affects the web interface.";
    expect(cveEvidenceCheck(text, "CVE-2026-92817", "CVE-2026-92817")).toBe("VERIFIED");
    expect(cveEvidenceCheck(text, "web interface", "CVE-2026-92817")).toBe("TOO_SHORT");
    expect(cveEvidenceCheck(text, "CVE-2026-99999", "CVE-2026-99999")).toBe("NOT_FOUND");
    expect(evidenceCheck(text, "CVE-2026-92817")).toBe("TOO_SHORT"); // the exception applies to CVEs only
  });
  it("records the verdict and leaves an unanswered lookup UNCHECKED", () => {
    const raw = { ttps: [], direct_components: [], threat_actors: [], malware: [], affected_technologies: [], cves: [{ id: "cve-2026-1234", evidence_text: "x" }, { id: "CVE-26-1", evidence_text: "x" }] };
    const v = validate(raw, "x", new Set(), kb, new Map());
    expect(v.cves.map((c) => [c.id, c.status, c.verdict, c.id_valid])).toEqual([["CVE-2026-1234", "UNCHECKED", "UNCHECKED", false], ["CVE-26-1", "BAD_FORMAT", "INVALID", false]]);
  });
});

describe("E. candidate versus confirmed gaps", () => {
  const resolve = makeResolver([], new Set(["ATT&CK ICS|T0846"]));
  const nov = { ...buildNoveltyIndex([], resolve), resolve, equiv: [] };
  const Q = "the operators observed GPS spoofing near the port";
  const validated = (patch: object = {}): Validated => ({
    ttps: [{ framework: "ATT&CK ICS", id: "T0846", name: "Remote System Discovery", evidence_text: Q, component_ids: ["1.3.4"], status: "VALID", id_valid: true, evidence_verified: true, evidence_type: "observed_activity", ...patch }],
    direct_components: [{ component_id: "1.3.4", confidence: 0.9, rationale: "", evidence_text: Q, component_known: true, evidence_verified: true }],
    cves: [], threat_actors: [], malware: [], affected_technologies: [],
  });
  const report = { id: "r", title: "t", source: "s", url: null, published_date: null, content: SOURCE, created_at: "" };
  const run = (v: Validated, decisions: string[] = []) => collectGapFindings([{ id: "e", report_id: "r", model: "m", created_at: "", validated: v, propagation: [] }], [report], decisions.flatMap((decision) => [
    { id: "1", extraction_id: "e", report_id: "r", mapping_type: "ttp", mapping_key: "ATT&CK ICS|T0846", decision, corrected_component_id: null, notes: null },
    { id: "2", extraction_id: "e", report_id: "r", mapping_type: "direct_component", mapping_key: "1.3.4", decision, corrected_component_id: null, notes: null },
  ]), nov);

  it("is a candidate until an analyst accepts both technique and component", () => {
    expect(run(validated()).map(gapStatus)).toEqual(["candidate"]);
    expect(run(validated(), ["accept"]).map(gapStatus)).toEqual(["confirmed"]);
    expect(run(validated(), ["reject"]).map(gapStatus)).toEqual(["dismissed"]);
    expect(summarizeGaps(run(validated(), ["accept"]))).toMatchObject({ total: 1, accepted: 1 });
  });
  it("cannot be confirmed when the technique or its evidence failed validation", () => {
    expect(run(validated({ evidence_verified: false, evidence_status: "TOO_SHORT" }), ["accept"])).toEqual([]);
    expect(run(validated({ status: "NAME_UNVERIFIED", id_valid: false }), ["accept"])).toEqual([]);
    expect(gapStatus({ ...run(validated(), ["accept"])[0]!, ttp: { ...run(validated())[0]!.ttp, evidence_verified: false } })).toBe("not_counted");
  });
});
