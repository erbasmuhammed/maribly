import { describe, expect, it } from "vitest";
import { crosswalkFromRows, parseAtlasDoc, parseAttackStix, parseEmb3dStix, sameNameEquivalences } from "./kbParse";
import { deriveBaseline, frameworkOf, baselineToCsv, parseRetainedRiskInstances } from "./baselineDerive";
import { parseKnownThreats } from "./architecture-parse";

const ap = (id: string, ext: string, name: string, extra: Record<string, unknown> = {}) => ({ type: "attack-pattern", id, name, external_references: [{ source_name: "mitre-attack", external_id: ext }], kill_chain_phases: [{ phase_name: "impact" }], ...extra });

describe("ATT&CK STIX parser", () => {
  const objects = [
    { type: "x-mitre-collection", x_mitre_version: "20.0" },
    ap("attack-pattern--old", "T0856", "Spoof Reporting Message", { revoked: true }),
    ap("attack-pattern--new", "T1693", "Spoof Reporting Message"),
    ap("attack-pattern--dep", "T0999", "Old Technique", { x_mitre_deprecated: true }),
    { type: "relationship", relationship_type: "revoked-by", source_ref: "attack-pattern--old", target_ref: "attack-pattern--new" },
    { type: "malware", id: "malware--x" },
  ];
  const parsed = parseAttackStix("ATT&CK ICS", objects);

  it("reads the collection version, techniques and tactics", () => {
    expect(parsed.version).toBe("20.0");
    expect(parsed.rows.map((r) => r.technique_id).sort()).toEqual(["T0856", "T0999", "T1693"]);
    expect(parsed.rows.find((r) => r.technique_id === "T1693")).toMatchObject({ name: "Spoof Reporting Message", tactics: ["impact"], deprecated: false, kb_version: "20.0" });
  });

  it("builds the revoked-by crosswalk and keeps deprecated ids without a replacement", () => {
    expect(parsed.crosswalk).toEqual([
      { framework: "ATT&CK ICS", old_id: "T0856", new_id: "T1693", relation: "revoked-by", old_name: "Spoof Reporting Message", new_name: "Spoof Reporting Message" },
      { framework: "ATT&CK ICS", old_id: "T0999", new_id: "", relation: "deprecated", old_name: "Old Technique", new_name: "" },
    ]);
    expect(crosswalkFromRows(parsed.rows)).toEqual(parsed.crosswalk);
  });

  it("prefers the active object when one id appears revoked and active", () => {
    const p = parseAttackStix("ATT&CK Enterprise", [ap("a", "T1000", "X", { revoked: true }), ap("b", "T1000", "X")]);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]!.deprecated).toBe(false);
  });
});

describe("ATLAS and EMB3D parsers", () => {
  it("maps ATLAS tactics from relationships when a technique lists none", () => {
    const p = parseAtlasDoc({ collection: { version: "2026.09" }, tactics: { "AML.TA0004": { name: "Initial Access" } }, techniques: { "AML.T0010": { name: "AI Supply Chain Compromise" }, "AML.T0010.003": { name: "Model", tactics: ["AML.TA0004"] } }, relationships: { r: { l: [{ source: "AML.T0010", target: "AML.TA0004" }] } } });
    expect(p.version).toBe("2026.09");
    expect(p.rows).toEqual(expect.arrayContaining([expect.objectContaining({ technique_id: "AML.T0010", tactics: ["Initial Access"], is_subtechnique: false }), expect.objectContaining({ technique_id: "AML.T0010.003", tactics: ["Initial Access"], is_subtechnique: true })]));
  });

  it("reads EMB3D threats and takes the release from the caller", () => {
    const p = parseEmb3dStix({ objects: [{ type: "vulnerability", x_mitre_emb3d_threat_id: "TID-327", name: "Example Device Threat Name", x_mitre_emb3d_threat_category: "Software" }, { type: "identity" }] }, "2.0.1");
    expect(p.rows).toEqual([expect.objectContaining({ framework: "EMB3D", technique_id: "TID-327", tactics: ["Software"], kb_version: "2.0.1", deprecated: false })]);
  });

  it("derives same-name Enterprise to ICS equivalences from active techniques only", () => {
    const kb = [
      { framework: "ATT&CK Enterprise", technique_id: "T1190", name: "Exploit Public-Facing Application", deprecated: false },
      { framework: "ATT&CK ICS", technique_id: "T0819", name: "Exploit Public-Facing Application", deprecated: false },
      { framework: "ATT&CK ICS", technique_id: "T0000", name: "Exploit Public-Facing Application", deprecated: true },
    ];
    expect(sameNameEquivalences(kb)).toEqual([{ enterprise_id: "T1190", ics_id: "T0819", relation: "same name", source: "auto" }]);
  });
});

describe("baseline derivation rules", () => {
  const csv = [
    "record_id,component_name,threat_or_vulnerability_id,source_type,consequence,residual_risk",
    "1,AIS Interface,T0814,ATT&CK,Inhibit Response Function,4.7",
    "2,AIS Interface,T0814,ATT&CK,Impair Process Control,5.1",
    "3,AIS Interface,TID-327,EMB3D,Software,2",
    "4,ML Module,AML.T0015,ATLAS,Evasion,1.25",
  ].join("\n");
  const ids = new Map([["AIS Interface", "1.3.2"], ["ML Module", "2.2"]]);

  it("groups instances per component and identifier, counting records and keeping the highest residual risk", () => {
    const rows = deriveBaseline(parseRetainedRiskInstances(csv), ids);
    expect(rows).toEqual([
      { component_id: "1.3.2", threat_id: "T0814", framework: "ATT&CK ICS", consequence: "Impair Process Control; Inhibit Response Function", max_residual_risk: 5.1, records: 2 },
      { component_id: "1.3.2", threat_id: "TID-327", framework: "EMB3D", consequence: "Software", max_residual_risk: 2, records: 1 },
      { component_id: "2.2", threat_id: "AML.T0015", framework: "ATLAS", consequence: "Evasion", max_residual_risk: 1.25, records: 1 },
    ]);
    expect(parseKnownThreats(baselineToCsv(rows))).toEqual(rows);
  });

  it("refuses ambiguous input instead of guessing", () => {
    expect(() => frameworkOf("ATT&CK", "T1190")).toThrow(/not an ATT&CK for ICS id/);
    expect(() => frameworkOf("CAPEC", "CAPEC-1")).toThrow(/Unknown source_type/);
    expect(() => deriveBaseline(parseRetainedRiskInstances(csv), new Map())).toThrow(/not in the architecture/);
  });
});
