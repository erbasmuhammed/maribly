import { describe, expect, it } from "vitest";
import { articleUrgency, roleOf, shipImpact, shipUrgency } from "./shipImpact";
import type { Component, Validated } from "./analysis";

type ET = "observed_activity" | "vulnerability" | "guidance_or_mitigation" | "hypothetical_threat";
const dc = (id: string, evidence_type: ET) => ({ component_id: id, confidence: 0.9, rationale: "", evidence_text: "x", evidence_type, component_known: true, evidence_verified: true });
const ttp = (evidence_type: ET, ids: string[]) => ({ framework: "ATT&CK ICS", id: "T0830", name: "Adversary-in-the-Middle", evidence_text: "x", evidence_type, component_ids: ids, id_valid: true, evidence_verified: true, status: "VALID" as const, mapping_type: "explicit" as const });
const v = (over: Partial<Validated>): Pick<Validated, "ttps" | "cves" | "direct_components"> => ({ ttps: [], cves: [], direct_components: [], ...over });
const comp = (id: string, name: string, description: string, baseline_mitigations: string[] = []): Component => ({ id, name, layer: "1", description, keywords: [], upstream: [], downstream: [], baseline_risk_ids: [], baseline_mitigations });

describe("ship urgency", () => {
  const onGnss = v({ direct_components: [dc("1.3.4", "observed_activity")], ttps: [ttp("observed_activity", ["1.3.4"])] });
  it("requires a supported maritime link for an immediate ship alert", () => {
    const item = { title: "Ships report GNSS spoofing", triage_criterion: "maritime" };
    expect(articleUrgency(item, "observed_attack", onGnss).level).toBe("act");
    expect(articleUrgency({ ...item, title: "Malware in diagnostic software" }, "observed_attack", onGnss).level).toBe("watch");
    expect(articleUrgency({ ...item, triage_criterion: "technology" }, "observed_attack", onGnss).level).toBe("watch");
    expect(articleUrgency(item, "observed_attack", { ...onGnss, ttps: [ttp("observed_activity", [])] }).level).toBe("watch");
  });
  it("asks to look now for known exploited flaws and attacks that happened on a linked ship part", () => {
    const flawOnGnss = v({ direct_components: [dc("1.3.4", "vulnerability")], ttps: [ttp("vulnerability", ["1.3.4"])] });
    expect(shipUrgency("vulnerability", flawOnGnss, ["CVE-2026-1"])).toEqual({ level: "act", reasons: ["Listed as known exploited (CISA KEV)", "On a linked ship part"] });
    expect(shipUrgency("observed_attack", onGnss)).toEqual({ level: "act", reasons: ["An attack that happened, on a linked ship part"] });
  });
  it("keeps an eye on flaws on a ship part and on attacks without a linked part", () => {
    const flaw = v({ direct_components: [dc("2.6", "vulnerability")], ttps: [ttp("vulnerability", ["2.6"])] });
    expect(shipUrgency("vulnerability", flaw).level).toBe("watch");
    expect(shipUrgency("observed_attack", v({})).level).toBe("watch");
    // A known exploited flaw in office software, with no ship part linked, is not "look now" for a ship.
    expect(shipUrgency("vulnerability", v({}), ["CVE-2026-1"])).toEqual({ level: "watch", reasons: ["Listed as known exploited (CISA KEV)", "No ship part linked by security evidence"] });
  });
  it("leaves research, guidance and unlinked news in the background", () => {
    expect(shipUrgency("hypothetical", onGnss).level).toBe("background");
    expect(shipUrgency("guidance", onGnss).level).toBe("background");
    expect(shipUrgency("vulnerability", v({})).level).toBe("background");
  });
});

describe("what it means for a ship", () => {
  const comps = [comp("1.3.4", "GNSS / GPS Receiver", "Receives satellite signals and computes the ship's position. Feeds navigation.", ["Monitor receiver integrity."])];
  it("names the affected system, the template's what-if and its checks for a GNSS spoofing item", () => {
    const val = v({ direct_components: [dc("1.3.4", "observed_activity")], ttps: [ttp("observed_activity", ["1.3.4"])] });
    const r = shipImpact({ title: "GPS spoofing hits ships in the Baltic", summary: "Vessels reported spoofed GPS positions." }, "observed_attack", val, comps);
    expect(r.systems).toEqual([{ id: "1.3.4", name: "GNSS / GPS Receiver", role: "Receives satellite signals and computes the ship's position.", evidence: true }]);
    expect(r.scenario).toBe("gnss_spoofing");
    expect(r.whatIf).toMatch(/^What if this GNSS spoofing reached an autonomous ship/);
    expect(r.checks).toHaveLength(3);
  });
  it("falls back to the component's baseline controls when no scenario fits, and invents nothing without a mapping", () => {
    // A part that is only mentioned (no security evidence) gets no scenario; its baseline controls are the checks.
    const val = v({ direct_components: [dc("1.3.4", "vulnerability")] });
    const r = shipImpact({ title: "New receiver model announced", summary: "" }, "general", val, comps);
    expect(r.systems[0]).toMatchObject({ id: "1.3.4", evidence: false });
    expect(r.scenario).toBeNull();
    expect(r.checks).toEqual(["Monitor receiver integrity."]);
    const none = shipImpact({ title: "Shipping rates rise" }, "general", null, comps);
    expect(none).toMatchObject({ systems: [], scenario: null, whatIf: null, checks: [] });
  });
  it("keeps only the first sentence of a long description", () => {
    expect(roleOf("Does one thing. Then another.")).toBe("Does one thing.");
    expect(roleOf("x".repeat(200)).length).toBe(150);
  });
});

describe("shore incidents", () => {
  it("watches an incident at a maritime organisation on shore, but never asks to look now without a ship part", () => {
    expect(shipUrgency("observed_attack", { ttps: [], cves: [], direct_components: [] }, [], true)).toEqual({ level: "watch", reasons: ["An incident at a maritime organisation on shore"] });
    expect(shipUrgency("general", { ttps: [], cves: [], direct_components: [] }, [], true).level).toBe("background");
  });
});
