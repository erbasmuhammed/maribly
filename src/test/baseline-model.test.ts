import { describe, expect, it } from "vitest";
import { ARCH_TEMPLATE, parseArchitecture, parseKnownThreats } from "@/lib/architecture";
import { buildNoveltyIndex, makeResolver, noveltyFindings, type Validated } from "@/lib/analysis";

describe("Baseline model", () => {
  it("round-trips neutral architecture fields without losing class or risk counts", () => {
    const model = structuredClone(ARCH_TEMPLATE);
    const component = model.components[0];
    if (!component) throw new Error("Template needs a component");
    component.baseline_risk_record_count = 42;
    const restored = parseArchitecture(JSON.stringify(model));
    expect(restored.components[0]?.component_class).toEqual({ primary: "ICS", secondary: "Embedded" });
    expect(restored.components[0]?.baseline_risk_record_count).toBe(42);
    expect(Object.keys(restored.components[0] ?? {})).toContain("component_class");
    expect(Object.keys(restored.components[0] ?? {})).toContain("baseline_risk_record_count");
  });

  it("preserves baseline CSV import fields", () => {
    const rows = parseKnownThreats('component_id,threat_id,framework,consequence,max_residual_risk,records\n1.1.3,T0866,ATT&CK ICS,"Loss, remote",7.5,4');
    expect(rows).toEqual([{ component_id: "1.1.3", threat_id: "T0866", framework: "ATT&CK ICS", consequence: "Loss, remote", max_residual_risk: 7.5, records: 4 }]);
  });

  it("keeps equivalent coverage and all novelty labels unchanged", () => {
    const resolve = makeResolver([], new Set(["ATT&CK ICS|T0866", "ATT&CK ICS|T0819", "ATT&CK ICS|T0829", "ATT&CK Enterprise|T1190"]));
    const { idx } = buildNoveltyIndex([{ component_id: "1.1.3", threat_id: "T0866", framework: "ATT&CK ICS", consequence: "Loss of service", max_residual_risk: 7, records: 1 }], resolve);
    const validated: Validated = {
      ttps: [
        { framework: "ATT&CK Enterprise", id: "T1190", name: "Exploit Public-Facing Application", component_ids: ["1.1.3"], status: "VALID", id_valid: true, evidence_text: "exploit", evidence_verified: true },
        { framework: "ATT&CK ICS", id: "T0866", name: "Exploitation of Remote Services", status: "VALID", id_valid: true, evidence_text: "exploit", evidence_verified: true },
        { framework: "ATT&CK ICS", id: "T0829", name: "Loss of View", status: "VALID", id_valid: true, evidence_text: "loss", evidence_verified: true },
      ],
      direct_components: [{ component_id: "1.1.3", confidence: 1, rationale: "target", evidence_text: "exploit", evidence_verified: true, component_known: true }],
      cves: [], threat_actors: [], malware: [], affected_technologies: [],
    };
    const findings = noveltyFindings(validated, [{ component_id: "1.1.1", from_component_id: "1.1.3", path: ["1.1.3", "1.1.1"], depth: 1 }], idx, resolve, [{ enterprise_id: "T1190", ics_id: "T0866", relation: "related", source: "curated", notes: "" }]);
    expect(findings.find((f) => f.ttp.id === "T1190" && f.component_id === "1.1.3")?.covered_by).toBe("T0866");
    expect(new Set(findings.map((f) => f.novelty))).toEqual(new Set(["COVERED_BY_EQUIVALENT", "ALREADY_MODELLED", "NEW_TO_MODEL"]));
    expect(findings.every((f) => f.component_id === "1.1.3" && f.kind === "direct")).toBe(true);
  });
});