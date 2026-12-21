import { describe, expect, it } from "vitest";
import { SCENARIO_KINDS, scenarioDefinition, scenarioState, scenarioSteps } from "./scenario";
import { scenarioExperience } from "./scenarioExperience";

describe("all 39 reviewed scenario experiences", () => {
  it("has distinct mechanism explanations, rather than renamed copies", () => {
    expect(SCENARIO_KINDS).toHaveLength(39);
    for (const field of ["cue", "boundary", "direct"] as const) expect(new Set(SCENARIO_KINDS.map((k) => scenarioExperience(k)[field])).size).toBe(39);
    expect(new Set(SCENARIO_KINDS.map((k) => scenarioExperience(k).instrument)).size).toBeGreaterThan(15);
  });
  it.each(SCENARIO_KINDS)("%s has scrub-safe direct and additional-failure branches", (kind) => {
    const def = scenarioDefinition(kind), e = scenarioExperience(kind);
    for (const branch of ["direct", "escalation"] as const) {
      const steps = scenarioSteps(kind, (id) => id, def.components, branch);
      expect(steps.map((s) => s.at)).toEqual([...new Set(steps.map((s) => s.at))].sort((a, b) => a - b));
      for (const at of [-100, 0, ...steps.map((s) => s.at), def.duration + 100, NaN]) {
        const s = scenarioState(kind, at, branch);
        expect([s.t, s.own.x, s.own.y, s.other.x, s.other.y, s.range, s.headingError].every(Number.isFinite)).toBe(true);
        expect(s.t).toBeGreaterThanOrEqual(0); expect(s.t).toBeLessThanOrEqual(def.duration);
        expect(scenarioState(kind, at, branch)).toEqual(s);
      }
    }
    const direct = scenarioState(kind, def.duration);
    if (kind !== "gnss_spoofing") expect(direct.impact).toBe(false);
    const end = scenarioState(kind, def.duration, "escalation");
    if (!e.escalation) expect(end).toEqual(direct);
    else {
      const contact = scenarioState(kind, def.duration * 0.9, "escalation");
      expect(end.own).toEqual(contact.own);
      expect(end.other).toEqual(contact.other);
      expect(end.incident).toBe(e.escalation.incident);
      expect(scenarioState(kind, def.duration * 0.899, "escalation").impact).toBe(false);
      if (e.escalation.incident === "collision") { expect(end.range).toBe(0); expect(end.impact).toBe(true); }
      if (e.escalation.incident === "grounding") { expect(end.own.y).toBe(kind === "control_loss" ? 0 : 560); expect(end.impact).toBe(true); }
      if (e.escalation.incident === "near_miss") { expect(end.range).toBe(220); expect(end.impact).toBe(false); }
      if (e.escalation.incident === "stop") { expect(end.drift).toBe(0); expect(end.impact).toBe(false); }
    }
  });
  it("distinguishes a lost fix, a false target, a jammed rudder and lost thrust", () => {
    const end = (kind: typeof SCENARIO_KINDS[number]) => scenarioState(kind, 600);
    expect(end("gnss_jamming").drift).toBe(0);
    expect(end("ais_spoofing").drift).toBeCloseTo(0);
    expect(end("steering_tampering").drift).toBeGreaterThan(400);
    expect(end("propulsion_tampering").own.x).toBeLessThan(end("data_exfiltration").own.x);
    expect(end("ransomware").own.x).toBe(end("data_exfiltration").own.x);
  });
  it("keeps proposed Layer 3 actions separate from an executed physical branch", () => {
    for (const kind of ["route_planner_tampering", "sensor_fusion_tampering", "collision_avoidance_tampering"] as const) {
      expect(scenarioState(kind, 600).drift).toBe(0);
      expect(scenarioState(kind, 600, "escalation").impact).toBe(true);
      expect(scenarioExperience(kind).escalation?.condition).toMatch(/Assume/);
    }
  });
});
