import { describe, expect, it } from "vitest";
import { GNSS_SCENARIO, gnssState, gnssSteps, pickScenario, pickScenarios, SCENARIO_KINDS, scenarioDefinition, scenarioSteps, scenarioState, scenarioArticleInput, type ScenarioKind } from "./scenario";
import { alignScenario } from "./scenario.functions";

const none = { evidence: [], mentioned: [] };

describe("scenario selection (fixed rules)", () => {
  it("picks GNSS spoofing when spoofing is said about satellite navigation", () => {
    expect(pickScenario({ ...none, text: "Ships in the Baltic reported GPS spoofing near Kaliningrad." })?.kind).toBe("gnss_spoofing");
    expect(pickScenario({ ...none, text: "Spoofing of GNSS signals moved vessels inland." })?.kind).toBe("gnss_spoofing");
    const p = pickScenario({ evidence: ["1.3.4"], mentioned: [], text: "Fake GPS signals were broadcast." });
    expect(p?.reasons.join(" ")).toContain("1.3.4");
  });

  it("keeps unrelated spoofing out of GNSS and chooses the appropriate family", () => {
    expect(pickScenario({ ...none, text: "Attackers used e-mail spoofing against a shipping company." })).toBeNull();
    expect(pickScenario({ ...none, text: "AIS spoofing created ghost ships off the coast. Separately, GPS outages were seen." })?.kind).toBe("ais_spoofing");
    expect(pickScenario({ evidence: ["1.3.4"], mentioned: [], text: "GNSS jamming affected aircraft and ships." })?.kind).toBe("gnss_jamming");
  });
});

const familyCases: [ScenarioKind, string, string][] = [
  ["gnss_spoofing", "GPS spoofing changes position.", "1.3.4"],
  ["gnss_jamming", "GNSS jamming blocks navigation signals.", "1.3.4"],
  ["ais_spoofing", "AIS replay creates ghost ships.", "1.3.2"],
  ["ais_disruption", "AIS deactivation disrupts traffic reports.", "1.3.2"],
  ["radar_deception", "Radar spoofing introduces false returns.", "1.3.3"],
  ["sensor_disruption", "LiDAR blinding deprives fusion of measurements.", "1.4.2"],
  ["sensor_spoofing", "Sonar spoofing produces false readings.", "1.4.3"],
  ["communication_denial", "SATCOM jamming prevents remote supervision.", "1.1.3"],
  ["communication_interception", "Satellite communication interception reveals telemetry.", "1.1.3"],
  ["remote_control_takeover", "Remote control takeover issues unauthorized commands.", "1.1.1"],
  ["propulsion_tampering", "Engine controller compromise changes thrust.", "1.2.1"],
  ["steering_tampering", "Steering tampering changes the rudder demand.", "1.2.5"],
  ["chart_tampering", "Electronic chart tampering modifies the route.", "1.3.5"],
  ["ml_evasion", "Machine learning evasion fools perception.", "2.2"],
  ["model_poisoning", "Training data poisoning corrupts the deployed model.", "2.8"],
  ["model_backdoor", "A model backdoor is activated by a trigger.", "2.7"],
  ["prompt_injection", "Prompt injection abuses an AI assistant.", "2.1"],
  ["data_tampering", "Operational data tampering changes telemetry.", "2.6"],
  ["ransomware", "Ransomware encrypts a shipboard service.", "3.1"],
  ["credential_compromise", "Stolen credentials permit unauthorized access.", "2.5"],
  ["data_exfiltration", "Data exfiltration discloses operational records.", "2.6"],
  ["model_extraction", "AI model extraction recovers behavior from an inference interface.", "2.7"],
  ["training_data_inference", "Membership inference reveals whether private records trained a model.", "2.8"],
  ["ai_resource_exhaustion", "Cost harvesting consumes the AI inference budget.", "2.7"],
  ["rag_poisoning", "Retrieval content poisoning changes the assistant's advice.", "3.1"],
  ["agent_memory_poisoning", "Agent memory poisoning affects later tasks.", "2.1"],
  ["agent_tool_abuse", "AI agent tool abuse performs an unauthorized action.", "2.6"],
  ["autonomous_replication", "Small AI models autonomously replicate across IoT devices.", "2.7"],
  ["sensor_fusion_tampering", "Sensor fusion manipulation changes track association weights.", "3.1"],
  ["route_planner_tampering", "Route planner manipulation changes the cost function.", "3.2"],
  ["situational_awareness_tampering", "Situational awareness manipulation hides a hazard warning.", "3.3"],
  ["collision_avoidance_tampering", "Collision avoidance manipulation changes passing-distance thresholds.", "3.4"],
  ["time_sync_replay", "Timestamp replay makes old observations look current.", "3.1"],
  ["communication_spoofing", "Unauthorized messages were broadcast over VHF Channel 16.", "1.1.4"],
  ["control_loss", "Loss of control affects the engine controller.", "1.2.1"],
];

describe("all attack families", () => {
  it("selects from the same verified sentence/CVE quotes on the client and server", () => {
    const v = { ttps: [], direct_components: [], cves: [{ id: "CVE-2026-1234", evidence_text: "GNSS jamming blocks navigation signals.", status: "VALID" as const, evidence_verified: true }] };
    const input = scenarioArticleInput({ title: "A checked report", summary: null }, { evidence: ["1.3.4"], mentioned: [] }, v);
    expect(pickScenarios(input)[0]?.kind).toBe("gnss_jamming");
    expect(pickScenarios(scenarioArticleInput({ title: "A checked report" }, { evidence: [], mentioned: [] }, { ...v, cves: [{ ...v.cves[0]!, evidence_verified: false }] }))).toEqual([]);
  });
  it.each(familyCases)("selects %s from its own evidence", (kind, text, id) => {
    expect(pickScenarios({ evidence: [id], mentioned: [], text }).map((p) => p.kind)).toContain(kind);
  });
  it("offers multiple attacks without duplicating a family", () => {
    const picks = pickScenarios({ evidence: ["1.3.4", "1.3.2", "2.6"], mentioned: [], text: "GPS spoofing and AIS replay are discussed. Data exfiltration is also reported." });
    expect(picks.map((p) => p.kind)).toEqual(["gnss_spoofing", "ais_spoofing", "data_exfiltration"]);
  });
  it("has a bounded fallback for a valid mapped technique on every architecture component", () => {
    const ids = [...Array.from({ length: 5 }, (_, i) => `1.1.${i + 1}`), ...Array.from({ length: 5 }, (_, i) => `1.2.${i + 1}`), ...Array.from({ length: 5 }, (_, i) => `1.3.${i + 1}`), ...Array.from({ length: 7 }, (_, i) => `1.4.${i + 1}`), ...Array.from({ length: 8 }, (_, i) => `2.${i + 1}`), ...Array.from({ length: 4 }, (_, i) => `3.${i + 1}`)];
    for (const id of ids) {
      const picks = pickScenarios({ evidence: [id], mentioned: [], text: "A validated technique is mapped to this system.", techniques: [{ id: "T1018", name: "Remote System Discovery", component_ids: [id], id_valid: true, evidence_verified: true, status: "VALID" }] });
      expect(picks[0]?.kind).toBe("system_compromise");
      expect(picks[0]?.components).toEqual([id]);
    }
  });
  it("does not invent fallback attacks from invalid, unverified or unmapped techniques", () => {
    const t = { id: "T0866", name: "Exploitation of Remote Services", component_ids: ["2.6"], id_valid: true, evidence_verified: true, status: "VALID" };
    // 2.6 is only mentioned: the extraction has no security evidence on it.
    const input = { evidence: [], mentioned: ["2.6"], text: "A service is described." };
    for (const bad of [{ ...t, evidence_verified: false }, { ...t, id_valid: false }, { ...t, status: "NAME_MISMATCH" }, { ...t, component_ids: ["unknown"] }]) {
      expect(pickScenarios({ ...input, techniques: [bad] })).toEqual([]);
    }
    expect(pickScenarios({ evidence: [], mentioned: ["2.7"], text: "A new machine learning product for ships." })).toEqual([]);
  });
  it("covers verified vulnerabilities and denial techniques without claiming an observed attack", () => {
    expect(pickScenarios({ evidence: ["2.7"], mentioned: [], text: "A software flaw is described.", hasVerifiedCve: true })[0]?.kind).toBe("system_compromise");
    expect(pickScenarios({ evidence: ["2.4"], mentioned: [], text: "An availability technique is mapped.", techniques: [{ id: "T0814", name: "Denial of Service", component_ids: ["2.4"], id_valid: true, evidence_verified: true }] })[0]?.kind).toBe("service_denial");
  });
  it.each(SCENARIO_KINDS)("%s has finite bounded motion and an ordered component-valid timeline", (kind) => {
    const def = scenarioDefinition(kind);
    const steps = scenarioSteps(kind, (id) => id, ["2.6"]);
    expect(steps[0]?.at).toBe(0);
    expect(steps.at(-1)?.at).toBe(def.duration);
    expect(steps.map((s) => s.at)).toEqual([...steps.map((s) => s.at)].sort((a, b) => a - b));
    for (const t of [-100, 0, def.onset, def.duration / 2, def.duration, def.duration + 100, NaN]) {
      const s = scenarioState(kind, t);
      expect(s.t).toBeGreaterThanOrEqual(0); expect(s.t).toBeLessThanOrEqual(def.duration);
      for (const n of [s.own.x, s.own.y, s.other.x, s.other.y, s.drift, s.headingError, s.cpaTrue, s.range]) expect(Number.isFinite(n)).toBe(true);
      expect(s.readouts).toHaveLength(4);
    }
    expect(scenarioState(kind, 0).worstCase).toBe(false);
    expect(scenarioState(kind, def.duration).worstCase).toBe(true);
  });
  it("keeps interception, exfiltration, data and ML failures from implying physical collision", () => {
    for (const kind of ["data_exfiltration", "communication_interception", "prompt_injection", "system_compromise", "chart_tampering", "ml_evasion"] as const) {
      const s = scenarioState(kind, scenarioDefinition(kind).duration);
      expect(s.drift).toBe(0); expect(s.impact).toBe(false); expect(s.showOwnGhost).toBe(false);
    }
    const spoof = scenarioState("ais_spoofing", 400);
    expect(spoof.showTargetGhost).toBe(true);
    expect(spoof.targetShown).not.toEqual(spoof.other);
  });
});

describe("GNSS spoofing motion model", () => {
  it("keeps the shown position on track while the real ship drifts into the oncoming vessel", () => {
    const start = gnssState(0), onset = gnssState(GNSS_SCENARIO.onset), end = gnssState(GNSS_SCENARIO.duration);
    expect(start.drift).toBe(0);
    expect(onset.drift).toBe(0);
    expect(end.shown.y).toBe(0);
    expect(end.drift).toBeCloseTo(GNSS_SCENARIO.offset, 5);
    expect(end.range).toBeLessThan(1);
    expect(end.impact).toBe(true);
    expect(gnssState(400).impact).toBe(false);
    expect(start.cpaTrue).toBeCloseTo(GNSS_SCENARIO.offset, 0);
    expect(gnssState(720).cpaTrue).toBeLessThan(gnssState(400).cpaTrue);
    expect(gnssState(400).cpaShown).toBe(GNSS_SCENARIO.offset);
  });

  it("has an ordered timeline that ends at the end of the replay", () => {
    const s = gnssSteps((id) => id);
    expect(s.map((x) => x.at)).toEqual([...s.map((x) => x.at)].sort((a, b) => a - b));
    expect(s.at(-1)?.at).toBe(GNSS_SCENARIO.duration);
  });
});

describe("AI narration is kept on the fixed timeline", () => {
  it("maps texts to template times, falls back to order and clips", () => {
    const out = alignScenario({ headline: "What if", steps: [{ at: 0, text: "a" }, { at: 999, text: "b" }], grounding: "g", assumptions: ["x", "", "y"], mitigations: ["m".repeat(500)] }, [0, 120, 240]);
    expect(out.steps).toEqual([{ at: 0, text: "a" }, { at: 120, text: "b" }]);
    expect(out.assumptions).toEqual(["x", "y"]);
    expect(out.mitigations[0]!.length).toBe(200);
    expect(alignScenario({ headline: "", steps: [{ at: 0, text: "Normal transit: The ship sails." }], grounding: "", assumptions: [], mitigations: [] }, [0], ["Normal transit"]).steps[0]!.text).toBe("The ship sails.");
  });
});

describe("selection stays tied to the ship", () => {
  const ids = ["1.1.1", "1.2.1", "2.2", "2.6", "3.1"];
  it.each([
    ["an IT command-injection flaw", "OS command injection in the web console of an office printer allows code execution.", "remote_control_takeover"],
    ["generic PLC exploitation without a propulsion part", "Exploitation of the PLC leads to shutdown of the water treatment plant.", "propulsion_tampering"],
    ["ATT&CK defense evasion", "The malware uses defense evasion techniques against the detection model.", "ml_evasion"],
    ["network poisoning", "ARP poisoning and DNS cache poisoning let the attacker intercept training traffic.", "model_poisoning"],
    ["a malware backdoor", "The trojan installs a backdoor on the router model used in offices.", "model_backdoor"],
    ["a phone jailbreak", "A new jailbreak for the phone was released.", "prompt_injection"],
    ["SQL injection", "SQL injection exposes messages in the portal.", "data_tampering"],
    ["a benign data collection phrase", "The collection of data for the annual report is complete.", "data_exfiltration"],
  ] as const)("does not pick a scenario from %s", (_label, text, kind) => {
    const mentioned = kind === "propulsion_tampering" ? ["2.6"] : kind.startsWith("model") || kind === "ml_evasion" ? ["3.1"] : ids;
    expect(pickScenarios({ evidence: [], mentioned, text }).map((p) => p.kind)).not.toContain(kind);
  });
  it("still picks AIS, GNSS and radar families from the text alone", () => {
    expect(pickScenarios({ evidence: [], mentioned: [], text: "Radar spoofing produced false targets." }).map((p) => p.kind)).toContain("radar_deception");
    expect(pickScenarios({ evidence: [], mentioned: [], text: "AIS jamming disrupted traffic reports." }).map((p) => p.kind)).toContain("ais_disruption");
  });
  it.each(SCENARIO_KINDS)("%s lists every part its timeline names", (kind) => {
    const def = scenarioDefinition(kind);
    for (const [, detail] of def.beats) for (const m of detail.matchAll(/\[([\d.]+)\]/g)) expect(def.components).toContain(m[1]);
  });
});

describe("coverage of attack news", () => {
  it("does not turn inferred catalogue names on mentioned research parts into poisoning or exfiltration", () => {
    const picks = pickScenarios({ evidence: [], mentioned: ["2.1", "2.2", "2.7"], text: "Small AI models autonomously replicate across IoT devices.",
      techniques: ["Poison AI Model", "Exfiltration via AI Inference API", "Denial of AI Service"].map((name) => ({ id: "AML.T0024", name, component_ids: ["2.7"], id_valid: true, evidence_verified: true, status: "VALID", evidence_type: "hypothetical_threat" })) });
    expect(picks.map((p) => p.kind)).toEqual(["autonomous_replication"]);
  });
  it("distinguishes control authority loss from availability and unauthorized broadcasts from device compromise", () => {
    const input = { mentioned: [], text: "A checked source names the technique.", techniques: [{ id: "T0827", name: "Loss of Control", component_ids: ["1.2.1"], id_valid: true, evidence_verified: true }] };
    expect(pickScenarios({ ...input, evidence: ["1.2.1"] }).map((p) => p.kind)).toEqual(["control_loss"]);
    expect(pickScenarios({ ...input, evidence: ["1.1.4"], techniques: [{ ...input.techniques[0]!, id: "T1692", name: "Unauthorized Message", component_ids: ["1.1.4"] }] }).map((p) => p.kind)).toEqual(["communication_spoofing"]);
  });
  it("keeps planner logic separate from chart alteration and retrieval poisoning separate from model training", () => {
    expect(pickScenarios({ evidence: ["3.2"], mentioned: [], text: "Route planner manipulation changes the cost function." }).map((p) => p.kind)).toEqual(["route_planner_tampering"]);
    expect(pickScenarios({ evidence: ["2.1", "2.7", "3.1"], mentioned: [], text: "RAG poisoning changes retrieved model context." }).map((p) => p.kind)).not.toContain("model_poisoning");
  });
  it.each(["model_extraction", "training_data_inference", "ai_resource_exhaustion", "rag_poisoning", "agent_memory_poisoning", "agent_tool_abuse", "autonomous_replication", "sensor_fusion_tampering", "route_planner_tampering", "situational_awareness_tampering", "collision_avoidance_tampering", "time_sync_replay", "communication_spoofing", "control_loss"] as const)("%s preserves course while showing its own assurance loss", (kind) => {
    const def = scenarioDefinition(kind), s = scenarioState(kind, def.duration);
    expect(s.drift).toBe(0); expect(s.impact).toBe(false);
    expect(s.status).toBe(def.effect?.status);
    expect(s.readouts[0]?.label).toBe(def.effect?.label);
    expect(s.readouts[0]?.value).toBe(def.effect?.affected);
  });
  it("cannot select a Layer 3 logic family without its mapped layer", () => {
    for (const [, text] of familyCases.filter(([kind]) => ["sensor_fusion_tampering", "route_planner_tampering", "situational_awareness_tampering", "collision_avoidance_tampering"].includes(kind)))
      expect(pickScenarios({ evidence: [], mentioned: ["1.1.4"], text })).toEqual([]);
  });
  it("gives every part with security evidence at least the component-focused scenario", () => {
    const picks = pickScenarios({ evidence: ["1.2.4", "2.4"], mentioned: [], text: "A security advisory names these systems." });
    expect(picks.map((p) => p.kind)).toEqual(["system_compromise"]);
    expect(picks[0]?.components).toEqual(["1.2.4", "2.4"]);
  });
  it("does not add a scenario for parts that are only mentioned", () => {
    expect(pickScenarios({ evidence: [], mentioned: ["1.2.4"], text: "A product launch for hybrid propulsion." })).toEqual([]);
  });
  it.each([
    ["supply_chain_compromise", "A malicious update was pushed through the vendor's software supply chain.", "2.6"],
    ["firmware_tampering", "Researchers showed unsigned firmware can be flashed to the embedded controller.", "1.2.1"],
    ["service_denial", "A DDoS attack took the integration service offline.", "2.6"],
    ["credential_compromise", "A spear-phishing campaign targeted crew accounts.", "2.5"],
  ] as const)("picks %s from attack wording tied to a ship part", (kind, text, id) => {
    expect(pickScenarios({ evidence: [id], mentioned: [], text }).map((p) => p.kind)).toContain(kind);
  });
});

it.each(SCENARIO_KINDS)("%s changes status at the exact second selected by Next stage", (kind) => {
  const marker = scenarioSteps(kind, (id) => id)[1]!.at;
  const normal = scenarioState(kind, 0).status;
  expect(scenarioState(kind, marker - 0.01).status).toBe(normal);
  for (const branch of ["direct", "escalation"] as const) {
    expect(scenarioState(kind, marker, branch).status).not.toBe(normal);
  }
  if (kind !== "gnss_spoofing") {
    expect(scenarioState(kind, marker).readouts.at(-1)?.value).toBe("Required");
  }
});
