import { describe, expect, it } from "vitest";
import { attackTags } from "./cardTags";

const ttp = (over: Record<string, unknown> = {}) => ({ framework: "ics", id: "T0814", name: "Denial of Service", official_name: "Denial of Service", id_valid: true, status: "VALID", evidence_verified: true, evidence_type: "observed_activity", evidence_text: "GPS jamming disrupted ships", evidence_sentences: ["GPS jamming disrupted ships"], component_ids: ["1.3.4"], ...over });
const v = (over: Record<string, unknown> = {}) => ({
  ttps: [ttp()], cves: [],
  direct_components: [{ component_id: "1.3.4", component_known: true, confidence: 0.9, evidence_text: "GPS jamming disrupted ships", evidence_verified: true }],
  ...over,
}) as never;

describe("attackTags", () => {
  it("names the attack type with the scenario rules", () => {
    expect(attackTags({ title: "Britain urges ships to prepare for life without reliable GPS", summary: "Widespread GPS jamming in busy shipping lanes." }, v(), "observed_attack")).toContain("GNSS jamming");
  });
  it("gives no tag to items without a security finding or not analysed yet", () => {
    expect(attackTags({ title: "GPS jamming in the Baltic" }, v(), "general")).toEqual([]);
    expect(attackTags({ title: "GPS jamming in the Baltic" }, null, "pending")).toEqual([]);
  });
  it("never shows the generic component fallback as a tag and caps the count", () => {
    const generic = v({ ttps: [ttp({ id: "T0866", name: "Exploitation of Remote Services", official_name: "Exploitation of Remote Services", evidence_text: "x", evidence_sentences: ["x"] })], direct_components: [{ component_id: "1.3.4", component_known: true, confidence: 0.9, evidence_text: "receiver firmware flaw", evidence_verified: true }] });
    expect(attackTags({ title: "Vendor patches flaw" }, generic, "vulnerability")).toEqual([]);
    expect(attackTags({ title: "GPS jamming and AIS spoofing and radar spoofing hit ships" }, v(), "observed_attack", 2).length).toBeLessThanOrEqual(2);
  });
});
