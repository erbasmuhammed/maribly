import { describe, expect, it } from "vitest";
import { scenarioDefinition, scenarioState, SCENARIO_KINDS } from "@/lib/scenario";
import { scenarioExperience } from "@/lib/scenarioExperience";
import { createReplayTrail, toX, toZ, updateReplayTrail } from "./replayTrail";

describe("scenario trail buffer reuse", () => {
  it("keeps the same geometry and GPU buffer through a complete replay and seeks", () => {
    const path = createReplayTrail("gnss_spoofing", "direct", "#ffffff");
    const geometry = path.geometry, buffer = geometry.getAttribute("instanceEnd");
    const capacity = buffer.count;
    for (const time of [...Array.from({length: 2700}, (_, i) => i * 840 / 2699), 0, 371, 2, 840, 0]) {
      const s = scenarioState("gnss_spoofing", time, "direct");
      updateReplayTrail(path, s);
      expect(path.geometry).toBe(geometry);
      expect(path.geometry.getAttribute("instanceEnd")).toBe(buffer);
      expect(buffer.count).toBe(capacity);
      expect(geometry.instanceCount).toBeLessThanOrEqual(capacity);
      if (time > 0) {
        const last = geometry.instanceCount - 1;
        expect(buffer.getX(last)).toBeCloseTo(toX(s.own.x), 4);
        expect(buffer.getZ(last)).toBeCloseTo(toZ(s.own.y), 4);
      } else expect(geometry.instanceCount).toBe(0);
    }
    path.geometry.dispose(); path.material.dispose();
  });
  it("restores the completed segment when the current endpoint advances or seeks backwards", () => {
    const path = createReplayTrail("steering_tampering", "escalation", "#ffffff");
    updateReplayTrail(path, scenarioState("steering_tampering", 7.3, "escalation"));
    updateReplayTrail(path, scenarioState("steering_tampering", 20, "escalation"));
    const end = path.geometry.getAttribute("instanceEnd");
    const expected = scenarioState("steering_tampering", 12, "escalation").own;
    expect(end.getX(1)).toBeCloseTo(toX(expected.x), 4);
    expect(end.getZ(1)).toBeCloseTo(toZ(expected.y), 4);
    updateReplayTrail(path, scenarioState("steering_tampering", 2, "escalation"));
    expect(path.geometry.instanceCount).toBe(1);
    path.geometry.dispose(); path.material.dispose();
  });
  it.each(SCENARIO_KINDS)("bounds the trail for every outcome of %s", (kind) => {
    for (const branch of scenarioExperience(kind).escalation ? ["direct", "escalation"] as const : ["direct"] as const) {
      const path = createReplayTrail(kind, branch, "#ffffff");
      for (const time of [0, 0.1, 6, scenarioDefinition(kind).duration - .1, scenarioDefinition(kind).duration]) {
        updateReplayTrail(path, scenarioState(kind, time, branch));
        expect(path.geometry.instanceCount).toBeGreaterThanOrEqual(0);
        expect(path.geometry.instanceCount).toBeLessThanOrEqual(path.geometry.getAttribute("instanceEnd").count);
        expect(path.points.every(Number.isFinite)).toBe(true);
      }
      path.geometry.dispose(); path.material.dispose();
    }
  });
});
