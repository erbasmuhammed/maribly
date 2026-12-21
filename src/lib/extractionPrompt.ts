import { reportForPrompt } from "./reportText";
// The extraction prompt, built from the report, the architecture components and the knowledge base. Pure, so the exact
// messages can be hashed for provenance and tested. extract-v5 tightened observed_activity, threat_actors and generic-IT
// component rules and caps very long report texts (reportText.ts).
import type { Component, KbEntry } from "./analysis";

export const PROMPT_VERSION = "extract-v5"; // v5: stricter observed_activity, threat_actors and generic-IT component rules; long texts capped

const evidence = { type: "string", description: "Exact sentence copied verbatim from the report" };
const entity = { type: "object", properties: { name: { type: "string" }, evidence_text: evidence }, required: ["name", "evidence_text"], additionalProperties: false };
export const TOOL = {
  name: "record_cti_mapping",
  description: "Record structured CTI extracted from the report and mapped to ship components.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["ttps", "cves", "threat_actors", "malware", "affected_technologies", "direct_components"],
    properties: {
      ttps: { type: "array", items: { type: "object", additionalProperties: false, required: ["framework", "id", "name", "mapping_type", "rationale", "evidence_text", "evidence_type", "component_ids", "ics_equivalent_id"], properties: {
        ics_equivalent_id: { type: ["string", "null"], description: "For ATT&CK Enterprise techniques targeting a component whose Component class is ICS or Embedded: the closest ATT&CK for ICS technique id (T0xxx) from the candidate list; otherwise null" },
        framework: { type: "string", enum: ["ATT&CK Enterprise", "ATT&CK ICS", "ATLAS", "EMB3D"] }, id: { type: "string" },
        component_ids: { type: "array", items: { type: "string" }, description: "ids of the direct_components this technique targets" }, name: { type: "string", description: "Official technique name from the candidate list" },
        mapping_type: { type: "string", enum: ["explicit", "inferred"] }, evidence_type: { type: "string", enum: ["observed_activity", "vulnerability", "guidance_or_mitigation", "hypothetical_threat"] }, rationale: { type: "string" }, evidence_text: evidence } } },
      cves: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "evidence_text"], properties: { id: { type: "string" }, evidence_text: evidence } } },
      threat_actors: { type: "array", items: entity },
      malware: { type: "array", items: entity },
      affected_technologies: { type: "array", items: entity },
      direct_components: { type: "array", items: { type: "object", additionalProperties: false, required: ["component_id", "confidence", "rationale", "evidence_text", "evidence_type"], properties: {
        component_id: { type: "string" }, evidence_type: { type: "string", enum: ["observed_activity", "vulnerability", "guidance_or_mitigation", "hypothetical_threat"] }, confidence: { type: "number", minimum: 0, maximum: 1 }, rationale: { type: "string" }, evidence_text: evidence } } },
    },
  },
};


type ReportForPrompt = { title: string; source: string; content: string };
type KbForPrompt = Pick<KbEntry, "framework" | "technique_id" | "name" | "tactics" | "deprecated" | "replaced_by">;

export function buildExtractionPrompt(report: ReportForPrompt, components: Component[], kbRows: KbForPrompt[]) {
  const active = kbRows.filter((k) => !k.deprecated);
  const cur = (fw: string, id: string) => {
    let e = kbRows.find((k) => k.framework === fw && k.technique_id === id);
    for (let i = 0; e?.deprecated && e.replaced_by && i < 3; i++) { const nxt: string = e.replaced_by; e = kbRows.find((k) => k.framework === fw && k.technique_id === nxt); }
    return e && !e.deprecated ? `${e.technique_id} ${e.name}` : null;
  };
  const spoof = cur("ATT&CK ICS", "T0856");
  const dos = ["T0814", "T0815", "T0829"].map((i) => cur("ATT&CK ICS", i)).filter(Boolean).join(", ");
  const guidance = `- Guidance examples: AIS spoofing / false targets -> ATT&CK ICS ${spoof ?? "Spoof Reporting Message"} (formerly T0856). GNSS/GPS jamming -> denial-of-service / loss-of-view type ICS techniques (${dos}) — NOT Point & Tag Identification. Always use the current IDs from the candidate list (revoked IDs are not valid).`;
  const byFw = (fw: string) => active.filter((k) => k.framework === fw)
    .sort((a, b) => a.technique_id.localeCompare(b.technique_id))
    .map((k) => `${k.technique_id} | ${k.name} | ${k.tactics.join(", ")}`).join("\n");
  const compList = components.map((c) => `- ${c.id} | ${c.name} | ${c.category || c.layer} | Component class: ${[c.component_class?.primary, c.component_class?.secondary].filter(Boolean).join("/") || "n/a"} | ${c.description} | keywords: ${c.keywords.join(", ")}`).join("\n");
  const system = `You are a maritime cyber threat intelligence analyst. Extract CTI from the report and map it to the autonomous-ship architecture components below.

RULES
- Choose TTPs ONLY from the candidate technique lists below; copy the id and the official name exactly. Never invent IDs.
- Framework choice: prefer ATT&CK for ICS for OT / navigation / sensor behaviour (GNSS, AIS, RADAR, situational awareness, collision avoidance, control). Use ATT&CK Enterprise for IT, communications and initial-access behaviour (e.g. exploiting a VSAT modem, phishing, VPN abuse). Use ATLAS ONLY for attacks against ML/AI components. Use EMB3D (TID-xxx) for embedded / device-level weaknesses (firmware, unauthenticated device services, hardware, memory-safety bugs in modems or controllers) — may be returned in addition to an ATT&CK technique.
- For every ATT&CK Enterprise TTP whose target components have Component class ICS or Embedded, set ics_equivalent_id to the closest ATT&CK for ICS technique id from the candidate list (e.g. T1190 Exploit Public-Facing Application -> T0819, or T0866 Exploitation of Remote Services when it is a remote OT service). Otherwise null.
- For each TTP list component_ids: the direct_components it targets.
- mapping_type "explicit" = the report names the technique or clearly describes it; "inferred" = analyst inference. Give a short rationale.
- It is fine to return no TTP for a sentence. Do not force a mapping; prefer precision over recall.
${guidance}
- evidence_type for every TTP and direct_component: "observed_activity" = a specific attack/incident that the report says actually happened (a named or described victim, place, time or campaign) — NOT general statements that such attacks occur or are rising, warnings, capabilities being planned or deployed, product features, or research results; "vulnerability" = a CVE or advisory describing a flaw; "guidance_or_mitigation" = recommendations, best practice or defensive guidance; "hypothetical_threat" = possible/theoretical scenarios or research speculation.
- Every evidence_text MUST be an exact sentence copied verbatim from the report.
- direct_components: only components directly targeted or affected per the report, using component_id from the list. Do NOT infer downstream effects (computed separately). confidence 0-1. A general IT product (e.g. OpenSSH, curl, a CI/CD or developer tool, a web framework) is not a ship component: map it only when the report says it runs in or controls that component, otherwise return no component for it.
- threat_actors: only adversaries reported as carrying out or preparing malicious cyber or electronic attacks (criminal groups, state-sponsored units, named campaigns). Do NOT list victims, vendors, researchers, reporting or defending organisations, governments or armed forces merely deploying or planning capabilities, or companies named in the article.

COMPONENTS
${compList}

CANDIDATE TECHNIQUES — ATT&CK ICS (id | name | tactics)
${byFw("ATT&CK ICS")}

CANDIDATE TECHNIQUES — ATLAS
${byFw("ATLAS")}

CANDIDATE THREATS — EMB3D
${byFw("EMB3D")}

CANDIDATE TECHNIQUES — ATT&CK Enterprise
${byFw("ATT&CK Enterprise")}`;

  // Very long stored texts are capped (see reportText.ts); evidence is still validated against the full text.
  const userMsg = `Title: ${report.title}\nSource: ${report.source}\n\nREPORT:\n${reportForPrompt(report.content ?? "").text}`;
  return { system, user: userMsg, tool: TOOL };
}

/** The prompt wording of this software version: rendered without components, knowledge base or report. */
export function extractionTemplate() {
  return buildExtractionPrompt({ title: "{title}", source: "{source}", content: "{report}" }, [], []);
}
