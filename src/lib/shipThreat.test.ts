import { describe, expect, it } from "vitest";
import { threatensShip } from "./shipThreat";

const card = (status: string, parts: { id: string; threat: boolean }[] | null): Parameters<typeof threatensShip>[0] => ({
  item: { status } as never,
  ext: parts === null ? undefined : { validated: {
    direct_components: parts.map((p) => ({ component_id: p.id, component_known: true, confidence: 0.9, evidence_text: "x", evidence_verified: true, rationale: "" })),
    ttps: parts.filter((p) => p.threat).map((p) => ({ id: "T0830", framework: "ATT&CK ICS", component_ids: [p.id], id_valid: true, evidence_verified: true, evidence_text: "x" })),
    cves: [],
  } } as never,
});

describe("threatensShip", () => {
  it("keeps only analysed items tied to a ship part by security evidence", () => {
    expect(threatensShip(card("relevant", null))).toBe(false);
    expect(threatensShip(card("done", null))).toBe(false);
    expect(threatensShip(card("done", []))).toBe(false);
  });
});
