import { describe, expect, it } from "vitest";
import { buildAttackPath, phaseOf } from "./attackPath";
import type { Validated } from "./analysis";

const base: Validated = { ttps: [], cves: [], threat_actors: [], malware: [], affected_technologies: [], direct_components: [] };
const comp = (id: string) => ({ component_id: id, confidence: 0.9, rationale: "", evidence_text: "x", evidence_verified: true, component_known: true });
const ttp = (id: string, tactics: string[], extra: Record<string, unknown> = {}) => ({ framework: "ATT&CK ICS", id, name: id, evidence_text: `${id} quote`, evidence_verified: true, id_valid: true, status: "VALID" as const, official_tactics: tactics, ...extra });

describe("attack path", () => {
  it("orders phases across frameworks", () => {
    expect(phaseOf(["initial-access"]).order).toBeLessThan(phaseOf(["Execution"]).order);
    expect(phaseOf(["Impact"]).key).toBe("impact");
    expect(phaseOf([]).key).toBe("other");
  });

  it("uses only validated, evidenced techniques and keeps their parts and quotes", () => {
    const v: Validated = { ...base, direct_components: [comp("2.1.1"), comp("2.1.2")], ttps: [
      ttp("T0831", ["impair-process-control"], { component_ids: ["2.1.2"], mapping_type: "explicit", evidence_type: "observed_activity" }),
      ttp("T0866", ["initial-access"], { component_ids: ["2.1.1"] }),
      ttp("T9999", ["impact"], { status: "NOT_FOUND" }),
      ttp("T0800", ["impact"], { evidence_verified: false }),
    ] };
    const p = buildAttackPath(v, [{ component_id: "3.1", from_component_id: "2.1.2", path: ["2.1.2", "3.1"], depth: 1 }], { "2.1.1": ["Network Segmentation (ICS, 50%)"] });
    expect(p.stages.map((s) => s.key)).toEqual(["access", "impair"]);
    expect(p.stages[1]!.steps[0]).toMatchObject({ id: "T0831", stated: true, components: ["2.1.2"], quote: "T0831 quote" });
    expect(p.entry).toEqual(["2.1.1"]);
    expect(p.reach).toEqual([{ id: "3.1", via: "2.1.2", depth: 1 }]);
    expect(p.defences).toEqual([{ component: "2.1.1", items: ["Network Segmentation (ICS, 50%)"] }]);
    expect(p.basis).toBe("observed");
    expect(p.stages[0]).toMatchObject({ parts: ["2.1.1"], defences: [{ component: "2.1.1", items: ["Network Segmentation (ICS, 50%)"] }] });
    expect(p.stages[1]).toMatchObject({ parts: ["2.1.2"], defences: [] });
  });

  it("marks guidance-only items as a described, not observed, path", () => {
    const v: Validated = { ...base, direct_components: [comp("1.1")], ttps: [ttp("T0883", ["initial-access"], { evidence_type: "guidance_or_mitigation" })] };
    expect(buildAttackPath(v, []).basis).toBe("described");
  });
});
