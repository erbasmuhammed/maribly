import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { modelTarget } from "./threatModel";

const f = (framework: string, id: string, extra: object = {}) => ({ component_id: "1.3.4", report: { id: "r", title: "t" }, ttp: { framework, id, ...extra } });
describe("where a confirmed gap goes in the threat model", () => {
  it("keeps ICS and other modelled frameworks as they are", () => {
    expect(modelTarget(f("ATT&CK ICS", "T0814"))).toEqual({ framework: "ATT&CK ICS", threat_id: "T0814" });
    expect(modelTarget(f("ATLAS", "AML.T0043"))).toEqual({ framework: "ATLAS", threat_id: "AML.T0043" });
  });
  it("adds an Enterprise technique only as an established ICS equivalent, never as the model's proposal", () => {
    expect(modelTarget(f("ATT&CK Enterprise", "T1499", { ics_equivalent_id: "T0814" }))).toBeNull();
    expect(modelTarget({ ...f("ATT&CK Enterprise", "T1499", { ics_equivalent_id: "T0814" }), equivalent_ids: ["T0815"] })).toEqual({ framework: "ATT&CK ICS", threat_id: "T0815" });
    expect(modelTarget({ ...f("ATT&CK Enterprise", "T1566"), equivalent_ids: ["T0865"] })).toEqual({ framework: "ATT&CK ICS", threat_id: "T0865" });
    expect(modelTarget(f("ATT&CK Enterprise", "T1110"))).toBeNull();
  });
});
